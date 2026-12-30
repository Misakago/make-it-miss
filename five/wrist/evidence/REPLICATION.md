# Checking the fourth draw

The [registration](../registration.json) records a [controller](../policy.py)
of 4,796 bytes and thirteen unchanged files. Independently compare the
registration digest with its pre-draw publication and the randomness with
[drand round 6,774,356](https://api.drand.sh/8990e7a9aaed2ffed73dbd7092123d6f289930540d7651336225dc172e51b2ce/public/6774356). The verifier checks those supplied
values and the SHA-256 of the archived signature bytes. It does not authenticate
signatures. From the repository root use the [locked environment](../../requirements.txt).

~~~sh
python -B tools/five/wrist/seal.py verify --registration-sha256 aeb2e4aff3afc95486c6d36cd2d9c713f5dbb3d41050166ea927d8520ac1761a --pulse 45d2983eb1f392269e980d565672c14f53d8cf5927d14684e7ede36bd5b391e7
~~~

Use the optional --expect-manifest flag to pin [SHA256SUMS](SHA256SUMS) to an
independently published hash. The supplementary [camera comparison](../paired/) has its own verifier
and is outside this manifest. All checks run offline without a simulation or
controller execution.

## What the records show

* The [primary logs](primary/summary.json) contain 50,000 passes in
  50,000 episodes. The criterion is strictly over 99% observed in
  every cell of 5,000. Failures and errors count. Each gzip stores one JSON
  row per zero-based index. The [audit](check.json) checks order, IDs, source
  hashes, measured pass fields, counts and descriptive Wilson intervals.
  One-sided Clopper–Pearson lower bounds are additional diagnostics, with
  Bonferroni alpha 0.005 per cell for 95% simultaneous coverage under binomial
  sampling. Logged values cannot reconstruct unrecorded physics.
* The [camera study](stress/summary.json) uses 320 other layouts.
  One [base frame per layout](stress/openings.zip) precedes the seven interventions.
  The checker rebuilds 2,240 first frames and
  960 complete single-view or repeated-image
  streams. Other later views are represented by digests.
* [Re-rendering](recheck.json) covers every 500th index in each cell plus all
  failures. Of 100 trials, 100 agreed on
  outcome and 94 agreed on every recorded result field.
  The [capture archive](recheck.zip) stores 10 new
  traces. RGB, command and event digests are rebuilt from these PNGs and
  commands. The terminal image is observer-only.

The checker reconstructs the three earlier primary and camera draws, 320 wider
push pairs, 128 earbud pairs and 4,000 extra starts from the public pulses.
It cross-checks the last group against the [archived IDs](../../frontier/evidence/extra/seed.json).
The fourth primary and camera schedules share none of their 50,320 IDs
with those 155,408 earlier layouts. No earlier outcome enters this check.
Only the primary rows enter the registered five-task score. Independent starts
preclude a paired comparison of successive primary totals.

## Registered checks

To run the original checks against this copy, build the rig in a fresh checkout.

~~~sh
python -B tools/five/wrist/assemble.py --expect-registration aeb2e4aff3afc95486c6d36cd2d9c713f5dbb3d41050166ea927d8520ac1761a
python -B five/runs/wrist-rig/five/beacon.py verify --out five/wrist/evidence/primary
python -B five/runs/wrist-rig/five/verify.py --out five/wrist/evidence/primary
python -B five/runs/wrist-rig/tools/five/capture_once.py verify --out five/wrist/evidence/stress --primary five/wrist/evidence/primary
~~~

To separately re-execute the controller from a capture, extract recheck.zip
under five/runs/pixels and run the following from the repository root.

~~~sh
python -B five/runs/wrist-rig/five/replay.py --pixels five/runs/pixels/shoves-standard-0000
~~~
