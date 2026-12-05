[中文](README.md) | [English](README.en.md)

# DSH Desktop Plus

DeepSeek Harness as a desktop app — plus remote access that lets a phone browser connect straight to it.

The official Harness ships as a browser UI only. Plus adds two things: a **desktop shell** (tray, notifications, downloads, logs), and the **remote access** that lets a phone browser connect to it.

## Install

A release carries the desktop installers:

| Platform | Artifact |
| --- | --- |
| macOS (Apple Silicon) | `.dmg` / `.zip` |
| Windows (x64) | `.exe` installer |
| Linux (x64) | `.AppImage` / `.tar.gz` |

Builds are unsigned: on macOS right-click → Open the first time; on Windows pick "More info → Run anyway" in SmartScreen.

## Connect a phone to your computer

Open the desktop "Remote access" panel and it shows an address plus a QR code. Scan it once — after that the phone reconnects without a token.

> Remote devices (multi-device pairing, remote workspaces and mirrored sessions) are experimental: incomplete, and they may not work.

- Works on the LAN, or through a cloudflared / cpolar tunnel from outside.
- The phone talks to the desktop over a single connection: the page carries a signed token straight back to the desktop and compression is terminated there — the same shape as a browser hitting that machine.
- Settings, plugin pages and theming behave the same remotely; plugin assets on other local ports are mapped automatically.
- Drops recover on their own; a reconnecting device replaces its previous connection instead of tripping the "second socket refused" path.

## Desktop

- **Tray as the control surface** — show / hide (or start) for the main window sits at the top level, each remote-device window gets its own entry (with restart of that device's remote desktop), while restart and quit are the app-level entries.
- **Startup choreography** — tray → splash → host → window, with failures explained on the splash instead of a black box.
- **Notifications and focus** — per-scenario toggles for task completion, pending approvals, session errors and finished downloads; quiet hours, full-screen silence, sleep inhibition while tasks run, custom sounds.
- **Downloads** — browser downloads land in one queue with live progress and speed; pause, resume and cancel really work; history survives restarts.
- **Logs and diagnostics** — multi-source log core with level filters, daily/size rotation and gzip archives; one-click diagnostic bundle.
- **Settings** — lane port, notifications, proxy, sleep inhibition, launch at login, developer tools, privacy and telemetry switches.
- **Experimental features** — Computer Use (macOS) and the other official experimental components are available straight from the plugin page.
- 8 installer and in-app locales; the sidebar shows the Plus build version.

## Versions and updates

Versions are `X.Y.Z[-pre].plus.N` (the official version plus a plus counter), written into the installers and the about page. Update checks point at this repository's GitHub Releases.

## For maintainers

### Layout

```
dsh-desktop-plus/
├─ upstream/         official DeepSeek Harness source snapshot (byte-identical, the only copy)
├─ packages/plus/    our capability packages
│  ├─ desktop-shell/          shell services: core, tray, notifications, downloads, logs, runtime
│  ├─ desktop-plugin/         desktop settings panel as a dsh plugin (page → shell via shell.invoke)
│  └─ desktop-remote-access/  remote access host (**git submodule**; source lives in hyperion2144/dsh-remote-access and is released there): lane reverse proxy, pairing, direct tokens, compression
├─ mobile/           design records for the remote-access connection (not product code)
├─ scripts/plus/     generators, the patch set and the upstream sync scripts
└─ .github/          verification, packaging and release pipelines
```

`main` has an orphan-root history: upstream lives as a snapshot under `upstream/` and every sync commit replays it, so the history never carries upstream's twenty-thousand-plus commits. Our changes to upstream exist only as patches in `scripts/plus/hooks/`, replayed at build time. The cost is that the root `pnpm-workspace.yaml`, `pnpm-lock.yaml` and `.gitignore` are owned here and regenerated on sync.

### Common commands

```sh
git submodule update --init --recursive  # submodule contents (run right after cloning)
pnpm run patches:apply        # replay the desktop patch set onto upstream/ (required before building)
pnpm install                  # install
pnpm run typecheck:plus       # typecheck our packages
pnpm run test:plus            # unit tests for our packages
pnpm run verify:patches       # upstream/ matches the official tree and every patch replays
pnpm run sync:upstream        # follow a new upstream release
```

### Packaging and releasing

- **Package Desktop** (manual dispatch) produces unsigned installers for three platforms as workflow artifacts; `linux-x64` is a target upstream does not ship and that we add.
- **Releasing** pushes a tag `v<X.Y.Z[-pre].plus.N>`: `Release Desktop` creates the release and uploads desktop assets. `scripts/plus/version.mjs` derives and validates the version — do not use `+plus.N` build metadata, `electron-updater` ignores it.
- **Re-cutting** the same tag again covers assets and notes and forces the release back to published; deleting first is no longer needed.
- Release notes come from `CHANGELOG.md`: either its unreleased section or the published section for that version.

### Touching upstream code

Change as little as possible. Anything you must change belongs in a patch under `scripts/plus/hooks/`, and it has to keep replaying under `pnpm run verify:patches` — a patch that stops replaying breaks the sync. Unpatched edits inside `upstream/` vanish silently on the next sync.
