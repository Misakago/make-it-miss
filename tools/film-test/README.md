# One learned throw in 120 new two-ball scenes

The fitted rule completed **105/120** missions, up from **98/120** before fitting. It gained seven and lost none. The handwritten reference completed the same 105. All 360 runs are included.

We [published the inputs and analysis plan](https://github.com/Misakago/make-it-miss/commit/301037d90186557536415415dee729dce5133015) before scoring. Each of 120 new starts had the film’s fixed requests to pull the ball down, raise the gate and reverse the cups. The [protocol](protocol.md) crosses four blue tracks, two phase directions, three speed bands and five starting-phase sectors. The film itself contributes no test row. The [earlier replay](../replay-transfer/README.md) used already published starts and was known before registration.

We loaded the [three archived programs](../../experiments/transfer/trial/frozen.json) and changed only the task list. All use the saved Qwen rule for the first drop. Before uses nominal launch parameters and constant acceleration for the throw. After uses the fourth-order forecast and launch estimates fitted to [one earlier miss](../transfer/README.md). Handwritten uses a separate calibration and known shuttle amplitude. We ran each once on each input, with no model call or additional fitting.

## Paired outcomes

Every start required orange in blue and red in white. Both balls had to pass the last 0.5 s of [retention checks](../../docs/experiment.md#what-counts-as-a-catch) together. A failed first step counts against the full mission.

| Program | Orange caught | Red step reached | Swings | Red openings | Red caught | Both caught |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Before | 111 | 111 | 111 | 111 | 98 | 98/120 |
| After | 111 | 111 | 111 | 111 | 105 | 105/120 |
| Handwritten | 111 | 111 | 111 | 111 | 105 | 105/120 |

| Comparison | Gained | Lost | Both succeeded | Both failed | Net |
| --- | ---: | ---: | ---: | ---: | ---: |
| After vs Before | 7 | 0 | 98 | 15 | +7 |
| After vs Handwritten | 0 | 0 | 105 | 15 | 0 |

The gains were 011, 014, 056, 101, 104, 105 and 118. In scene 011, [Before](https://make-it-miss.togetherconsider.workers.dev/?shot=11&rule=before&play=1) missed the white cup by 131.422 mm at rim height. [After](https://make-it-miss.togetherconsider.workers.dev/?shot=11&rule=after&play=1) started its swing 150 ms later and caught red with 7.830 mm offset. The [handwritten reference](https://make-it-miss.togetherconsider.workers.dev/?shot=11&rule=hand&play=1) also caught it. Across the test, After and Handwritten chose different swing ticks on six starts.

All three programs matched on the entire orange stage at 100 Hz. Nine attempts on bends timed out waiting for the drop window (071–075, 086, 088–090). Red missed 13 times for Before and six times each for After and Handwritten (013, 043, 046, 063, 067, 069).

| Complete missions by blue track | Before | After | Handwritten |
| --- | ---: | ---: | ---: |
| Straight | 27/30 | 29/30 | 29/30 |
| Wave | 27/30 | 28/30 | 28/30 |
| Bend | 18/30 | 18/30 | 18/30 |
| Drawing | 26/30 | 30/30 | 30/30 |

## Did the requests have time to matter?

Every run received all three inputs. In every run the arm lost its grip after the pull, retried the pickup and detected the blocked route. The gate rose past 100 mm. Both early requests (ticks 95 and 313) preceded the red swing on 111 starts per program. The other nine had no swing.

| Reversal at tick 844 relative to swing | Before decision | Same tick | After decision | No swing |
| --- | ---: | ---: | ---: | ---: |
| Before | 99 | 1 | 11 | 9 |
| After | 98 | 1 | 12 | 9 |
| Handwritten | 98 | 1 | 12 | 9 |

The drive receives same-tick requests before the decision. For each program, reversal shifted the path by at least 1 mm on all 120 starts compared with omitting that request. Y velocity had the opposite sign within 40 ticks on 119 starts, with 082 the exception. A physical change can lag the request.

All six fitted-rule red misses had reversals after commitment. In [scene 013](https://make-it-miss.togetherconsider.workers.dev/?shot=13&rule=after&play=1), the arm committed at 8.34 s, the drive received the reversal at tick 844 and the fingers were commanded open at 8.53 s. The fixed swing could no longer be retimed. In [scene 107](https://make-it-miss.togetherconsider.workers.dev/?shot=107&rule=after&play=1) the ball had already crossed rim height before that request.

This tests one fitted rule in a simulator with a fixed intervention schedule. Launch calibration and forecast order changed together. The results cannot isolate either contribution or predict what a different training miss would teach.

## Inspect or reproduce

The [manifest](../../experiments/film-test/manifest.json) and [trial records](../../experiments/film-test/trial/rows.jsonl) join by three-digit ID. Each record contains all three outcomes. Log entries give the 10 ms observation tick, step (0 for orange or 1 for red), event name and, on a rim crossing, horizontal center offset in mm. The gate, displacement and opposite-velocity fields are the first qualifying ticks or null. See the [summary](../../experiments/film-test/trial/summary.json) for input and output hashes, the paired case IDs and request timing counts.

Use Node.js 22.24.0 and `npm ci` at the registration commit. The following shell commands run from a checkout that already contains the published results. They create a separate worktree to keep later application changes out of the comparison. Use an unused path for the worktree.

```sh
rev=301037d90186557536415415dee729dce5133015
published="$PWD/experiments/film-test/trial"
git worktree add --detach ../film-replica "$rev"
cd ../film-replica
npm ci
node --import tsx tools/film-test/run.ts verify "$rev" "$published"
node --import tsx tools/film-test/run.ts run "$rev" experiments/film-test/replica
git diff --no-index "$published/rows.jsonl" experiments/film-test/replica/rows.jsonl
git diff --no-index "$published/summary.json" experiments/film-test/replica/summary.json
```

`verify` checks the registered files, case order, outcomes, row digest and aggregate results without simulation. A full replay also regenerates the orange-stage digests. To get a self-contained URL for any registered input, run `node --import tsx tools/film-test/run.ts link 001 after` and substitute the ID and program (`before`, `after` or `hand`).
