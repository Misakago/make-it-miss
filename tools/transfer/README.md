# One missed throw, 96 new scenes

The original rule caught **86 of 96** throws. A rule fitted to one earlier miss caught **96 of 96**, matching the handwritten reference on catches. The reference had the smallest mean distance from the center of the cup. All ten extra catches came from the fastest speed band.

We [registered the protocol, code and inputs](https://github.com/Misakago/make-it-miss/commit/13f725450d1bcf569031dbec0eca0f24fc774553) before scoring. Each MuJoCo scene required one throw of the red ball into the moving white cup. The three programs faced the same 96 scenes once each, for 288 scored episodes. The one training episode is separate.

## Paired outcomes

The primary result is **10 more catches out of 96** for the fitted rule, a gain of 10.4 percentage points. It kept every catch made by the original rule. All programs began the swing, opened the gripper and crossed the rim plane in all 96 scenes. Rim distance is the horizontal distance between the ball and cup centers at that crossing, including misses. A catch also required 0.5 s of retention.

| Program | Catches | Mean rim distance |
| --- | ---: | ---: |
| Original (`before`) | 86/96 | 32.600 mm |
| Fitted (`after`) | 96/96 | 8.722 mm |
| Handwritten (`hand`) | 96/96 | 8.272 mm |

| Paired comparison | First only | Second only | Both | Neither |
| --- | ---: | ---: | ---: | ---: |
| Fitted vs original | 10 | 0 | 86 | 0 |
| Fitted vs handwritten | 0 | 0 | 96 | 0 |
| Handwritten vs original | 10 | 0 | 86 | 0 |

Each cell below gives catches and mean rim distance in mm. The direction rows regroup the same scenes by the sign of the phase rate.

| Peak Y speed or direction | Original | Fitted | Handwritten |
| --- | ---: | ---: | ---: |
| 0.3000–0.3875 m/s | 24/24 · 17.384 | 24/24 · 10.124 | 24/24 · 9.665 |
| 0.3875–0.4750 m/s | 24/24 · 25.299 | 24/24 · 9.309 | 24/24 · 9.309 |
| 0.4750–0.5625 m/s | 24/24 · 27.492 | 24/24 · 8.508 | 24/24 · 7.891 |
| 0.5625–0.6500 m/s | 14/24 · 60.227 | 24/24 · 6.948 | 24/24 · 6.223 |
| Negative phase direction | 42/48 · 34.675 | 48/48 · 8.786 | 48/48 · 8.308 |
| Positive phase direction | 44/48 · 30.526 | 48/48 · 8.658 | 48/48 · 8.235 |

All ten failures had the terminal reason `Missed cup` under the original rule. The [raw rows](../../experiments/transfer/trial/rows.jsonl) have IDs 074, 077, 081, 082, 083, 084, 090, 091, 092 and 093 for these failures. All scheduled trials are included.

## What changed

The training miss, selected during development, was 122.4 mm off center at the rim. The local learner received [one trace of 459 frames](../../experiments/transfer/trial/training.jsonl). It estimated a shuttle amplitude of 0.295 m from 171 usable observations and a release height of 0.3512 m and vertical speed of 1.221 m/s from the first 80 ms of flight.

The learner chose a fourth-order position predictor. Its forecast RMSE on 120 overlapping windows of the same training record was 3.836 mm, compared with 67.216 mm for the original rule. Those windows informed candidate selection. Only the 96 new scenes measure transfer.

We [saved the three programs and fit](../../experiments/transfer/trial/frozen.json) before any test episode. The fitted rule uses the same correction and amplitude as the handwritten reference, with different launch estimates. Developers supplied the oscillator hypothesis, candidate formulas, swing and release guards. The local fit used no language model calls. The test combines changes in calibration and prediction order, so it cannot assign the improvement to either one alone.

## Scope and replay

The [manifest](../../experiments/transfer/manifest.json) varies speed, starting phase, direction, rail center and ball support. Both cups move. Only the blue cup follows a wavy path. The white target moves along one straight rail with the same sinusoidal dynamics as in training. There are no forced slips, obstacles or mid-run reversals. These are 96 tests of one fitted program in one simulator. They cannot establish how reliably the learner would fit other misses or how it would perform on hardware.

The [machine-readable summary](../../experiments/transfer/trial/summary.json) includes every registered breakdown and hashes of the raw records. Follow the [protocol](protocol.md) to reproduce the experiment at the registered commit. With the published records present and the same registered dependencies installed, this command checks the summary without running physics.

```sh
node --import tsx tools/transfer/run.ts summary 13f725450d1bcf569031dbec0eca0f24fc774553 trial
```
