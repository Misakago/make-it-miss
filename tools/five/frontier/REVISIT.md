# Revisiting the 128 speaker-port pairs

This is a **post-hoc regression on known cases**. The failure mode was known
when the replacement was developed. These trials do not add observations to
any primary result. They cannot establish a success rate on unseen layouts,
or isolate the causal contribution of one line of code.

The [original contrast study](../../../five/analysis/cue/protocol.md) tested
the [4,405-byte program](../../../five/next/policy.py) on 64 standard and 64
shifted layouts. It succeeded with dark ports on 128/128. With each speaker
disk painted the colour of its shell it failed on 128/128 before sending a
motor command. We revisit **all** pairs, in the same order, with the
[4,740-byte program](../../../five/frontier/policy.py). Its earbud branch
uses the outline of each bright component to determine orientation. Other
parts of the program also changed.

## Recorded regression

| Layouts | 4,405 native | 4,405 shell | 4,740 native | 4,740 shell | 4,740 identical move streams across colours |
|---|---:|---:|---:|---:|---:|
| Standard | 64/64 | 0/64 | 64/64 | 64/64 | 64/64 |
| Shifted | 64/64 | 0/64 | 64/64 | 64/64 | 64/64 |

Within each pair the replacement produced the same 22 command packets
in both colours, with the same order and timing of all moves and three
observations. Across versions the first motor command changed in every
native case. In shell cases the earlier version issued none.

The recorded summary SHA-256 is
`d91ad8f00f0146db1c16aa4cc59ee7dc2ca7b5fe7866647eed3377df45c6f6b2`.
All 256 initial inputs matched their source. The separately rendered
opening matched 255 times. At zero-based index 87 in the shell condition,
one pixel differed by one intensity level. The archived opening was used
in all cases, regardless of agreement.

## What stays fixed

[revisit.py](revisit.py) requires the [original summary](../../../five/analysis/cue/evidence/summary.json)
to have SHA-256 `f03f2c899d634e6153f77d6eead9a18d2a898d84dd8272bd5e25a1758016b31a`.
It calls the [original verifier](../repair/cue.py) on the local archive,
including its draw, compressed rows, PNGs, command hashes and results. This
checks consistency with the recorded pulse. It does not independently
authenticate drand. There is no network access or new draw.

Each of the 256 runs starts a fresh MuJoCo world using the original seed and
condition. Even indices run native first, odd indices shell first. The only
change between conditions is the colour of the two non-colliding speaker
disks. The original host, physics, judge, limits and isolated worker interface
are used. Neither the condition nor any audit data are sent to the program.

At time zero we render the scene and save this new image for comparison.
The actual first input is the lossless RGB image from the corresponding
archived run. The verifier requires identical initial physics and camera
fingerprints, colours for that condition and input pixels. **Every later
image is rendered live**, following the new program's own motor commands.
The old run may have taken different actions or terminated immediately.
A later RGB difference alone says nothing about renderer drift.

## Reproduce

From the repository root use CPython and the [pinned packages](../../../five/requirements.txt)
from the original experiment. A fresh run requires working native MuJoCo
rendering. Choose a new output path. An existing directory is refused.

~~~sh
python -B tools/five/frontier/revisit.py run --out five/runs/revisit
python -B tools/five/frontier/revisit.py verify --out five/runs/revisit --pixels
~~~

The second command needs no renderer. It verifies the original archive and
the regression, then checks that both programs issue the saved commands or
produce the saved failure on their own RGB streams. Only one worker runs at
a time. Omit `--pixels` for structural checks without executing either
program. Neither verification mode re-simulates physics. Use `run` for that.
Pass `--expect-summary` with a separately published SHA-256 to pin a specific
regression archive. Fresh rendering and numeric differences can affect new
results. The script hash is also bound into the regression summary.

## Read the evidence

* `pairs.jsonl.gz` holds one pair per line in index order. Each includes
  the condition order, full event streams, statuses, judge fields and hashes.
  `frames.zip` stores the same records and every observation as a PNG.
  For example, `000/shell/00.png` is the exact input and
  `000/shell/render.png` is the fresh opening retained only for audit.
* `comparisons.jsonl.gz` links each run to its source row and records the
  outcomes, pixel differences and command comparisons. `before` and
  `after` compare native against shell **within** a version. `native` and
  `shell` compare 4,405 against 4,740 **within** a condition.
  `first_different_move` is zero-based and includes an extra or missing
  command. Null means identical packets. Each packet contains one arm byte
  and seven little-endian binary64 values. Event order and observed times
  are compared separately. `changed_pixels` counts any RGB difference
  between the archived and freshly rendered openings. `over_one` uses a
  maximum channel difference greater than one.
* `summary.json` records all counts by stratum and overall. Under `after`,
  gains and losses follow the original native-to-shell convention. Under
  `by_version`, the lists refer to the change from 4,405 to 4,740. Opening
  render differences are disclosed even if they leave the result unchanged.
  Agreement between the two colour conditions is an observation on this
  intervention only. It does not establish invariance to other lighting,
  shapes, camera geometry or real-world devices.
