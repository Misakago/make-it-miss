# What can the fourth controller actually see?

This is a project source audit of the [fourth registration](registration.json) and [frozen files](https://github.com/Misakago/make-it-miss/releases/tag/five-prereg-4). It reports no trial results. The central distinction is between **what arrives during a trial** and **what the author already knows about this particular bench**.

[Jiayi Weng’s invitation](https://x.com/Trinkle23897/status/2137792253796175998) asks for one roughly 5 KB program, zero demonstration data and a 99% success target on each of four tasks plus intervention recovery. See his [request for fresh starts](https://x.com/Trinkle23897/status/2137818220208046514), [extra position checks](https://x.com/Trinkle23897/status/2138156935421755597) and [follow-up](https://x.com/Trinkle23897/status/2138187184964256041). We chose the simulator, detailed scoring rules and RGB-only interface here. This is a reconstruction inspired by the [INTACT-Zero demonstrations](https://roboparty.github.io/INTACT-Zero/). It has no official adjudication or hardware validation.

## One file, several routines

* **Budget.** [policy.py](policy.py#L1-L160) is 4,796 raw UTF-8 bytes, including imports, comments, thresholds, waypoints and retries. SHA-256 is `f6e6464eb3730bf1086252ebc736fddfdda9b37aa725dd2d2b900d9f6c88a7e9`. Compare `primary.files` with the [third registration](../frontier/registration.json). All 13 other entries match. The net increase of 56 bytes includes shortening comments. Python, OpenCV, NumPy, simulation, rendering, generic servos and judging are outside the budget.
* **Input.** The [native evaluator](../evaluate.py#L31-L62) checks one policy digest for every task. The host knows the task and seed. Its [child process](../isolated.py#L200-L229) gives the policy copied RGB pixels on request and accepts numeric moves. The process can be reused with a [fresh execution scope](../isolated.py#L170-L177). No task label, camera error, object pose, collision, disturbance schedule or score enters this controller. [Replaying saved pixels](../isolated.py#L394-L405) can check the command transcript. That check alone cannot authenticate a photograph or verify a physical outcome.
* **Prior knowledge.** The program [counts saturated contours and measures their length](policy.py#L18-L39). Zero suggests earbuds, a long contour suggests markers, one shorter contour suggests the cube. Both letter tasks use the remaining branch. Even a single saturated pixel in a fixed upper-right crop triggers a parking move and a new look. The scenes are highly distinguishable. A shared file still contains task-specific routines.

## Two visible references

For the cube, markers and earbuds, the program [commands a known pose and photographs its own hand](policy.py#L29-L36). It keeps the earlier scene image. After 0.62 simulated seconds it fits a rectangle to the largest qualifying blue-gray region. The [existing crossbar](../robot.py#L22-L37) sits 60 mm above the pad center. Under [orthographic projection](../robot.py#L57-L71) its center and long edge estimate translation and yaw. The [conversion](policy.py#L12-L17) assumes 2 pixels/mm and that the gripper reached its commanded pose. Servo bias can masquerade as camera error. A larger matching patch can win, and an empty mask has no fallback. One pose cannot recover arbitrary scale, perspective or lens distortion.

Letters use a [visible, noncolliding gray line](../letters.py#L39-L46) in a [known image strip](policy.py#L108-L133), with a nominal fallback. The program knows the JEPA templates, row and spacing. Paint is shuffled. [Hue helps separate touching pieces](policy.py#L147-L160). An RGB claim must disclose both references.

[Heuristic Learning](https://trinkle23897.github.io/learning-beyond-gradients/) here means offline edits informed by failures. The [development record](history/README.md#L39-L62) includes failed prototypes. The [sham](history/sham.py#L29-L37) makes the same move and observation, then zeroes the correction. Use that control to separate measurement from extra motion and time. Each evaluated program stays fixed. It estimates alignment within a trial and retains no learned state. The project reports no demonstration trajectories used to build the controller. Source inspection alone cannot establish development provenance.

## What the physics checks leave open

[Moves](../robot.py#L79-L124) drive finite-force Cartesian grippers by interpolating position, yaw, gap and optional upper-hand roll. The interface has no object-write or automatic grasp command. These slides omit full articulated-arm reachability. [Collision checks](../bench.py#L88-L152) run every 2 ms, forbid arm–arm and arm–table contact and permit up to 2 mm of solver penetration overall. Judges sample about every 10 ms and at motion boundaries. The policy sees images only when it asks.

| Task | What to check before interpreting a pass |
| --- | --- |
| [Cube](policy.py#L88-L106) | One hinged face on a free base. The scripted turn takes no further images. The [judge](../cube.py#L102-L130) accumulates at least 70° across qualifying four-pad intervals, potentially interrupted, and checks a released 90° ±3° rest. |
| [Two markers](policy.py#L70-L86) | Assumes the largest contour is the cup. It looks again between placements. [Either end can go down](../pens.py#L138-L168). One qualifying lift sample per pen can suffice, followed by 300 ms stable placement. |
| [Earbuds](policy.py#L38-L68) | Mirrored silhouettes and two dark wells guide placement in a fixed case. The final lid sweep uses preset waypoints. [Both seats, lift, lid contact and closed rest](../earbuds.py#L115-L153) matter. A contact flag alone says little about closing force. |
| [JEPA and recovery](policy.py#L119-L160) | Rechecks after transfers. The [two planned pushes](../letters.py#L65-L74) use delayed, roughly 40 ms force pulses directed within 0.27 radians of −Y. The [judge](../letters.py#L104-L163) clears lift credit after each push and requires another lift. |

The push trigger checks a low deposit. Its definition of “grabbed” requires height above 31 mm, so a low letter can still touch a finger. The recorded 20 mm minimum uses rounded displacement from **deposit** until about 210 ms after the pulse ends. This includes motion before force onset. To establish an unassisted shove, inspect contacts and displacement from actual force onset. Changing placement order can change which two letters get pushed.

## Checks that could disprove a broader claim

* Recolor the wrist or hide only the line while holding the physics fixed. Compare each with the corresponding unedited opening. Separately try a large isolated saturated shape. The [registered decals](../stress.py#L88-L115) have radius parameters up to 24 px and [disappear over nonuniform regions](../stress.py#L142-L156). Even the isolated square spans at most 48 × 48 contour units, below the 2,400 area cutoff. A 32 px radius disk can cross it and redirect the entire program.
* Keep the ten primary groups separate. Strictly above 99% requires at least 4,951 of 5,000 in **each**, counting errors and timeouts. Per-group Wilson intervals are descriptive. [Shifted starts](../bench.py#L47-L66) vary positions, grip, light and camera within designed ranges. Camera variation here is only ±0.35 mm per axis and ±0.14° yaw. Object families stay the same.
* The [separate comparison](../../tools/five/wrist/PAIRS.md#L13-L31) adds a [fixed image warp](../stress.py#L130-L138) of 3 mm and ±0.6° throughout each trial. The two versions share opening pixels, then act on their own live images. Report gains and losses. Comparing whole programs cannot isolate a single edit or establish an advantage over training a model.

## 中文摘要

第四版五项共用 4,796 字节源码。策略只接收请求时的 RGB 图像，靠轮廓分流，事先知道物体类型、比例和目标布局。夹爪横梁与桌面灰线都是可见参照，不能据此声称无需标定。开发时根据失败改代码，运行时只估计当局偏移。这里用直角坐标夹爪仿真，魔方只有一面可转。推力触发条件不保证手指已离开，记录的位移也包含施力前的运动。应分开看主测、相机干预和同开局对照。以上是项目源码核查，未经真机或原题作者验收。
