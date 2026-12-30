# A 0.9 mm line and a 3 mm shift

[4,740-byte policy](../../frontier/policy.py) · [Method](../../../tools/five/frontier/RAIL.md) · [Counts and indices](summary.json) · [All 512 runs](layouts.jsonl.gz) · [Opening images](openings.zip)

The controller takes its scale and the location of the target row as given. For letters, it also looks for a thin gray line in the camera image. Can we remove the line and keep the same performance?

We reused all 128 letter and recovery layouts from the third camera study. Each layout ran four times. Only the renderer hides the line. The fingers and letters still experience the original physics. All **512 trials** count in this post-hoc comparison. There were no runtime errors.

| Task | Additional camera change | Visible | Hidden | Same commands in both |
| --- | --- | ---: | ---: | ---: |
| Arrange letters | None | 64/64 | 64/64 | 2/64 |
| Recover after two pushes | None | 64/64 | 64/64 | 0/64 |
| Arrange letters | 3 mm and ±0.6° | 64/64 | 31/64 | 0/64 |
| Recover after two pushes | 3 mm and ±0.6° | 64/64 | 40/64 | 0/64 |

Every layout already has the original shifted camera and starting-position variation. At that level, almost all the command streams changed when the line went away, yet the judge accepted every result. With the additional distortion, **57 of 128** successes became failures.

### What else changed?

* In each camera condition 63 of 64 letter pairs and 58 of 64 recovery pairs had all opening differences inside the projected line region. In the remaining seven pairs every outside channel difference was at most one intensity level. All seven stay in the table.
* As a sensitivity check, on the 121 pairs with changes confined to that region, the extra-distortion results went from 63/63 to 31/63 and from 58/58 to 36/58. This check considers opening pixels only. Different actions can change all following views, including which pieces get hit and when.
* The fresh visible openings matched the earlier camera archive on 62/64 letter starts and 58/64 recovery starts, in each condition. The visible command digests and outcomes agreed on every start. The images for this comparison are newly rendered.

The test exposes a dependency of this particular system on a known visual reference under additional drift. It says little about unknown camera angles, other letters, or real robots. It never changes a primary score.

### 离开细线还能工作吗？

第三版识别字母时，用桌面已有的 0.9 毫米灰线校准画面。我们在第三轮相机实验的 128 个旧开局上各跑四次，单独让渲染器隐藏这条线。一般扰动下，两项任务有线、无线都通过 64/64，尽管大部分动作已改变。再将画面平移 3 毫米、旋转 ±0.6°，隐藏细线后，摆字从 64/64 降至 31/64，推乱恢复从 64/64 降至 40/64。

每种相机条件都有 7 对首帧在线外出现最多一个色阶的差异。上表保留全部结果。只看差异严格落在线条范围内的 121 对，额外偏移时也从 121 局成功降到 67 局。首帧之后，两次执行各自获取新图，动作和实际受推物体都可能改变。这里复用旧布局做事后检查，没有改动正式分数。

~~~sh
python -B tools/five/frontier/rail.py verify --expect-summary 51a6f1e1ffdea05c9d0eef4c2e559d4b197aed3f3e3068e932c9f5cf0ad63b27
~~~
