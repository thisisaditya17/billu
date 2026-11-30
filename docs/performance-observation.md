# Idle performance observation — 10 September 2026

A short, controlled run on one Mac observed lower mean CPU for the working build while visible and idle. This is an observation from one run, not a general performance guarantee or an isolated measurement of the frame scheduler.

## Conditions

- Mac14,6; Apple M2 Max; 12 logical CPUs; 32 GiB RAM; macOS 26.6.1.
- Primary display: 1728 × 1117 logical pixels, scale factor 2.
- Electron 43.0.0, Chromium 150.0.7871.46; production Vite renderer bundles served on loopback.
- Baseline: Git `12789e7cf01b07a59afd67eefeba277578ddc35f`.
- Working source snapshot SHA-256: `3c1df0e42119d33e658fd1f7ef03ac9c8bf874c5f8cf7b68080c7382b53c16bc`.
- Each build ran alone, baseline first, using a temporary app profile. Login-item writes were stubbed; user preferences and source assets were untouched.
- Default 256 px pet and 1× playback; idle routines, notifications, sounds, greetings, bedtime, and petting were disabled. System reduced motion was off. No timer or reminder was active.
- Real pointer-entry events were suppressed in the benchmark renderer so incidental cursor movement could not trigger baseline hover dancing. Animation state was checked before, during, and after each sample period.
- Each visible-idle and hidden phase used a five-second warmup, then ten one-second CPU samples. No other Billu smoke run, build, or test ran concurrently. System background load was not measured.

CPU below is the sum of Electron `app.getAppMetrics()` process percentages. Sprite counts are observed style mutations, not display refreshes or scheduler callbacks.

## Results

| Phase | Baseline mean CPU | Working mean CPU | Baseline median CPU | Working median CPU | Sprite writes in approximately 10 seconds |
| --- | ---: | ---: | ---: | ---: | --- |
| Visible idle | 0.6862% | 0.5496% | 0.6541% | 0.5662% | 120 for both builds |
| Hidden | 0.0488% | 0.0232% | 0.00825% | 0.00903% | 0 for both builds |

Visible-idle sample ranges were 0.5457–0.9084% for baseline and 0.3688–0.6617% for the working build. Both retained the supplied idle animation's 12 fps cadence. Both hidden runs had no sprite writes. Hidden means were influenced by occasional spikes; the medians were similar, so this run does not establish a meaningful hidden CPU improvement. No renderer errors were recorded.

This single sequential comparison has no confidence interval, randomized run order, power measurement, or coverage of other Macs. It does not measure animation smoothness, display timing, sleep/wake reliability, or alert/overlay workloads. A preliminary run that entered hover dance was rejected and is excluded from the table.

The source hash identifies the exact measured snapshot. Subsequent fixes to transition-time layout effects and settings styles were not part of this sample; this observation covers steady idle only.

## Reproduce

Stop other Billu/Electron QA runs and avoid builds or tests during collection. The scripts create temporary snapshots and profiles, build the baseline and working source, and run one Electron process tree at a time:

```sh
node --import tsx scripts/bench-idle.ts prepare
node --import tsx scripts/bench-idle.ts run /absolute/path/printed/by/prepare/manifest.json
```

The first command prints a manifest path and does not launch Electron. The second prints its `comparison.json` output path. Keep the raw samples and source hashes with any comparison.

The local raw capture for this observation is [comparison.json](../.artifacts/idle-benchmark/comparison.json). It is a generated workspace artifact, not a bundled app resource. The scripts are [bench-idle.ts](../scripts/bench-idle.ts) and [bench-electron.ts](../scripts/bench-electron.ts).
