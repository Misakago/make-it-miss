# What the one miss taught us

[4,050-byte original](../policy.py) · [4,405-byte revision](policy.py) · [New registration](registration.json) · [First test results](../evidence/primary/summary.json)

## Second draw

[See the failure that led to this edit](https://make-it-miss.togetherconsider.workers.dev/five/miss/) · [Inspect the ten groups](https://make-it-miss.togetherconsider.workers.dev/five/?v=2&results=1) · [Raw results](evidence/primary/) · [Reproduce the checks](evidence/REPLICATION.md)

**49,999 / 50,000 on fresh starts.** All ten groups exceeded 99%. The new miss was a marker that rocked just too long. Both recovery groups passed all 5,000 trials each. The first and second programs have the same total on different starts. To estimate how a change transfers, compare the two versions on the same inputs.

| MuJoCo task | Standard | Shifted start |
| --- | ---: | ---: |
| Arrange JEPA | 5,000 | 5,000 |
| Bimanual quarter turn | 5,000 | 5,000 |
| Two markers | 5,000 | [4,999](https://make-it-miss.togetherconsider.workers.dev/five/?v=2&results=1&cell=pens-ood&trial=4279) |
| Seat both earbuds and close the lid | 5,000 | 5,000 |
| Recover after two pushes | 5,000 | 5,000 |

Every entry is out of 5,000. In [marker trial #4279](../analysis/pen/), the judge measured 250 ms of stability and required 300 ms. The diagnostic replay recorded 859 poses and matched the original RGB, command and trace digests. A separate [101-episode rerun](evidence/recheck.json) reproduced every decision to pass or fail, every command digest and 99 complete records. Two fresh camera streams differed. Supplying the rerun images in isolation reproduced the controller's transcript in all 101 cases.

### Does splitting the colors transfer?

We widened the direction of the two pushes to ±60° on 320 other layouts. Against identical opening images and force plans, the original program passed **264/320** and this one passed **295/320**. It gained 33 passes and lost two. The gains and losses include all layouts, whether or not pieces touched. [Inspect all 320 pairs](https://make-it-miss.togetherconsider.workers.dev/five/?v=2&transfer=1) or [check the raw data](evidence/transfer/). The [next change to the placement order](../analysis/clearance/) revisits these known cases.

### Where it still fails

Holding the camera fixed on the first image preserved 64 cube turns and lost 256 trials in the [camera controls](evidence/stress/summary.json). A 3 mm camera offset and ±0.6° rotation left only **25/64** successful recoveries. In a separate [paired test](../analysis/cue/), matching the speaker disks to the white shells dropped earbud success from 128/128 to 0/128. These are outside the primary score. They prompted [new measurements of shape and camera pose](../frontier/).

### Artifact checks

The primary summary SHA-256 is `79bf1249d1eecbb1e02076d73099cb6da8685a0c4abe465ca92a4a386a2825f4`. The offline packer initially looked for a timestamp list named `views` in `control.json`. The native recorder uses `frames_s` there and stores the count `views` in `record.json`. The first packaging attempt stopped before writing the archive. The corrected reader checks the original files directly. No input, policy, judge, sampling rule or outcome changed.

~~~sh
python -B tools/five/repair/seal.py verify --expect-manifest 6a2d7189a9dfdb2de7868956b77aa63c477a766357c67eea9e76fcfbb9109f2a
python -B tools/five/repair/pen_diagnosis.py
python -B tools/five/repair/layouts.py --revision
~~~

## 第二轮结果

4,405 字节版在重新抽取的 5 万局中通过 49,999 局，十组最低 99.98%。唯一失手是扰动开局的插笔任务，红笔连续稳定时间差了 50 毫秒。首轮和第二轮抽到的开局不同。另用相同的 320 个宽方向推力开局配对比较，修改让 33 局从失败变成成功，也让 2 局从成功变成失败。第三版改写了放置顺序和相机校正，另用新开局检验。

## The failure

The original controller passed 49,999 of 50,000 trials in our MuJoCo simulation. The one miss is `shoves-standard`, index 1371, seed 5765513359403292. It counts as a failure forever. The first score and its raw records are in [commit eb13bae](https://github.com/Misakago/make-it-miss/commit/eb13bae9eb3ae5409060481ce8eb6c60b91aef5f).

Two 40 ms force pulses displaced P and E. Their corners met. In RGB the boundary between the two colours was still visible. Thresholding saturation merged the two letters into one outline. On six successive attempts the fingers closed on different pieces. Neither piece was lifted again.

Codex inspected the RGB sequence and the six attempted grasps, then changed [the observation loop](policy.py#L125-L138). If fewer than four letter contours are visible, the new program finds peaks in the hue histogram, separates the strokes into colour bands and measures contours again. The palette is shuffled. A colour has no assigned letter, orientation or destination. The same shape tests read the strokes. The fix assumes the touching pieces have distinguishable hues.

The extra 355 bytes are included in the 4,405-byte source. Every task runs this one file from its first byte. There is no task ID, switch between versions or fallback to another program. The new version passed the original counterexample. That is a development result. **No part of that replay enters the new score.**

## Prospective test

[The second registration](registration.json) fixes a new draw, drand round **6,773,996** scheduled at **17:15:00 UTC on 30 December 2026**. The first file remains immutable. Of the fourteen files in the registered apparatus, the only difference is `policy.py`. Sampling, size limits, the RGB-only boundary, servos, disturbances, judges, and the criterion of strictly over 99% in each of ten groups of 5,000 trials remain unchanged. Every error and miss is retained. These are new starts, so differences in the two totals alone cannot establish an improvement.

* Source SHA-256 `06f36f05640a9026363d557699d5f81c67740dafeefd61c239f620e359804753`
* Registration SHA-256 `0d25a5768b31e85f015ae0dd1043bb367e1f7cfc2a1b889134b36b941ebc8e84`
* [Public draw](https://api.drand.sh/8990e7a9aaed2ffed73dbd7092123d6f289930540d7651336225dc172e51b2ce/public/6773996)

For the separate 2,240 camera interventions in this registration, use [capture_once.py](../../tools/five/capture_once.py) from the outset. Its SHA-256 is `0442df3881e2d82a3fbe617d96d8c8c13cafe00a1b9b86ffe537383b8fc9a692`. Each of 320 layouts has one saved opening for all seven conditions. The policy receives fresh renderings on subsequent calls unless the intervention replaces them. The reason for fixing the first RGB input is [documented in the first report](../evidence/REPLICATION.md). There is no camera intervention in the primary test.

## Separate transfer test on a wider distribution of pushes

We also fix an exploratory comparison of the two versions. This study measures the effect of the change on **320 unfiltered pairs** of new, standard-start recovery scenes. It does not count toward either five-task score. All trials count in this comparison, including trials where the letters never touch. The measured outcomes are the counts passed by each version, improvements, regressions, the number passing both and the number failing both. Contact is a diagnostic that can depend on earlier actions.

The only distribution change is to expand each independent push angle from ±0.27 radians to ±π/3 about the forward direction, preserving its quantile within the interval. Magnitude, delay, offset, force duration and triggers retain the original mechanism. The angle distribution does not depend on the identity of a piece, where it is or what the program does. The two programs share generated layouts and initial RGB. An image may be reused within a pair only for the same physical and visual state at the same time. Different actions can cause different subsequent disturbances. Development seeds 0–7 were used to check feasibility before registration.

Use the second public pulse. For each integer `k` starting at zero, take the first 53 bits of the SHA-256 of this byte sequence, most significant bit first.

```python
b'five-contact-transfer-v1/' + bytes.fromhex(randomness) + k.to_bytes(8, 'big')
```

In order, skip values below 1,000,000, all primary or camera-study seeds from either registered draw, and duplicates. Use the first 320 remaining values. Zero-based even pairs run the original first. Odd pairs run the revision first. Release all paired results. The above is the design fixed before the draw. The analysis implementation can be checked separately from its specification.

## Rebuild the rig

Use the original [dependencies](../requirements.txt) in a fresh CPython 3.12.16 environment. Start in the repository root. The helper checks the original registration, copies the thirteen unchanged files and adds this revision to a separate working directory. It never overwrites a different file.

```sh
python -B tools/five/assemble_followup.py --expect-registration 0d25a5768b31e85f015ae0dd1043bb367e1f7cfc2a1b889134b36b941ebc8e84
cd five/runs/next-rig
python -B five/beacon.py issue --out five/runs/primary
python -B five/beacon.py verify --online
python -B tools/five/resume.py --jobs 5
python -B five/verify.py --out five/runs/primary
python -B tools/five/capture_once.py capture --out five/runs/camera --primary five/runs/primary
python -B tools/five/capture_once.py run --out five/runs/camera --primary five/runs/primary
python -B tools/five/capture_once.py verify --out five/runs/camera --primary five/runs/primary
```

The [history of the first eight programs](../history/README.md) and the original [task definitions and limitations](../README.md) still apply.
