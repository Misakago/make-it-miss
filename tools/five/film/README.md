# Where the 16 seconds came from

[Watch the film](../../../public/five/film.mp4) · [Open the paired experiment](https://make-it-miss.togetherconsider.workers.dev/five/?learn=1) · [See the camera control](https://make-it-miss.togetherconsider.workers.dev/five/?ablation=1)

The 480 output frames use actual MuJoCo poses from [the supplied examples](../../../public/five/examples/manifest.json). The external view has new lights, materials and camera moves. The small inset during the repair shows the controller's second RGB image. We cut time, hold a frame behind the code and speed up selected movements. The robot, pieces and contacts all come from the simulation.

| Time | What is shown | Evidence |
| --- | --- | --- |
| 0–2.4 s | Two letters slide out of place. | `once`, the [first program](../../../five/history/01_once.py), shifted development seed 1. The close-up shows one of the pushes. |
| 2.4–4 s | Two lines added to the sensing loop. | An excerpt of the [first patch](../../../five/history/02_rescan.py). The full edit also handles retraction and deciding what to correct. |
| 4–8 s | Pick A and J up again. | `rescan`, the same starting image, first 32 commands and two pushes. The counts 0/32 and 31/32 come from the [development logs](../../../five/history/index.json). |
| 8–14.2 s | Turn a layer, insert a second pen and seat the earbuds before closing the lid. | The frozen policy in `cube-standard`, `pens-standard` and `earbuds-standard`. Each is a separate development example. |
| 14.2–16 s | The final version restores JEPA. | `shoves-ood`. The text reports the lowest observed success rate across all ten groups in the [registered run](../../../five/evidence/primary/summary.json). |

**The footage uses development layouts.** The 50,000 held-out trials are reported as counts. The [edit list](https://github.com/Misakago/make-it-miss/releases/download/v2.0.0/source-frames.csv) names the archive, its digest and the simulation sample behind each output frame. Shots can be inspected at normal speed in the browser.

## Rebuild the images

Run from the repository root after `npm ci`. Use FFmpeg and ffprobe on the path, Playwright Firefox with WebGL 2, and a local Chrome installation for the type compositor. The pinned dependency tree includes Sharp. The files under `.render/` are working files.

```sh
npx playwright install firefox
node tools/five/film/render.mjs --render
node tools/five/film/review.mjs
node tools/five/film/cuts.mjs
node tools/five/film/picture.mjs
node tools/five/film/captions.mjs
```

`review.mjs` checks every rendered frame against the timestamps and poses. `cuts.mjs` verifies the rushes and writes `.render/five-mix/source-frames.csv`. `picture.mjs` validates the policy file, the historical patch text and the score table before producing the silent picture. Different GPU drivers and font rendering can change the encoded bytes. `cover.mjs` and `fallback.mjs` make the sharing image and paired stills.

The soundtrack uses original generated music, English narration and sound effects. The release contains both the narrated film and a cut without speech. The individual WAV recordings are private working materials. [mix.mjs](mix.mjs) documents timing, gain, spatial placement, filtering and two-pass loudness normalization. The caption generator writes five WebVTT files and matching SRT files.

## Reconstruct the camera comparison

After installation of [the Python requirements](../../../five/requirements.txt), run the following from the repository root.

```sh
python -B tools/five/film/ablation.py
node tools/five/film/ablation.mjs
```

The first command resimulates recovery layout zero in the [separate camera experiment](../../../five/evidence/REPLICATION.md). The second verifies the traces against the archived rows and renders the comparison card. Strict checks can reject pixel differences between renderers. The exact pair used for publication is [preserved here](../../../public/five/camera).
