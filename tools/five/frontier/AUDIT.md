## What the offline kit covers

The three frozen Python policies use the same thirteen apparatus files. Each primary draw has five tasks, standard and shifted starts, and 5,000 trials per group. The project requires more than 99% observed success separately in all ten groups. Report each draw separately. Different starts prevent attributing a change in the totals to a specific edit.

| Draw | Source bytes | drand round | Registration SHA-256 |
| --- | ---: | ---: | --- |
| Original | 4,050 | 6,773,846 | `5c050bd3e6267bbe4034a46341c1dd40d6dc5ae2a5e8809895a94d81a1d8ecc9` |
| Revision | 4,405 | 6,773,996 | `0d25a5768b31e85f015ae0dd1043bb367e1f7cfc2a1b889134b36b941ebc8e84` |
| Frontier | 4,740 | 6,774,146 | `ffd83462b491662b794f3b449ae4663b9c5974090ffae708d661a8420573eb12` |

The original summary digest is `dcc1daeb9a0fe89d8f7c194956998007db8d044a434e769a9b2d7a0c9540a6ad`. The separate four-cell plan digest is `c351078946a80bc6727973be482e8977e45242e8667d6e4595e6b1690b067642`.

## Check the extracted files without a network connection

Use a fresh directory and run commands from its root. Before running bundled code, compare the ZIP digest with an independently obtained release digest. A checksum inside the ZIP cannot establish its origin.

~~~sh
python -B tools/five/frontier/bundle.py --check
~~~

This command uses only the Python standard library. It verifies the allowlisted files against `SHA256SUMS`, checks source pins, rebuilds the seed schedule for every primary draw and rechecks each ordered row, checksum, pass fields and group summary. It checks the two later evidence seals and selected supplementary digests. It prints the digest of `SHA256SUMS` itself. Supply a known digest with `--expect-manifest` to pin it independently. The checklist excludes its own file. Run it in a clean extraction because unlisted local files lie outside its scope.

The recorded randomness must match the SHA-256 of the included signature bytes. That check does not authenticate drand signatures. To establish provenance independently, compare the recorded values and registration digests with the pre-draw publications. The exact drand URLs are in the three registration files.

The following commands exercise the original log readers. The two assembly steps create local copies from the included bytes, solely to keep each controller beside its own registration. They never contact a service or issue a draw.

~~~sh
python -B five/verify.py --out five/evidence/primary
python -B tools/five/archive_stress.py verify
python -B tools/five/assemble_followup.py --expect-registration 0d25a5768b31e85f015ae0dd1043bb367e1f7cfc2a1b889134b36b941ebc8e84
python -B five/runs/next-rig/five/verify.py --out five/next/evidence/primary
python -B tools/five/frontier/assemble.py --expect-registration ffd83462b491662b794f3b449ae4663b9c5974090ffae708d661a8420573eb12
python -B five/runs/frontier-rig/five/verify.py --out five/frontier/evidence/primary
~~~

## Check the other evidence

For these commands use CPython 3.12.16 with the versions in `five/requirements.txt` already installed. No third-party binaries are included. If you have compatible wheels and their dependencies locally, an offline installation is possible with `python -m pip install --no-index --find-links wheels -r five/requirements.txt`.

Read `five/frontier/WALKTHROUGH.md` for a bilingual guide to the program. The separate `five/analysis/clearance/README.md` discusses the effect of changing placement order. Its website recordings and optional frame ZIPs are outside this kit.

The generated kit README provides the exact additional seal commands, including the third pulse and manifest pins. Each later seal covers the camera study and re-renderings. The second also covers the wider-push pairs. The first draw retains the rejected camera pairing alongside its corrected replication. The first recheck has a report only. Its separate full trace download is outside this kit.

~~~sh
python -B tools/five/capture_once.py verify --out five/evidence/stress --primary five/evidence/primary
python -B tools/five/repair/transfer.py verify --out five/next/evidence/transfer
python -B tools/five/frontier/clearance.py verify --out five/analysis/clearance
python -B tools/five/frontier/rail.py verify
python -B tools/five/frontier/margins.py
python -B tools/five/repair/cue.py verify --out five/analysis/cue/evidence
python -B tools/five/frontier/revisit.py verify --out five/analysis/cue/revisit
python -B tools/five/repair/layouts.py
python -B tools/five/repair/layouts.py --revision
python -B tools/five/repair/layouts.py --frontier
~~~

The camera studies, 320 wider-push pairs, 128 speaker-paint pairs and four extra groups of 1,000 remain separate from the primary scores. The earbud revisit and clearance study reuse known cases. The layout reports stratify existing scores. The clearance study keeps compact paired records here. Its four large image ZIPs are separate downloads. See `tools/five/frontier/CLEARANCE.md` for the optional replay using those files.

## Check the 10,000 recovery replays

`five/frontier/CONTACTS.md` explains the measurement. The third draw's two recovery groups were simulated again with a monitor. The recorded force-onset position and the judge's earlier placement position are different reference points. The monitor reports displacement, contacts and renewed grasps in the new simulations. These measurements do not revise the primary records or establish how far external force alone moved an object.

The standard-library `bundle.py --check` streams each of the 10,000 replay rows alongside its primary row. It checks identifiers, source and replay checksums, changed fields, outcome lists and the counts and minima in `five/analysis/pulses/summary.json`. Differences in observations, commands, scores or outcomes are counted. Missing measurements on a host error stay missing. The following native verifier also checks event timing, logged travel and agreement with the new judge logs, without opening a renderer.

~~~sh
python -B tools/five/frontier/pulses.py verify
~~~

An independent re-execution of all 10,000 starts requires native OpenGL and substantial time. Use new work and result directories. The first command resumes interrupted work. The second verifies the new evidence against its own summary. Compare both reports and keep any differences.

~~~sh
python -B tools/five/frontier/pulses.py run --jobs 1 --work repeat-work --out repeat-pulses
python -B tools/five/frontier/pulses.py verify --out repeat-pulses
~~~

## Recreate the five selected scenes

`five/frontier/SELECTION.md` fixes the first shifted trial of each task regardless of outcome. To create your own renders, choose an unused directory and run the first command with OpenGL. The second uses the resulting photographs to verify the commands and replay physics without a renderer. A reconstruction that disagrees on a command or score stops. The primary record remains authoritative.

~~~sh
python -B tools/five/first_take.py --build --folder local-scenes
python -B tools/five/first_take.py --verify --folder local-scenes
~~~

## Optional isolated RGB replay

These commands feed retained images to the frozen policies without stepping physics. The revisit also verifies the earlier controller. The extra study retains the first two attempts and every failure per group. An exact action mismatch on another runtime leaves the archived score unchanged.

~~~sh
python -B tools/five/frontier/revisit.py verify --out five/analysis/cue/revisit --pixels
python -B tools/five/frontier/stressors.py verify --out five/frontier/evidence/extra --pixels
python -B tools/five/repair/pen_diagnosis.py --pixels
~~~

To check one downloaded website episode, pass its ZIP directly to the local checker. This replays accepted commands using only the matching local policy. A matched first-command rejection in the 4,405-byte earbud intervention remains a failed trial. This check cannot authenticate a ZIP or certify the physical score.

~~~sh
python -B tools/five/receipt.py episode.zip
~~~

The reference-line diagnostic reuses 128 of the third camera study’s layouts. Each one was simulated in four conditions. The bundle checker links the inputs, script, summary, image archive and row hashes. The separate `rail.py verify` command checks all four versions of every initial image, re-derives the counts and verifies links to the previous camera records. It cannot reconstruct the later physical trajectories from the hashes.

The marker diagnosis also supports a full native replay with an OpenGL context.

~~~sh
python -B tools/five/repair/pen_diagnosis.py
~~~

Only recorded fields can be audited from the logs. Most rows store digests in place of pictures, contacts and full body poses. Native rendering and floating-point differences can affect a new run. The experiment uses a calibrated MuJoCo scene, Cartesian grippers and task-specific judges. It establishes no result on physical hardware or external certification.

## Rebuild the ZIP

From a complete source checkout, inspect the required inputs, then build once. The builder reads only explicitly named files, uses a fixed order and timestamps, and refuses an existing target. The normal output is `out/five/three-draws-audit.zip`. The extracted kit can rebuild itself to a new path with `--out`.

~~~sh
python -B tools/five/frontier/bundle.py --inspect
python -B tools/five/frontier/bundle.py
~~~

The development-only flag `--partial` requires an explicit `--out NAME.partial.zip` for builds. It omits the later draws and their dependent reports, even when available. The development file is never a three-draw result. Repository guides may reference the full source tree, development histories, videos or website. Those materials are outside this evidence kit.
