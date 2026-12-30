# Five manipulation tasks in one RGB policy

[Run the third controller](https://make-it-miss.togetherconsider.workers.dev/five/?v=3) · [Read it](frontier/policy.py) · [First development record](history/README.md) · [Input audit](ISOLATION.md) · [First registration](registration.json) · [中文](README.zh-CN.md)

One Python file controls two grippers in MuJoCo. It sees 1040 × 768 RGB images and issues finite-duration motor targets. We count every branch, pixel measurement, coordinate conversion, grip, retry and waypoint, including imports, comments, whitespace and the final newline. Each complete controller is under **5,000 uncompressed bytes**.

This is an independent simulation of [Jiayi Weng’s challenge](https://x.com/Trinkle23897/status/2137792253796175998), following [his additional start-position checks](https://x.com/Trinkle23897/status/2138156935421755597). The tasks come from [RoboParty’s INTACT-Zero demonstrations](https://roboparty.github.io/INTACT-Zero/) shared by [David Sun](https://x.com/DavidSunok47/status/2135715950850867289). We used those demonstrations to identify the tasks. No demonstration data, trajectories, learned weights or third-party controller code went into the policy.

The simulator, robot, distributions and judges below are ours. The results describe this rig only. No physical hardware, official adjudication or matched comparison against INTACT-Zero is claimed.

## Three independent draws

Each program was published before its own source of public randomness. One file does all five tasks in a draw. The apparatus, judges, per-group threshold and byte limit stay fixed. The table keeps different starts separate. An edit’s effect requires a comparison on shared inputs.

| Controller | Standard plus shifted | Lowest of ten groups | What the agent changed |
| --- | ---: | ---: | --- |
| [4,050 bytes](policy.py) | [49,999 / 50,000](https://make-it-miss.togetherconsider.workers.dev/five/?v=1&results=1) | 99.98% | [Look again after placing a letter](history/) |
| [4,405 bytes](next/) | [49,999 / 50,000](https://make-it-miss.togetherconsider.workers.dev/five/?v=2&results=1) | 99.98% | [Separate touching strokes by hue](https://make-it-miss.togetherconsider.workers.dev/five/miss/) |
| [4,740 bytes](frontier/) | [50,000 / 50,000](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&results=1) | 100.00% | [Read the outline](https://make-it-miss.togetherconsider.workers.dev/five/dots/), allow more room to place a letter and correct the camera against a visible line |

[Watch the five preselected starts](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&take=1&task=cube) · [Set both push angles](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&task=shoves&mode=shifted&seed=41783&push=45%2C-60) · [All three draws in one offline kit](https://github.com/Misakago/make-it-miss/releases/download/v3.0.0/three-draws-audit.zip) · [Audit instructions](../tools/five/frontier/AUDIT.md)

The third controller passed the [4,000 wider-push and white-speaker starts](frontier/SUPPLEMENT.md). It missed four cube turns and three earbud cases under [additional image translation and rotation](frontier/evidence/stress/summary.json). These checks and the [known-start retests](analysis/clearance/) are outside the main scores.

## Original registered results

**[Run it](https://make-it-miss.togetherconsider.workers.dev/five/)** · [Watch the first repair](https://make-it-miss.togetherconsider.workers.dev/five/?learn=1) · [50,000 records](https://make-it-miss.togetherconsider.workers.dev/five/?results=1) · [Download the audit kit](https://github.com/Misakago/make-it-miss/releases/download/v2.0.0/five-audit.zip) · [Browser implementation](BROWSER.md)

The single frozen policy succeeded in **49,999 of 50,000** trials. Every group cleared the 99% target on its own. Select a count to verify that group's 5,000 records and inspect a trial. The offline verifier covers all ten groups.

| Task | Standard | Shifted start |
| --- | ---: | ---: |
| Arrange JEPA | [5,000 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?results=1&cell=letters-standard) · 100.00% | [5,000 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?results=1&cell=letters-ood) · 100.00% |
| Two-handed quarter turn | [5,000 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?results=1&cell=cube-standard) · 100.00% | [5,000 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?results=1&cell=cube-ood) · 100.00% |
| Two markers in a cup | [5,000 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?results=1&cell=pens-standard) · 100.00% | [5,000 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?results=1&cell=pens-ood) · 100.00% |
| Seat earbuds and close the lid | [5,000 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?results=1&cell=earbuds-standard) · 100.00% | [5,000 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?results=1&cell=earbuds-ood) · 100.00% |
| Recover after two pushes | [4,999 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?results=1&cell=shoves-standard) · 99.98% | [5,000 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?results=1&cell=shoves-ood) · 100.00% |

The missed trial is [shoves-standard #1372](https://make-it-miss.togetherconsider.workers.dev/five/?results=1&cell=shoves-standard&trial=1372). The website numbers trials from 1. The archives and CLI use zero-based indices. We retained every miss. A fresh simulation can produce a different trace on different hardware.

[Registration released at 15:54:26 UTC](https://github.com/Misakago/make-it-miss/releases/tag/five-prereg-1) on December 30, 2026. The seed source was [drand round 6773846](https://api.drand.sh/8990e7a9aaed2ffed73dbd7092123d6f289930540d7651336225dc172e51b2ce/public/6773846) at 16:00 UTC that day. All 14 frozen files are unchanged. [The summary](evidence/primary/summary.json) includes per-group Wilson intervals. As a separate check, the lowest [simultaneous one-sided 95% lower bound](evidence/check.json) across ten groups was at least **99.851%** under binomial sampling. [Method and follow-up checks](evidence/FOLLOW_UPS.md).

**What happens if the camera stops updating?** [Replay the same initial scene](https://make-it-miss.togetherconsider.workers.dev/five/?ablation=1). On 320 other layouts the fresh view passed 320 times. Repeating the first photo preserved the 64 cube turns and lost all 256 trials of the other tasks. With a 3 mm shift and ±0.6° rotation, recovery dropped to 29/64. We kept a rejected first batch and [documented the revised pairing procedure](evidence/REPLICATION.md). These camera experiments are separate from the 50,000 trials.

### Verify the published evidence

Run in the repository root. These commands use Python’s standard library. The online step compares the recorded randomness with the public service over HTTPS.

~~~sh
python -B tools/five/crosscheck.py --out five/evidence/primary --expect-summary dcc1daeb9a0fe89d8f7c194956998007db8d044a434e769a9b2d7a0c9540a6ad --json checked.json
python -B five/verify.py --out five/evidence/primary
python -B five/beacon.py verify --online --out five/evidence/primary
~~~

The [native audit kit](https://github.com/Misakago/make-it-miss/releases/download/v2.0.0/five-audit.zip) includes the rig, policy, judges, all ten compressed logs and instructions. For the freshly re-rendered PNGs and motor commands, see [the trace package](https://github.com/Misakago/make-it-miss/releases/download/v2.0.0/native-traces.zip). [Film provenance and source frames](../tools/five/film/README.md).

## Where learning happened

A coding agent ran the software, inspected the misses and actual RGB captures, changed the program and reran regressions. An early single-look program solved undisturbed layouts and left both displaced letters behind. A second look fixed most examples. A later case exposed a different failure when neighbouring pieces moved under the fingers. The agent changed the grasp axis and when the scene is observed. [Eight snapshots, paired failures and run logs](history/README.md) make the edits inspectable.

This separates [Heuristic Learning](https://trinkle23897.github.io/learning-beyond-gradients/) during development from control during evaluation. The policy is frozen during testing. It can request another image and replan within an episode. It cannot update its source or carry memory to the next episode. No model call or API key is required.

## Reading the program

Trace a letter from the overhead camera to a motor command.

1. [Lines 2–26](policy.py#L2-L26) convert a pixel into millimetres relative to the camera centre. Two pixels span one millimetre. The program thresholds colour saturation and groups contours. If the upper wrist might obstruct the view, it first moves clear.
2. [Lines 28–99](policy.py#L28-L99) choose a routine from visible appearance. A scene without large saturated regions calls for the earbud test. A long contour suggests markers. One remaining group suggests a cube. The program uses different geometry in each case, including the relative position of an acoustic port and the angle of the lower gripper.
3. [Lines 100–124](policy.py#L100-L124) treat the remaining shapes as letters. The minimum-area rectangle gives an axis. Sampling a few points on the strokes resolves orientation and distinguishes J, E, P and A. Paint is shuffled, so red does not mean J. The controller skips a letter if it is within 3 mm and 0.06 rad of its target.
4. [Lines 125–128](policy.py#L125-L128) move the wrist out of view and take another picture. The next decision is based on where the parts ended up. Ordinary sorting and recovery use the same loop. It never receives a push notification. One full placement and retraction takes 3.52 simulated seconds.

This is why the image controls matter. A stale photo can still locate the cube for a single turn. It cannot show which letters moved after the first measurement. This program also assumes known object families, a calibrated view and a fixed goal row. Clutter, changes in scale or a different alphabet would need new work.

## What crosses the boundary

| Input or action | Contract |
| --- | --- |
| `see()` | A fresh shaded, orthographic RGB image with ordinary occlusion. The camera sees a 520 × 384 mm work surface. No task name, masks, depth, seed, object pose, time, reward or proprioception. |
| `move(arm, x, y, z, yaw, gap, seconds, roll=0)` | Position of the pad midpoint, jaw orientation and full opening in SI units. No return value. A shared quintic reference drives finite-force position actuators. The other wrist holds its previous target. |
| Resource limits | 64 images, 96 moves, 45 simulated seconds plus 0.6 seconds of uncommanded settling. A 30 second wall-clock watchdog bounds each isolated run. Errors count as failures. |

The [host](bench.py) owns MuJoCo, rendering and scoring. A separate [worker](isolated.py) gets the source text, raw RGB buffers and acknowledgements. It executes a fresh namespace per episode. Numeric and OpenCV calls are allowed. We inspect the submitted program as well as its syntax. This is an interface boundary for reviewed code, with no claim of OS-level security for malicious programs.

The host provides the camera, physics, two Cartesian grippers, generic servo interpolation, contact checks, external shoves and scoring. These parts and standard libraries are outside the 5,000-byte count. No external helper detects a task, locates a part, grasps, aligns, snaps, plans a path or recovers for the policy. During control the servo writes only actuator references. The disturbance judge can add physical forces to letters. Inspect [the complete robot](robot.py).

## Task and scoring contracts

Every object has a randomized position. Both columns of the main evaluation use the same program. The shifted column independently changes starting positions and varies pad friction, illumination and camera calibration. Additional variations are listed below. Opposing finger contact is measured via positive contact forces. Every 2 ms physics step during the run and final rest is checked for arm collisions with the table or each other and for penetration deeper than 2 mm. Judges sample the rest of the task criteria at 100 Hz and at segment boundaries. Physics warnings and non-finite states fail.

| Task | Required evidence | Variation and limitations |
| --- | --- | --- |
| [JEPA](letters.py) | Lift and deposit all four letters. Each must stand upright in the image, lie flat and be within 5 mm and 5° of its slot after release. Require at least 0.20 s of quiet. | Solid stroke geometry, shuffled paint, arbitrary planar angles. A fixed calibrated goal row. The shifted distribution adds 5–23 mm per piece and varies density. |
| [Quarter turn](cube.py) | Support the lower two layers while turning the upper face +90° within 3°. At least 70° must occur with all four pads holding the right layers. Limit base movement and tilt. Release both grippers for 0.20 s. | A free cube with one passive mechanical face. This tests a bimanual turn, not puzzle solving. Shift 5–52 mm, vary dimensions, mass and hinge friction. |
| [Two markers](pens.py) | Lift each entirely above 50 mm and insert both in the same movable cup. Require contact with its inner floor, tilt below 15° and 0.30 s of simultaneous stability. | Bevelled flat-sided markers with interchangeable ends. The cup has no inner guides. Shift each object 5–15 mm and vary dimensions and mass. |
| [Earbuds](earbuds.py) | Lift both loose earbuds and seat each in the matching well within 4 mm, 1.8 mm depth error and 9°. Before the lid drops below 70°, both buds must have been seated with the hands clear and the lid above 80°. Require contact with the lid and a final 0.35 s hands-off rest within 3° of closed. | Mirrored stems and acoustic openings. The case base is fixed at a randomized pose, its lid is passive. Shift the case and each bud by 12 mm. |
| [JEPA after interference](letters.py) | The same initial task with two 40 ms force pulses on different deposited letters. Both must move at least 20 mm. Prior lift credit is cleared. Each displaced letter must be grasped and placed again. | Delay, direction, magnitude and offset vary. A low placement schedules the pulse within a forward cone after a 0.42–0.93 s delay. The judge measures from that placement to the logging tick. No flag or schedule is sent to the program. The shifted cell adds the same perturbations as JEPA. |

The robot is a Cartesian rig, with yaw on both wrists and roll on the upper one. Only the cube requires both pairs of fingers simultaneously. The work surface is calibrated, paint is saturated and the object families are known. The policy uses geometric and appearance priors. It uses a single view for the cube and requests new views for the letters, pens and earbuds. It has no general-purpose semantic understanding of arbitrary scenes.

## Reproduce

Use CPython 3.12 with OpenGL and the locked package versions. Run from this directory. On headless Linux, set `MUJOCO_GL=egl` when a compatible EGL driver is available. The logged evaluation uses native MuJoCo rendering. Pixel rounding and contact calculations can differ with the renderer, CPU or package version.

```sh
python -m pip install -r requirements.txt
python isolated.py inspect policy.py
python -m unittest discover -v
python bench.py shoves --ood --seed 1 --out runs/one
python replay.py --pixels runs/one
python regression.py --out runs/regression
```

For fresh experiments use `python develop.py my-run --start 100 --count 16 --jobs 4`. This snapshots the policy and emits per-episode feedback in `runs/dev/my-run`. The Python implementation of each judge is the exact specification.

## Public draw and evaluation

The [registration](registration.json) commits to the complete source and version manifest, one future [drand round](https://docs.drand.love/developer/http-api/), the seed derivation, the 10-cell protocol and a separate paired stress test. The public pulse's randomness field is used verbatim. There are 5,000 unique starts in each of ten cells. **Every cell must exceed 99%**, so at least 4,951 successes are required separately in each cell. We retain failures, count timeouts and use no best-of retries. The two-sided 95% Wilson intervals describe each sampled rate individually.

The separate [stress test](stress.py) uses another 320 layouts. Each has seven paired camera conditions including a blank frame, stale images, reduced brightness and calibration error. These interventions test the dependence on RGB. They do not enter the main score.

After the registered pulse is public, the complete independent run can be started as follows. Use a fresh output directory. Restart the evaluation command to resume verified shards.

```sh
python beacon.py issue --out runs/primary
python beacon.py verify --online --out runs/primary
python evaluate.py --out runs/primary --jobs 5
python verify.py --out runs/primary
```

The [original browser demo](../README.md) remains a separate experiment with its own control program and results.
