# Both markers stood upright. Why did the trial fail?

**The red marker stopped rocking too late.** The judge required 300 ms of continuous stability. The final stable interval lasted 250 ms. This remains a failure in the [second draw](../../next/README.md).

This is a post hoc diagnosis of one MuJoCo trial on our own rig. It carries no external adjudication. The shifted marker trial is `pens-ood` #4279, zero-based index `4278`, seed `5788643035090674`. We selected it after seeing the outcome. A single replay cannot estimate how often this happens.

![The red marker last exceeded both speed limits at 8.32 seconds. The stability clock reached 0.25 seconds against a requirement of 0.30 seconds.](evidence/last-second.svg)

## The last placement

Times start at the first control observation. MuJoCo advances every 2 ms. The [judge](../../pens.py#L108-L168) sampled this trial every 10 ms.

* **6.68 s** was the last sample with the red marker between the pads. It tilted 1.206° from vertical. The centre of its lower end was 6.28 mm above the inside floor.
* **6.73 s** was the first sample with the red marker touching the cup floor. Both markers met the insertion and lift conditions from then on. The red marker rocked on its end. The sampled contacts show no further touch from the hand, cup wall or other marker.
* **7.98 s** ended the final command. The host continued to simulate its standard 600 ms of rest.
* **8.32 s** was the last invalid sample. The red marker tilted just 0.083°, well within the 15° limit. Its centre moved at **21.298 mm/s** and it rotated at **0.36407 rad/s**. The judge requires speeds below 20 mm/s and 0.35 rad/s for each marker and the cup. Both red marker speeds reset the clock. The samples at 8.31 and 8.33 s passed.
* **8.33–8.58 s** gave 26 valid samples spanning 25 intervals. Both final tilts rounded to 0.000°. A still image misses the timing failure.

The speed limits, observation schedule, program and score are unchanged. Another 50 ms of valid motion would be necessary to reach the threshold. No extension was tested. A future controller could estimate marker length and grasp position from the image, then release closer to the floor to reduce the impact. That hypothesis would need a fresh test.

## What the program saw

| 0.00 s | 3.99 s |
| --- | --- |
| [![First overhead RGB input](evidence/rgb-0.png)](evidence/rgb-0.png) | [![Second overhead RGB input](evidence/rgb-1.png)](evidence/rgb-1.png) |

These were the only two camera requests. The controller had no access to the speeds, contact forces or stability clock. The [4,405-byte controller](../../next/policy.py#L62-L79) and [4,740-byte controller](../../frontier/policy.py#L60-L77) share the same initial image processing and byte-identical marker routine. The third controller had already been frozen when this failure came to light. **This case has no demonstrated fix.**

## Evidence and reproduction

The native replay reproduced every byte of the [original row](evidence/record.json), including its RGB, action and interleaved stream hashes. The detailed measurements below come from that replay. The original row commits to the camera inputs, actions and result. It contains no separate digest of body poses.

* [Commands](evidence/control.json) list 22 timestamped targets with units. [Timeline](evidence/timeline.csv) lists all 859 samples, measured speeds, end-centre gaps, insertion checks and reasons for each reset. The chart connects sampled speed values and shows the clock as steps.
* [Body poses](evidence/trace.r5z) use [R5V1](../../../tools/five/poses.py). Subtract the first timestamp for elapsed seconds. [Physics log](evidence/physics.jsonl.gz) gives raw free-joint velocities in m/s and rad/s and positive load-bearing contacts as `[geom1, geom2, normal force in N, distance in m]`. [File hashes](evidence/manifest.json) cover these replay artifacts.

Use CPython 3.12.16 and the [pinned packages](../../requirements.txt) from the repository root. The first command checks the two images against the isolated policy without running physics. The second reruns native physics against the full second-draw archive and compares the published evidence. Native OpenGL and floating-point differences can cause an exact check to fail. Such a mismatch does not change the recorded outcome.

~~~sh
python -B tools/five/repair/pen_diagnosis.py --pixels
python -B tools/five/repair/pen_diagnosis.py
~~~

The [script](../../../tools/five/repair/pen_diagnosis.py) defaults to `five/next/evidence/primary/pens-ood.jsonl.gz` for physics. A standalone checkout of this example can use the pinned row below. The same `--source` option accepts an original uncompressed `04260.jsonl` shard. Append `--out new-folder` to write a separate copy.

~~~sh
python -B tools/five/repair/pen_diagnosis.py --source five/analysis/pen/evidence/record.json
~~~
