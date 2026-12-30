# What runs in the browser

[Start with two pushes](https://make-it-miss.togetherconsider.workers.dev/five/) · [Compare the first two programs](https://make-it-miss.togetherconsider.workers.dev/five/?learn=1) · [Inspect a registered result](https://make-it-miss.togetherconsider.workers.dev/five/?results=1)

There are three different ways to use the site.

| What you select | What you get |
| --- | --- |
| A task or starting condition | An interactive 3D recording of development seed 1. Rotate the scene, drag the timeline and open the RGB counter to see the actual pictures. The scene starts in motion unless the browser requests reduced motion. |
| Run a new layout | The Python policy executes on a new MuJoCo simulation on your device. Select the seed in the player to supply your own. A copied link to a custom seed lets a visitor opt into running it, without forcing a runtime download. |
| Results | The recorded native score, archive and measurement log. Select a group to verify and inspect its 5,000 rows, including its misses. Rerunning a row creates a new local result. |

The site has no API key field, inference service, training job, tracking pixel or server-side simulation for these five tasks. The original [throwing experiment](https://make-it-miss.togetherconsider.workers.dev/) is separate.

## Two views of one scene

The [viewer](../src/five/replay5) shows the world from the outside. Moving that camera, changing speed, pausing or switching the appearance has no effect on control. The [example generator](../tools/five/examples.py) records the physical poses, individual commands, controller images and results. The site checks the selected archive against its digest. The same [examples](../public/five/examples) supply the [film](../tools/five/film/README.md).

For a fresh trial a [dedicated worker](../src/five/live/five.worker.ts) verifies the Python source against the registration before use. MuJoCo WebAssembly applies every target via the [servo](../src/five/live/index.ts). A [bridge](../src/five/live/adapter.py) passes physical measurements to the Python judges. The controller receives RGB bytes only. The browser's policy and judge share a runtime. This convenience implementation offers less isolation than the [separate native process](ISOLATION.md) used for scoring.

The [WebGL camera](../src/five/live/sensor.ts) and [software camera](../src/five/live/cpu.ts) render visible geometry with the calibrated projection and lighting. On systems without worker WebGL 2, software rasterization provides the RGB feed. The backend is chosen before the first observation. It never changes in response to a miss. Open an image during a local replay to see the backend. It also appears as `camera_backend` in the downloaded record.

The first local simulation loads a Python and vision runtime. The site hosts the main Pyodide components. The browser also requests a pinned OpenCV wheel from jsDelivr and verifies its hash. Browser and native versions of Python, OpenCV, NumPy, the numerical solver and renderer can produce different pixels, actions or outcomes. No browser run contributes to the native score. [Dependency notices](../public/five/THIRD-PARTY-NOTICES.txt) list the versions and source locations.

## Verify an episode

Use the RGB button and download a ZIP. It includes the exact program, lossless PNG images, view times, motor commands and result. The software stores the image sequence separately from presentation frames. Each ZIP also includes instructions for replay.

```sh
python -B five/replay.py --pixels path/to/extracted/episode
```

This sends the images back through the policy with no physical feedback and checks the command stream. Use the [native dependencies](requirements.txt). The check is strict, so cross-version numerical differences can also cause a mismatch.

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
```

Each command runs the same user-chosen seed on all five tasks and both conditions. It checks the ZIP files, digests, PNG dimensions, camera backend, page errors and external request destinations. A simulated failure is reported as a miss. A test of a browser engine at a phone-sized viewport does not establish performance on physical phones.

To deploy the entire application to a different Cloudflare account, choose a Worker name in [the configuration](../cloudflare.config.ts), update the canonical URLs and run `npm run deploy` from an authorized Cloudflare CLI session. Keep the static [response headers](../public/_headers) with the assets.
