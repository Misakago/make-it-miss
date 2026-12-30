# Reproducing the follow-up

The [registration](../registration.json) binds the [4,405-byte controller](../policy.py)
and thirteen unchanged files to [drand round 6773996](https://api.drand.sh/8990e7a9aaed2ffed73dbd7092123d6f289930540d7651336225dc172e51b2ce/public/6773996).
The verifier checks the recorded randomness against the pinned value and hashes the
supplied signature bytes. It does not authenticate the signature. The two rounds
use different starts, so their aggregate scores alone cannot measure the repair.

## Offline audit

From the repository root use the [locked dependencies](../../requirements.txt).
The check reads only public artifacts and source. It needs no simulator window
and does not execute a policy. Verify [SHA256SUMS](SHA256SUMS) against an
independently published digest with the optional --expect-manifest option.

```sh
python -B tools/five/repair/seal.py verify
```

* **Primary**. [The registered summary](primary/summary.json) records
  49,999 passes in 50,000 trials. Every group of 5,000 must
  exceed 99% observed, with all failures counted. File names encode task
  and condition. Each gzip contains one JSON object per zero-based index.
  [The audit](check.json) recomputes the schedule, row digests, counts,
  descriptive Wilson intervals and necessary conditions on rounded pass
  measurements. Its one-sided Clopper–Pearson bounds are supplementary,
  with Bonferroni alpha 0.005 per group for 95% simultaneous coverage under
  binomial sampling. An audit of logs cannot reconstruct unrecorded physics.
* **Camera interventions**. [All seven conditions](stress/summary.json) use
  the same [320 lossless openings](stress/openings.zip) within each layout.
  Each photograph is captured once after settling. The checker reconstructs
  all 2,240 first inputs and checks 1,216
  complete input streams from single-view or repeated-frame conditions.
  Other subsequent frames are represented by stream hashes.
* **Wider pushes**. The [paired comparison](transfer/summary.json) covers all
  320 additional layouts under a wider distribution. The old program passed
  264, the revision 295.
  There were 33 gains and 2 regressions.
  Contact can depend on previous actions. No pairs were selected by contact.
  Each line in [pairs.jsonl.gz](transfer/pairs.jsonl.gz) holds both runs.
  Equal planned force vectors need not give identical targets or timings.
* **Re-rendering**. [The follow-up sample](recheck.json) includes every 500th
  index in each group and all original failures. Of 101 trials,
  101 matched on outcome and 99
  matched on every measured field. [The capture ZIP](recheck.zip) contains
  11 fresh traces with all requested RGB frames, actions,
  and a separate terminal image. Their RGB, command and combined stream
  digests are rebuilt from the saved bytes. Images are new measurements.

Only the primary trials enter the five-task score. The other three studies
have no success threshold. The [method and rig instructions](../README.md)
explain how the revision and the independent samples were chosen.

## Original checkers

In a fresh checkout, create the isolated copy and run the registered checks
against these archives. Run these commands from the repository root.

```sh
python -B tools/five/assemble_followup.py --expect-registration 0d25a5768b31e85f015ae0dd1043bb367e1f7cfc2a1b889134b36b941ebc8e84
python -B five/runs/next-rig/five/beacon.py verify --out five/next/evidence/primary
python -B five/runs/next-rig/five/verify.py --out five/next/evidence/primary
python -B five/runs/next-rig/tools/five/capture_once.py verify --out five/next/evidence/stress --primary five/next/evidence/primary
python -B tools/five/repair/transfer.py verify --out five/next/evidence/transfer
```

After extracting the ZIP under five/runs/pixels, replay a captured trial
using only the saved pictures and the revision. Re-rendering the world can
produce different pixels on a new machine.

```sh
python -B five/runs/next-rig/five/replay.py --pixels five/runs/pixels/shoves-standard-0000
```

To repeat the separate transfer study, choose a new directory. No result
from this new run changes the archived score.

```sh
python -B tools/five/repair/transfer.py plan --out five/runs/repeat-transfer
python -B tools/five/repair/transfer.py run --out five/runs/repeat-transfer --beacon five/next/evidence/primary/beacon.json
python -B tools/five/repair/transfer.py verify --out five/runs/repeat-transfer
```
