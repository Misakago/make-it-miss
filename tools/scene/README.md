# Rendering the experiment

The [Franka Emika Panda meshes](https://github.com/google-deepmind/mujoco_menagerie/tree/0b8773ab17a2472e819ac366cd9f73d4df352435/franka_emika_panda) come from MuJoCo Menagerie under [Apache 2.0](../../public/models/PANDA-LICENSE.txt). The [model notice](../../public/models/PANDA-NOTICE.txt) describes the changes.

Run `node tools/scene/build.mjs` from the repository root to rebuild the checked-in visual asset. It fetches 56 OBJ files from the pinned revision, welds duplicate vertices, simplifies the meshes with meshoptimizer, rebuilds normals and bakes ambient occlusion per rigid link. Quantized positions and normals, 16-bit indices and vertex shading fit into a 784 kB gzip stream. The browser decodes it locally.

Three.js applies the MuJoCo world pose to each link and prop. The stage uses a procedural studio environment, contact shadows and a separate height-filtered shadow pass for the table. The blue line shows the prescribed cup path. The orange ring marks the aim point at rim height. Neither graphic feeds the controller.

## Capture

Start `npm run dev` and open [the preview](http://127.0.0.1:38905/tools/scene/preview.html). Drag to orbit or scroll to zoom. With local Chrome installed, these commands capture the WebGL canvas directly. The optional `ORIGIN` and `STAGE_BROWSER` environment variables override the Vite origin and Playwright browser channel.

- `node tools/scene/shots.mjs` renders inspection stills using the teaching examples.
- `node tools/scene/sheet.mjs` replays the recorded repair in [learning.json](../../experiments/learning.json) and samples seven deterministic camera moves into `.tmp/cinema.png`.
- `node tools/scene/posters.mjs` exports the first frame of the starter at two aspect ratios and a 1200 × 630 clean plate from the repaired run.
- `node tools/scene/posters.mjs --dark` exports only the two slate studio posters. [Preview the dark stage](http://127.0.0.1:38905/tools/scene/preview.html?dark). Both studios use the same geometry and poses. The darker rig uses cool edge lights, reduced floor bounce, a new environment map and retuned shadow and decal inks.
- `node tools/scene/social.mjs` typesets the [original single-ball cover](../../public/social.jpg) over [the plate](social.png) using the project's local Inter font. This step runs without Vite.
- `node tools/scene/release.mjs` photographs a two-ball run after fitting the throw timing on one miss. It sets the type and plots the measured path on the [v1.0 cover](../../public/throw.jpg).
- `node tools/rewrite/covers.mjs` uses the [one-miss films](../rewrite/README.md) to render the three square stills and a 1200 × 630 [v1.1 cover](../../public/one-miss.jpg).
- `node tools/scene/challenges.mjs` replays the nine challenge setups and exports their 288 × 192 WebP covers. Camera choices and capture ticks are stored in the script. The cup path remains visible and the optional orange aim overlay is hidden. No physical poses are edited.
