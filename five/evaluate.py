"""Run or resume an issued plan. Ctrl+C drains active shards before exit."""
import argparse
import contextlib
from concurrent.futures import FIRST_COMPLETED, ProcessPoolExecutor, wait
import json
import multiprocessing as mp
from multiprocessing.util import Finalize
import os
from pathlib import Path
import signal
import time

from freeze import HERE, CELLS, SHARD, TASKS, check, digest, encode, load, save
from verify import check_row, read_shard, report


@contextlib.contextmanager
def exclusive(out):
    """OS-released writer lock, including after an interrupted command."""
    with (out/'evaluation.lock').open('a+b') as f:
        f.seek(0)
        if os.name == 'nt':
            import msvcrt
            msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        yield


def initialize(out):
    global camera, worker, schedule, code, Experiment
    signal.signal(signal.SIGINT, signal.SIG_IGN)
    plan, _, schedule = load(out, running=True)
    code = plan['files']['policy.py']
    from bench import Camera, Experiment, TASKS as tasks, LIMIT, SETTLE
    from isolated import Worker
    check(tuple(tasks) == TASKS and LIMIT == plan['simulation_limit_s']
          and SETTLE == plan['settle_s'], 'Benchmark settings changed')
    camera = Camera()
    worker = Worker(HERE/'policy.py', expected_sha256=code, timeout=plan['timeout_s'])
    check(not worker.in_process, 'Isolation is required')
    Finalize(None, camera.close, exitpriority=1)
    Finalize(None, worker.close, exitpriority=2)


def episode(cell, i):
    task, shifted = CELLS[cell]
    seed = schedule[cell][i]
    worker.last = None
    try:
        row = Experiment(task, shifted, seed, camera).run(worker)
        # Convert NumPy scalars and reject any non-finite JSON values.
        row = json.loads(json.dumps(row, allow_nan=False, default=lambda v: v.item()))
    except Exception as exc:
        empty = digest(b'')
        trace = worker.last or dict(policy_sha256=code, views=0, moves=0,
                                    rgb_sha256=empty, action_sha256=empty, trace_sha256=empty)
        row = dict(task=task, shifted=shifted, seed=seed, **trace, seconds=None,
                   penetration_mm=None, arms_hit=None, warnings=None, score={'ok': False},
                   error=f'Host {type(exc).__name__}: {exc}'[:180], ok=False)
    row['index'] = i
    row['row_sha256'] = digest(encode(row))
    check_row(row, cell, i, seed, code)
    return row


def shard(path, cell, start):
    ids = schedule[cell]
    rows = read_shard(path, cell, start, ids, code, partial=True) if path.exists() else []
    done = len(rows)
    for i in range(start + done, min(start + SHARD, len(ids))):
        rows.append(episode(cell, i))
        # Atomic, bounded snapshots include every earlier row in this shard.
        save(path, b''.join(map(encode, rows)))
    return len(rows) - done


def pending(out, schedule, policy):
    tasks, saved = [], 0
    for cell, ids in schedule.items():
        folder = out/'shards'/cell
        folder.mkdir(parents=True, exist_ok=True)
        for start in range(0, len(ids), SHARD):
            path = folder/f'{start:05d}.jsonl'
            n = len(read_shard(path, cell, start, ids, policy, partial=True)) if path.exists() else 0
            saved += n
            if n < min(SHARD, len(ids) - start):
                tasks.append((path, cell, start))
    return iter(tasks), saved


def evaluate(out, jobs):
    check(jobs > 0, 'Use at least one process')
    plan, _, seeds = load(out, running=True)
    if (out/'summary.json').exists():
        report(out)
        return
    todo, count = pending(out, seeds, plan['files']['policy.py'])
    total = plan['per_cell'] * len(CELLS)
    print('Verified prior rows', count, 'of', total, flush=True)
    start_time = time.monotonic()
    initial = count
    stop = False
    def finish_active(*_):
        nonlocal stop
        stop = True
    previous = signal.signal(signal.SIGINT, finish_active)
    try:
        with ProcessPoolExecutor(max_workers=jobs, mp_context=mp.get_context('spawn'),
                                 initializer=initialize, initargs=(out,)) as pool:
            active = {}
            while True:
                while not stop and len(active) < jobs:
                    job = next(todo, None)
                    if not job:
                        break
                    active[pool.submit(shard, *job)] = job[1]
                if not active:
                    break
                finished, _ = wait(active, timeout=.5, return_when=FIRST_COMPLETED)
                for future in finished:
                    cell = active.pop(future)
                    count += future.result()
                    elapsed = time.monotonic() - start_time
                    print(f'{count}/{total} {cell} {(count-initial)/elapsed:.2f} episodes/s',
                          'draining' if stop else '', flush=True)
    finally:
        signal.signal(signal.SIGINT, previous)
    if count < total:
        raise SystemExit('Paused. Rerun evaluate.py with the same directory to continue.')
    report(out, pack=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, default=Path('runs'))
    parser.add_argument('--jobs', type=int, default=4)
    args = parser.parse_args()
    with exclusive(args.out.resolve()):
        evaluate(args.out.resolve(), args.jobs)
