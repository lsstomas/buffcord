# Updates for Equicord and the bundle

ImprovementsUpdater tells the user, inside Discord, whether there's something new and what the next step is. It installs a new version of this bundle with one click and goes back to an earlier one. Adapting the bundle to a newer Equicord or GoLiveBypass is the maintainer's work, done by an AI agent they start themselves.

## Problem

An upstream update can break this bundle in three ways, and Equicord's own updater handles none of them:

- **A changed API.** Equicord renames or moves something a plugin here uses. The type check or a suite fails.
- **A silent overwrite.** The bundle replaces three Equicord paths: `voiceChannelLog`, `toastNotifications` and `_api/audioPlayer`. When Equicord fixes one of them, `install.mjs` copies this bundle's version over the fix, and no test fails.
- **A runtime or Windows-only break.** A patch stops matching Discord, or a GoLiveBypass change behaves differently on Windows.

## Solution

**For everyone.** The plugin checks GitHub 30 seconds after Discord opens and every 12 hours. The window always shows one sentence and one button:

| State | Button |
| -- | -- |
| Nothing new | Check again |
| Upstream is out, the bundle isn't adjusted yet | Check again; no dot on the icon |
| `main` has a new version | Install |
| Installing | The button is the progress bar |
| The build failed | Try again, with what happened one click away |
| Installed | Restart Discord |

**For the maintainer**, with the maintainer option on, a new upstream puts a dot on the icon. The window lists what it may break: the replaced plugins that Equicord changed too, and a GoLiveBypass release to merge. **Copy request** copies the text for an AI agent, which follows [porting.md](../porting.md). **Skip this one** silences it until the next version.

## Decisions

| Decision | Why |
| -- | -- |
| No server. The plugin never starts an agent | Anyone can use the bundle without a server or an AI subscription, and the maintainer decides when an agent runs |
| The agent, its model and its effort are chosen where the maintainer starts it | Every AI tool already has that choice, and the plugin doesn't need to know which one it is |
| A port reaches `main` only after the maintainer approves it | `main` is what every user's PC builds and runs |
| The bundle pins the Equicord commit it was validated on, and the plugin builds that commit | Only the reviewed commit may reach Discord |
| A commit that only changes docs or tests isn't an update | It would build the same thing |
| The loader is rewritten in place, then read back and restored if it doesn't match | With Discord open, Windows allows overwriting the loader but refuses renaming it. A loader that points nowhere starts Discord without Equicord |
| Both loader forms are handled: an asar file and a folder with `index.js` | Equilotl writes the first, and Equicord's host re-patch writes the second |
| The PC build runs the steps of [installing.md](../installing.md), with `--disable-updater` | Equicord's own updater would replace this build |
| pnpm runs at the exact version in Equicord's `packageManager`; Node and Git come from the system | `npm exec … -- pnpm` loses its arguments under Windows PowerShell 5.1, and Discord's executable isn't a Node runtime |
| A build carries a record of its commits, versions and checks. An unfinished one is never offered, and the next cleanup removes it | Closing Discord mid-build leaves an unfinished folder |
| Up to three builds are kept, and removing the others runs in the background under the update lock | Going back needs them. A synchronous removal froze Discord |
| New plugins are turned on inside Discord before the restart | A running Discord overwrites `settings.json` when it exits |
| The managed folder keeps its former name, `EquicordImprovements` | Discord's loader and every build's Git worktree hold its absolute path |

## Out of scope

- **Linux and macOS:** the window checks for updates there, but installing goes through [installing.md](../installing.md).
- **First install:** it goes through [installing.md](../installing.md).
- **GoLiveBypass pre-releases:** only stable releases are ported.

## Definition of done

- [ ] With nothing new, the window says so and the icon has no dot
- [ ] With a new Equicord and the maintainer option off, the window says it's out and the icon has no dot
- [ ] With the maintainer option on, it lists the replaced plugins that changed, and **Copy request** names the exact commit
- [ ] **Skip this one** removes the dot until the next upstream version
- [ ] With a new version on `main`, **Install** builds it while Discord stays usable, and shows its progress
- [ ] A failing step leaves Discord on the running build and shows what happened
- [ ] **Restart Discord** loads the new build, and in a call it asks first
- [ ] **Earlier versions** goes back to a previous build after a confirmation
- [ ] The plugin works the same for someone with no server and no AI subscription
