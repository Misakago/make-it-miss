# What changed between the miss and the catch?

[简体中文](experiment.zh-CN.md)

In [Teach the throw](https://make-it-miss.togetherconsider.workers.dev/?challenge=learn&lang=en), the browser fits a timing rule to one miss. In the [film challenge](#the-film-challenge-on-120-new-starts), the robot caught both balls in **105/120** runs, up from **98/120** before fitting. A handwritten rule matched it.

## What we mean by heuristic learning

Jiayi Weng’s [Learning Beyond Gradients](https://trinkle23897.github.io/learning-beyond-gradients/) motivates a loop in which experience changes an executable rule. The [robotics example](https://trinkle23897.github.io/beating-neural-nets/#en-robotics) suggests writing a controller once and running it repeatedly. [Code as Policies](https://code-as-policies.github.io/) provides earlier examples of language models writing robot programs with feedback.

Between trials, a failure can change the program. The throw lesson [fits a rule locally](../src/sim/learn.ts). The vertical drop uses an [archived edit by Qwen3.8-27B](../experiments/learning.json). The [Trick shot preset](../src/policy/toss.ts) combines that drop with a handwritten throw. Choosing [Try with two balls](../src/lab/transfer.ts) after the lesson keeps the rule you fitted and changes the mission. The film follows this route.

Within each trial, the fixed program reads observations every 10 ms until it commits. A new observation can change the decision without changing the program. No model call or weight update occurs in this loop.

### What the program controls

The [simulator](../src/sim/index.ts) provides a seven-joint Panda arm. MuJoCo advances in 1 ms steps. The [program](../src/policy/program.ts) specifies one or two transfers, aim, drop height, timing, an obstacle response and up to two retries. The arm checks contact on both fingers, finger spacing and ball position to detect a grasp. Built-in routines can reacquire a slipped ball or reroute when the planned path intersects the gate region. In twin mode the white cup mirrors the blue cup’s Y motion on a straight rail. Otherwise white stays still.

The [observation interface](../src/contract.ts) gives simulator state, including object positions and the public drop marker. The [cup drive](../src/lab/track.ts) estimates velocity and acceleration from recent positions. The controller cannot read the route, upcoming interventions or scores. It has up to 12 local expressions and four state variables. The [interpreter](../src/policy/expression.ts) permits bounded arithmetic, comparisons and conditionals. A program can commit only when `ready && !blocked`. A drop sends the opening command immediately. A throw starts a [fixed 380 ms swing](../src/sim/swing.ts) and commands opening halfway through. Once committed, the program cannot retime the swing or steer the ball. These tests use supplied state and motions. They leave vision, learning to grasp and physical hardware untested.

### What counts as a catch?

After the opening command, the [scorer](../src/sim/index.ts) locates the ball center’s first downward crossing of rim height by interpolating between adjacent 1 ms samples. The horizontal distance between ball and target centers must be **under 70 mm**. A crossing alone earns no catch.

The ball must then pass **51 consecutive checks at 100 Hz**, spanning 0.5 s. Its center must be within 47 mm of the target axis and at least 25 but under 95 mm above the table. Absolute vertical speed must stay below 0.18 m/s at those checks. The radial limit allows 2 mm for [compliant contacts](../tools/sim/README.md). This sampled test does not require a cup-contact event or check every intervening millisecond. In the two-moving-cup task, both balls must pass the final window together. Missed windows, unattempted throws and timeouts count as failures.

## One training miss and 288 test throws

The [registered experiment](../tools/transfer/protocol.md) used one practice scene selected during development. The red ball missed the white cup by **122.4 mm** at rim height. From [one trace](../experiments/transfer/trial/training.jsonl), the local learner estimated the shuttle amplitude (295 mm) from 171 pre-swing measurements and the launch height (351.2 mm) and vertical speed (1.221 m/s) from the first 80 ms of flight.

It compared the original forecast with five recalibrated Taylor predictors of orders two through six. On **120 overlapping windows of that same trace**, the selected fourth-order rule reduced cup-position RMSE from 67.216 to 3.836 mm. These windows helped select the rule. Only the new scenes below test transfer. The runner [froze the programs](../experiments/transfer/trial/frozen.json) after one fit, without the browser’s six-case gate or a model call.

| Red into white | Catches | Mean distance at rim |
| --- | ---: | ---: |
| Original, constant acceleration | 86/96 | 32.600 mm |
| Fitted once | 96/96 | 8.722 mm |
| Handwritten reference | 96/96 | 8.272 mm |

Each program ran once on each of [96 new scenes](../experiments/transfer/manifest.json). All 288 crossed rim height, so the means include misses. The fitted rule kept all 86 previous catches. All ten gains came in the fastest of four peak-speed bands, 0.5625–0.6500 m/s. The [handwritten reference](../tools/transfer/README.md) used the same fourth-order correction with different launch estimates and had the lowest mean error.

The design crossed those bands with two phase directions and twelve starting-phase sectors, varying rail center and ball support. The target kept the same sinusoidal dynamics with no interventions. Developers supplied the swing, motion hypothesis and candidate formulas. This tests one fitted rule under new starts. It cannot separate calibration from prediction order or tell us how often another training miss would yield a good rule.

## The film challenge on 120 new starts

After the earlier two-cup study and its post hoc replay, we [preregistered 120 new starts](../tools/film-test/README.md). We changed only the task list in the three frozen programs above. Each faced the film’s pull, rising gate and reversal request at fixed times. The filmed example was excluded.

The fitted rule kept all 98 prior successes and added seven. The handwritten rule completed the same 105 missions. All three matched on the orange stage. Nine starts had no drop window. All six remaining fitted-rule misses followed reversal requests that arrived after the swing decision.

In [scene 011](https://make-it-miss.togetherconsider.workers.dev/?shot=11&play=1&compare=1), starting the swing 150 ms later turned a miss into a catch. In [scene 013](https://make-it-miss.togetherconsider.workers.dev/?shot=13&play=1), the arm committed at 8.34 s. The reversal request came before the fingers opened but too late to retime the throw. [Replay all 120 scenes](film-trials.md).

## Two moving cups in 480 runs

The [earlier preregistered test](../tools/holdout/protocol.md) compared four programs on 96 starts, then replayed 24 of those starts under stress. The [selected demo](trick-shot.md) set the clock baseline and contributed no scored row. The frozen preset dropped orange into blue with the archived rule, then threw red into white with a handwritten fourth-order predictor and known shuttle amplitude.

| Program | Orange caught | Both caught | Both in stress replays |
| --- | ---: | ---: | ---: |
| Demo clock | 14/96 | 3/96 | 0/24 |
| Constant velocity | 67/96 | 53/96 | 10/24 |
| Constant acceleration | 90/96 | 74/96 | 5/24 |
| Frozen Trick shot | 90/96 | 89/96 | 5/24 |

The 384 primary runs covered four equal groups with varied paths, speeds and starts. All 72 planned pulls and gate obstructions occurred for each program. The preset completed 22/24 undisturbed, 23/24 with a pull and gate, 21/24 with an added reversal and 23/24 with an added speed change. Six runs timed out before dropping orange. One red throw missed after a late speed change. The acceleration baseline shared the first step and reached the same 90 throws.

Of 48 scheduled drive changes for the preset, 38 came before its swing decision, seven after and three in runs with no swing. Three late requests came after rim crossing. Only 47 changed the cup path by at least 1 mm.

The **96 stress runs** reused the pull-and-gate starts. Each schedule targeted 20–160 ms after the preset’s original swing decision. One run had no swing and used the registered fallback. All four programs received the same schedule, so the timing targeted the preset asymmetrically. On 23 of 24 replays the preset had already committed. It completed **5/24**, down from 23/24 on those starts. Keep these dependent replays separate from the primary sample. The [report and raw records](../tools/holdout/README.md) include all outcomes and a signed-zero fix to the summary check.

### Post hoc replay with the fitted throw

Could the rule from the single-ball lesson handle the two-ball mission? In a [post hoc replay](../tools/replay-transfer/README.md), we replaced only the task list in the archived original, fitted and handwritten programs. Each ran on the same 96 published starts and 24 stress schedules, for 360 runs. We used no new holdout inputs and did no further fitting. The lesson’s original rule assumed a launch height of 360 mm and vertical speed of 1.12 m/s. The acceleration baseline in the earlier [two-cup study](../experiments/holdout/manifest.json) used 353 mm and 1.21 m/s.

Complete missions rose from **78/96 to 89/96** after fitting, with 11 gains and no losses. The handwritten rule succeeded on the same 89 starts. The orange stage matched across all three programs at 100 Hz and passed on 90 starts. On those starts, red missed 12 times before fitting and once afterward. All three programs completed the same **5/24** targeted stress replays. The [paired records](../experiments/replay-transfer/rows.jsonl) include every failure.

## One failure, one edit

In the separate **vertical drop** example, the original arm missed by 108.61 mm at the rim. On the repaired run the ball left the fingers **127.58 mm** from the cup’s center in the horizontal plane. The decision hinged on one question. Where will the cup be when the ball reaches its rim?

The handwritten starter opened when the cup’s **current** center was within 10 mm of the ball in the horizontal plane. At 3.230 s the offset was about 8.4 mm and the cup was moving at 0.50 m/s. The ball took 239.34 ms from the open command to rim height. A cup moving at that speed could travel about 120 mm in the interval. The nominal sideways clearance is only 45 mm.

The [trace](../src/lab/experiment.ts) includes the failure reason, recent events and measurements near alignment, release and rim crossing. The model received the task, old program and trace. The [prompt](../src/policy/prompts.ts) explicitly suggests a gravity-based fall time, finger delay and extrapolating cup motion. The example demonstrates implementing this guidance. It cannot tell us whether the model needed the trace to derive the rule.

```diff
- x = cupX
- y = cupY
+ h = max(0.0, ballZ - rim)
+ t = delay + sqrt(2.0 * h / g)
+ x = cupX + vx * t + 0.5 * ax * t * t
+ y = cupY + vy * t + 0.5 * ay * t * t
  miss = hypot(ballX - x, ballY - y)
  release = miss <= 0.01
```

The aim stayed over the same marker. The edit moved the opening command forward by **250 ms**. The 10 mm threshold applies to a prediction. Actual acceleration can change during flight, so a successful catch can have a larger measured error.

| Same input | Policy size | Open | Fingers clear | Error at rim | Retained |
| --- | ---: | ---: | ---: | ---: | --- |
| Current position | 209 B | 3.230 s | 3.233 s | 108.61 mm | No |
| Predicted position | 325 B | 2.980 s | 2.983 s | 13.76 mm | Yes |

Sizes count UTF-8 bytes of compact JSON (`JSON.stringify`), excluding the interpreter, simulation and authoring model. The recorded request took **6.544 s** wall time, including 5.608 s reported by the service. Paired validation took **1.857 s**, for **8.401 s** combined, excluding the original failed run. This is one recorded latency.

### The six-case gate

A repair must keep the mission and height, change the program, turn the original failure into a success and preserve every previous success across [six paired replays](../src/lab/experiment.ts). The cases cover the original scene, a stopped cup, a new starting point, reversed travel, a bend and a raised barrier. The starter passed only the stationary case. The edit passed all six. The rule permits an old failure on another case to persist.

A separate [local repair](../src/sim/recover.ts) illustrates what happens when the prediction breaks. Raising the speed setting from 0.50 to 0.55 m/s at 2.82 s triggered a 112.88 mm miss. A rule checking two consecutive acceleration readings delayed opening to 2.94 s and reduced the error to 15.45 mm. The [contact replay](../tools/sim/proof.ts) checks both episodes. The following evaluation uses the original saved model edit without that extra rule.

## Frozen comparison on 240 scenes

The [runner](../tools/evaluate.ts) records the controller hash, seeds and all [scene inputs](../experiments/paired/manifest.json) before scoring. Each of three controllers faces the same 240 scenes, giving 720 runs of **orange to blue at 0.40 m**. Starting phase, direction, peak speed (0.28–0.63 m/s), marker and ball supports vary. The fixed-time baseline opens when ready at or after 2.98 s, the repaired program’s successful time on the reference scene.

| Catches | Scenes | Fixed time | Current position | Predicted position |
| --- | ---: | ---: | ---: | ---: |
| Straight | 48 | 5 | 4 | 48 |
| Wave | 48 | 7 | 5 | 48 |
| Bend | 48 | 7 | 9 | 41 |
| Raised barrier | 48 | 9 | 7 | 48 |
| Scheduled reversal | 48 | 6 | 5 | 48 |
| **Total** | **240** | **34 (14.2%)** | **30 (12.5%)** | **233 (97.1%)** |

In the [per-scene records](../experiments/paired/results.json), the patch retained all 30 reactive successes and added 203. **All seven failures were bends where the arm never opened.** The predicted offset never met the gate in time. These scores describe this generator and one frozen pair of programs. They give no estimate for arbitrary hand-drawn paths or real robots.

The reversal row counts scheduled requests. For the patched program, 33 arrived before the open command, one on its tick and 11 afterward. Three fell after the run ended. The drive ramps toward the new velocity, so a request and an actual change of direction can occur at different times.

## A counterexample to “code learns faster”

A [separate benchmark](../tools/policy/README.md) isolates cup forecasting. It uses a different generated program and a fixed 239.34 ms label horizon. Each method sees four uniform-motion examples, then four more with acceleration. Selection uses 32 uniform and 32 accelerated validation windows across the two stages. The table shows planar RMSE on 256 new constant-acceleration windows and catches on [60 separate contact trials](../tools/policy/results/paired.ndjson) per snapshot. All predictors share the same arm, hover point and 10 mm gate.

| Predictor | Size | Initial | Update | RMSE, mm | Catches / 60 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Generated program | 313 B JSON | 5,265 ms | 19,177 ms | 1.43 → 1.43 | 56 → 56 |
| Small MLP | 56 weights | 13.6 ms | 4.9 ms | 34.44 → 1.24 | 45 → 56 |
| MLP, up to 32 fits per stage | 56 weights | 108.6 ms | 162.4 ms | 34.43 → 1.29 | 45 → 56 |
| Ridge regression | 8 coefficients | 0.83 ms | 0.69 ms | 34.35 → <0.001 | 43 → 56 |

The model already used acceleration. Both update requests produced unchanged proposals and the validator rejected them. The [MLP](../tools/policy/benchmark/predict.ts) learned displacement from four velocity and acceleration components using eight tanh units and a linear skip. Its update took milliseconds and matched the program’s catch count. Constant-acceleration displacement is linear in those features, which favors ridge regression.

The [full report](../tools/policy/results/comparison.json) includes varying acceleration, simulated tracks and fitted weights. The generator had pretraining and physics guidance. Its timings include network latency and rejected attempts. The local CPU timings include fitting and selection. Shared data generation and final evaluation are excluded. The table compares workflows with different prior knowledge and cost structures. It cannot rank program synthesis against general vision-language-action training.

## Reproduce from the repository root

Use Node.js 22.24.0 and run `npm ci`. To rerun physics, follow the pinned revisions in the [throw protocol](../tools/transfer/protocol.md) and [two-cup instructions](../tools/holdout/README.md). To check only the published summaries, use the following commands. The throw command needs the [registered input files](https://github.com/Misakago/make-it-miss/commit/13f725450d1bcf569031dbec0eca0f24fc774553) and Git history.

```sh
node --import tsx tools/transfer/run.ts summary 13f725450d1bcf569031dbec0eca0f24fc774553 trial
node --import tsx tools/holdout/summary.ts experiments/holdout --archive-only --verify
node --import tsx tools/replay-transfer/run.ts verify experiments/replay-transfer
```

To rerun all 360 post hoc episodes, follow the [source and output comparison instructions](../tools/replay-transfer/README.md#audit-and-reproduction) and use an empty output directory.

```sh
node --import tsx tools/replay-transfer/run.ts run .tmp/replay-transfer
```

The following drop and predictor checks run offline with archived model responses. The paired runner writes to a separate output directory.

```sh
node --import tsx tools/sim/proof.ts
node --import tsx --test tests/sim/proof.test.ts
node --import tsx tools/evaluate.ts .tmp/paired-replay
node --import tsx tools/policy/benchmark/compare.ts tools/policy/results tools/policy/results/comparison.json
node --import tsx tools/policy/benchmark/paired.ts tools/policy/results/comparison.json
```

Compare the new `results.json` summary and rows against the [archive](../experiments/paired/results.json). The last two commands refit using the archived restart counts and replay the saved snapshots, respectively. Timings will vary.

To rerun just the original six validation pairs, print the scene name, starter outcome, repaired outcome and final acceptance decision.

```sh
node --import tsx --input-type=module -e "
import {readFileSync} from 'node:fs'
import {createSim} from './src/sim/index.ts'
import {evaluateRepair} from './src/lab/experiment.ts'
const {scenario,request,repair}=JSON.parse(readFileSync('experiments/learning.json','utf8'))
const sim=await createSim()
const out=evaluateRepair(sim,{scenario,policy:request.previous},repair.policy)
sim.dispose()
console.table(out.pairs.map(p=>[p.name,p.before.success,p.after.success]))
console.log(out.accepted)
"
```
