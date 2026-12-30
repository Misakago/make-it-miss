# One miss, two ways to repair a throw

[16 s film](https://github.com/Misakago/make-it-miss/releases/download/v1.1.0/one-miss.mp4) · [12 s timing study](https://github.com/Misakago/make-it-miss/releases/download/v1.1.0/same-rule.mp4) · [Run the filmed pair](https://make-it-miss.togetherconsider.workers.dev/?shot=12&compare=wait&play=1) · [Teach it yourself](https://make-it-miss.togetherconsider.workers.dev/?challenge=learn&play=1)

A 140 ms timer and a new forecast give the **same catch** in practice. Our recorder compares all 4,891 sets of body poses from that retry, including the initial state. Every position and rotation matches. To tell the two programs apart, look at a different task.

## What the browser rewrites

The [learner](../../src/sim/learn.ts) receives the starting program and **one missed red throw**. It measures launch conditions from the first 80 ms of flight, estimates the cup's travel amplitude from past observations and compares six predictions of where the moving cup will be at the throw's arrival. The elapsed time on the original recording supplies the labels. The 120 overlapping forecast windows come from the same miss. They are distinct from the 120 later two-ball tasks.

The original forecast has a 67.216 mm root mean square error on those windows. A fourth-order forecast reduces it to 3.836 mm. These are **cup prediction errors**, separate from where the ball crosses the rim. Here are the changed definitions from the [frozen program](../../experiments/transfer/trial/frozen.json). The film highlights two of the edits.

```diff
- vz0 = 1.12
+ vz0 = 1.221
- flight = (vz0 + sqrt(vz0 * vz0 + 2 * g * (0.36 - rim))) / g
+ flight = (vz0 + sqrt(vz0 * vz0 + 2 * g * (0.3512 - rim))) / g
+ w2 = (vy * vy - ay * (cupY - anchorY)) / (0.295 * 0.295)
+ drift = w2 * t * t * t * (vy / 6 + ay * t / 24)
- y = cupY + vy * t + 0.5 * ay * t * t
+ y = cupY + vy * t + 0.5 * ay * t * t - (swing ? drift : 0)
```

The [acceptance check](../../src/lab/experiment.ts) runs the old and new programs on practice and five other scenes. Catches go from five to six. The separate [two-ball task](../../src/lab/transfer.ts) changes the scene and the `steps` list. Every other byte of the controller stays the same. The throw uses a supplied swing primitive, simulated state and a bounded family of formulas. Both programs have the same orange-ball drop, grasp recovery and wall handling. The red-ball edit runs locally, without a model request or a weight update.

## Read the shots

Each cell gives the gripper **open command** in simulation seconds, the outcome and the horizontal center distance in millimeters when the red ball first crosses rim height downward. The fingers take time to open. A catch requires retention for 0.5 seconds. The [fixed wait](../fixed-wait/README.md) adds 14 controller ticks after the first eligible red swing trigger. It preserves the 190 ms from swing to open.

| Input | Original | Fixed wait | Learned rule |
| --- | --- | --- | --- |
| Practice | 3.74 · miss · 122.398 | 3.88 · catch · 5.613 | 3.88 · catch · 5.613 |
| [012](https://make-it-miss.togetherconsider.workers.dev/?shot=12&compare=wait&play=1) | 9.85 · catch · 4.702 | 9.99 · miss · 130.259 | 9.84 · catch · 0.948 |
| [011](https://make-it-miss.togetherconsider.workers.dev/?shot=11&compare=1&play=1) | 9.52 · miss · 131.422 | 9.66 · catch · 12.070 | 9.67 · catch · 7.830 |
| [013](https://make-it-miss.togetherconsider.workers.dev/?shot=13&compare=wait&play=1) | 8.54 · miss · 115.227 | 8.68 · catch · 40.470 | 8.53 · miss · 130.203 |

The **16 s film** compares the fixed wait with the learned rule. In 012 the two cups receive a reversal request at 8.44 s. Both displayed shifts use the same original opening of 9.85 s as their reference. The original also succeeds. [Compare it directly](https://make-it-miss.togetherconsider.workers.dev/?shot=12&compare=1&play=1). On 013, only the fixed wait succeeds.

The **12 s film** compares the original with the learned rule. It shows opposite ends of the observed timing range. In 011 the learned program opens 150 ms later. In [002](https://make-it-miss.togetherconsider.workers.dev/?shot=2&compare=1&play=1) it opens at 8.07 s, 4.40 s before the original at 12.47 s. Both eventually catch both balls. The earlier opening precedes the reversal request. The program has no access to future commands.

The clips use selected examples, cuts, speed changes and holds. Each split screen uses the same simulation clock on both sides. The dotted trails come from measured positions. Camera motion, overlaid text and audio are editorial. The [recorder](record.ts) stores the MuJoCo body poses every millisecond and cross-checks them against 100 Hz control frames. The simulations finish even when the edit omits the rest of the run.

## Check the full distribution

The [registered comparison](../film-test/README.md) scored 98/120 original, 105/120 learned and 105/120 handwritten. The [additional fixed wait](../fixed-wait/README.md) scored 97/120. We selected film examples and added that delay comparison **after** seeing the registered results. No delay sweep was used.

Of the 120 two-ball runs, nine timed out on orange and count as failures. In the other 111, the new program opened earlier 20 times, on the same tick 16 times and later 75 times. The seven gains over the original all came from opening 120–150 ms later. The fixed wait recovered those too, but lost nine original wins. This study compares specific approaches on a simulated family of moving cups. It cannot establish the best timer or predict performance on arbitrary tasks or physical robots.

<p align="center">
  <a href="../../docs/two-ball-results.png"><img src="../../docs/two-ball-results.png" width="540" alt="Each dot represents one of 120 trials. The timer kept 89 original wins and added eight. The fitted rule kept all 98 and added seven."></a>
</p>

## Verify and render

Use the repository root, Node.js 22.24.0 and `npm ci`. The physics checks need no browser, provider account or API key.

```sh
node --import tsx tools/rewrite/proof.ts
node --import tsx tools/fixed-wait/run.ts summary
node --import tsx tools/fixed-wait/run.ts verify
```

[proof.ts](proof.ts) checks the archived training trace, the fitted program, the six acceptance pairs, every filmed pair, rim measurements, retention and the timing distribution. The last command independently reruns practice and the 648 scored episodes for the original, fixed wait and fitted rules.

For a new picture render, install Chrome and FFmpeg with libx264, start `npm run dev` and run the following from another terminal.

```sh
node tools/rewrite/render.mjs
node tools/rewrite/render.mjs --transfer
node tools/rewrite/covers.mjs
node tools/rewrite/captions.mjs
node tools/rewrite/results.mjs
```

The two silent 1080 × 1080 masters and event summaries appear in `.render/rewrite/` and `.render/rewrite/transfer/`. Add `--sheet` to either render command for contact sheets. `ORIGIN` and `STAGE_BROWSER` set the dev server and Playwright channel. The cover script writes three stills in `out/v2/` and a wide card in `.render/rewrite/social.jpg`. Captions appear in `out/v2/captions/`. The results graphic in `out/v2/two-ball-results.png` plots trials 001 to 120 in reading order. Its generator checks the two sets of archived outcomes against each other. GPU and font rasterization can vary.

The [mix script](mix.mjs) documents the edit, timing, stereo placement and loudness normalization. It expects local source recordings that are outside the repository. The [media archive](https://github.com/Misakago/make-it-miss/releases/download/v1.1.0/heuristic-learning-media.zip) contains the finished English narration, a music and effects cut with the same picture, the timing study, covers, the data graphic and 15 subtitle tracks. The films use original generated audio. No account credentials or raw generation data are needed to play them.
