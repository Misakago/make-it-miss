# When the camera moves, which controller recovers?

This supplementary study compares the [4,740-byte controller](../../../five/frontier/policy.py) and the [4,796-byte controller](../../../five/wrist/policy.py) under the same extra image misregistration. Earlier calibration failures informed development. The new cases use a separate seed stream. Only the ten cells of each draw's own primary evaluation determine its primary score.

| Fixed input | SHA-256 |
| --- | --- |
| Third policy | `a649648f60dbe798e2dccffb011fae6d6759b9b7ce48a0d8210f6f3d2a2dde66` |
| Fourth policy | `f6e6464eb3730bf1086252ebc736fddfdda9b37aa725dd2d2b900d9f6c88a7e9` |
| Fourth registration | `aeb2e4aff3afc95486c6d36cd2d9c713f5dbb3d41050166ea927d8520ac1761a` |

The shared public source is [drand round 6,774,356](https://api.drand.sh/8990e7a9aaed2ffed73dbd7092123d6f289930540d7651336225dc172e51b2ce/public/6774356), scheduled for **30 December 2026 at 20:15 UTC**.

## Decisions fixed before the fourth draw

* Run **1,000 shifted starts per task** in the registered order of letters, cube, pens, earbuds and recovery after two pushes. Each start has two independent simulations. The target is **at least 991 passes out of 1,000 in each task for the fourth program**. Report the same statistic for the third program. This threshold concerns the observed proportion. The descriptive two-sided Wilson 95% intervals are per task without multiplicity correction.
* Include all assigned attempts. Keep errors, timeouts, zero commands and failures. A shared opening failure counts against both sides. A failure in one simulation cannot drop its partner. Report unmatched observations separately. A missing checkpoint prevents publication. Never substitute another start or the best of multiple renders.
* Within each task report both-pass, neither-pass, gains from failure to pass, losses from pass to failure, and gains minus losses. Keep the indices of changes, each controller's failures and the median simulated command time among rows with a measured duration. The clock excludes the 120 ms initial settle and 600 ms final rest. The comparison is between complete programs. It cannot attribute a difference to any one edit.
* Test both programs with the **same additional drift**. The fourth primary and its separate seven-condition camera experiment cover other starts. This study does not include a clean-camera arm or test an arbitrary camera pose.

### Inputs

The [plan generator](pairs.py) checks both registrations, the common thirteen apparatus files, the original source limit of 5,000 uncompressed UTF-8 bytes, the pinned native environment and the isolated program interface. It binds these instructions, the runner and its helper sources by SHA-256. Publish the resulting [plan](../../../five/wrist/pairs.json) alongside the [registration](../../../five/wrist/registration.json) **before** the scheduled drand round. Verification requires a trusted checkout and independently obtained plan and result digests. Comparing a recorded signature's digest to its randomness field does not authenticate the drand signature. Compare against the public round linked in the registration.

The new stream takes the first 53 bits of SHA-256 over ASCII `five-wrist-pairs-v1/`, the 32 bytes of randomness from that same fourth round, then a big-endian unsigned 64-bit counter starting at zero. Advance on every candidate. Reject duplicates and IDs below 1,000,000. Exclude every primary and seven-condition camera ID from draws 1–4, the 320 transfer starts, 128 earbud pairs and 4,000 extra starts of draw three. The script reconstructs those schedules in dependency order and compares the three supplementary lists with their published receipts. A second implementation checks the new stream. The receipt binds the exclusion set, all primary and camera schedule digests and the full ordered list by task. The script never reads results to choose cases.

### What the two programs see

1. Create a shifted world with the original [host](../../../five/bench.py) and capture its initial rendered RGB exactly once after gravity settling. Record the integration state, physical parameters and visible scene as digests. Record both initial push plans when applicable. Confirm that rendering leaves those fields unchanged.
2. Use the frozen [calibration filter](../../../five/stress.py) for **every** camera read. A generator seeded by the layout selects −0.6° or +0.6° about pixel (519.5, 383.5), then a uniform translation heading over a full turn. Translate by six pixels, equivalent to 3 mm at nominal scale. Apply that fixed affine transform with bilinear interpolation and replicated edges. This image-space intervention adds to the ordinary shifted-world camera, lighting and grip variations.
3. Run `frontier` first at even zero-based indices, `wrist` first at odd indices. Each gets a fresh world derived from the same seed. Check its state and pending forces against the opening before invoking an isolated worker. Both first reads use independent copies of the same transformed photograph. Later reads come from that controller's live state. Different actions can change which letters receive pushes, their timing or whether they trigger. No policy receives a task name, seed, calibration, state, plan, score or information from the other run.
4. Keep [the same five judges](../../../five/README.md#task-and-scoring-contracts), 2 ms integration and collision checks, 45 simulated seconds of control, 30 s policy watchdog, 64 observations and 96 moves. Diagnostics on rounded fields are reported separately and cannot alter the original outcome.

## Reproduce

Run from the repository root with CPython 3.12.16 and [the frozen dependencies](../../../five/requirements.txt). Simulation requires native OpenGL. Each job has one renderer and two isolated policy processes. Use different work directories for independent reruns. The runner has no network step. Supply the canonical public `beacon.json` produced by the fourth primary draw.

The following plan command is for the original registration only. It refuses to write in the final minute before the draw or afterward. Readers start from the published plan.

~~~sh
python -B tools/five/wrist/pairs.py plan --registration five/wrist/registration.json --out five/wrist/pairs.json
~~~

After publication and the scheduled round, replace the uppercase placeholders below. `RANDOMNESS_HEX` is the independently checked randomness of the public round. For an independent rerun supply a fresh `--archive` destination and verify that path instead of writing into published evidence.

~~~sh
python -B tools/five/wrist/pairs.py prepare --plan five/wrist/pairs.json --expect-plan PLAN_SHA256 --beacon BEACON_FILE --pulse RANDOMNESS_HEX --out five/runs/wrist-pairs
python -B tools/five/wrist/pairs.py run --out five/runs/wrist-pairs --jobs 2
python -B tools/five/wrist/pairs.py score --out five/runs/wrist-pairs --archive five/wrist/paired
python -B tools/five/wrist/pairs.py verify --out five/wrist/paired --expect-summary SUMMARY_SHA256
python -B tools/five/wrist/pairs.py verify --out five/wrist/paired --expect-summary SUMMARY_SHA256 --pixels --states
python -B tools/five/wrist/pairs.py replay --out five/wrist/paired --expect-summary SUMMARY_SHA256 --task shoves --index 0
~~~

Press Ctrl+C once to finish active pairs, then repeat `run` to resume. Worker completion order does not control the archive order. Each pair is a single checkpoint. The writer retries transient file access errors and can finish the rename of a fully verified temporary file. A partial or conflicting file stops the run. A hard crash before a checkpoint is written cannot preserve that unfinished pair. Repeating `score` can finish a partially copied archive when the stored bytes agree.

### Reading the evidence

Each task has one gzip table of canonical JSON lines in seed order. Each pair contains the affine matrix, initial state and image digests, execution order and two full rows. A row includes the original outcome, timed observations and commands, plus a digest of the sampled body poses. Times are seconds from control start. Camera events are `[time, "S", shown_sha256, raw_sha256]`. Motion requests are `[time, "M", arm, x, y, z, yaw, gap, seconds, roll]` in SI units. The `refused` field records a rejected host callback. Preserve signed zero when reading the JSON. The original [worker's binary stream](../../../five/ISOLATION.md#audit-and-replay) uses an arm byte and seven little-endian doubles.

For **index 0 in every task and every pair with either side failing**, `captures/TASK-INDEX.zip` retains both runs. It stores the pair row, common raw and transformed opening PNGs, and both versions of each later image, when available. A camera failure can leave no image. The summary binds the five tables, selected ZIPs, protocol and receipt. `SHA256SUMS` lists each file except itself.

* `verify` rebuilds the schedule, checks all timestamps and action digests, rewarps every stored raw frame, rebuilds retained RGB and interleaved transcripts, and recomputes all paired counts. Unretained images and poses have digests only.
* `--pixels` additionally re-executes both isolated controllers on retained input images without rendering. A host callback refusal is injected at the recorded boundary for a prefix check. An error that cannot be reproduced is a reported discrepancy. This check cannot establish physical success.
* `--states` reconstructs all 5,000 settled initial worlds without rendering. `replay` instead runs a selected pair afresh with rendering and compares its entire record. Platform differences can affect images and subsequent actions. Discrepancies do not replace any score.

## Unscored development check

This mode uses only IDs 0 and 1 per task and substitutes the 4,405-byte revision for the future candidate. It takes no beacon, uses one job, has no pass target and cannot write outside the pilot directory. The optional first batch exercises checkpoint recovery.

~~~sh
python -B tools/five/wrist/pairs.py plan --pilot --out .tmp/wrist-pair-dev/pilot.json
python -B tools/five/wrist/pairs.py prepare --plan .tmp/wrist-pair-dev/pilot.json --out .tmp/wrist-pair-dev/work
python -B tools/five/wrist/pairs.py run --out .tmp/wrist-pair-dev/work --jobs 1 --pilot-limit 1
python -B tools/five/wrist/pairs.py run --out .tmp/wrist-pair-dev/work --jobs 1
python -B tools/five/wrist/pairs.py score --out .tmp/wrist-pair-dev/work --archive .tmp/wrist-pair-dev/archive
python -B tools/five/wrist/pairs.py verify --out .tmp/wrist-pair-dev/archive --pixels --states
python -B tools/five/wrist/test_pairs.py -v
~~~
