# Does considering clearance help on the old wide-angle shoves?

This is a **post-hoc comparison on 320 known layouts**. The 4,740-byte
program was designed with help from failures on this distribution.
It changes placement order and estimates the camera alignment from a
visible line. The comparison measures the two programs as a whole.
It cannot attribute any change to the clearance rule alone.
No result here contributes to a primary score, the original transfer
experiment or the separate [new draws](OOD.md).

The [original test](../repair/transfer.py) compared 4,050 and 4,405 bytes.
It recorded 264 and 295 successes, 33 gains and two losses. The two losses
were **#190 and #273** on the public one-based display. All files and all
lists below use **zero-based indices 189 and 272**. Every layout enters
the comparison, regardless of contact, trigger, rendering, failure or
whether it contributed to development.

## Recorded result

| Same 320 layouts | 4,405 archived | 4,405 fresh | 4,740 fresh |
|---|---:|---:|---:|
| End-to-end successes | 295 | 295 | 320 |
| Episodes with letter-to-letter contact | 109 | 109 | 0 |
| Completed pushes | 640 | 640 | 640 |
| Errors or timeouts | 0 | 0 | 0 |

The **fresh pair** comparison has 295 joint successes, 25 gains, zero
losses and zero joint failures. All 320 initial RGB images match within
the fresh pairs. Comparing the archived 4,405 with the fresh 4,740 gives
the same pass/fail table, with 14 different opening RGB digests.

On the 4,405 repeat, all 320 state-key sequences, action hashes, contact
logs and judge scores matched the archived run. At the same physical
states, 63 of the 2,461 image hashes differed across 33 layouts,
including those 14 openings. Every layout was kept.

**The robot changed what got pushed.** In the fresh pairs all 320 plans
matched, and all 1,280 pushes lasted 40 ms. Only six pairs had the same
two target letters in order. Only seven pairs had the same two onset
times. **Zero** pairs matched on both. This result supports a change in
end-to-end behaviour under a common disturbance rule. It cannot tell
us how the two programs would recover from identical realized impacts.

| Old regression | 4,405 targets and onsets | 4,740 targets and onsets | Observed result |
|---|---|---|---|
| #190 | E at 3.47 s, A at 10.25 s | J at 3.47 s, P at 10.25 s | Failure → success |
| #273 | P at 3.34 s, J at 6.68 s | A at 3.35 s, J at 10.20 s | Failure → success |

Both older failures involved contact between letters. Maximum final tilt
was 90° on #190 and 180° on #273. Neither new run registered a contact
between letters. Maximum final tilt was 0.001° in both. These were known
examples.

The recorded summary SHA-256 is
`92a2b289a349c518bc88141d7c621c90b77f5a55be9af73bd3a5696030754078`.

## What is paired

The [original archive](../../../five/next/evidence/transfer/) contains the
seed list, input and image digests, force plans, event summaries, action
hashes and outcomes. It does not contain the original camera pixels.
The verifier pins the original summary to
`889c00f6841a4ab5b3edc3ed85f6ab24eb3aadf97d0da23bedeec10d46679ac2`.
It invokes the original verifier and checks the [4,740-byte registration](../../../five/frontier/registration.json)
and all 13 common apparatus files. There is no new random draw.

To get strictly paired pictures we run **both** frozen programs again.
Each starts a fresh native MuJoCo world with the archived layout and both
original wider-angle shove plans. Even indices run 4,405 first, odd indices
4,740 first. Only one isolated policy worker runs at a time. Each worker
receives RGB and issues commands. No pose, force schedule, camera state key
or outcome is sent to it.

Within a pair the original `SharedRGB` sensor renders each state once.
The key includes the simulator integration state and the transforms used by
the camera. Equal keys receive the same pixels. Distinct states get their
own native renders. Pictures are never substituted by view number. Sharing
is local to one pair. The verifier checks the opening state against the
archive and requires equal opening pixels within each new pair. It reports
RGB digest differences from archived images at common states. The old
archive cannot say by how many pixels an image changed.

## Same plan, different events

Two planned pulses share their original delays, acceleration vectors and
offsets. The unchanged [judge](../../../five/letters.py) triggers a pulse
after a qualifying deposit. The program chooses which letter to move and
when. A new order can therefore change the pushed letter, the onset time,
or even whether a pulse occurs. The physical force scales with that
letter's mass. Identical plans alone do not guarantee equal pushes.

The `forces` array records the simulator's nonzero applied wrench after
each transition at a judge tick. Fields are the letter, start and end
milliseconds relative to the settled opening, mass in kilograms and
`[Fx, Fy, Fz, Mx, My, Mz]` in newtons and newton-metres. A missing end
would indicate an unfinished force. The judge separately records each
completed pulse as letter, onset in seconds, displacement in millimetres,
final yaw in degrees and duration in seconds. Displacement is measured
from the deposit position to the later judge reading. It includes motion
before the force starts. The verifier checks the measured force against
mass, acceleration and offset, and the logged trigger against the observed
interval. It does not require both programs to make the same deposits.

## Reproduce

Run from the repository root using the [pinned environment](../../../five/requirements.txt).
The first command needs a native OpenGL context and a **new** output
directory. The second reads the compact logs. The third also verifies
the four frame ZIPs and re-executes the two isolated programs on their
recorded image streams. Either verification command accepts
`--expect-summary SHA256` to identify a particular archive.

~~~sh
python -B tools/five/frontier/clearance.py run --out five/runs/clearance-repeat
python -B tools/five/frontier/clearance.py verify --out five/runs/clearance-repeat
python -B tools/five/frontier/clearance.py verify --out five/runs/clearance-repeat --pixels five/runs/clearance-repeat
python -B tools/five/frontier/test_clearance.py
~~~

By default the input is `five/next/evidence/transfer`. Use
`--archive PATH` for a different copy of exactly that archive. The
compact verifier does not require the optional image files. It checks
the original evidence, row hashes, pairing, action packets, force plan
and trigger consistency, necessary pass conditions and every reported
count. It cannot verify the pixels or reconstruct contact dynamics from
the logs alone. The optional replay checks observations, trace hashes
and program outputs without stepping physics. Use `run` to step physics.
New results can differ across hardware and rendering environments.

## Read the files

* `pairs.jsonl.gz` contains the fresh 4,405 run under `before` and the
  fresh 4,740 run under `after`, along with the original 4,405 row digest.
  Each record includes all observation keys and hashes, the command
  stream, force log, contacts and judge results. Times in `events` are
  milliseconds. `S` requests a picture. `M` carries an arm byte and seven
  binary64 values including the requested motion duration in seconds.
* `comparisons.jsonl.gz` carries three comparisons for every index.
  `fresh` compares the new 4,405 and 4,740 runs. `archived` compares
  the original 4,405 to the new 4,740. `repeat` compares the original
  4,405 to the new 4,405. All three orders are left to right.
* `summary.json` gives the same three tables. `gains` and `losses`
  retain every changed index. `matched_triggers` requires **both** events,
  with the same targets, onset times and durations in order.
  `matched_push_logs` also requires equal rounded displacement and yaw.
  `same_complete_force_records` checks the fresh pair's full applied
  wrenches and timing. Contact counts include the settling period.
  Contact is a possible outcome of the controller's actions.
* Optional `frames-000.zip`, `frames-080.zip`, `frames-160.zip` and
  `frames-240.zip` each cover 80 pairs. Each lossless PNG is named by
  zero-padded layout index and state digest. The summary pins all four
  attachment digests. The directory passed to `--pixels` may be separate
  from the compact evidence.
