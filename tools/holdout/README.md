# What happens outside the trick shot?

The frozen program caught **both balls in 89 of 96 new scenes**. It completed **5 of 24 targeted stress replays** when we tried to change the cup motion just after it committed to the throw. Those replays reuse 24 of the 96 starts and have a separate denominator.

We published the [protocol, runner and manifest](https://github.com/Misakago/make-it-miss/commit/0ded224427f6e1cde31c8a3b11c415d53840a4bd) before these runs. All 480 episodes are included. The selected demo supplied the clock timings. It contributes no scored row. The [frozen app](https://github.com/Misakago/make-it-miss/tree/0b3805ff6924bab969ee58ea05e31964ea32465c) uses supplied state, calibrated motion primitives and known shuttle amplitude. An archived LLM rule predicts the first drop. A handwritten extension times the throw.

## Primary results

Every first catch led to a second step and a swing. Every second catch required both balls to stay in their respective cups for the final half second. The two rightmost columns compare complete missions on the same inputs.

| Controller | Orange caught | Red caught among second steps | Both caught | Trick only | Comparator only |
| --- | --- | --- | --- | --- | --- |
| Demo clock | 14/96 | 3/14 | 3/96 | 86 | 0 |
| Constant velocity | 67/96 | 53/67 | 53/96 | 36 | 0 |
| Constant acceleration | 90/96 | 74/90 | 74/96 | 15 | 0 |
| Frozen trick | 90/96 | 89/90 | 89/96 | — | — |

| Full missions by group | Clock | Velocity | Acceleration | Trick |
| --- | --- | --- | --- | --- |
| [No intervention](../../experiments/holdout/clean.json) | 0/24 | 12/24 | 19/24 | 22/24 |
| [Pull and gate](../../experiments/holdout/recovery.json) | 1/24 | 11/24 | 22/24 | 23/24 |
| [Also reverse](../../experiments/holdout/reverse.json) | 1/24 | 13/24 | 18/24 | 21/24 |
| [Also change speed](../../experiments/holdout/speed.json) | 1/24 | 17/24 | 15/24 | 23/24 |

The acceleration and trick controllers share the first step. The higher-order correction to the throw added 15 successes and lost none in this sample. The 90 second steps these two programs reached are directly comparable. The clock and velocity programs reached different subsets.

Six frozen-trick runs timed out waiting to drop orange. They were `clean-17`, `clean-18`, `recovery-17`, `reverse-17`, `reverse-18` and `reverse-24`. In `speed-17` the controller committed at 9.23 s, the speed setting changed at 9.29 s and red missed by 111.86 mm at rim height.

## Did the intervention happen?

All four controllers experienced the pull, lost their grip and detected a blocked route in all 72 primary scenes with those requests. For the 48 scheduled drive changes, timing below is relative to each controller's own swing decision. No request landed on the decision tick. A request is counted as effective once it changes cup position by at least 1 mm. See the [definitions](protocol.md).

| Controller | Before | After | Delivered without swing | Run already over | Effective |
| --- | --- | --- | --- | --- | --- |
| Clock | 7 | 2 | 0 | 39 | 9 |
| Velocity | 34 | 3 | 10 | 1 | 47 |
| Acceleration | 37 | 7 | 3 | 1 | 47 |
| Trick | 38 | 7 | 3 | 0 | 47 |

For trick, three of the seven late requests came after the red ball crossed rim height. In `reverse-19` only one more tick remained after the request. The drive never met the 1 mm criterion. On the other 23 reversal trials the Y velocity changed sign relative to the drive without that request.

## Deliberately targeting the committed swing

Each [stress replay](../../experiments/holdout/stress.json) uses a single schedule for all four programs. That schedule targets **trick's** decision in the original recovery case. It can precede a different program's decision or miss its run entirely. This makes the stress comparison asymmetric. One parent, `recovery-17`, never committed and used the registered fallback. It remains in every denominator.

| Controller | Orange | Red among second steps | Both | Gained vs recovery | Lost vs recovery | Requests after decision |
| --- | --- | --- | --- | --- | --- | --- |
| Clock | 2/24 | 0/2 | 0/24 | 0 | 1 | 2 |
| Velocity | 17/24 | 10/17 | 10/24 | 4 | 5 | 8 |
| Acceleration | 23/24 | 5/23 | 5/24 | 0 | 17 | 22 |
| Trick | 23/24 | 5/23 | 5/24 | 0 | 18 | 23 |

All 24 drive changes affected trick's cup path. It completed 1/12 reversal cases and 4/12 speed changes. Eighteen red throws missed and one orange drop timed out. The arm cannot retime a swing after commitment. These selected stress inputs quantify that boundary within this simulator.

## Reproduce and verify

The [registered manifest](../../experiments/holdout/manifest.json) has SHA-256 `0cfe644218765506aaa9cb439bf372f1c600bb466acf1b9da9a744fb22f199f0`. The [summary](../../experiments/holdout/summary.json) includes all five raw file hashes, stage counts, per-group paired gains and losses, exposure timing and failure reasons.

After `npm ci`, verify the published artifacts from a current checkout with `node --import tsx tools/holdout/summary.ts experiments/holdout --archive-only --verify`. This checks the registered protocol and runner, the manifest, the trial inputs, event counts and output hashes without requiring the application files to match the old revision.

For a strict check use Node 22.24.0 and a separate checkout of the frozen revision. Copy `tools/holdout` and `experiments/holdout` from the published results into that checkout. Run `npm ci` and then the following commands from its root. They verify the frozen sources before recomputing all episodes.

```sh
node --import tsx tools/holdout/summary.ts experiments/holdout --verify
node --import tsx tools/holdout/run.ts clean .tmp/paired-trick
node --import tsx tools/holdout/run.ts recovery .tmp/paired-trick
node --import tsx tools/holdout/run.ts reverse .tmp/paired-trick
node --import tsx tools/holdout/run.ts speed .tmp/paired-trick
node --import tsx tools/holdout/run.ts stress .tmp/paired-trick
node --import tsx tools/holdout/summary.ts .tmp/paired-trick --write
git diff --no-index experiments/holdout/summary.json .tmp/paired-trick/summary.json
```

**Post-run correction.** The five groups finished before the original final summary command failed its input equality check. JavaScript rounded drawing knots 0 and 8 in `clean-22` to negative zero. JSON encodes both as `0`, while Node's strict comparison distinguishes signed zeros. To reproduce the error, run `node --import tsx tools/holdout/run.ts summary .tmp/paired-trick`. The separate [verifier](summary.ts) compares decoded JSON against the decoded registered manifest and derives the stress schedules from the parent logs. It also checks terminal events against every recorded score. No simulation, seed, score, raw output or registered file was changed to address the reporting error.
