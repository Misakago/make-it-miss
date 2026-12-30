# How the controller changed

The coding agent that built this project maintained the program directly. Each development run supplied images, commands, contact measurements and task failures. The agent read that feedback, edited the source, and tried both past failures and fresh starts. No gradient updates or imitation data were used.

[Source hashes and development counts](index.json) · [Re-measured counterexamples](paired.json) · [Regression script](../regression.py)

The compressed JSON Lines in this folder are historical development runs. The setup also changed during development. For example, camera initialization was made independent of the first model, angle ranges were extended, and contact guards went from 100 Hz to every 2 ms. Some rig diagnostics used estimated poses with synthetic error to test mechanical feasibility. Those diagnostics are outside the policy scores. No development row contributes to the held-out evaluation.

For an apples-to-apples check, run `python regression.py --out runs/checks` in `five/`. It executes each historical program and the current one on the **same current apparatus**, with the same initial seed and disturbance generator. The disturbance triggers are physical deposits, so a changed controller can change which letter is hit and when. Development IDs are deliberately small.

| Snapshot | Feedback | Next code change |
| --- | --- | --- |
| [01 · One image](01_once.py) | 32/32 ordinary arrangements and 0/32 disturbed arrangements. The controller kept acting on the opening image. | Retract, acquire a new image, compare each piece with its slot and correct outliers. |
| [02 · Rescan](02_rescan.py) | 31/32 disturbances recovered. In standard start 9 the fingers moving A disturbed its neighbour P. | Tighten the opening and remeasure between corrections. |
| [03 · Narrow approach](03_narrow.py) | Standard start 9 still failed. One letter left the crop. Sampling its strokes eventually raised an index error. | Approach the exposed edge first and change the correction order. |
| [04 · Upper edge](04_edge.py) | Start 9 recovered, but standard 171 and shifted 85 still exposed interference between neighbouring pieces. | Pinch along a letter’s long axis, leaving the sides clear. |
| [05 · One program](05_join.py) | The first combined program could insert both tools and discriminate the two earbuds. A separate mechanics probe had found that a low transfer could topple an inserted marker. | Carry high enough for the swept volume of the second pen and apply the long-axis grip to letters. |
| [06 · Along the spine](06_axial.py) | Shifted arrangement 196 ended in the correct pose yet failed the contact limit. The parked wrist had obscured part of A in the first image. A small extra patch of color could also derail object counting. | Move the wrist when the border is occupied, group cube stickers, filter by area and length, re-observe after insertions. |
| [07 · Look again](07_refresh.py) | Under full-circle earbud headings, a shadow split the stem from the head. The controller tried to close the lid without inserting the pair. | Close small gaps in the observed silhouette before measuring its axis. |
| [08 · Join the outline](08_shadow.py) | The 700 earbud starts passed. In shifted disturbance 286, the rear jaw physically obstructed access to E. | Retract the rear jaw, acquire fresh images after every letter and always plan from visible geometry. |
| [Current controller](../policy.py) | A separate 3,000-episode dry run at development IDs 9,000–9,299 passed all ten cells. All eight selected historical failures still failed in the archived versions and passed in the current one. | Freeze the file before the public draw. Keep the entire holdout separate. |

## Continuing the learning loop

1. Keep published artifacts immutable. Copy `policy.py` into a working candidate.
2. Run `python develop.py round-1 --policy candidate.py --start 25000 --count 24`. Retain the snapshot, complete row log and `feedback.json`.
3. Use `python bench.py shoves --ood --seed 25000 --policy candidate.py --out runs/look` for the relevant failed start. Inspect the successive PNGs, control times, peak contact pair and scoring error. A coding agent should identify the failure in terms of perception, motion or feedback.
4. Edit the program, never the outcome. Do not key on the seed, alter contact parameters to rescue a grasp, change the evaluator or move a task-specific action out of the source budget. Run the old cases first and then try new development starts.
5. Keep rejected changes in the record. Give each new claimed evaluation its own prospective registration and unseen draw.
