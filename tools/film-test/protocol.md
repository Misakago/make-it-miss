# A fixed three-command challenge for two moving cups

Publish this protocol, [runner](run.ts) and [manifest](../../experiments/film-test/manifest.json) before any new simulation. This is a prospective test on new starts. The [earlier post hoc replay](../replay-transfer/README.md) was known when designing it. The demonstration supplies the intervention times and contributes no scored input.

## Primary comparison

Run all three programs once on each of 120 matched scenes, giving 360 episodes. The primary endpoint is the number of complete missions out of 120. Report the fitted rule’s change from the original, computed independently by counting gains (only After succeeds) and losses (only Before succeeds), with IDs, ties and net gains minus losses. Also report the same comparison against Handwritten. A positive primary difference indicates improvement on these inputs. There is no significance threshold, tuning, test-based selection or early stopping.

Load the [three frozen programs](../../experiments/transfer/trial/frozen.json) published in [cc07eb0](https://github.com/Misakago/make-it-miss/commit/cc07eb09b527b2b2443fb4a5ee9e474063051182). Before uses nominal launch estimates and constant acceleration. After was fitted once to a missed throw and uses a fourth-order forecast. Handwritten uses a separate calibration and a fourth-order forecast. [Transfer](../../src/lab/transfer.ts) changes only the ordered steps to drop orange into blue and throw red into white. All share the archived orange rule, motion primitives, contact recovery and safety checks. Each episode resets the controller and world. No model calls or further fitting occur.

## New inputs

Cross four blue tracks (line, wave, bend and nine-knot drawing), two signs of phase rate, three equal peak Y speed bands spanning 0.30–0.65 m/s and five equal starting-phase sectors spanning one revolution. Use one draw per cell. Direction is a phase sign, so initial Y velocity also depends on phase. White mirrors blue’s Y on a straight rail.

For each three-digit ID from 001 through 120, take the first eight hexadecimal digits of SHA-256 of the UTF-8 manifest namespace followed by the ID as the unsigned seed. The namespace binds the frozen programs. Reject collisions with prior single-drop, dual-cup, transfer, teaching validation and predictor contact seeds, the earlier auxiliary disturbance seeds or another new seed. The [seeded generator](../../src/lab/track.ts) draws speed and phase uniformly within the cell, then blue rail center X in 451–469 mm and Y in ±27 mm, then each support’s X offset in −1 to 12 mm and Y offset in ±15 mm, orange first. Round to six decimals in SI units. Drawings use two more uniform phases and the earlier dual-cup sinusoidal construction. All 360 combinations must survive an exact [share-link round trip](../../src/lab/share.ts).

## Requests and physical response

All three programs receive the same schedule from reset, regardless of what the arm does. Tick 1 covers the first 10 ms. An input is delivered if that tick runs. Classify each request relative to that program’s red swing decision as before, same tick, after, delivered without a swing or unreached. Same-tick inputs precede the decision. Report physical effects separately.

| Input tick | Request | Recorded response |
| --- | --- | --- |
| 95 | Pull down on the lifted ball | Applied force event, grip loss and retry counted separately |
| 313 | Raise the gate | First tick with gate top at least 100 mm high, plus actual blocked-route detection |
| 844 | Reverse the drive | First blue displacement of at least 1 mm versus the same drive with only reversal removed |

Also record when the actual and no-reversal Y velocities first have opposite signs within 40 ticks of that request, with both magnitudes above 1 mm/s. A late request may have no effect before termination. No request is shifted, replaced or used to exclude a scene.

## Scoring and evidence

Use the [frozen scorer](../../src/sim/index.ts). At the first descending rim crossing after opening, interpolated between 1 ms samples, horizontal center error must be under 70 mm. Require 51 consecutive 100 Hz checks spanning 0.5 s with center offset at most 47 mm, height at least 25 and under 95 mm, and absolute vertical speed below 0.18 m/s. Both balls must pass the final window together. A missed release window, an unattempted second step or the 32 s timeout remains a failure.

Report first catches, second steps, swings, red openings and catches, complete missions, failures by stage and reason, command delivery and effects. Give complete counts by track as descriptive breakdowns. Compare the three orange stages through the first transition or terminal failure by hashing 100 Hz poses, observations, events, phase, time and external decisions. Expression locals can differ. Check cup positions against the independent drive at every control tick.

One line in `rows.jsonl` holds a scene ID, the common orange digest and three score records. Each event stores its observation tick, zero-based step and type, with rim offset in mm rounded to three decimals when applicable. The gate, displacement and opposite-velocity fields give first qualifying ticks or null. The summary binds the rows and registration. Stop on any integrity error, preserve partial outputs and disclose the error before any repeat. Keep every scheduled case. These data test one previously fitted program on one simulator and fixed schedule. They cannot estimate the reliability of learning from other misses or performance on hardware.

## Reproduce

Use Node.js 22.24.0, `npm ci` and the full 40-character registration commit in place of `REVISION`. Source and data hashes use LF normalization. Runtime hashes use installed bytes. The planning command creates a missing manifest once. The check and link commands load no physics. Only the run command simulates. Choose an unused results directory.

```sh
node --import tsx tools/film-test/run.ts check
node --import tsx tools/film-test/run.ts registered REVISION
node --import tsx tools/film-test/run.ts run REVISION experiments/film-test/trial
node --import tsx tools/film-test/run.ts verify REVISION experiments/film-test/trial
node --import tsx tools/film-test/run.ts link 001 after
```

The verify command checks the registered sources, ordered IDs, score consistency, hashes and summary without rerunning physics. A full replay in a separate checkout also checks trajectory hashes. To obtain a shareable URL for any input, replace 001 with its ID and choose `before`, `after` or `hand`.
