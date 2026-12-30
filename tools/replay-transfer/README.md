# Carrying one fitted throw into a two-ball mission

**Post hoc analysis on published inputs.** We asked whether the timing change from [one missed red throw](../transfer/README.md) helps when the robot must first drop orange into blue, then throw red into white. We reused the [two-cup evaluation](../holdout/README.md) after its outcomes were public. This replay contributes no new holdout scenes or training episodes.

The [runner](run.ts) loads the exact [archived programs](../../experiments/transfer/trial/frozen.json) from [cc07eb0](https://github.com/Misakago/make-it-miss/commit/cc07eb09b527b2b2443fb4a5ee9e474063051182). For each, [dualTransfer](../../src/lab/transfer.ts) replaces only `steps`. The runner asserts equality of every other field. Each replay starts with a fresh world and controller. No fitting, model calls, six-case selection, retiming of disturbances or parameter changes occur here.

| Program | Throw timing |
| --- | --- |
| Before | Practice rule with constant acceleration and nominal launch estimates |
| After | Fourth-order forecast and launch estimates fitted to the single training miss |
| Handwritten | Published Trick shot rule with a known amplitude, fourth-order correction and separate launch calibration |

All three share the archived Qwen drop. The earlier holdout’s constant-acceleration comparator used the handwritten launch calibration, so its count cannot substitute for Before. The comparison changes both calibration and prediction order.

## Complete missions

Each program ran once on every input, for 360 runs in total. A mission requires both balls to pass the [final half-second retention test](../../docs/experiment.md#what-counts-as-a-catch). First-step failures stay in the denominator.

| Published inputs | Orange, all three | Before | After | Handwritten |
| --- | ---: | ---: | ---: | ---: |
| No disturbance | 22/24 | 21/24 | 22/24 | 22/24 |
| Pull and gate | 23/24 | 22/24 | 23/24 | 23/24 |
| Also reverse | 21/24 | 20/24 | 21/24 | 21/24 |
| Also change speed | 24/24 | 15/24 | 23/24 | 23/24 |
| **Original 96 starts** | **90/96** | **78/96** | **89/96** | **89/96** |

After kept all 78 prior successes and gained **11**, eight in the speed-change group. Seven starts defeated both rules. On six, orange never had a release window. On `speed-17`, the speed changed at 9.29 s, after the fitted rule committed at 9.23 s. Red missed by 111.859 mm at the rim. Across the same 90 second steps, Before missed red 12 times and After missed once. After and Handwritten agreed on every outcome despite choosing different swing times on five starts.

### Targeted stress replays

These 24 inputs reuse the pull-and-gate starts. We kept the [original schedules](../../experiments/holdout/stress.json) aligned to the handwritten controller, including the fallback when it never committed. All three completed **the same 5/24**, with no gains or losses. One orange release window timed out and 18 red throws missed for each program.

For After and Handwritten, 23 requests arrived after commitment and one run had no swing. For Before, 22 came after commitment, one before and one in a run with no swing. A committed swing cannot be retimed. These dependent replays probe that limitation and stay separate from the original 96.

## Audit and reproduction

The [120 rows](../../experiments/replay-transfer/rows.jsonl) join by ID to the five published group files in [experiments/holdout](../../experiments/holdout). Each row includes all three results. `first` means orange caught, `both` means the mission passed, and `failure` gives the terminal reason on a miss. `swing`, `release` and `endTick` are 10 ms ticks from reset. The first two refer to red. `rimMm` is red’s horizontal offset from white at the first downward rim crossing, rounded to 0.001 mm. Missing events are null. `timing` compares a speed or reversal request with that program’s own swing decision. It measures the request time, which can precede a physical change.

During replay, the runner checks equality of all three orange prefixes by hashing 100 Hz frames through the first step transition or terminal failure. Each hash covers time, step, phase, body poses, events, aim, release decision and observations. It excludes private expression values. Each row stores that common digest as `orangeSha256`. The runner also requires every serialized handwritten event sequence to match the [published Trick shot records](https://github.com/Misakago/make-it-miss/commit/80396a7824a731367f541295722c5574541de72e). An initial comparison stopped on the first scene because JSON omits optional fields whose value is `undefined`. The corrected check compares the serialized events. The entire replay restarted from the same first input.

Use Node 22.24.0 and `npm ci`. For an exact physics replay, use the application sources from [d873e7e](https://github.com/Misakago/make-it-miss/commit/d873e7e07fd91af0884ab596a4532abf40b61def) with these two replay directories. The runner checks the [registered source and runtime hashes](../../experiments/transfer/manifest.json) and the transfer adapter before simulation. Text hashes normalize line endings to LF.

```sh
node --import tsx tools/replay-transfer/run.ts verify experiments/replay-transfer
node --import tsx tools/replay-transfer/run.ts run .tmp/replay-transfer
git diff --no-index experiments/replay-transfer/rows.jsonl .tmp/replay-transfer/rows.jsonl
git diff --no-index experiments/replay-transfer/summary.json .tmp/replay-transfer/summary.json
```

The first command checks archive inputs, IDs, handwritten outcomes and the [summary](../../experiments/replay-transfer/summary.json) against the compact rows. Only the second command runs physics and regenerates the orange hashes and all scores. Choose an empty output directory. Neither command edits prior results.
