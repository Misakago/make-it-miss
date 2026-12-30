# What did the fingers actually do?

A passing judge is a starting point for inspection. For example, the marker judge checks that the whole marker clears the table while pinched, but a single 100 Hz reading can meet that part of the test. The cube judge accumulates angle over intervals of two-handed contact. Those intervals need not be consecutive. The earbud judge can register lid contact without recording a force.

This supplemental check was specified before [round 6,774,356](https://api.drand.sh/8990e7a9aaed2ffed73dbd7092123d6f289930540d7651336225dc172e51b2ce/public/6774356). It follows the [third program’s check on pushes](../frontier/CONTACTS.md). It cannot alter the registered judges, results or pass thresholds.

## Cohort

Re-execute all 50,000 starts of the fourth primary draw once after sealing it, including failures. Use the same isolated 4,796-byte program, native image renderer, physics, force schedule generator and unmodified judges. No choice among renderings. Save completed rows across restarts. Publish failures and all differences in result, score, commands, RGB and combined trace. A fresh renderer can change inputs, commands and outcomes.

Save the **new** commands using the original little-endian wire format (`<B7d`). Check the command digest against each new trace and compare it with the original. This allows an independent CPU check of physics from issued commands. Such a check alone cannot establish how the program chose a command or what it saw.

## Measurements

Observe the passive contact and state records after every 2 ms physics step. Do not advance physics or call forward dynamics inside the observer. With the registered implicitfast integrator, the contacts and world-space body transforms describe the start of the step. Updated generalized coordinates and velocities describe its end. Use the normal component of the elliptic contact force, strictly above 0.0005 N per pad, with nonpositive distance. Require both pads of the same gripper on the same object simultaneously. For continuous holds, measure elapsed time from the first to last qualifying reading. One reading counts as zero elapsed time.

| Task | Additional observations |
| --- | --- |
| JEPA | Longest continuous two-pad lift of each of the four letter centres above 31 mm. |
| Recovery | The same lifts, plus the [full pulse audit](../frontier/CONTACTS.md) of force-onset displacement, gripper clearance and fresh lift credit. Measure the continuous hold again at 2 ms resolution after the judge logs each displacement. |
| Markers | Longest continuous two-pad hold of each marker with its lowest point above 50 mm, using the judge's geometric bound. Record the final interval of simultaneous positive marker contact with the cup floor with both hands clear. |
| Earbuds | Longest continuous two-pad lift per earbud with its body origin more than 35 mm above its resting reference height. Count positive hand–lid force steps and the final interval of simultaneous positive contact of both earbuds with the dock with both hands clear. |
| Quarter turn | Largest net positive face rotation within one uninterrupted run of four-pad contact with the corresponding layers, measured from the coordinate just before the first qualifying step to the end of the last. Record peak base linear and angular speeds over the last 200 ms. |

Report distributions and the count meeting a 50 ms continuous-hold reference for lifts or a 70° uninterrupted-turn reference for the cube. These are diagnostic comparisons. There is no additional pass gate. The contact records describe these new simulations only. Even an identical command hash does not recover the old internal state.

## 中文

第四轮封存后，用同一份程序和原生相机对所有 50,000 局再做一次仿真。主测成绩保持不变。记录每 2 毫秒的接触所对应的连续双指抬升时长、双手同时夹住魔方的连续转角、笔与杯底和耳机与槽座的受力、合盖时的接触力，以及两次推移和重新抓起的证据。每一局的指令都可与原记录的摘要核对。复测的成败和差异全部保留。只用指令复算物理，无法证明指令是如何产生的。
