<div align="center">

<img src="docs/icon.svg" width="112" alt="">

# buffcord

**Equicord, buffed.** Plugins for calls, activity and Go Live on Discord, with updates in one click.

[![CI](https://github.com/lsstomas/buffcord/actions/workflows/ci.yml/badge.svg)](https://github.com/lsstomas/buffcord/actions/workflows/ci.yml)
[![License: GPL-3.0](https://img.shields.io/badge/license-GPL--3.0-4659E4)](LICENSE)
[![Equicord](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Flsstomas%2Fbuffcord%2Fmain%2Fupstream.json&query=%24.equicord.version&label=Equicord&color=4659E4)](upstream.json)

[Plugins](#plugins) · [Install](#install) · [Updating](#updating) · [Go Live](#go-live) · [Privacy](#privacy) · [Contributing](CONTRIBUTING.md)

</div>

buffcord is a bundle of 14 plugins for [Equicord](https://github.com/Equicord/Equicord), a Discord client mod: some original, some improved versions of other people's work. It drops into any Equicord source, and every version is checked against one pinned Equicord commit before it is published.

> [!WARNING]
> Client mods break Discord's Terms of Service and can get your account punished. Use these at your own risk, and respect the people you share Discord with.

## Plugins

### Calls and voice

| Plugin | What it does | Origin |
|---|---|---|
| **GoLiveBypass** | Brings back Go Live and camera in Brazil through a WireGuard tunnel for Discord's gateway and media only, with a control panel in the top bar | [GoLiveBypass](https://github.com/bezumiya/GoLiveBypass), modified |
| **VoiceChannelFinder** | Filters the server's voice channel list by person, occupancy and join access, with highlighting and an option to hide other voice channels | Original |
| **VoiceChannelLog** | Saved history of the calls you were in, with filters, search and export | [Equicord](https://github.com/Equicord/Equicord), modified |
| **ToastNotifications** | Adds a toast when someone on your list joins a call | [Equicord](https://github.com/Equicord/Equicord), modified |
| **VoiceFakeDetector** | Marks people shown as muted who are still sending audio | [Endcord](https://github.com/Endcord/Endcord), adapted |

### Fake controls

| Plugin | What it does | Origin |
|---|---|---|
| **FakeControls** | One button next to the camera inside a call for Fake Mute, Fake Deafen, Fake Camera and Fake Screen Share, using Discord's own button, menu and icons | Original |
| **FakeDeafen** | Shows you as muted and deafened while you keep hearing | [fakedeafen](https://github.com/itskonv1/fakedeafen), modified |
| **FakeMedia** | Shows a camera or screen share without sending anything | Original |

### Activity

| Plugin | What it does | Origin |
|---|---|---|
| **ActivityTracker** | Dashboard with voice, messages, reactions, status, profile history and closest contacts for the people you choose | Rewritten from [Discord-Activity-Tracker](https://github.com/elioflex/Discord-Activity-Tracker) |
| **LastOnlineTracker** | Shows when someone went offline, including on their profile | [LastOnlineTracker](https://github.com/k1ng0p/LastOnlineTracker), modified |
| **LastMessageDate** | Finds someone's last message in a server, only when you click | Original |
| **ClientModDetector** | Marks people who left visible traces of a modified client | Original |

### Top bar

| Plugin | What it does | Origin |
|---|---|---|
| **TopBarIcons** | Choose which icons stay in Discord's top bar, which move into the Equicord Toolbox and which hide, Discord's Help and Inbox included | Original |

At first it hides Help and moves the message log of MessageLoggerEnhanced into the Toolbox. Change it under **Choose top bar icons** in the Toolbox, or in the plugin's settings.

### Updates

| Plugin | What it does | Origin |
|---|---|---|
| **ImprovementsUpdater** | An icon in the top bar shows whether Equicord or GoLiveBypass has something new, installs it with one click and goes back to an earlier version. Windows only | Original |

Fake modes are controlled from the eye button next to the camera inside a call. It opens a Discord menu with a checkbox and an icon for each mode, and the button stays highlighted while any mode is on. Errors show under the mode in the menu. Screen share shows "Waiting for Discord" until Discord confirms it, and can be cancelled while waiting. Fake Deafen first mutes the real microphone; you can then control it normally. The old microphone, deafen and camera menu entries have been removed.

## Install

### With an AI agent

Give your agent this:

> Follow docs/installing.md in https://github.com/lsstomas/buffcord to install these plugins.

It builds the pinned Equicord with this bundle, runs the type check and every test, and changes Discord only if everything passes. It backs up Discord's loader and your Equicord settings first, and asks before closing Discord. Your themes, plugin data and options are kept. [docs/installing.md](docs/installing.md) is the full guide, for installing and for repairing an install.

On Windows, builds and backups live in `%LOCALAPPDATA%\EquicordImprovements`, the project's former name. Discord loads the active build from there, so keep that folder.

### By hand

You need an [Equicord source install](https://github.com/Equicord/Equicord) at the commit in `upstream.json`, Node.js 22.12 or newer, pnpm and Git. `install.mjs` warns when the source is at another commit.

```sh
git clone https://github.com/lsstomas/buffcord
node buffcord/install.mjs path/to/Equicord
```

Then, inside the Equicord folder:

```sh
pnpm build
pnpm inject
```

Quit Discord completely from the system tray, then turn the bundle on:

```sh
node buffcord/install.mjs --enable
```

`--enable` turns this bundle's plugins on and keeps every option you already set. `--settings` instead copies all my plugin options, for a fresh install that should match mine. Both write `settings.json`, which Discord overwrites when it exits, so run them with Discord closed. Open Discord again afterwards.

## Updating

On Windows, **ImprovementsUpdater** adds an icon to Discord's top bar, beside GoLiveBypass's shield. A dot means there's something to do. It opens a small window with the state of each part, Equicord and GoLiveBypass, and one button for the next step:

- **Install** appears when this repository has a new version. It builds and tests it in the background, then asks you to restart Discord.
- **Earlier versions** lists your last three, so you can go back to one that worked.

Every day a robot on GitHub tests Equicord's newest version with this bundle. When everything passes, it's published here and **Install** appears. **Needs adjusting** means the bundle has to change first, and **Waiting for a fix** means that Equicord version is broken by itself. A new GoLiveBypass is always adjusted by hand. You need no server and no AI subscription.

What the robot publishes was tested, but nobody read it. If something in Discord looks wrong after an update, go back through **Earlier versions**.

**If you maintain this bundle or a fork**, turn on the maintainer option in ImprovementsUpdater's settings. The icon then gets a dot when something needs adjusting, the window lists what it may break, and **Copy request** gives you the text to paste into your own AI agent. The agent follows [docs/porting.md](docs/porting.md) and stops for your approval before anything reaches `main`. In a fork, change the repository's address in `native.ts` and `store.ts` of `src/userplugins/improvementsUpdater`, and turn on the **Equicord** workflow in the Actions tab.

Equicord's own updater is built out, because it would replace these builds.

## Go Live

GoLiveBypass runs on Windows x64 and Linux x64, and needs a ProtonVPN account or your own WireGuard `.conf` file. Open it from the shield icon in Discord's top bar.

- Press **Go Live** once and it stays on every time Discord opens. The first time, Discord reloads once if your session is blocked, and Windows asks for permission to install WireSock.
- **Turn off** stops the tunnel without restarting Discord. A stream you open after turning it back on goes through the tunnel again.
- Only Discord's gateway and media use the tunnel. Its API, your browser and other apps stay on your normal network.
- While it's on, calls go through the route, so voice has more latency.
- If a route stops responding, or Discord's connection stays down for 15 seconds, it restarts that route and then tries others. If none responds, Discord stays on your normal network and the panel says so.
- Closing Discord doesn't wait for the tunnel: it's asked to stop and the window closes right away.
- The camera and screen buttons stay unlocked with Go Live on or off, as long as the plugin is on.
- Optimize tests routes through the tunnel, so avoid it during a call.
- On Windows with WSL's mirrored networking, installing the WireSock driver can cut WSL's network until you restart.

Auto-update stays off, because an update would replace the control panel.

To reopen setup after **Set up later**, use **Run setup** in the plugin settings, the toolbox or the panel's **Advanced** tab.

What each local revision changed is in [docs/golivebypass.md](docs/golivebypass.md).

## Privacy

Everything these plugins record stays on your device. `settings/settings.public.json` goes through an allowlist that only keeps on and off values and small numbers, so IDs, names and links stay out. Logs, saved images and full backups are never committed.

## Contributing

Bug reports and ideas are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) has the layout, the checks and how to edit a plugin; [docs/porting.md](docs/porting.md) is how the bundle moves to a newer Equicord.

## License and credits

[GPL-3.0](LICENSE), the same as Equicord and Vencord. The authors of the original plugins are credited in the tables above and in each plugin's `UPSTREAM.md`.
