# Recheck a browser run from its photographs

The [browser worker](../../src/five/live/five.worker.ts) runs Python in WebAssembly. This verifier runs the **same pinned Python and vision builds** in Node.js, feeds the downloaded RGB frames to the locally registered controller, and compares every accepted motor command byte for byte. It runs without a display, a GPU or a physics engine.

## Prepare once

Use a trusted checkout and Node.js 22 or later. The host Python needs NumPy and Pillow to decode the receipt. The environment in [five/requirements.txt](../../five/requirements.txt) works. No native OpenCV computation is used for this replay.

Run from the repository root. Only this separate preparation command permits a network request.

~~~sh
node tools/five/wasm_receipt.mjs --fetch
~~~

The verifier looks for seven files in `.tmp/pyodide/`, then `dist/py-314.0.8/`, `public/py-314.0.8/` and `node_modules/pyodide/`. It copies matching local files to the cache and, with `--fetch` only, downloads missing files from the fixed jsDelivr Pyodide release. It checks [all seven SHA-256 pins](wasm_receipt.mjs) before loading code. A conflicting file causes an error. Nothing is overwritten. To use an offline machine, copy the complete cache from a prepared checkout.

| Runtime | Version |
| --- | --- |
| Pyodide | 314.0.8 |
| Python inside WebAssembly | 3.14.2 |
| NumPy inside WebAssembly | 2.4.6 |
| OpenCV wheel | 4.11.0.86 |

## Verify offline

Download the ZIP from a local browser run. Keep it zipped. Choose one of the following commands according to the location of your host interpreter.

~~~sh
node tools/five/wasm_receipt.mjs episode.zip
node tools/five/wasm_receipt.mjs --python /path/to/venv/bin/python episode.zip
~~~

The command prints JSON on success and exits nonzero on a mismatch. A `complete` replay means that the controller finished with the recorded observations and actions. The simulator's `reported_task_success` is copied from the file and can be false.

For the 4,405-byte controller's shell-colour earbud failure, the only supported interruption is a nonfinite target before the first accepted movement. A matching rejection requires the expected recorded error, one RGB request, no accepted commands, zero elapsed time and the same rejection in the fresh replay. The report labels this as a failed task. The browser never stored the rejected vector, so its exact bytes cannot be compared.

## What is checked

1. The [Python helper](wasm_receipt.py) reuses [receipt.py](receipt.py) to validate ZIP members, local registrations, source equality, PNGs, binary actions and event hashes. It also recomputes the exact browser timestamps by accumulating 2 ms steps, including the initial 120 ms before the clock starts. The three frozen policies can request at most two opening views and ten later views. The helper bounds the decoded stream accordingly.
2. Node receives the checked fields, accepted command packets and decoded 1040 × 768 RGB8 images. **No ZIP member is extracted or executed.** Node loads one of three hashed local programs and mirrors the browser's Python-to-JavaScript argument conversions. Only the policy's image requests supply observations.
3. Every read and command must occur in the same order. Each command occupies 57 bytes, an arm byte and seven little-endian float64 values. The comparison keeps signed zero and rejects even a one-bit change. The fresh interleaved stream must reproduce `trace_sha256`.

This checks consistency with the supplied pixels. It cannot show that those pixels came from the claimed scene, that the pushes occurred, or that a reported score is true. The ZIP is unsigned. A reconstructed camera view and a physical replay are separate experiments.

For an **independent native runtime** check, use `python -B tools/five/receipt.py episode.zip`. That command also handles native examples. It uses native CPython, NumPy and OpenCV, whose arithmetic or contour fitting can differ slightly from the WebAssembly builds. Either check can fail on a changed runtime. Keep both outcomes and report the first difference. Neither verifier applies a numerical tolerance to command bytes. Node and the browser can still differ in JavaScript engine or platform.

## Regression checks

After preparation, run `python -B tools/five/test_wasm_receipt.py -v`. The tests use a synthetic square with hand-calculated commands and a recorded earbud image. They check changed pixels, timing, signed zero, a one-bit target change, unknown source code, wrong origin and the limited rejection case. They run serially without a browser or a new simulation.
