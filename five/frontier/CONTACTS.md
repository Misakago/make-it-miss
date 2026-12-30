# Were the fingers out of the way?

Before [round 6,774,146](https://api.drand.sh/8990e7a9aaed2ffed73dbd7092123d6f289930540d7651336225dc172e51b2ce/public/6774146), we specify a supplemental physical check for the third program. The existing [registered tasks](registration.json) and [selection for the film](SELECTION.md) stand.

**Why do another check?** The recovery judge arms a delayed force when a previously lifted letter is low enough near its goal. Its high-lift flag cannot exclude a finger still touching a letter this low. The recorded distance begins at the low placement, earlier than force onset. Neither property proves an actual push happened free of the gripper. The [first-sample audit](../evidence/FOLLOW_UPS.md#are-the-fingers-still-touching-when-a-push-starts) only describes the first controller.

## Selection and measurements

After sealing the third primary archive, re-simulate **all 10,000 recovery trials** (both standard and shifted starts, including failures) with the same 4,740-byte controller. Use a fresh native RGB camera and the read-only [monitor](https://github.com/Misakago/make-it-miss/blob/9b6485bdd100982ba7b9d05c27e6cce05d2014c9/tools/five/pulse_audit.py) from the first check. SHA-256 of that file is `a07413bdcef416a9919747378c83a4bd4127c2b3c3e1395f0626795e705e85cc`.

1. Detect the letters subject to nonzero external force. Check for two distinct targets and 40 ms per pulse. Count any recorded step of contact with either arm at 2 ms resolution, even if the contact force is zero. Measure the interval between last contact and force onset. Check for contact during the pulse and between pulse end and measurement.
2. Measure unrounded horizontal travel from actual force onset to the logging tick. Compare it to 20 mm and retain the original judge's value as well. This does not isolate the contribution of external force from momentum and other contacts.
3. Independently count renewed two-pad lifts after the logging tick. Require the center above 31 mm and contact force above 0.0005 N per pad on the target for at least 50 ms at the 100 Hz observations. Keep the judge's renewed lift flag separately.
4. Compare outcomes, scores, commands, RGB and combined transcript hashes with the original rows. Count all discrepancies. Publish the per-trial measurements and separate totals. Reuse completed records across interruptions. Do not pick alternative renders.

The camera can rerender slightly differently. These are measurements of new simulations. They cannot recover observations that were never stored in the primary records and cannot add to or revise any score.

## 如何确认推力生效时夹爪已经撤开

原裁判在字母放低到目标附近时安排延迟施力。这个触发条件本身不能证明手指已经松开，原记录的位移也从触发时开始计算。我们在第三次抽签前约定，封存主测后，对两组共 10,000 局推移恢复任务逐一重新仿真，包括失败局。沿用首轮物理复查程序，每 2 毫秒检查双手接触，记录真实施力时长、从施力开始到记录时的未取整水平位移，并独立核实之后的双指抬升。公开与原始记录的差异。复查只描述这批重跑，不改分。
