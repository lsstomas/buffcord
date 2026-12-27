# Updates for Equicord and the bundle

ImprovementsUpdater tells the user, inside Discord, whether there's something new and what the next step is. It installs a new version of this bundle with one click and goes back to an earlier one. A robot on GitHub publishes the Equicord versions that need no change here. Adapting the bundle to the others, and to a newer GoLiveBypass, is the maintainer's work, done by an AI agent they start themselves.

## Problem

An upstream update can break this bundle in three ways, and Equicord's own updater handles none of them:

- **A changed API.** Equicord renames or moves something a plugin here uses. The type check or a suite fails.
- **A silent overwrite.** The bundle replaces three Equicord paths: `voiceChannelLog`, `toastNotifications` and `_api/audioPlayer`. When Equicord fixes one of them, `install.mjs` copies this bundle's version over the fix, and no test fails.
- **A runtime or Windows-only break.** A patch stops matching Discord, or a GoLiveBypass change behaves differently on Windows.

## Solution

**For everyone.** The plugin checks GitHub 30 seconds after Discord opens and every 12 hours. The icon opens a small window under it. The window always shows how buffcord is, its two parts (Equicord and GoLiveBypass), each with its version and state, one sentence and one button:

| State | The part says | Button |
| -- | -- | -- |
| Nothing new | Up to date | Check again |
| `main` has a new version | New | Install, naming the part |
| Installing | Installing | A progress bar takes its place |
| The build failed | Didn't install | Try again, with what happened one click away |
| Installed | Installed | Restart Discord |
| The bundle needs a port | Needs adjusting | Check again; no dot on the icon |
| Equicord doesn't build by itself | Waiting for a fix | Check again; no dot on the icon |

**The robot.** `.github/workflows/equicord.yml` runs every day. When Equicord has a new version, it builds Equicord alone, then with the bundle, the way the plugin does on a PC:

| Result | What happens |
| -- | -- |
| Equicord alone fails | **Waiting for a fix** |
| Equicord changed a path the bundle replaces, or a check fails with the bundle | **Needs adjusting** |
| Everything passes | The pin moves on `main`, and **Install** appears |

It leaves the answer in `status.json` on the `upstream-status` branch, which the plugin reads. After three days without an answer, or in a fork without the robot, the plugin compares Equicord's newest commit with the pin by itself.

**For the maintainer**, with the maintainer option on, a part that needs a port puts a dot on the icon. The window lists what it may break: the check that failed, the replaced plugins that Equicord changed too, and a GoLiveBypass release to merge. **Copy request** copies the text for an AI agent, which follows [porting.md](../porting.md). **Skip this one** silences it until the next version.

## Decisions

| Decision | Why |
| -- | -- |
| No server. The plugin never starts an agent | Anyone can use the bundle without a server or an AI subscription, and the maintainer decides when an agent runs |
| The agent, its model and its effort are chosen where the maintainer starts it | Every AI tool already has that choice, and the plugin doesn't need to know which one it is |
| A port reaches `main` only after the maintainer approves it | `main` is what every user's PC builds and runs |
| The robot publishes an Equicord version nobody read, when every check passes and no replaced path changed | 11 of the first 12 Equicord ports only moved the pin. The checks don't run Discord, so **Earlier versions** is the way back |
| The robot follows Equicord's versions, not its commits | Equicord commits every day. Each update costs every user a build and a restart |
| Equicord's code runs in a job that can't write here, and the job that writes runs nothing from Equicord | A bad upstream commit must not be able to change this repository |
| The robot never merges GoLiveBypass | The bundle's copy is heavily changed, and every release so far needed a merge |
| The bundle pins the Equicord commit it was validated on, and the plugin builds that commit | Only a tested commit may reach Discord |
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
- [ ] The window opens under the icon, and each part shows its own version and state
- [ ] A new Equicord that passes every check reaches `main` without anyone, and **Install** appears
- [ ] One that needs a port says **Needs adjusting**: no dot with the maintainer option off, a dot and **Copy request** with the exact commit when it's on
- [ ] One that doesn't build by itself says **Waiting for a fix**, and the icon has no dot
- [ ] **Skip this one** removes the dot until the next upstream version
- [ ] With a new version on `main`, **Install** builds it while Discord stays usable, and shows its progress
- [ ] A failing step leaves Discord on the running build and shows what happened
- [ ] **Restart Discord** loads the new build, and in a call it asks first
- [ ] **Earlier versions** goes back to a previous build after a confirmation
- [ ] The plugin works the same for someone with no server and no AI subscription
