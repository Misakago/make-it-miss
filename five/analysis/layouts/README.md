# How far did the starts move? · 偏移开局移了多远？

**Three draws, 75,000 body centres per draw.** Every shifted object was displaced within the registered interval from its same-seed nominal start. The generators overlap. The table counts layouts that fall outside the XY or spacing constraints of the standard sampler. Each column reports passes over trials. These are descriptive strata of existing logs.

**三轮各检查 75,000 个物体中心。** 每个中心相对同种子的常规位置都有规定范围内的位移。两种抽样范围部分重叠。下表按位置和间距约束分层，分别列出原始通过数和试验数。各轮独立统计，未增加试验或改分。

| Draw 策略 | Outside XY 中心越界 | Spacing only 仅间距越限 | Within 两项均满足 |
| --- | ---: | ---: | ---: |
| [4,050 bytes](original.json) | 13,003 / 13,003 | 2,493 / 2,493 | 9,504 / 9,504 |
| [4,405 bytes](revision.json) | 12,922 / 12,922 | 2,436 / 2,436 | 9,641 / 9,642 |
| [4,740 bytes](frontier.json) | 13,060 / 13,060 | 2,384 / 2,384 | 9,556 / 9,556 |

On draw three **15,444 of 25,000** shifted layouts violate at least one standard position or spacing constraint. Draw two's single [marker failure](../pen/) satisfies both constraints. This test does not classify the camera or physics changes.

第三轮有 **15,444 / 25,000** 个扰动开局违反常规中心范围或间距中的至少一项。第二轮的[插笔失手](../pen/)发生在两项都满足的开局。这项分层不检查相机或物理参数。

## Detail for the first draw · 第一轮明细

**Post hoc analysis of the first draw.** Of the 25,000 shifted trials, **13,003** had at least one object centre outside its standard XY range. Another **2,493** violated only a spacing rule. All 25,000 passed in the [original records](../../evidence/primary/summary.json). These are the same trials, with the original scores.

**首轮事后分层。** 25,000 个偏移开局中，**13,003** 局至少一个物体中心越出常规范围，另有 **2,493** 局仅违反常规间距要求。两类合计 15,496 局，常规位置生成器无法直接采出。表中各层均沿用[原记录](../../evidence/primary/summary.json)，全部通过。没有新增试验或重新评分。

| Task 任务 | Outside XY 中心越界 | Spacing only 仅间距越限 | Within 两项均满足 | Shift per object 位移范围 (mm) |
| --- | ---: | ---: | ---: | ---: |
| [JEPA](../../letters.py) | 3,032 | 944 | 1,024 | 5–23 |
| [Turn 转面](../../cube.py) | 2,698 | 0 | 2,302 | 5–52 |
| [Markers 白板笔](../../pens.py) | 1,697 | 651 | 2,652 | 5–15 |
| [Earbuds 耳机](../../earbuds.py) | 2,565 | 0 | 2,435 | 12 |
| [Recovery 扰动恢复](../../letters.py) | 3,011 | 898 | 1,091 | 5–23 |
| **Total 合计** | **13,003** | **2,493** | **9,504** | |

## Method · 方法

For each shifted seed the [script](../../../tools/five/repair/layouts.py) calls the frozen scene generator twice. A same-seed standard scene supplies only a reference position. Its outcome is unknown and it is outside the scored standard sample. The comparison uses the horizontal body origins in the scene XML before gravity settling, including the cup and case. All 75,000 displacements in each draw met the specified ranges. Counts concern layout alone. Camera calibration, orientation, appearance and physics can also vary.

Check centre bounds first, counting each trial once. For earbuds, allow either left/right assignment. For centres inside their rectangles, standard letters require at least 101 mm between each pair. Markers require more than 175 mm between them and more than 155 mm from the cup. In the first draw, at four indices per task (0, 17, 2499, 4999), we also intercepted [the native host](../../bench.py) just before robot assembly. Both sets of coordinates matched in all 40 cases.

对每个偏移种子调用两次冻结的场景生成器。同种子的常规开局仅供对照位置，未参与常规组评分。中心取自重力静置前 XML 的物体原点，含笔筒和耳机盒。每轮 75,000 个中心位移全部符合规定范围。仅检查水平位置，未衡量姿态、光照、相机标定或物理参数变化。

先判中心越界，每局只计一次，耳机允许左右互换。其次判间距，字母之间至少 101 毫米，两笔之间须大于 175 毫米，笔与筒之间须大于 155 毫米。首轮每项还抽查索引 0、17、2499 和 4999，对照原生框架组装机器人前的实际输入，两种条件共 40 个场景的坐标全部吻合。

## Offline check · 离线复核

Run from the repository root with the [registered NumPy version](../../requirements.txt). The command checks the draw, source hashes, all five shifted archives and the [saved report](original.json). No policy, simulator or renderer runs. Each ordered label digest covers the canonical JSON list of group names in archive order with a final newline.

在仓库根目录使用指定版本的 NumPy。脚本核验抽签记录、源码、五组偏移归档以及[已存报告](original.json)，不运行策略或仿真。三条命令依次复核三轮。

~~~sh
python -B tools/five/repair/layouts.py
python -B tools/five/repair/layouts.py --revision
python -B tools/five/repair/layouts.py --frontier
~~~

[Registered earbud cue check](../cue/protocol.md) · [耳机视觉线索实验](../cue/protocol.zh-CN.md) · [Earlier proposal](earbud-outline.md)
