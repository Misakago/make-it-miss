# Two pushes, checked every 2 ms

The [registered judge](../../letters.py) schedules a push when a previously lifted letter comes down near its target. How do we know it was out of the fingers when the force arrived?

We ran both full recovery groups again, using the [predeclared check](../../frontier/CONTACTS.md) with the frozen [4,740-byte controller](../../frontier/policy.py). The [observer](../../../tools/five/pulse_audit.py) reads every physics step. The program never receives contact measurements or push times.

| Starts | Passes / 5,000 | Pushes | Clear before | Touching during | Moved ≥20 mm | Lifted again |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Standard](shoves-standard.jsonl.gz) | 5,000 | 10,000 | 10,000 | 0 | 10,000 | 10,000 |
| [Shifted](shoves-ood.jsonl.gz) | 5,000 | 10,000 | 10,000 | 0 | 10,000 | 10,000 |

* **When the force arrived.** 10,000 of 10,000 runs had two distinct targets. 20,000 of 20,000 pushes lasted the full 40 ms. We counted even a zero-force contact reported between either arm and the target. At force onset, 0 targets had contact. The shortest measured clear interval was 302 ms. Unknown prior contacts numbered 0.
* **How far it moved.** The original score measures from low placement. The new observer measures horizontal displacement from force onset to the original logging time, using values before rounding. The smallest measured value was 37.425 mm. Between force end and logging, 0 targets had contact with either arm. This timing check alone cannot assign every millimeter to the push.
* **Picking it up again.** We checked for the same letter above 31 mm with pressure on both opposing finger pads over at least 50 ms of consecutive judge samples. Lift credit returned 20,000 times. The timestamp disagreed with the independent check 0 times.

## How closely did the runs repeat?

The primary archive has 10,000 passes. Fresh runs yielded 10,000 passes and 0 errors. Of 10,000 comparisons, 10,000 outcomes, 10,000 full scores, 10,000 command streams, 8,980 RGB streams and 8,980 combined traces matched. These measurements describe the new executions only. They leave the original scores intact.

[Counts and per-group hashes](summary.json) · [Replay and verifier](../../../tools/five/frontier/pulses.py) · [Third draw](../../frontier/)

Run at the repository root with [the native dependencies](../../requirements.txt).

~~~sh
python -B tools/five/frontier/pulses.py verify --expect-summary 26c3684eebd58fe8b8df54ee27529a4cae96791d3aaae9451640e1a88540028b
~~~

## 夹手松开以后才受到推力吗？

第三版的两组推移恢复共 10,000 局全部重新仿真。每 2 毫秒检查一次，连报告接触但接触力为零的情况也计入。20,000 次推移中，施力开始时有 0 次还接触着手，施力期间有 0 次出现接触。从施力开始到记录时，20,000 次水平移动至少 20 毫米。此后检测到 20,000 次双指再次夹起。复查仅说明重跑时发生了什么，原始成绩不变。
