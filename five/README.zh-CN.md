# 一份程序，五项纯 RGB 机械操作任务

## 三轮独立盲测

每轮都在公开随机数产生前发布策略和评测规则。五项任务各有常规、额外起始位扰动两种开局，每组 5,000 局。所有组共用同一份冻结程序，独立要求超过 99%。各轮开局不同，不能用总分之差衡量一次改写的作用。

| 版本 | 主测通过数 | 十组最低成功率 | Codex 根据失败做的修改 |
| --- | ---: | ---: | --- |
| [4,050 字节](policy.py) | [49,999 / 50,000](https://make-it-miss.togetherconsider.workers.dev/five/?v=1&lang=zh-CN&results=1) | 99.98% | [每次放下字母后重新观察](history/) |
| [4,405 字节](next/) | [49,999 / 50,000](https://make-it-miss.togetherconsider.workers.dev/five/?v=2&lang=zh-CN&results=1) | 99.98% | [按色相拆开相贴的笔画](https://make-it-miss.togetherconsider.workers.dev/five/miss/?lang=zh-CN) |
| [4,740 字节](frontier/) | [50,000 / 50,000](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&lang=zh-CN&results=1) | 100.00% | [从轮廓辨别耳机](https://make-it-miss.togetherconsider.workers.dev/five/dots/?lang=zh-CN)，优先选择较空的落点，用可见细线校准画面 |

[预先选定的五个开局](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&lang=zh-CN&take=1&task=cube) · [自己选推力方向](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&lang=zh-CN&task=shoves&mode=shifted&seed=41783&push=45%2C-60) · [三轮完整离线核验包](https://github.com/Misakago/make-it-miss/releases/download/v3.0.0/three-draws-audit.zip)

第三版[另测 4,000 局](frontier/SUPPLEMENT.md)，加宽推力方向或把耳机声孔涂白的两项测试全部通过。另一组[相机校准对照](frontier/evidence/stress/summary.json)中，画面额外平移 3 毫米并旋转 ±0.6° 后，魔方失手 4 次，耳机失手 3 次。这些结果与主测、已知样本回归分开计算。

## 第一轮的 4,050 字节策略

[读完整策略](policy.py) · [开发记录与失败复现](history/README.md) · [预登记文件](registration.json) · [英文技术说明](README.md)

这项实验回应 [Jiayi Weng 的机械臂挑战](https://x.com/Trinkle23897/status/2137792253796175998)及[追加的初始位置扰动检查](https://x.com/Trinkle23897/status/2138156935421755597)。任务来自 [RoboParty 的 INTACT-Zero 演示](https://roboparty.github.io/INTACT-Zero/)。我们从演示识别任务，自建 MuJoCo 场景、双夹爪和裁判。没有用示教轨迹训练，也没有调用在线模型。结果仅适用于这套仿真，尚无真机验证和原作者认证。

## 第一轮正式结果

[在线体验](https://make-it-miss.togetherconsider.workers.dev/five/?lang=zh-CN) · [对比第一轮改写](https://make-it-miss.togetherconsider.workers.dev/five/?lang=zh-CN&learn=1) · [逐局查证](https://make-it-miss.togetherconsider.workers.dev/five/?lang=zh-CN&results=1) · [下载完整评测包](https://github.com/Misakago/make-it-miss/releases/download/v2.0.0/five-audit.zip)

同一份程序，**49,999 / 50,000** 局成功。十组分别计分，最低一组为 **99.98%**。点击数字可核验对应的 5,000 条原始记录。

| 任务 | 常规 | 额外起始位扰动 |
| --- | ---: | ---: |
| 排列 JEPA | [5,000 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?results=1&cell=letters-standard&lang=zh-CN) · 100.00% | [5,000 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?results=1&cell=letters-ood&lang=zh-CN) · 100.00% |
| 双手转魔方 | [5,000 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?results=1&cell=cube-standard&lang=zh-CN) · 100.00% | [5,000 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?results=1&cell=cube-ood&lang=zh-CN) · 100.00% |
| 双笔竖插 | [5,000 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?results=1&cell=pens-standard&lang=zh-CN) · 100.00% | [5,000 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?results=1&cell=pens-ood&lang=zh-CN) · 100.00% |
| 耳机入盒、合盖 | [5,000 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?results=1&cell=earbuds-standard&lang=zh-CN) · 100.00% | [5,000 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?results=1&cell=earbuds-ood&lang=zh-CN) · 100.00% |
| 两次推乱后复位 | [4,999 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?results=1&cell=shoves-standard&lang=zh-CN) · 99.98% | [5,000 / 5,000](https://make-it-miss.togetherconsider.workers.dev/five/?results=1&cell=shoves-ood&lang=zh-CN) · 100.00% |

所有失手都保留在档案中，可直接查看 [shoves-standard #1372](https://make-it-miss.togetherconsider.workers.dev/five/?results=1&cell=shoves-standard&trial=1372&lang=zh-CN)。网站局号从 1 开始，程序索引从 0 开始。使用不同的设备和渲染器重跑时，轨迹可能出现差异。

2026 年 12 月 30 日 15:54:26 UTC [公开登记](https://github.com/Misakago/make-it-miss/releases/tag/five-prereg-1)，16:00 UTC 使用 drand 第 6773846 轮随机数确定布局。登记的 14 份文件保持不变。[各组统计与区间](evidence/primary/summary.json)和[独立核算](evidence/check.json)可以下载。按二项抽样模型做补充检验，Bonferroni 校正后的十组单侧 95% 同时置信下界中，最低值至少为 **99.851%**。正式判定只使用实测成功率。

**如果一直给程序看首帧，会发生什么？** [同步看两个夹爪的动作](https://make-it-miss.togetherconsider.workers.dev/five/?lang=zh-CN&ablation=1)。另取 320 个布局，正常取图全部通过。重复首帧后，仅魔方 64 局仍能完成，其余四项 0/256。把画面平移 3 毫米并旋转 ±0.6°，推乱复位降至 29/64。第一次相机对照因初始像素不完全一致而未通过配对校验。我们保留全部记录，改为预先采集每局首帧，再对同一批布局完整重测。[两次对照的区别与原始记录](evidence/REPLICATION.md)。这两批均不进入五万局正式成绩。

## 学习发生在哪里

开发时，Coding Agent 读取失败图像、动作和接触日志，直接修改控制程序，再用失败样本回归。第一版只看开局，32 局普通摆字全过，32 局中途推乱全部失败。加入回看后救回 31 局。剩下一局暴露出相邻字母互相干涉，下一轮又改变夹取方向。耳机柄的阴影、遮挡和停放的夹爪也分别触发了程序改写。可以逐版查阅[源文件、完整记录和配对反例](history/README.md)。

这就是这里采用的 [Heuristic Learning](https://trinkle23897.github.io/learning-beyond-gradients/)。正式测试前冻结程序。单局里允许程序重新观察和规划，局与局之间不能改代码或保留记忆。控制回路和开发期学习回路分开记录。

## 策略看见什么

原生评分使用隔离进程。唯一传入的观测是 1040 × 768 的正常光照 RGB 画面。没有任务名、深度、分割、关节状态、物体位姿、奖励或随机种子。唯一输出是给两个夹爪的绝对目标，包括位置、朝向、开度、时长和可选翻转。动作没有返回值。摄像机正交投影，桌面标定已知。程序知道物体类别和 JEPA 的目标行。魔方使用首帧定位，其余任务会重复拍照。

5,000 字节的预算按原始 UTF-8 文件计算，包含注释、换行、标定、视觉、分支、重试与全部抓放动作。通用 NumPy、OpenCV、[电机伺服](robot.py)、相机、物理引擎、外力和裁判在预算外。没有把定位、抓取、吸附、纠偏或自动对齐交给环境。机械装置是有限力的笛卡尔双夹爪，仅魔方要求两手同时使力。

## 五个判据

| 任务 | 成功要求 |
| --- | --- |
| JEPA 排列 | 字母颜色打乱、平面任意角度。每个都必须被两侧夹垫提起，位置误差不超过 5 毫米、偏航不超过 5°，松手后静稳。 |
| 魔方转面 | 双手分别支撑下层和旋转上层，至少 70° 转动发生在四指同时受力时。最终 +90°，误差不超过 3°。模拟单面转动，没有求解整个魔方。 |
| 双笔竖插 | 两支笔起初平躺，分别提离桌面 50 毫米以上，转直后插进同一个可移动、无隔板的笔筒。两支笔接触内底，倾角均低于 15°，释放后同时静稳。 |
| 耳机入盒 | 根据镜像形状和声孔区分左右，插对两个孔，位置误差小于 4 毫米、深度误差小于 1.8 毫米、角度误差小于 9°。盖子首次低于 70° 前，必须出现双耳入座、夹爪脱离接触且盖角大于 80° 的状态。还要有机械手碰盖记录，最后无接触稳定合盖至少 0.35 秒，角度误差小于 3°。盒体在随机位置固定，盖子无驱动。 |
| 摆好后被推乱 | 两个已放好的不同字母各受一次 40 毫秒外力，时机、方向和大小随机。实测位移均须至少 20 毫米，推后清除旧抓取记录，重新抓起并复位。 |

五项各测常规和起始位置额外扰动。第五项在两个分组里都有两次执行中推力。另有夹垫摩擦、光照、相机外参以及特定物体尺寸、质量变化。所有任务逐 2 毫秒检测双臂互撞、碰桌与超过 2 毫米的穿透。每局限 64 张图、96 条指令、45 秒模拟时间，另静置 0.6 秒。超时、运行错误、物理异常计失败。

## 如何核对

公开预登记程序和未来 drand 轮次。十组各 5,000 局，每组至少 4,951 局成功才超过 99%。另用不同种子做 2,240 局相机干预，包括空白画面、错配照片、冻结首帧、贴纸、曝光和标定偏差，单独报告。

使用 CPython 3.12 和 OpenGL，在 `five/` 目录执行以下命令。`replay.py --pixels` 只回放输入照片并核对控制指令，不需要仿真器。显卡和光栅化差异可能影响像素哈希。

```sh
python -m pip install -r requirements.txt
python isolated.py inspect policy.py
python -m unittest discover -v
python bench.py shoves --ood --seed 1 --out runs/one
python replay.py --pixels runs/one
python regression.py --out runs/regression
```

更多复测命令见[英文说明](README.md)。原版投掷实验和本实验各自独立。
