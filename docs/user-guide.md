# Billu User Guide

Billu is a tiny desktop companion for your Mac. He sits on your screen, reacts when you hover or click, helps with focus timers, and can remind you about small things.

## Install Billu on Mac

1. Choose the right DMG for your Mac:
   - Apple Silicon Macs: `Billu-0.1.1-arm64.dmg`
   - Intel Macs: `Billu-0.1.1-x64.dmg`
2. Open the DMG.
3. Drag `Billu` into the `Applications` folder.
4. Open `Applications`.
5. Double-click `Billu`.

## If macOS Shows an Unidentified Developer Warning

Billu development builds are unsigned. If macOS blocks the app:

1. Open `Applications`.
2. Right-click `Billu`.
3. Choose `Open`.
4. Choose `Open` again when macOS asks for confirmation.

You only need to do this the first time.

## Move Billu

Click and drag Billu to move him around your screen. Billu should stay fully visible and can sit near any edge or corner.

## Play With Billu

- Hover over Billu to make him dance.
- Click Billu once to play a trick.
- Double-click Billu to open Settings.
- Right-click Billu to open the menu.

## Right-Click Menu

The right-click menu lets you:

- Start, pause, resume, stop, or skip the focus timer
- Create a reminder
- Show reminders
- Open Settings
- Hide Billu for 1 hour
- Show About
- Quit Billu

## Focus Timer

Use the right-click menu and choose `Start Focus Timer`.

Billu starts a focus session and shows a small timer bubble. The default is 25 minutes of focus followed by a 5-minute rest, and both durations can be changed in Settings. Long breaks are saved for a future version.

When the Pomodoro completion alert appears, click it to dismiss it and stop the timer sound immediately. If you leave it alone, it disappears automatically after about 10 seconds. You can pause, resume, stop, or skip from the right-click menu.

## Reminders

Use the right-click menu and choose `Create Reminder`.

Add a title, date, time, and repeat option. Billu can remind you once, daily, or weekly. When a reminder is due, Billu shows a message, plays a reminder animation, and sends a macOS notification if notifications are allowed.

When a reminder appears, click the reminder alert bar to dismiss it. If you do not dismiss it within 1 minute, Billu hides it, snoozes it for 1 minute, and reminds you again. One-time reminders are completed only after you dismiss them. Daily and weekly reminders move to their next repeat only after dismissal.

## Settings

Double-click Billu or choose `Settings` from the right-click menu.

Settings let you change:

- Pet size
- Animation speed
- Idle behavior frequency
- Focus and rest duration
- Sound
- Always on top
- Launch at login
- Notifications
- Theme

Most settings apply immediately.

Idle behavior controls how quickly Billu may get sleepy when you are not hovering: High is about 20 seconds, Normal is about 40 seconds, Low is about 60 seconds, and Off disables sleepy idle behavior.

If Sound is enabled, reminders play `reminder.mp3` until dismissed or snoozed, and Pomodoro completion plays `timer.mp3` for about 10 seconds. Turn Sound off in Settings to silence both.

## Hide Billu for 1 Hour

Right-click Billu and choose `Hide for 1 hour`. Billu will disappear and come back automatically after an hour.

## Quit Billu

Right-click Billu and choose `Quit`.

## If Notifications Do Not Appear

1. Open macOS `System Settings`.
2. Go to `Notifications`.
3. Find `Billu`.
4. Turn on notifications.

If Billu is not listed yet, trigger a focus timer completion or reminder once, then check Notification settings again.
