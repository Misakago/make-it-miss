# Five manipulation tasks in one RGB policy

[Policy](policy.py) · [Development record](history/README.md) · [Input audit](ISOLATION.md) · [Pre-registration](registration.json) · [中文](README.zh-CN.md)

One Python file controls two grippers in MuJoCo. It sees 1040 × 768 RGB images and issues finite-duration motor targets. Every branch, pixel measurement, coordinate conversion, grip, retry and waypoint fits in **4,050 uncompressed bytes** including imports, comments, whitespace and the final newline. The limit here is 5,000 bytes.

This is an independent simulation of [Jiayi Weng’s challenge](https://x.com/Trinkle23897/status/2137792253796175998), following [his additional start-position checks](https://x.com/Trinkle23897/status/2138156935421755597). The tasks come from [RoboParty’s INTACT-Zero demonstrations](https://roboparty.github.io/INTACT-Zero/) shared by [David Sun](https://x.com/DavidSunok47/status/2135715950850867289). We used those demonstrations to identify the tasks. No demonstration data, trajectories, learned weights or third-party controller code went into the policy.

The simulator, robot, distributions and judges below are ours. Passing these tests would establish a result on this rig only. No physical hardware, official adjudication or matched comparison against INTACT-Zero is claimed.

## Where learning happened

A coding agent ran the software, inspected the misses and actual RGB captures, changed the program and reran regressions. An early single-look program solved undisturbed layouts and left both displaced letters behind. A second look fixed most examples. A later case exposed a different failure when neighbouring pieces moved under the fingers. The agent changed the grasp axis and when the scene is observed. [Eight snapshots, paired failures and run logs](history/README.md) make the edits inspectable.

This separates [Heuristic Learning](https://trinkle23897.github.io/learning-beyond-gradients/) during development from control during evaluation. The policy is frozen during testing. It can request another image and replan within an episode. It cannot update its source or carry memory to the next episode. No model call or API key is required.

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
| [Earbuds](earbuds.py) | Lift both loose earbuds and seat each in the matching well within 4 mm, 1.8 mm depth error and 9°. Establish both seats before pushing the hinged lid closed. Hold for 0.35 s hands off. | Mirrored stems and acoustic openings. The case base is fixed at a randomized pose, its lid is passive. Shift the case and each bud by 12 mm. |
| [JEPA after interference](letters.py) | The same initial task with two 40 ms force pulses on different deposited letters. Both must move at least 20 mm. Prior lift credit is cleared. Each displaced letter must be grasped and placed again. | Delay, direction, magnitude and offset vary. Pushes are applied after release within a forward cone. No flag or schedule is sent to the program. The shifted cell adds the same perturbations as JEPA. |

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
