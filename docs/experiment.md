# What changed between the miss and the catch?

[简体中文](experiment.zh-CN.md)

When the ball left the fingers, its center was still **127.58 mm** from the cup’s center in the horizontal plane. On the previous try, the same arm missed by 108.61 mm at the rim. This time it opened earlier. The decision hinged on one question. Where will the cup be when the ball reaches its rim?

## What we mean by heuristic learning

Jiayi Weng’s [Learning Beyond Gradients](https://trinkle23897.github.io/learning-beyond-gradients/) motivates a loop in which experience changes an executable rule. The [robotics example](https://trinkle23897.github.io/beating-neural-nets/#en-robotics) suggests writing a controller once and running it repeatedly. [Code as Policies](https://code-as-policies.github.io/) provides earlier examples of language models writing robot programs with feedback.

Here the persistent change is a small program. Within a trial it reads sensors every 10 ms. Between trials a failed trajectory informs a proposed edit, which must pass replay checks. Model weights stay fixed. The [archived experiment](../experiments/learning.json) starts with a **handwritten** reactive program and records one Qwen3.8-27B repair. The default browser replay runs the saved programs locally. No language model sits in the control loop.

### What the program controls

The [simulator](../src/sim/index.ts) provides a seven-joint Panda arm, grasping, transport, obstacle responses and contact physics. MuJoCo advances in 1 ms steps. The [program](../src/policy/program.ts) specifies one or two ordered transfers, a hover point and height, when to open, how to respond to an obstruction and up to two retries. The task vocabulary covers orange and red balls, a moving blue cup and a stationary white cup. The paired experiment uses only **orange to blue at 0.40 m**.

The [observation interface](../src/contract.ts) gives simulator state, including object positions and the public drop marker. The [cup drive](../src/lab/track.ts) estimates velocity and acceleration from recent positions. The controller cannot read the route, upcoming interventions or scores. It has up to 12 local expressions and four state variables. The [interpreter](../src/policy/expression.ts) permits bounded arithmetic, comparisons and conditionals. The host requires `ready && !blocked` before opening. These trials test release decisions with supplied state and motion primitives. They leave vision, learning to grasp and physical hardware untested.

## One failure, one edit

The starter opened when the cup’s **current** center was within 10 mm of the ball in the horizontal plane. At 3.230 s the offset was about 8.4 mm and the cup was moving at 0.50 m/s. The ball took 239.34 ms from the open command to rim height. A cup moving at that speed could travel about 120 mm in the interval. The nominal sideways clearance is only 45 mm.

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

The [runner](../tools/evaluate.ts) records the controller hash, seeds and all [scene inputs](../experiments/paired/manifest.json) before scoring. Each of three controllers faces the same 240 scenes, giving 720 runs. Starting phase, direction, peak speed (0.28–0.63 m/s), marker and ball supports vary. The fixed-time baseline opens when ready at or after 2.98 s, the repaired program’s successful time on the reference scene.

| Catches | Scenes | Fixed time | Current position | Predicted position |
| --- | ---: | ---: | ---: | ---: |
| Straight | 48 | 5 | 4 | 48 |
| Wave | 48 | 7 | 5 | 48 |
| Bend | 48 | 7 | 9 | 41 |
| Raised barrier | 48 | 9 | 7 | 48 |
| Direction change | 48 | 6 | 5 | 48 |
| **Total** | **240** | **34 (14.2%)** | **30 (12.5%)** | **233 (97.1%)** |

The [scorer](../src/sim/index.ts) checks entry at the rim and requires the ball to stay inside with low vertical speed for 0.5 s. In the [per-scene records](../experiments/paired/results.json), the patch retained all 30 reactive successes and added 203. **All seven failures were bends where the arm never opened.** The predicted offset never met the gate in time. These scores describe this generator and one frozen pair of programs. They give no estimate for arbitrary hand-drawn paths or real robots.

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

Use Node.js 22 and the lockfile. After installation these commands run offline with archived model responses. The paired runner writes to a separate output directory.

```sh
npm ci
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
