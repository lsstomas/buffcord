# Contributing

Thanks for helping. These plugins see people's calls and activity, so the rule about data matters as much as the code.

## Never share real data

Keep Discord IDs, names, message contents, logs, `settings.json` and the `Equicord Logs` folder out of issues, pull requests and commits. The checks look for IDs, but they can't recognize a name or a screenshot.

## Layout

```
src/        Mirrors Equicord's src folder, so it can be copied straight over
patches/    The change to LastOnlineTracker
settings/   My plugin options, without personal data
tests/      Tests, which run from Equicord's scripts folder
tools/      Maintainer tools for syncing, privacy checks, pins, build records and the Equicord robot
docs/       Guides for installing and porting, and the spec for updates
upstream.json  The Equicord commit and GoLiveBypass release this bundle was validated on
install.mjs Installs everything into an Equicord source, and turns the bundle on
AGENTS.md   Where an AI agent starts: which guide to follow, and the rules
```

`ActivityTracker` depends on files in `voiceChannelLog`. `FakeControls` depends on `FakeMedia` and `FakeDeafen`, so install them together. `install.mjs` does this for you.

`src/equicordplugins` replaces ToastNotifications, VoiceChannelLog and AudioPlayerAPI. A port to a newer Equicord brings upstream's fixes to these files into the copies here, following [docs/porting.md](docs/porting.md).

`LastOnlineTracker` has no license file, so only my change is stored here. The installer downloads the author's original and applies the patch.

GoLiveBypass's Proton helper is a 14 MB prebuilt file, so it isn't stored here either. On Windows, the installer downloads it from the author's release and checks its SHA-256.

## Editing a plugin

Edit the plugins here, in `src/`. `install.mjs` copies them into a build.

If you edited a plugin inside a build instead, bring it back with `sync.mjs`, which also regenerates the filtered settings and stops if it finds anything personal:

```sh
EQUICORD_SOURCE=path/to/build node tools/sync.mjs
git config core.hooksPath .githooks
```

The hook repeats the privacy check before every push and checks `upstream.json`. `node tools/settings.test.mjs`, `node tools/privacy.test.mjs` and `node tools/upstream.test.mjs` cover the settings merges, the privacy filter and the pins.

## Checks

CI runs these on every push and pull request. They need only Node.js 22.12 or newer:

```sh
node tools/check.mjs
for test in tools/*.test.mjs; do node "$test"; done
```

The tests in `tests/` run inside an Equicord build that has this bundle. Step 3 of [docs/installing.md](docs/installing.md) shows how to make one and run them. Clone Equicord with its `origin` remote, because its build reads it.

## Pull requests

Branch from `main` and keep one change per pull request, with a test for each bug fix. Write code, commits and docs in English. When users will notice the change, start the commit body with a `For you:` list, as [docs/porting.md](docs/porting.md#record) shows: ImprovementsUpdater displays it before they install.
