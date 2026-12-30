# First take

This 16-second film shows one 4,740-byte RGB controller performing five tasks in MuJoCo. We chose [the selection rule](../../../five/frontier/SELECTION.md) before the public draw. For each task, show **trial 1 of the shifted group**, including any failures. That means archive index 0 in seed order, regardless of which worker finished first.

“First take” describes how we selected the trials. The film cuts between moments and changes playback speed. The moving camera shows reconstructed poses from outside the simulation. The controller saw only its RGB observations. On a site hosting the release, open `/five/?film=first` to watch or `/five/?take=1&task=cube` to inspect all five trials in 3D.

## Audit the release offline

Keep `film-evidence.zip`, `first-take.mp4`, [`one-miss-320-pairs.mp4`](../repair/film/README.md) and [`123-pixels.mp4`](../frontier/film/README.md) together. Use the original files from the same release. A social network may recompress a video or change its timestamps. Compare the ZIP digest with the release checksum first.

From the repository root, with Python, Pillow, FFmpeg and FFprobe installed, run the following command. It does not use a browser, simulator or network connection.

```sh
python -B tools/five/film_evidence.py --check --dir path/to/downloads
```

The [verifier](../film_evidence.py) checks the three MP4s against their receipts, including the H.264 bitstreams and video packet clocks. It also checks all ZIP members, every CSV source reference, the recorded 10 ms clocks, controller input and command digests, scorecards and caption timing. The package contains no MP4s or audio stems.

To inspect a moment, find its zero-based output frame in `first-take/source-frames.csv`. Look up the recording under `first-take/inputs/`. For an R5V1 recording, `source_frame` is the pose index and `source_s` is the elapsed simulation time from the first pose. Match that output frame to `f` in `cameras.json` for the observer camera. The final card references `first-take/summary.json`.

The ZIP includes the five replay files and **every controller image** for these reconstructions. Its `first-take/inputs/manifest.json` records any differences from the original observations. The full experiment archives are required to independently recount outcomes.

## Rehearse

Install the project dependencies with `npm ci` and Playwright Firefox with `npx playwright install firefox`. A browser with local WebGL support is needed. The stage and picture scripts intercept browser requests locally. No dev server is required.

```sh
node tools/five/first-take/stage.mjs --dev --preview
node tools/five/first-take/stage.mjs --dev
node tools/five/first-take/picture.mjs --dev
node tools/five/first-take/check.mjs --dev
```

Rehearsal uses the published development examples under `public/five/frontier` and writes exclusively to `.render/first-take/dev`. The card at the end of this version has no study score. A missing development input holds its original time slot with an unavailable message. To rehearse that card after generating the plates, add `--missing=earbuds --proof` to the development picture command. The result goes in the `incomplete` subdirectory.

## Render the selected study trials

Use the completed third [primary study](../../../five/frontier/SELECTION.md) in `five/frontier/evidence/primary/` and the pinned [Python dependencies](../../../five/requirements.txt). Never point the renderer at a live run.

For the exact film inputs, copy `first-take/inputs/` from the verified ZIP into `.render/first-take/inputs/`. The [input verifier](../first_take.py) expects only the reconstruction manifest, R5V1 files and PNGs. It runs the controller in isolation on the saved images, advances the native physics and checks the recorded poses. This step needs no OpenGL context.

```sh
python -B tools/five/first_take.py --verify
```

Alternatively, start from the study archive and use `python -B tools/five/first_take.py --build` with a working MuJoCo camera and a **new** input directory. This command constructs and verifies all five replays. A fresh camera render can change the RGB and transcript digests across machines. All other trial fields must agree. If reconstruction fails, keep the original trial and disclose the gap. Never replace it with another layout.

Render the observer views, composite the titles and run the picture checks.

```sh
node tools/five/first-take/stage.mjs --evidence=five/frontier/evidence/primary
node tools/five/first-take/picture.mjs --evidence=five/frontier/evidence/primary
node tools/five/first-take/check.mjs --evidence=five/frontier/evidence/primary
```

The output directory is `.render/first-take/`. Optional `--preview` on the stage command writes a reduced contact sheet. Inclusive `--from=F` and `--to=F` are for camera adjustments. The picture command accepts `--proof` to inspect the typography on selected full plates. Run the full picture command and checks after any changes.

- `source.mjs` verifies the policy hash, all ten compressed archives, every row's task and index, per-cell pass counts, and the five selected source receipts. It checks the R5V1 timeline and hashes, recomputes each replay's command, RGB and interleaved transcript digests and records any RGB or transcript differences against the originals. Other changes to results, including a different outcome, stop the build.
- `stage.ts` uses the recorded grip commands, body poses and disturbance times. Only the camera target is smoothed. Each output picture selects a single recorded 10 ms sample. A failed trial keeps its slot, gets an overview camera and carries an explicit failure caption. A missing study input stops the build.
- `picture.mjs` produces `picture.mp4` (1080 square, 30 fps, H.264 High, BT.709, 4:2:0, no audio), `poster.jpg`, `contact.jpg`, `captions/*.vtt`, `source-frames.csv`, `cameras.json` and `report.json`. The five sidecars include cues for the mixed version. The lower-right count is the number of RGB requests up to the displayed source time. The closing card reports **50,000 / 50,000 trials passed** and 5,000 passes in each of 10 groups. This wording requires every archived trial to have passed. Otherwise the renderer shows the smallest pass count among the ten groups.
- `check.mjs` reads back the source hashes, timestamps, geometry at selected action beats, stream settings and all five subtitle timelines. It checks every decoded frame at reduced resolution against 90 saved pre-encode frames and 390 references recomposited from the plates and titles. R5V1 contains body poses. The visible insertion and lid timing checks describe geometry, independent of any force measurements in the simulator.

## Mix, package and check the site

The release includes mixed audio. The source music and effect stems are private. The [mix script](../first_take_mix.mjs) documents the edit and loudness settings. With those local stems available, run `node tools/five/first_take_mix.mjs` to copy the video track into `out/five/first-take.mp4` and add stereo AAC. The optional `--dev` flag writes a separate `.render/first-take/first-take-preview.mp4`.

For release maintainers, keep the final picture directories under `.render/repair/transfer/`, `.render/frontier-film/scores/` and `.render/first-take/`, plus their source assets, the completed public study archives and the three mixed MP4s under `out/five/`. These commands create and check `out/five/film-evidence.zip`.

```sh
python -B tools/five/film_evidence.py
python -B tools/five/film_evidence.py --check
```

Packaging compares each silent master with the render report and its mixed MP4. It requires matching Annex B video bytes and presentation and decode timestamps. It checks intermediate WebGL plate digests when the plate directories are present. The ZIP uses a fixed member order and timestamps. Rendering on another GPU may still produce different pixels.

The website uses `/five/first/film.mp4`, `cover.jpg` and `captions/*.vtt` alongside the selected replay assets. Once the staged site is running locally, run the browser check with its origin. It verifies the film player, five replay downloads against the primary records, mobile layouts in five languages and the return to standard trials.

```sh
node tools/five/first-take/browser-check.mjs http://127.0.0.1:4173 --out=.tmp/first-qa
```

The check defaults to Playwright Chromium. Use `--firefox` or `--webkit` for the corresponding installed browser. Omit `--out` to skip saving screenshots and ZIP receipts.

## Edit timeline

| Output frames | Content |
| --- | --- |
| 0–71 | Two hands turn the top layer of a single-axis cube. |
| 72–143 | First pen enters the cup, then the second turns upright and joins it. |
| 144–215 | The second earbud goes into its slot. The gripper closes the case. |
| 216–287 | Four placements in the policy's actual order. |
| 288–335 | Both logged disturbances in the separate shoves task. |
| 336–413 | Regrip of the second displaced letter, followed by the last placement. |
| 414–479 | Evidence card, or a development-only notice in rehearsal. |

The table describes completed actions for successful examples. A selected failure always takes precedence over this shot list.
