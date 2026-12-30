# When does a colored spot start looking like an object?

**Supplementary diagnostic.** The question arose during a post-hoc code
review. We specify this check separately from all four primary scores,
the seven camera interventions, and the registered paired comparison.
It reuses the 320 fourth-draw camera layouts. No new draw, performance
target, exclusions or score updates.

## Prediction and boundary

The [4,796-byte controller](../../../five/wrist/policy.py#L17-L39)
closes small gaps in a saturation mask, then keeps contours larger than
2,400 square pixels. Counts and dimensions select the manipulation routine.
The existing [corner stickers](../../../five/stress.py#L88-L109) have radii
of 10 to 24 px. Even a separate 48 by 48 square has a contour area below
the threshold. Passing that test alone says little about larger distractors.

We expect the largest disk to change commands and sometimes cause failures,
especially for the cube and the earbud case. A visible extra contour can
turn a count of zero into one or one into two. This is a prediction from
the code. The experiment does not instrument or label a policy branch.

| Condition | Filled pixels | Isolated OpenCV contour area after closing | Clears the gate |
| --- | ---: | ---: | --- |
| Original camera | 0 | 0 | No |
| Radius 20 px | 1,257 | 1,200 | No |
| Radius 27 px | 2,289 | 2,212 | No |
| Radius 32 px | 3,209 | 3,118 | Yes |

These are integer disks at the nominal 2 px/mm scale. The smaller disks
can still affect later masks, e.g. the separate hue logic. A threshold
is one possible mechanism, not a claim of perfect isolation.

## Fixed method

1. Use every sealed fourth camera opening, 64 shifted layouts in each
   of letters, cube, pens, earbuds and shoves. Four conditions per layout
   give 1,280 fresh simulations. The controller, physical setup, lighting,
   camera, disturbance generator and judges stay fixed. The condition
   order is a left rotation of [original, 20, 27, 32] by the zero-based
   within-task index modulo four. Each condition goes first 16 times per task.
2. Read only the raw opening RGB. Pixel (0,0) is top left. Scan rows
   y = 720, 704, ..., 384, and within each row x = 48, 64, ..., 992.
   Use the first center whose 81 by 81 square (inclusive offsets -40
   to +40 on both axes) has all RGB values from 130 through 224 and a
   range of at most 5 across all channels and pixels. This conservative
   flat-gray test uses the existing `bare` function. It avoids the upper
   right parking detector. No poses, segmentation, task names, outcomes
   or program outputs participate in placement. If no center qualifies,
   leave all four streams unedited and retain that group.
3. All four runs share that center and the same unedited starting image.
   The control receives raw RGB. Paint the other conditions before
   every requested observation, including the first. Set RGB to
   (32, 175, 227) where dx squared plus dy squared is at most radius
   squared. No blending or noise. This is an image overlay, with no
   physical presence. The nominal center never follows an object.
4. Recheck the same 81 by 81 square on each new **raw** frame. If a
   shadow, object, hand or other image change breaks the flat-gray
   condition, suppress the entire disk for that view. Show it again
   when the square qualifies. Do not relocate it or skip the trial.
   This is an RGB-based proxy for empty background. It cannot prove that
   a uniformly gray object is absent.
5. Run the same isolated policy with one worker. After the opening, each
   program sees fresh renders driven by its own commands. A change of
   grasp order can change where and when a shove lands. Record every
   attempt, including errors and timeouts. No reruns to replace failures.
6. Report passes, paired recoveries and regressions relative to the fresh
   control per task and radius. Report changes of commands, mismatches
   with the archived native reading, candidate locations, visibility by
   observation and actual changed pixel counts. Keep any discrepancies
   in RGB-only replay. Counts describe these reused layouts. No significance
   threshold is applied.

## Reproduction

From the project root, use the registered native Python environment after
the fourth primary and camera archives are sealed.

```sh
python -B tools/five/wrist/test_decals.py
python -B tools/five/wrist/decals.py run
python -B tools/five/wrist/decals.py verify
python -B tools/five/wrist/decals.py verify --images five-wrist-decals-images.zip
```

The default report directory is `five/analysis/decals`. The run writes
resumable layout checkpoints to `.tmp/wrist-decals/work` and a separate
release attachment `.tmp/wrist-decals/five-wrist-decals-images.zip`.
Set `--work`, `--out` and `--images` to fresh locations to rerun without
touching an existing report. The optional `--pilot` switch is a separate
one-layout-per-task development smoke test using ID 48012. Its outputs
stay under `.tmp/wrist-decals/pilot`.

The compact report contains the protocol, all ordered events, raw and
delivered RGB digests, commands, exact result fields and summary. The
image ZIP stores both types of frame as lossless PNG, deduplicated by
the SHA-256 of the uncompressed RGB bytes. Identical pixels are stored
once. A normal run checks every retained frame and re-executes every
program against its own delivered RGB stream before reporting. Basic
verification checks the sealed inputs, schedules, openings, log digests,
clocks, commands and counts. Supply the ZIP to repeat all per-frame pixel,
filter and controller checks. Pixel replay cannot itself establish the
physical outcome. A new live run may differ on another renderer.
