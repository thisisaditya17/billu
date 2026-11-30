# Stability validation — 6 October 2026

Billu 0.1.1, Electron 43.0.0, Apple M2 Max, arm64, macOS 26.6.1. Native tests use fresh temporary profiles; they do not overwrite the owner's preferences, register login items, or send notifications. Audio tests use real muted HTMLAudioElements.

## Corrections made

- Reminder create, Done and Snooze retain recoverable UI on failed writes. Duplicate submissions and conflicting actions are suppressed. Failed list reads retain existing records.
- Repeating reminders retain their original schedule after snooze and across daylight-saving changes. Stale writes, same-millisecond updates, deadline persistence failures and closing-window broadcasts have regression coverage.
- Timer settings roll back failed edits without resetting a running session. Completion queued behind a reminder is retained. Native timer-menu save errors no longer escape into Electron, and repeated failures show one error dialog.
- Failed startup service loads and sprite decoding recover with bounded retries. Successfully loaded sprites stop retrying. Missing decorative artwork does not remove reminder priority.
- Hide/show and simulated suspend/resume retain animation progress. Native macOS Hide works even for an inactive floating pet. Hover and optional pointer petting recover across settings changes and reactions.
- Alerts fit the intersection of the native canvas and screen. Long stacks can scroll; small-cat reminders and error messages keep their buttons accessible. Resizing and restoring older bounds preserve the cat's center before clamping.
- Corrupt preferences are backed up before recovery. Save failures and closing renderer windows cannot turn a committed settings/companion/reminder save into an apparent failure. Noncritical position-save failures are contained.
- Choose cat opens the Look tab even when Settings is already open elsewhere. Invalid IPC and asset requests are rejected; the production renderer has a content security policy. Media responses retain available native response headers.

No cat artwork was edited during this audit. The original Billu pack has no Git changes. Billy's original GIF and custom source/atlas hashes were checked.

## Evidence

| Verification | Result | Evidence |
| --- | --- | --- |
| Automated regression tests | 144 passed, zero failures/skips | [Test log](../.artifacts/stability-unit-tests.log) |
| Lint, both production TypeScript checks, production build | Passed | `npm run lint`, `npm run build` |
| QA scripts' strict TypeScript check and scoped lint | Passed after the final fixture changes | `scripts/stability-*.ts`, restart and desktop runners |
| Full packaged-content integration | 37 grouped checks passed; no unexpected renderer errors/crashes | [Final results](../.artifacts/stability-qa/packaged-results.json) |
| Desktop smoke and artwork integrity | 29 checks passed; no renderer errors | [Smoke results](../.artifacts/desktop-smoke/results.json) |
| Complete process exit and restart | Six checks across three different Electron processes passed | [Restart results](../.artifacts/stability-qa/restart-results.json) |
| Unsigned arm64 directory package | 11 checks passed: 79 compiled files, 75 imports and 428 assets verified | [Package results](../.artifacts/qa-packaged/static-validation.json) |
| Whitespace/conflict check | Passed | `git diff --check` |

Injected read/write failures deliberately produce main-process error messages; the tests assert recovery and distinguish these from unexpected renderer errors. The final full integration run uses the packaged ASAR and resources with the production `file://` renderer. Temporary profiles and muted audio keep QA separate from the owner's normal app state.

The tests exercise both cats, original and custom clips, speed/size limits, animation priority and interruption, click/drag discrimination, keyboard controls, hover modes, petting, nap/wake, bedtime boundaries, daily greetings, every settings tab, theme changes, timer commands and persistence, once/daily/weekly reminders, sound and speech, save/load failures, and missing-asset recovery.

Native corner tests include 160px and 320px pets, 80-character reminders, a running timer, an injected save failure, button hit-testing and successful retry. macOS constrains native window origins below its menu bar; the tests record requested and actual bounds and use the reachable top positions. They do not claim the cat itself can sit flush against the physical top edge.

## Performance method and limits

Each of four states gets a two-second warmup and six half-second samples using Electron's process metrics. Tests count sprite style mutations and running Web Animations separately. Physical input is excluded during idle sampling. Two rounds of 25 cat switches with play requests check responsiveness and priority recovery. This is a short observation on one Mac, not a long-duration memory-leak or universal CPU guarantee.

| Final sampled state | Mean process-tree CPU | Sprite style writes | Running cosmetic animations |
| --- | ---: | ---: | ---: |
| Billu visible idle | 0.57% | 36 | 0 |
| Billy visible idle | 0.53% | 0 | 1 |
| Billy hidden | 0.16% | 0 | 0 |
| Billy reduced motion | 0.03% | 0 | 0 |

All four states were checked before and after sampling. Main-process RSS increased by approximately 4.9 MiB between the two warm switch-round snapshots; this bounded observation does not establish long-run memory behavior. [Raw measurements and methodology](../.artifacts/stability-qa/performance.json).

Test fixtures were corrected when Electron's synthetic events supplied zero screen coordinates, when mixed Chromium/Electron pointer streams retained input state, and when physical desktop input interfered with scripted gestures. Native dragging now verifies release and cleared capture; screen-edge clamping is separately asserted through the actual bounded movement IPC. Sprite fault injection disables Chromium caching and waits for recovery before asserting playback. These fixture corrections do not change product artwork or gesture behavior.

## Remaining platform checks

- Actual OS sleep/wake, notification permission delivery, audible output, login-item registration and VoiceOver were not exercised. Power events and reduced-motion media queries were simulated without changing system preferences.
- Physical multi-monitor/mixed-DPI transitions and display removal need hardware checks; geometry has automated coverage, including negative monitor coordinates.
- The unsigned arm64 directory bundle was built and inspected. Packaged-content integration uses its actual ASAR/resources and `file://` renderer under the installed Electron runtime. This is not a DMG installation or launch of a signed/notarized release. Intel execution and Gatekeeper installation remain unverified.
- The release checklist remains open for these platform checks. Passing this audit is evidence for the exercised flows, not a claim that every possible environment is covered.

## Reproduction

```sh
npm test
npm run lint
npm run build
npm run test:stability
npm run test:restart
npm run test:desktop
```

For packaged-content integration, set `BILLU_QA_PACKAGED_RESOURCES` to the absolute `Billu.app/Contents/Resources` directory and run `node --import tsx scripts/run-desktop-smoke.ts scripts/stability-qa.ts`. Reports and screenshots are written under `.artifacts/stability-qa/`; baseline smoke evidence is under `.artifacts/desktop-smoke/`.
