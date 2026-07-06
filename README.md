# Billu

Billu is a tiny macOS desktop companion built with Electron, React, TypeScript, and Vite.

## Features

- Floating transparent always-on-top pet window
- Smooth Billu sprite animations from the supplied sprite pack
- Hover dance, click tricks, reminders, a 25-minute focus timer with 5-minute breaks, and speech bubbles
- Native macOS notifications and optional reminder/timer sounds
- Settings for size, animation speed, idle behavior, notifications, launch at login, theme, and always-on-top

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
npm run build
```

## Build the macOS DMG

```sh
npm run dist
```

The packaging command builds Apple Silicon and Intel DMGs when the local machine supports both targets. Artifacts are written to:

```sh
release/
```

## Install Billu on a Mac

1. Open the correct DMG from `release/`:
   - `Billu-0.1.0-arm64.dmg` for Apple Silicon Macs.
   - `Billu-0.1.0-x64.dmg` for Intel Macs.
2. Drag `Billu` into `Applications`.
3. Open `Applications`, then open `Billu`.
4. If macOS warns that the app is from an unidentified developer, right-click `Billu`, choose `Open`, then confirm.

For a friendly walkthrough of installing and using Billu, see [docs/user-guide.md](docs/user-guide.md).

## Current Packaging Notes

- App name: `Billu`
- Bundle identifier: `com.billu.desktop`
- App icon: `build/icon.icns`, derived from the supplied Billu thumbnail and stored outside the sprite pack
- Signing/notarization is not configured yet, so local builds are unsigned

## Release QA

- User guide: [docs/user-guide.md](docs/user-guide.md)
- Release checklist: [docs/release-checklist.md](docs/release-checklist.md)
- Troubleshooting: [docs/troubleshooting.md](docs/troubleshooting.md)
