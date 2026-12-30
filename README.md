[![The white earbuds have lost the two dark dots the old program relied on.](public/five/frontier/social.jpg)](https://make-it-miss.togetherconsider.workers.dev/five/dots/)

# Five tasks in 4,740 bytes

**[Try it in your browser](https://make-it-miss.togetherconsider.workers.dev/five/?v=3)** · [简体中文](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&lang=zh-CN) · [繁體中文](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&lang=zh-TW) · [日本語](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&lang=ja) · [한국어](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&lang=ko)

Paint the two dark dots on a pair of earbuds white. The robot goes from **128/128 to 0/128**. It never even moves. [Change the paint yourself](https://make-it-miss.togetherconsider.workers.dev/five/dots/).

Codex rewrote the controller to measure the outline and the offset of the stem. **128/128** on the same layouts, then **2,000/2,000** on new white pairs. [See the failures, the code change and the new tests](five/frontier/).

The [same RGB-only Python program](five/frontier/policy.py) passed all 5,000 standard and all 5,000 shifted starts **on each of five tasks** in our own MuJoCo setup. [Inspect all ten groups](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&results=1). When we shifted the camera image further in a separate diagnostic, it failed seven times. We kept those cases too.

[Watch all five first takes](https://github.com/Misakago/make-it-miss/releases/download/v3.0.0/first-take.mp4) · [See a miss that changed the code](https://make-it-miss.togetherconsider.workers.dev/five/miss/) · [Choose both pushes](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&task=shoves&mode=shifted&seed=41783&push=45%2C-60) · [Audit three independent draws](https://github.com/Misakago/make-it-miss/releases/download/v3.0.0/three-draws-audit.zip) · [Methods](five/README.md)

This is a [Heuristic Learning](https://trinkle23897.github.io/learning-beyond-gradients/) experiment responding to [Jiayi Weng](https://x.com/Trinkle23897/status/2137792253796175998). The tasks come from [RoboParty’s INTACT-Zero demonstrations](https://roboparty.github.io/INTACT-Zero/). The controller gets RGB images and sends motion targets to two Cartesian grippers in a calibrated workspace. No task labels, demonstration trajectories or learned weights. [What the simulator simplifies](five/frontier/SCOPE.md) · [The original throwing experiment](https://make-it-miss.togetherconsider.workers.dev/)

---

[![Heuristic Learning. One miss. New code. A simulated Panda arm throws at a moving cup.](public/one-miss.jpg)](https://make-it-miss.togetherconsider.workers.dev/?shot=12&compare=wait&play=1)

[**Try it in your browser**](https://make-it-miss.togetherconsider.workers.dev/) · [简体中文](https://make-it-miss.togetherconsider.workers.dev/?lang=zh-CN) · [繁體中文](https://make-it-miss.togetherconsider.workers.dev/?lang=zh-TW) · [日本語](https://make-it-miss.togetherconsider.workers.dev/?lang=ja) · [한국어](https://make-it-miss.togetherconsider.workers.dev/?lang=ko) · [Methods](docs/experiment.md) · [实验说明](docs/experiment.zh-CN.md)

# Make It Miss · The original throw

**Heuristic Learning from a single missed throw.** A simulated robot misses by 122.4 mm. The browser uses that flight to rewrite the code that predicts where the cup will be. The gripper opens 140 ms later on the retry. The ball crosses the rim 5.6 mm off center.

Would adding a 140 ms timer work just as well? On that throw the two programs produce **identical motion**. Now add a second ball, raise a wall and reverse both cups.

[**Run both programs side by side**](https://make-it-miss.togetherconsider.workers.dev/?shot=12&compare=wait&play=1) · [Watch the 16-second film](https://github.com/Misakago/make-it-miss/releases/download/v1.1.0/one-miss.mp4) · [See the timing change across tasks](https://github.com/Misakago/make-it-miss/releases/download/v1.1.0/same-rule.mp4)

<p align="center">
  <a href="https://make-it-miss.togetherconsider.workers.dev/?shot=12&amp;compare=wait&amp;play=1">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/one-miss.jpg">
      <img src="docs/one-miss.webp" width="460" alt="One miss changes the cup forecast. In two-ball trial 012, a fixed wait misses by 130.3 mm. The same fitted rule catches the ball 0.95 mm off center.">
    </picture>
  </a>
</p>

In the filmed run, **012**, the fixed wait misses by **130.3 mm**. The fitted program releases 10 ms earlier than the original. The ball passes within **0.95 mm** of the cup center at rim height. The original also catches both balls on this start. In [**013**](https://make-it-miss.togetherconsider.workers.dev/?shot=13&compare=wait&play=1), only the fixed wait succeeds.

MuJoCo runs locally in a browser worker. Inspect the code, change the cup motion or share a challenge. **All nine challenges and the learning experiment work without an API key.**

## Teach the throw

1. [Start with one miss](https://make-it-miss.togetherconsider.workers.dev/?challenge=learn&play=1&lang=en). The red ball crosses rim height **122.4 mm** from the center of the white cup.
2. Choose **Learn from this miss**. The browser estimates launch conditions and cup travel from the recording, compares six forecasts, then checks the proposed code on six paired scenes. The new rule opens the gripper **140 ms later**. The offset falls to **5.6 mm**.
3. Choose **Try with two balls**. The [transfer](src/lab/transfer.ts) changes the scene and task list while keeping the fitted formulas. You can still reverse the cups or change their speed.

[Download the 7.5-second comparison](https://github.com/Misakago/make-it-miss/releases/download/v1.0.0/learned-throw.mp4) · [Inspect the learner](src/sim/learn.ts) · [See all six forecasts](experiments/transfer/trial/frozen.json)

## Does it work on new starts?

We published the original, fitted and handwritten programs, inputs and protocols before scoring. We then added a [fixed wait](tools/fixed-wait/README.md) using the 140 ms measured on the practice throw. That comparison is **post hoc**. The practice throw and [original gallery run](https://make-it-miss.togetherconsider.workers.dev/?shot=film&play=1) contribute no test rows. The new films show examples selected after scoring.

| Fresh starts | Original | Fixed +140 ms | Fitted once | Handwritten |
| --- | ---: | ---: | ---: | ---: |
| [Single throw](tools/transfer/README.md) | 86/96 | 88/96 | **96/96** | 96/96 |
| [Two balls with slip, wall and reversal](tools/film-test/README.md) | 98/120 | 97/120 | **105/120** | 105/120 |

A catch requires 0.5 s of retention. In a two-ball mission both balls must pass the final checks together. The fixed wait gained eight wins and lost nine relative to the original. **The fitted program kept all 98 wins and added seven.** On every start the fitted program won, either the original or the fixed wait worked too. [See the result of each paired trial](docs/two-ball-results.png).

* [**011**](https://make-it-miss.togetherconsider.workers.dev/?shot=11&compare=1&play=1) · The fitted rule releases 150 ms later, turning a miss into a catch.
* [**002**](https://make-it-miss.togetherconsider.workers.dev/?shot=2&compare=1&play=1) · The same rule releases 4.40 s earlier. Both programs score.
* Across 111 paired red throws the fitted program released earlier 20 times, on the same tick 16 times and later 75 times. Nine other runs never found a window for orange. They count as failures. Six more failed after a late reversal. [Replay all 360 registered runs](docs/film-trials.md) or [audit the new films](tools/rewrite/README.md).

A separate [two-cup study](tools/holdout/README.md) tested the gallery's handwritten throw. It caught both balls in 89/96 starts, falling to 5/24 on targeted late-change replays. The [post hoc comparison](tools/replay-transfer/README.md) on those public inputs found 78/96 before fitting and 89/96 after, with 5/24 for both under stress. The stress cases reuse earlier starts.

## What changes, and when?

* **During a trial**, a [bounded program](src/policy) observes state at 100 Hz. A fresh velocity or contact reading can delay a swing, trigger another grasp or change the route over a barrier. MuJoCo advances the rigid bodies at 1,000 Hz. The program cannot read a future route, upcoming disturbances or the score. A committed swing cannot be retimed.
* **Between trials**, a miss can change the code. The throw lesson estimates launch height and speed from 80 ms of flight. It compares the original prediction with five recalibrated Taylor forecasts on a later section of the same trace. The selected fourth-order rule is checked against the miss and five other scenes. The [acceptance test](src/lab/experiment.ts) requires a new catch and preserves prior successes. The separate new-start tests above use frozen programs.

This is our implementation of [Jiayi Weng’s heuristic learning idea](https://trinkle23897.github.io/learning-beyond-gradients/). The [pen-spinning](https://x.com/Trinkle23897/status/2137789994047852852), [benchmark](https://x.com/Trinkle23897/status/2136741783677829219) and [robotics challenge](https://x.com/Trinkle23897/status/2138156935421755597) posts motivated short, inspectable programs and explicit tests on unfamiliar starts. Related projects include [Code as Policies](https://code-as-policies.github.io/) and [VoxPoser](https://voxposer.github.io/).

## Where does an LLM fit?

For the first drop, a model received a starter program, a failure trace and a hint to estimate fall time and predict cup motion. It [wrote a patch](experiments/learning.json) that opened the fingers **250 ms earlier** on this input. The ball’s offset fell from 108.6 mm to 13.8 mm. The saved prediction is also used for orange in the film.

```text
h = max(0.0, ballZ - rim)
t = delay + sqrt(2.0 * h / g)
x = cupX + vx * t + 0.5 * ax * t * t
y = cupY + vy * t + 0.5 * ay * t * t
```

[Reproduce the model edit](https://make-it-miss.togetherconsider.workers.dev/?challenge=clock&lang=en) → **Run trial** → **Test AI patch** → **Try the speed change** → **Test local repair**.

In a separate [240-scene drop comparison](docs/experiment.md#frozen-comparison-on-240-scenes), fixed timing caught 34 balls, opening over the cup caught 30, and the model’s program caught **233**. The seven failures were missed release windows on arcs. The prompt supplied a physics prior. We did not measure how much the failure trace alone contributed.

**Scope.** These experiments use simulated state, supplied motion primitives and a small family of candidate formulas. They do not evaluate visual perception, learning the grasp from scratch, real robots or general VLA performance. A [small neural predictor](tools/policy/README.md) trained faster and tied the generated program on a separate 60-case catch test.

## Try to break it

Start with the [interactive guide](https://make-it-miss.togetherconsider.workers.dev/?tour=1). Moving the reversal command 660 ms earlier makes the same program throw 490 ms later. Change the speed, draw a route, watch the contact log, or share your inputs for someone else to try.

| Challenge | What happens |
| --- | --- |
| [Teach the throw](https://make-it-miss.togetherconsider.workers.dev/?challenge=learn) | Fit a timing rule, then take it into the two-ball challenge. |
| [Trick shot](https://make-it-miss.togetherconsider.workers.dev/?challenge=trick) | Try the [handwritten version](docs/trick-shot.md) of the film challenge. |
| [The gauntlet](https://make-it-miss.togetherconsider.workers.dev/?challenge=gauntlet) | Two moving targets at the highest speed setting. Both balls must stay in their cups. |
| [Beat the clock](https://make-it-miss.togetherconsider.workers.dev/?challenge=clock) | Reproduce the miss. Inspect the code and compare the two releases in slow motion. |
| [Speed change](https://make-it-miss.togetherconsider.workers.dev/?challenge=speed) | The cup speeds up at 2.82 s. A second failure gives a local algorithm a new regression test. |
| [Knock it loose](https://make-it-miss.togetherconsider.workers.dev/?challenge=nudge) | A brief sideways force rolls the ball off its support. The gripper closes on air. |
| [Slip and recover](https://make-it-miss.togetherconsider.workers.dev/?challenge=slip) | The ball slips and a wall rises. Watch the arm locate the ball, grasp again and carry it over the wall. |
| [Double drop](https://make-it-miss.togetherconsider.workers.dev/?challenge=duet) | Two balls, two cups, one task program. |
| [The missing window](https://make-it-miss.togetherconsider.workers.dev/?challenge=bend) | Revisit a genuine failure from the held-out trials. |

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

The last simulation command runs the 720-episode drop sweep and writes the two comparison files to `.tmp/paired/`. Run [browser checks](tools/qa/README.md) with the development server open. [Rebuild the visual assets](tools/scene/README.md), [render the one-miss films](tools/rewrite/README.md), [download the films and captions](https://github.com/Misakago/make-it-miss/releases/tag/v1.1.0) or [rebuild the original film](tools/film/README.md).

## Models and privacy

The deployed app is a static Cloudflare Workers site. It has no model endpoint, model binding, account system or analytics. The default flow uses saved code and a deterministic local task grammar. No API key is required.

**Use my model** is optional. Try asking it to open only when the cup moves in the positive Y direction, or when two consecutive speed readings agree within 0.02 m/s. Model outputs still have to use the supported primitives and pass the interpreter checks.

Enter an HTTPS Chat Completions base URL, model ID and restricted key from a provider you trust that supports browser requests. When you explicitly generate, the browser contacts that endpoint directly. A repair includes the previous program and failure trace. Provider charges can apply. The key stays in page memory until disconnect or reload. The only local preferences are language, appearance and whether you left the quick start. No arbitrary generated JavaScript is executed. This simulation should never be connected directly to hardware.

## Credits

Built with [MuJoCo](https://github.com/google-deepmind/mujoco), [Three.js](https://threejs.org/) and [Material Web](https://github.com/material-components/material-web). Layout, input and accessibility draw on [Apple’s Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/). The Panda model is adapted from [MuJoCo Menagerie](https://github.com/google-deepmind/mujoco_menagerie/tree/0b8773ab17a2472e819ac366cd9f73d4df352435/franka_emika_panda).

[Apache 2.0](LICENSE) · [Project notice](NOTICE) · [Third-party software and fonts](public/notices.txt) · [Model changes](public/models/PANDA-NOTICE.txt)
