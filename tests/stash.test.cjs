// Run with: node --test tests/stash.test.cjs
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { listStashFiles, restoreStashFiles } = require('../electron/stash.cjs')

function repository(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pulse-test-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const git = (args, env) => execFileSync('git', ['-C', root, ...args], { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim()
  const write = (file, text) => { fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); fs.writeFileSync(path.join(root, file), text) }
  const read = file => fs.readFileSync(path.join(root, file), 'utf8')
  git(['init', '-q'])
  for (const [key, value] of [['user.email', 'a@b'], ['user.name', 't'], ['core.autocrlf', 'false']]) git(['config', key, value])
  write('a.txt', 'a\n'); write('b.txt', 'b\n')
  git(['add', '.']); git(['commit', '-qm', 'base'])
  write('a.txt', 'a changed\n'); write('b.txt', 'b changed\n'); write('new one.txt', 'one\n'); write('dir/città [2].txt', 'two\n')
  git(['stash', 'push', '-u', '-q', '-m', 'work'])
  const run = async (args, env) => git(args, env)
  const files = async () => (await listStashFiles(run, 'stash@{0}')).sort()
  const restore = (selected, mode) => restoreStashFiles(run, 'stash@{0}', selected, { mode })
  return { root, git, write, read, files, restore }
}

test('lists tracked and untracked files', async t => {
  const { files } = repository(t)
  assert.deepEqual(await files(), ['a.txt', 'b.txt', 'dir/città [2].txt', 'new one.txt'])
})

test('restoring a tracked file keeps the untracked ones in the stash', async t => {
  const { read, files, restore } = repository(t)
  assert.deepEqual(await restore(['a.txt']), { emptied: false, conflicts: [] })
  assert.equal(read('a.txt'), 'a changed\n')
  assert.deepEqual(await files(), ['b.txt', 'dir/città [2].txt', 'new one.txt'])
})

test('restores untracked files one at a time, then drops the empty stash', async t => {
  const { git, read, files, restore } = repository(t)
  await restore(['dir/città [2].txt'])
  assert.equal(read('dir/città [2].txt'), 'two\n')
  assert.deepEqual(await files(), ['a.txt', 'b.txt', 'new one.txt'])
  await restore(['new one.txt', 'a.txt'])
  assert.equal(read('new one.txt'), 'one\n')
  assert.deepEqual(await files(), ['b.txt'])
  assert.deepEqual(await restore(['b.txt']), { emptied: true, conflicts: [] })
  assert.equal(git(['stash', 'list']), '')
})

test('does not overwrite an existing untracked file', async t => {
  const { write, read, files, restore } = repository(t)
  write('new one.txt', 'mine\n')
  assert.deepEqual(await restore(['a.txt', 'new one.txt']), { blocked: ['new one.txt'] })
  assert.equal(read('new one.txt'), 'mine\n')
  assert.equal(read('a.txt'), 'a\n')
  assert.equal((await files()).length, 4)
})

test('does not overwrite uncommitted changes to a tracked file', async t => {
  const { git, write, read, files, restore } = repository(t)
  write('a.txt', 'mine\n')
  assert.deepEqual(await restore(['b.txt', 'a.txt']), { blocked: ['a.txt'] })
  assert.equal(read('a.txt'), 'mine\n')
  assert.equal(read('b.txt'), 'b\n')
  assert.equal((await files()).length, 4)
  // Staged changes count too: the file on disk is still not committed.
  git(['add', 'a.txt'])
  assert.deepEqual(await restore(['a.txt']), { blocked: ['a.txt'] })
})

test('stash mode sets the files in the way aside, then restores', async t => {
  const { git, write, read, files, restore } = repository(t)
  write('a.txt', 'mine\n'); write('new one.txt', 'my new\n')
  assert.deepEqual(await restore(['a.txt', 'new one.txt'], 'stash'), { emptied: false, conflicts: [] })
  assert.equal(read('a.txt'), 'a changed\n')
  assert.equal(read('new one.txt'), 'one\n')
  assert.equal(git(['show', 'stash@{1}:a.txt']), 'mine')
  assert.equal(git(['show', 'stash@{1}^3:new one.txt']), 'my new')
  assert.equal(git(['stash', 'list']).split('\n').length, 2)
})

test('merge mode combines separate changes and keeps conflicting files in the stash', async t => {
  const { git, write, read } = repository(t)
  const lines = (first, last) => [first, '2', '3', '4', '5', '6', '7', '8', last, ''].join('\n')
  git(['stash', 'drop', '-q'])
  write('a.txt', lines('1', '9')); write('b.txt', 'b\n')
  git(['commit', '-qam', 'lines'])
  write('a.txt', lines('1', 'stashed end')); write('b.txt', 'b stashed\n')
  git(['stash', 'push', '-q', '-m', 'work'])
  write('a.txt', lines('my start', '9')); write('b.txt', 'b mine\n')
  const run = async (args, env) => git(args, env)
  const result = await restoreStashFiles(run, 'stash@{0}', ['a.txt', 'b.txt'], { mode: 'merge' })
  assert.deepEqual(result, { emptied: false, conflicts: ['b.txt'] })
  assert.equal(read('a.txt'), lines('my start', 'stashed end'))
  assert.match(read('b.txt'), /<<<<<<< your file\nb mine\n=======\nb stashed\n>>>>>>> stash/)
  assert.deepEqual(await listStashFiles(run, 'stash@{0}'), ['b.txt'])
})

test('merge mode changes nothing when a file is binary', async t => {
  const { write, read, restore } = repository(t)
  write('a.txt', 'mine\0binary')
  await assert.rejects(() => restore(['a.txt', 'b.txt'], 'merge'), /cannot be merged/)
  assert.equal(read('a.txt'), 'mine\0binary')
  assert.equal(read('b.txt'), 'b\n')
})

test('restores over committed content, as when switching branch', async t => {
  const { git, write, read, restore } = repository(t)
  write('a.txt', 'committed elsewhere\n')
  git(['commit', '-qam', 'other'])
  await restore(['a.txt'])
  assert.equal(read('a.txt'), 'a changed\n')
})

