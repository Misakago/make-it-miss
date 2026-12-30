# What the one miss taught us

[4,050-byte original](../policy.py) · [4,405-byte revision](policy.py) · [New registration](registration.json) · [First test results](../evidence/primary/summary.json)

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
