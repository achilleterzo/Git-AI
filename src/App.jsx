import React, { useEffect, useMemo, useRef, useState } from 'react'
import packageJson from '../package.json'
import appIcon from '../assets/pulse-git-ai.png'
import ChangesPage from './pages/ChangesPage'
import StashPage from './pages/StashPage'
import WatchingPill from './components/WatchingPill'
import LfsPill from './components/LfsPill'
import eventLabel from './components/eventLabel'
import LfsPage from './pages/LfsPage'
import WorkflowsPage from './pages/WorkflowsPage'
import HistoryPage from './pages/HistoryPage'
import BranchesPage from './pages/BranchesPage'
import HomePage from './pages/HomePage'
import TerminalConsole from './components/TerminalConsole'
import FilesTable from './components/FilesTable'
import ConfirmationModal from './components/ConfirmationModal'
import SettingsModal from './components/SettingsModal'
import './styles.css'

const defaultPathIcon = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"%3E%3Cpath fill="%235eead4" d="M3 5.5A2.5 2.5 0 0 1 5.5 3h5l2 2H18a3 3 0 0 1 3 3v1H3v-3.5Zm0 5.5h18v7a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-7Z"/%3E%3C/svg%3E'
const normalizeProjects = list => (Array.isArray(list) ? list : []).map(project => typeof project === 'string' ? { path: project, icon: null } : project).filter(project => typeof project?.path === 'string' && project.path)
const projectName = project => { const directory = typeof project?.path === 'string' ? project.path : ''; return project?.name || directory.split(/[\\/]/).filter(Boolean).at(-1) || directory || 'Unnamed project' }
const compareVersions = (left, right) => { const a = String(left || '').split('.').map(Number); const b = String(right || '').split('.').map(Number); for (let index = 0; index < 3; index += 1) { const difference = (a[index] || 0) - (b[index] || 0); if (difference) return difference } return 0 }

const formatSize = (n) => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`
const cappedCount = count => Number(count) > 999 ? '+999' : String(Number(count) || 0)
const OPERATION_TIMEOUT_MS = 180000
const defaultAiSettings = { aiEnabled: false, provider: 'ollama', providers: { ollama: { endpoint: 'http://localhost:11434', model: '', reasoning: 'instant' }, 'ollama-cloud': { model: '', reasoning: 'instant' }, codex: { model: '', reasoning: 'instant' }, claude: { model: '', reasoning: 'instant' } }, language: 'English' }

function App() {
  const [directory, setDirectory] = useState('')
  const [fileIndexing, setFileIndexing] = useState({ status: 'idle', error: null })
  const [changes, setChanges] = useState([])
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(false)
  const [starting, setStarting] = useState(false)
  const [selected, setSelected] = useState(new Set())
  const [expanded, setExpanded] = useState(new Set(['']))
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [assistantOpen, setAssistantOpen] = useState(false)
  const [assistantPrompt, setAssistantPrompt] = useState('')
  const [assistantPlan, setAssistantPlan] = useState(null)
  const [assistantBusy, setAssistantBusy] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [appVersion, setAppVersion] = useState(packageJson.version)
  const [updateRelease, setUpdateRelease] = useState(null)
  const [updateNoticeVisible, setUpdateNoticeVisible] = useState(false)
  const [projectModal, setProjectModal] = useState(false)
  const [projectDraft, setProjectDraft] = useState({ path: '', name: '', icon: null })
  const [projectEditingPath, setProjectEditingPath] = useState('')
  const [lfsToggleConfirmation, setLfsToggleConfirmation] = useState(null)
  const [emptyDirectory, setEmptyDirectory] = useState('')
  const [checkoutRemote, setCheckoutRemote] = useState('')
  const [settings, setSettings] = useState(defaultAiSettings)
  const [models, setModels] = useState([])
  const [modelsLoading, setModelsLoading] = useState(false)
  const [aiStatus, setAiStatus] = useState(null)
  const [aiStatusLoading, setAiStatusLoading] = useState(false)
  const [aiBusy, setAiBusy] = useState(false)
  const [aiMessage, setAiMessage] = useState('')
  const [plannedCommits, setPlannedCommits] = useState(null)
  const [expandedPlannedCommit, setExpandedPlannedCommit] = useState(null)
  const [aiError, setAiError] = useState('')
  const [projects, setProjects] = useState([])
  const [missingPaths, setMissingPaths] = useState(() => new Set())
  const [gitBusy, setGitBusy] = useState(false)
  const [incomingCommits, setIncomingCommits] = useState(0)
  const [outgoingCommits, setOutgoingCommits] = useState(0)
  const [hasUpstream, setHasUpstream] = useState(false)
  const [hasCommits, setHasCommits] = useState(false)
  const [refsVersion, setRefsVersion] = useState(0)
  const [currentBranch, setCurrentBranch] = useState('')
  const [gitLfs, setGitLfs] = useState(false)
  const [branchSwitchRequest, setBranchSwitchRequest] = useState(null)
  const [pushConfirmation, setPushConfirmation] = useState(false)
  const [revertConfirmation, setRevertConfirmation] = useState(null)
  const [undoCommitTarget, setUndoCommitTarget] = useState(null)
  const [removeProjectTarget, setRemoveProjectTarget] = useState(null)
  const [commitsVersion, setCommitsVersion] = useState(0)
  const [deleteStashConfirmation, setDeleteStashConfirmation] = useState(false)
  const [errorModal, setErrorModal] = useState('')
  const [stashBlocked, setStashBlocked] = useState(null)
  const [diffModal, setDiffModal] = useState(null)
  const [view, setView] = useState('home')
  const [stashes, setStashes] = useState([])
  const [workflowRuns, setWorkflowRuns] = useState([])
  const [pendingCommitCount, setPendingCommitCount] = useState(0)
  const [selectedStashes, setSelectedStashes] = useState([])
  const [expandedStashRef, setExpandedStashRef] = useState('')
  const [loading, setLoading] = useState('')
  const [operationProgress, setOperationProgress] = useState(null)
  const [operationPhase, setOperationPhase] = useState('')
  const [consoleLines, setConsoleLines] = useState([])
  const [aiPromptLog, setAiPromptLog] = useState(null)
  const [consoleTab, setConsoleTab] = useState('ai')
  const [consoleOpen, setConsoleOpen] = useState(false)
  const [consoleCommand, setConsoleCommand] = useState('')
  const [projectIcon, setProjectIcon] = useState(null)
  const [pendingOperation, setPendingOperation] = useState('commit')
  const [lastEvent, setLastEvent] = useState('Waiting for a directory')
  const operationRef = useRef({ id: 0, timer: null })
  const modelsRequestRef = useRef(0)
  const shellTerminalRef = useRef(null)
  const progressHandlerRef = useRef(null)
  const visibleChanges = useMemo(() => changes.filter(c => c.file.toLowerCase().includes(query.toLowerCase())), [changes, query])
  const allPaths = visibleChanges.map(change => change.file)
  const allSelected = allPaths.length > 0 && allPaths.every(path => selected.has(path))
  const allPartial = allPaths.some(path => selected.has(path)) && !allSelected
  async function runShellCommand(event) { event.preventDefault(); const command = consoleCommand.trim(); if (!command || !directory) return; setConsoleCommand(''); try { await window.directoryAPI.runShellCommand(command) } catch (error) { setConsoleLines(lines => [...lines, { at: new Date().toISOString(), message: `Error: ${error.message}` }].slice(-300)) } }
  async function generateAssistantPlan() { if (!directory || !assistantPrompt.trim()) return; setAssistantBusy(true); setAssistantPlan(null); try { setAssistantPlan(await window.directoryAPI.generateProjectPlan(assistantPrompt)) } catch (error) { setErrorModal(error.message) } finally { setAssistantBusy(false) } }
  async function applyAssistantPlan() { if (!assistantPlan?.changes?.length) return; setAssistantBusy(true); try { await window.directoryAPI.applyProjectPlan(assistantPlan.changes); setAssistantOpen(false); setAssistantPlan(null); setAssistantPrompt('') } catch (error) { setErrorModal(error.message) } finally { setAssistantBusy(false) } }
  async function copyConsoleContent(kind) { const content = kind === 'request' ? (aiPromptLog ? JSON.stringify(aiPromptLog, null, 2) : 'No AI request recorded yet.') : kind === 'shell' || consoleTab === 'shell' ? (() => { const terminal = window.__pulseTerminal; if (!terminal) return 'No terminal output yet.'; terminal.selectAll(); const text = terminal.getSelection(); terminal.clearSelection(); return text || 'No terminal output yet.' })() : (consoleLines.length ? consoleLines.map(line => `[${line.at ? new Date(line.at).toLocaleTimeString() : '--:--:--'}] ${line.message}`).join('\n') : 'No service log entries yet.'); try { await navigator.clipboard.writeText(content) } catch { setConsoleLines(lines => [...lines, { at: new Date().toISOString(), message: 'Could not copy console content.' }].slice(-300)) } }

  useEffect(() => { window.directoryAPI.getSettings().then(result => setSettings(result || defaultAiSettings)); window.directoryAPI.getAppVersion().then(version => { setAppVersion(version); window.directoryAPI.getLatestRelease().then(release => { if (release?.version && compareVersions(release.version, version) > 0) setUpdateRelease(release) }).catch(() => {}) }).catch(() => {}); window.directoryAPI.getProjects().then(async result => { const savedProjects = normalizeProjects(result); setProjects(savedProjects); const lastProject = savedProjects.slice().sort((a, b) => (b.lastOpened || 0) - (a.lastOpened || 0))[0]; if (lastProject?.lastOpened) await runOperation('Restoring project…', () => openSelectedDirectory(lastProject.path, lastProject)); else setView('home') }).catch(error => { setView('home'); setErrorModal(String(error?.message || error)) }); window.directoryAPI.onOpenSettings(() => setSettingsOpen(true)); window.directoryAPI.onOpenAbout(() => setAboutOpen(true)); window.directoryAPI.onOpenProjectAssistant(() => { setAssistantPlan(null); setAssistantOpen(true) }); return undefined }, [])
  useEffect(() => { window.directoryAPI.onOperationLog(data => setConsoleLines(lines => [...lines, { ...data, message: String(data?.message || '') }].slice(-300))); return undefined }, [])
  useEffect(() => { window.directoryAPI.onAiPrompt(data => setAiPromptLog(data)); return undefined }, [])
  useEffect(() => { window.directoryAPI.onOperationProgress(data => { if (progressHandlerRef.current) progressHandlerRef.current(data) }); return undefined }, [])
  useEffect(() => { window.directoryAPI.onFileIndexUpdate(data => { setFileIndexing({ status: String(data.status || 'idle'), error: data.error || null, updatedAt: data.updatedAt || null }) }); return undefined }, [])
  useEffect(() => { window.directoryAPI.onUpdate(data => {
    if (data.indexing) setFileIndexing(current => ({ ...current, status: String(data.indexing) }))
    setChanges(data.changes || [])
    setIncomingCommits(Number(data.incomingCommits) || 0)
    setOutgoingCommits(Number(data.outgoingCommits) || 0)
    setHasUpstream(Boolean(data.hasUpstream))
    setHasCommits(Boolean(data.hasCommits))
    setCurrentBranch(String(data.branch || '').trim())
    // Fetches prune deleted remote branches, so branch lists must be read again.
    if (['background-fetch', 'git-fetch', 'git-pull', 'git-push'].includes(data.reason)) setRefsVersion(value => value + 1)
    setGitLfs(Boolean(data.gitLfs))
    if (data.directory) setProjects(value => value.map(project => project.path === data.directory ? { ...project, gitLfs: Boolean(data.gitLfs), icon: data.projectIcon || project.icon } : project))
    if (data.reason === 'directory-removed') {
      setActive(false)
      setProjects(value => value.filter(project => project.path !== data.removedDirectory))
      setView('home')
    }
    setDirectory(data.directory || '')
    setProjectIcon(data.projectIcon || projects.find(project => project.path === data.directory)?.icon || null)
    setActive(true)
    setStarting(false)
    if (data.gitOk) setSelected(previous => {
      const currentPaths = new Set((data.changes || []).map(change => change.file))
      return new Set([...previous].filter(path => currentPaths.has(path)))
    })
    if (data.error) setErrorModal(data.error)
    else if (['git-pull', 'git-push', 'post-commit'].includes(data.reason)) setLastEvent(data.reason === 'post-commit' ? 'Commit completed' : data.reason === 'git-push' ? 'Push completed' : 'Pull completed')
  }) }, [])
  useEffect(() => { if (view === 'stash' && directory) window.directoryAPI.getStashes().then(setStashes).catch(error => setErrorModal(error.message)) }, [view, directory, active])
  useEffect(() => { if (directory) window.directoryAPI.getPendingCommits().then(commits => setPendingCommitCount(Array.isArray(commits) ? commits.length : 0)).catch(() => setPendingCommitCount(0)) }, [directory, active, view])
  useEffect(() => { if (view === 'lfs' && !gitLfs) setView('changes') }, [view, gitLfs])
  useEffect(() => { if (projectModal && projectDraft.path) window.directoryAPI.getProjectIcon(projectDraft.path).then(icon => setProjectDraft(value => value.path === projectDraft.path && !value.icon ? { ...value, icon } : value)).catch(() => {}) }, [projectModal, projectDraft.path])
  useEffect(() => { if (!updateRelease) return undefined; setUpdateNoticeVisible(true); const timer = setTimeout(() => setUpdateNoticeVisible(false), 9000); return () => clearTimeout(timer) }, [updateRelease])
  useEffect(() => { const cleanup = window.directoryAPI.onWorkflowRuns(setWorkflowRuns); window.directoryAPI.getWorkflowRuns().then(setWorkflowRuns).catch(() => {}); return cleanup }, [])
  async function choose() { setProjectEditingPath(''); setProjectDraft({ path: '', name: '', icon: null, gitLfs: false, remote: '' }); setProjectModal(true) }
  async function browseProjectPath() { const selected = await window.directoryAPI.chooseDirectory(projectDraft.path); if (selected) { const icon = await window.directoryAPI.getProjectIcon(selected); setProjectDraft(value => ({ ...value, path: selected, name: value.name || projectName({ path: selected }), icon })) } }
  async function browseProjectIcon() { try { const icon = await window.directoryAPI.chooseProjectIcon(projectDraft.path); if (icon) setProjectDraft(value => ({ ...value, icon })) } catch (error) { setErrorModal(error.message) } }
  async function editProject(project) { setProjectEditingPath(project.path); setProjectDraft({ path: project.path, name: project.name || projectName(project), icon: project.icon || null, gitLfs: project.gitLfs === true }); setProjectModal(true) }
  async function confirmLfsToggle() { const request = lfsToggleConfirmation; setLfsToggleConfirmation(null); if (!request) return; try { await runOperation(request.enabled ? 'Enabling Git LFS…' : 'Disabling Git LFS…', () => window.directoryAPI.setLfsEnabled(request.directory, request.enabled)); setProjectDraft(value => value.path === request.directory ? { ...value, gitLfs: request.enabled } : value); setProjects(value => value.map(project => project.path === request.directory ? { ...project, gitLfs: request.enabled } : project)); if (directory === request.directory) setGitLfs(request.enabled) } catch (error) { setErrorModal(String(error?.message || error)) } }
  function closeOperation(id) { if (operationRef.current.id !== id) return; if (operationRef.current.timer) clearTimeout(operationRef.current.timer); operationRef.current = { id, timer: null }; progressHandlerRef.current = null; setLoading(''); setOperationProgress(null); setOperationPhase('') }
  // Restarted on every progress tick, so a long clone is not mistaken for a stuck dialog.
  function armOperationWatchdog(id, label) {
    if (operationRef.current.id !== id) return
    if (operationRef.current.timer) clearTimeout(operationRef.current.timer)
    operationRef.current.timer = setTimeout(() => {
      closeOperation(id)
      setErrorModal(`${label.replace(/…$/, '')} has not reported progress for ${Math.round(OPERATION_TIMEOUT_MS / 1000)}s and is still running in the background. Check the operation console for details.`)
    }, OPERATION_TIMEOUT_MS)
  }
  async function runOperation(label, task, { trackProgress = false } = {}) {
    if (operationRef.current.timer) clearTimeout(operationRef.current.timer)
    const id = operationRef.current.id + 1
    operationRef.current = { id, timer: null }
    setLoading(label)
    setOperationProgress(null)
    setOperationPhase('')
    progressHandlerRef.current = trackProgress ? data => {
      if (operationRef.current.id !== id) return
      const percent = Number(data?.percent)
      if (!Number.isFinite(percent)) return
      setOperationProgress(Math.max(0, Math.min(100, Math.round(percent))))
      setOperationPhase(String(data?.phase || ''))
      armOperationWatchdog(id, label)
    } : null
    armOperationWatchdog(id, label)
    try { return await task() } finally { closeOperation(id) }
  }
  async function openSelectedDirectory(path, project) { const metadata = project || { path }; const targetView = view === 'home' ? 'changes' : view; const previousView = view; setDirectory(path); setProjectIcon(metadata.icon || null); setFileIndexing({ status: 'idle', error: null }); setCurrentBranch(''); setIncomingCommits(0); setOutgoingCommits(0); setHasUpstream(false); setGitLfs(Boolean(metadata.gitLfs)); setActive(false); setStarting(true); setChanges([]); setSelected(new Set()); setStashes([]); setEmptyDirectory(''); setCheckoutRemote(''); setView(targetView); try { const watchResult = await window.directoryAPI.startWatching(path); if (watchResult?.code === 'WATCH_SUPERSEDED') return false; if (watchResult?.ok === false && watchResult.code === 'NOT_A_GIT_REPOSITORY') { setProjects(normalizeProjects(await window.directoryAPI.addProject(metadata))); setActive(false); setStarting(false); setEmptyDirectory(path); setProjectModal(false); return false } setProjects(normalizeProjects(await window.directoryAPI.addProject(metadata))); return true } catch (error) { const message = String(error?.message || error || ''); setStarting(false); setView(previousView); setErrorModal(message); return false } }
  async function saveProject() { if (!projectDraft.path) return; const editing = Boolean(projectEditingPath); const { remote = '', ...draft } = projectDraft; const checkoutUrl = editing ? '' : remote.trim(); const project = { ...draft, name: projectDraft.name.trim() || projectName({ path: projectDraft.path }), ...(editing ? {} : { lastOpened: Date.now() }) }; try { await runOperation(editing ? 'Saving project…' : checkoutUrl ? 'Checking out repository…' : 'Loading project…', async () => { if (checkoutUrl) await window.directoryAPI.checkoutRepository(projectDraft.path, checkoutUrl); if (editing) { if (projectEditingPath !== projectDraft.path) { await window.directoryAPI.moveWorkflows(projectEditingPath, projectDraft.path); await window.directoryAPI.removeProject(projectEditingPath); setProjects(normalizeProjects(await window.directoryAPI.addProject(project))) } else setProjects(normalizeProjects(await window.directoryAPI.updateProject(projectEditingPath, project))); setProjectModal(false) } else if (await openSelectedDirectory(projectDraft.path, project)) setProjectModal(false); setProjectEditingPath('') }, { trackProgress: Boolean(checkoutUrl) }) } catch (error) { setErrorModal(String(error?.message || error)) } }
  async function selectProject(option) { if (!option?.value) return; if (missingPaths.has(option.value)) { setErrorModal(`The folder of this project no longer exists:\n${option.value}\n\nEdit the project to point it to a new folder, or remove it.`); return } try { await openSelectedDirectory(option.value, { path: option.value, lastOpened: Date.now() }) } catch (error) { setStarting(false); setErrorModal(String(error?.message || error)) } }
  async function initializeEmptyDirectory() { try { await runOperation('Initializing Git…', async () => { await window.directoryAPI.initializeRepository(emptyDirectory); setProjects(normalizeProjects(await window.directoryAPI.addProject({ path: emptyDirectory, lastOpened: Date.now() }))); setEmptyDirectory(''); setView('changes') }) } catch (error) { setErrorModal(String(error?.message || error)) } }
  async function checkoutEmptyDirectory() { try { await runOperation('Checking out repository…', async () => { await window.directoryAPI.checkoutRepository(emptyDirectory, checkoutRemote); setProjects(normalizeProjects(await window.directoryAPI.addProject({ path: emptyDirectory, lastOpened: Date.now() }))); setEmptyDirectory(''); setView('changes') }, { trackProgress: true }) } catch (error) { setErrorModal(String(error?.message || error)) } }
  // Flags projects whose folder was deleted or moved, so the UI can show the broken link.
  useEffect(() => { let cancelled = false; window.directoryAPI.missingProjects(projects.map(project => project.path)).then(paths => { if (!cancelled) setMissingPaths(new Set(paths)) }).catch(() => {}); return () => { cancelled = true } }, [projects, view])
  const projectsWithStatus = useMemo(() => projects.map(project => missingPaths.has(project.path) ? { ...project, missing: true } : project), [projects, missingPaths])
  async function openHomeProject(project) { if (project.missing) { setErrorModal(`The folder of this project no longer exists:\n${project.path}\n\nEdit the project to point it to a new folder, or remove it.`); return } setView('changes'); await selectProject({ value: project.path }) }
  async function removeProjectOption(option) { if (!option?.value) return; const exists = await window.directoryAPI.projectFolderExists(option.value).catch(() => true); setRemoveProjectTarget({ value: option.value, exists }) }
  async function confirmRemoveProject(deleteFolder) { const target = removeProjectTarget; setRemoveProjectTarget(null); if (!target) return; try { const isCurrent = directory === target.value || emptyDirectory === target.value; if (directory === target.value) await window.directoryAPI.stopWatching(); if (deleteFolder && target.exists) await window.directoryAPI.trashProjectFolder(target.value); setProjects(normalizeProjects(await window.directoryAPI.removeProject(target.value))); if (projectModal && projectEditingPath === target.value) { setProjectModal(false); setProjectEditingPath('') } if (isCurrent) { setDirectory(''); setActive(false); setChanges([]); setGitLfs(false); setEmptyDirectory(''); setSelected(new Set()); setView('home') } setLastEvent(deleteFolder && target.exists ? 'Project removed and its folder moved to the trash' : 'Project removed from the list') } catch (error) { setErrorModal(error.message) } }
  async function resume() { if (!directory) return; setStarting(true); try { const watchResult = await window.directoryAPI.startWatching(directory); if (watchResult?.ok === false && watchResult.code === 'NOT_A_GIT_REPOSITORY') { setActive(false); setStarting(false); setEmptyDirectory(directory) } } catch (error) { setStarting(false); setErrorModal(String(error?.message || error)) } }
  async function stop() { await window.directoryAPI.stopWatching(); setActive(false); setStarting(false); setChanges([]); setSelected(new Set()); setLastEvent('Monitor stopped') }
  function toggleFolder(path) { setExpanded(value => { const next = new Set(value); next.has(path) ? next.delete(path) : next.add(path); return next }) }
  function expandAllFolders(paths = null) { setExpanded(value => new Set([...value, ...(paths || changes.flatMap(change => { const parts = change.file.replaceAll('\\', '/').split('/').filter(Boolean); return parts.slice(0, -1).map((_, index) => parts.slice(0, index + 1).join('/')) }))])) }
  function collapseAllFolders() { setExpanded(new Set()) }
  async function refreshPendingCommitCount() { try { const commits = await window.directoryAPI.getPendingCommits(); setPendingCommitCount(Array.isArray(commits) ? commits.length : 0) } catch { setPendingCommitCount(0) } }
  function toggleSelection(paths) { setSelected(value => { const next = new Set(value); const all = paths.every(path => next.has(path)); paths.forEach(path => all ? next.delete(path) : next.add(path)); return next }) }
  async function loadModels(provider = settings.provider, endpoint = settings.providers?.[provider]?.endpoint, apiKey = '') {
    const requestId = modelsRequestRef.current + 1
    modelsRequestRef.current = requestId
    setAiError('')
    setModelsLoading(true)
    setModels([])
    try {
      const result = await window.directoryAPI.fetchModels(provider, endpoint, apiKey)
      if (modelsRequestRef.current !== requestId) return null
      const currentModel = settings.providers?.[provider]?.model || ''
      setModels(currentModel && !result.includes(currentModel) ? [currentModel, ...result] : result)
      if ((provider === 'ollama' || provider === 'ollama-cloud') && !currentModel && result[0]) setSettings(value => ({ ...value, providers: { ...value.providers, [provider]: { ...value.providers?.[provider], model: result[0] } } }))
      return result
    } catch (error) {
      if (modelsRequestRef.current === requestId) setAiError(error.message)
      return null
    } finally {
      if (modelsRequestRef.current === requestId) setModelsLoading(false)
    }
  }
  async function refreshAiStatus(provider = settings.provider) { setAiStatusLoading(true); try { const result = await window.directoryAPI.getAiStatus(provider); setAiStatus(result); return result } catch (error) { setAiStatus({ provider, installed: false, authenticated: false, error: error.message }); return null } finally { setAiStatusLoading(false) } }
  async function loginAiProvider() { setAiError(''); try { await window.directoryAPI.loginAiProvider(settings.provider); setAiError('Login started in the provider client. Complete the browser flow, then refresh status.'); setTimeout(() => refreshAiStatus(settings.provider), 2500) } catch (error) { setAiError(error.message) } }
  async function saveAiSettings() { setAiError(''); try { const saved = await window.directoryAPI.saveSettings(settings); setSettings(value => ({ ...value, ...saved })); setSettingsOpen(false) } catch (error) { setErrorModal(error.message) } }
  async function generateCommitMessage(operation = 'commit') { setPendingOperation(operation); setAiBusy(true); setAiError(''); try { const result = await runOperation(operation === 'planned-commits' ? 'Planning commits…' : operation === 'stash' ? 'Generating stash message…' : operation === 'amend' ? 'Generating amend message…' : 'Generating commit message…', () => window.directoryAPI.generateCommitMessage([...selected], operation)); if (operation === 'planned-commits') { setPlannedCommits(result.commits || []); setExpandedPlannedCommit(null); setAiMessage('planned') } else setAiMessage(result) } catch (error) { setAiError(error.message) } finally { setAiBusy(false) } }
  async function generateStashMergeMessage() { setPendingOperation('stash-merge'); setAiBusy(true); setAiError(''); try { setAiMessage(await runOperation('Generating stash merge message…', () => window.directoryAPI.generateStashMergeMessage(selectedStashes.map(stash => stash.ref)))) } catch (error) { setAiError(error.message); setErrorModal(error.message) } finally { setAiBusy(false) } }
  async function openDiff(file) { try { setDiffModal({ file, diff: await window.directoryAPI.getDiff(file) }) } catch (error) { setErrorModal(error.message) } }
  function showDiff(file, diff) { setDiffModal({ file, diff }) }
  async function commitSelected(pushAfter = false) { const amend = pendingOperation === 'amend'; setAiBusy(true); setAiError(''); try { await runOperation(amend ? 'Amending commit…' : 'Creating commit…', () => window.directoryAPI.commitSelected([...selected], aiMessage, amend)); setAiMessage(''); setSelected(new Set()); setLastEvent(amend ? 'Commit amended' : 'Commit completed'); if (pushAfter) await runGitRemote('push', true) } catch (error) { setAiError(error.message) } finally { setAiBusy(false) } }
  async function commitPlanned(pushAfter = false) { setAiBusy(true); setAiError(''); try { const result = await runOperation('Executing planned commits…', () => window.directoryAPI.commitPlanned({ commits: plannedCommits })); if (result?.ok === false) { const completed = result.commits?.length || 0; setPlannedCommits(items => (items || []).slice(completed)); setExpandedPlannedCommit(null); const detail = `${completed} planned commit${completed === 1 ? '' : 's'} completed before the error. ${result.error || 'The remaining commits were not created.'}`; setAiError(detail); setLastEvent('Planned commits partially completed'); return } setAiMessage(''); setAiError(''); setPlannedCommits(null); setSelected(new Set()); setLastEvent('Planned commits completed'); if (pushAfter) await runGitRemote('push', true) } catch (error) { setAiError(error.message) } finally { setAiBusy(false) } }
  async function moveSelected(files) { setGitBusy(true); try { await runOperation('Preparing file move…', () => window.directoryAPI.moveSelected(files)); setSelected(new Set()); setLastEvent('File move prepared for commit') } catch (error) { setErrorModal(error.message) } finally { setGitBusy(false) } }
  async function offerUntrackIgnored(tracked) { if (!tracked?.length) return; if (!window.confirm(`${tracked.length} file${tracked.length === 1 ? ' is' : 's are'} already tracked by Git, so ${tracked.length === 1 ? 'it keeps' : 'they keep'} appearing despite the ignore rule.

Stop tracking ${tracked.length === 1 ? 'it' : 'them'}? The files stay on disk and the removal is staged for your next commit.`)) return; const done = await runOperation('Untracking ignored files…', () => window.directoryAPI.untrackIgnoredFiles()); setLastEvent(`Stopped tracking ${done?.untracked || 0} ignored file${done?.untracked === 1 ? '' : 's'}`) }
  async function addGitignoreEntry(kind, value) { setGitBusy(true); try { const result = await runOperation('Updating .gitignore…', () => window.directoryAPI.addGitignoreEntry(kind, value)); setLastEvent(result?.added ? `Added ${result.pattern} to .gitignore` : `${result.pattern} is already in .gitignore`); await offerUntrackIgnored(result?.tracked) } catch (error) { setErrorModal(String(error?.message || error)) } finally { setGitBusy(false) } }
  async function addGitignoreSelection(entries) { setGitBusy(true); try { const result = await runOperation('Updating .gitignore…', () => window.directoryAPI.addGitignoreSelection(entries)); setLastEvent(`Added ${result?.added || 0} selected ignore rule${result?.added === 1 ? '' : 's'} to .gitignore`); await offerUntrackIgnored(result?.tracked) } catch (error) { setErrorModal(String(error?.message || error)) } finally { setGitBusy(false) } }
  async function stashSelected() { setAiBusy(true); setAiError(''); try { await runOperation('Creating stash…', () => window.directoryAPI.stashSelected([...selected], aiMessage)); setAiMessage(''); setSelected(new Set()); setLastEvent('Stash created'); setStashes(await window.directoryAPI.getStashes()) } catch (error) { setAiError(error.message); setErrorModal(error.message) } finally { setAiBusy(false) } }
  async function restoreStash({ partialRef = '', files = [], mode = '' } = {}) {
    if (!selectedStashes.length && !(partialRef && files.length)) return
    setGitBusy(true)
    try {
      const result = await runOperation(files.length ? `Recovering ${files.length} stash file${files.length > 1 ? 's' : ''}…` : `Recovering ${selectedStashes.length} stash${selectedStashes.length > 1 ? 'es' : ''}…`, async () => {
        if (files.length && partialRef) return window.directoryAPI.unstashFiles(partialRef, files, mode)
        if (selectedStashes.length > 1) return window.directoryAPI.unstashMany(selectedStashes.map(stash => stash.ref))
        return window.directoryAPI.unstash(selectedStashes[0].ref)
      })
      // Uncommitted work is in the way: nothing has changed yet, the user chooses what to do with it.
      if (result?.blocked) { setStashBlocked({ partialRef, files, blocked: result.blocked }); return }
      if (result?.conflicts?.length) setErrorModal(`Merged with conflicts, to resolve in: ${result.conflicts.join(', ')}. Look for the <<<<<<< markers. These files are still in the stash.`)
      if (!files.length) setSelectedStashes([])
      setStashes(await window.directoryAPI.getStashes())
    } catch (error) { setErrorModal(error.message); setStashes(await window.directoryAPI.getStashes()) } finally { setGitBusy(false) }
  }
  function resolveStashBlock(mode) { const { partialRef, files } = stashBlocked; setStashBlocked(null); restoreStash({ partialRef, files, mode }) }
  async function mergeStashes() { setAiBusy(true); setAiError(''); try { await runOperation('Merging stashes…', () => window.directoryAPI.mergeStashes(selectedStashes.map(stash => stash.ref), aiMessage)); setAiMessage(''); setSelectedStashes([]); setStashes(await window.directoryAPI.getStashes()) } catch (error) { setAiError(error.message); setErrorModal(error.message) } finally { setAiBusy(false) } }
  function requestDeleteStash() { if (selectedStashes.length) setDeleteStashConfirmation(true) }
  async function confirmDeleteStash() { setDeleteStashConfirmation(false); setGitBusy(true); try { await runOperation(`Deleting ${selectedStashes.length} stash${selectedStashes.length > 1 ? 'es' : ''}…`, async () => { if (selectedStashes.length > 1) await window.directoryAPI.deleteStashes(selectedStashes.map(stash => stash.ref)); else await window.directoryAPI.deleteStash(selectedStashes[0].ref) }); setSelectedStashes([]); setStashes(await window.directoryAPI.getStashes()) } catch (error) { setErrorModal(error.message) } finally { setGitBusy(false) } }
  function requestRevert() { if (selected.size) setRevertConfirmation([...selected]) }
  function requestDiscard(paths) { if (paths?.length) setRevertConfirmation([...paths]) }
  async function confirmRevert() { const paths = revertConfirmation; setRevertConfirmation(null); if (!paths?.length) return; setGitBusy(true); try { await runOperation('Reverting selected files…', () => window.directoryAPI.revertFiles(paths)); setSelected(current => new Set([...current].filter(file => !paths.includes(file)))) } catch (error) { setErrorModal(error.message) } finally { setGitBusy(false) } }
  function requestUndoCommit(commit) { setUndoCommitTarget(commit) }
  async function confirmUndoCommit() { const commit = undoCommitTarget; setUndoCommitTarget(null); if (!commit) return; setGitBusy(true); try { await runOperation('Undoing commit…', () => window.directoryAPI.undoCommit(commit.hash)); setLastEvent(`Undid commit ${commit.shortHash}; its changes are back in your working tree`); setCommitsVersion(value => value + 1); await refreshPendingCommitCount() } catch (error) { setErrorModal(error.message) } finally { setGitBusy(false) } }
  async function requestPush() { if (!directory || !currentBranch || gitBusy || (hasUpstream && outgoingCommits < 1)) return; setPushConfirmation(true) }
  async function runGitRemote(action, confirmed = false) { if (action === 'push' && !confirmed) { if (!directory || !currentBranch || gitBusy || (hasUpstream && outgoingCommits < 1)) return; setPushConfirmation(true); return } setGitBusy(true); try { const result = await runOperation(action === 'push' ? (hasUpstream ? 'Pushing changes…' : 'Publishing branch…') : 'Pulling changes…', () => action === 'pull' ? window.directoryAPI.gitPull() : window.directoryAPI.gitPush(), { trackProgress: true }); setLastEvent(result || `${action === 'push' ? 'Push' : 'Pull'} completed`) } catch (error) { setErrorModal(error.message) } finally { setGitBusy(false) } }
  async function handleBranchSwitch(request) { if (request?.error) { setErrorModal(request.error); return } if (request?.remoteConnected) { await window.directoryAPI.refresh(); return } if (changes.length > 0) { setBranchSwitchRequest(request); return } await executeBranchSwitch(request, false) }
  async function executeBranchSwitch(request, stash) { setBranchSwitchRequest(null); try { await runOperation(stash ? 'Stashing changes and switching branch…' : 'Switching branch…', () => window.directoryAPI.switchBranch({ ...request, stash })); setSelected(new Set()) } catch (error) { setErrorModal(error.message) } }
  async function confirmPush() { setPushConfirmation(false); await runGitRemote('push', true); await refreshPendingCommitCount() }
  // File listing rendering lives in FilesTable.

  const pageProps = {
    directory,
    projects: projectsWithStatus,
    choose,
    selectProject,
    removeProjectOption,
    active,
    stop,
    resume,
    defaultPathIcon,
    emptyDirectory,
    checkoutRemote,
    setCheckoutRemote,
    initializeEmptyDirectory,
    checkoutEmptyDirectory,
    currentBranch,
    gitLfs,
    onBranchSwitch: handleBranchSwitch,
    requestRevert,
    requestDiscard,
    requestUndoCommit,
    commitsVersion,
    requestDeleteStash,
    generateStashMergeMessage,
    mergeStashes,
    selectedStashes,
    restoreStash,
    setSelectedStashes,
    expandedStashRef,
    setExpandedStashRef,
    incomingCommits,
    outgoingCommits,
    hasUpstream,
    hasCommits,
    selected,
    aiBusy,
    gitBusy,
    generateCommitMessage,
    moveSelected,
    addGitignoreEntry,
    addGitignoreSelection,
    aiEnabled: settings.aiEnabled,
    runGitRemote,
    requestPush,
    changes,
    fileIndexing,
    query,
    setQuery,
    expanded,
    toggleFolder,
    expandAllFolders,
    collapseAllFolders,
    refreshPendingCommitCount,
    toggleSelection,
    openDiff,
    showDiff,
  }
  function renderPage() {
    if (view === 'home') return <HomePage projects={projectsWithStatus} directory={directory} defaultPathIcon={defaultPathIcon} choose={choose} openHomeProject={openHomeProject} editProject={editProject} projectName={projectName} LfsPill={LfsPill} />
    const pages = {
      changes: <ChangesPage {...pageProps} />,
      stash: <StashPage {...pageProps} stashes={stashes} />,
      history: <HistoryPage {...pageProps} runOperation={runOperation} setErrorModal={setErrorModal} />,
      branches: <BranchesPage {...pageProps} refsVersion={refsVersion} runOperation={runOperation} setErrorModal={setErrorModal} />,
      workflows: <WorkflowsPage {...pageProps} workflowRuns={workflowRuns} setErrorModal={setErrorModal} />,
      lfs: <LfsPage {...pageProps} loading={loading} runOperation={runOperation} setErrorModal={setErrorModal} />,
    }
    return <><header className="page-header page-header-compact"><span className="eyebrow">WORKSPACE / MONITOR</span><WatchingPill active={active} starting={starting} indexing={fileIndexing.status === 'indexing'} directory={directory} stop={stop} resume={resume} /></header>{pages[view] || pages.changes}</>
  }

  const runningWorkflows = workflowRuns.filter(run => run.status === 'running' || run.status === 'queued').length
  const workflowRequest = workflowRuns.find(run => run.status === 'awaiting')

  return (
    <main>
      <aside>
        <div className="brand"><span className="brand-mark">✦</span><div><strong>Pulse</strong><small>GIT AI</small></div></div>
        <div className="side-label">HOME</div>
        <div className={`nav ${view === 'home' ? 'active' : ''}`} onClick={() => setView('home')}><i className="nav-icon home-nav-icon" /><span>Home</span></div>
        <div className="side-label monitor-label">MONITOR</div>
        <div className={`nav ${view === 'changes' ? 'active' : ''}`} onClick={() => setView('changes')}><i className="nav-icon changes-nav-icon" /><span>File changes</span><b className="nav-count">{cappedCount(changes.length)}</b></div>
        <div className={`nav ${view === 'stash' ? 'active' : ''}`} onClick={() => setView('stash')}><i className="nav-icon stash-nav-icon" /><span>Stash</span><b className="nav-count">{cappedCount(stashes.length)}</b></div>
        {gitLfs && <div className={`nav ${view === 'lfs' ? 'active' : ''}`} onClick={() => setView('lfs')}><i className="nav-icon lfs-nav-icon" /><span>LFS</span></div>}
        <div className={`nav ${view === 'history' ? 'active' : ''}`} onClick={() => setView('history')}><i className="nav-icon history-nav-icon" /><span>History</span><b className="nav-count">{cappedCount(pendingCommitCount)}</b></div>
        <div className={`nav ${view === 'branches' ? 'active' : ''}`} onClick={() => setView('branches')}><i className="nav-icon branch-nav-icon" /><span>Branches</span></div>
        <div className={`nav ${view === 'workflows' ? 'active' : ''}`} onClick={() => setView('workflows')}><i className="nav-icon workflow-nav-icon" /><span>Workflows</span>{runningWorkflows > 0 && <b className="nav-count">{runningWorkflows}</b>}</div>
        <div className="side-footer"><div className="side-footer-info"><strong>Pulse Git AI</strong><span>v{appVersion} · ready</span></div>{updateRelease && <button className="update-pill" onClick={() => window.directoryAPI.openRelease(updateRelease.url)}>Update v{updateRelease.version}</button>}</div>
      </aside>

      <section className="content">
        {renderPage()}

        {updateRelease && updateNoticeVisible && <div className="update-banner"><div><strong>Update available: v{updateRelease.version}</strong><span>You are using v{appVersion}.</span></div><button className="primary" onClick={() => window.directoryAPI.openRelease(updateRelease.url)}>Download latest build</button><button className="update-close" aria-label="Dismiss update" onClick={() => setUpdateNoticeVisible(false)}>×</button></div>}
        {settingsOpen && <SettingsModal settings={settings} setSettings={setSettings} models={models} modelsLoading={modelsLoading} loadModels={loadModels} aiStatus={aiStatus} aiStatusLoading={aiStatusLoading} refreshAiStatus={refreshAiStatus} loginAiProvider={loginAiProvider} aiError={aiError} save={saveAiSettings} onClose={() => setSettingsOpen(false)} />}
        {loading && <div className="loading-backdrop"><div className="loader-card">{operationProgress === null && <span className="spinner" aria-hidden="true" />}<div className={`loader-content ${operationProgress === null ? 'indeterminate' : 'determinate'}`}><strong>{loading}</strong>{operationProgress !== null && <><div className="loading-phase"><span>{operationPhase || 'Working'}</span><b>{operationProgress}%</b></div><div className="loading-progress"><span style={{ width: `${operationProgress}%` }} /></div></>}</div></div></div>}
        <button className="floating-console-button" title="Open console" aria-label="Open console" onClick={() => setConsoleOpen(true)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v10a2.5 2.5 0 0 1-2.5 2.5H13l-2.5 3L8 18H6.5A2.5 2.5 0 0 1 4 15.5v-10ZM7.5 8.5l3 2.5-3 2.5m5 0h4" /></svg></button>
        {projectModal && <div className="modal-backdrop" onClick={() => setProjectModal(false)}><div className="modal project-modal" onClick={event => event.stopPropagation()}><h2>{projectEditingPath ? 'Edit project' : 'New project'}</h2><p className="muted">Set the repository path and customize its name and icon.</p><label>Project path<div className="project-path-input"><input value={projectDraft.path} onChange={event => setProjectDraft({ ...projectDraft, path: event.target.value })} placeholder="C:\\Projects\\MyRepository" /><button className="ghost" onClick={browseProjectPath}>Browse</button></div></label>{!projectEditingPath && <label>Repository URL (optional)<input value={projectDraft.remote || ''} onChange={event => setProjectDraft({ ...projectDraft, remote: event.target.value })} placeholder="https://github.com/user/repository.git" /><small className="muted">Checks out this repository into the project path.</small></label>}{projectDraft.path && <div className="project-preview"><img src={projectDraft.icon || defaultPathIcon} alt="Project icon" /><div><strong>{projectDraft.name || projectName({ path: projectDraft.path })}</strong><small>{projectDraft.icon ? 'Custom icon' : 'Icon found in project or default icon'}</small></div><div className="project-icon-actions">{projectDraft.icon && <button className="ghost" onClick={() => setProjectDraft(value => ({ ...value, icon: null }))}>Reset default</button>}<button className="ghost" onClick={browseProjectIcon}>Choose Icon</button></div></div>}<label>Project name<input value={projectDraft.name} onChange={event => setProjectDraft({ ...projectDraft, name: event.target.value })} placeholder="Project name" /></label>{projectEditingPath && <div className="project-lfs-setting"><div><strong>Git LFS</strong><small>{projectDraft.gitLfs ? 'Enabled for this repository.' : 'Not enabled for this repository.'}</small></div><button className={`lfs-toggle ${projectDraft.gitLfs ? 'enabled' : ''}`} onClick={() => setLfsToggleConfirmation({ directory: projectDraft.path, enabled: !projectDraft.gitLfs })}>{projectDraft.gitLfs ? 'Disable' : 'Enable'}</button></div>}<div className="modal-actions">{projectEditingPath && <button className="ghost project-remove-action" title="Remove from the project list (no files are deleted)" onClick={() => removeProjectOption({ value: projectEditingPath })}>Remove project</button>}<button className="ghost" onClick={() => setProjectModal(false)}>Cancel</button><button className="primary" disabled={!projectDraft.path} onClick={saveProject}>{projectEditingPath ? 'Save changes' : projectDraft.remote?.trim() ? 'Checkout and open' : 'Open project'}</button></div></div></div>}
        {lfsToggleConfirmation && <ConfirmationModal title={lfsToggleConfirmation.enabled ? 'Enable Git LFS?' : 'Disable Git LFS?'} message={lfsToggleConfirmation.enabled ? 'Git LFS will be enabled locally for this repository.' : 'Git LFS will be disabled locally for this repository. Existing tracked patterns will not be deleted.'} confirmLabel={lfsToggleConfirmation.enabled ? 'Enable LFS' : 'Disable LFS'} onCancel={() => setLfsToggleConfirmation(null)} onConfirm={confirmLfsToggle} />}
        {errorModal && <div className="modal-backdrop" onClick={() => setErrorModal('')}><div className="modal error-modal" onClick={event => event.stopPropagation()}><h2>Error</h2><pre>{errorModal}</pre><div className="modal-actions"><button className="primary" onClick={() => setErrorModal('')}>Close</button></div></div></div>}
        {assistantOpen && <div className="modal-backdrop" onClick={() => { if (!assistantBusy) setAssistantOpen(false) }}><div className="modal assistant-modal" onClick={event => event.stopPropagation()}><h2>AI .gitignore Assistant</h2><p className="muted">L’AI analizzerà il progetto e proporrà solo file e cartelle da aggiungere al `.gitignore`.</p>{!assistantPlan ? <><textarea autoFocus rows="5" disabled={assistantBusy} value={assistantPrompt} onChange={event => setAssistantPrompt(event.target.value)} placeholder="Eventuali osservazioni per l’analisi…" /><div className="modal-actions"><button className="ghost" disabled={assistantBusy} onClick={() => setAssistantOpen(false)}>Cancel</button><button className="primary" disabled={assistantBusy || !directory} onClick={generateAssistantPlan}>{assistantBusy ? 'Analyzing project…' : 'Analyze .gitignore'}</button></div></> : <><p><strong>{assistantPlan.summary || 'Voci proposte per .gitignore'}</strong></p><div className="assistant-plan-list">{assistantPlan.changes.map((change, index) => <div key={`${change.path}-${index}`}><strong>update</strong><code>.gitignore</code><small>{change.reason || 'Voci rilevate dall’AI'}</small></div>)}</div><div className="modal-actions"><button className="ghost" disabled={assistantBusy} onClick={() => setAssistantPlan(null)}>Back</button><button className="primary" disabled={assistantBusy || !assistantPlan.changes.length} onClick={applyAssistantPlan}>{assistantBusy ? 'Applying…' : 'Update .gitignore'}</button></div></>}</div></div>}
        {aboutOpen && <div className="modal-backdrop" onClick={() => setAboutOpen(false)}><div className="modal about-modal" onClick={event => event.stopPropagation()}><img className="about-mark" src={appIcon} alt="Pulse Git AI" /><p className="eyebrow">PULSE GIT AI</p><h2>Pulse Git AI</h2><p className="about-version">Version {appVersion}</p><p className="muted">A focused Git workspace with AI-assisted commit workflows.</p><button className="about-link" onClick={() => window.directoryAPI.openRelease('https://github.com/achilleterzo/Git-AI')}>Open main project on GitHub ↗</button><div className="about-meta"><div><span>DEVELOPER</span><strong>Carlo Achilleterzo Cancelloni</strong></div><div><span>LICENSE</span><strong>MIT License</strong></div></div><div className="modal-actions"><button className="primary" onClick={() => setAboutOpen(false)}>Close</button></div></div></div>}
        {pushConfirmation && <ConfirmationModal title={hasUpstream ? 'Confirm push' : 'Publish branch?'} message={hasUpstream ? 'Review the push before sending your local commits to the remote repository.' : 'This branch is local. Publishing it will create the matching branch on origin and configure tracking.'} details={<><div><span>BRANCH</span><strong>{currentBranch || 'Unknown branch'}</strong></div><div><span>COMMITS TO PUSH</span><strong>{outgoingCommits}</strong></div><div><span>DIRECTORY</span><strong>{directory}</strong></div></>} confirmLabel={hasUpstream ? 'Push commits' : 'Publish branch'} onCancel={() => setPushConfirmation(false)} onConfirm={confirmPush} />}
        {removeProjectTarget && <div className="modal-backdrop" onClick={() => setRemoveProjectTarget(null)}><div className="modal" onClick={event => event.stopPropagation()}><h2>Remove project?</h2><p className="muted">{removeProjectTarget.exists ? 'The project is removed from Pulse. You can keep its folder on disk or move it to the trash too.' : 'The project is removed from Pulse. Its folder no longer exists on disk, so there is nothing else to delete.'}</p><div className="push-summary wrap"><div className="wrap"><span>FOLDER</span><strong>{removeProjectTarget.value}</strong></div></div><div className="modal-actions"><button className="ghost" onClick={() => setRemoveProjectTarget(null)}>Cancel</button>{removeProjectTarget.exists && <button className="ghost project-remove-action" title="Moves the whole folder to the trash" onClick={() => confirmRemoveProject(true)}>Delete folder too</button>}<button className="primary" onClick={() => confirmRemoveProject(false)}>{removeProjectTarget.exists ? 'Keep folder' : 'Remove project'}</button></div></div></div>}
        {undoCommitTarget && <ConfirmationModal title="Undo this commit?" message="The commit is removed from your local history and its changes return to your working tree as staged changes. Nothing is lost." details={<><div><span>COMMIT</span><strong>{undoCommitTarget.shortHash}</strong></div><div className="wrap"><span>MESSAGE</span><strong>{undoCommitTarget.message}</strong></div></>} confirmLabel="Undo commit" onCancel={() => setUndoCommitTarget(null)} onConfirm={confirmUndoCommit} />}
        {revertConfirmation && <ConfirmationModal title="Discard changes?" message="This permanently discards the changes in the chosen paths and removes untracked files among them." danger details={<><div><span>FILES</span><strong>{revertConfirmation.length}</strong></div><div><span>BRANCH</span><strong>{currentBranch || 'Unknown branch'}</strong></div></>} confirmLabel="Discard changes" onCancel={() => setRevertConfirmation(null)} onConfirm={confirmRevert} />}
        {deleteStashConfirmation && <ConfirmationModal title={`Delete ${selectedStashes.length > 1 ? 'stashes' : 'stash'}?`} message={`This permanently deletes the selected stash${selectedStashes.length > 1 ? 'es' : ''} and all files stored in them.`} danger confirmLabel={`Delete ${selectedStashes.length > 1 ? 'stashes' : 'stash'}`} onCancel={() => setDeleteStashConfirmation(false)} onConfirm={confirmDeleteStash} />}
        {stashBlocked && <div className="modal-backdrop" onClick={() => setStashBlocked(null)}><div className="modal" onClick={event => event.stopPropagation()}><h2>Uncommitted changes in the way</h2><p className="muted">Restoring would overwrite work that is not committed. Nothing has changed yet.</p><div className="push-summary wrap">{stashBlocked.blocked.map(file => <div className="wrap" key={file}><span>FILE</span><strong>{file}</strong></div>)}</div><p className="muted" style={{ marginTop: 14 }}>Set aside moves your version to a new stash, then restores. Merge combines both and marks the lines that conflict.</p><div className="modal-actions"><button className="ghost" onClick={() => setStashBlocked(null)}>Cancel</button><button className="ghost" onClick={() => resolveStashBlock('merge')}>Merge</button><button className="primary" onClick={() => resolveStashBlock('stash')}>Set aside and restore</button></div></div></div>}
        {workflowRequest && <ConfirmationModal title={`Run "${workflowRequest.name}"?`} message={`A ${eventLabel(workflowRequest.event)} workflow is ready to run.`} details={<><div className="wrap"><span>PROJECT</span><strong>{workflowRequest.project}</strong></div><div className="wrap"><span>SCRIPT</span><strong className="workflow-script-preview">{workflowRequest.script}</strong></div></>} confirmLabel="Run" cancelLabel="Skip" onCancel={() => window.directoryAPI.answerWorkflow(workflowRequest.runId, false)} onConfirm={() => window.directoryAPI.answerWorkflow(workflowRequest.runId, true)} />}
        {branchSwitchRequest && <ConfirmationModal title="Uncommitted changes" message="You have local changes. Stash them before switching branches?" details={<><div><span>CURRENT BRANCH</span><strong>{currentBranch || 'Unknown branch'}</strong></div><div><span>CHANGES</span><strong>{changes.length}</strong></div><div><span>TARGET</span><strong>{branchSwitchRequest.newBranch || branchSwitchRequest.target}</strong></div></>} confirmLabel="Stash and switch" onCancel={() => setBranchSwitchRequest(null)} onConfirm={() => executeBranchSwitch(branchSwitchRequest, true)} />}
        <div className={`modal-backdrop ${consoleOpen ? '' : 'console-modal-hidden'}`} onClick={() => setConsoleOpen(false)}><div className="modal console-modal" onClick={event => event.stopPropagation()}><div className="console-modal-head"><span className="eyebrow ml-2">CONSOLE</span><div className="console-head-actions"><button className="ghost console-copy-button" onClick={() => copyConsoleContent(consoleTab === 'ai' ? 'request' : 'service')} title="Copy active tab" aria-label="Copy active tab"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="8" y="8" width="11" height="11" rx="2" /><path d="M5 16V6a2 2 0 0 1 2-2h10" /></svg></button><button className="console-close-button" title="Close console" aria-label="Close console" onClick={() => setConsoleOpen(false)}>×</button></div></div><div className="console-layout"><nav className="console-menu"><button className={consoleTab === 'ai' ? 'active' : ''} onClick={() => setConsoleTab('ai')}>Last request</button><button className={consoleTab === 'service' ? 'active' : ''} onClick={() => setConsoleTab('service')}>Service log</button><button className={consoleTab === 'shell' ? 'active' : ''} onClick={() => setConsoleTab('shell')}>Shell</button>{window.directoryAPI.isDevelopment && <button onClick={() => window.directoryAPI.openDevTools()}>Developer tools</button>}</nav><section className="console-panel">{consoleTab === 'ai' && <pre>{aiPromptLog ? JSON.stringify(aiPromptLog, null, 2) : 'No AI prompt recorded yet.'}</pre>}{consoleTab === 'service' && <pre>{consoleLines.length ? consoleLines.map(line => `[${line.at ? new Date(line.at).toLocaleTimeString() : '--:--:--'}] ${line.message}`).join('\n') : 'No service log entries yet.'}</pre>}<div className={consoleTab === 'shell' ? 'console-shell-visible' : 'console-shell-hidden'}><TerminalConsole directory={directory} visible={consoleOpen && consoleTab === 'shell'} /></div></section></div></div></div>
        {diffModal && <div className="modal-backdrop" onClick={() => setDiffModal(null)}><div className="modal diff-modal" onClick={event => event.stopPropagation()}><h2>Diff</h2><p className="muted">{diffModal.file}</p><pre>{diffModal.diff}</pre><div className="modal-actions"><button className="primary" onClick={() => setDiffModal(null)}>Close</button></div></div></div>}
        {(aiMessage || aiError) && (
          <div className="modal-backdrop">
            <div className={`modal ${pendingOperation === 'planned-commits' ? 'planned-commits-modal' : ''}`} onClick={event => event.stopPropagation()}>
              <h2>{pendingOperation === 'planned-commits' ? 'Planned Commits' : pendingOperation === 'stash-merge' ? 'Merge stash message' : pendingOperation === 'stash' ? 'Stash message' : pendingOperation === 'amend' ? 'Amend commit message' : 'Commit message'}</h2>
              {pendingOperation === 'planned-commits' ? (
                <div className="history-list planned-commits-list">
                  {(plannedCommits || []).map((commit, index) => {
                    const isExpanded = expandedPlannedCommit === index
                    return (
                      <article className={`history-card planned-commit-card ${isExpanded ? 'expanded' : ''}`} key={index}>
                        <button type="button" className="planned-commit-summary" onClick={() => setExpandedPlannedCommit(isExpanded ? null : index)}>
                          <span className="planned-commit-title">
                            <code>{String(index + 1).padStart(2, '0')}</code>
                            <strong>{commit.message}</strong>
                          </span>
                          <span className="planned-commit-count">{commit.files.length} file{commit.files.length === 1 ? '' : 's'}<svg className="planned-commit-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d={isExpanded ? 'm18 15-6-6-6 6' : 'm6 9 6 6 6-6'} /></svg></span>
                        </button>
                        {isExpanded && (
                          <div className="planned-commit-details">
                            <label>Commit message
                              <input value={commit.message} onChange={event => setPlannedCommits(items => items.map((item, itemIndex) => itemIndex === index ? { ...item, message: event.target.value } : item))} />
                            </label>
                            <FilesTable
                              changes={commit.files.map(file => changes.find(change => change.file === file) || { file, status: 'Modified', code: ' M' })}
                              fileIndexing={{ status: 'idle' }}
                              query=""
                              onQueryChange={() => {}}
                              selected={new Set()}
                              expanded={expanded}
                              toggleFolder={toggleFolder}
                              toggleSelection={() => {}}
                              expandAllFolders={expandAllFolders}
                              collapseAllFolders={collapseAllFolders}
                              openDiff={openDiff}
                              title="Files included in this commit"
                              compact
                              readOnly
                            />
                          </div>
                        )}
                      </article>
                    )
                  })}
                </div>
              ) : (
                <textarea value={aiMessage} onChange={event => setAiMessage(event.target.value)} />
              )}
              <div className="modal-actions">
                <button className="ghost" onClick={() => { setAiMessage(''); setPlannedCommits(null); setExpandedPlannedCommit(null); setAiError('') }}>Cancel</button>
                {aiError && <button className="ghost" onClick={() => pendingOperation === 'stash-merge' ? generateStashMergeMessage() : generateCommitMessage(pendingOperation)} disabled={aiBusy}>{aiBusy ? 'Retrying…' : 'Retry'}</button>}
                {pendingOperation === 'planned-commits' ? <><button className="primary" onClick={() => commitPlanned(false)} disabled={aiBusy || !(plannedCommits || []).length || plannedCommits.some(commit => !commit.message.trim() || !commit.files.length)}>Commit all</button><button className="primary" onClick={() => commitPlanned(true)} disabled={aiBusy || !(plannedCommits || []).length || plannedCommits.some(commit => !commit.message.trim() || !commit.files.length)}>Commit all &amp; Push</button></> : pendingOperation === 'stash-merge' ? <button className="primary" onClick={mergeStashes} disabled={aiBusy || !aiMessage.trim()}>Merge stashes</button> : pendingOperation === 'stash' ? <button className="primary" onClick={stashSelected} disabled={aiBusy || !aiMessage.trim()}>Stash</button> : <>{<button className="primary" onClick={() => commitSelected(false)} disabled={aiBusy || !aiMessage.trim()}>{pendingOperation === 'amend' ? 'Amend commit' : 'Commit'}</button>}{pendingOperation !== 'amend' && <button className="primary" onClick={() => commitSelected(true)} disabled={aiBusy || !aiMessage.trim()}>Commit &amp; Push</button>}</>}
              </div>
              {aiError && <p className="modal-error">{aiError}</p>}
            </div>
          </div>
        )}
      </section>
    </main>
  )
}
export default App
