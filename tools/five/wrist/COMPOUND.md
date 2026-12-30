# Two changes at once

Can the [4,796-byte controller](../../../five/wrist/policy.py) still complete a task
when the camera drifts **and** a second condition changes? This supplementary
test reuses starts and reference outcomes from the [fourth paired study](PAIRS.md).
Its results stay separate from all four primary scores and the paired study.
It adds no new random draw.

## Decisions before the paired draw

Use **all 1,000 shifted earbuds layouts and all 1,000 shifted recovery layouts**
in their registered order. The source [plan](../../../five/wrist/pairs.json) has
SHA-256 `4b08eb8c6ef9b05d051e983c281dbd2fb5a061335ac548a3d62a1ed25c66a841`.
It uses [round 6,774,356](../../../five/wrist/registration.json) and fixes
the apparatus, schedules, isolated worker and camera operation. Both columns
use the same controller, SHA-256
`f6e6464eb3730bf1086252ebc736fddfdda9b37aa725dd2d2b900d9f6c88a7e9`.

| Task | Reference in the sealed paired logs | One additional simulation per start |
| --- | --- | --- |
| Earbuds | Camera drift | Camera drift plus both speaker grilles painted their own shell color |
| Recovery after pushes | Camera drift | Camera drift plus two planned push angles widened to the ±60° range |

The reference is always the archived **wrist** attempt. Read it after the
paired study is sealed. Never rerun that column to replace an observation.
The second column uses the same ID, task, shifted setup, judges, limits and
camera transform. Keep every assigned case, including host errors, missed
pushes, absent observations and zero moves. An incomplete table blocks
publication. No sorting by outcome, early stopping or replacements.

**Endpoint.** Report the additional controller passes out of 1,000 separately
for each task. The descriptive target is strictly over 99% in each task,
at least 991 passes. Report two-sided Wilson 95% intervals per task without
multiplicity adjustment. Also report both passes, both misses, changes from
fail to pass, changes from pass to fail, the net difference and trial indices.
These describe the tested simulator and inputs. They do not imply a
population guarantee.

## What changes

* The [registered camera operation](../../../five/stress.py) rotates about
  the image center by −0.6° or +0.6° and translates by six pixels (3 mm)
  along a seeded direction. Use the same affine matrix for **every** requested
  image in both columns, including later wrist measurements.
* [Speaker paint](../repair/cue.py) changes only the two named speaker
  materials' RGBA values to match the corresponding shells. Geometry,
  lighting and contact remain in place. Shading may still outline a speaker.
* [Wider pushes](../repair/transfer.py) scales each original angle by
  (π/3)/0.27. Preserve the scheduled delay, magnitude and offset. The
  original judge decides whether and when a push fires. Record the plan
  and observed pushes separately. Never force a missing push.

After settling, take an **audit-only** photograph before applying the
second condition. It never enters the worker. Record this raw image and its
filtered counterpart by hash. Separately record the pre-change setup, the
changed setup and every actual observation. Compare the audit photograph
with the older archive to expose rendering drift. On the new run count
pixels with any changed channel between the audit image and the first
requested image, before and after filtering. Charge no control time for the
audit photograph. A failed audit photograph is recorded separately and
cannot stand in for a requested image.

Only live filtered RGB and the existing move interface cross the policy
boundary. No task name, true state, reference result, seed, camera matrix
or intervention label reaches the policy. The host records command bytes,
observation hashes, clocks and sampled pose hashes. Compare the two actual
openings, full delivered RGB streams and command digests. State the number
of comparable observations and missing observations for image comparisons.
An empty action stream is still a command history.

Each record gives the first differing motion packet and first differing
delivered image, counted separately from zero in request order. If one
sequence ends first, the first missing item is the change. Matching
sequences have a null change index. If either run has no images, mark the
image comparison unavailable. Compare the original binary motion packets,
including signed zeros. The two streams are not aligned by simulation time.

The runs occur at different times. Their images need not match, even at
the start. Later views depend on the actions, and altered pushes can change
the physical trajectory. Rendering differences, interactions and the
fixed order limit interpretation. A gain or loss describes a change
between these recorded attempts. It cannot identify a unique cause.

## Run and check offline

Use CPython 3.12.16 and the [registered packages](../../../five/requirements.txt).
Run from the repository root. The plan command prints the method digest
before any outcome exists. Tests use only development inputs.

~~~sh
python -B tools/five/wrist/compound.py plan
python -B tools/five/wrist/test_compound.py
~~~

Only after the paired archive is sealed, supply the independently checked
SHA-256 of its summary as SOURCE. Use a separate working directory. The
optional flag `--expect-plan METHOD` pins the pre-draw method digest.

~~~sh
python -B tools/five/wrist/compound.py run --work .tmp/wrist-stack --expect-source SOURCE --jobs 2
python -B tools/five/wrist/compound.py score --work .tmp/wrist-stack --expect-source SOURCE
python -B tools/five/wrist/compound.py verify --expect-source SOURCE --expect-summary RESULT --pixels --states
python -B tools/five/wrist/compound.py replay --expect-source SOURCE --expect-summary RESULT --task earbuds --index 0
~~~

The runner supports one to three jobs. Interrupt once to drain active jobs.
Repeat the same command to resume. A damaged checkpoint requires inspection.
The scorer writes a separate archive under `five/wrist/compound/` by
default. RESULT is its summary SHA-256. The archive includes the protocol,
one ordered JSONL gzip per task, summary, manifest and captured ZIPs.
Indices start at zero. Each row references the original pair and wrist
attempt by digest, so the [paired archive](../../../five/wrist/paired/) must
remain available for verification.

Keep lossless PNGs of the audit view and all requested images, both raw
and filtered when available, for **index zero and every failure on either
side**. The verifier checks retained photos and command packets. The pixels
option reruns the isolated policy on saved images. The states option
rebuilds the initial setups. Replay additionally performs one fresh native
simulation and compares the record without replacing it. A graphics or
runtime difference can cause a mismatch.
