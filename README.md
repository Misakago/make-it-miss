[![Make It Miss. A Panda arm drops a ball into a moving cup.](public/social.jpg)](https://make-it-miss.togetherconsider.workers.dev/)

[**Open the lab**](https://make-it-miss.togetherconsider.workers.dev/) · [简体中文](https://make-it-miss.togetherconsider.workers.dev/?lang=zh-CN) · [繁體中文](https://make-it-miss.togetherconsider.workers.dev/?lang=zh-TW) · [日本語](https://make-it-miss.togetherconsider.workers.dev/?lang=ja) · [한국어](https://make-it-miss.togetherconsider.workers.dev/?lang=ko) · [Experiment notes](docs/experiment.md) · [实验说明](docs/experiment.zh-CN.md)

# Make It Miss

**Reverse both cups while the ball is in the air. Now do it 660 ms earlier.**

The first change makes the robot miss. The second gives it time to delay its throw by 490 ms and land the shot. Try the [interactive guide](https://make-it-miss.togetherconsider.workers.dev/?tour=1) or jump straight to the [trick shot](https://make-it-miss.togetherconsider.workers.dev/?challenge=trick&play=1). You can orbit the robot, change the inputs and scrub the replay. All eight challenges run in your browser without an API key.

In the trick shot, a ball slips, a wall rises and both cups reverse. The arm still has to throw the red ball across the table. It travels **304 mm** horizontally by the time it reaches rim height. [See the measured poses, launch velocity and failure cases.](docs/trick-shot.md)

## What did the model change?

A seven-joint arm picks up a ball. A cup slides across the table. If the gripper waits until the cup is directly underneath, the ball passes **108.6 mm** from the center at rim height. The cup has already moved on.

An LLM received a failure trace, the starter program and instructions to estimate fall time and predict cup motion. It wrote a patch that opened the gripper **250 ms earlier** in this scene. This time the ball passed **13.8 mm** from center at rim height and stayed in the cup. The trick shot combines this rule with a separate [local throw controller](src/policy/toss.ts) and built-in grip recovery.

[Run the experiment](https://make-it-miss.togetherconsider.workers.dev/?challenge=clock&lang=en) → **Run trial** → **Test AI patch** → **Try the speed change** → **Test local repair**. Drag the camera, scrub both runs together or change the code yourself. Everything in that sequence runs on your device. Use the sun or moon in the toolbar to choose a light studio, a dark studio or the system setting.

## Try to break it

| Challenge | What happens |
| --- | --- |
| [Trick shot](https://make-it-miss.togetherconsider.workers.dev/?challenge=trick) | Regrip, clear the wall, drop into blue and throw into white as the targets switch direction. |
| [The gauntlet](https://make-it-miss.togetherconsider.workers.dev/?challenge=gauntlet) | Two moving targets at the highest speed setting. Both balls must stay in their cups. |
| [Beat the clock](https://make-it-miss.togetherconsider.workers.dev/?challenge=clock) | Reproduce the miss. Inspect the code and compare the two releases in slow motion. |
| [Speed change](https://make-it-miss.togetherconsider.workers.dev/?challenge=speed) | The cup speeds up at 2.82 s. A second failure gives a local algorithm a new regression test. |
| [Knock it loose](https://make-it-miss.togetherconsider.workers.dev/?challenge=nudge) | A brief sideways force rolls the ball off its support. The gripper closes on air. |
| [Slip and recover](https://make-it-miss.togetherconsider.workers.dev/?challenge=slip) | The ball slips and a wall rises. Watch the arm locate the ball, grasp again and carry it over the wall. |
| [Double drop](https://make-it-miss.togetherconsider.workers.dev/?challenge=duet) | Two balls, two cups, one task program. |
| [The missing window](https://make-it-miss.togetherconsider.workers.dev/?challenge=bend) | Revisit a genuine failure from the held-out trials. |

Or draw a route, reverse the cup mid-flight, raise the barrier, adjust speed and share the resulting challenge. The URL contains the validated controller, scenario and timed inputs so another browser can simulate it from the beginning. Inspect the code before sharing it.

## Where the learning happens

1. **Write a small program.** The starter is handwritten. An [archived model call](experiments/learning.json) produced the first fix. You can edit the JSON, use local commands or explicitly connect your own model to generate a new program.
2. **Run it in feedback.** A [bounded expression interpreter](src/policy) reads motion, readiness and time at 100 Hz until it commits to an action. The arm updates its joint controls, checks its planned path for obstacles and uses contact feedback to recover from a failed grasp. [MuJoCo](https://github.com/google-deepmind/mujoco) integrates rigid bodies at 1,000 Hz. The controller cannot read the future route.
3. **Make the failure a test.** The failed trace can drive a [local edit](src/sim/recover.ts) or a model request. Every proposed fix must pass the original failure and preserve previous successes across five more scenes. Failed proposals stay visible. [See the gate](src/lab/experiment.ts).

The saved program estimates when the ball will reach rim height, then projects the cup’s position forward by that amount. Its core equations are visible in the **Code** tab.

```text
h = max(0.0, ballZ - rim)
t = delay + sqrt(2.0 * h / g)
x = cupX + vx * t + 0.5 * ax * t * t
y = cupY + vy * t + 0.5 * ay * t * t
```

This is a concrete version of [Jiayi Weng’s heuristic learning idea](https://trinkle23897.github.io/learning-beyond-gradients/). Experience changes an inspectable program. The fast control loop can keep running without a model call. Related work includes [Code as Policies](https://code-as-policies.github.io/) and [VoxPoser](https://voxposer.github.io/). The original discussion is [here](https://x.com/Trinkle23897/status/2136741783677829219), [here](https://x.com/Trinkle23897/status/2137789994047852852) and [here](https://x.com/Trinkle23897/status/2138156935421755597).

## 240 held-out scenes, three controllers

We froze the programs before the sweep. Each controller faced the same 240 seeded starts, including curves, raised barriers and scheduled reversals. A catch requires the ball to remain in the cup for 0.5 s.

| Release rule | Catches | Rate |
| --- | ---: | ---: |
| Fixed time | 34 / 240 | 14.2% |
| Cup directly underneath | 30 / 240 | 12.5% |
| AI-written prediction | **233 / 240** | **97.1%** |

All seven failures were on arcs. The release tolerance was too strict and the gripper never opened. Some scheduled reversals occurred after release or scoring. See the [inputs](experiments/paired/manifest.json), [per-run outcomes](experiments/paired/results.json), [physical checks](tools/sim/README.md) and [methodology](docs/experiment.md).

These numbers describe a simulated timing task with supplied state and motion primitives. They do not measure camera perception, real hardware or general VLA capability. In a [separate prediction experiment](tools/policy/README.md), a small neural network trained faster and tied the program on the final 60-case catch test. The prompt supplied a physics prior. We did not isolate the causal contribution of the failure trace.

## Run it locally

Use Node.js 22.19 or newer and a browser with WebGL 2 and WebAssembly.

```sh
git clone https://github.com/Misakago/make-it-miss.git
cd make-it-miss
npm ci
npm run dev
```

Open [localhost](http://127.0.0.1:38905/). Seven examples in each of English, Simplified Chinese, Traditional Chinese, Japanese and Korean cover the two balls, two cups, a red-to-white toss, drop height, retries and obstacle responses. Start with the examples to see the local grammar.

```sh
npm run check
npm test
node --import tsx tools/sim/proof.ts
node --import tsx tools/evaluate.ts .tmp/paired
npm run build
```

The full sweep runs 720 episodes and writes the two comparison files to `.tmp/paired/`. Run [browser checks](tools/qa/README.md) with the development server open. [Rebuild the visual assets](tools/scene/README.md) or [render the synchronized evidence clip](tools/evidence/README.md).

## Models and privacy

The deployed app is a static Cloudflare Workers site. It has no model endpoint, model binding, account system or analytics. The default flow uses saved code and a deterministic local task grammar. No API key is required.

**Use my model** is optional. Try asking it to open only when the cup moves in the positive Y direction, or when two consecutive speed readings agree within 0.02 m/s. Model outputs still have to use the supported primitives and pass the interpreter checks.

Enter an HTTPS Chat Completions base URL, model ID and restricted key from a provider you trust that supports browser requests. When you explicitly generate, the browser contacts that endpoint directly. A repair includes the previous program and failure trace. Provider charges can apply. The key stays in page memory until disconnect or reload. The only local preferences are language, appearance and whether you left the quick start. No arbitrary generated JavaScript is executed. This simulation should never be connected directly to hardware.

## Credits

Built with [MuJoCo](https://github.com/google-deepmind/mujoco), [Three.js](https://threejs.org/) and [Material Web](https://github.com/material-components/material-web). Layout, input and accessibility draw on [Apple’s Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/). The Panda model is adapted from [MuJoCo Menagerie](https://github.com/google-deepmind/mujoco_menagerie/tree/0b8773ab17a2472e819ac366cd9f73d4df352435/franka_emika_panda).

[Apache 2.0](LICENSE) · [Project notice](NOTICE) · [Third-party software and fonts](public/notices.txt) · [Model changes](public/models/PANDA-NOTICE.txt)
