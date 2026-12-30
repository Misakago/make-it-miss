# Earbud cue check · Original proposal

This note records the proposed comparison. The [subsequent registration](../cue/protocol.md) specifies a more precise image comparison and fixes the 4,405-byte revision, a separate draw and actual sample sizes. 本文保留原始方案，实际实验以[后续登记](../cue/protocol.zh-CN.md)为准。登记使用修订版，另行抽取样本。

[The earbud](../../earbuds.py) has a mirrored physical stem and a dark speaker disk that has no mass or collisions. [The controller](../../policy.py) uses the disk relative to the stem. On 64 fresh standard and 64 shifted starts, pair the original scene with one where only the disk's paint matches the shell. Keep geometry, mass, lighting, camera, random draws, controller and judge fixed. Alternate run order. Check identical initial states and inspect the RGB differences. Count all paired gains, losses, ties, errors, missed lifts and failed seats. This tests reliance on contrast. It does not establish that the remaining shape suffices. Budget 256 native runs on one CPU worker with OpenGL. Time the first eight pairs and include them. No training or new hardware.

## 耳机视觉线索检查 · 仅为方案

耳柄有镜像实体结构，深色声孔是无质量、无碰撞的圆片，程序借两者定位。常规、偏移各抽 64 个新开局，每局原样与仅将声孔涂成外壳色配对。保持形状、质量、光照、相机、随机数、策略和裁判一致，交替顺序。核对初态与图像差异，全计改善、退步、持平、异常、未提起和未入座。仅测对比度依赖。共 256 局，单进程加 OpenGL，前八对计时并纳入，不需训练。
