# Can one fitted throw rule transfer to new starting conditions?

Register this protocol, the [runner](run.ts), the [manifest](../../experiments/transfer/manifest.json) and the source files it names in Git before running any test episode. The training miss was selected during development. All 96 test scenes are fixed in advance. The primary comparison is the change in successful catches out of 96 from **before** to **after**, paired by scene. A positive net count means improvement on this benchmark. Report losses and ties even when the net count is positive.

## One training episode

Run `practicePolicy()` once on the English Trick shot scenario with all interventions removed. This equals the Teach the throw preset. The sole task is to throw red into white. The training seed is 23897, with initial phase 0.78 radians, positive phase direction, nominal supports, a centered rail and peak Y speed 0.65 m/s. The expected terminal reason is `Missed cup`. A different training result invalidates this registration.

Give [learnThrow](../../src/sim/learn.ts) the original program and this single completed record once. Save its input with rigid-body poses and controller decisions removed. The learner receives observations, time, phase, step, events and the terminal result. It estimates release height and vertical speed from the first 80 ms of free flight and shuttle amplitude from the first half of the pre-swing observations. The second half supplies overlapping forecast windows at a common horizon. Compare the original rule with recalibrated Taylor predictors of orders 2 through 6. The frozen selector requires over 1 mm less forecast RMSE to switch candidates and at least a 20% reduction from the original to return a proposal. These windows all come from one miss.

Save the training trace, fit and all programs before scoring. If the learner declines to rewrite, record a null fit and use the unchanged rule for **after**. Do not run the app's separate six-scene acceptance check, fit again, choose among programs by test outcome or revise a test input.

| Program | Information used for the throw |
| --- | --- |
| before | Published practice rule, constant acceleration and nominal hand launch at 0.360 m and 1.12 m/s vertically |
| after | One fixed output from the registered learning procedure |
| hand | Published handwritten `tossPolicy` with known 0.295 m amplitude, fourth-order correction and calibrated launch at 0.353 m and 1.21 m/s vertically |

All three use the same simulator, task, 38-tick swing, grasp and retry logic, 10 mm predicted miss gate, acceleration guard and observation interface. The programs have no access to seed, future motion or other episodes. The fitted arm can use measured state within each episode just as the other arms can.

## Test population

Use 96 distinct pseudorandom inputs, crossing four equal peak-speed bands spanning 0.30–0.65 m/s, two phase directions and twelve equal initial phase sectors spanning one turn. Each cell gets one independently seeded draw. Directions refer to the phase rate. The sign of initial Y velocity also depends on phase.

For slots 001 through 096, append the three-digit ID to the namespace `red-throw-transfer-v1/` followed by the SHA-256 of the LF-normalized prior [holdout manifest](../../experiments/holdout/manifest.json) and a slash. The first eight hex digits of SHA-256 of that UTF-8 string give the unsigned seed. Stop on any duplicate or collision with the training or built-in validation seeds, the earlier 240 paired or 96 holdout seeds, or their auxiliary intervention seeds. The previous stress replays reused holdout seeds.

Use the repository's seeded generator. Draw uniformly in this order and round each value to six decimals in SI units.

1. Peak Y speed within the assigned band and initial phase within the assigned sector.
2. Blue rail center Y in ±27 mm.
3. Red support offset X from −1 to 12 mm and Y in ±15 mm.

All scenes have `twin=true`, `track='wave'` and no interventions. The blue cup moves on the wavy track centered at X = 0.46 m. The target white cup stays at X = 0.245 m and mirrors the blue cup's Y. Its motion remains a sinusoidal shuttle with the same amplitude as training. There is no orange ball task. Keep the unused orange support offset at zero.

## Scoring and limits

Run each program once per scene in table order, with a fresh controller and world reset each time. That gives 288 test episodes and one training episode. Verify both drive positions against the same commanded path throughout every recorded episode. Save every trial's event sequence, end tick, outcome and reason. Score a catch using the registered simulator. The first descending rim crossing must be within 70 mm of center. Retention requires 51 consecutive 100 Hz samples spanning 0.5 s, with horizontal offset at most 47 mm, center height from 25 to 95 mm and absolute vertical speed below 0.18 m/s. Every failure, including an unattempted throw, missed release window or 32 s timeout, stays in the denominator.

Report all pairwise gains, losses, joint successes and joint failures. In each comparison the first named arm gets a gain when only it succeeds. Also report swing, opening and rim counts, failure reasons and mean horizontal rim offset in mm conditional on a crossing. That mean can compare different subsets. Repeat the summaries by speed band in ascending order and phase direction in negative then positive order. No rerolls, outcome-dependent stopping, omitted cases or significance threshold. A tooling exception stops the run. Preserve any partial files and document the issue before repeating.

The unit is a generated scene. The matched arms, overlapping forecast windows and repeated physical mechanism do not supply independent replications of learning. The test covers one fitted program under new initial conditions in a fixed simulator. The swing, oscillator hypothesis, candidate family and safety guards are supplied by developers. This design cannot isolate the effect of launch calibration from the higher-order correction, test unfamiliar dynamics or establish hardware performance.

## Reproduction

Use Node 22.24.0 and `npm ci` at the registration commit. The manifest binds LF-normalized sources and raw installed MuJoCo JS and WASM bytes. The runner rebuilds the manifest and checks registered Git blobs before loading physics. Run from the repository root. Replace `REGISTRATION_SHA` with the full 40-character SHA of the commit that registered the manifest. Use an unused output name for a replication.

```sh
node --import tsx tools/transfer/run.ts verify REGISTRATION_SHA
node --import tsx tools/transfer/run.ts run REGISTRATION_SHA trial
node --import tsx tools/transfer/run.ts summary REGISTRATION_SHA trial
```

The output directory under `experiments/transfer/` contains `training.jsonl`, `frozen.json`, `rows.jsonl` and `summary.json`. Join rows to manifest inputs by ID. Event times are seconds and physical distances in events are metres. The `summary` command recomputes the report from the saved rows without physics. The `plan` command only creates a missing manifest. The `check` command checks it against the working tree. Neither command simulates a trial.
