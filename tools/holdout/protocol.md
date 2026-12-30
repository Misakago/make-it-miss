# Two moving cups, prospective protocol v1

Freeze the app at `0b3805ff6924bab969ee58ea05e31964ea32465c`. Register this document, the [runner](run.ts) and [manifest](../../experiments/holdout/manifest.json) before any new physics runs. The manifest binds the normalized source files, protocol, runner, four complete programs, 96 primary inputs and 24 stress recipes. File hashes use SHA-256 and LF endings. The seed namespace is the literal string in the runner. It derives from the frozen revision, group and slot. No outcome can replace a seed.

## Population and estimands

The original Trick shot was selected during development. It supplies the clock calibration only. The new primary endpoint is the number of **complete two-ball successes out of 96** for each program, also broken down by group. Report all pairwise changes versus the frozen program. Count the first catch, second step reached, second commitment and second catch separately. The second catch denominator remains all scheduled cases. Report catches among second steps reached as a secondary descriptive measure. Those subsets can differ across programs.

Four independent groups have 24 scenes each. Every group crosses four paths (line, wave, bend, nine-knot drawing), both travel directions and three equal bands of peak Y speed from 0.30 to 0.65 m/s. Each cell has one seeded speed, phase, marker and pair of support offsets. Phase spans one revolution. Center offsets span ±9 mm in X and ±27 mm in Y. Support offsets span −1 to 12 mm in X and ±15 mm in Y. Drawings mix two sinusoids with seeded phases. White mirrors blue's Y motion. All scenes use the original orange drop and red throw, known shuttle amplitude and built-in grasp recovery.

| Group | Timed inputs in 10 ms ticks |
| --- | --- |
| clean | No disturbances |
| recovery | Request a downward pull on tick 90–97 and raise the gate on tick 299–325 |
| reverse | As above, plus a reversal request on tick 735–955 |
| speed | As above, plus a speed change on tick 735–955 |

Integer intervals are inclusive. Speed changes set 0.65 m/s below an initial 0.475 m/s, otherwise 0.30 m/s. The original acceleration ramp remains. A request can precede a second pickup, arrive after opening, or never run. Record delivery, effect and timing for each controller. For a pull, effect means a force was applied. For the gate, it means the top reached 100 mm. For a drive change, it means the blue cup differed by at least 1 mm from a replay omitting only that event. Reversal records also report when Y velocity first had the opposite sign to that replay within 40 ticks, using a 1 mm/s deadband. An instruction and a physical response can occur at different times. The timing bins compare the request tick to the controller's own swing decision. Same-tick inputs arrive before the decision.

## Matched stress replay

Report a separate set of 24 dependent replays of the recovery cases. Add 12 reversals and 12 speed changes, balanced within each path. Schedule each **once**, 2–16 ticks after the frozen trick controller committed in its unmodified recovery run. With no commitment, use tick 883 from the selected demo as the anchor. Lag and type are fixed in the manifest. Store the resolved scenario and use it unchanged for **all four controllers**. Never recenter on each controller's decision or omit a fallback. The stress set deliberately targets the trick rule's open-loop swing. It tests a boundary and must not be pooled with the primary sample.

## Comparators and scoring

Every arm shares the simulator, action set, gripper delay, 0.40 m drop setting, aim, retry, gate handling, swing, launch calibration, observation interface and safety gates. Each trial resets the world. Programs receive only ordinary observations. No arm receives event times, seeds or future cup positions.

* **clock** commits when ready at or after 5.10 s in the first step and 2.85 s into the second step. These are the selected demo's timings, measured relative to each step to allow recovery after a late first catch.
* **velocity** uses measured velocity over the full physical horizon. It omits acceleration and higher terms from the position estimate.
* **quadratic** keeps measured acceleration. It shares the complete first-step rule with trick and removes only the higher-order swing correction. This is the short Taylor prediction baseline.
* **trick** runs the unedited preset. The archived LLM rule predicts the first drop. A handwritten extension uses the known oscillator amplitude and a calibrated launch to time the throw. The three predictors use identical 10 mm gates, acceleration guard and horizon including swing time when applicable.

Run 480 episodes. A catch requires the frozen rim and 0.5 s retention checks. Twin scoring requires both balls to stay in their cups during the final window. An unattempted second step, grip failure, missed release window and 32 s timeout all count against the primary endpoint. Keep the complete event log, terminal reason and intervention accounting. A tooling exception invalidates the run until documented and resolved, never the input. No tuning, rerolling, subgroup deletion or significance threshold. These are descriptive counts on generated simulator scenes, outside the earlier single-ball comparison. They measure neither learning speed nor general robotics performance.

## Replay

Use Node.js 22.24.0, the frozen app revision and its lockfile. Copy this directory and the manifest onto that revision. Run from its root. The runner verifies every input and writes new output only. Replace the output directory with an unused path to repeat. The four primary commands may run independently. Stress needs the recovery output.

```sh
npm ci
node --import tsx tools/holdout/run.ts clean .tmp/paired-trick
node --import tsx tools/holdout/run.ts recovery .tmp/paired-trick
node --import tsx tools/holdout/run.ts reverse .tmp/paired-trick
node --import tsx tools/holdout/run.ts speed .tmp/paired-trick
node --import tsx tools/holdout/run.ts stress .tmp/paired-trick
node --import tsx tools/holdout/run.ts summary .tmp/paired-trick
```

The `plan` command only creates a missing manifest. It does not run physics.
