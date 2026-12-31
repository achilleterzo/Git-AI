import { useEffect, useState } from 'react'
import Select from 'react-select'
import selectStyles from '../components/selectStyles'
import eventLabel from '../components/eventLabel'
import ProjectToolbar from '../components/ProjectToolbar'
import ConfirmationModal from '../components/ConfirmationModal'

const EVENTS = ['PostCommit', 'PostPush', 'PostPull', 'PostMerge', 'PostTag', 'PostTagPush', 'PostCheckout']
const MODES = { ask: 'Ask to execute', always: 'Always', never: 'Never' }
// Events whose action can end with nothing to do. A commit or a new tag always changes something.
const CAN_BE_UNCHANGED = ['PostPush', 'PostPull', 'PostMerge', 'PostTagPush', 'PostCheckout']
// Scripts run in PowerShell on Windows and in the login shell elsewhere.
const isWindows = navigator.userAgent.includes('Windows')
const toOption = value => ({ value, label: eventLabel(value) })
const modeOptions = Object.entries(MODES).map(([value, label]) => ({ value, label }))
const selectProps = { className: 'modal-select', classNamePrefix: 'project-select', isClearable: false, menuPortalTarget: document.body, styles: selectStyles }
const emptyWorkflow = { name: '', events: ['PostPush'], script: '', mode: 'ask', runUnchanged: false }
const plural = count => `${count} workflow${count === 1 ? '' : 's'}`

export default function WorkflowsPage({ directory, projects, choose, selectProject, removeProjectOption, active, stop, resume, defaultPathIcon, workflowRuns, setErrorModal }) {
  const [workflows, setWorkflows] = useState([])
  const [draft, setDraft] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [notice, setNotice] = useState('')

  async function attempt(task) {
    try { return await task() } catch (error) { setErrorModal(error.message) }
  }
  async function refresh() {
    if (!directory) return setWorkflows([])
    await attempt(async () => setWorkflows(await window.directoryAPI.getWorkflows(directory)))
  }

  // A finished run changes the saved "last run", so the list is read again.
  const finishedKey = workflowRuns.filter(run => run.at).map(run => `${run.runId}${run.at}`).join()
  useEffect(() => { refresh() }, [directory, finishedKey])
  useEffect(() => { setNotice(''); setDraft(null) }, [directory])

  async function save(event) {
    event.preventDefault()
    await attempt(async () => { setWorkflows(await window.directoryAPI.saveWorkflow(directory, draft)); setDraft(null) })
  }
  async function confirmDelete() {
    const target = deleteTarget
    setDeleteTarget(null)
    await attempt(async () => setWorkflows(await window.directoryAPI.deleteWorkflow(directory, target.id)))
  }
  async function exportWorkflows() {
    await attempt(async () => { const file = await window.directoryAPI.exportWorkflows(directory); if (file) setNotice(`Exported ${plural(workflows.length)} to ${file}`) })
  }
  async function importWorkflows() {
    await attempt(async () => {
      const result = await window.directoryAPI.importWorkflows(directory)
      if (!result) return
      const parts = [`Imported ${plural(result.added)}`]
      if (result.skipped) parts.push(`${result.skipped} already present`)
      if (result.downgraded) parts.push(`${result.downgraded} changed from "Always" to "Ask to execute": check the script before turning it back on`)
      setNotice(`${parts.join(' · ')}.`)
      await refresh()
    })
  }

  return (
    <div className="lfs-page">
      <ProjectToolbar {...{ directory, projects, choose, selectProject, removeProjectOption, active, stop, resume, defaultPathIcon }} />
      <div className="lfs-card">
        <div className="lfs-card-head">
          <div><span className="eyebrow">REPOSITORY / WORKFLOWS</span><h2>Workflows</h2><p className="muted">Shell scripts that follow a Git action made in Pulse. Actions made from a terminal or another client do not start them.</p></div>
          <div className="workflow-actions">
            <button className="ghost" disabled={!directory} onClick={importWorkflows}>Import</button>
            <button className="ghost" disabled={!workflows.length} onClick={exportWorkflows}>Export</button>
            <button className="primary" disabled={!directory} onClick={() => setDraft({ ...emptyWorkflow })}>Add workflow</button>
          </div>
        </div>
        {notice && <p className="muted">{notice}</p>}
      </div>

      {!directory && <p className="muted">Choose a project to manage its workflows.</p>}
      {directory && !workflows.length && <p className="muted">No workflows for this project yet.</p>}

      {workflows.map(workflow => {
        // A workflow with several events can have one run finished and another still pending.
        const runs = workflowRuns.filter(item => item.workflowId === workflow.id && item.project === directory)
        const pending = runs.find(item => ['running', 'queued', 'awaiting'].includes(item.status))
        const run = pending || runs.at(-1)
        const busy = Boolean(pending)
        const status = run?.status || workflow.lastRun?.status
        const at = run?.at || workflow.lastRun?.at
        return (
          <section className="lfs-card workflow-card" key={workflow.id}>
            <div className="workflow-head">
              <div className="workflow-title">
                <strong>{workflow.name}</strong>
                {workflow.events.map(item => <span className="workflow-badge" key={item}>{eventLabel(item)}</span>)}
                <span className="workflow-badge">{MODES[workflow.mode]}</span>
                {workflow.runUnchanged && workflow.events.some(item => CAN_BE_UNCHANGED.includes(item)) && <span className="workflow-badge">Even without changes</span>}
                {status && <span className={`workflow-badge ${status}`}>{status}{at && !busy ? ` · ${new Date(at).toLocaleString()}` : ''}</span>}
              </div>
              <div className="workflow-actions">
                {busy
                  ? <button className="ghost" onClick={() => attempt(() => window.directoryAPI.stopWorkflow(workflow.id))}>Stop</button>
                  : <button className="primary" onClick={() => attempt(() => window.directoryAPI.runWorkflow(directory, workflow.id))}>Run now</button>}
                <button className="ghost" onClick={() => setDraft({ ...workflow })}>Edit</button>
                <button className="ghost" onClick={() => setDeleteTarget(workflow)}>Delete</button>
              </div>
            </div>
            <pre>{workflow.script}</pre>
            {run?.output && <details open={busy}><summary>Output</summary><pre>{run.output}</pre></details>}
          </section>
        )
      })}

      {draft && <div className="modal-backdrop">
        <form className="modal workflow-modal" onSubmit={save}>
          <h2>{draft.id ? 'Edit workflow' : 'New workflow'}</h2>
          <div className="workflow-top-row">
            <label>Name<input autoFocus value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} placeholder="Deploy staging" /></label>
            <label>Execution<Select {...selectProps} isSearchable={false} options={modeOptions} value={modeOptions.find(option => option.value === draft.mode)} onChange={option => setDraft({ ...draft, mode: option.value })} /></label>
          </div>
          <div className="workflow-events"><div className="workflow-event-pills"><span>Event:</span>{draft.events.map(item => <span className="workflow-event-pill" key={item}>{eventLabel(item)}<button type="button" title={`Remove ${eventLabel(item)}`} aria-label={`Remove ${eventLabel(item)}`} onClick={() => setDraft({ ...draft, events: draft.events.filter(event => event !== item) })}>×</button></span>)}</div><Select {...selectProps} isMulti closeMenuOnSelect={false} controlShouldRenderValue={false} backspaceRemovesValue={false} aria-label="Add event" placeholder="Add an event…" noOptionsMessage={() => 'All events selected'} options={EVENTS.map(toOption)} value={draft.events.map(toOption)} onChange={selected => setDraft({ ...draft, events: selected.map(option => option.value) })} /></div>
          <div className={`settings-toggle-row ${draft.events.some(item => CAN_BE_UNCHANGED.includes(item)) ? '' : 'not-applicable'}`}><span><strong>Run even without changes</strong><small>Also when the action had nothing to do, such as a pull that was already up to date.</small></span><button type="button" className={`settings-toggle ${draft.runUnchanged ? 'enabled' : ''}`} role="switch" disabled={!draft.events.some(item => CAN_BE_UNCHANGED.includes(item))} aria-label="Run even without changes" aria-checked={Boolean(draft.runUnchanged)} onClick={() => setDraft({ ...draft, runUnchanged: !draft.runUnchanged })}><span /></button></div>
          <label>Shell script<textarea className="workflow-script-input" spellCheck="false" value={draft.script} onChange={event => setDraft({ ...draft, script: event.target.value })} placeholder={'npm run build\nnpm run deploy'} /></label>
          <p className="muted">Variables: PULSE_EVENT, PULSE_BRANCH, PULSE_COMMIT, PULSE_TAG (tag events only; PULSE_COMMIT is then the tagged commit).{isWindows && <> In PowerShell a failing program does not stop the next line: add <code>{'if ($LASTEXITCODE) { exit $LASTEXITCODE }'}</code> after it.</>}</p>
          <div className="modal-actions"><button type="button" className="ghost" onClick={() => setDraft(null)}>Cancel</button><button className="primary" disabled={!draft.name.trim() || !draft.events.length || !draft.script.trim()}>Save</button></div>
        </form>
      </div>}
      {deleteTarget && <ConfirmationModal title="Delete workflow?" message={`"${deleteTarget.name}" and its script are removed from this project.`} danger confirmLabel="Delete workflow" onCancel={() => setDeleteTarget(null)} onConfirm={confirmDelete} />}
    </div>
  )
}
