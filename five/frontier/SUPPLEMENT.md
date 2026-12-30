# Can the fix survive different starts?

[The 4,740-byte program](policy.py) · [Plan published before the draw](https://github.com/Misakago/make-it-miss/releases/tag/five-prereg-3) · [Four logs](evidence/extra/) · [Inspect a trial in the browser](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&results=1&cell=extra-shoves-ood&trial=38)

The [128 earbud pairs](../analysis/cue/) and [320 wider-push pairs](../analysis/clearance/) exposed weaknesses in earlier code. Repeating the same cases can establish that a patch fixes them. It leaves a harder question open. Does the revised program work on cases it has never seen?

We committed to [two changes to the simulator](../../tools/five/frontier/OOD.md), each on standard and shifted starts. Every group uses the same frozen program, motion interface and judges as the main test. The separate stream for these 4,000 trials used [round 6,774,146](evidence/extra/beacon.json). It excludes IDs from the first three primary draws, their camera controls and the two earlier comparisons. **None of the following results contributes to the primary score.** There was no minimum score in the plan.

| What changed | Standard | Shifted start |
| --- | ---: | ---: |
| Both speaker disks match the white shell | [1,000 / 1,000](evidence/extra/earbuds-standard.jsonl.gz) | [1,000 / 1,000](evidence/extra/earbuds-ood.jsonl.gz) |
| Two push directions vary over ±60° | [1,000 / 1,000](evidence/extra/shoves-standard.jsonl.gz) | [1,000 / 1,000](evidence/extra/shoves-ood.jsonl.gz) |

There were no errors, timeouts or excluded outcomes. An earlier controller was not run on these 4,000 starts. The figures only describe this program and these sampled distributions. A perfect sample does not guarantee success elsewhere.

## How far from a miss?

**Earbuds.** Both speaker disks were hidden by color alone. Every run used three observations and 22 commands. The judge detected lid contact in every one of the 2,000 trials. The largest reported seating error was 0.865 mm for standard starts and 1.200 mm for shifted starts. The limit was 4 mm. The silhouettes remained bright and separate, and the two sockets were dark. The [paired color test](../analysis/cue/) examines the effect of switching the dots on and off at identical initial poses.

**Recovery.** Changing the range of an angle does not guarantee every sample falls outside the original interval. The original range was ±0.27 rad, about ±15.47°. Here is what the draw actually produced.

| Descriptive check | Standard | Shifted start |
| --- | ---: | ---: |
| At least one planned angle outside ±0.27 rad | 925 / 1,000 | 935 / 1,000 |
| At least one with absolute angle ≥45° | 450 / 1,000 | 464 / 1,000 |
| Both with absolute angles ≥45° | 67 / 1,000 | 60 / 1,000 |
| Logged 40 ms pushes | 2,000 | 2,000 |
| Smallest to largest reported displacement | 37.01–57.16 mm | 37.35–57.49 mm |
| Largest final letter position error | 3.135 mm | 3.125 mm |
| Images requested per trial | 7–9 | 7–10 |

The displacement is the judge's rounded measurement from a low placement to a later logging tick. It includes motion before force onset. [A separate physical audit](CONTACTS.md) addresses this distinction on the primary recovery groups.

Two shifted starts used ten observations and 74 moves. These are **post-hoc examples** chosen by image count. Pick [#38](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&results=1&cell=extra-shoves-ood&trial=38) for planned angles of +55.37° and −57.82°, or [#660](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&results=1&cell=extra-shoves-ood&trial=660) for −8.65° and −59.25°. The site numbers trials from one. A local run requests the same starting parameters, then generates new pictures and motions on your device.

## Check the archive

The [summary](evidence/extra/summary.json) has SHA-256 `545536618e28e6fbb48a5076d18aa8430b548f7bd9ef91881248e9bb3d78d962`. The first command reproduces the descriptive measurements with standard Python. The second checks all records against the published plan in the [native environment](../requirements.txt) and executes the program on the stored pictures. The [capture archive](evidence/extra/captures.zip) contains the first two trials from each group. The other rows carry digests.

~~~sh
python -B tools/five/frontier/margins.py
python -B tools/five/frontier/stressors.py verify --out five/frontier/evidence/extra --expect-summary 545536618e28e6fbb48a5076d18aa8430b548f7bd9ef91881248e9bb3d78d962 --pixels
~~~

## 中文摘要

把两个声孔改成外壳色，或把两次推力的角度范围扩大到 ±60°，分别在常规和起始位扰动下各跑 1,000 局。四组均为 1,000 / 1,000，使用同一份 4,740 字节程序。没有跳过任何开局。这 4,000 局使用独立序列，和五项主测分开记分。旧版没有跑这批新开局，因此不能凭这些结果估计修订前后的差值。

在 2,000 局加宽推力的实验中，有 1,860 局至少一次预设角度超出原范围。位移按原裁判从低位放置时起算。两局各用了 10 张图、74 个动作。上方 #38 和 #660 是按观察次数事后挑出的案例，网页可查看原始记录，也能在浏览器里重新仿真。重跑有可能得到不同的像素、动作和终局。
