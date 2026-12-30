# Can the wrist serve as a ruler?

These are 798 **development runs** in 21 groups, including repeated baselines,
controls, two broken prototypes and small renderer checks. All layouts use
the shifted distribution. They use IDs 48000 through 48086, reused across
tasks. No primary score, blind draw or estimate of deployment reliability
comes from this notebook.

## A useful failure

At cube ID 48037 the requested quarter turn ended at 93.980 degrees.
The [judge](../../cube.py) requires the free cube to stay within three
degrees of target along with other conditions. The uncorrected run earned
zero settled seconds. The same held for the control that moved the wrist
and took an extra picture but discarded the measurement. Using the measured
alignment gave 90.063 degrees and one settled second. All three started from
the same pixels. Both wrist runs also received the same second image.

| [Opening RGB](frames/cube-48037-0.png) | [After the calibration move](frames/cube-48037-1.png) |
| --- | --- |
| ![Cube before calibration](frames/cube-48037-0.png) | ![Visible wrist at the commanded origin](frames/cube-48037-1.png) |

The new rule grew out of earlier camera misses. The existing wrist is partly
off screen initially. In the cube, marker and earbud branches, move it to
XY zero, height 135 mm, yaw zero, and take one extra RGB image. Find the
largest low-saturation blue-gray contour and fit an oriented rectangle.
Its center measures the image of the origin. Its long edge measures
the small yaw error. With the documented orthographic scale of 2 px/mm,
subtract the measured offset, undo the measured rotation and correct
each grasp angle. This costs one command, one image and 0.62 simulated
seconds in those scenes. The letter branches still use the visible line.

The code author iterated on the controller offline. At execution time
[C.py](C.py) estimates a camera transform. It does not edit or fit its own
source. Only RGB and the move interface reach the Python policy. It receives
no task ID, intervention label, camera matrix, RNG state, seed or judge
feedback. The world and the scoring code are unchanged.

## Development path

| Group and IDs | Change | Original | Candidate |
| --- | --- | ---: | ---: |
| pilot, 48000-11 | [A](A.py), 4,785 bytes | 35/36 | 0/36 |
| corrected, same IDs | [B](B.py), 4,775 bytes | 35/36 | 0/36 |
| silhouette, same IDs | [C](C.py), 4,796 bytes | 35/36 | 36/36 |
| native, 48012-17 | Five tasks, ordinary OOD camera | 30/30 | 30/30 |
| other, 48018-19 | Letters and shoves, shifted camera | 4/4 | 4/4 |

A mistook the 135 mm height for a Y offset. B removed that error, but the
difference between [the first](frames/earbuds-48000-0.png) and
[second](frames/earbuds-48000-1.png) RGB images included a large cast
shadow. Thresholding that difference gave a poor reference. C switched to
the existing color and rectangular geometry of the wrist. In the reused
earbud pilot at [48007](frames/earbuds-48007-0.png), the reported seat error
went from 4.165 to 0.754 mm and both earbuds seated. The letter and shove
command hashes matched the original in all 16 paired runs of those tasks.

[original.py](original.py) is byte-identical to the 4,740-byte
[third controller](../../frontier/policy.py). C is 56 bytes longer after
shortening comments. The raw SHA-256 of C is
`f6e6464eb3730bf1086252ebc736fddfdda9b37aa725dd2d2b900d9f6c88a7e9`.
[sham.py](sham.py), 4,806 bytes, makes the same move, observes and
measures, then resets both corrections to zero. [build.py](build.py)
recreates the snapshots from the original.

## Later development checks

C stayed unchanged. In each paired group only the opening was cached.
Participants saw identical opening RGB bytes. All subsequent images were
rendered afresh for each policy, with the same intervention throughout.
The three pilot groups and these two follow-ups cover cube, pens and earbuds.

| Group | IDs | Original | Sham | C | Gains over sham / losses |
| --- | --- | ---: | ---: | ---: | ---: |
| check, fixed magnitude | 48020-43 | 70/72 | 70/72 | 72/72 | 2 / 0 |
| vary, variable magnitude | 48044-55 | 33/36 | 33/36 | 36/36 | 3 / 0 |

The second wrist images matched in 71/72 and 35/36 pairs, respectively.
Different second-frame hashes were retained for earbuds 48043 and pens
48055. Both passed under both programs. All five gains had matching first
and second images in the sham and C runs. See cubes
[48037](frames/cube-48037-1.png), [48042](frames/cube-48042-1.png),
[48045](frames/cube-48045-1.png) and earbuds
[48052](frames/earbuds-48052-1.png), [48053](frames/earbuds-48053-1.png).
These observations provide no evidence of a pass-rate gain on pens.

The fixed shift uses the existing [stress filter](../../stress.py) on
every RGB frame, rotating by either sign of 0.6 degrees and translating
3 mm in a random direction. The variable shift samples yaw uniformly from
-1.4 to 1.4 degrees, radius uniformly from 0 to 5 mm and uniform azimuth.
It uses the same bilinear warp and replicated edges. The camera changes
are shared across tasks at a given ID.

### Additional checks of C only

All rows below cover all five tasks. The CPU and WebGL columns reuse the
same IDs with different rasterizers. They exercise the actual site's
[CpuSensor](../../../src/five/live/cpu.ts) in Node and
[Sensor](../../../src/five/live/sensor.ts) in an offline headless Chrome
page. The physical simulation, judge and isolated controller here still
use native Python. This is a renderer check. It does not validate the
full Pyodide or browser physics path.

| Intervention | Native renderer, IDs | CPU, IDs | WebGL, IDs |
| --- | --- | --- | --- |
| Ordinary | See native above | 5/5, 48082 | 5/5, 48082 |
| Brightness times 0.78 | 25/25, 48056-60 | 5/5, 48083 | 5/5, 48083 |
| Corner stickers | 25/25, 48061-65 | 5/5, 48084 | 5/5, 48084 |
| Variable shift | 30/30, 48066-71 | - | - |
| Fixed shift | 40/40, 48072-79 | 10/10, 48080-81 | 10/10, 48080-81 |
| Camera pose changed before rasterization | - | 10/10, 48085-86 | 10/10, 48085-86 |

The last condition changes the camera transform in the renderer input
copy only. No image warp is used. Both sampled yaws happened to be
+0.6 degrees, with different 3 mm displacements. The rig is unchanged.
Camera pose, illumination, world geometry and object transforms are only
used in the renderer. No additional observation is provided to C.

The small samples leave many plausible failures untested. The palm must
be visible and identifiable. A larger blue-gray distractor, different
wrist finish, servo error, a perspective camera or continued camera drift
could all invalidate the estimate. GPU rasterization can vary across runs.

## Check the records

From the repository root, the default check uses the standard library
and reads no live run directories.

```sh
python -B five/wrist/history/verify_history.py
```

[manifest.json](manifest.json) records group order, exact ID ranges,
variant order, dependencies and digests. Each [compressed log](logs)
retains the original ordered JSONL bytes, including failures, actions,
observation times, image hashes and physical results. The verifier checks
the files, ID coverage, commands, paired openings and
[recomputed counts](results.json). These are consistency checks on logs.
They do not independently reconstruct physical outcomes.

The optional release file `five-wrist-development-images.zip` contains
all 628 retained PNGs. Its size is 23,572,889 bytes and SHA-256 is
`38c5c3f6c67aa92432fdff0a3cfce6bdce6478dc2c09afaeac3db759196792b4`.
It includes every raw opening before image filters, plus the first two
delivered frames where available for failures and ID 48000. The remaining
frames have hashes only. The selected images in [frames](frames) came from
B or sham, with their RGB hashes also checked against C. Use the Python
dependencies recorded in the manifest for this optional step.

```sh
python -B five/wrist/history/verify_history.py --images five-wrist-development-images.zip
```

For new simulations, copy the Python files and `camera.mjs` together into a
fresh directory under the project root. Run the following from that directory
with the original Python dependencies. The two site renderers also require
the project Node packages and installed Chrome. The harness uses one policy
worker at a time. The recorded run used Python 3.12.16, MuJoCo 4.2.0,
NumPy 2.6.0 and OpenCV 5.1.0. Repeating a completed group in place checks
its records without redoing it.

```sh
python -B run.py run pilot corrected silhouette native other check vary
python -B run.py run dim stickers larger allfive
python -B run.py run cpucal cpubase cpudim cpustickers
python -B run.py run webglcal webglbase webgldim webglstickers
python -B run.py run cpupose webglpose
```

