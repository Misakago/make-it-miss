# Supplementary tests for one frozen RGB program

These four cells test two specific changes on fresh layouts. Their results stay separate from the five-task primary score. Every cell uses the same program and apparatus as the third registration. The control interface, judges, simulation budget, development-ID exclusion and isolated worker stay unchanged.

四组各 1,000 局，单独报告，不计入五项主成绩。使用第三轮冻结的同一份策略、裁判与隔离执行器。第一项将两次推力的前向角范围扩到 ±60°，第二项把两个声孔的颜色改为对应外壳色。每项分别测试常规与偏移开局。种子取自第三轮同一公开随机数的独立序列，排除历次主测、相机及专项探针开局。每局计入，错误与超时按失败处理。每组前两局和全部失败局保留原始图像及指令。不能从单份新策略的结果推断其相对于旧策略的因果提升。

| Cell, in draw order | Start distribution | Only intentional change | Trials |
| --- | --- | --- | ---: |
| shoves-standard | Standard | Wider pushes | 1,000 |
| shoves-ood | Shifted | Wider pushes | 1,000 |
| earbuds-standard | Standard | Shell-colored speaker disks | 1,000 |
| earbuds-ood | Shifted | Shell-colored speaker disks | 1,000 |

[Wider pushes](../repair/transfer.py) remap each planned direction around negative Y from ±0.27 radians to ±π/3, preserving its angular quantile. Acceleration magnitude, delay, offset, trigger and duration are untouched. Log both planned vectors and the judge's actual displacement records. A failed attempt need not trigger both pulses.

[Shell color](../repair/cue.py) changes only the two speaker disks to the RGBA of their respective shells before observation. The solid mirrored stems, disk geometry, case wells and physics stay intact. Original and modified color-table hashes are logged. The worker still gets native RGB.

Neither intervention selects trials by outcome. Report successes, denominator and rate separately for each cell. Count errors and timeouts as failures. Include all missing attempts in an incomplete-run notice until the entire draw is recorded. There is no success threshold, pooled primary result or paired estimate against an earlier revision. Rounded-log diagnostics never change a score.

## Registration and draw

Run from the repository root with the [pinned native stack](../../../five/requirements.txt). The tool resolves its imports from its own location. CLI paths are relative to the caller. Place the candidate beside its matching third registration as policy.py. Before the registered pulse, run and publish the following plan together with the script, this document, registration and policy.

~~~sh
python -B tools/five/frontier/stressors.py plan --registration five/frontier/registration.json --out five/frontier/stress.json
~~~

The plan binds the registration, candidate bytes, unchanged source files, helper scripts, method, draw and sample counts. The sample IDs are determined only after the public random pulse. Supply two local JSON responses from the same drand chain. Use the pulse specified by the third registration and the [earbud study pulse](../../../five/analysis/cue/protocol.md) at round 6,774,056. The offline tool checks round numbers and the hash of the supplied signature bytes. Independently compare both randomness fields against the public service. The tool does not authenticate signatures or contact a network.

Take the first 53 big-endian bits of each SHA-256 digest, starting the counter at zero.

~~~python
b'five-frontier-stress-v1/' + bytes.fromhex(randomness) + counter.to_bytes(8, 'big')
~~~

Skip values below 1,000,000, repeats, the three primary and paired camera schedules, the earlier 320-pair wider-push draw and the 128-pair speaker-disk draw. The script reconstructs these exclusions from public randomness and the existing algorithms. Keep the first 4,000 remaining IDs and partition by table order. Within each cell, indices are zero-based. No pilot seed, private work directory or prior trial result is needed.

## Run, resume and score

Replace the two beacon paths with the downloaded JSON files. Use a fresh checkpoint directory. The prepare step copies the locked source, registration and draw receipts for subsequent offline checks.

~~~sh
python -B tools/five/frontier/stressors.py prepare --plan five/frontier/stress.json --beacon third.json --cue-beacon cue.json --out five/runs/frontier-extra
python -B tools/five/frontier/stressors.py run --out five/runs/frontier-extra --jobs 2
python -B tools/five/frontier/stressors.py score --out five/runs/frontier-extra --archive five/frontier/evidence/extra
python -B tools/five/frontier/stressors.py verify --out five/frontier/evidence/extra --pixels
~~~

Choose 1–3 jobs. One evaluator owns the output lock. It schedules missing indices in their fixed order and commits finished rows as independent ZIPs. Completion order may differ. Ctrl+C drains active trials. Repeat the same run command to resume. Existing records and pending complete writes are checked first. A corrupt checkpoint or conflicting write halts the process. Preserve the files for inspection. A hard interruption before a durable write may leave an unrecorded trial, which must be disclosed. Scoring requires a complete set and a fresh archive directory. Without --archive the default is archive under the work directory.

## Evidence and replay

Each gzip log has one canonical JSON row per seed in index order, with the original judge fields, status, errors, counters, commands and RGB stream digests, plus a hash of timestamps and all body poses in R5V1 layout. The trajectory observer uses the native host's 100 Hz callbacks and segment boundaries. It records the opening and excludes duplicate timestamps.

The first two trials per cell and every failure include the full chronological event log. The ZIP contains these records and every delivered lossless PNG. Each S event has simulation time in seconds and the raw RGB SHA-256. Each M event has time, arm, x, y, z, yaw, complete jaw opening, requested duration and roll in SI units. The stored transcript covers commands that reached the host, including a rejected command. A program can fail before issuing any valid motion.

Verification checks the schedule, records, stored PNGs, stream hashes and summary. With --pixels it runs the isolated program on all retained inputs. A recorded refusal is reintroduced at the callback boundary. A timeout, host fault or library difference need not repeat. Report mismatches and retain the original outcomes. To pin a published archive, add --expect-summary followed by its independent SHA-256.

~~~sh
python -B tools/five/frontier/stressors.py replay --out five/frontier/evidence/extra --cell shoves-standard --index 0
python -B tools/five/frontier/stressors.py replay --out five/frontier/evidence/extra --cell earbuds-ood --index 1 --r5z trial.r5z
~~~

The first command replays a retained transcript without MuJoCo. Adding --r5z reruns the native physics from its seed with those recorded camera inputs. The export requires the entire record and sampled pose digest to agree. It never substitutes a new result. A host that failed before world creation has no poses to export. A different CPU or library may change the pose digest even if a score matches.

首次使用 plan 登记，随机数公开后用 prepare 生成新的工作目录。用 run 启动或续跑，Ctrl+C 会等待当前正在执行的局结束。全部完成后用 score 生成独立归档，verify --pixels 从原始图像重演。replay 的索引从 0 开始，指定 --r5z 才会重跑原生物理。只有逐条记录与姿态摘要均相同才导出轨迹。硬件、库版本和超时均可能影响复现，原结果始终保留。

## Development smoke test

Use --pilot on plan with the already published five/next/registration.json and its adjacent program. Supply that same --registration to prepare if the plan is elsewhere, without either beacon. Each standard cell gets IDs 0–3 and each shifted cell gets IDs 4–7. This tests the harness with the earlier program. The pilot flag is permanent. The optional run argument --pilot-limit 3 pauses after three new checkpoints to exercise resume. It is rejected for public draws.
