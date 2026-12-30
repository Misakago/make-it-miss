# Make It Miss · Paired simulation

Run `npm run dev` from the repository root, then `node tools/evidence/render.mjs` in another terminal. The script uses Chrome, FFmpeg with libx264 and ffprobe. It writes a silent 1080p50 H.264 video to `out/evidence.mp4` and a still from 3.14 s to `out/evidence-cover.jpg`. To inspect a frame, open [the local page](http://127.0.0.1:38905/tools/evidence/index.html?314) with the integer 100 Hz tick as its query string.

The two runs use `scenario`, `request.previous` and `repair.policy` from [learning.json](../../experiments/learning.json). The renderer checks that the scenario matches the initial scene and compares both cup positions at every shared control tick. It draws the original body transforms from each run through one fixed camera, sampling every second tick. The viewport clocks show each simulation's time. All motion before the terminal poses is at 1×.

**Event timing** comes from the simulation log. Open command records the controller decision. Flight starts at the first physics substep without contact between either finger and the ball. The fingers lose contact 3 ms after the command in both runs. The 20 ms video sampling interval means an event can first appear on screen after its logged time.

**Cup center Y** is the signed world coordinate of the cup along the straight rail. **Offset at rim** measures the horizontal distance between the ball and cup centers as the ball center crosses rim height. The simulator interpolates that crossing between physics substeps. A catch requires the ball to stay in the cup for 0.5 s.

The repaired run freezes at 3.76 s and the starter at 3.86 s. Once both runs have ended, the shared camera rises over 1.06 s. The final overhead view stays on screen for two seconds. These are two controllers on one seed, with no live model calls during playback.
