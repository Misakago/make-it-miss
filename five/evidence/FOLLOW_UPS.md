# Follow-up checks

The [registered test](../registration.json) has a single success rule. Each of ten groups of 5,000 trials must exceed 99% observed success. The following checks supplement the primary record. They cannot change which runs count or what constitutes success. We specified the samples below while the original evaluation was still running, after seeing some completed groups. These are exploratory checks.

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
