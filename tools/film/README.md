# Make It Miss · 12-second loop

For the finished films, visit [GitHub Release v1.0.0](https://github.com/Misakago/make-it-miss/releases/tag/v1.0.0).

| Download | What to watch |
| --- | --- |
| [make-it-miss.mp4](https://github.com/Misakago/make-it-miss/releases/download/v1.0.0/make-it-miss.mp4) | The edited loop with the original soundtrack |
| [learned-throw.mp4](https://github.com/Misakago/make-it-miss/releases/download/v1.0.0/learned-throw.mp4) | The [matched replay](../contrast/README.md) of the training miss and the fitted rule, followed by the 96-scene comparison |
| [trick-uncut.mp4](https://github.com/Misakago/make-it-miss/releases/download/v1.0.0/trick-uncut.mp4) | A [continuous 1× view](../uncut/README.md) of the two-ball task with the same fitted program |

## What the camera shows

[The recorder](record.ts) runs **Teach the throw** in MuJoCo. It records a miss, fits a fourth-order predictor from that trace and requires the proposed rule to pass the app's six paired checks. [The transfer step](../../src/lab/transfer.ts) replaces the task list and scene with those of **Trick shot** while preserving the fitted expressions and release condition. This is a selected demonstration, seed 23897. The [registered evaluation](../transfer/README.md) separately tests 96 single throws.

The arm drops orange into blue, then throws red into white. The scene schedules a downward pull, a rising barrier and a drive reversal. The reversal command arrives at 8.44 s of simulation time. The cups brake before changing direction. The arm starts its swing at 8.83 s and opens at 9.02 s.

| Ball | Contact ends | Ball center crosses rim height | Catch confirmed |
| --- | ---: | ---: | ---: |
| Orange | 5.103 s | 5.339483 s | 5.98 s |
| Red | 9.023 s | 9.397826 s | 10.04 s |

**8.5 mm** is the horizontal distance between the red ball's center and the white cup's center when the ball descends through the rim plane. The simulator locates that crossing between adjacent physics samples. The ball can move inside the cup afterward. The final catch requires both balls to stay in their cups for 0.5 s.

## Reading the loop

[The edit](sequence.ts) opens about 6 ms after the red ball leaves the gripper. At two seconds it jumps back to the earlier slip. The closing swing leads into the opening flight across the loop boundary. Within each shot, simulation time moves forward at a variable rate. The edit skips parts of the trial between shots.

| Screen time | Approximate simulation time | View |
| --- | --- | --- |
| 0–2 s | 9.029–10.040 s | Red in flight, then a close view tracking the white cup |
| 2–4 s | 0.844–1.246 s and 1.780–3.019 s | Orange slips free and the fingers close again |
| 4–7.5 s | 3.019–5.980 s | The camera pulls back for the barrier and follows the drop into blue |
| 7.5–10 s | 6.510–8.754 s | Red pickup and an overhead view of the two drives reversing |
| 10–12 s | 8.754–9.029 s | Wide title shot and the start of the throw |

The recorder samples rigid-body poses every millisecond and checks them against the 100 Hz control frames. Each video frame uses the nearest recorded pose. The camera moves independently. Dots trace earlier ball positions and arrows indicate the cups' measured Y motion.

## Rebuild the picture

Use Node.js 22, Chrome with WebGL 2 and FFmpeg with libx264 on PATH. Run these commands from the repository root.

```sh
npm ci
npm run dev
```

Leave Vite running. In a second terminal at the repository root, run the following commands. Set `ORIGIN` if Vite uses a different URL from `http://127.0.0.1:38905`.

```sh
node tools/film/render.mjs --sheet
node tools/film/render.mjs
```

The optional first command generates contact sheets. The second writes `.render/film/picture.mp4` and `.render/film/cover.png`. Defaults are 360 silent H.264 frames at 1080 × 1080 and 30 fps. Both commands write the fitted parameters, program and simulation event times to `.render/film/take.json`. To inspect a shot, open `/tools/film/index.html?t=1.1` on the Vite server. The query uses seconds of screen time.

## Captions and sound

Run `node tools/film/captions.mjs` from the repository root to regenerate ten UTF-8 SRT sidecars. Each edit gets English, Simplified Chinese, Traditional Chinese, Japanese and Korean captions. The files are named `out/captions/make-it-miss.<language>.srt` and `out/captions/learned-throw.<language>.srt`, using `en`, `zh-CN`, `zh-TW`, `ja` and `ko`. Select the matching file in your player. English graphics are already part of the picture.

The release includes the final stereo mixes for both edits. The original music and sound-effect stems and their generation metadata are private. The picture and caption commands work without them. [The mix script](mix.mjs) documents the cue times, level adjustments and AAC export. It requires the original WAV files to reproduce the sound. Download the finished MP4s above to hear the mixes.
