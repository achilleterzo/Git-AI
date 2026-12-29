// Run with: node --test tests/workflows.test.cjs
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createWorkflowStore, createWorkflowRunner } = require('../electron/workflows.cjs')

function folder(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pulse-test-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  return root
}
const workflow = { name: 'Deploy', event: 'PostPush', script: 'echo one', mode: 'always' }

function runner() {
  const waiting = []
  const lines = []
  const instance = createWorkflowRunner({ onLog: line => lines.push(line), onFinish: run => waiting.shift()?.(run) })
  return { instance, lines, finished: () => new Promise(resolve => waiting.push(resolve)) }
}

test('saves, edits and removes workflows per project', t => {
  const store = createWorkflowStore(path.join(folder(t), 'workflows.json'))
  const [saved] = store.save('a', workflow)
  assert.equal(store.save('a', { ...saved, name: 'Renamed' }).length, 1)
  assert.deepEqual(store.list('b'), [])
  store.move('a', 'b')
  assert.equal(store.list('b')[0].name, 'Renamed')
  assert.deepEqual(store.remove('b', saved.id), [])
  assert.throws(() => store.save('a', { ...workflow, event: 'PreCommit' }), /Unknown workflow event/)
})

test('exports and imports, never importing as "always" and skipping duplicates', t => {
  const root = folder(t)
  const source = createWorkflowStore(path.join(root, 'source.json'))
  source.save('a', workflow)
  const text = source.exportText('a')
  const target = createWorkflowStore(path.join(root, 'target.json'))
  assert.deepEqual(target.importText('b', text), { added: 1, skipped: 0, downgraded: 1 })
  assert.equal(target.list('b')[0].mode, 'ask')
  assert.deepEqual(target.importText('b', text), { added: 0, skipped: 1, downgraded: 0 })
  assert.throws(() => target.importText('b', '{}'), /not a Pulse workflows export/)
})

test('runs in the project folder with the event variables', async t => {
  const root = folder(t)
  const { instance, finished } = runner()
  const script = process.platform === 'win32'
    ? 'Write-Output "$env:PULSE_EVENT $env:PULSE_BRANCH città"\nSet-Content out.txt "done"'
    : 'echo "$PULSE_EVENT $PULSE_BRANCH città"\necho done > out.txt'
  const done = finished()
  instance.enqueue(root, { id: '1', name: 'w', script }, { event: 'PostPush', branch: 'main' })
  const run = await done
  assert.equal(run.status, 'succeeded', run.output)
  assert.match(run.output, /PostPush main città/)
  assert.ok(fs.existsSync(path.join(root, 'out.txt')))
})

test('reports the exit code of a failing command', async t => {
  const { instance, finished } = runner()
  const done = finished()
  instance.enqueue(folder(t), { id: '1', name: 'w', script: 'git not-a-command' }, { event: 'Manual' })
  const run = await done
  assert.equal(run.status, 'failed')
  assert.notEqual(run.exitCode, 0)
})

test('a workflow waiting for confirmation holds the queue, and skipping releases it', async t => {
  const root = folder(t)
  const { instance, finished } = runner()
  instance.enqueue(root, { id: '1', name: 'first', script: 'echo 1' }, { event: 'PostPush' }, { confirm: true })
  instance.enqueue(root, { id: '2', name: 'second', script: 'echo 2' }, { event: 'PostPush' })
  assert.deepEqual(instance.snapshot().map(run => run.status), ['awaiting', 'queued'])
  const done = finished()
  instance.answer(instance.snapshot()[0].runId, false)
  assert.equal((await done).workflowId, '2')
})

test('stops a running workflow together with what it started', async t => {
  const { instance, finished } = runner()
  const done = finished()
  instance.enqueue(folder(t), { id: '1', name: 'w', script: 'node -e "setTimeout(()=>{}, 60000)"' }, { event: 'Manual' })
  setTimeout(() => instance.stop('1'), 1500)
  assert.equal((await done).status, 'stopped')
})
