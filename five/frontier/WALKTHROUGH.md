# From pixels to a grasp · 从像素到抓取

[English](#english) · [中文](#中文) · [Registered source / 登记源码](policy.py) · [Registration / 登记文件](registration.json)

## English

### Follow the next camera request

[Lines 1–26](policy.py#L1-L26) encode a tabletop point as `p = x + iy` in millimetres. Pixel rows increase downward, so `xy` reverses the vertical axis and converts both coordinates at two pixels per millimetre. Multiplying by `R(a)` rotates a local offset into table coordinates. `grab` sends four targets to approach, descend, close and lift.

The first RGB image yields a saturation mask. If colour appears in the upper-right wrist region, the arm moves aside and takes another picture. After morphological closing, `F` holds large external contours. **Branch order matters.**

| First matching test | Routine | Next observation |
| --- | --- | --- |
| No large saturated contour | [Earbuds](policy.py#L28-L58) | After each placement attempt. The lid push uses the initial socket frame. |
| Any fitted rectangle has a side longer than 190 pixels | [Markers](policy.py#L60-L76) | Between insertions. Either end can face up. |
| Exactly one contour remains | [Cube](policy.py#L78-L96) | None during the turn. The rear hand braces the base while the upper wrist turns 90°. |
| Otherwise | [Letters](policy.py#L98-L150) | After each transfer. The same loop handles both ordinary placement and pushes. |

### Why an off-centre grasp still centres a letter

[Lines 98–123](policy.py#L98-L123) estimate camera drift from a visible line. Squaring the centred complex coordinates makes opposite directions along the line agree. Halving the resulting phase recovers its axis. Stroke tests run in the image before the pose correction. Goals are fixed.

[Lines 124–140](policy.py#L124-L140) prefer clear destinations, then shorter moves. For E, P and A the grasp is `p + x·R(a)` with `x = −12 mm`. The wrist goes from yaw `a + u` to `u`, rotating the piece by `−a`. Without slip, the centre now lies `−x` from the fingers. Sending the fingers to `q + x` therefore puts the centre at `q`. A neighbour’s centre is only a proxy for finger clearance. When outlines merge, [lines 141–150](policy.py#L141-L150) split by hue and the next iteration reads the strokes again. [Paint is shuffled](../letters.py#L39-L44).

### A failure that changed the measurement

Painting the speaker disks to match the shells broke the [previous dark-spot reference](../next/policy.py#L43-L52). The stem sample could be empty, producing a nonfinite target. A coding agent used [development pairs](history/README.md#earbuds-and-the-missing-dark-spot) to revise the program before freezing it.

[Lines 43–51](policy.py#L43-L51) fill the outer contour and rotate its pixels into local coordinates. The centroid identifies the broad end. The stem’s lateral offset gives the side `s = ±1`. Why command `18·s` mm? The [stem](../earbuds.py#L15-L38) sits 3.3 mm off centre and the [well](../earbuds.py#L41-L54) lies 21.3 mm from the case midpoint. The wrist roll points the stem down while preserving that offset. The algorithm still needs distinct bright silhouettes and dark sockets.

## 中文

### 看程序下一次何时拍照

[第 1–26 行](policy.py#L1-L26)用复数 `p = x + iy` 表示桌面位置，单位为毫米。图像行号向下增大，`xy` 因此反转纵轴，再按每毫米两个像素换算。局部偏移乘上 `R(a)`，就能得到它在桌面坐标系中的方向。`grab` 依次发出接近、下降、闭合和抬升四个目标。

首帧先按饱和度分割。如果右上方手腕附近出现彩色像素，夹爪移开再拍。形态学闭运算后，`F` 保存面积足够大的外轮廓。**按顺序取第一个满足的条件。**

| 判断条件 | 动作 | 下次观测 |
| --- | --- | --- |
| 没有大块高饱和度轮廓 | [放耳机](policy.py#L28-L58) | 每次尝试放入后重拍。盖盖仍用最初测得的槽位坐标系。 |
| 任一外接矩形有边长超过 190 像素 | [插笔](policy.py#L60-L76) | 两次插入之间重拍。笔的两端均可朝上。 |
| 只剩一个轮廓 | [转魔方](policy.py#L78-L96) | 转动期间不再拍照。后爪夹住底部，上爪转动 90°。 |
| 其他情况 | [排字母](policy.py#L98-L150) | 每次搬完重拍。常规摆放和受推后的恢复共用同一循环。 |

### 偏心抓取，字母中心为何仍能对准

[第 98–123 行](policy.py#L98-L123)用桌面可见的细线估计相机偏移。线上各点减去均值后取复数平方，沿线相反的方向就会重合。对平方的均值取相角再减半，便得到线的轴向。程序先在原图上采样笔画，再校正位姿。目标位置固定。

[第 124–140 行](policy.py#L124-L140)优先选落点附近较空的字母，再选搬运距离短的。以 E、P、A 为例，抓点是 `p + x·R(a)`，其中 `x = −12 mm`。夹爪从 `a + u` 转到 `u`，带着字母转过 `−a`。若没有滑移，字母中心相对夹爪的偏移就变成 `−x`。所以把夹爪送到 `q + x`，字母中心正好落在 `q`。用邻近物体中心估计净空，仍可能碰到笔画。若多个轮廓连在一起，[第 141–150 行](policy.py#L141-L150)先按色相分开，下一轮再读笔画。[颜色会随机打乱](../letters.py#L39-L44)。

### 一次失败怎样改变测量方式

把声孔涂成外壳色后，[旧程序](../next/policy.py#L43-L52)找错暗点，截取的耳机柄区域可能为空，求均值便会产生无效目标。编程智能体根据[开发样本](history/README.md#earbuds-and-the-missing-dark-spot)改写测量方法，随后冻结程序。

[第 43–51 行](policy.py#L43-L51)填满外轮廓，把像素转到耳机自身坐标系。质心指向宽端，细柄的左右偏向决定 `s = ±1`。为何指令是 `18·s` 毫米？[耳机柄](../earbuds.py#L15-L38)横向偏心 3.3 毫米，[槽中心](../earbuds.py#L41-L54)离盒子中点 21.3 毫米。手腕翻转时细柄朝下，横向偏移保留。这个判断仍依赖分离的亮色外壳和可见的暗槽。

## Replay and interface · 复核与接口

Compare `000/shell/00.png` and `000/record.json` in the [original](../analysis/cue/evidence/frames.zip) and [revisit](../analysis/cue/revisit/frames.zip) archives. The earlier controller’s first target was rejected. From the repository root, use the [pinned dependencies](../requirements.txt) to replay both programs on these known cases.

查看两份压缩包中的上述文件，可对照旧程序的首条指令为何被拒。在仓库根目录运行以下命令，即可用存档图像重放两个程序。这是对已知案例的回归检查。

~~~sh
python -B tools/five/frontier/revisit.py verify --out five/analysis/cue/revisit --pixels
~~~

[`see()`](../ISOLATION.md#entry-point) returns RGB. [`move(arm,x,y,z,yaw,gap,seconds,roll)`](../robot.py#L101-L124) targets the midpoint between pads and their full gap in metres, with angles in radians. The 4,740 bytes cover the Python source including imports and comments. CPython, NumPy, OpenCV, MuJoCo, rendering, finite-force servos and judges are external.

策略只接收 RGB。动作指定两指接触垫的中点、完整开度、转角和时长，单位为米、弧度和秒。4,740 字节包含导入语句与注释，解释器、NumPy、OpenCV、MuJoCo、渲染、有限力伺服和裁判另计。
