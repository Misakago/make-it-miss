# Does a visible reference line help?

This is a **post-hoc diagnostic on previously used layouts**. It compares the
same frozen [4,740-byte program](../../../five/frontier/policy.py) with the
gray reference line visible or omitted from every camera rendering. It
changes no registered result and has no pass threshold or new draw.

The line is a non-colliding rectangle in the [letter scene](../../../five/letters.py#L39-L40).
The policy looks for it in a fixed part of its RGB view to estimate camera
translation and rotation. It falls back to its nominal mapping if the
detected line is too short. The target row and image scale remain known.
The camera does not tell the program whether a line exists.

## All four conditions

Use all 64 shifted starts for letters and all 64 shifted starts for recovery
from the [third camera study](../../../five/frontier/registration.json).
Each starts four fresh closed-loop episodes, for 512 runs in total.

| Input | Reference visible | Reference omitted |
|---|---|---|
| Original shifted camera | `native` | `native_hidden` |
| Additional calibration error | `calibration` | `calibration_hidden` |

Both camera rows already include the original shifted-start variation.
The second adds the exact [camera intervention](../../../five/stress.py)
used for this layout, a ±0.6° rotation and a 3 mm translation at a
seed-dependent heading. It uses the same affine matrix, bilinear sampling
and replicated border on every observation in both visibility conditions.
Within each task, the order shown above is rotated left by zero-based
index modulo four. Each condition occupies each position 16 times.

## Only the renderer hides the line

At the 120 ms settled opening, render one visible and one hidden RGB
image. Alternate the render order by index. Both come from the same
physical state. Apply the existing calibration transform to each of these
two pictures, giving the four PNGs. Before each run check the original
settled scene fingerprint and a second digest of MuJoCo's integration
state. The worker receives the corresponding saved image at the first
request. All later pictures come from its own live trajectory.

The hidden rendering uses a private copy of the compiled model for scene
visualization only. The renderer puts just the `line` geom in a disabled
visualization group on that copy. It uses the live physics data and checks
the emitted geometry IDs on every render. No draw operation edits the RGB
to cover a region. The physics model, controller, judge, calibration and
disturbance mechanism are unchanged. The isolated worker receives pixels
only. Contact, object order and the actual disturbances can change as a
consequence of different commands.

## Checking the opening photographs

The original camera archive includes raw opening pictures and scene
fingerprints. For each camera mode compare the freshly rendered visible
opening to the corresponding archived input, applying the original affine
transform where required. Report image differences separately from any
differences in actions or scores. No archived input is substituted for a
fresh image in this diagnostic.

For each visible/hidden pair, predict the region that could be affected by
the 296 × 0.9 mm line. Reconstruct camera offsets and yaw from the original
hardware stream. At run time cross-check that projection against the actual
camera. Include pixels whose unit square intersects the projected rectangle.
For the calibration mode, warp this support with the same bilinear transform,
including pixels with any positive interpolation weight from the line.
This conservative mask is only an audit aid. It never reaches the controller.

In `comparisons[mode].changed`, `changed` counts pixels with any changed RGB
channel. `over_one` counts those with a maximum absolute channel difference
above one. `xyxy` is the inclusive bounding box of changed pixel centres
from the upper left, or null if identical. `outside`, `outside_over_one`
and `outside_max` separately measure changes beyond the projected support.
A strict opening needs a nonempty change and zero differences outside
support. A single out-of-region channel difference of one fails that check.
Repeated hardware rendering can introduce small differences.

Every result stays in the table, including errors and non-strict openings.
If any openings fail this check, report them and avoid attributing the full
outcome difference solely to the line. The checks concern **the openings**.
After any action the two worlds can diverge. Subsequent frames are logged
as digests only. This design cannot establish robustness to arbitrary
workspaces, unknown scale, other shapes or a real camera.

## Reproduce

Use the [pinned native environment](../../../five/requirements.txt) from the
repository root after sealing the third primary and camera archives.

~~~sh
python -B tools/five/frontier/test_rail.py
python -B tools/five/frontier/rail.py run
python -B tools/five/frontier/rail.py verify
~~~

The optional `test_rail.py --native` runs the four conditions on development
seed 1 for each task. It writes only under `.tmp/rail-dev/`. These eight
development runs never enter the diagnostic.

The serial run uses a native OpenGL context and one isolated policy worker.
Ctrl+C drains the current episode. Repeat the run command to continue.
The default work directory is `five/runs/frontier-rail`. Each layout has one
opening bundle and four independent checkpoints. Existing results must
match the script, the sources and their saved hashes. Conflicts stop the
run. For a separate repeat supply new `--work` and `--out` directories.

The default output directory is `five/analysis/rail`.

* `openings.zip` contains `state.json` and all four first-input PNGs per layout.
* `layouts.jsonl.gz` gives the task, index, seed, order, all four full judge
  results, action and RGB hashes, per-frame digests, original row references,
  and pixel and outcome comparisons.
* `summary.json` includes the input and artifact digests, success counts,
  error counts, failure indices, changes from visible to hidden and opening
  checks for each task and camera mode. Gains are visible failures that
  passed hidden. Losses are visible successes that failed hidden.

The offline verifier reads these files and the sealed third-draw evidence,
checks the original schedule, recomputes the affine opening images, image
differences, row hashes and all counts, and checks the summary. It executes
neither the policy nor physics. It cannot reconstruct later pixels, commands
or scores from hashes alone. Use `verify --out PATH --expect-summary SHA256`
to pin an independently published report. Use `run` to execute the worlds.
