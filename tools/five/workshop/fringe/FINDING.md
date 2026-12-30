# A thin blue edge in the hand measurement

In the [paired camera study](../../wrist/PAIRS.md), the fourth controller missed eight of 1,000 cube turns. In **all eight**, the color mask used to find the robot's palm also picked up a thin strip along the cube. The strip stretched the rectangle the robot used to locate its own hand.

This is a **post-hoc diagnosis** of an existing simulation study. The thresholds below were chosen after inspecting the misses. There are no new trials, controller changes or score updates.

## How far was the estimate from the added shift?

Both controllers received the same opening RGB. The [earlier program](../../../../five/frontier/policy.py#L78-L96) aimed a rear gripper at the cube center it saw. The [fourth](../../../../five/wrist/policy.py#L29-L36) first took an extra photo with its upper hand at a commanded reference pose. It measured a translation and rotation, then [corrected its aim](../../../../five/wrist/policy.py#L88-L106) using the original scene photo.

We can recover the correction from the commands for **all 1,000 pairs**. Let `p` and `q` be the earlier and later rear-gripper center targets, in millimeters. Their yaw difference, earlier minus later, gives the small rotation `T` modulo 90° because the cube is square. The inferred hand offset is `O = p − rotate(q, T)`. This assumes the small-angle branch within ±45°. On all 41 pairs with retained photos, fitting the rectangle directly to RGB agreed with the inference to within 0.000001 mm and 0.000001 radians.

The [image warp](../../../../five/stress.py#L130-L138) rotates about the image center and translates by six pixels. We measure the **residual** as the distance from O to that known translation, using two pixels per millimeter and positive Y upward. This reference omits the [ordinary camera variation](../../../../five/bench.py#L55-L60) of up to 0.35 mm per axis and 0.14° of yaw. The residual also reflects possible servo error and image sampling. It is not a measurement of physical hand error.

| Fourth controller | Pairs | Median residual | Maximum | >1 mm | >2 mm | >3 mm | >5 mm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Passed | 992 | 0.303 mm | 5.806 mm | 50 | 18 | 5 | 1 |
| Missed | 8 | 5.939 mm | 7.000 mm | 8 | 8 | 7 | 6 |

All eight misses exceeded 2 mm. **18 successes did too.** A large residual by itself cannot tell us which turn will fail.

## What the retained frames show

The archive kept the first pair and every pair where either program missed. Index zero was already a miss, leaving **41** sets of pictures. The other 959 pairs have no retained photos here. The 33 captured successes are all gains over the earlier program, so they cannot represent successful trials in general.

Each row below links to the original ZIP. “Raw” and “shown” give the short side of the fitted palm rectangle in the second frame, before and after the image warp. Only the shown image reached the controller. Indices start at zero.

| Index | Residual (mm) | Raw (px) | Shown (px) | Fringe pixels | Changed support | Final angle |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [0](../../../../five/wrist/paired/captures/cube-0000.zip) | 5.955 | 60.000 | 83.704 | 24 | 24 | 94.861° |
| [66](../../../../five/wrist/paired/captures/cube-0066.zip) | 6.885 | 59.917 | 86.303 | 25 | 14 | 95.004° |
| [347](../../../../five/wrist/paired/captures/cube-0347.zip) | 5.923 | 59.000 | 82.125 | 25 | 0 | 94.204° |
| [417](../../../../five/wrist/paired/captures/cube-0417.zip) | 7.000 | 60.000 | 87.000 | 37 | 0 | 93.217° |
| [489](../../../../five/wrist/paired/captures/cube-0489.zip) | 6.551 | 59.000 | 85.912 | 33 | 33 | 93.774° |
| [570](../../../../five/wrist/paired/captures/cube-0570.zip) | 2.485 | 60.000 | 70.667 | 9 | 0 | 93.262° |
| [793](../../../../five/wrist/paired/captures/cube-0793.zip) | 4.620 | 60.000 | 80.000 | 19 | 0 | 93.167° |
| [889](../../../../five/wrist/paired/captures/cube-0889.zip) | 5.526 | 60.000 | 83.907 | 29 | 29 | 95.845° |

1. **Fringe pixels.** Find the eight-connected pixels of the selected blue-gray component in the shown frame. Map their centers back through the inverse affine transform. Count those more than two pixels above or below the raw palm component's axis-aligned vertical extent. The two-pixel margin here is separate from the two-millimeter comparison above.
2. **Color mixing.** Apply the same bilinear warp to floating-point indicator masks to identify source colors with positive interpolation weight. All 201 fringe pixels across the eight misses mix blue (B exceeds R and G by more than 20) with gray (channel range at most 1). None draw on a raw pixel already inside the palm's HSV interval. Every mapped center lies within 1.46 px of the box fitted to the largest saturated region in the raw opening using the program's closing operation. That box locates the cube from RGB.
3. **Changed support.** Count fringe pixels for which any contributing raw pixel changed between the opening and hand photograph. Four misses have zero. A change in illumination or new occlusion at those samples is unnecessary for the effect. Changes elsewhere could influence the fit. We cannot infer the cause of a changed pixel from these images alone.

Four of the 33 captured gains have shorter fringes too, at indices 82, 487, 607 and 789 with 8, 1, 3 and 1 pixels. The images support a specific failure hypothesis about interpolation and rectangle fitting. They cannot tell us whether fixing that measurement would have changed the [physical verdicts](../../limits/README.md).

## Check locally

Use the repository root and [pinned native dependencies](../../../../five/requirements.txt). Both commands are single-threaded and read only the checkout. They need no network, rendering, controller execution or simulation.

```sh
python -B tools/five/workshop/fringe/diagnose.py
python -B tools/five/workshop/fringe/test_diagnose.py -v
```

[diagnose.py](diagnose.py) prints JSON. It pins the [summary](../../../../five/wrist/paired/summary.json) to SHA-256 `2392256ec378f26875549b79b76f89282b3cc631c4ac4537e6c66983fb19a0a5`, checks the referenced source and schedule hashes, the complete cube table, each row, command stream and clock, and every retained cube ZIP. It reconstructs both image warps and the captured input and command digests. It trusts the archived outcomes. See the [original study](../../wrist/PAIRS.md) for draw and physics checks.

## 中文摘要

这是对额外相机偏移实验的事后诊断，未重跑仿真或改动成绩。用 1,000 对动作反推掌部估计与额外平移量之差，8 次失手都大于 2 毫米，另有 18 次超过这一数值仍通过。这个差值也包含原有相机偏差等因素。留存照片的 41 对里，8 次新版失手都有一条细边连上掌部掩膜。合计 201 个延伸像素，均由蓝色与灰色插值混合而来，靠近魔方轮廓。其中 4 次在这些位置的原始取样像素前后完全相同。另有 4 次新版成功也出现较短的细边。这个线索值得复测，现有证据不能断定修正它就能救回这些失手。
