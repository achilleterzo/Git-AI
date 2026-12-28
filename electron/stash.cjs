const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFile } = require('node:child_process')

// A stash is a commit whose parents are: [0] the base commit, [1] the index and,
// only when created with untracked files, [2] a commit holding just those files.
// Its own tree never contains the untracked files, so they need separate handling.
//
// `run(args, env)` runs git in the project and resolves with its trimmed stdout.

// Paths are file names, never glob patterns.
const LITERAL = { GIT_LITERAL_PATHSPECS: '1' }

const splitNul = output => String(output || '').split('\0').filter(Boolean)

async function listStashFiles(run, ref) {
  return splitNul(await run(['stash', 'show', '--include-untracked', '--no-renames', '--name-only', '-z', '--format=', ref]))
}

// Three-way merge of each file on disk with its stashed version. Everything is computed before
// anything is written, so a file that cannot be merged leaves the folder untouched.
async function mergeFiles(root, files, versionsOf) {
  const git = args => new Promise((resolve, reject) => execFile('git', ['-C', root, ...args], { windowsHide: true, encoding: 'buffer', maxBuffer: 128 * 1024 * 1024 }, (error, stdout) => {
    if (error && args[0] !== 'merge-file') return reject(error)
    resolve({ code: error ? error.code : 0, stdout })
  }))
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'pulse-merge-'))
  try {
    const results = []
    const failed = []
    for (const file of files) {
      const { base, theirs } = versionsOf(file)
      // `--filters` gives the content as it is written in the folder (line endings, LFS…).
      const version = async commit => commit ? git(['cat-file', '--filters', `${commit}:${file}`]).then(result => result.stdout).catch(() => null) : null
      const stashed = await version(theirs)
      if (stashed === null) { failed.push(file); continue }
      const paths = ['yours', 'base', 'stash'].map(name => path.join(temporary, name))
      fs.copyFileSync(path.join(root, file), paths[0])
      fs.writeFileSync(paths[1], await version(base) ?? Buffer.alloc(0))
      fs.writeFileSync(paths[2], stashed)
      // Exit code: 0 clean, 1-127 number of conflicts, anything else an error (binary files).
      const { code, stdout } = await git(['merge-file', '-p', '-L', 'your file', '-L', 'base', '-L', 'stash', ...paths])
      if (code < 0 || code > 127 || typeof code !== 'number') failed.push(file)
      else results.push({ file, content: stdout, conflict: code > 0 })
    }
    if (failed.length) throw new Error(`These files cannot be merged (binary, or deleted in the stash): ${failed.join(', ')}. Nothing was changed.`)
    return results
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true })
  }
}

async function restoreStashFiles(run, ref, files, { mode = '' } = {}) {
  // Stash paths are relative to the repository root, which may be above the project folder.
  const root = await run(['rev-parse', '--show-toplevel'])
  const git = (args, env) => run(['-C', root, ...args], { ...LITERAL, ...env })

  const stashHash = await git(['rev-parse', '--verify', ref])
  const baseHash = await git(['rev-parse', `${stashHash}^1`])
  const indexHash = await git(['rev-parse', `${stashHash}^2`])
  const untrackedHash = await git(['rev-parse', '-q', '--verify', `${stashHash}^3`]).catch(() => '')
  const message = await git(['show', '-s', '--format=%s', stashHash])

  const trackedFiles = splitNul(await git(['diff', '--no-renames', '--name-only', '-z', baseHash, stashHash]))
  const untrackedFiles = untrackedHash ? splitNul(await git(['ls-tree', '-r', '-z', '--name-only', untrackedHash])) : []
  const selected = new Set(files)
  const tracked = trackedFiles.filter(file => selected.has(file))
  const untracked = untrackedFiles.filter(file => selected.has(file))
  if (!tracked.length && !untracked.length) throw new Error('The selected files are not in this stash')

  // Never silently overwrite work Git has no copy of: check every file before touching any of them.
  // Committed content can be replaced (it is still in history); anything else cannot.
  const blobAt = (commit, file) => git(['rev-parse', '-q', '--verify', `${commit}:${file}`]).catch(() => '')
  const findBlocked = async () => {
    const blocked = []
    for (const [source, list] of [[stashHash, tracked], [untrackedHash, untracked]]) {
      for (const file of list) {
        if (!fs.existsSync(path.join(root, file))) continue
        const current = await git(['hash-object', `--path=${file}`, '--', file])
        if (current === await blobAt(source, file)) continue
        if (source === stashHash && current === await blobAt('HEAD', file)) continue
        blocked.push(file)
      }
    }
    return blocked
  }

  // `mode` says what to do with the files in the way: nothing is changed without it.
  const blocked = await findBlocked()
  if (blocked.length && !['stash', 'merge'].includes(mode)) return { blocked }

  let merged = []
  if (blocked.length && mode === 'stash') {
    // Git does not stash ignored files, so restoring would still overwrite them.
    const ignored = splitNul(await run(['-C', root, 'check-ignore', '-z', '--', ...blocked]).catch(() => ''))
    if (ignored.length) throw new Error(`Git ignores these files and cannot stash them: ${ignored.join(', ')}. Move them, then restore again. Nothing was changed.`)
    await git(['stash', 'push', '-u', '-m', `Set aside before restoring: ${message}`, '--', ...blocked])
    const left = await findBlocked()
    if (left.length) throw new Error(`Could not set aside: ${left.join(', ')}. Your changes to the other files are in a new stash; nothing was restored.`)
  } else if (blocked.length) {
    merged = await mergeFiles(root, blocked, file => ({
      base: untrackedFiles.includes(file) ? '' : baseHash,
      theirs: untrackedFiles.includes(file) ? untrackedHash : stashHash,
    }))
  }

  const overwrite = list => list.filter(file => !merged.some(item => item.file === file))
  if (overwrite(tracked).length) await git(['restore', `--source=${stashHash}`, '--worktree', '--', ...overwrite(tracked)])
  if (overwrite(untracked).length) await git(['restore', `--source=${untrackedHash}`, '--worktree', '--', ...overwrite(untracked)])
  for (const item of merged) fs.writeFileSync(path.join(root, item.file), item.content)

  // A file left with conflict markers stays in the stash, as with `git stash pop`.
  const conflicts = merged.filter(item => item.conflict).map(item => item.file)
  for (const file of conflicts) selected.delete(file)
  const restoredTracked = tracked.filter(file => selected.has(file))
  const restoredUntracked = untracked.filter(file => selected.has(file))
  if (!restoredTracked.length && !restoredUntracked.length) return { emptied: false, conflicts }

  const stashIndex = async () => (await git(['stash', 'list', '--format=%H'])).split(/\r?\n/).filter(Boolean).indexOf(stashHash)
  const drop = async () => {
    const index = await stashIndex()
    if (index >= 0) await git(['stash', 'drop', `stash@{${index}}`])
  }

  if ([...trackedFiles, ...untrackedFiles].every(file => selected.has(file))) {
    await drop()
    return { emptied: true, conflicts }
  }

  // Rebuild the stash without the restored files, keeping the others.
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'pulse-stash-'))
  const treeWithout = async (name, from, paths) => {
    const env = { GIT_INDEX_FILE: path.join(temporary, name) }
    await git(['read-tree', `${from}^{tree}`], env)
    for (const file of paths) {
      // For a tracked file, "without it" means as it was in the base commit.
      const entry = from === stashHash ? await git(['ls-tree', baseHash, '--', file]) : ''
      if (!entry) await git(['update-index', '--force-remove', '--', file], env)
      else {
        const [mode, , object] = entry.split(/\s+/)
        await git(['update-index', '--add', '--cacheinfo', `${mode},${object},${file}`], env)
      }
    }
    return git(['write-tree'], env)
  }

  try {
    const tree = await treeWithout('tracked', stashHash, restoredTracked)
    let untrackedParent = untrackedHash
    if (restoredUntracked.length) {
      untrackedParent = restoredUntracked.length === untrackedFiles.length
        ? ''
        : await git(['commit-tree', await treeWithout('untracked', untrackedHash, restoredUntracked), '-m', `untracked files of: ${message}`])
    }
    const parents = [baseHash, indexHash, untrackedParent].filter(Boolean).flatMap(parent => ['-p', parent])
    const newStash = await git(['commit-tree', tree, ...parents, '-m', message])
    await git(['stash', 'store', '-m', message, newStash])
    await drop()
    return { emptied: false, conflicts }
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true })
  }
}

module.exports = { listStashFiles, restoreStashFiles }
