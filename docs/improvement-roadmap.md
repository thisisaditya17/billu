# Billu improvement roadmap

Plan date: 10 September 2026. Status: core changes implemented in the working tree; platform verification and optional-feature trials remain required before release.

Completed automated and visual checks are recorded in [implementation-validation.md](implementation-validation.md).

Direction: polish and balance existing interactions first, then add cute features and more animation variety. Billu should feel responsive when invited and content when left alone.

## Implementation status — 10 September 2026

The interaction and animation foundation now includes thresholded/coalesced dragging with a final flush, click and cancellation discrimination, intentional brief hover, bounded reactions and routines, playback completion tokens, and the existing Happy sprite. Reminder handling now offers Done and Snooze 5 min, uses a brief sound cue, and retains ignored occurrences as persisted Pending reminders. Timer sessions and deadlines persist, with recovery after restart or sleep.

Petting from the menu, a daily hello, focus-aware resting, Play actions, a little wave/Happy routine, and manual Nap/Wake are implemented. Settings now have Look, Companion, Focus, and App tabs, reduced-motion controls, and local greeting-name/favorite-trick preferences. Native menus and a menu bar icon provide Show Billu; keyboard pet actions are Enter, Space, N, and W. Window layout updates are event-driven, and sprite playback pauses while hidden or suspended.

Pointer-stroke petting, the settling hop after a drag, and the bedtime schedule are optional trials and are **off by default**. They require mouse/trackpad and platform playtesting before any default changes. Personalization is optional and resettable. Walking, running, eating, costumes, directional poses, and new artwork remain deferred: the supplied sprite pack is unchanged.

Automated behavioral coverage has been added for gestures, animation priorities/completion, scheduling, settings and persistence, reminder/timer recovery, and bedtime policy. Automated checks do not establish that macOS QA or the release acceptance criteria below are complete. Use [the release checklist](./release-checklist.md) to record visual checks, display/size coverage, accessibility, sleep/wake behavior, and measured CPU/frame timing. The scheduler's lower wakeup count is tested; real Mac performance claims require before/after measurements.

A short, isolated same-Mac idle/hidden comparison is recorded in [the performance observation](./performance-observation.md). It preserves the 12 fps idle cadence and reports raw CPU samples with limitations; broader platform and performance acceptance checks remain open.

The remaining sections preserve the original rationale, scope, and acceptance requirements. Historical source findings describe the code before this implementation; current usage is documented in [the user guide](./user-guide.md).

## Starting point before implementation

The app already has a floating draggable pet, hover dancing, random click tricks, sleepy idle behavior, reminders, a configurable focus/rest timer, completion celebrations, speech bubbles, and saved preferences. Sprite sheets are preloaded and frames update directly without putting each frame into React state.

The registry currently exposes `idle`, `dance`, `wave`, `jump`, `spin`, `sleepy`, `reminder`, and `celebrate`. The supplied pack also contains an unused `happy` loop: 24 frames at 16 fps. That is the best starting point for an additional reaction.

This plan is based on source inspection and the supplied animation overview. Interaction defects below are code findings; runtime smoothness, CPU cost, and platform behavior still need measurement.

## Phase 1 — Make existing interactions feel right

Complete this phase before expanding the feature set. Effort labels describe relative complexity, not delivery commitments: S = localized change; M = several cooperating modules; L = platform or lifecycle work.

| Priority | Improvement | Proposed behavior | Effort |
| --- | --- | --- | --- |
| P0 | Reliable click and drag | A click with slight hand movement leaves Billu in place. Start moving only after the drag threshold; coalesce movement updates and flush the final position. Dragging never triggers a trick or opens Settings. | M |
| P0 | Balanced hover | Require a short intentional hover before dancing. In the default behavior, play two complete dance cycles, then settle until the pointer leaves and returns. Preserve continuous hover dancing as an optional preference. | M |
| P0 | Predictable animation handoffs | Finish ordinary reactions cleanly, prevent repeated pointer events from restarting them, and ensure reminders still take priority. Return to the correct idle/focus/nap state after interruptions. | M |
| P0 | Gentle reminder handling | Use one brief sound cue when sound is enabled. Offer explicit Done and Snooze actions. When an alert expires, keep it as an unacknowledged reminder without repeatedly sounding or silently marking it complete. | M |
| P1 | Less background work | Replace overlay-position polling with updates when the window, display, pet size, or overlay changes. Notify timer-menu consumers only when their status changes. Measure scheduler wakeups before tuning them. | M |
| P1 | Hidden and sleeping behavior | Stop cosmetic animation work while Billu is hidden or the computer is suspended. Keep timer/reminder deadlines independent of visual playback and reconcile overdue events once on return. | L |
| P1 | Accessibility and recovery | Add keyboard-accessible alternatives for pet actions, reduced-motion behavior, and a reliable Show Billu action after hiding. Verify transparent window margins do not obstruct the desktop; investigate native hit testing if they do. | M–L |

### Historical source findings behind the priorities

- `src/renderer/pet/interactionHandlers.ts` defines a 4 px drag threshold, but sends window movement on every pointer move while pressed. The threshold currently controls click suppression, not when movement begins. The 240 ms single-click delay also needs validation against slower double-click timing.
- `src/renderer/pet/petController.ts` immediately maps hovering to continuous `dance`. Its sleepy timer does not use focus state and uses fixed intervals. It also loops reminder audio while an alert is active and automatically snoozes ignored reminders for one minute.
- `src/renderer/pet/usePetWindowLayout.ts` polls every 250 ms while any overlay is visible and stores a new layout object each time, including when a timer bubble stays open.
- `src/renderer/animation/frameScheduler.ts` checks every browser animation frame even for 8–12 fps loops. This is an optimization candidate, not evidence of excessive CPU use. Preserve animation cadence and measure before choosing a replacement.
- `src/renderer/services/timerService.ts` already calculates remaining time from a deadline. Preserve that design. Active session state is not persisted, and hidden/suspend recovery needs explicit policy and verification before visual work is paused.
- `src/renderer/pet/petController.ts` is 436 lines and mixes behavior, alerts, sound, notifications, and subscriptions. Separate these responsibilities as the first-phase changes touch them.

### Phase 1 acceptance criteria

- Small pointer jitter produces no window movement; dragging ends at the intended position without a subsequent click action.
- Single click, double click, drag, right click, and pointer cancellation remain distinct, including after leaving the pet or opening a native menu.
- Rapid hover enter/leave and repeated clicks do not flicker, restart a one-shot repeatedly, or build a reaction backlog.
- A reminder interrupting a trick or focus celebration cannot leave Billu stuck. Stale completion callbacks cannot complete a newer animation.
- An ignored reminder sounds once per presentation. Explicit snooze can alert again; passive expiry cannot create an automatic alert loop. Pending reminders remain accessible across reloads.
- With a stationary overlay, there is no repeating geometry IPC. Hidden visuals do not continue scheduling cosmetic frame work; due reminders and timer completion still reconcile correctly.
- Test all pet sizes, screen edges, display changes, hide/show, sleep/wake, and reduced motion. Record idle CPU and frame timing on the same Mac before and after; claim improvements only from measurements.

## Phase 2 — Add a small set of cute features

Start with the first three. Each feature uses the supplied artwork and the behavior controls established in Phase 1.

| Order | Feature | Experience | Default limits | Effort |
| --- | --- | --- | --- | --- |
| 1 | Pet Billu | Gentle back-and-forth pointer strokes make Billu play one `happy` cycle, then settle. Add a Pet Billu menu action so the gesture is discoverable and optional. | No mouse button required; two deliberate direction changes after a short dwell; conservative hit region; 10-second cooldown; no queued reactions. | M |
| 2 | A little hello | Billu gives one `wave` on the first launch of the day. A short greeting can appear if speech is enabled. | Once per local day; suppress during focus, quiet time, or an alert; do not replay on every wake or show. | S |
| 3 | Focus companion | Billu quietly settles into `idle` or `sleepy` during focus. Keep the existing completion celebration and offer one optional break invitation. | No spontaneous tricks or ambient chatter during focus; explicit user interaction still gets a brief response. | M |
| 4 | Play together | A compact Play submenu lets the user request Wave, Jump, Spin, Happy, or Surprise me. | One action at a time; random choices avoid immediate repetition; alerts can interrupt. | S–M |
| 5 | Nap time | A Nap action plays a goodnight wave, then uses the existing `sleepy` animation until Wake Billu is selected. Add an optional bedtime schedule after the manual flow is polished. | No obligatory wake-up sound or overdue greeting. Napping changes cosmetic behavior; notification preferences remain explicit. | M |
| 6 | Familiar little rituals | Optionally remember the user's preferred greeting name and a favorite trick, and vary a few short messages. | Local storage; resettable; no daily obligations, hunger, affection decay, or lost streaks. | M |

Petting needs gesture playtesting before becoming a default. If ordinary cursor movement triggers it too often, ship the explicit menu action first and keep stroke detection optional. It must not compete with click-and-drag.

## More animation variety using the supplied pack

“New animations” in this roadmap means exposing unused supplied animation and composing short behaviors from existing clips. Keep the pack untouched: no replacement art, redrawn poses, modified proportions, or new character sheets. Any derived movement must be a runtime transform around the intact sprite and must respect reduced motion.

| Behavior | Playback | Trigger and finish |
| --- | --- | --- |
| Happy response | Existing `happy`, one complete cycle | Petting or Play → Happy, then return to the resolved base state. At normal speed the cycle is 1.5 seconds. |
| Hello | `wave` → `idle` | Daily greeting; one wave only. |
| Goodnight | `wave` → `sleepy` | User selects Nap; remain sleepy until wake or a higher-priority event. |
| Little routine | `wave` → one `happy` cycle → `idle` | User requests a routine from Play; cancel remaining steps when interrupted. |
| Settling after a move | Existing `jump` → resolved base state | Optional response after a real drag, with a cooldown. Validate that the supplied jump feels natural before enabling it by default. |
| Break celebration | Existing `celebrate` → `idle` | Existing timer-completion behavior, integrated with focus state and alert priority. |

Add a bounded playback mechanism for looping clips without changing their metadata. Use actual cycle completion to stop `happy` and hover dance cleanly, including at different animation speeds. Avoid arbitrary cuts and crossfades that temporarily show two Billus. Do not label existing tricks as newly created artwork.

Defer walking, running, eating, carrying objects, costumes, and directional head tracking: the current pack does not provide those poses. Revisit if a compatible additional supplied pack becomes available under updated project requirements.

## Implementation shape

Keep the existing sprite renderer and animation registry as the playback foundation. Add small TypeScript modules as their responsibilities become necessary:

- An interaction recognizer emits semantic events such as hover intent, click, drag start/end, and pet stroke. Pointer bookkeeping uses refs and does not trigger React renders for every movement.
- A behavior coordinator resolves focus, nap, user interaction, and ambient state, applies cooldowns, and selects the appropriate existing clip. Mood names are behavior state, not invented sprite assets.
- A small sequence player runs bounded clip sequences, supports cancellation and cycle completion, and ignores callbacks from obsolete playback instances.
- Alert handling owns reminder/timer presentation, sound, dismissal, and expiry. It stays separate from playful reactions and retains the existing reminder-over-celebration priority.
- A desktop lifecycle service supplies visibility and geometry events through validated IPC. It also provides reliable timer/reminder reconciliation when rendering is suspended; use a main-process deadline owner if renderer lifecycle cannot guarantee delivery.
- Shared settings validation and versioned migration merge new defaults into valid older preferences. Adding a field must not reset the user's size, sound, theme, or other saved choices. Use the same validation rules in the store and IPC layer.

Most new modules should remain under roughly 300 lines. Build reusable behavior and animation definitions without introducing a full plugin framework for this release.

## Delivery order and checks

1. **Interaction patch:** drag recognition, click handling, hover intent, animation cancellation, and bounded playback. Add focused tests for gesture discrimination and stale completion events.
2. **Calmness and performance patch:** reminder expiry/snooze semantics, event-driven geometry, hidden/suspend behavior, accessibility, and recovery. Test persisted reminders, simultaneous alerts, and deadline reconciliation.
3. **Cute interaction patch:** map/preload `happy`, then add Pet Billu, the daily hello, and focus-aware resting. Test cooldowns, daily greeting persistence, settings migration, and priority interactions with a controllable clock and random source.
4. **Exploration patch:** Play menu and short routines, then manual Nap. Trial bedtime scheduling and local personalization only after the first additions feel settled.

For each implementation patch, run `npm run lint` and `npm run build`, plus the focused behavioral tests added for that change. Visually check the running Electron app at every supported pet size and animation speed. Retain the existing release checklist and extend it with the relevant scenarios above.

The first milestone is complete when existing interactions are predictable, alerts are gentle, and performance has been measured. The next milestone is complete when petting, a hello, and focus-aware resting feel distinct, intentional, and quiet by default.
