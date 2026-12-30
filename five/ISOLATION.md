# RGB-only policy adapter

`isolated.py` is standalone. Use the same Python environment as the evaluator,
with NumPy and OpenCV installed. Tested with CPython 3.12.16, NumPy 2.6.0
and OpenCV 5.1.0. Run `python -B test_isolated.py` for synthetic checks.

## Entry point

Submit one uncompressed UTF-8 Python file of at most **5,000 bytes**, including
comments and line endings. The evaluator hashes the exact file before decoding.
The example below describes the interface only.

```python
import numpy as np, cv2 as cv, math

def play(see, move):
    rgb = see()
    # Decide what to do from pixels alone.
    move(0, .14, .1, .15, 0., .05, .7, roll=.2)
    move(1, .0, .14, .025, 0., .09, .7)
```

Call `see()` before any motion and at least once. Every call returns a fresh,
writable, C-contiguous H × W × 3 NumPy array in RGB order, dtype uint8. A
policy may retain previous images and local state within that episode.
`move(arm, x, y, z, yaw, gap, seconds, roll=0.)` requests absolute motion
of one arm. Use integer 0 or 1 and finite numerical arguments. The evaluator
always receives eight positional values. Its return value is discarded.
Only `see()` supplies observations. Limits are 64 images and 96 moves.

## Evaluation

Create one worker per evaluator process. Reuse it serially across starts.

```python
from isolated import Worker, PolicyError

with Worker(path, expected_sha256=registered_digest) as worker:
    for start in starts:
        simulator.reset(start)
        record = worker.play(simulator.see, simulator.move)
        save(start, record, simulator.score())
```

The child starts via the current interpreter in isolated mode with a minimal
environment, no inherited evaluator objects, and a private binary pipe.
Only source bytes travel during startup. At each episode it executes the
compiled code in a new namespace. Its requests carry an image opcode or
one motion packet. Successful responses contain RGB dimensions and pixels
or a one-byte acknowledgement. A rejected callback aborts the episode.
No identifier, seed, elapsed time, state, outcome or score reaches the policy.
The child reuses its Python interpreter and native libraries. OpenCV runs
single-threaded with OpenCL off and its RNG reset each episode.

On error, record the failure and `worker.last` rather than dropping the row.
A callback exception propagates to the caller. The child cannot see its text.
The 30 s wall watchdog kills a stuck policy and the next call starts a clean
child. It cannot interrupt a blocked evaluator callback. The evaluator owns
the simulated-time limit, physical action limits, fixed observation geometry,
hidden inputs, independent seed allocation, scoring and failure policy.
Do not put overlays or metadata in the pixels. Keep test scores outside the
development loop. Use `Worker(path, in_process=True)` only for trusted local
debugging. It skips subprocess isolation and the wall watchdog.

## Audit and replay

Use `python isolated.py inspect policy.py` to check syntax, byte count and
SHA-256. Save the dictionary returned by `play` with each result. For a fresh
simulation from the same starting conditions, pass `expected=record` to
`play` to compare all six fields. The byte streams are uncompressed.

| Field | Exact input |
| --- | --- |
| policy_sha256 | Submitted bytes, before decoding |
| rgb_sha256 | All RGB images concatenated in call order, row-major |
| action_sha256 | Concatenated little-endian `<B7d` packets including roll |
| trace_sha256 | Interleaved `S` + uint32 little-endian height and width + RGB bytes, or `M` + motion packet |
| views, moves | Number of valid frames and accepted motion packets |

For an offline replay, save the observed frames in call order using
`np.save("rgb.npy", np.stack(frames), allow_pickle=False)` and the record as
JSON. Run `python isolated.py verify policy.py record.json rgb.npy` or call
`worker.verify(frames, record)` with an iterable of arrays. This feeds only
the recorded images and recomputes all commands and hashes. It rejects a
different source file, missing or extra frames and mismatched digests.
Confirm the physics and outcome separately by rerunning the simulator.

## Review boundary

Inspect every submission before running it. The AST subset allows top-level
imports of `numpy`, `cv2` and `math` with aliases, helper functions, recursion,
lambdas, comprehensions and generators. The module exposes explicit numeric,
image and container operations. See `_SAFE`, `_METHODS`, `_NUMPY`, `_LINALG`,
`_CV` and `_NODES`. Avoid decorators, classes, exception handling, dynamic
imports, reflection, private attributes, text formatting, file access,
networking, timing, randomness and uninitialized buffers. Prefer deterministic
tie breaks and avoid iteration over unordered string sets.

These restrictions support review of a trusted, frozen policy. Python AST
checks cannot prove that arbitrary code is safe or deterministic. Native
extensions run under the local OS account. There is no hard memory limit.
Untrusted submissions require separate OS isolation, resource limits and
independent review before execution.
