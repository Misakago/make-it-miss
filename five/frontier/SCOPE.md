# What the 4,740-byte controller demonstrates

This internal review of the third controller and native MuJoCo rig found no use of simulator state, seed lookups, hidden task labels, object snapping or judge feedback in this policy. The clearest limitation is how much the designer knows about the scene. The program can receive only RGB and still depend heavily on calibration, specific shapes and an engineered workspace. This review did not rerun trials or certify a success rate.

[Reviewed source](https://github.com/Misakago/make-it-miss/blob/five-prereg-3/five/frontier/policy.py) · SHA-256 `a649648f60dbe798e2dccffb011fae6d6759b9b7ce48a0d8210f6f3d2a2dde66`

## What Weng asked for

[Jiayi Weng’s original post](https://x.com/Trinkle23897/status/2137792253796175998) proposed roughly 5 KB of code covering four manipulation demos plus a disturbance demo, with at least 99% success on each and no demonstration data. He [encouraged random starts and separate tests](https://x.com/Trinkle23897/status/2137818220208046514). His [follow-up](https://x.com/Trinkle23897/status/2138156935421755597) adds a distinction that matters here. Every task gets a second evaluation with **changed starting positions**. The fifth task also involves interference **during** execution. He singled out some entries for inferring the task from RGB alone. This project adopts that stricter input rule.

[RoboParty’s INTACT-Zero demonstrations](https://roboparty.github.io/INTACT-Zero/) show real hardware and human interference. This project defines its own simulated objects, grippers, distributions, force pulses and judges. Its percentages cannot establish parity with those robots or a speed advantage over training a model.

## What crosses the boundary

The 4,740 bytes include Python imports, comments, whitespace, task selection, perception, waypoints and retries. Python, OpenCV, NumPy, rendering, physics, motor servos and scoring are outside the local 5,000-byte budget. The [isolated worker](https://github.com/Misakago/make-it-miss/blob/five-prereg-3/five/ISOLATION.md) supplies 1040 × 768 RGB on request. Commands specify a wrist, target pose, jaw gap and duration. No contact signal, depth, task name, push alert or score comes back.

[Development notes](https://github.com/Misakago/make-it-miss/tree/main/five/frontier) describe a coding agent inspecting simulated failures and editing the source between batches. The controller stays fixed during evaluation. The project reports using the videos to identify tasks and no demonstration trajectories for training. Source inspection alone cannot establish development provenance.

## Where the rig helps

* **Task selection.** Contour count, length and saturation separate four known scene types. The two letter tasks share one loop. The generators give the hands room. Even after extra shifts, letter centres start at least 89 mm apart. A cluttered desk with several task families would violate these assumptions.
* **Letters.** Paint is shuffled. Hue can separate touching pieces, while stroke samples identify the letters. The program measures a visible [0.9 mm grey line](https://github.com/Misakago/make-it-miss/blob/five-prereg-3/five/letters.py) to correct the camera offset and angle. It knows the four goal coordinates and assumes two pixels per millimetre. Its 90 mm clearance preference measures distance to other detected centres. It cannot guarantee that the moving fingers will clear every object.
* **Earbuds.** The revised code uses the filled silhouette and the stem offset to choose a socket. It still expects bright, separate shells and two dark wells. The [case](https://github.com/Misakago/make-it-miss/blob/five-prereg-3/five/earbuds.py) starts at a randomized pose and its base stays fixed. The lid has a passive hinge.
* **Markers and cube.** The [markers](https://github.com/Misakago/make-it-miss/blob/five-prereg-3/five/pens.py) have flat sides and interchangeable ends. The [cube](https://github.com/Misakago/make-it-miss/blob/five-prereg-3/five/cube.py) has a free base and one passive face hinge. A measured pose drives a scripted quarter turn. Only this task requires simultaneous two-handed contact. The program takes no further picture during the turn.

## What the judges measure

The [Cartesian grippers](https://github.com/Misakago/make-it-miss/blob/five-prereg-3/five/robot.py) use finite-force position actuators. There is no articulated arm reach or inverse kinematics problem. The [host](https://github.com/Misakago/make-it-miss/blob/five-prereg-3/five/bench.py) checks arm–table and inter-arm contacts and penetration every 2 ms during control and final rest. Task judges sample at 100 Hz and segment boundaries.

For recovery, a low placement near the goal schedules a delayed 40 ms force pulse. Two different letters must each register at least 20 mm displacement and earn fresh two-finger lift credit. The [judge](https://github.com/Misakago/make-it-miss/blob/five-prereg-3/five/letters.py) measures from placement until about 210 ms after the pulse ends, rounded to 0.01 mm. The trigger does not require verified finger separation. That displacement includes any motion before the pulse and cannot be attributed to the pulse alone.

## How to read a score

The [primary design](https://github.com/Misakago/make-it-miss/tree/main/five/frontier) requires **at least 4,951 of 5,000 in each of ten cells**. Standard and shifted workspaces overlap. The [additional shifts](https://github.com/Misakago/make-it-miss/blob/five-prereg-3/five/README.md#task-and-scoring-contracts) are 5–23 mm for each letter, 5–52 mm for the cube, 5–15 mm for the markers and cup, and 12 mm each for the earbuds and case. Lighting and grip also vary. The shifted camera moves at most 0.35 mm per horizontal axis and rotates by at most 0.14°. These tests sample new layouts within known workspaces.

Camera controls and the [four extra cells](https://github.com/Misakago/make-it-miss/blob/main/tools/five/frontier/OOD.md) stay separate. Wider pushes remain within ±60° of one direction. Matching speaker paint to the shell leaves the sockets and physical geometry intact. The three policy versions use different primary draws, so differences in totals cannot isolate the effect of any edit.
