# Controller experiments

Run commands at the repository root after installing the locked dependencies. Everything here runs offline. The model outputs below are development records. Visitors run saved controllers locally.

## What the local parser handles

The [local parser](../../src/policy/local.ts) recognizes English, Simplified Chinese, Traditional Chinese, Japanese and Korean descriptions of one or two transfers. It reads the order of the balls and cups, one height for the full run, one obstruction response and up to two grasp retries. Each ball can be used once. In the default scene the blue cup moves and white stays still. The red-to-white toss can use a second moving rail in twin mode. Use the speed slider to change the drive. This grammar has a limited vocabulary. Check the proposed program before interpreting a result.

For a moving target the parser reuses the [saved repair](../../experiments/learning.json). For exclusively stationary targets it reuses the stationary controller in archived response 3. We ran the 20 instruction fixtures again through these local rules. All 20 matched the expected fields and completed one episode each in the [local replay](results/local.json). These fixtures were available while writing the parser.

The [language tests](../../tests/policy/languages.test.ts) check seven equivalent menu entries in each of the five languages. All 35 completed the default simulation. The fourth and fifth entries also faced a raised wall, with both obstruction and clearance events recorded. These are seven physical tasks expressed in five languages. They do not measure open-ended language understanding.

### Stable messages for the localization layer

`localPolicy(task)` reads the task independently of the UI language. `localSamples(lang)` returns a fresh array for `en`, `zh-CN`, `zh-TW`, `ja` or `ko`. The UI can translate these exact `PolicyError.message` strings without interpolating any task text.

| Condition | Message |
| --- | --- |
| Unknown, unsupported or ambiguous task | `Try “Orange to blue, then red to white.” Use each ball once and choose a moving blue or still white cup.` |
| Requested drive speed | `Set the cup speed with the slider. Use the task field for the drop.` |
| Invalid or conflicting height | `Set one drop height between 30.5 and 41.5 cm for the whole run.` |
| Invalid or conflicting retries | `Choose zero, one or two retries for the whole run.` |
| Conflicting wall responses | `Choose one wall response. Try wait, retreat or reroute.` |

## Did the generated instructions run?

We wrote [20 tasks](../../src/policy/cases.ts) in English and Chinese before collecting the responses. [All 20](results/intents.ndjson) came from Qwen3.8-27B through Workers AI during development. Each matched the requested balls, cup order and explicit constraints. The service returned 19 valid proposals on its first attempt and retried one. The median Worker duration was 4.70 s, the 95th percentile 8.37 s and the maximum 30.66 s. The client spent 144.2 s total waiting for these responses, excluding rate-limit spacing.

Each program completed one [MuJoCo episode](results/audit.json) in the default scene. For requests that mentioned a gate, it rose at 0.99 s and lowered at 1.98 s. Three routes actually encountered it. This is a check of these 20 instructions and one scene, with no estimate of general language coverage. An earlier pilot with a different prompt and model produced controllers that waited for the ball to fall **before** opening the hand. The proposal validator now checks simple observations for gross errors.

The current [model output checks](../../src/lab/intent.ts) bind the seven published local instructions and two advanced examples in all five languages. They reject wrong targets, order and explicit parameter mismatches on the examples. Synthetic counterexamples also probe stationary targets, the sign of Y motion and changing speed. A finite set of probes cannot establish whether a program follows every free-form instruction. The [tests](../../tests/lab/intent.test.ts) include negative cases.

The archived `probes` in the API log are separate, idealized timing checks. They used the initial 4 ms finger-delay estimate. The simulation and current probes use the later 3 ms estimate. Replaying the contact audit at 3 ms preserved the counts.

## Can code adapt faster than a small neural network?

We isolated a single question. Given the cup's current motion at a fixed hover height, where will its center be when a falling ball crosses the rim? All predictors share the same motion controller, fixed hover point and 10 mm opening gate. This comparison uses only the generated expressions for the cup's estimated X and Y. It is independent of the interactive repair shown in the main demo.

The local fits were faster. The generated program already accounted for acceleration before seeing accelerated examples. Both requests to improve that program returned unchanged proposals. The API rejected them, and the frozen initial program remained in use. The neural network learned the acceleration response from the additional examples.

| Predictor | Calibration | Update | Uniform speed | Constant acceleration | Varying acceleration |
| --- | ---: | ---: | ---: | ---: | ---: |
| Generated program | 5,265 ms | 19,177 ms | 1.17 → 1.17 | 1.43 → 1.43 | 8.54 → 8.54 |
| 56-parameter network | 13.6 ms | 4.9 ms | 1.25 → 0.65 | 34.44 → 1.24 | 34.45 → 8.64 |
| Network under the same time caps | 108.6 ms | 162.4 ms | 1.17 → 0.70 | 34.43 → 1.29 | 34.44 → 8.65 |
| Ridge regression | 0.83 ms | 0.69 ms | <0.001 → <0.001 | 34.35 → <0.001 | 34.41 → 8.46 |

The last three columns show planar RMSE in millimeters before and after the update. Each column covers 256 independent replay windows. The constant-acceleration labels are linear in the supplied features, which favors ridge regression. Changing acceleration introduces unobserved future motion. [The full report](results/comparison.json) also includes 384 held-out windows on the app's sinusoidal line, bend and wave drives, validation scores and every set of weights.

For an end-to-end check we ran [480 contact simulations](results/paired.ndjson) with the same 60 paths for every predictor, split evenly across line, bend and wave. Generated code retained the ball in 56/60 trials both times. Both network variants went from 45/60 to 56/60. Ridge went from 43/60 to 56/60. A missed release window counts as a failed catch. A one-millimeter error in predicting cup position does not guarantee the cup retains the ball.

### Data and selection

* A single calibration run at a nominal 0.4 m measured 239.34 ms from open command to rim crossing. The cup replay uses that fixed interval for every predictor. Analytic labels are rounded to the nearest micrometer. The drive labels interpolate at the same time using the independent 100 Hz cup drive.
* Each method received the same four [constant-speed examples](results/calibration.json) and four extra [accelerated examples](results/correction.json). The API's second [correction request](results/retry.json) also included the first program's residuals on those same four rows. It added no new labels. The generator has a pretrained model, an explicit physics prompt and a DSL. The network and regression receive four scaled velocity and acceleration components and learn displacement, which is then added to the current position. This equalizes the observed training rows, while the prior knowledge differs.
* The network has eight tanh units, a linear skip and no bias. It uses deterministic full-batch Adam for up to 1,500 epochs per fit. One run uses a single initialization and then warm-starts on the combined eight examples. The time-capped variant tries up to 32 fits per phase within the model's observed request time. Each phase finished all 32 early. Both use the same examples. The low-data regression reference solves the regularized linear fit directly.
* Calibration selection uses 32 new uniform windows. Updates compete against the retained model on those 32 plus 32 new accelerating windows, using pooled RMSE. Test rows are generated after selection. No test data enters fitting or the model requests.
* Times are single observations on Node 22.24.0 and an Intel i5-12490F CPU. The model path includes network latency, validation and rejected work, with one initial inference and two update requests that each used both inference attempts. The local paths include fitting and selection. The shared measurement, data generation, final scoring and contact trials are excluded from fitting time. The API did not return a billed amount. Treat these times as measurements of this setup, not a claim about general robot training.

## Reproduce offline

```sh
node --import tsx --test tests/policy/*.test.ts
node --import tsx tools/policy/audit.ts --local
node --import tsx tools/policy/audit.ts tools/policy/results/intents.ndjson
node --import tsx tools/policy/benchmark/calibrate.ts
node --import tsx tools/policy/benchmark/compare.ts tools/policy/results tools/policy/results/comparison.json
node --import tsx tools/policy/benchmark/paired.ts tools/policy/results/comparison.json
```

The final argument to `compare.ts` fixes the number of restarts to the archived count. Omit it to measure the time cap on your machine. The paired command runs the contact simulations against the frozen snapshots.

## Recreate a failed episode

```sh
node --import tsx tools/policy/repair.ts speed-bump
node --import tsx tools/policy/repair.ts tight-bend
node --import tsx tools/policy/repair.ts tight-bend tools/policy/results/tight-bend.answer.json
```

These commands replay a failure, check the observations against the archived trace and print the messages that describe it. To score a local candidate, append the path of its JSON file. The tool checks the policy, compares it against the original in six scenes and prints both traces. No commands call a model.

The original program in both cases came from the first bilingual test. A [speed change](results/speed-bump.evaluation.json) led to a miss. The model returned the same program, which the validator rejected. A [tight bend](results/tight-bend.evaluation.json) caused a timeout. The proposed change widened the opening gate from 10 to 50 mm, yielding 6/6 successful episodes including the prior failure, up from 5/6. That threshold exceeds the nominal 45 mm radial clearance, so we retained this as a case study. It is not the default.
