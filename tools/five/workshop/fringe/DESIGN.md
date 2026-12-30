# What can one more line fix?

This is a separate workshop experiment. Keep every verdict and the 4,796-byte controller from draw four intact. The change here never enters the 50,000 primary runs or the earlier 5,000 camera pairs.

In the earlier camera test the hand acted as a ruler. On eight missed cube turns a narrow line reached past the edge of the gripper's silhouette. Blending gray and blue at a cube edge could produce the shade used to find the gripper. A few connected pixels then moved the whole fitted rectangle. [Inspect the diagnosis](FINDING.md).

**Proposal.** Remove thin connections from the palm mask immediately before its contour is measured. A square 3 × 3 opening first erodes foreground pixels and then dilates what remains. It can also displace corners of a valid contour. This change could hurt otherwise successful grasps.

```python
    palm=c.morphologyEx(palm,c.MORPH_OPEN,n.ones((3,3),n.uint8))
```

[Candidate source](clean.py) is the [registered controller](../../../../five/wrist/policy.py) with precisely this one insertion. It adds 65 UTF-8 bytes including indentation and LF, for 4,861 total. Only cube, markers and earbuds use that measurement. Letter placement and push recovery act as controls.

## What will be compared

1. **Eight known misses.** Use all eight from the earlier cube comparison. Reconstruct the shifted physics with the two archived RGB observations. Both policies take their last photo before the first possible difference in commands. Require the original result row to match, including command and camera digests. Report both angles, successes and failures separately. The design used those failures, so these eight can only diagnose the change.
2. **Five thousand fresh pairs.** Freeze the two programs, host, pairing logic, schedule rule and endpoints before the public round. Use one thousand pairs per task, all shifted, with an extra fixed image transform throughout each run. Exactly the earlier intervention applies, a 3 mm translation in a random direction and a rotation of either +0.6° or −0.6° under the calibrated projection. Each side runs its own physics. Report every paired gain and loss by task, plus both pass counts and descriptive marginal 95% Wilson intervals. No selection rule or threshold determines whether to publish. Count errors and timeouts as failures.

The original runs first at even zero-based indices. The candidate goes first at odd indices. Both see the same opening. While both histories coincide, the second side can use the first side's raw photograph at the same read. Require the same event index, preceding motor bytes, time, integrated physical state, pose and scene fingerprints. After divergence render new frames on the second trajectory. The camera intervention applies to each read. Neither program receives the task, seed, measured error or a success signal.

Save commands, image digests, state markers, outcomes and timing for every pair. Retain PNGs for the eight known cases, index zero of each fresh task and every pair with a miss or error when images are available. Report matched observations and exact command agreement. Other pairs have no archived photographs. A transcript match cannot authenticate a photograph.

## Draw and audit

Take the randomness from [drand round 6774746](https://api.drand.sh/8990e7a9aaed2ffed73dbd7092123d6f289930540d7651336225dc172e51b2ce/public/6774746), scheduled for 2026-12-30 23:30 UTC. Compare the saved pulse with the public service. The tool verifies the round and hash relation and relies on the service over HTTPS for authenticity.

Hash the ASCII domain `five-workshop-opening-v1/`, the 32 randomness bytes and an eight-byte big-endian counter beginning at zero using SHA-256. Take the first 53 bits. Skip values below 2³⁶ (`1 << 36`), to exclude development and ten-run browser IDs. Also skip all 210,728 IDs reconstructed from the earlier draws and controls and any repeats. Assign accepted IDs in order to letters, cube, markers, earbuds and recovery. Never substitute a different round. Retain completed pairs on interruption and resume from the same schedule.

From a repository checkout with the [pinned Python dependencies](../../../../five/requirements.txt), run the commands below. Check uses the published comparison files once available. The other commands create separate work and evidence folders. For a local ten-pair smoke test, use `--pilot` on prepare, run, archive and check, and skip the known step.

```sh
python -I -B tools/five/workshop/fringe/study.py plan
python -I -B tools/five/workshop/fringe/study.py check --replay
```

```sh
python -I -B tools/five/workshop/fringe/study.py prepare --work fresh-work
python -I -B tools/five/workshop/fringe/study.py run --work fresh-work --jobs 2
python -I -B tools/five/workshop/fringe/study.py known --out fresh-evidence
python -I -B tools/five/workshop/fringe/study.py archive --work fresh-work --out fresh-evidence --replay
python -I -B tools/five/workshop/fringe/study.py check --out fresh-evidence --replay
```

Recorded pixels can differ between renders. Replaying the paired commands and checking the saved RGB are separate tests. These experiments measure a fixed family of calibrated MuJoCo scenes. They cannot establish performance on hardware or the relative cost of training a learned policy.

## 中文摘要

第四版在额外相机偏移下有八次魔方失手。夹爪轮廓粘上了一条细线。编码代理只在拟合前加一行 3 × 3 开运算，先腐蚀再膨胀，观察能否滤掉细线。保留原版 4,796 字节程序的全部成绩。新版本仅作教学对照，共 4,861 字节。八个已知失手同图重判单列。新抽取的 5,000 对按任务报告救回与退步，无论结果好坏全部保留。
