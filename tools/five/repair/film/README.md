# One failed trial

The [original evaluation](../../../../five/evidence/primary/summary.json) recorded 49,999 passes in 50,000 simulated trials. The only failure was `shoves-standard`, zero-based index 1371. [The paired replay](../../../../public/five/repair/comparison.json) uses the same start and applied forces. The 4,405-byte revision was written after examining this failure. Its pass here is a **retest on a known case**. The original score stays unchanged.

| Film time | Source |
| --- | --- |
| 0–2 s | First unsuccessful attempt to pick up the touching pair. The fingers press on different letters. |
| 2–4 s | Five more attempts from the same run. The clock follows the recorded simulation time across cuts. |
| 4–5.6 s | Return to the shared fifth image, [14.36 s](../../../../public/five/repair/before-4.png). The masks share an edge on two adjacent rows. The inset enlarges 12 × 12 source pixels. |
| 5.6–7.2 s | The original foreground mask. The merged outline passed the test for J. The reticle shows the actual commanded grasp center. |
| 7.2–9.2 s | Two consecutive lines from [the patch](../../../../five/next/policy.py). The byte counts include the complete Python files. |
| 9.2–10.4 s | The revised controller separates hue bands before reading strokes. The reticle moves to the chosen E grasp. Colors vary by layout. |
| 10.4–14 s | The patched replay picks up E and then P. Both programs issued the same first 37 commands. |
| 14–16 s | The patched result settles. The camera eases over the final recorded pose. The count returns to the original evaluation. |

## Rebuild the silent picture

Use the repository's Node dependencies, [Python requirements](../../../../five/requirements.txt), Playwright Firefox with WebGL 2, FFmpeg with libx264 and ffprobe. From the repository root run

```sh
npm ci
npx playwright install firefox
node tools/five/repair/film/stage.mjs
node tools/five/repair/film/picture.mjs
node tools/five/repair/film/check.mjs
```

Use `--python=path/to/python` on the second Node command to choose a virtual environment. For quick review `stage.mjs --preview` builds only a low-resolution camera sheet. Once the full stage has run, `picture.mjs --proof` builds a contact sheet without encoding. The compositor closes its browser before starting FFmpeg. All scene files and fonts load locally.

The [stage](stage.ts) renders [before](../../../../public/five/repair/before.r5z) and [after](../../../../public/five/repair/after.r5z) with an external observer camera. It changes speed, framing and lighting. Each output pose uses a single archived sample. The [measurement script](evidence.py) checks image streams, OpenCV contours, targets, contact intervals and lift heights against the saved pair. It measures the two-pixel seam in the RGB masks. That observation alone does not establish physical contact between E and P.

The working directory `.render/repair/` contains `picture.mp4` (1080 × 1080, 30 fps, 16 s, no audio), `poster.jpg`, `contact.jpg`, `source-frames.csv`, `cameras.json` and `report.json`. The CSV links each output frame to the source name, SHA-256 digest, sample and timestamp. For the graphics section, source index 4 refers to the fifth RGB image. The checker also decodes the video and compares representative frames with the pre-encode images. Pixel values can vary with GPU drivers and font rendering.

## Optional transfer ending

After rendering the same plates, build a second cut in `.render/repair/transfer/` with its own video, contact sheet, manifest and five WebVTT tracks.

```sh
node tools/five/repair/film/picture.mjs --transfer
node tools/five/repair/film/check.mjs --transfer
```

Both commands run the [paired archive verifier](../transfer.py) before accepting the scorecard. They default to `five/next/evidence/transfer` and accept `--evidence=DIR` and `--python=path/to/python`. The pictures use identical samples and camera positions. Only the titles change from 12 s onward. At 14 s the camera remains on the known replay while the numbers switch to the **separate** experiment.

The original and revised programs each attempted 320 fresh letter layouts. The range of push directions widened from ±0.27 radians (about ±15.47°) to ±60°. Passes rose from 264 to 295. The revision recovered 33 failures and lost 2 previous successes. Both programs passed 262 layouts and failed 23. These paired results are separate from the registered 50,000 trials.

## Sound and captions

The [finished clip](../../../../public/five/repair/film.mp4) has an original generated soundtrack and timed effects. [mix.mjs](mix.mjs) places jaw clicks on all six misses, leaves room around the camera close-up and times each successful grip and landing to the footage. The sound is illustrative. MuJoCo did not record it. There is no narration. [Five subtitle tracks](../../../../public/five/repair/captions) include the visual story and sound cues.

The raw 48 kHz stereo sources stay in the editing workspace. With your own `.render/repair/bed.wav` and `.render/film/{clicks,cup,servo}.wav`, `node tools/five/repair/film/mix.mjs --transfer` makes `out/five/one-miss-320-pairs.mp4` with the wider-push ending. Omit the flag for `out/five/one-in-50000.mp4` with the original ending. To hear the released mix use the finished clip. This build measured −13.96 LUFS integrated and −1.71 dB true peak after AAC encoding. Both the silent render and the finished file have video packet hash `76c1a575362edf545ef6089f27b13fcf5d4f9ff6c7eeca1b4c60b8ad0855dc6e` when checked with `ffmpeg -v error -i FILE -map 0:v:0 -an -c copy -f hash -hash sha256 -`.
