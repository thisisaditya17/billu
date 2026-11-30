# Billu Release Checklist

Use this checklist before sharing a Billu DMG. These are verification requirements, not a record of completed macOS testing. Record the build, Mac model, macOS version, display setup, and observations for each release.

## Build and Install

- [ ] Run `npm test`, `npm run lint`, and `npm run build`; retain their results.
- [ ] Build and open the release DMG for each supported architecture: `Billu-<version>-arm64.dmg` on Apple Silicon and `Billu-<version>-x64.dmg` on Intel.
- [ ] Drag Billu into Applications and launch it; verify the expected first-launch flow for the build's signing status.
- [ ] Upgrade a copy of older saved settings. Verify size, speed, sound, theme, existing reminders, and timer preferences survive while new defaults are added.

## Pointer Interaction and Window Recovery

- [ ] Billu initially appears near the bottom-right and restores the saved position on later launches.
- [ ] Repeated movement within 4 px during a press leaves the window still and permits a single click.
- [ ] Crossing the drag threshold begins movement. Fast drags and pointer-up between frames preserve the final position without a subsequent trick or Settings window.
- [ ] Distinguish single click, double click (including a 400 ms interval), right click, and a click immediately following a drag. Record behavior at the Mac's configured double-click speed.
- [ ] Cancel a drag, lose pointer capture, move out of the pet, open a native menu, and switch apps during a drag. Verify recovery, no stuck dragging state, and no accidental settling hop on cancellation.
- [ ] Drag to every screen edge and corner. Repeat across displays with different scale factors, after display removal, and at every supported pet size (160–320 px in 8 px steps).
- [ ] Transparent window margins pass clicks through to the desktop; the pet and visible overlay controls remain usable. Check while dragging and after keyboard focus changes.
- [ ] Hide for an Hour, show early from the menu bar icon, and repeat. Verify Show Billu works when the app itself is hidden and the old hide timeout does not unexpectedly show it again.
- [ ] Verify `⌘⇧B`, the Companion menu, the menu bar icon, and normal app activation provide recovery after hiding.

## Calm Animation and Play

- [ ] With default hover settings, a quick pass does nothing; intentional hover starts two full dance cycles, then settles until leave/re-entry. Leaving cancels hover without cancelling an explicit reaction.
- [ ] Verify `Keep dancing` and `Stay settled`, including settings changes while hovered. Focus, nap, drag, and hidden state suppress ambient hover behavior.
- [ ] Exercise the trick buttons (Pet, Wave, Jump, Spin, Dance) and Happy, Surprise Me, and Little Routine from More Play. Check icons line up and turn white on the highlighted row in light and dark mode. The routine is wave → one Happy cycle → the resolved resting state.
- [ ] Rapid repeated requests do not restart a reaction or create a backlog. Surprise avoids the last surprise trick and honors the favorite without forcing repetition.
- [ ] Verify all supplied animations load at speeds 0.5×, 1×, and 1.5×. Finite looping reactions complete whole cycles, retain proportions, and do not show two sprites during transitions.
- [ ] Interrupt a reaction or routine with a celebration, then a reminder. Verify reminder priority and recovery to idle, focus rest, or nap; obsolete completion events cannot end a newer playback.
- [ ] Hide/show and suspend/resume during playback. Verify no cosmetic frame work while paused and no burst of obsolete playful actions on return.

## Petting, Greetings, and Nap

- [ ] `Pet Billu` and Enter each give one Happy response, with a 10-second petting cooldown.
- [ ] Pointer strokes are off by default. Enable them and verify dwell plus two deliberate horizontal reversals over the central body trigger a response; quick passes, jitter, peripheral movement, clicks, and drags do not.
- [ ] Trial pointer strokes at each pet size with a mouse and trackpad. Record false positives before considering a future default change.
- [ ] Focus the pet and verify Enter, Space, N, and W. Repeated keydown events should not queue actions. Confirm accessible names and visible keyboard focus.
- [ ] With daily hello enabled, verify one greeting on an eligible first launch of a local day, no repeated greeting on relaunch that day, and no greeting on every hide/show or sleep/wake.
- [ ] Verify hello suppression during focus, manual/scheduled nap, and priority alerts. Disable speech and verify the greeting has no bubble; disable greetings and verify no automatic wave.
- [ ] Save a greeting name and favorite trick, relaunch, and verify them. Reset personal touches and verify the name, favorite, and remembered greeting day reset without clearing unrelated preferences.
- [ ] Nap Time invites a wave and settles into sleepy; Wake Billu restores the resolved base. Verify manual nap survives relaunch, explicit play returns to nap, and reminders still follow their settings.
- [ ] The optional bedtime schedule and settling hop are off by default. Trial the hop after successful drags and verify cooldown/cancellation behavior.
- [ ] Trial bedtime across midnight and during a same-day interval, at exact start/end boundaries, and with equal times. Wake overrides the current scheduled nap; a manual nap persists until explicitly woken.
- [ ] Verify bedtime after changing the Mac's local time zone and after sleep across a boundary. Record any daylight-saving transition limitations.

## Timer and Focus Rest

- [ ] Start focus from both the context menu and menu bar icon; verify the countdown bubble and available menu commands.
- [ ] Focus uses the chosen idle/sleepy resting style, suppresses ambient hover/idle routines, and still permits explicit short reactions.
- [ ] Pause, Resume, Stop, and Skip work. Completing or skipping focus starts one configured rest; completing rest returns to idle.
- [ ] Changing focus/rest duration affects the next session and does not reset a running session.
- [ ] Completion displays one brief celebration and alert when visible. The alert dismisses on click or expires after about 12 seconds.
- [ ] Reload/relaunch during running focus, running rest, and paused sessions; verify saved deadlines/remaining time and session counts.
- [ ] Hide or suspend past a deadline, then return. Verify one overdue completion, a fresh rest after overdue focus, and no fast-forward through unattended focus sessions.
- [ ] Complete a timer while a reminder is active; verify the reminder remains in control and completion accounting is retained.

## Reminders and Sound

- [ ] Create once, daily, and weekly reminders; verify persistence and future schedules.
- [ ] A due reminder shows its alert and brief animation, plus a notification when enabled and permitted.
- [ ] Done completes a one-time occurrence and advances a repeating occurrence to a future date. Snooze 5 min schedules a fresh presentation five minutes later.
- [ ] Ignoring an alert hides it after about 12 seconds and leaves it Pending. It does not silently complete, automatically snooze, or repeat its sound.
- [ ] Reopen the app and the Reminders window; Pending items retain Done and Snooze 5 min actions. Verify save errors remain recoverable.
- [ ] Multiple simultaneous due reminders remain accessible in the list without repeated alert/sound queues. Dismissing or snoozing from the list updates any active alert.
- [ ] Hidden, napping, and suspended states do not lose due reminders; overdue occurrences reconcile once on return.
- [ ] Sound is off by default. When enabled, eligible alerts use one cue of at most about 1.5 seconds; nearby alerts respect the cue cooldown. Turning Sound off stops current playback.
- [ ] Notifications and speech bubbles can be disabled independently of sound. Verify macOS-denied notifications do not interfere with reminders or timers.

## Settings, Accessibility, and Performance

- [ ] Look, Companion, Special days, Focus, and App tabs show their colours and the intended controls without clipping at the supported settings-window size.
- [ ] Tabs support ArrowLeft/ArrowRight, Home/End, and sensible Tab navigation. Check labels and controls with macOS accessibility tools.
- [ ] Pet size, animation speed, always-on-top, theme, and launch-at-login controls apply and persist as expected. Check light, dark, and system themes in Settings and Reminders.
- [ ] App Reduce motion and macOS Reduce motion each freeze cosmetic sprite motion. Finite reactions/routines still complete and priority alerts can be dismissed normally.
- [ ] With a stationary overlay, verify there is no repeating geometry IPC. Window move/resize, overlay changes, pet size, and display changes still update placement correctly.
- [ ] Verify timer menu consumers receive status changes without per-second duplicate menu updates.
- [ ] Measure idle CPU, frame timing, scheduler wakeups, and geometry IPC before/after on the same Mac, build mode, sprite state, speed, and display. Record results; do not infer real CPU savings from unit-test callback counts alone.
- [ ] Include hidden/suspended and reduced-motion measurements. Keep performance claims limited to recorded results.

## Quit and Release Record

- [ ] Quit from the context menu and with `⌘Q`. Reopen and verify position, settings, reminders, manual nap, greeting state, and running/paused timer state.
- [ ] Confirm the supplied sprite pack is unchanged and no replacement artwork is included.
- [ ] Record remaining platform issues, optional-feature trial results, and all unchecked items before distributing the build.
