#!/bin/bash
# Installs Billu, or replaces an older copy with the newest release.
# Double-click this file in Finder, open the Install Billu app built from it, or run it from Terminal:
#   curl -fsSL https://raw.githubusercontent.com/thisisaditya17/billu/main/scripts/Install%20Billu.command | bash
#
# It downloads the newest release from GitHub, checks its size, checksum and signature,
# quits the running Billu, swaps the new app into place (keeping all settings), and opens it.
set -euo pipefail
export PATH="/usr/bin:/bin:/usr/sbin:/sbin"

FEED="${BILLU_UPDATE_FEED:-https://github.com/thisisaditya17/billu/releases/latest/download/billu-update.json}"
BUNDLE_ID="com.billu.desktop"
say() { printf '\n🐾 %s\n' "$1"; }
fail() { printf '😿 %s\n\nNothing was changed.\n' "$1" >&2; exit 1; }

# Where Billu lives now, or where a first install goes.
if [[ -n "${BILLU_INSTALL_DIR:-}" ]]; then TARGET_DIR="$BILLU_INSTALL_DIR"
elif [[ -d "/Applications/Billu.app" || ! -d "$HOME/Applications/Billu.app" ]]; then TARGET_DIR="/Applications"
else TARGET_DIR="$HOME/Applications"; fi
APP="$TARGET_DIR/Billu.app"
[[ -d "$TARGET_DIR" && -w "$TARGET_DIR" ]] || fail "Can't write to $TARGET_DIR. Please sign in as an administrator and try again."

# Apple chip or Intel (asked of the hardware, so Rosetta can't fool it).
if [[ "$(sysctl -n hw.optional.arm64 2>/dev/null || echo 0)" == "1" ]]; then ARCH="arm64"; else ARCH="x64"; fi

WORK="$(mktemp -d "${TMPDIR:-/tmp}/billu-install.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT

say "Looking for the newest Billu…"
curl -fsSL --retry 2 "$FEED" -o "$WORK/manifest.json" || fail "Couldn't reach GitHub. Check the internet connection and try again."
field() { plutil -extract "$1" raw -o - "$WORK/manifest.json" 2>/dev/null; }
VERSION="$(field version)" || fail "The release information looks wrong."
FILE="$(field "assets.$ARCH.file")" || fail "Billu $VERSION has no download for this Mac ($ARCH)."
SHA="$(field "assets.$ARCH.sha256")"; SIZE="$(field "assets.$ARCH.size")"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$FILE" =~ ^[A-Za-z0-9._-]+\.zip$ && "$SHA" =~ ^[a-f0-9]{64}$ ]] || fail "The release information looks wrong."

INSTALLED=""
[[ -d "$APP" ]] && INSTALLED="$(plutil -extract CFBundleShortVersionString raw -o - "$APP/Contents/Info.plist" 2>/dev/null || true)"
if [[ -n "$INSTALLED" ]]; then say "You have Billu $INSTALLED. Getting Billu $VERSION…"; else say "Getting Billu $VERSION…"; fi

curl -fL --retry 2 --progress-bar "${FEED%/*}/$FILE" -o "$WORK/$FILE" || fail "The download didn't finish. Please try again."
[[ "$(stat -f %z "$WORK/$FILE")" == "$SIZE" ]] || fail "The download is incomplete. Please try again."
[[ "$(shasum -a 256 "$WORK/$FILE" | cut -d' ' -f1)" == "$SHA" ]] || fail "The download doesn't match the release. Please try again."

say "Unpacking and checking it…"
ditto -x -k "$WORK/$FILE" "$WORK/new" || fail "Couldn't unpack the download."
NEW="$WORK/new/Billu.app"
[[ -d "$NEW" ]] || fail "The download doesn't contain Billu."
codesign --verify --deep --strict "$NEW" 2>/dev/null || fail "The new Billu didn't pass its signature check."
[[ "$(plutil -extract CFBundleIdentifier raw -o - "$NEW/Contents/Info.plist")" == "$BUNDLE_ID" ]] || fail "The download isn't Billu."

if pgrep -xq Billu; then
  say "Saying goodbye to the old Billu for a moment…"
  osascript -e "tell application id \"$BUNDLE_ID\" to quit" >/dev/null 2>&1 || true
  for _ in {1..40}; do pgrep -xq Billu || break; sleep 0.25; done
  pkill -x Billu 2>/dev/null || true
  for _ in {1..20}; do pgrep -xq Billu || break; sleep 0.25; done
fi

# Keep the old copy until the new one is in place, so a failure never leaves you without Billu.
if [[ -d "$APP" ]]; then mv "$APP" "$WORK/previous.app" || fail "Couldn't move the old Billu aside."; fi
if ! ditto "$NEW" "$APP"; then
  rm -rf "$APP"; [[ -d "$WORK/previous.app" ]] && mv "$WORK/previous.app" "$APP"
  fail "Couldn't copy the new Billu into $TARGET_DIR."
fi

say "Billu $VERSION is installed in $TARGET_DIR. Your settings, reminders and special days are kept."
if [[ -z "${BILLU_INSTALL_NO_OPEN:-}" ]]; then open "$APP"; say "Opening Billu ✨"; fi
printf '\nFrom now on Billu updates itself. You can close this window.\n'
