# Pulse Git AI

**Artist oriented. Lazy oriented. Developer controlled.**

Pulse Git AI is a lightweight desktop Git client focused on fast repository management and AI-assisted workflows.

It is designed for the part of Git that tends to become tedious after large refactors: reviewing changed files, selecting exactly what belongs in a commit, understanding diffs, and producing clear commit messages without losing control over what is actually committed.

Pulse does not decide what you want to commit. You select the files. AI analyzes the selected changes and helps describe them.

It is especially comfortable for artists, game developers and technical creatives working with repositories that contain not only code, but also textures, audio, 3D assets and Git LFS-managed files.

And it is deliberately **lazy-oriented**.

Not "hide Git from me" lazy.

More like:

> "I just changed twelve files, added four more, deleted two, and I really don't want to reconstruct all of that just to write a decent commit message."

Select the files, click Commit, let Pulse inspect the actual diff together with added and deleted files, review the generated message, and commit.

The final decision always remains yours.

There is also a very specific workflow Pulse tries to make less annoying:

> You start working.  
> You enter hyperfocus.  
> Forty minutes later you realize you are still on the wrong branch.

Instead of turning that into a small Git archaeology session, Pulse provides stash, AI-generated stash descriptions, branch switching and selective restore workflows aimed at getting the work where it was supposed to be.

**ND-friendly by accident. Or maybe not.**

ADHD tax: reduced.  
Git knowledge: still useful.  
Shame: optional.

## Features

### Repository monitoring

Add local repositories and keep their working state visible in real time.

Pulse tracks:

- modified files
- added and untracked files
- deleted files
- current branch
- incoming and outgoing commits
- Git LFS status

Repositories can also be initialized directly from Pulse or checked out from a remote URL.

### Projects

Each project has a name and an icon. A new project can point at an existing folder, or take a repository URL: Pulse then checks it out directly into the project path (no extra subfolder is created).

Projects whose folder was moved or deleted are flagged. When removing a project you can also move its folder to the system trash.

![Pulse home](screenshots/Home.png)

### AI-assisted commits

Select the files that belong together and generate a commit message from their actual changes.

Pulse uses the selected diff together with added and deleted files to generate concise commit messages suitable for Conventional Commits.

The generated message remains editable before committing.

![Changes and commit workflow](screenshots/Changes.png)

Typical workflow:

```text
Select files
    ↓
Review diff
    ↓
Generate commit message
    ↓
Edit if needed
    ↓
Commit
```

Commit amend is also supported for the latest local commit.

From the same view you can:

- commit and push in one step
- let AI split the selected files into several planned commits, and review them before committing
- record a move, by selecting one deleted and one added file
- revert or discard changes
- add files, folders or extensions to `.gitignore`, and stop tracking what is now ignored
- undo a commit that has not been pushed yet, keeping its changes

### Branch management

Switch between local and remote branches directly from the repository toolbar, create or rename a branch and connect the `origin` remote.

The Branches view adds:

- fetch, checkout of remote branches and deletion of merged local branches
- merge, with conflict resolution (keep mine, take theirs, or mark a manually edited file as resolved), then complete or abort
- **Branch from changes**: move uncommitted work to a new branch started from the branch you choose, with an AI-suggested name

Pulse can also stash current changes before switching branches, making it easier to recover work started on the wrong branch.

![Switch branch](screenshots/Switch%20Branch.png)

### Stash management

Pulse provides a dedicated stash workflow instead of treating the stash as an opaque stack.

Supported operations include:

- create stashes including untracked files
- AI-generated stash messages
- restore a complete stash
- restore only selected files from a stash
- restore multiple stashes
- merge multiple stashes into a new stash
- AI-generated messages for merged stashes
- delete individual or multiple stashes

When uncommitted changes are in the way of restoring selected files, Pulse asks what to do instead of overwriting them: set them aside in a new stash, or merge.

This makes stashes usable as temporary structured work rather than a collection of anonymous `WIP on branch` entries.

![Stash management](screenshots/Stash.png)

### Commit history and tags

Browse local commit history and unpublished commits.

Pulse supports:

- local commit history
- pending commits not yet pushed
- tag creation
- annotated tags
- tag publishing
- moving a tag to another commit, optionally force-pushing it
- local tag deletion
- amend of the latest commit message
- release tag generation

When AI is enabled, Pulse can analyze changes since the previous release and propose a release tag and release message.

![Commit history](screenshots/History.png)

### Workflows

Run your own shell scripts after a Git action made in Pulse. Actions made from a terminal or another client do not start them.

| Event | Runs after |
| --- | --- |
| Post Commit | a commit |
| Post Push | a push |
| Post Pull | a pull |
| Post Merge | a merge |
| Post Tag | a tag is created or moved |
| Post Tag Push | a tag is pushed to `origin` |
| Post Checkout | a branch switch |

A workflow can follow more than one event, and runs once for each. Its **Execution** setting is *Ask to execute* (default), *Always* or *Never*; any workflow can also be started with **Run now**.

Events whose action had nothing to do (an up-to-date pull, a switch to the current branch) are skipped unless **Run even without changes** is on.

Scripts run in the project folder, with PowerShell on Windows and your login shell elsewhere. They receive `PULSE_EVENT` (the event name without spaces, such as `PostTagPush`), `PULSE_BRANCH`, `PULSE_COMMIT` and, for tag events, `PULSE_TAG`.

Workflows are stored in the application data, never inside the repository, so cloning a repository cannot bring commands with it. They can be exported and imported as JSON; imported workflows set to *Always* are switched to *Ask to execute*.

### Git LFS

Git LFS can be enabled and managed directly from Pulse.

The LFS view provides:

- repository LFS status
- tracked patterns
- adding new LFS patterns
- removing existing patterns
- list of files currently managed by LFS

Patterns are applied using the native Git LFS configuration rather than maintaining a separate Pulse-specific configuration.

![Git LFS](screenshots/LDF-1.png)

![Git LFS details](screenshots/LDF-2.png)

### Integrated terminal

Pulse includes an embedded terminal opened directly in the active repository directory.

On Windows it uses PowerShell through a native PTY, so normal Git commands and project tooling remain available without leaving the application.

![Integrated console](screenshots/Console.png)

### Git remote operations

Common repository operations are available directly from the UI:

- pull
- push
- branch switch
- remote branch checkout
- revert selected changes

The application also displays incoming and outgoing commit counts for the current tracking branch.

## AI

Pulse supports four AI providers:

- Ollama, running locally through its HTTP API
- Ollama Cloud, using an API key stored with the operating system credential protection
- Codex CLI, using the ChatGPT OAuth login
- Claude CLI, using the Claude OAuth login

Configure the AI provider, model and reasoning options from:

```text
File → Settings…
```

Ollama requires a running local Ollama service and a model. Ollama Cloud
requires an API key from `ollama.com`; Pulse stores it separately from the
settings file using Electron's encrypted secure storage. Codex and Claude
require their respective command-line clients to be installed and available
on the system `PATH`. Use the Login button in Settings to start the OAuth
flow for the selected CLI, then refresh its status after completing the
browser login. Pulse does not store or handle OAuth tokens.

AI is used as an assistant for operations such as:

- commit message generation
- stash message generation
- merged stash message generation
- release tag and release message generation
- planned commits
- branch name suggestions
- `.gitignore` proposals, from **File → AI .gitignore Assistant…**

The language of generated messages is chosen in Settings, and AI can be switched off entirely.

Git operations themselves remain explicit and under user control.

## Requirements

- Git
- Node.js
- Ollama, if the Ollama provider is selected
- an Ollama Cloud API key, if the Ollama Cloud provider is selected
- Codex CLI, if the Codex provider is selected
- Claude CLI, if the Claude provider is selected
- Git LFS, if LFS features are required

Desktop builds are available for Windows, macOS and Linux. Git must be installed and available on the system `PATH`; Git LFS is required only for repositories that use LFS. The integrated terminal uses PowerShell on Windows and the user's default shell on macOS/Linux.

## Development

Install dependencies:

```bash
npm install
```

Start Vite and Electron in development mode:

```bash
npm run dev
```

Build the frontend:

```bash
npm run build
```

Build the Windows desktop installer:

```bash
npm run dist:desktop
```

Build the macOS desktop package (run on macOS):

```bash
npm run dist:mac
```

Build Linux packages (`AppImage` and `deb`, run on Linux):

```bash
npm run dist:linux
```

Run the Electron application against an existing build:

```bash
npm start
```

Check the Electron sources and run the tests:

```bash
npm run lint
node --test tests/*.test.cjs
```

## Tech stack

- Electron
- React
- Vite
- Tailwind CSS
- xterm.js
- node-pty
- Ollama
- Codex CLI
- Claude CLI
- native Git CLI

## Philosophy

Pulse Git AI is not intended to replace Git or hide how Git works.

Its goal is to remove repetitive work around Git while keeping the developer in control of repository state and commit boundaries.

The AI describes the work.

You decide what the work is.

## License

See [LICENSE](LICENSE) for the applicable license terms.

## Support

If you find this project useful and want to support its development:

[![Buy me a coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-FFDD00?style=for-the-badge&logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/achilleterb)
