# What 114–126 pixels changed

[Plan](protocol.md) · [预登记](protocol.zh-CN.md) · [Results](evidence/summary.json) · [Every pair](evidence/pairs.jsonl.gz) · [All inputs and motor commands](evidence/frames.zip)

The [4,405-byte controller](../../next/policy.py) passed every native earbud trial in this **separate paired test**. With only the two speaker disks painted the same color as the earbud shells, it failed every time. We kept every failure.

| Initial layout | Dark disks | Shell-colored disks | Regressions |
| --- | ---: | ---: | ---: |
| Standard | 64/64 | 0/64 | 64 |
| Shifted | 64/64 | 0/64 | 64 |
| Combined | 128/128 | 0/128 | 128 |

The first RGB images are 1040 × 768. Only 114–126 of 798,720 pixels differed in each pair, all inside the two predeclared 6-pixel neighborhoods. All 128 pairs matched on initial physics and camera state. The physical stems, mass, contact geometry and charging wells never changed.

**The failure occurred before motion.** The estimator looked for a nearby dark region on the white object. Without the dark port it picked a distant region and ended up measuring an empty patch. The resulting target contained a non-finite number. The control interface rejected it before sending any command. The charge case wells must still be visible, and these conclusions apply to this simulated camera, shape and paint.

The sensitivity was known from four small development probes before this test was registered. The next geometry rule was developed in parallel on separate small-numbered layouts. This test estimates the old program's sensitivity. It gives no score to its successor and it cannot alter either five-task evaluation.

## What changed on these same cases

Codex replaced the dark-port estimate with the earbud silhouette and the offset of its stem. In a **known-case regression**, the [4,740-byte controller](../../frontier/policy.py) passed all 128 native and all 128 shell-colored trials. On each layout its two runs issued identical sequences of 22 motor commands. The first photo came from the original archive. The remaining images were captured live. One separately rendered opening differed in a single channel by one level. All 256 supplied openings matched the archived data.

[How to reproduce it](../../../tools/five/frontier/REVISIT.md) · [Regression evidence](revisit/) · [Separate prospective test](../../frontier/)

## Independent check

[Published plan](https://github.com/Misakago/make-it-miss/commit/79242fbde83a16daaaa12fe2614b06a0fd7b4b96) · [Public draw 6,774,056](https://api.drand.sh/8990e7a9aaed2ffed73dbd7092123d6f289930540d7651336225dc172e51b2ce/public/6774056) · [Saved response](evidence/beacon.json)

With the [pinned dependencies](../../requirements.txt) installed, run from the repository root. This replays all camera inputs in isolated workers, including the 128 errors. No command transcript differed in our check.

```sh
python -B tools/five/repair/cue.py verify --out five/analysis/cue/evidence --pixels --expect-summary f03f2c899d634e6153f77d6eead9a18d2a898d84dd8272bd5e25a1758016b31a
```

## 114 到 126 个像素改变了什么

这项独立实验刻意暴露了 4,405 字节程序的局限。每个开局比较两次，唯一主动改变的是两个声孔的颜色。每对的首张相片中，只有 114 至 126 个像素发生改变，全部在预先指定的声孔邻域内。所有配对的初始物理状态和相机状态一致。

原版在常规、偏移开局各通过 64/64。声孔改成外壳色后，两组均为 0/64。程序找错了暗区，又试图对一块空区域求平均，产生无效目标。控制接口在第一条动作执行前就拒绝了它。256 局都保留，逐图离线重放也复现了全部结果。

登记前的四对开发样本已经提示了这个风险。后续的轮廓解法与独立实验并行开发，用的是另一些小编号开局。这里单独测量旧程序对颜色的依赖，不计入五项主成绩，也不能替新版计分。

后来我们用 4,740 字节的程序重新运行了全部 128 对已知开局。原色和同色各通过 128/128，每对的 22 条电机指令及先后顺序都相同。第一张图沿用封存原图，之后按实际动作重新拍摄。额外留存的重渲染首图有一张差了一个像素的一个色阶。这是已知案例的回归复测，新抽取的换色测试另行报告。
