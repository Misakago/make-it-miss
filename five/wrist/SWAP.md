# Would a recording of the movements work just as well?

A robot that reacts to a shove can look like one following a recording. We can separate those explanations by replaying a real sequence of motor requests with a different push direction.

This is a **supplementary, post-draw diagnostic** for [the 4,796-byte program](policy.py). The fourth draw has already started. We specify the comparison now, before running the [wider-angle condition](../../tools/five/wrist/COMPOUND.md) or opening either set of scores for this comparison. This is separate from the [original registration](registration.json) and adds no new test starts.

## All 1,000 matched starts

* A uses the [paired camera study](../../tools/five/wrist/PAIRS.md)'s wrist column, with shifted layouts, the extra camera drift and the usual two push directions.
* B uses the same controller, layouts and camera transform in the combined study, with the planned angles scaled from ±0.27 radians to ±60°. The draw still determines the push delay, strength and application offset.
* Use every assigned recovery index from 0 through 999 in order. The initial physical state must match. Count exact opening RGB matches separately. The renderer can change pixels, so keep mismatches in the full results.

| Motor requests taken from | Run with A forces | Run with B forces |
| --- | --- | --- |
| A, closed-loop recording | AA, original conditions | AB, crossed |
| B, closed-loop recording | BA, crossed | BB, original conditions |

The first letter identifies the motor recording, the second the force condition. Decode each original command in order, preserving the signed zeroes in its seven doubles. Issue the same targets, durations and jaw openings to the same finite-force servos. The policy and camera do not run in these four replays. The force schedule still responds to the new physical state. Do not force a push at a recorded time or move an object directly. Apply the same judges, time limit, rest interval and host validity checks.

AA and BB check reproducibility. For a complete source run require the original verdict, physical score and validity measurements to match on replay. A discrepancy blocks the comparison until explained. Never replace a source row. Report interrupted or unavailable streams as such and count them as unsuccessful in replay proportions. A missing archive row blocks publication. Keep all 1,000 assignments per column.

## Comparisons

1. **Primary question for this diagnostic.** Under wider pushes, how often does the frozen controller in B recover, and how often do the exact movements recorded under A recover? Compare B with AB. Report both counts out of 1,000 and the four paired outcomes, including any cases favoring replay.
2. **Reverse check.** Under the original directions, compare A with BA in the same way. Report the replay checks AA and BB separately. These are replays of commands from two closed-loop runs, not four new policy evaluations.
3. **Visible feedback.** Count identical initial RGB, identical issued motion through first force onset, and the first divergence of issued commands. Check whether both programs read a new image after the first force and before their first differing command. Compare event order, timestamps and command bytes. A read proves only that the policy requested an image.

For an illustration of the first question take the **lowest assigned index** with the same initial RGB, same commands through first force onset, a post-force image on both sides before the first different command, B passing and AB failing. If none qualifies, illustrate index zero and report its actual outcome. Do not substitute another take. The selection targets a difference and cannot show its frequency. Display full counts alongside it.

A recording can lose because its last commands are appropriate to a different physical history. This check measures the value of matching a movement sequence to what happened in this simulator. It cannot identify the effect of one pixel, rule out a different robust open-loop plan, or establish that a trained policy would do worse. The known geometry and camera assumptions still apply.

## 中文

同一布局，同一份 RGB 程序。A 用原始推移方向，B 把可选角度范围放宽到 ±60°。两组都加上了同样的相机偏移。先各自闭环运行，再让仿真器交叉执行两边真实发出的电机指令。每次重放都由当前接触和物体位置决定外力是否触发。不复制推力时刻，不回填目标位置。

全部 1,000 个开局分别统计。重点比较 B 和把 A 的动作照搬到 B 的结果，反方向也做。保留两边都失败、只重放成功以及首帧有差异的情况。这是抽签后提出的补充研究，复用已有开局，不并入主测。选例按上面的顺序取第一个满足条件的差异，不能代表常见程度。
