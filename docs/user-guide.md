# Billu User Guide

Billu is a tiny desktop companion for your Mac. He reacts when invited, keeps you company during focus sessions, and quietly holds onto reminders until you are ready.

## Choose Billu or Billy

Open **Settings → Look → Your companion** to choose between Billu, the purple daydreamer, and Billy, the dancing cat. You can also choose `Choose cat…` from the pet or menu bar menus. Use the arrow keys while a cat's radio button is focused to change your choice.

Your selected cat appears immediately and is remembered when you reopen the app. Switching cats keeps your timers, reminders, preferences, and nap state. One cat accompanies you at a time.

Billy keeps the supplied dancing-cat GIF for his original dance, with derived **Side-step**, **Bunny hop**, and **Wiggle turn** moves, plus happy, rest, celebration, and reminder responses. His playful reactions settle back into a quiet pose. The `Play` menu and `Favorite trick` choices follow your selected cat. Billu keeps his original artwork and animations.

The interactions below work with either cat. Menus use your chosen cat's name, such as `Pet Billy`, `Show Billy`, and `Wake Billy`.

Billy also has four custom interactions: **Cheek rub**, **Peekaboo**, **Playful pounce**, and **Paw wave**. These use separately generated pose drawings, referenced directly to the original GIF's colours, texture, face, and outline. The app plays the drawings as a sprite sequence; it does not warp, bend, or morph the original frame to create them. Cheek rub, peekaboo, and paw wave have 16 frames; pounce has 15 curated frames. Choose them in **Play**, press their keyboard shortcuts, or discover them in click surprises. Petting alternates his happy dance with a cheek rub. Each interaction plays once before he settles again.

Billy's custom interactions use high-resolution transparent sprite sheets prepared for Retina displays. His original idle pose, dance, other existing moves, and picker image keep the supplied GIF artwork; the small source GIF still limits their visible detail. Billu's **nuzzle**, **peek**, **scoot**, and **boop** continue to use gentle movements of his original artwork.

## Install Billu on Mac

The easiest way, which also replaces an older Billu: download **[Install-Billu.zip](https://github.com/thisisaditya17/billu/releases/latest/download/Install-Billu.zip)**, open it, and double-click **Install Billu**. The first time, macOS asks you to allow it: choose **Done**, then **System Settings → Privacy & Security → Open Anyway**. Billu downloads, checks itself, keeps your settings, and opens.

Or paste this into **Terminal** and press Return (no security prompt):

```sh
curl -fsSL https://raw.githubusercontent.com/thisisaditya17/billu/main/scripts/Install%20Billu.command | bash
```

Or install from a DMG:

1. Choose the right DMG for your Mac: `Billu-0.2.0-arm64.dmg` for Apple Silicon or `Billu-0.2.0-x64.dmg` for Intel.
2. Open the DMG and drag `Billu` into `Applications`.
3. Open Billu from `Applications`.

Billu isn't notarized by Apple. If macOS says it can't verify Billu, choose Done, then open System Settings → Privacy & Security and click Open Anyway.

## Move and Play

Click and drag Billu to move him. Small pointer movements during a click leave him in place. A real drag does not trigger a click trick or open Settings.

- Hover briefly to invite a little dance. By default, Billu dances twice, then settles until the pointer leaves and returns. Moving away ends the hover dance.
- Click once for a surprise trick. The single-click response waits briefly to distinguish a double-click.
- Double-click to open Settings.
- Right-click to open the menu. It is grouped into sections: special days coming up, your cat (with a row of quick trick buttons: pet, wave, jump, spin and dance — hover one to see its name), Focus, and the app items. Only the timer controls that make sense right now are shown, and the Focus heading tells you how long is left.

Choose `Pet Billu` for alternating happy responses and cozy nuzzles, with at least 10 seconds between petting responses. To try petting with the pointer, enable `Pet with gentle pointer strokes` under Settings → Companion. Pause over Billu, then move slowly back and forth over the middle of his body without pressing a mouse button. The gesture needs two deliberate direction changes. It is off by default and never moves the window.

The trick buttons cover your cat's wave, jump and spin moves plus `Dance`; `More Play` offers four interaction moves, `Happy`, `Surprise Me`, and `Little Routine`. The app's `Companion` → `Play` menu lists every move. The routine plays a wave followed by a happy response. Click surprises choose from seven moves, avoid immediately repeating the last surprise, and give your favorite trick an extra chance. Each cat finishes one reaction at a time; repeated requests do not build a queue. Reminder animations take priority.

Billu's reactions use the supplied Billu sprite pack, including its Happy animation.

## Keyboard and Menus

When the pet has keyboard focus, use these shortcuts:

| Key | Billu | Billy |
| --- | --- | --- |
| Enter | Pet Billu | Pet Billy |
| Space | Surprise trick | Surprise trick |
| B | Nose boop | Paw wave |
| C | Curious peek | Peekaboo |
| S | Little scoot | Playful pounce |
| H | Gentle nuzzle | Cheek rub |
| N | Nap Time | Nap Time |
| W | Wake Billu | Wake Billy |

The right-click menu and Billu's menu bar icon provide pet actions, timer controls, reminders, Settings, `Hide for an Hour`, About, and Quit; the menu bar icon also offers `Show Billu`. The app's `Companion` menu also provides pet actions. With Billu active, `⌘⇧B` shows Billu and `⌘,` opens Settings.

## Hello, Nap, and Wake

On the first eligible launch of each local day, Billu gives a hello wave. He skips it during focus, a nap, or an active priority animation, and does not repeat it each time he is shown or your Mac wakes. Under Settings → Companion, you can disable `A hello each day`, turn off `Little speech bubbles`, or add an optional name for greetings.

Choose `Nap Time` to invite a goodnight wave and let Billu rest until you choose `Wake Billu`. While he naps, the menu offers `Wake Billu` in place of `Nap Time`. A manual nap is remembered when the app reopens. Explicit play requests can still get a short response before he returns to resting.

An optional `Bedtime schedule` is available under Settings → Companion and is off by default. Set different sleep and wake times using your Mac's local time; the interval can cross midnight. `Wake Billu` overrides the current scheduled nap until its next boundary. A manual nap remains in effect until you wake him.

Napping changes Billu's resting behavior. Reminders and notifications keep their own settings.

## Special Days

Open Settings → Special days to add anniversaries, birthdays, or any other yearly date. Billu celebrates on the day with a little message, counts the years for anniversaries when you enter the original year, and gives a quiet heads-up a week and a day before. Each day can have its own message; it appears even when everyday speech bubbles are off. Days that fall on 29 February are celebrated on the 28th in other years.

Right-click Billu (or use the menu bar icon) to see special days coming up in the next month. On the day itself, choose **Celebrate** to see the celebration again.

## Focus Timer

Choose `Start Focus Session` from the right-click menu or menu bar icon. The default is 25 minutes of focus followed by a 5-minute rest. Change these under Settings → Focus; changes apply to the next session. Long breaks remain reserved for a future version.

During focus, Billu rests quietly and does not start hover dances or sleepy idle routines. Set `While you focus` to `Rest quietly` for the sleepy pose or `Keep me company` for idle. An explicit pet or Play request can still receive a brief response.

While a session runs, the menu shows `Pause` (or `Resume`), `Skip to Break` (or `Skip Break`), and `Stop Timer`. Completing or skipping focus starts a rest session. Completing rest returns the timer to idle. A completion alert appears with a brief celebration when Billu is visible; click the alert to dismiss it, or let it disappear after about 12 seconds.

Running and paused sessions are saved. Hiding Billu does not pause the timer. After an app restart or Mac sleep, an overdue focus session completes once and starts a fresh rest session; Billu does not fast-forward through unattended focus cycles. An explicitly paused session stays paused.

## Reminders

Choose `Reminders…` and enter a title, date, time, and repeat option: once, daily, or weekly. A due reminder appears with a brief reminder animation and a macOS notification when notifications are enabled and allowed.

The reminder alert has two actions:

- `Done` completes a one-time reminder or advances a repeating reminder to its next future occurrence.
- `Snooze 5 min` schedules another presentation five minutes later.

If you leave an alert alone, it disappears after about 12 seconds and stays in `Reminders…` → `Pending`. It is not automatically completed or snoozed, and it does not keep sounding. Pending reminders survive an app restart and keep their `Done` and `Snooze 5 min` actions. Overlapping reminders are kept in the list without a queue of repeated alerts.

## Settings

Double-click Billu or choose `Settings` from a menu. Settings are arranged in four tabs:

| Tab | Controls |
| --- | --- |
| Look | Billu or Billy, pet size, animation speed, idle behavior, reduced motion |
| Companion | Hover style, optional pointer petting, daily hello, speech bubbles, favorite trick, greeting name, optional hop after moving, bedtime schedule, reset personal touches |
| Focus | Focus duration, rest duration, resting style during focus |
| App | Always on top, launch at login, notifications, sound, theme |

Most settings apply immediately. Use the arrow keys to switch between focused settings tabs; Home and End select the first and last tab.

`When you hover` offers `A little dance` (two cycles), `Keep dancing` (continuous while hovered), or `Stay settled` (no hover dance). Idle behavior determines how often Billu may settle into a short sleepy moment while left alone: High is roughly once a minute, Normal roughly every 90 seconds, and Low roughly every two minutes, with some variation. Off disables those idle routines.

`Reduce motion` keeps the sprite still while actions and alerts continue to finish normally. Billu also respects your Mac's reduced motion preference. Sprite animation pauses while Billu is hidden or the Mac is suspended.

Sound is off by default. When enabled, alerts use a brief cue of up to about 1.5 seconds; closely spaced alerts share a cooldown. Turning Sound off stops current audio. Notification and speech-bubble preferences are separate.

The greeting name and favorite trick stay on this Mac. `Reset personal touches` clears the name, restores Wave for Billu or Side-step for Billy as the favorite, and clears the remembered greeting day. It leaves your cat choice and other settings intact.

## Hide, Show, and Quit

Choose `Hide for 1 hour` to hide Billu temporarily. He returns automatically, or use `Show Billu` from his menu bar icon or the app's Companion menu to bring him back early.

Choose `Quit` from the menu, or use `⌘Q` while Billu is active. Saved position, preferences, reminders, companion state, and timer sessions are restored on the next launch.

## Updates

Billu checks for a new version about a minute after it starts and every six hours after that. New versions download quietly in the background. When one is ready, Billu mentions it in a speech bubble and **✨ Restart to update Billu** appears at the top of its menu. Choose it to update now, or just carry on: the update installs the next time Billu quits.

You can also choose **Check for Updates…** from Billu's menu at any time, or turn off **Get updates automatically** in Settings → App. Updates only install when Billu runs from your Applications folder.

## If Notifications Do Not Appear

Open macOS `System Settings` → `Notifications` → `Billu` and allow notifications. Also check Billu's Settings → App → Notifications. If Billu is not listed in macOS settings yet, trigger a timer completion or reminder and check again.
