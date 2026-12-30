# What happened to the misses?

[The case table](../../../five/analysis/losses/README.md) is a **post-hoc**
diagnostic. It takes every failed primary row from draws 1 to 3 and every
failure under calibration drift in the third camera study. This deliberately
selects known failures. It cannot count regressions on the original successes,
measure an overall improvement rate or change a registered score.

## What is paired?

Rebuild each physical setup with the original task, shift flag and seed.
Check the 120 ms settled state, body properties, camera scene and planned
disturbances before each run. The programs see only RGB. All receive the
same first frame. After that, every observation is a new rendering of that
program's own evolving scene. Different grasp orders can change which
letter is pushed and when. Compare the actual push logs before attributing
a recovery to better vision.

* For primary trials the score archive contains a hash of the entire RGB
  stream. Draw 1 uses the [published reconstruction](../../../public/five/repair)
  and checks the full sequence. Later draws use the sealed recheck ZIPs.
  The panel flags any reconstructed stream whose hash differs. In that
  case the original opening alone cannot be authenticated.
* For the camera study, use the archived native opening, check its scene
  and pixel digests, then apply the original calibration filter to every
  view. The delivered opening must match the archived input hash.
* Run [v1](../../../five/policy.py), [v2](../../../five/next/policy.py),
  [v3](../../../five/frontier/policy.py), [v4](../../../five/wrist/policy.py)
  and [sham](../../../five/wrist/history/sham.py) in that order, each in
  its own isolated process. On cube, pens and earbuds, sham takes the same
  wrist measurement as v4 and then zeroes both corrections. This controls
  for the extra motion, image and 620 ms of simulated time. The panel flags
  a different first command or second view. Letter trials do not take that
  measurement, so those sham runs only check repeatability.
* For pens #4279, read the final uninterrupted valid interval in
  milliseconds for the archived failure and each new run. The
  [judge](../../../five/pens.py) requires at least 300 ms. The interval can
  reset because of contact, motion, orientation or placement. A change in
  duration alone does not identify the precise physical cause.

## Verify or reproduce

Use the registered Python environment from the repository root. Verification
checks the public source archives, initializations, complete case list,
program bytes, ordered command packets, clocks, saved pixels and filters,
result digests, computed summary and manifest. It reconstructs the settled
starts but does not rerun the controlled physics. With `--replay` it also
executes each program against only its stored images to check the commands.

```sh
python -B tools/five/wrist/test_losses.py
python -B tools/five/wrist/losses.py verify --replay
python -B tools/five/wrist/losses.py run --out .tmp/losses-repeat --replay
```

Use a new directory for an independent physical run. Omitting `--out`
targets `five/analysis/losses`. The run command resumes complete case ZIPs
and rejects conflicting evidence. Results can differ after the opening
because rasterization is hardware dependent. For a short pilot restricted
to the first two primary archives, append `--pilot` and omit `--out`.
The default pilot output is `.tmp/wrist-losses/all-five`. One policy
worker runs at a time. Execution pauses between runs below 1.7 GiB free RAM.

[summary.json](../../../five/analysis/losses/summary.json) lists each
result, drift flags and relevant task measurements. Each case ZIP contains
`record.json` and all camera frames. The first view is `opening.png`, then
`v1/01.png`, `v1/02.png` and so on for each program. Calibration cases
also include `delivered.png` and the corresponding `-delivered.png` files
after filtering. Each `S` event records simulation time and the delivered
and raw RGB hashes. Each `M` event records time and the exact move
arguments. The same JSON records are in `records.jsonl.gz`. Paths in
`reference.archive` are relative to the repository root. The source
`index` is zero-based within a cell or camera task. Display numbers start
at one. The archived row remains authoritative.
