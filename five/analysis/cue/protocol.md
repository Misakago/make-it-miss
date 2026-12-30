# How much does the controller rely on a dark speaker port?

[中文](protocol.zh-CN.md) · [Policy](../../next/policy.py) · [Rig](../../earbuds.py) · [Script](../../../tools/five/repair/cue.py) · [Registration](registration.json)

This is a **separate sensitivity test** of one fixed 4,405-byte program. It cannot change either five-task score. The question concerns this particular visual cue in our calibrated simulator. It does not test real earbuds, other policies or whether the stem shape alone could support a different solution.

## Paired intervention

Each earbud has a mirrored solid stem and a dark, visible speaker disk of radius 2.1 mm. The disk has zero mass and no collision contacts. The program uses its position relative to the bright silhouette. Each pair runs two freshly initialized native MuJoCo worlds with the same seed and start condition.

- **Native** keeps both disks dark.
- **Shell** gives each disk the exact RGBA of its own shell after settling, before observation. Its geometry stays in place. Both wells in the charging case stay dark.

Only the two surface colors change deliberately. Camera, lights, physics, controller, limits and judge are held fixed. No pixel editing. The isolated worker receives fresh RGB only. Later movements and pictures can diverge. We compare hashes of the initial physics state, model properties and camera transforms before recoloring. Record each disk's projected centre for audit only.

On the **first photo** count pixels whose maximum absolute channel difference exceeds zero and one. Check both 6-pixel-radius neighbourhoods and report changes outside them. Each disk's projected radius is 4.2 pixels. Repeated native renders can introduce small differences. No exclusion based on image differences. Report incomplete pair checks and withhold causal interpretation if openings cannot be matched. Changes away from the disks also limit attribution.

## Draw and analysis

Use the [public drand pulse](https://api.drand.sh/8990e7a9aaed2ffed73dbd7092123d6f289930540d7651336225dc172e51b2ce/public/6774056) for **round 6,774,056 on 30 December 2026 at 17:45 UTC**. Take the first 53 bits of each SHA-256 digest in big-endian order. Start k at zero.

~~~python
b'five-earbud-cue-v1/' + bytes.fromhex(randomness) + k.to_bytes(8, 'big')
~~~

Skip development IDs below 1,000,000, duplicates and IDs from the two earlier primary and camera draws and the 320-pair wider-push study. Keep the first 128 accepted seeds in order. Indices 0–63 use standard starts and 64–127 use shifted starts. Native runs first for even indices and shell first for odd. Include the first eight timed pairs. No outcome-based replacement or resampling. A truncated archive cannot support a complete result.

Use the unchanged [earbud judge](../../earbuds.py) and [host](../../bench.py). Both buds must be lifted, seated in the matching wells before closure and stable hands-off under the closed lid. Count all scheduled errors and timeouts as failures. Report successes by condition, both passed, neither passed, gained, lost and net change from native to shell, separately per stratum and combined. Also report errors, no issued commands, incomplete lifts, missing simultaneous seats and unavailable scores. Diagnostics can overlap. No target success rate.

**Known before the draw.** In a development probe at standard IDs 0, 1 and shifted IDs 2, 3, all four native trials passed. All four recolored runs produced a non-finite motor target before any command reached the host. We expect sensitivity. This test measures its extent on fresh layouts. These probes never enter the counts.

## Reproduction

Use the [pinned environment](../../requirements.txt) from the repository root. Save the public response locally as five/runs/cue-source.json. The offline script checks the round and randomness against the supplied signature bytes. It does not authenticate the signature. Compare the randomness with the independent public endpoint. Use a new output directory for a fresh run.

~~~sh
python -B tools/five/repair/cue.py run --beacon five/runs/cue-source.json --out five/runs/cue-repeat
python -B tools/five/repair/cue.py verify --out five/runs/cue-repeat --pixels
~~~

The archive includes the pulse, seed list, paired records, summary and one ZIP with all lossless RGB images and commands. Verification rebuilds counts, image differences and input and command hashes. The optional --pixels flag also executes the isolated policy on those photos, including policy errors. It does not step physics. Use --expect-summary with an independently published SHA-256 to pin a particular archive. Fresh simulations can differ across renderers.
