# Two dots

A 12-second, 150 BPM cut about a robot simulation. The before-and-after numbers in the opening come from the [paired cue study](../../../../five/analysis/cue/protocol.md). The 4,405-byte program passed all 128 layouts with dark speaker disks. With only those disks recolored to match the earbud shells, it failed before its first valid movement on every layout. The disks have no collision response. This result applies to the tested simulator and controller.

## Build the silent picture

Use the project's pinned Python environment, Node dependencies, Playwright Firefox with WebGL, FFmpeg and FFprobe. Run at the repository root. All intermediates stay under `.render/frontier-film/`. No credentials, dev server or remote assets are needed.

```sh
python -B tools/five/frontier/film/record.py
node tools/five/frontier/film/stage.mjs
node tools/five/frontier/film/picture.mjs
node tools/five/frontier/film/check.mjs
```

`record.py` accepts `--policy PATH` for a local copy of the identical 4,740-byte revision. It checks the study summary, compressed rows, image archive, case ID, initial state, material hashes, RGB differences, controller digest and commanded targets. It executes only the revised controller on the known shell-colored layout at index 0. The worker gets the archived first image and fresh MuJoCo renders thereafter. `measurement.json` logs whether this machine also renders each original opening image byte for byte. On the production machine both matched.

`stage.mjs --preview` makes a camera sheet. Omit the flag to render the 1440-pixel plates. `picture.mjs --proof` checks selected title frames against those plates. The full render produces `picture.mp4` (1080 square, 30 fps, H.264 High, 4:2:0, BT.709), `poster.jpg`, `contact.jpg`, five WebVTT tracks under `captions/`, `report.json`, `cameras.json` and `source-frames.csv`. The cues describe the separate soundtrack in the mixed edition. `check.mjs` verifies the source references, grip loads, slot poses, lid timing, stream, captions and 48 decoded picture samples.

## What each cut shows

| Output frames, inclusive | Evidence |
| --- | --- |
| 0–47 | One physical opening pose in the replay viewer. The material changes at frame 24. Only one of the two disks is in this close-up. |
| 48–95 | One continuous crop from the archived 1040 × 768 RGB pair. Each lens magnifies a 17 × 17 source region with nearest-neighbor sampling. White replaces black at frame 84. |
| 96–119 | The highlighted cells mark the exact differences. In this pair, 60 + 63 = 123 of 798,720 pixels changed. Across the study, the range was 114–126. |
| 120–167 | Measured silhouettes, rotated into each earbud's local frame. The crosses show centroids of the filled masks. The arrows indicate the mean offset of pixels more than 4 mm below center. The left and right outlines come from successive observations at 0 and 3.46 seconds. |
| 168–215 | Left earbud at 0.55–2.75 simulation seconds. Both pads carry load at frame 180. The angle cuts at frame 192. |
| 216–275 | Right earbud at 3.97–6.32 seconds. Both pads carry load at frame 228. The judge detects both earbuds seated by frame 264. The byte counts refer to the entire five-task programs. |
| 276–311 | Lid push. Finger contact at frame 294, lid within three degrees of closed at frame 300. |
| 312–359 | The known replay passed with three images and 22 moves. The optional edition replaces this final card with separate fresh-layout results. |

The action shots sample 10 ms rigid-body recordings. Camera targets are smoothed. The objects retain their exact sampled poses. Cuts skip transit and vary playback speed. The known replay contributes to no registered score.

## Sound and delivery

The public MP4 combines the recorded poses with a new 12-second Sound soundtrack and the isolated servo, contact and switch sounds from the first film. The click at 3.2 seconds illustrates command rejection. Sounds are editorial cues. The physics engine does not simulate sound.

Run `node tools/five/frontier/film/mix.mjs` to mix the known-case cut, or append `--scores` to mix a verified fresh-layout cut after rendering it. The script expects private audio stems at `.render/frontier-film/bed.wav` and `.render/film/{servo,cup,clicks}.wav`. It targets −14 LUFS integrated, measures the decoded AAC and checks that the MP4 decodes. The release includes the finished audio. The repository excludes original audio stems.

## Optional fresh-layout edition

Supply a completed [supplementary archive](../OOD.md) with all four cells and their original files. Use the same directory in both commands. Add `--python=path/to/python` to select a specific interpreter.

```sh
node tools/five/frontier/film/picture.mjs --scores=PATH_TO_ARCHIVE
node tools/five/frontier/film/check.mjs --scores=PATH_TO_ARCHIVE
```

This writes to `.render/frontier-film/scores/` and reuses the original plates. The scripts check the candidate hash and invoke the experiment's offline verifier. Pilots, primary scores and incomplete archives are rejected. Only the two earbud cells are displayed, in standard then shifted order, each with its own denominator of 1,000. The new layouts differ from the original 128. This is an independent test of the newer program. The two studies do not provide a paired estimate of the improvement.

