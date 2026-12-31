const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawn, execFile } = require('node:child_process')

// Workflows are shell scripts tied to one or more Git events of a project. They live in the application
// data, never inside the repository, so cloning a repository cannot bring along commands to run.

const EVENTS = ['PostCommit', 'PostPush', 'PostPull', 'PostMerge', 'PostTag', 'PostTagPush', 'PostCheckout']
const MODES = ['ask', 'always', 'never']
const EXPORT_FORMAT = 'pulse-workflows'
const OUTPUT_LIMIT = 64 * 1024

// Workflows saved or exported before multiple events carry a single `event`.
function upgrade({ event, events, ...item }) {
  return { ...item, events: Array.isArray(events) ? events : [event].filter(Boolean) }
}

function normalize(value = {}) {
  const name = String(value.name || '').trim()
  const script = String(value.script || '').replace(/\r\n/g, '\n')
  if (!name) throw new Error('Give the workflow a name')
  const events = [...new Set(upgrade(value).events)]
  if (!events.length) throw new Error(`Workflow "${name}" has no event`)
  const unknown = events.find(event => !EVENTS.includes(event))
  if (unknown) throw new Error(`Unknown workflow event: ${unknown}`)
  if (!script.trim()) throw new Error(`Workflow "${name}" has no script`)
  return { name, events, script, mode: MODES.includes(value.mode) ? value.mode : 'ask', runUnchanged: value.runUnchanged === true }
}

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

function createWorkflowStore(filePath) {
  const read = () => {
    let text
    try { text = fs.readFileSync(filePath, 'utf8') } catch (error) { if (error.code === 'ENOENT') return {}; throw error }
    // A damaged file must surface as an error, not be overwritten by the next save.
    try { return JSON.parse(text) } catch { throw new Error(`The workflows file is damaged: ${filePath}`) }
  }
  const write = data => {
    fs.mkdirSync(path.dirname(filePath), { recursive: true })
    fs.writeFileSync(`${filePath}.tmp`, JSON.stringify(data, null, 2))
    fs.renameSync(`${filePath}.tmp`, filePath)
  }
  const list = project => (read()[project] || []).map(upgrade)
  const update = (project, change) => {
    const data = read()
    data[project] = change((data[project] || []).map(upgrade))
    write(data)
    return data[project]
  }

  return {
    list,
    save(project, value) {
      const workflow = normalize(value)
      return update(project, items => items.some(item => item.id === value.id)
        ? items.map(item => item.id === value.id ? { ...item, ...workflow } : item)
        : [...items, { id: newId(), ...workflow }])
    },
    remove: (project, id) => update(project, items => items.filter(item => item.id !== id)),
    setLastRun: (project, id, lastRun) => update(project, items => items.map(item => item.id === id ? { ...item, lastRun } : item)),
    move(from, to) {
      const data = read()
      if (from === to || !data[from]) return
      data[to] = [...(data[to] || []), ...data[from]]
      delete data[from]
      write(data)
    },
    exportText(project) {
      const workflows = list(project).map(({ name, events, script, mode, runUnchanged = false }) => ({ name, events, script, mode, runUnchanged }))
      if (!workflows.length) throw new Error('There are no workflows to export')
      return `${JSON.stringify({ format: EXPORT_FORMAT, version: 2, workflows }, null, 2)}\n`
    },
    importText(project, text) {
      let payload
      try { payload = JSON.parse(String(text).replace(/^\uFEFF/, '')) } catch { throw new Error('The file is not valid JSON') }
      if (payload?.format !== EXPORT_FORMAT || !Array.isArray(payload.workflows)) throw new Error('This is not a Pulse workflows export')
      if (![1, 2].includes(payload.version)) throw new Error('This export was made by a newer version of Pulse')
      // Validated as a whole before anything is written.
      const incoming = payload.workflows.map(normalize)
      const result = { added: 0, skipped: 0, downgraded: 0 }
      const key = item => JSON.stringify([item.name, [...item.events].sort(), item.script])
      update(project, items => {
        const known = new Set(items.map(key))
        const next = [...items]
        for (const workflow of incoming) {
          if (known.has(key(workflow))) { result.skipped += 1; continue }
          known.add(key(workflow))
          // A script that came from a file must not start on its own before it has been read.
          if (workflow.mode === 'always') { workflow.mode = 'ask'; result.downgraded += 1 }
          next.push({ id: newId(), ...workflow })
          result.added += 1
        }
        return next
      })
      return result
    }
  }
}

// The script is written to a file so that quotes and line breaks reach the shell untouched.
function scriptCommand(script) {
  const windows = process.platform === 'win32'
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pulse-workflow-'))
  const file = path.join(directory, windows ? 'workflow.ps1' : 'workflow.sh')
  const remove = () => fs.rmSync(directory, { recursive: true, force: true })
  if (windows) {
    // The BOM makes Windows PowerShell read the file as UTF-8.
    fs.writeFileSync(file, `\uFEFF$ErrorActionPreference = 'Stop'\n[Console]::OutputEncoding = [Text.Encoding]::UTF8\n${script}\nif ($LASTEXITCODE) { exit $LASTEXITCODE }\n`)
    return { file: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file], remove }
  }
  fs.writeFileSync(file, `${script}\n`)
  return { file: process.env.SHELL || (process.platform === 'darwin' ? '/bin/zsh' : '/bin/bash'), args: ['-l', '-e', file], remove }
}

// A script usually starts other programs: stopping it has to stop those too.
function killTree(child) {
  if (process.platform === 'win32') return execFile('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true }, () => {})
  try { process.kill(-child.pid, 'SIGTERM') } catch {}
}

// Runs one workflow at a time, in the order they were queued. An entry waiting for the user's
// confirmation holds the queue, so that order is kept.
function createWorkflowRunner({ onChange = () => {}, onLog = () => {}, onFinish = () => {} } = {}) {
  const queue = []
  const finished = new Map()
  let current = null

  const view = run => ({ runId: run.runId, workflowId: run.workflow.id, name: run.workflow.name, script: run.workflow.script, project: run.project, event: run.context.event, status: run.status, output: run.output, exitCode: run.exitCode, at: run.at })
  const snapshot = () => [...finished.values(), ...(current ? [current] : []), ...queue].map(view)
  const changed = () => onChange(snapshot())

  function complete(run, status, exitCode = null) {
    Object.assign(run, { status, exitCode, at: new Date().toISOString() })
    finished.set(run.workflow.id, run)
    onLog(`Workflow "${run.workflow.name}" ${status}${status === 'failed' && exitCode !== null ? ` (exit code ${exitCode})` : ''}`)
    onFinish(view(run))
  }

  function start(run) {
    current = run
    run.status = 'running'
    onLog(`Workflow "${run.workflow.name}" started (${run.context.event})`)
    let command
    const done = (status, exitCode) => {
      if (current !== run) return
      command?.remove()
      current = null
      complete(run, status, exitCode)
      pump()
    }
    const append = chunk => {
      const text = chunk.toString()
      run.output = (run.output + text).slice(-OUTPUT_LIMIT)
      if (text.trim()) onLog(text.trimEnd())
      changed()
    }
    try {
      if (!fs.existsSync(run.project)) throw new Error(`The project folder does not exist: ${run.project}`)
      command = scriptCommand(run.workflow.script)
      const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', PULSE_EVENT: run.context.event, PULSE_BRANCH: run.context.branch || '', PULSE_COMMIT: run.context.commit || '', PULSE_TAG: run.context.tag || '' }
      run.child = spawn(command.file, command.args, { cwd: run.project, env, windowsHide: true, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] })
      run.child.stdout.on('data', append)
      run.child.stderr.on('data', append)
      run.child.on('error', error => { append(error.message); done('failed', null) })
      run.child.on('close', code => done(run.stopped ? 'stopped' : code === 0 ? 'succeeded' : 'failed', code))
    } catch (error) {
      append(error.message)
      done('failed', null)
    }
  }

  function pump() {
    if (!current && queue[0]?.status === 'queued') start(queue.shift())
    changed()
  }

  return {
    snapshot,
    enqueue(project, workflow, context, { confirm = false } = {}) {
      // The same workflow can be queued once for each of its events and tags.
      const pending = [current, ...queue].some(run => run && run.project === project && run.workflow.id === workflow.id && run.context.event === context.event && run.context.tag === context.tag)
      if (pending) return onLog(`Workflow "${workflow.name}" is already running or queued`)
      finished.delete(workflow.id)
      queue.push({ runId: newId(), project, workflow: { ...workflow }, context, status: confirm ? 'awaiting' : 'queued', output: '', exitCode: null, at: null })
      pump()
    },
    answer(runId, accept) {
      const index = queue.findIndex(run => run.runId === runId && run.status === 'awaiting')
      if (index < 0) return
      if (accept) queue[index].status = 'queued'
      else queue.splice(index, 1)
      pump()
    },
    stop(workflowId) {
      for (let index = queue.length - 1; index >= 0; index -= 1) if (queue[index].workflow.id === workflowId) queue.splice(index, 1)
      if (current?.workflow.id === workflowId) { current.stopped = true; killTree(current.child) }
      pump()
    },
    stopAll() {
      queue.length = 0
      if (current) { current.stopped = true; killTree(current.child) }
    }
  }
}

module.exports = { EVENTS, MODES, createWorkflowStore, createWorkflowRunner }
