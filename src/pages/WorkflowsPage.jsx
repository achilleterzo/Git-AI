import { useEffect, useState } from 'react'
import ProjectToolbar from '../components/ProjectToolbar'
import ConfirmationModal from '../components/ConfirmationModal'

const EVENTS = ['PostCommit', 'PostPush', 'PostPull', 'PostMerge']
const MODES = { ask: 'Ask to execute', always: 'Always', never: 'Never' }
const emptyWorkflow = { name: '', event: 'PostPush', script: '', mode: 'ask' }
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
        const run = workflowRuns.find(item => item.workflowId === workflow.id && item.project === directory)
        const busy = ['running', 'queued', 'awaiting'].includes(run?.status)
        const status = run?.status || workflow.lastRun?.status
        const at = run?.at || workflow.lastRun?.at
        return (
          <section className="lfs-card workflow-card" key={workflow.id}>
            <div className="workflow-head">
              <div className="workflow-title">
                <strong>{workflow.name}</strong>
                <span className="workflow-badge">{workflow.event}</span>
                <span className="workflow-badge">{MODES[workflow.mode]}</span>
                {status && <span className={`workflow-badge ${status}`}>{status}{at && !busy ? ` · ${new Date(at).toLocaleString()}` : ''}</span>}
              </div>
              <div className="workflow-actions">
                {busy
                  ? <button className="ghost" onClick={() => attempt(() => window.directoryAPI.stopWorkflow(workflow.id))}>Stop</button>
                  : <button className="primary" onClick={() => attempt(() => window.directoryAPI.runWorkflow(directory, workflow.id))}>Esegui ora</button>}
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
        <form className="modal" onSubmit={save}>
          <h2>{draft.id ? 'Edit workflow' : 'New workflow'}</h2>
          <label>Name<input autoFocus value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} placeholder="Deploy staging" /></label>
          <label>Event<select value={draft.event} onChange={event => setDraft({ ...draft, event: event.target.value })}>{EVENTS.map(item => <option key={item}>{item}</option>)}</select></label>
          <label>Shell script<textarea className="workflow-script-input" spellCheck="false" value={draft.script} onChange={event => setDraft({ ...draft, script: event.target.value })} placeholder={'npm run build\nnpm run deploy'} /></label>
          <p className="muted">Runs in the project folder (PowerShell on Windows). Variables: PULSE_EVENT, PULSE_BRANCH, PULSE_COMMIT. In PowerShell a failing program does not stop the next line: add <code>{'if ($LASTEXITCODE) { exit $LASTEXITCODE }'}</code> after it.</p>
          <label>Execution<select value={draft.mode} onChange={event => setDraft({ ...draft, mode: event.target.value })}>{Object.entries(MODES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <div className="modal-actions"><button type="button" className="ghost" onClick={() => setDraft(null)}>Cancel</button><button className="primary" disabled={!draft.name.trim() || !draft.script.trim()}>Save</button></div>
        </form>
      </div>}
      {deleteTarget && <ConfirmationModal title="Delete workflow?" message={`"${deleteTarget.name}" and its script are removed from this project.`} danger confirmLabel="Delete workflow" onCancel={() => setDeleteTarget(null)} onConfirm={confirmDelete} />}
    </div>
  )
}
