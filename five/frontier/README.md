# What if the speaker disappears?

[4,740-byte source](policy.py) · [Development history](history/) · [Paired color experiment](../analysis/cue/) · [Registration](registration.json) · [Four supplementary tests](stress.json)

A change smaller than 0.016% of the first picture was enough to stop a robot before its first move. In [128 paired layouts](../analysis/cue/), the [4,405-byte program](../next/policy.py) seated both earbuds and shut the case 128 times with the dark speaker disks visible. With the disks painted to match the shells it issued zero valid commands in every trial.

## What the agent changed

**Measure the silhouette.** Four development pairs exposed the failure. While the larger color test was being prepared, Codex worked through [three ways to recognize a mirrored earbud](history/README.md). The final rule fills the visible outline, finds the broad end from its center of area and uses the offset of the narrow stem to pick the matching well. It measures brightness relative to the frame median. It still needs separate silhouettes, visible dark sockets, the known shape and a calibrated overhead view.

**Check the destination before lifting.** The [wider push test](../next/#separate-transfer-test-on-a-wider-distribution-of-pushes) compared the first two programs on 320 paired starts. Splitting touching colors recovered 33 trials and lost two. A sideways P and a flipped E showed why measuring horizontal error was insufficient. The third program considers all misplaced letters on every fresh view. It prefers destinations at least 90 mm from any other detected center, then favors the shorter move. This estimates clearance without simulating a swept finger volume. The same rule runs whether or not a push occurs. The program sees no force schedule.

**Measure camera drift.** A 3 mm shift with ±0.6° rotation was enough to break many recoveries. The letter routine now measures the thin physical line already present below the goal row. The midpoint and half the phase of the second complex moment give a translation and a heading correction. The routine falls back to nominal calibration when there is too little line to measure. Scale is still fixed at two pixels per millimeter.

This is [Heuristic Learning](https://trinkle23897.github.io/learning-beyond-gradients/) in the development loop. A coding agent read failures and rewrote a program. All five tasks use the same frozen source. Within a trial the policy can take more photos and issue new motor commands. No data or edits persist across trials. The [development archive](history/) includes two aborted launches, all 3,432 recorded development episodes and the exact source used for each batch. Layouts recur there. None contributes to the registered scores.

## Results on new starts

**50,000 / 50,000 in our native MuJoCo test.** This is a finite sample with a calibrated camera and known object families. The [registration](https://github.com/Misakago/make-it-miss/releases/tag/five-prereg-3) was public at 17:53:22 UTC on December 30, 2026. Public [round 6,774,146](https://api.drand.sh/8990e7a9aaed2ffed73dbd7092123d6f289930540d7651336225dc172e51b2ce/public/6774146) supplied the seed at 18:30 UTC. We had also [committed to filming the first shifted trial of every task](SELECTION.md). [Inspect all five in 3D](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&take=1&task=cube).

| Task | Standard | Shifted start | Further camera error, separate study |
| --- | ---: | ---: | ---: |
| Arrange JEPA | [5,000 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&results=1&cell=letters-standard) | [5,000 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&results=1&cell=letters-ood) | 64 / 64 |
| Quarter turn | [5,000 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&results=1&cell=cube-standard) | [5,000 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&results=1&cell=cube-ood) | 60 / 64 |
| Two markers | [5,000 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&results=1&cell=pens-standard) | [5,000 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&results=1&cell=pens-ood) | 64 / 64 |
| Earbuds and lid | [5,000 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&results=1&cell=earbuds-standard) | [5,000 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&results=1&cell=earbuds-ood) | 61 / 64 |
| Two pushes | [5,000 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&results=1&cell=shoves-standard) | [5,000 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&results=1&cell=shoves-ood) | 64 / 64 |

The [primary audit](evidence/check.json) found no excluded starts. With binomial sampling the one-sided 95% simultaneous lower bounds across these ten groups are 99.894% each. The [100 fixed reruns](evidence/recheck.json) repeated every outcome and motor command. Four RGB streams and their combined trace hashes changed. The independent controller replay matched all 100 new transcripts. The SHA-256 of the primary summary is `fa83f90dd40516fddcdcdba0041b534a07edbeebfae3c5bdbea0508baa289a3e` and the [evidence manifest](evidence/SHA256SUMS) hashes to `1c32aa00d762d4a0435f5f08ea364e6cff20e4a25f77dd8ac0f9cc7256c121fe`. [Offline checks](evidence/REPLICATION.md).

**Failures beyond the main test.** On [320 additional shifted starts](evidence/stress/summary.json), fresh images passed all 320. Blank images and frames from the preceding layout passed zero. Repeating the opening frame preserved all 64 cube runs only. Dimming and the small stickers each left all 320 successful. Translating the image by 3 mm and rotating it by ±0.6° left the seven misses in the last column. The face went too far on four turns. Three earbuds missed the 4 mm seating limit. We kept every outcome. [How much does the line help?](../analysis/rail/)

The [wider pushes and white disks](SUPPLEMENT.md) passed all four sets of 1,000. The [physical audit](../analysis/pulses/) reran all 10,000 recovery trials. Both hands were clear at least 302 ms before each push. All 20,000 pushed letters moved at least 37.4 mm from force onset and were lifted again. All actions and scores repeated, although 1,020 RGB streams differed. Neither study changes the ten primary groups.

## Design

The third registration preceded the complete second primary result. All three draws remain on record. Their different layouts preclude a paired estimate of the effect of an edit from the three totals.

* **Primary** · Five tasks, standard and shifted starts, 5,000 trials each. Success must be strictly above 99% in every cell. Count timeouts and errors as failures. All thirteen non-policy files match the original [rig and scoring contract](../README.md#task-and-scoring-contracts). Only the controller changes.
* **Camera controls** · 320 other shifted layouts × seven interventions. Use the [capture-once procedure](../../tools/five/capture_once.py) from the start. Save one opening view for all variants of each layout. Report the seven conditions separately.
* **Additional tests** · [Widen the pushes to ±60° or match the speaker color to the shell](../../tools/five/frontier/OOD.md). Test each change on 1,000 standard and 1,000 shifted starts. Keep all four counts separate. These are new draws from a separate sequence. Their results cannot be used to credit a specific edit or alter the primary score.

The [input contract](../ISOLATION.md) allows only RGB images to reach the policy. All decisions fit in 4,740 bytes, including comments, whitespace and imports. The simulator, two Cartesian grippers, servo interpolation, standard numerical libraries and judges sit outside that count. The cube has one movable face for a quarter-turn task. This is an independent MuJoCo test of [Jiayi Weng’s challenge](https://x.com/Trinkle23897/status/2137792253796175998). No hardware result, official adjudication or matched comparison with INTACT-Zero is claimed.

## Verify the frozen inputs

| Artifact | SHA-256 |
| --- | --- |
| [Program](policy.py) | `a649648f60dbe798e2dccffb011fae6d6759b9b7ce48a0d8210f6f3d2a2dde66` |
| [Primary and camera registration](registration.json) | `ffd83462b491662b794f3b449ae4663b9c5974090ffae708d661a8420573eb12` |
| [Supplementary plan](stress.json) | `c351078946a80bc6727973be482e8977e45242e8667d6e4595e6b1690b067642` |
| [Development manifest](history/SHA256SUMS) | `57585531e055dc5da5e591598748fd6c5538baa123f0e22e3c8a02382d84a5c5` |

Run from the repository root. The first two commands use Python’s standard library. The last command shows the arguments for the supplementary draw on the [pinned environment](../requirements.txt). Follow the [test instructions](../../tools/five/frontier/OOD.md) for its other inputs.

~~~sh
python -B tools/five/frontier/development.py verify --expect-manifest 57585531e055dc5da5e591598748fd6c5538baa123f0e22e3c8a02382d84a5c5
python -B tools/five/frontier/assemble.py --expect-registration ffd83462b491662b794f3b449ae4663b9c5974090ffae708d661a8420573eb12
python -B tools/five/frontier/stressors.py prepare --help
~~~

The new working copy lives in `five/runs/frontier-rig`. After the scheduled time, use the [same draw and execution commands](../next/#rebuild-the-rig) inside this copy. Leave the first and second registrations intact.

## 第三版为什么改

旧程序靠黑色声孔定位耳机。四对开发样本暴露风险后，Codex 开始从外轮廓寻找宽端，再用细柄的偏向选充电槽。后来单独登记的 128 对实验量出了旧程序的弱点。首帧只改了 114 至 126 个像素，成绩从 128/128 降到 0/128，第一条动作就因坐标无效而被拒绝。新旧版本的成绩分别保留。

字母任务还暴露了两种问题。加宽推力角度后，上个补丁救回了 33 局，也让原本通过的 2 局失败。相机平移和旋转也会影响抓取。第三版根据当下照片选落点周围更空的字母先搬，并利用场景原有的细线校正相机位置和角度。算法仍假设俯视相机的比例已知。

这份 4,740 字节程序只收 RGB 图，五项任务共用一份源码。开发时由编程智能体根据反馈改写，评测时冻结。主测十组各 5,000 局，每组成功率须严格高于 99%。相机对照和四组更难的场景另外记分，全部失败、错误和超时都保留。不同轮次抽到的开局不同，不能凭总分差异给某一处修改归功。结果仅适用于这里公开的 MuJoCo 仿真和裁判。

第三轮主测十组分别通过 5,000 / 5,000。另抽 320 个扰动开局，将画面额外平移 3 毫米并旋转 ±0.6° 时，魔方过转 4 次，耳机未入座 3 次。另测四组加宽推力或将声孔涂白的场景，各通过 1,000 / 1,000。100 局重新渲染中动作和结果全部一致，4 局像素哈希有差异。另把推移恢复任务的 10,000 局全部重跑。20,000 次施力前，夹手均已松开至少 302 毫秒。从施力开始算，字母最少移动了 37.4 毫米，之后都被再次夹起。
