# How the third controller changed

[Source snapshots](sources/) · [Raw logs](logs/) · [Counts and hashes](summary.json) · [Offline checker](../../../tools/five/frontier/development.py)

The starting point was the [4,405-byte second controller](../../next/policy.py). Two lines of development addressed different failures. A coding agent inspected examples, edited the Python program and ran new physical simulations. The edits persist in the source. The controller does not train weights or rewrite itself during a trial.

These are **development records**. Small IDs recur across programs, groups and tasks. Runs on different branches overlapped in time. Each compressed file preserves the original row order, bytes and line endings of one writer. The logs contain measurements and digests of RGB and commands. They do not contain every underlying picture or motion packet. The hashes were recorded after development.

## Earbuds and the missing dark spot

The earlier program used the nearest dark opening to estimate the head position. In a [contrast probe](../../../tools/five/repair/cue.py), the two speaker disks were rendered in the shell colour. All four original-colour development examples passed and their four recoloured counterparts failed. This feedback motivated a different measurement using the visible outline.

| Snapshot | Development IDs | Original colour | Shell colour | Equal command digests |
| --- | --- | --- | --- | --- |
| [A · Nearby white pixels](sources/a.py) | 0–119 | 120/120 | 120/120 | 119/120 |
| [B · Filled outline](sources/b.py) | 120–239 | 120/120 | 120/120 | 119/120 |
| [C · Median reference](sources/c.py) | 240–359 | 120/120 | 120/120 | 120/120 |

A measures the long axis of the minimum-area rectangle. The centroid of white pixels within 21 mm of its centre indicates which end is wider. The offset of the narrow stem selects the mirrored well. The grasp point lies 7.5 mm toward the wider end. B fills only the chosen outer contour, so interior holes and nearby objects are excluded from its centroid. C also replaces the mean red-channel intensity with the median to make the threshold less sensitive to a small patch.

Commands differed between colours on ID 37 in A and ID 139 in B. All C pairs had different RGB stream digests and equal command digests. These were different layouts across versions. The tests cannot tell whether changing the threshold caused the difference in agreement. Rendering itself can vary. The method still assumes a visible offset stem, bright separated silhouettes, known scale and visible wells.

The [single-process harness](sources/dev.py) used the restricted worker in development mode. Each ID had two freshly simulated worlds and two independent renders. Even IDs used standard starts, odd IDs shifted starts. The first colour alternated every two IDs. Each snapshot therefore covered 60 standard and 60 shifted pairs. A paused after ID 88 and B after ID 143 when free memory dropped below 1.2 GiB. Both resumed at the next ID. File names retain the **requested** count.

| Program | Files in each branch's generation order | Completed pairs per file |
| --- | --- | --- |
| A | [0–19](logs/a-0-20.jsonl.gz), [20–88](logs/a-20-100.jsonl.gz), [89–119](logs/a-89-31.jsonl.gz) | 20, 69, 31 |
| B | [120–143](logs/b-120-120.jsonl.gz), [144–239](logs/b-144-96.jsonl.gz) | 24, 96 |
| C | [240–359](logs/c-240-120.jsonl.gz) | 120 |

## Letters, blocked destinations and camera error

The [wider-push comparison](../../../tools/five/repair/show_transfer.py) exposed regressions even after touching outlines could be split by colour. In one example P ended on its side. In another, the final horizontal positions were within a millimetre but E had flipped over. The [earlier camera study](../../evidence/REPLICATION.md) also showed sensitivity to calibration. These observations suggested two changes to test.

1. [M1](sources/m1.py) considers all misplaced pieces. It prefers a destination with no other detected centre within 90 mm, then the shortest transfer. This is a clearance heuristic. It does not compute the swept volume of the fingers.
2. [M2](sources/m2.py) tried to estimate camera translation and rotation from the visible registration line. The restricted API disallows `ptp` and `polyfit`. This start produced [zero rows](logs/m2.jsonl.gz). [M2b](sources/m2b.py) uses the coordinate range and half the phase of the mean squared centred complex coordinates to estimate the line axis. It corrects positions and headings before choosing a grasp. It also handles an empty set of neighbours. The first M2b launch produced [zero rows](logs/m2b.jsonl.gz) because the camera test harness had not initialized OpenCV for the image filter. The [corrected harness](sources/cal.py) initializes that dependency outside the controller. Neither interrupted start has a score. The earlier broken harness is not available.
3. [M3](../policy.py) combines C's earbud code with the letter branch of M2b. The checker reconstructs this exact 4,740-byte file from the two snapshots and compares its digest with every M3 row.

The following runs used isolated worker processes. Within each log, groups run in the order shown, and seeds ascend within each group. Each group reuses the listed range. The first two runs used [develop.py](sources/develop.py) and the last two used [cal.py](sources/cal.py).

| Log | IDs | Ordered groups | Passed per group |
| --- | --- | --- | --- |
| [M1](logs/m1.jsonl.gz) | 0–47 | wide, wide-ood | 48/48 each |
| [M1 continuation](logs/m1more.jsonl.gz) | 48–303 | wide, wide-ood, shoves, shoves-ood, letters, letters-ood | 256/256 each |
| [M2b retry](logs/m2b2.jsonl.gz) | 0–47 | shoves-cal-ood, wide-cal-ood, letters-cal-ood, wide, shoves-ood | 48/48 each |
| [M3](logs/m3d.jsonl.gz) | 432–551 | earbuds, earbuds-ood, wide-ood, shoves-cal-ood, wide-cal-ood, letters-ood, shoves-ood | 120/120 each |

`wide` expands the shove direction from ±0.27 radians to ±60° using the [same quantile](../../../tools/five/repair/transfer.py). The suffix `-ood` uses shifted starts. The tag `cal` applies the [camera transform](../../stress.py) of ±0.6° rotation and 3 mm translation to the observations. The M3 earbud groups use the ordinary colour scheme. The recoloured results above are from A, B and C. No cube or marker trials appear in these development batches.

## Audit the archive

Run from the repository root with Python's standard library.

~~~sh
python -B tools/five/frontier/development.py verify
~~~

The checker validates the original 12 log byte streams, including the two empty ones, exact policy and harness bytes, every scheduled ID and group, paired colour order, command and image digest formats, necessary conditions on measured passes, and the [checksum list](SHA256SUMS). Supply `--expect-manifest HEX` to compare the list against a separately published digest. The [earbud analysis script](sources/report.py) is retained in its original form for use with uncompressed logs.

All 3,432 recorded episodes are preserved. The development process reused layouts and changed the tests, so adding the successes together would not estimate performance on unseen layouts. None of these rows enters the registered score.
