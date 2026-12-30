# Matched throw replay

Download [learned-throw.mp4 with the finished stereo mix](https://github.com/Misakago/make-it-miss/releases/download/v1.0.0/learned-throw.mp4) from [GitHub Release v1.0.0](https://github.com/Misakago/make-it-miss/releases/tag/v1.0.0). The release also includes the [12-second loop](../film/README.md) and the [continuous two-ball run](../uncut/README.md).

This 7.5 s comparison replays **the same training input** with two programs from the [frozen comparison](../../experiments/transfer/trial/frozen.json). The renderer reads the fitted rule directly. Only the closing chart uses the [96 unseen simulated throws](../../experiments/transfer/trial/rows.jsonl). Read the [transfer report](../transfer/README.md) for the handwritten comparison and limits.

## Rebuild the picture

Use Node.js 22, Chrome with WebGL 2, FFmpeg with libx264 and ffprobe on PATH. From the repository root run `npm ci`, then `npm run dev`. In a second terminal run `node tools/contrast/render.mjs`. Set `ORIGIN` if the server uses a URL other than `http://127.0.0.1:38905`.

- `.render/contrast/learned-throw.mp4` is the silent picture master. It contains 225 frames at 1080 × 1080, 30 fps, H.264 High, BT.709, yuv420p and fast start.
- `out/learned-throw.jpg` is frame 146, when the second offset first appears.
- `.render/contrast/sheet.jpg` contains 16 frames decoded from the MP4. The neighboring `timing.json` contains the measured events and chart counts.

**Rendering also copies the silent master to `out/learned-throw.mp4`, replacing any existing file at that path.** Keep the release download elsewhere. Inspect individual frames at `/tools/contrast/index.html?frame=146`. Add `&draft` to reduce rendering resolution.

## Captions and sound

Run `node tools/film/captions.mjs` from the repository root to generate SRT files for both edits. This film's files are `out/captions/learned-throw.<language>.srt`, with `en`, `zh-CN`, `zh-TW`, `ja` and `ko` available. The sidecars use screen time.

The release mix was made after rendering. [The mixer](../film/mix.mjs) in `--contrast` mode copies the picture stream from the silent master and adds stereo AAC audio. The music and sound-effect stems and their generation metadata are private. The public scripts reproduce the picture and captions without those files. Use the release download for the finished soundtrack.

## Timeline

The two columns share one slow-motion playhead and identical cameras. Both episodes run to completion. The film shows an excerpt from simulation time 3.640 to about 4.350 s. Each displayed pose is a recorded 1 ms integration sample. The exporter checks the 100 Hz control poses against these samples and verifies that both cup positions agree at every millisecond shared by the runs. Dotted trails mark past measured ball positions at 20 ms intervals.

| Video frame | Screen time | Event |
| ---: | ---: | --- |
| 0 | 0.000 s | Original second-order rule and learned fourth-order rule |
| 19 | 0.633 s | Original opening command at simulation time 3.740 s |
| 56 | 1.867 s | Learned opening command at 3.880 s, 140 ms later |
| 96 | 3.200 s | Both cameras cut closer to the rim |
| 105 | 3.500 s | Original ball clips the lip |
| 126 | 4.200 s | Original horizontal offset at rim height, 122.4 mm |
| 146 | 4.867 s | Learned horizontal offset at rim height, 5.6 mm |
| 174 | 5.800 s | Registered evaluation replaces the training replay |

The gripper loses contact 3 ms after each opening command. The original ball deflects before its center descends through the rim plane at 4.189014 s. The fitted rule's throw crosses at 4.257114 s. Each offset measures the horizontal distance between the centers of ball and cup at that crossing. The simulation interpolates the crossing between adjacent integration samples. The graphic reveals each value on the first displayed sample at or after the crossing.

The closing chart uses manifest order, left to right and top to bottom. A dot is a catch and an orange cross a miss. The handwritten comparator also caught 96 of 96. The six candidates include the original predictor and five recalibrated predictors of orders two through six.

## Repository preview

The silent README preview uses the first 5.6 seconds of the matched replay. Its still alternative is the cover exported by the renderer. Browsers that request reduced motion receive the still.

```sh
ffmpeg -i .render/contrast/learned-throw.mp4 -an -t 5.6 -vf "fps=15,scale=560:560:flags=lanczos" -c:v libwebp_anim -quality 70 -compression_level 4 -loop 0 docs/learned-throw.webp
```
