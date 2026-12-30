# Would waiting 140 ms do the same thing?

**On the practice throw, yes.** The original program began its swing at 3.55 s and missed. The fitted program began at 3.69 s and caught the ball. Adding that exact 140 ms gap to the original trigger reproduced the catch, including the 5.613 mm offset at the rim. That one throw cannot distinguish the two rules.

This **post hoc** comparison reuses the [96 single-throw scenes](../transfer/README.md) and [120 two-ball scenes](../film-test/README.md). Both sets had already been scored when we added this comparison. We took one delay from practice and did no search over delays. The original registrations cover the earlier programs only.

## What the extra program does

The [wrapper](../../src/lab/fixedWait.ts) starts from the [frozen original](../../experiments/transfer/trial/frozen.json). It still observes the moving cup and computes the original forecast. On a red toss, let **T** be the first 100 Hz control tick when the original rule requests a swing, the arm is ready and the path is clear.

1. Store the trigger. The policy sees `waitTicks = 1` at T + 1.
2. Start the swing at T + 14 without checking the forecast again. The usual ready and obstacle guards still apply. The register resets on a new step or retry.
3. Let the existing swing open the jaws 19 ticks later. The 140 ms shifts the start of the swing, preserving its motion and duration.

Every throw that reached a swing shifted by exactly 14 ticks. The orange drop, retry logic, obstacles, moving cups and simulator are unchanged. Two-ball scenes keep the scheduled pull, gate and reversal requests at ticks 95, 313 and 844. The clock keeps running through the wait.

## Results

**How often did the fitted rule repeat the practice delay?** Once in 96 single throws and never in the 111 two-ball missions that reached a swing. These counts compare the fitted swing start with the original trigger on each input. The last column is a subset of later starts.

| Task | Earlier | Same tick | Later | Exactly 140 ms later |
| --- | ---: | ---: | ---: | ---: |
| Single throw | 10 | 11 | 75 | 1 |
| Two balls | 20 | 16 | 75 | 0 |

The catch totals include every scheduled scene.

| Task | Original | +140 ms | Fitted |
| --- | ---: | ---: | ---: |
| Single throw, catches | 86/96 | 88/96 | 96/96 |
| Mean red offset at the rim, all 96 crossings | 32.600 mm | 24.763 mm | 8.722 mm |
| Two balls, both caught | 98/120 | 97/120 | 105/120 |
| Mean red offset at the rim, 111 crossings | 33.541 mm | 30.347 mm | 16.307 mm |

Nine two-ball missions timed out waiting for the orange release window under all three programs. They count as failures, with no red crossing. Offsets measure horizontal center distance at the rim, including misses. Means use each crossing rounded to 0.001 mm. Success requires [0.5 s of retention](../../docs/experiment.md#what-counts-as-a-catch).

* In the single throws the wait recovered all 10 original misses and lost 8 original catches. The fitted rule kept all 86 original catches and gained 10.
* In the two-ball scenes the wait gained 8 and lost 9 against the original. The fitted rule gained 7 and lost none against the original. Comparing fitted directly with the wait, 9 scenes favored the fit and 1 favored the wait.

Across both sets, **no scene** had both the original and the fixed wait fail while the fitted rule succeeded. The fitted rule combined gains with fewer regressions. This test compares one fixed delay with one fitted program in this simulator. It does not establish an optimal delay or predict performance on other robots.

## Three neighboring examples

Run the comparisons in your browser at [011](https://make-it-miss.togetherconsider.workers.dev/?shot=11&compare=wait&play=1), [012](https://make-it-miss.togetherconsider.workers.dev/?shot=12&compare=wait&play=1) and [013](https://make-it-miss.togetherconsider.workers.dev/?shot=13&compare=wait&play=1). You can also [compare the original and fitted releases on 011](https://make-it-miss.togetherconsider.workers.dev/?shot=11&compare=1&play=1).

We selected these examples after scoring. Cells give the red swing start in seconds, the mission outcome and the red offset in mm. Practice is separate from both test sets.

| Scene | Original | +140 ms | Fitted |
| --- | --- | --- | --- |
| Practice | 3.55 · miss · 122.398 | 3.69 · catch · 5.613 | 3.69 · catch · 5.613 |
| Two-ball 011 | 9.33 · miss · 131.422 | 9.47 · catch · 12.070 | 9.48 · catch · 7.830 |
| Two-ball 012 | 9.66 · catch · 4.702 | 9.80 · miss · 130.259 | 9.65 · catch · 0.948 |
| Two-ball 013 | 8.35 · miss · 115.227 | 8.49 · catch · 40.470 | 8.34 · miss · 130.203 |

On 011 the extra wait helps. On 012 the original already works, so moving the swing one tick earlier was unnecessary for a catch. On 013 waiting succeeds where the fitted rule fails.

## Reproduce

From the repository root use the registered Node.js v22.24.0 and install the locked dependencies with `npm ci`. The following commands are read-only and make no model calls.

```sh
node --import tsx tools/fixed-wait/run.ts summary
node --import tsx tools/fixed-wait/run.ts verify
```

`summary` checks the [216 paired rows](rows.jsonl), the ordering and the original and fitted outcomes against the [single](../../experiments/transfer/trial/rows.jsonl) and [two-ball](../../experiments/film-test/trial/rows.jsonl) archives. It prints the paired differences without running physics. Each row uses `suite` and `id` to identify a scene. The three scores contain mission success, red swing and jaw-open command ticks, red offset in mm, final tick and any failure reason. A missing event is `null`.

`verify` also checks the registered file and runtime hashes, runs all three programs on practice and replays all 648 scored episodes. It checks the cup motion, the first-stage trajectory digest on two-ball trials, the wait register and every recorded field. To replay just one program on the 216 scenes, append `before`, `wait` or `after` to `verify`. All three practice runs still execute.

SHA-256 of `rows.jsonl` with LF line endings is `c2874187d926391d1d8aef5dd6569e36a7cb734c71c7be7338de18d4a43ae1c4`.
