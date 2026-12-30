# The robot knows where it asked its hand to go

[4,796 bytes of Python](policy.py) · [Development log](history/) · [Registration](registration.json) · [What the judges require](../README.md#task-and-scoring-contracts) · [What reaches the controller](../ISOLATION.md)

A cube turn should end within 3° of 90°. On one shifted start with the camera image slightly misaligned, the controller turned the face to **93.980°**. The program was using the wrong coordinate frame.

A coding agent tried moving one wrist to the center of the workspace and taking an extra photograph. The commanded position is known. Where does the palm actually appear?

| A development check, cube seed 48037 | Final angle | Judge |
| --- | ---: | --- |
| [Previous controller](../frontier/policy.py) | 93.980° | Fail |
| [Same extra move and photograph, correction discarded](history/sham.py) | 93.980° | Fail |
| [Use the measured offset and yaw](policy.py) | 90.063° | Pass |

These are selected examples from development. They do not enter the registered scores. [See the input photographs and all 798 development runs](history/).

## What changed in the code

1. **Look before reaching.** Keep the scene image. When the contours suggest a cube, markers or earbuds, command the upper gripper to center its pads 135 mm above the origin, at zero yaw. The visible crossbar sits 60 mm higher. Take another RGB frame after 0.62 s. Its job is to locate the hand, so it is fine for the hand to cover the target.
2. **Find the reference.** Two earlier versions failed all 36 pilot tests. The moving shadow contaminated a frame difference. This version fits a rectangle to the largest blue-gray region in the second image. The center supplies the translation. The direction of the long edge supplies the in-plane rotation.
3. **Apply the measurement.** Subtract the measured offset before rotating the pixel coordinates back into the tabletop frame. Use that transformation on the saved image and later observations. Correct the grasp angles, too. The two letter tasks continue to measure the [visible reference line](../frontier/WALKTHROUGH.md).

It is one RGB program. All five tasks use [these exact bytes](policy.py), including imports, comments, thresholds and motor targets. The net increase over the third program is 56 bytes after shortening comments. The program receives no task name, object pose, seed, camera error, reward, contact signal or policy selector. The simulator, two Cartesian grippers, generic servo interpolation, judges, OpenCV and NumPy are external to the byte count. The fingers move through finite-force physics. The code never sets an object's pose.

**Where learning happens.** During development, Codex tested a hypothesis, examined failures and edited the program. During evaluation, the program estimates the current alignment from pixels. It never edits its source or carries a calibration into the next trial. This is our implementation of [Heuristic Learning](https://trinkle23897.github.io/learning-beyond-gradients/).

## What this can establish

The controller knows the nominal scale of two pixels per millimeter, the wrist geometry and appearance, the object families and the workspace. The camera model is orthographic. A single palm pose cannot identify arbitrary lens parameters or 3D extrinsics. A mispositioned wrist can also bias this estimate. The program has no proprioception to separate that error from a camera shift.

This is an independent simulation of [Jiayi Weng’s five-task challenge](https://x.com/Trinkle23897/status/2137792253796175998), including his [additional starting-position checks](https://x.com/Trinkle23897/status/2138156935421755597). [RoboParty's INTACT-Zero](https://roboparty.github.io/INTACT-Zero/) provided the task examples. No demonstration trajectories or trained models were used to control this rig. The cube has one turnable face, the cup accepts flat-sided markers and the case base stays fixed during a trial. Only the cube turn requires simultaneous use of both hands. The [source audit](SCOPE.md) identifies both visible references and the limits of this apparatus. There is no claim of hardware performance, official adjudication or superiority to a learned controller.

## Fourth draw

We [published the code and both plans at 19:16:07 UTC](https://github.com/Misakago/make-it-miss/releases/tag/five-prereg-4) before the third primary draw finished. The [public randomness for round 6,774,356](https://api.drand.sh/8990e7a9aaed2ffed73dbd7092123d6f289930540d7651336225dc172e51b2ce/public/6774356) is scheduled for **December 30, 2026, 20:15 UTC**. This separation follows [Weng’s request to test new starts](https://x.com/Trinkle23897/status/2137818220208046514).

* **Primary.** Run the same five tasks, with standard and shifted starts, 5,000 each. Require **more than 99%** in every one of the ten groups. No best-of retries, omitted errors or score replacement. All thirteen common rig and judge files must remain identical. The new identifiers must be disjoint from the earlier public draws. An overlap stops verification. The assigned sample stays on record.
* **Camera controls.** A separate 320 shifted layouts, 64 per task. The [capture-once protocol](../../tools/five/capture_once.py) fixes one raw opening per layout before the seven camera interventions. Keep the counts separate, including negative controls.
* **Misalignment.** On 1,000 additional shifted starts per task, compare the 4,740 and 4,796 byte programs using an extra 3 mm translation at a random heading and a ±0.6° rotation of every image. Both programs see the same first transformed frame, then get their own live observations. Retain all wins and losses. The goal for the new program is more than 99% in each of five groups. This study is separate from the primary test.

The [paired comparison protocol](../../tools/five/wrist/PAIRS.md) defines the order, camera transform, capture plan and failure accounting before the draw. It pairs opening images. Later observations depend on the actions each controller chooses.

| File | SHA-256 |
| --- | --- |
| [policy.py](policy.py) | `f6e6464eb3730bf1086252ebc736fddfdda9b37aa725dd2d2b900d9f6c88a7e9` |
| [registration.json](registration.json) | `aeb2e4aff3afc95486c6d36cd2d9c713f5dbb3d41050166ea927d8520ac1761a` |
| [Paired camera comparison](pairs.json) | `4b08eb8c6ef9b05d051e983c281dbd2fb5a061335ac548a3d62a1ed25c66a841` |
| [Development manifest](history/manifest.json) | `26d5d16994a768281b81253102c4af567af6df3bdddb56c4ef84f7eef2b7e8e0` |

Use the repository root and [pinned native dependencies](../requirements.txt). Verify the development archive and assemble a separate rig with the registered source.

~~~sh
python -B five/wrist/history/verify_history.py
python -B tools/five/wrist/assemble.py --expect-registration aeb2e4aff3afc95486c6d36cd2d9c713f5dbb3d41050166ea927d8520ac1761a
~~~

Use the [same launch procedure](../next/#rebuild-the-rig) from `five/runs/wrist-rig` after the public pulse. The [offline checker](../../tools/five/wrist/seal.py) reconstructs the primary and camera schedules and checks for overlap with 155,408 earlier IDs. Digests check stored records. They cannot reconstruct missing physics or prove the source of a photograph.

## 中文摘要

第四版让机械臂先看一眼自己的手。抓魔方、笔或耳机前，程序把夹爪移到桌面中心上方，拍下掌部，从矩形中心和长边估计画面偏移与旋转，再把这个修正用于抓取。最初用两帧相减，阴影也被量进去了。两版原型在开发集上都只有 0/36。Codex 根据失败反馈改写视觉规则后，同组达到 36/36。开发样本允许反复研究，正式成绩来自冻结之后的新开局。

同一份 4,796 字节源码只接收 RGB。不需要任务名、真值坐标、模型推理或示教轨迹。两个字母任务继续使用桌面的可见参考线。主测为五项任务各 5,000 个常规开局和 5,000 个额外扰动开局，每组单独要求超过 99%。另取每项 1,000 个新扰动开局，在整个过程中把画面额外平移 3 毫米、旋转 ±0.6°，和上一版成对比较。另有七种相机对照，三种实验分别报告。

这些结论限于自建 MuJoCo 仿真。系统仍依赖已知比例、可识别的夹爪、物体几何和桌面布局。夹爪接受笛卡尔目标，魔方只有一个可转面。这里没有真机结果或官方认证。
