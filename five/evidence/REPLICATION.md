# Why there are two camera intervention archives

The primary 50,000 trials never use the code in this note. These additional experiments use 320 other layouts, the same 64 per task in both attempts. There is no performance threshold for the camera interventions.

## First attempt rejected

The [registered checker](../stress.py) requires bit-identical starting photographs across seven conditions and the exact preceding photo for the wrong-image condition. In the [original batch](stress-original) the first check failed on 20 of 320 layouts. In 11 of 320 cases a new rendering of the previous layout differed from its original. The checker correctly rejected the run. We retained all 2,240 rows, including their hashes and pass flags. The [diagnostic](stress-original/diagnostic.json) lists both sets of discrepancies. The original batch has no paired score.

Repeating a camera render without stepping physics can change a handful of color values on this machine. Even a one-level difference between two 8-bit channels changes the digest. We have only the recorded digests from the first attempt, so a later probe cannot reconstruct the actual pixel differences for those rows.

## Revised capture method

After the failed pairing check, we [captured one photograph per layout](../../tools/five/capture_once.py) in a separate step before replaying the policy. The [index](stress/openings.json) and [320 lossless PNGs](stress/openings.zip) preserve those inputs. Each is rendered once after 120 ms of settling. The index digest is `ff9e30852c242c55c0e29dd3948ba2f769e58b0003c4115c4cce10f9be515cf0`.

On each of the same seven conditions, the camera matches the settled scene against the index and returns an independent copy of that image. The previous-layout control uses its predecessor's actual stored image, wrapping within each task. The original transformations are applied to the photos. Subsequent camera requests still render the moving simulation. That later rasterization can vary. The policy receives only RGB buffers and the robot starts from scratch in each episode.

This is a post-registration change to the secondary experiment. The program, engine, judges, conditions, seed schedule, acceptance checks and primary procedure are unchanged. Neither secondary batch contributes to the primary score.

## What changed with the camera

[![Fresh, frozen and shifted observations for the same layouts](../../docs/five-camera.png)](https://make-it-miss.togetherconsider.workers.dev/five/?ablation=1)

The [replication](stress/summary.json) passed the pairing checks on all 2,240 rows. Each entry is the number of successes out of **64 shifted layouts**. The conditions run in separate episodes from the same start for each layout.

| Task | Fresh RGB | Blank | Previous layout | First frame repeated | Decals | Dimmer | Miscalibrated |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Arrange JEPA | 64 | 0 | 0 | 0 | 64 | 64 | 49 |
| Recover JEPA | 64 | 0 | 0 | 0 | 64 | 64 | 29 |
| Quarter turn | 64 | 0 | 0 | 64 | 64 | 64 | 64 |
| Two markers | 64 | 0 | 0 | 0 | 64 | 64 | 64 |
| Earbuds | 64 | 0 | 0 | 0 | 64 | 64 | 63 |
| **Total out of 320** | **320** | **0** | **0** | **64** | **320** | **320** | **269** |

The cube controller requests a single frame. Repeating it has no effect. In the other four tasks, a perfectly accurate opening view alone yields zero successes in 256 trials with this program. Even a live feed can fail when the calibration is wrong. Rotating the image by ±0.6° and translating it by 3 mm in a random direction drops recovery from 64 successes to 29. This deliberately exceeds the camera changes in the primary protocol. Decals affect only flat gray background. Dimming multiplies all channels by 0.78.

[Replay the first recovery pair](https://make-it-miss.togetherconsider.workers.dev/five/?ablation=1) or inspect [the two trace receipts](../../public/five/camera/comparison.json). On layout `5283965983848285` the opening image is identical. With fresh RGB the policy issued 55 commands, requested seven views and recovered A and P. With the opening frame repeated it issued 91 commands, requested 11 views and failed. Only A triggered a push in that episode. The trigger depends on deposit events, so changing the controller's observations can also change the number and timing of pushes. Both re-renderings matched their archived records.

## Render diagnostic

A [separate probe](../../tools/five/renderer_probe.py) rebuilt each affected layout eight times. Each time it captured four images without advancing physics. In [the recorded probe](renderer-probe.json) the world-state digests were stable. Repeated captures produced different pixels on 19 of 20 layouts. Relative to each layout's first probe image, at most 60 of 798,720 pixels changed and the largest channel difference was one level. These bounds apply to the new measurements only.

## Commands from the repository root

```sh
python -B tools/five/archive_stress.py verify
python -B five/stress.py verify --out five/evidence/stress --primary five/evidence/primary
python -B tools/five/capture_once.py verify --out five/evidence/stress --primary five/evidence/primary
```

The first command verifies the original rejected batch. The second uses the registered checks on the replication. The third also decodes the PNGs, checks the image manifest and matches every recorded opening and preceding image against it. To repeat the experiment independently, use a new directory for the two commands below.

```sh
python -B tools/five/capture_once.py capture --out five/runs/replication --primary five/evidence/primary
python -B tools/five/capture_once.py run --out five/runs/replication --primary five/evidence/primary
```

On Windows the system occasionally held an older output file open during a checkpoint rename. The [resume helper](../../tools/five/resume.py) accepts a pending snapshot only when it extends the old bytes by exactly one row with the correct index, seed, policy and checksums. It completes the pending rename and invokes the unmodified evaluation command. It never picks an outcome or changes a row.
