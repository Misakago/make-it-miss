# Checking the third draw

The [registration](../registration.json) records a [controller](../policy.py)
of 4,740 bytes and thirteen unchanged files. Independently compare the
registration digest with its pre-draw publication and the randomness with
[drand round 6,774,146](https://api.drand.sh/8990e7a9aaed2ffed73dbd7092123d6f289930540d7651336225dc172e51b2ce/public/6774146). The verifier checks those supplied
values and the SHA-256 of the archived signature bytes. It does not authenticate
signatures. From the repository root use the [locked environment](../../requirements.txt).

~~~sh
python -B tools/five/frontier/seal.py verify --registration-sha256 ffd83462b491662b794f3b449ae4663b9c5974090ffae708d661a8420573eb12 --pulse 1ac20ea1f968f29411ece240f991c39de3c8227f4958ff8ff802f1b69f7c2f38
~~~

Use the optional --expect-manifest flag to pin [SHA256SUMS](SHA256SUMS) to an
independently published hash. The separate extra/ study has its own verifier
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
  Seven conditions share each [opening photograph](stress/openings.zip).
  The checker rebuilds 2,240 first frames and
  1,215 complete single-view or repeated-image
  streams. Other later views are represented by digests.
* [Re-rendering](recheck.json) covers every 500th index in each cell plus all
  failures. Of 100 trials, 100 agreed on
  outcome and 96 agreed on every recorded result field.
  The [capture archive](recheck.zip) stores 10 new
  traces. RGB, command and event digests are rebuilt from these PNGs and
  commands. The terminal image is observer-only.

The two earlier primary and camera draws, wider-push pairs and speaker-disk
pairs were checked for overlap with the current primary and camera layouts,
using the [earbud study pulse](../../analysis/cue/evidence/beacon.json)
to recover the last of these schedules. No earlier outcome enters this check.
Only the primary rows enter the registered five-task score. Independent starts
preclude a paired comparison of successive primary totals.

## Registered checks

To run the original checks against this copy, build the rig in a fresh checkout.

~~~sh
python -B tools/five/frontier/assemble.py --expect-registration ffd83462b491662b794f3b449ae4663b9c5974090ffae708d661a8420573eb12
python -B five/runs/frontier-rig/five/beacon.py verify --out five/frontier/evidence/primary
python -B five/runs/frontier-rig/five/verify.py --out five/frontier/evidence/primary
python -B five/runs/frontier-rig/tools/five/capture_once.py verify --out five/frontier/evidence/stress --primary five/frontier/evidence/primary
~~~

To separately re-execute the controller from a capture, extract recheck.zip
under five/runs/pixels and run the following from the repository root.

~~~sh
python -B five/runs/frontier-rig/five/replay.py --pixels five/runs/pixels/shoves-standard-0000
~~~
