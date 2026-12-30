# What makes a catch count?

The public simulation uses [MuJoCo 4.2.0 compiled to WebAssembly](https://github.com/google-deepmind/mujoco/tree/4.2.0/wasm). The browser worker and the Node tests run the same [physics scene](../../src/sim/plant.ts) and [controller](../../src/sim/index.ts).

## Reproduce it locally

From the repository root with Node.js 22 and the lockfile installed, run the following commands. Both checks work offline after `npm ci`. They require no model credentials, GPU, Python installation or browser.

```sh
npm ci
node --import tsx --test tests/sim/manipulation.test.ts
node --import tsx tools/sim/audit.ts
```

The first command after installation runs [nine regression tests](../../tests/sim/manipulation.test.ts). They include 20 static drops with different support and target positions, two releases on the same moving track, two balls in one cup, a gate that stays raised, a policy that never opens, and a surprise reversal after opening. The reversal test checks that the two balls follow the same free-flight trajectory until the cup can physically reach them.

One test applies external forces through MuJoCo. A sideways push of 0.8 N for 20 ms during approach makes the fingers close on empty space. Running the same disturbance with a retry allows the arm to lift, wait for the ball to stop, locate it again and try another grasp. A separate 5 N downward pull for 50 ms during lift tests slip detection.

The [audit](audit.ts) observes every physics step. It checks 69 gate trials with three response modes, 40 workspace boundary trials and 24 two-ball trials. It reports peak contact depth by body pair, arm joint speeds, torques and limit violations. The command exits unsuccessfully if a task fails or the arm touches anything besides a ball with its fingers. Its fixed test controller uses a constant-acceleration estimate. Treat these 133 cases as mechanical regression checks, separate from the site's model evaluation.

## Move the ball during pickup

Run `node --import tsx --test tests/sim/nudge.test.ts` to replay an external push and compare it with applying the same force directly in MuJoCo. Start from the archived scene in [learning.json](../../experiments/learning.json), seed 23897, with `repair.policy`. Set the scenario's `events` to `[{kind:'nudge',tick:15}]`.

Ticks start at 1. Tick 15 applies a horizontal force of 0.8 N at the ball's center of mass from 0.14 to 0.16 s. The force acts toward the middle of the table, along +Y for orange or −Y for red. A push works during approach or gripper closure. Inputs during transport or flight have no effect. Each trial permits one push or one downward pull. Links store the event type and tick. The simulator fixes the force and duration, and the controller sees the resulting motion and contact readings.

| Time | Observation in the orange-ball trial |
| ---: | --- |
| 1.01 s | The first grasp is empty. The gripper opens and backs away. |
| 3.02 s | Both fingers hold the ball about 102 mm from its starting position. |
| 4.84 s | The controller commands release. |
| 5.70 s | The catch is confirmed. The center error at the rim was 10.47 mm. |

With `retries:0`, the same trial ends at the empty grasp. The retry uses the arm's built-in contact checks and measures the ball again once its speed drops below 3 mm/s. The archived repair controls release timing. A push at a different time can leave the ball within reach of the first grasp or take it outside the pickup area. A raised gate can block the second approach.

## Pull a grasped ball free

On the same archived scene and policy, set `events` to `[{kind:'slip',tick:95}]`. The input requests a 5 N downward force for 50 ms. It applies only during lift with a verified two-finger grip, a ball center 50–100 mm above the table and a horizontal distance of at most 12 mm from the stand axis. An out-of-range request has no effect.

The log records the applied force as `pull` at 0.94 s. The ball center drops from about 82 mm to 32 mm above the table. Six consecutive failed grip checks produce a separate `slip` at 1.00 s. The arm grasps the ball again at 2.48 s and catches it at 5.70 s. Disabling retries ends the run at 1.00 s. The test reproduces both the motion and the slip detection by applying the force directly to MuJoCo without the scheduled input.

Add `{kind:'barrier',tick:99,up:true}` after the pull to combine a second pickup with a detour. The arm detects the blocked route at 2.97 s and finishes the detour at 4.13 s. It releases at 4.84 s and catches the ball with a 10.44 mm center error at the rim. These disturbance examples are separate from the 240 paired benchmark scenes.

## Two ways to break a working controller

Run `node --import tsx tools/sim/failures.ts` to regenerate two selected counterexamples from [the first archived Qwen response](../policy/results/intents.ndjson). That response succeeds on the original straight path. These examples were chosen to find failures and test whether a small change could fix them. They are excluded from the held-out benchmark. The `manualProbe` fields contain handwritten comparison rules. The separate `request` objects contain only the task, original generated policy and observed failure.

* [A small speed change](cases/speed-bump.json) from 0.50 to 0.55 m/s at 2.82 s briefly increases acceleration. The policy extrapolates that acceleration over the whole flight. The ball hits the lip and bounces out. A guard against large acceleration contributions delays the release by 120 ms and catches the ball.
* [A curved track](cases/tight-bend.json) with a peak longitudinal speed of 0.60 m/s keeps the predicted miss above 10 mm. The program waits until timeout. Allowing 18 mm, or 40% of the geometric clearance, produces a catch in this run.

## Inside a run

| Part | Settings |
| --- | --- |
| World | Right-handed, +Z up, SI units, gravity 9.81 m/s² |
| Integration | 1 ms physics step, 10 ms decisions, implicitfast, elliptic friction cone, 30 solver iterations maximum |
| Arm | Seven revolute joints, two coupled finger slides, 80 mm nominal open gap |
| Ball | 50 mm diameter, 30 g, free translation and rotation, 32 mm initial center height |
| Contact | Sliding coefficient 0.9, torsional friction length 2 mm, rolling friction length 0.8 mm, 3 ms contact time constant |
| Cup | 140 mm inside diameter, 120 mm rim height, 8 mm floor, 28 separate wall segments |
| Gate | 250 mm vertical travel, 100 g carriage, 3 N servo limit, gravity compensation |

The arm uses a vertical grasp. An analytic inverse-kinematics solution sets shoulder yaw, elbow and wrist angles along smooth fifth-degree paths. Joint servos apply torques, including velocity and gravity compensation. The gripper has to hold the ball through friction. Only the initial conditions set the free joint directly. There is no weld, snap, hidden catch constraint or in-flight correction.

The blue cup follows a prescribed XY drive. Its two slider velocities and positions come from the input path, independently of the ball. This lets two controllers face exactly the same cup motion. The gate has a separate actuator. During transport the controller checks the present gate command and slide height against up to 200 ms of its own planned arm trajectory. If the path is blocked, the controller can wait, back up or pass above it. A hand directly above the rising gate first lifts clear.

The policy receives current simulated measurements and can store previous observations. It supplies an aim point and a release condition. It cannot inspect the remaining drive trajectory. The arm checks for contact on both fingers, an opening between 40 and 55 mm, and a ball within 12 mm of the pinch center. Six consecutive failed checks while carrying count as a slip.

## Reading the events

1. **Release** records the command. The displayed decision freezes, while the observations keep updating.
2. **Detach** records the first physics step with neither finger touching the ball. The initial delay estimate is 3 ms. An additional drop in the same run uses the previous measured delay.
3. **Rim** records the first downward crossing of the rim plane by the ball center. The simulator interpolates the ball and cup between adjacent physics samples. Error is their horizontal center distance in metres. This event can also occur far outside the cup.
4. **Caught** requires a crossing within the 70 mm mouth radius followed by 51 consecutive samples spanning 0.50 s inside the cup. The ball center must be at most 47 mm from the cup axis, 25 to under 95 mm above the table, with vertical speed below 0.18 m/s. The radial check allows 2 mm beyond the nominal 45 mm clearance for soft contacts. The first ball remains dynamic during a second transfer. If it travels more than 102 mm from its cup axis, the mission fails.

A blocked path times out after four seconds of waiting and a missed release window after seven seconds of hovering. Misses, slips and timeouts remain failures. A terminal simulation stops advancing until reset.

## Scope and numerical limits

The policy reads simulator state directly. There is no image recognition or real-world calibration. The cup follows a commanded path and the model filters contacts between fixtures. A sharp turn can defeat a short-horizon prediction after release. The arm operates within a bounded tabletop workspace, and the controller does not enforce a hardware-rated speed envelope.

MuJoCo's compliant contacts allow small temporary overlaps. On the 133-case audit, the largest measured depth was about 3.18 mm during a ball–cup impact and 0.31 mm at a fingertip. The arm stayed within its joint ranges, with no unexpected arm contacts in those cases. In the separate disturbances above, the sideways push produced up to 0.86 mm at a fingertip and the downward pull up to 3.24 mm at the support ring. Numerical traces can vary slightly across runtimes. These checks characterize this simulation only.

## Model provenance

The [collision model](../../public/physics/panda.xml) derives from [Franka Emika Panda in MuJoCo Menagerie](https://github.com/google-deepmind/mujoco_menagerie/tree/0b8773ab17a2472e819ac366cd9f73d4df352435/franka_emika_panda) under [Apache-2.0](../../public/physics/LICENSE). The conversion removes visual-only data and the home keyframe, and embeds the original collision vertices for convex hull generation. The runtime adds the pinch site, table, supports, gate, cups, free balls and contact settings. To rebuild the shipped XML and license from the pinned upstream revision, run `python tools/sim/prepare_panda.py` with Python 3.9+ and internet access.

## Verify the empty drop and try a second repair

Run these commands after installing dependencies. They use the [archived policies](../../experiments/learning.json) locally.

```sh
node --import tsx tools/sim/proof.ts
node --import tsx --test tests/sim/proof.test.ts
```

The [replay](proof.ts) reads contact pairs and positions every millisecond during release. It recomputes the rim crossing and checks the last 51 positions for each catch. Both runs follow the same cup path and the same ball motion up to the earlier opening.

| Controller and input | Open (s) | Fingers clear (s) | Rim crossing (s) | Center error at rim | Outcome |
| --- | ---: | ---: | ---: | ---: | --- |
| Starter | 3.230 | 3.233 | 3.469 | 108.61 mm | Miss |
| Archived Qwen repair | 2.980 | 2.983 | 3.219 | 13.76 mm | Catch |
| Same repair with a speed change | 2.820 | 2.823 | 3.149 | 112.88 mm | Miss |
| Local repair with the same change | 2.940 | 2.943 | 3.179 | 15.45 mm | Catch |

At 2.983 s the horizontal distance between the ball and cup centers is 127.58 mm. Subtract the ball radius and the radius enclosing all 28 wall segments, including their corners. That leaves over **25 mm of clear space** between the two footprints. About 236 ms later the ball crosses the mouth of the arriving cup.

To trigger the second failure, keep the archived scene and set `events` to `[{kind:'speed',tick:282,speed:0.55}]`. The speed setting rises from 0.50 to 0.55 m/s. The [local repair](../../src/sim/recover.ts) adds one state variable to remember the previous acceleration. It waits for two readings with a projected acceleration contribution within the available clearance. On this input the gripper opens 120 ms later. The edited policy passes all six paired checks.

The second test also regenerates the 240 archived input descriptions, checks the policy digest and recounts the recorded outcomes. The fixed-time, current-position and repaired controllers caught 34, 30 and 233 balls respectively. All seven repaired-controller failures timed out on curved paths. The reverse group schedules a command at a fixed time in each scene, so it may arrive after release or even after scoring. For a fresh simulation of all 720 trials, run [the full evaluation](../evaluate.ts) separately.
