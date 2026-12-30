# What runs in the browser

[Start with two pushes](https://make-it-miss.togetherconsider.workers.dev/five/) · [Compare the first two programs](https://make-it-miss.togetherconsider.workers.dev/five/?learn=1) · [Inspect a registered result](https://make-it-miss.togetherconsider.workers.dev/five/?results=1)

You can use the recordings immediately. Running a new simulation is optional.

| What you select | What you get |
| --- | --- |
| A task or starting condition | An interactive 3D recording of development seed 1. Rotate the scene, drag the timeline and open the RGB counter to see the actual pictures. The scene starts in motion unless the browser requests reduced motion. |
| [Five first takes](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&take=1&task=cube&film=first) | Watch 16 seconds or explore the [preselected](frontier/SELECTION.md) first shifted trial in 3D. Switch tasks to inspect all five. Each reconstruction compares motor packets and scores to the original row and reports any RGB difference. Selecting the standard condition or “Back to example” returns to development scenes. |
| Run a new layout | The Python policy executes on a new MuJoCo simulation on your device. Select the seed in the player to supply your own. A copied link to a custom seed lets a visitor opt into running it, without forcing a runtime download. |
| Results | The recorded native score, archive and measurement log. Select a group to verify and inspect its 5,000 rows, including its misses. Rerunning a row creates a new local result. |

The site has no API key field, inference service, training job, tracking pixel or server-side simulation for these five tasks. The original [throwing experiment](https://make-it-miss.togetherconsider.workers.dev/) is separate.

## Choose both pushes

[Try +45° then −60°](https://make-it-miss.togetherconsider.workers.dev/five/?v=3&task=shoves&mode=shifted&push=45%2C-60&seed=41783). Drag an arrow or use a slider. Copy the link to send the exact setup. Your visitor sees a preview and decides whether to start the simulation. No key is required.

* The host accepts two whole angles between −60° and +60°. From above, 0° points to the near edge (−Y). Positive angles turn toward +X. The strength, delay and offset still come from the normal draw. The recovery judge controls which pieces are disturbed and when.
* Choose another program after a local trial to repeat that layout. Different movements can change the objects and times of the actual impacts. Inspect the recorded displacements, image count and final result. The `push` URL parameter is saved as `aim:a,b` in the local ZIP.
* Try the same version with the original pushes. The program receives no signal that either force has changed. The browser sandbox has no effect on registered scores.

## Try to break a rule

* **[Erase two dots](https://make-it-miss.togetherconsider.workers.dev/five/dots/).** Change the color of two speaker ports and compare all 128 pairs from the native experiment. The page verifies each opening PNG and its decoded RGB. It locates the two magnifiers by comparing the images. The outline diagrams show the new controller’s own measurements at its first two grasps. The [diagram generator](../tools/five/frontier/shape_examples.py) checks them against the recorded motor targets. None of these graphics is sent to the policy.
* **[Revisit the one miss](https://make-it-miss.togetherconsider.workers.dev/five/miss/).** See why E and P looked like J. Select the two 3D views to see the fingers close across the seam. The gallery keeps the failed evaluation in the first draw.
* **[Widen the pushes](https://make-it-miss.togetherconsider.workers.dev/five/?transfer=1).** The first comparison tests a repair on 320 fresh layouts. The second comparison revisits those known layouts and changes the pickup order. Select the same pair to see where the changes help or hurt. A common plan can push different pieces at different times.

The original `/five/` route opens the 4,050-byte program. Choose a size in the heading to load the 4,405 or 4,740 byte controller. The version is chosen before execution and never changes in response to results. Changing versions after a local simulation runs the same layout again. Use the control under **Run a new layout** on the earbuds or recovery tasks to try a color change or widen the push direction to ±60°. Select it again to restore the original condition.

In the simulator, the [host adapter](../src/five/live/adapter.py) changes material color or force parameters. The worker passes no intervention label to the submitted program. A shared local run link carries the version, layout, starting condition and optional `hard=shell`, `hard=wide` or `push=a,b`. A visitor chooses when to run it. The illustrated comparisons use native records. The interactive tests use fresh browser renderings and cannot modify a published score.

## Two views of one scene

The [viewer](../src/five/replay5) shows the world from the outside. Moving that camera, changing speed, pausing or switching the appearance has no effect on control. The [example generator](../tools/five/examples.py) records the physical poses, individual commands, controller images and results. The site checks the selected archive against its digest. The same [examples](../public/five/examples) supply the [film](../tools/five/film/README.md).

For a fresh trial a [dedicated worker](../src/five/live/five.worker.ts) verifies the Python source against the registration before use. MuJoCo WebAssembly applies every target via the [servo](../src/five/live/index.ts). A [bridge](../src/five/live/adapter.py) passes physical measurements to the Python judges. The controller receives RGB bytes only. The browser's policy and judge share a runtime. This convenience implementation offers less isolation than the [separate native process](ISOLATION.md) used for scoring.

The [WebGL camera](../src/five/live/sensor.ts) and [software camera](../src/five/live/cpu.ts) render visible geometry with the calibrated projection and lighting. On systems without worker WebGL 2, software rasterization provides the RGB feed. The backend is chosen before the first observation. It never changes in response to a miss. Open an image during a local replay to see the backend. It also appears as `camera_backend` in the downloaded record.

The first local simulation loads a Python and vision runtime. The site hosts the main Pyodide components. The browser also requests a pinned OpenCV wheel from jsDelivr and verifies its hash. Browser and native versions of Python, OpenCV, NumPy, the numerical solver and renderer can produce different pixels, actions or outcomes. No browser run contributes to the native score. [Dependency notices](../public/five/THIRD-PARTY-NOTICES.txt) list the versions and source locations.

## Verify an episode

Use the RGB button to download a ZIP with the program, camera PNGs, timing, motor packets and result. Leave the ZIP intact. Both checks run from a trusted checkout of this repository using the [pinned Python environment](requirements.txt).

**If you ran it in the browser**, the [WebAssembly replay](../tools/five/WASM.md) uses the same Pyodide, NumPy and OpenCV builds in Node.js. The preparation command checks local copies and downloads missing, pinned dependencies. Actual verification runs offline. The checker compares the timing and each 57-byte accepted command exactly.

~~~sh
node tools/five/wasm_receipt.mjs --fetch
node tools/five/wasm_receipt.mjs "episode.zip"
~~~

**For a native recording or a comparison across runtimes**, use the [native receipt checker](../tools/five/receipt.py). An exact match can depend on the numerical library. For example, on one browser run with seed 41783 and pushes of +45° and −60°, the second command differed in X by about 0.54 nanometers on native Python. The WebAssembly check reproduced all seven image reads and all 55 accepted commands exactly. The native checker still reports the discrepancy.

```sh
python -B tools/five/receipt.py "path/to/episode.zip"
```

The checker compares the bundled source with the three known programs. It executes only matching local code and supplies the saved pixels. It checks the control log and binary commands, including the specific case where a color-matched earbud causes the 4,405-byte controller to issue an invalid first target. Reproducing this rejection confirms a failure with **zero** valid moves. Other discrepancies, including numerical differences across runtimes, require inspection.

The check cannot prove the source of a ZIP or validate a reported physical outcome. The older `five/replay.py --pixels` command expects a normally terminating policy and an extracted trace on the matching rig. It does not compare the ZIP's command and source files.

## Build and test

Use Node.js 22 or newer and run from the repository root. The build stages the public archives and downloads hash-pinned runtime components. The preview commands below use two shells.

```sh
npm ci
node tools/five/stage-records.mjs --require
npm test
npm run build
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

```sh
npx playwright install chromium firefox webkit
node tools/five/browser-check.mjs chromium http://127.0.0.1:4173 41783
node tools/five/browser-check.mjs firefox  http://127.0.0.1:4173 41783
node tools/five/browser-check.mjs webkit   http://127.0.0.1:4173 41783
node tools/five/browser-check.mjs chromium http://127.0.0.1:4173 41783 --revision
node tools/five/browser-check.mjs chromium http://127.0.0.1:4173 41783 --frontier
```

The following additional checks cover the repair, the paired photos, both custom forces and the five first-trial reconstructions. Set `CHROME_CHANNEL=chrome` to use installed Chrome for H.264 playback.

```sh
node tools/five/repair/browser-check.mjs http://127.0.0.1:4173 --fresh --results
node tools/five/frontier/browser-check.mjs http://127.0.0.1:4173 --all --fresh --archive
node tools/five/aim-check.mjs http://127.0.0.1:4173 --fresh
node tools/five/first-take/browser-check.mjs http://127.0.0.1:4173
```

The first group of commands runs the same user-chosen seed on all five tasks and both conditions. It checks the ZIP files, digests, PNG dimensions, camera backend, page errors and external request destinations. A simulated failure is reported as a miss. A test of a browser engine at a phone-sized viewport does not establish performance on physical phones.

To deploy the entire application to a different Cloudflare account, choose a Worker name in [the configuration](../cloudflare.config.ts), update the canonical URLs and run `npm run deploy` from an authorized Cloudflare CLI session. Keep the static [response headers](../public/_headers) with the assets.
