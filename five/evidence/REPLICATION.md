# Why there are two camera intervention archives

The primary 50,000 trials never use the code in this note. These additional experiments use 320 other layouts, the same 64 per task in both attempts. There is no performance threshold for the camera interventions.

## First attempt rejected

The [registered checker](../stress.py) requires bit-identical starting photographs across seven conditions and the exact preceding photo for the wrong-image condition. In the [original batch](stress-original) the first check failed on 20 of 320 layouts. In 11 of 320 cases a new rendering of the previous layout differed from its original. The checker correctly rejected the run. We retained all 2,240 rows, including their hashes and pass flags. The [diagnostic](stress-original/diagnostic.json) lists both sets of discrepancies. The original batch has no paired score.

Repeating a camera render without stepping physics can change a handful of color values on this machine. Even a one-level difference between two 8-bit channels changes the digest. We have only the recorded digests from the first attempt, so a later probe cannot reconstruct the actual pixel differences for those rows.

## Revised capture method

After the failed pairing check, we [captured one photograph per layout](../../tools/five/capture_once.py) in a separate step before replaying the policy. The [index](stress/openings.json) and [320 lossless PNGs](stress/openings.zip) preserve those inputs. Each is rendered once after 120 ms of settling. The index digest is `ff9e30852c242c55c0e29dd3948ba2f769e58b0003c4115c4cce10f9be515cf0`.

On each of the same seven conditions, the camera matches the settled scene against the index and returns an independent copy of that image. The previous-layout control uses its predecessor's actual stored image, wrapping within each task. The original transformations are applied to the photos. Subsequent camera requests still render the moving simulation. That later rasterization can vary. The policy receives only RGB buffers and the robot starts from scratch in each episode.

This is a post-registration change to the secondary experiment. The program, engine, judges, conditions, seed schedule, acceptance checks and primary procedure are unchanged. Neither secondary batch contributes to the primary score.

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
