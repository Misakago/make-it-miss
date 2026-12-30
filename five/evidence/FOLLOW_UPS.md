# Follow-up checks

The [registered test](../registration.json) has a single success rule. Each of ten groups of 5,000 trials must exceed 99% observed success. The following checks supplement the primary record. They cannot change which runs count or what constitutes success. We specified the samples below while the original evaluation was still running, after seeing some completed groups. These are exploratory checks.

## Findings on the first frozen controller

The [sampling plan and analysis scripts](https://github.com/Misakago/make-it-miss/commit/145e29680894f694c9e76060d926e9c8f702d554) were published before the primary archive was sealed.

| Matched recovery trials | First program | First repair | Fixed | Lost |
| --- | ---: | ---: | ---: | ---: |
| Historical development logs | 0/32 | 31/32 | 31 | 0 |
| Same 32 starts, frozen apparatus | 0/32 | 31/32 | 31 | 0 |
| 128 other starts, frozen apparatus | 0/128 | 126/128 | 126 | 0 |

In [all 160 new pairs](first-patch.json), the two versions agreed on the opening image, first 32 commands, physical state at that point, applied wrenches, push times and displacements. These are outcomes for the two early versions. The 4,050-byte policy came later.

On [200 independently instrumented replays](pulses.json), all 400 forces lasted 40 ms and started after release. The shortest interval clear of the gripper was 304 ms. No arm contacted the displaced letter during a pulse or between the pulse and the measurement. The smallest horizontal displacement measured from actual force onset was 37.86 mm. All 400 subsequent re-grasps met the independent lift check. All 200 scores and command digests matched. The input RGB digests matched in 177 of the 200 runs.

The [101-row replay check](recheck.json) includes the only miss. All 101 outcomes and command digests matched. In 91 cases every measured field matched. The other ten differed in the image digest and the combined transcript digest. On the newly captured frames alone, the isolated policy reproduced all 101 command streams. The [downloadable examples](https://github.com/Misakago/make-it-miss/releases/download/v2.0.0/native-traces.zip) include a new rendering of the failure, `shoves-standard-1371`.

## Can the first repair survive another set of starts?

[The first program](../history/01_once.py) works from one view. [Its successor](../history/02_rescan.py) retracts the gripper, looks again, checks which letters have moved, and tries to correct them. We compare three sets of results.

* Use all 32 original development records for recovery, with IDs 0 through 15 in each condition. Corresponding IDs share some variation across conditions. The two historical logs contain rounded push records.
* Repeat both versions on the final apparatus at those same 32 development starts.
* Test **the two historical versions** on rows 0–63 in each of the two primary recovery archives. These 128 starts have already been used to evaluate the final policy. They are new to the early programs.

On the final apparatus, render the settled opening just once and give each controller a copy. Compute new images if requested later. Check each initial state, both actual forces and their timing, the displaced pieces, the full command prefix and the state at command 32. Count every mismatch. This tests the complete edit including the added movement and time. The [camera intervention study](REPLICATION.md) holds the final policy fixed to isolate the effect of stale observations.

## Are the fingers still touching when a push starts?

Take rows 0, 50, …, 4950 of **each** recovery group. In each of these 200 fresh simulations, record all robot contacts with the affected piece at every 2 ms step. Measure displacement from the onset of the external force to the logging tick. The registered judge instead starts at an earlier low placement trigger and rounds its log to hundredths of a millimetre. Keep both measurements. Independently check for a subsequent two-pad lift at 100 Hz and compare against the judge's renewed credit.

## Can we replay the actions from the images alone?

Take indices 0, 500, …, 4500 of every group and all other recorded failures. Rebuild each scene, run the untouched program in a separate process and compare to the recorded fields. Then feed the program only these newly captured RGB frames and verify the sequence of motor commands. The primary logs store hashes and measurements. A new rendering can differ from the original. The published PNG examples in the supplementary archive are from the new rendering.

## Commands

Run from the repository root using the [pinned native stack](../requirements.txt). For the three re-executions, use new output paths.

```sh
python -B tools/five/first_patch.py --primary five/evidence/primary --json five/runs/comparison.json
python -B tools/five/pulse_audit.py --primary five/evidence/primary --step 50 --json five/runs/forces.json
python -B tools/five/recheck.py --primary five/evidence/primary --out five/runs/fresh-check
```

[The independent log checker](../../tools/five/crosscheck.py) uses the Python standard library. It verifies the source manifest, seed order, row digests, counts and recorded physical constraints. It cannot infer contact history from rounded measurements alone. Its one-sided Clopper–Pearson bounds assume binomial sampling. A Bonferroni correction uses 0.005 per group to give at least 95% simultaneous coverage under that assumption. No confidence bound is used as a stopping rule.
