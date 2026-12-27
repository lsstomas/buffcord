# buffcord

A bundle of plugins for Equicord, a Discord client mod. Every user's PC builds and runs whatever is on `main`.

## Pick the guide

- **Install the plugins or repair an install:** [docs/installing.md](docs/installing.md).
- **Bring in a newer Equicord or GoLiveBypass** (a request from ImprovementsUpdater's **Copy request**, or "port"): [docs/porting.md](docs/porting.md).
- **Change a plugin, a test, a tool or a doc:** [CONTRIBUTING.md](CONTRIBUTING.md), which has the layout and the checks.

## Rules for every change

- **`main` waits for the maintainer.** Work on a branch, show the result, and push to `main` after an explicit yes. The one exception is the robot in `.github/workflows/equicord.yml`, which moves only the Equicord pin, and only after every check passed.
- **The repository is public.** Discord IDs, names, logs, `settings.json`, server names and accounts stay on the maintainer's machine. A security finding goes to the maintainer in the conversation, never to an issue, a pull request or a commit.
- **The commit message reaches users.** ImprovementsUpdater shows it before they install. When a change is visible to them, start the body with a `For you:` list of up to three short lines in plain words; otherwise it shows the subject.
- **Text users read is in English**, short, and says what to do next.
- **The Windows folder is still `EquicordImprovements`,** the former name. Discord's loader and every build hold its absolute path, so it stays.
