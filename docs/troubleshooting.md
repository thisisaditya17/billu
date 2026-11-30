# Billu Troubleshooting

## macOS says Billu is from an unidentified developer

Local v1 builds are unsigned. Open Billu with:

1. Open `Applications`.
2. Right-click `Billu`.
3. Choose `Open`.
4. Confirm the macOS prompt.

This is expected until Developer ID signing and notarization are configured.

## Notifications are not appearing

- Open Billu Settings and confirm Notifications are enabled.
- Open macOS System Settings, then Notifications, and allow notifications for Billu.
- If Billu was open while changing macOS notification permissions, quit and reopen Billu.

Speech bubbles should still appear even when native notifications are unavailable.

## Reminder sound or timer sound is not playing

- Open Billu Settings and confirm Sound is enabled.
- Confirm your Mac volume is not muted.
- Reminder sounds stop when the reminder is dismissed or snoozed.
- Timer completion sounds stop automatically after about 10 seconds.

## Reminder keeps coming back

This is expected if the reminder was not dismissed. Billu keeps a reminder visible for 1 minute. If you do not click the reminder alert bar, Billu snoozes it for 1 minute and triggers it again.

## Launch at login is not working

- Open Billu Settings and toggle Launch at login off, then on again.
- Check macOS System Settings, Login Items, and confirm Billu is listed.
- Launch at login is most reliable from the packaged app in `Applications`; development builds may not register consistently.

## Billu is not staying on top

- Open Billu Settings and confirm Always on top is enabled.
- Some full-screen Spaces or macOS focus modes can temporarily hide floating windows.
- Quit and reopen Billu if the window loses its floating state.

## Billu seems stuck or invisible

- Billu may have been hidden with Hide for an Hour from the context menu.
- Wait for the hide period to end, or quit and reopen Billu.
- If Billu was dragged off-screen, quit and reopen after changing display layout.

## How to quit Billu

Right-click Billu and choose Quit Billu.

If Billu is hidden or unreachable, use Activity Monitor to quit Billu, then reopen it from `Applications`.
