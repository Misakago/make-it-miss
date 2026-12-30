# Which trials go into the five-task film?

Before [round 6,774,146](https://api.drand.sh/8990e7a9aaed2ffed73dbd7092123d6f289930540d7651336225dc172e51b2ce/public/6774146), we commit to a simple rule for the third controller’s five-task reel. **Take trial 1 in each shifted group, regardless of the result.** This is a presentation decision. The [registered test](registration.json), [supplementary plan](stress.json) and scoring rules remain unchanged.

| Task | Group | Archive index | Website label |
| --- | --- | ---: | ---: |
| Arrange JEPA | `letters-ood` | 0 | 1 |
| Bimanual quarter turn | `cube-ood` | 0 | 1 |
| Insert both markers | `pens-ood` | 0 | 1 |
| Seat both earbuds and close the case | `earbuds-ood` | 0 | 1 |
| Recover from two pushes | `shoves-ood` | 0 | 1 |

All five use one [4,740-byte source](policy.py), SHA-256 `a649648f60dbe798e2dccffb011fae6d6759b9b7ce48a0d8210f6f3d2a2dde66`. The row numbers refer to the seed order in the third primary registration, never to the order in which workers finish.

The main experiment saves image and motor command digests alongside judge metrics. For the film, recreate the selected runs with the same physical model and program. Compare commands, scores and camera hashes with the original rows. Disclose any differences. A fresh render can change even when the motor sequence is identical. If a trial fails, keep it in the selection and show the failure. If a run cannot be reconstructed reliably, label that gap and show the recorded result. Do not substitute a more convenient layout.

The outside camera may move. The edit may change speed, cut time, reorder the five tasks, zoom, label or pause a scene. Keep the physical poses of the selected material. The five scenes illustrate the test. Only the full registered records give the score.

## 先定镜头选哪一局

第三轮抽签前约定，五项任务各取起点扰动组按抽样顺序的第一局。无论成败都保留。成片根据同一程序的物理重跑制作，核对动作、判分和图像摘要。重绘差异如实披露。如果有无法可靠复现的局，展示原始判定并标明缺失，不换开局。镜头可剪辑、加速、停顿或变换观察角度。五个片段不参与计分，完整成绩以预登记的全量记录为准。
