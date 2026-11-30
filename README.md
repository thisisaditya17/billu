# Billu

Billu is a tiny macOS desktop companion built with Electron, React, TypeScript, and Vite.

## Features

- Floating transparent always-on-top pet window
- Smooth Billu sprite animations from the supplied sprite pack
- Choose Billu or Billy in Settings → Look, with a remembered selection and distinct tricks
- Nuzzles, peeks, scoots, and boops through Play, click surprises, and keyboard shortcuts
- Billy's cheek rub, peekaboo, playful pounce, and paw wave play actual generated frame drawings
- Retina-ready Billy textures with source-preserving scaling and original GIF timing
- Brief hover dances, deliberate click/drag handling, petting, and a Play menu with short routines
- Daily hello, optional local personalization, manual naps, and an optional bedtime schedule
- Focus-aware resting and a focus timer that survives hiding, sleep, and app restart
- Gentle reminders with Done, Snooze 5 min, and a persistent Pending list
- Native macOS notifications and brief optional reminder/timer sounds
- Four settings tabs, reduced motion, keyboard actions, and a menu bar icon with Show Billu
- Event-driven window placement and sprite playback that pauses while hidden

## Assets

The canonical sprite pack lives at:

```sh
assets/billu_sprite_pack/
```

The app uses this pack directly. Do not regenerate, replace, or preprocess the artwork.

Packaged builds copy the sprite pack with `electron-builder` `extraResources` to:

```sh
resources/assets/billu_sprite_pack/
```

Renderer code loads sprite assets through `billu-asset://sprite-pack/...`, so the app has no runtime dependency on the original video or absolute local paths.

Billy's supplied GIF and decoded sprite sheet live in `assets/billy_sprite_pack/`,
packaged at `resources/assets/billy_sprite_pack/` and loaded through
`billu-asset://billy-pack/...`. His original resting artwork and dance retain their
appearance and timing. Custom interactions in `assets/billy_sprite_pack/custom/`
use frame-by-frame drawings generated from an original-only reference template. Billu's
supplied sprite pack remains unchanged. See [Billy's asset notes](assets/billy_sprite_pack/README.md) for the
source and reproducible preparation script. Both cats work offline.

Bundled sounds live at:

```sh
assets/sounds/
```

Packaged builds copy them to `resources/assets/sounds/`, and renderer code loads them through `billu-asset://sounds/...`.

## Development

Install dependencies:

```sh
npm install
```

Run Billu locally:

```sh
npm run dev
```

Validate:

```sh
npm run lint
npm test
npm run build
```

Run the Electron integration checks using temporary preferences:

```sh
npm run test:desktop
```

This opens an isolated Billu instance, checks native window and renderer behavior, and saves screenshots and results under `.artifacts/desktop-smoke/`. It does not use your saved Billu preferences or change launch-at-login settings. The implementation roadmap is in [docs/improvement-roadmap.md](docs/improvement-roadmap.md).

## Build the macOS DMG

```sh
npm run dist
```

The packaging command builds Apple Silicon and Intel DMGs when the local machine supports both targets. Artifacts are written to:

```sh
release/
```

## Release an update

Installed copies of Billu update themselves from this repository's GitHub Releases. To ship a new version:

```sh
npm run release -- 0.1.3 "What's new, in a few words" --publish
```

This bumps the version, builds signed DMGs and update zips for both chips, writes `billu-update.json`, and creates the `v0.1.3` GitHub release (it needs `gh` signed in with push access to the repository). Leave off `--publish` to build only; the script then prints the publish command. The headline appears in Billu's speech bubble when the update is ready.

Billu uses its own small updater rather than Electron's built-in one, because that one requires a paid Apple Developer ID. To test the whole download-verify-swap cycle locally without publishing anything, run `npm run build && node --import tsx scripts/update-qa.ts`.

## Install Billu on a Mac

### The easy way: Install Billu

1. Download **[Install-Billu.zip](https://github.com/thisisaditya17/billu/releases/latest/download/Install-Billu.zip)**. This link always points at the newest release.
2. Open the zip, then double-click **Install Billu**.
3. The first time only, macOS says it can't verify the app (Billu isn't notarized by Apple). Choose **Done**, open **System Settings → Privacy & Security**, click **Open Anyway** next to Install Billu, and confirm.

It downloads the newest Billu for your Mac (Apple chip or Intel), checks its size, checksum and signature, quits any running Billu, replaces the old copy (settings, reminders and special days are kept) and opens it. If anything fails, the old Billu is left as it was. After that, Billu updates itself.

Prefer Terminal? This does the same with no security prompt at all:

```sh
curl -fsSL https://raw.githubusercontent.com/thisisaditya17/billu/main/scripts/Install%20Billu.command | bash
```

The installer is built from [`scripts/Install Billu.command`](scripts/Install%20Billu.command) and [`scripts/installer/`](scripts/installer/); `npm run release` attaches it to every release.

### From a DMG

1. Open the correct DMG from `release/`:
   - `Billu-0.2.0-arm64.dmg` for Apple Silicon Macs.
   - `Billu-0.2.0-x64.dmg` for Intel Macs.
2. Drag `Billu` into `Applications`.
3. Open `Applications`, then open `Billu`.
4. If macOS says it can't verify Billu, choose Done, then open System Settings → Privacy & Security and click Open Anyway.

For a friendly walkthrough of installing and using Billu, see [docs/user-guide.md](docs/user-guide.md).

## Current Packaging Notes

- App name: `Billu`
- Bundle identifier: `com.billu.desktop`
- App icon: `build/icon.icns`, derived from the supplied Billu thumbnail and stored outside the sprite pack
- Builds are ad-hoc signed (free, no Apple account); they are not notarized, so the first launch of a downloaded app needs System Settings → Privacy & Security → Open Anyway

## Release QA

- User guide: [docs/user-guide.md](docs/user-guide.md)
- Release checklist: [docs/release-checklist.md](docs/release-checklist.md)
- Troubleshooting: [docs/troubleshooting.md](docs/troubleshooting.md)
