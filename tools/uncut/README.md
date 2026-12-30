# Trick shot in one take

This silent recording follows one run of the browser's MuJoCo simulation, seed 23897. It uses [the same recording function](../film/record.ts) as the 12-second film. The browser fits a timing rule from one failed throw, checks the proposed edit on six scenes and carries the accepted rule into a two-ball challenge. The gallery's standalone Trick shot uses a separate handwritten rule. A single virtual camera moves from the first grasp to a view into both cups. The run includes a forced slip at control tick 95, a barrier command at tick 313 and a drive reversal command at tick 844. The cups brake before their direction changes.

## Reproduce

Use the project's locked npm dependencies, Chrome with WebGL 2, and FFmpeg with libx264 and ffprobe on PATH. From the repository root, start Vite with `npm run dev`. In a second terminal run `node tools/uncut/render.mjs`. Set `ORIGIN` if the server uses a URL other than `http://127.0.0.1:38905`.

- `out/trick-uncut.mp4` is the 1080 × 1080, 30 fps, H.264 High, BT.709, yuv420p fast-start video with no audio stream.
- `out/trick-uncut.jpg` is frame 279 at 9.30 s, during the second free flight.
- `.render/uncut/timing.json` records event times in seconds, horizontal offsets in metres, the selected fit and the resulting program.

Open `/tools/uncut/index.html?frame=279` on the Vite server to inspect a particular frame. Add `&draft` for a lower-resolution preview. Export runs at device scale 1 and supersamples the 3D view before adding the typography.

## Reading the recording

The experiment runs once and records 1,005 poses, including reset and the terminal state. Each 30 fps video frame n displays the recorded control tick nearest to `100 × n / 30`, capped at tick 1004. The resulting 3, 4, 3 tick cadence keeps the trial at 1×. The clock shows the actual sampled simulation time in minutes, seconds and hundredths. Only the camera is interpolated.

The orange ring is the controller's current aim. Pale dots mark past measured ball centers every 30 ms from the first recorded sample after detachment through the rim crossing. They are reprojected into the current camera and fade after entry. Each displayed offset is the horizontal distance between ball and cup centers when the ball center crosses the rim plane, computed by the simulation between physics substeps.

| Ball | Detached | Rim crossing | Offset | Catch confirmed |
| --- | ---: | ---: | ---: | ---: |
| Orange | 5.103 s | 5.339483 s | 6.8 mm | 5.98 s |
| Red | 9.023 s | 9.397826 s | 8.5 mm | 10.04 s |

At 10.04 s the trial ends with both balls retained. The clock stops and the label changes to **FINAL POSE**. The camera continues rising until 10.60 s, then holds until the video ends at 11.40 s. The export checks the stream format, every presentation timestamp, fast-start order, average bitrate and maximum rolling 30-frame bitrate before copying the files to `out/`.
