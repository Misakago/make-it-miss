# Move the right letter first

[Compare the two policies on #190](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&transfer=1&step=3&pair=190) · [Watch #273](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&transfer=1&step=3&pair=273) · [Protocol and caveats](../../../tools/five/frontier/CLEARANCE.md) · [All 320 pairs](pairs.jsonl.gz)

In the first [wider push test](../../next/), a fix for touching colors rescued 33 layouts and lost two. In the two regressions, a P landed on its side and an E turned over. A camera looking down at the centers could easily miss the latter.

Codex changed how the next program picks a target. The gripper looks again after a placement. It prefers a destination with at least 90 mm of clearance from other detected centers, then the shorter transfer. It also estimates camera drift from an existing line. The code sees no push notification.

We re-ran **every one of those 320 known starts** with the [4,405](../../next/policy.py) and [4,740](../../frontier/policy.py) byte programs, sharing the initial pixels and the planned forces within each new pair. Here is what happened on this simulator.

| Outcome | 4,405 bytes | 4,740 bytes |
| --- | ---: | ---: |
| Arranged all four letters and recovered both displacements | 295/320 | 320/320 |
| Contact between letters at any point | 109/320 | 0/320 |

The new program retained 295 successes, recovered 25 known cases and lost none. **Changing the order also changed the disturbance that occurred.** On #190, E and A were pushed in the earlier run. The later program placed J and P in time for the same triggers. Across the 320 pairs, none had the same two push targets at the same two times. We cannot claim recovery from identical impacts, attribute the effect to a single edit or estimate unseen performance from the retest.

A repeat of the older program reproduced its actions and scores in all 320 cases. Input hashes differed on 63 of 2,461 repeat observations, including 14 opening views. Every result remains in the comparison. [The third draw](../../frontier/) tests new starts separately.

## Independent checks

[Summary](summary.json) · [Pair classifications](comparisons.jsonl.gz) · [Replay manifest](../../../public/five/transfer/third.json) · [Optional lossless photographs](https://github.com/Misakago/make-it-miss/releases/tag/v3.0.0)

From the repository root, use the [pinned dependencies](../../requirements.txt). The first two commands check the recorded evidence. To repeat all 640 control streams, download the four `frames-*.zip` assets to one directory and supply its path to the last command.

~~~sh
python -B tools/five/frontier/clearance.py verify --out five/analysis/clearance --expect-summary 92a2b289a349c518bc88141d7c621c90b77f5a55be9af73bd3a5696030754078
python -B tools/five/frontier/show_clearance.py --verify
python -B tools/five/frontier/clearance.py verify --out five/analysis/clearance --expect-summary 92a2b289a349c518bc88141d7c621c90b77f5a55be9af73bd3a5696030754078 --pixels PATH_TO_FRAME_ZIPS
~~~

## 为什么改变搬运顺序

上次把相连的字母按色相分开，救回了 33 局，也让两局退步。P 侧倒，E 翻面。Codex 把规则改为优先搬到周围空旷的位置，同时从已有细线估算相机偏移。对同一批已知的 320 个开局，4,405 字节版通过 295 局，4,740 字节版通过 320 局。发生过字母相碰的开局从 109 个降到 0 个。

两版共用开局和推力计划。由于抓取顺序改变，实际被推的对象和时刻随之改变。没有一对的两次推力同时满足对象、时刻都一致。这里测的是整体行为，无法单独证明某行代码有效，也无法据此预测新开局的成功率。新抽样另报。
