"""Paired contact transfer, a separate distribution with no pass threshold.

python -B tools/five/repair/transfer.py plan --out DIR
python -B tools/five/repair/transfer.py run --out DIR --beacon SECOND_ROUND.json
python -B tools/five/repair/transfer.py verify --out DIR

Use plan --pilot 4 then run without --beacon for a disjoint development test.
The plan commits to the method. The receipt records the execution script
separately. Public beacon data is supplied locally, without signature checks.
"""
import argparse
from contextlib import ExitStack
import gzip
import json
import math
from pathlib import Path
import re
import signal
import sys
import time

sys.dont_write_bytecode = True
FIVE = Path(__file__).resolve().parents[3] / 'five'
sys.path.insert(0, str(FIVE))
from freeze import check, digest, encode, derive, protocol, save, N
from stress import schedule as stress_seeds, COUNT, TASKS
from verify import compress, check_row
from evaluate import exclusive
from beacon import pulse_time

DOMAIN = 'five-contact-transfer-v1/'
ROUND, PAIRS = 6773996, 320
FIRST = '96419d96c361574d19679cef54220733b17623517724abacd9c0634253c67ba1'
ORIGINAL = 'f631b6f39cfba706df0d5ee0c050a44db2ee39553f64297e9c87dfe6e5cc5022'
NEW = '06f36f05640a9026363d557699d5f81c67740dafeefd61c239f620e359804753'
PATHS = dict(old=FIVE/'policy.py', new=FIVE/'next'/'policy.py')


def plan(pilot=0, runtime=None):
    check(type(pilot) is int and 0 <= pilot <= 100, 'Bad pilot size')
    base = protocol(N, runtime)
    check(digest(encode(base)) == ORIGINAL, 'Original sources or runtime changed')
    check(digest(PATHS['new'].read_bytes()) == NEW, 'Candidate changed')
    return dict(
        schema='five-contact-transfer-v1', pilot=bool(pilot), pairs=pilot or PAIRS,
        primary=False, cell='shoves-standard', base_protocol_sha256=ORIGINAL,
        files=base['files'], runtime=base['runtime'],
        controllers=dict(old=base['files']['policy.py'], new=NEW),
        draw=dict(round=ROUND, domain=DOMAIN, first_round=6773846, first_root=FIRST,
                  rule='First 53 bits of SHA256(ASCII domain || 32 raw drand randomness bytes || '
                       'uint64 counter big-endian starting at 0). Keep in stream order, rejecting '
                       'IDs below 1000000, duplicates, and both rounds of primary and paired stress IDs. '
                       'Pilots use consecutive development IDs starting at 0 instead.'),
        intervention='Only widen each independent shove angle about -Y from +/-0.27 rad to +/-pi/3. '
                     'For each original pending acceleration (x,y), a=atan2(x,-y)*((pi/3)/0.27), '
                     'r=hypot(x,y), use (r*sin(a),-r*cos(a)). Same delay and offset draws, '
                     '40 ms pulse, trigger, mass scaling, moment=offset*force_y and scoring. '
                     'No choice by identity, placement, contact or result. No state writes.',
        pairing='All layouts run twice with fresh worlds, isolated policy workers. Old first at even '
                'zero-based indices, new first at odd. Within each pair share the first native RGB '
                'render for identical simulation time, physical state and visible transforms. '
                'Independently render distinct states. Opening RGB hashes must agree.',
        contact='Any 2 ms guard sample with different letter bodies in contact, distance <=0, '
                'active constraint and normal force >0, including final settling. Count each '
                'time step at most once per episode. Contact is a possible outcome of actions.',
        endpoints='All scheduled pairs. Original end-to-end ok, errors/timeouts count as failures. '
                  'Report old/new successes and rates, both, neither, gains, regressions and net. '
                  'Report contacts per controller separately. No contact-conditioned filtering, '
                  'no replacements, no threshold. This is not a primary benchmark.')


def schedule(p, root):
    if p['pilot']:
        return list(range(p['pairs']))
    check(root != FIRST and re.fullmatch('[0-9a-f]{64}', root), 'Invalid second draw')
    seen = set()
    for draw in (FIRST, root):
        for table in (derive(draw, N), stress_seeds(draw, list(TASKS), COUNT)):
            for ids in table.values():
                seen.update(ids)
    prefix = DOMAIN.encode('ascii') + bytes.fromhex(root)
    ids, k = [], 0
    while len(ids) < PAIRS:
        word = digest(prefix + k.to_bytes(8, 'big'))
        k += 1
        seed = int(word[:16], 16) >> 11
        if seed >= 1_000_000 and seed not in seen:
            seen.add(seed)
            ids.append(seed)
    return ids


def widen(judge):
    import numpy as np
    pushes = []
    check(len(judge.pending) == 2, 'Expected two pending pulses')
    for i, (delay, (x, y), offset) in enumerate(judge.pending):
        angle = math.atan2(x, -y) * ((math.pi/3)/.27)
        r = math.hypot(x, y)
        acc = r * np.array([math.sin(angle), -math.cos(angle)])
        judge.pending[i] = delay, acc, offset
        pushes.append([float(delay), *acc.tolist(), float(offset)])
    return pushes


def expected_pulses(seed):
    """Recompute inputs from the independent shove stream, without a world."""
    import numpy as np
    rng = np.random.default_rng(np.random.SeedSequence(seed).spawn(3)[2])
    for _ in range(2):
        a = rng.uniform(-.27, .27) * ((math.pi/3)/.27)
        r = rng.uniform(17, 20)
        yield [rng.uniform(.42, .93), r*math.sin(a), -r*math.cos(a), rng.uniform(-.0016, .0016)]


def commit(path, raw):
    # One writer under the evaluator's lock. Never replace a completed record.
    if not path.exists():
        check(not path.with_suffix(path.suffix+'.writing').exists(), f'Inspect pending write: {path}')
        save(path, raw)
    check(path.read_bytes() == raw, f'Conflicting bytes: {path}')


def inputs(out, running=False, beacon=None):
    raw = (out/'protocol.json').read_bytes()
    p = json.loads(raw)
    check(raw == encode(plan(p['pairs'] if p['pilot'] else 0, None if running else p['runtime'])),
          'Changed plan')
    root = beacon_hash = None
    pulse = out/'beacon.json'
    if p['pilot']:
        check(not beacon and not pulse.exists(), 'No public draw for pilot')
    else:
        check(not running or time.time() >= pulse_time(ROUND), 'Round not due yet')
        data = (beacon or pulse).read_bytes()
        record = json.loads(data)
        check(record['round'] == ROUND and type(record['round']) is int, 'Wrong drand round')
        root = record['randomness']
        beacon_hash = digest(data)
    ids = schedule(p, root)
    receipt = dict(root=root, beacon_sha256=beacon_hash, protocol_sha256=digest(raw),
                   script_sha256=digest(Path(__file__).read_bytes()), seeds=ids)
    if running:
        if not p['pilot']:
            commit(pulse, data)
        commit(out/'seed.json', encode(receipt))
    check((out/'seed.json').read_bytes() == encode(receipt), 'Changed schedule or execution script')
    return p, ids


class SharedRGB:
    """Cache only within a layout. No replay by frame number or after a state change."""
    def __init__(self, camera):
        self.camera = camera
        self.cache = {}

    def __call__(self, m, d):
        import mujoco as mj
        import numpy as np
        spec = mj.mjtState.mjSTATE_INTEGRATION
        state = np.empty(mj.mj_stateSize(m, spec))
        mj.mj_getState(m, d, state, spec)
        # Include pre-integration transforms actually used by mjv_updateScene.
        key = b''.join(x.tobytes() for x in (state, m.geom_rgba, m.geom_size, m.geom_type,
                       d.geom_xpos, d.geom_xmat, d.cam_xpos, d.cam_xmat, d.light_xpos, d.light_xdir))
        if key not in self.cache:
            self.cache[key] = self.camera(m, d).copy()
        frame = self.cache[key]
        self.samples.append([digest(key), digest(frame)])
        return frame.copy()


def experiment(seed, camera):
    import bench
    import numpy as np

    class Watched(bench.Experiment):
        def guard(self):
            super().guard()
            # Same post-step guard as the registered evaluator, every 2 ms.
            # The implicitfast contact list describes the start of this step.
            c = self.d.contact
            for k in np.flatnonzero(self.cross[c.geom1, c.geom2]):
                a = c.efc_address[k]
                if c.dist[k] <= 0 and a >= 0 and self.d.efc_force[a] > 0:
                    self.touch['steps'] += 1
                    if self.touch['first_ms'] is None:
                        self.touch['first_ms'] = round(1000*(self.d.time-self.start-self.m.opt.timestep))
                    break

    game = Watched('shoves', False, seed, camera)
    game.pushes = widen(game.judge)
    b = game.m.geom_bodyid
    letters = np.isin(b, game.judge.ids)
    game.cross = letters[:, None] & letters & (b[:, None] != b)
    game.touch = dict(steps=0, first_ms=None)
    return game


def episode(i, seed, camera, worker):
    worker.last = None
    camera.samples = []
    game = None
    try:
        game = experiment(seed, camera)
        row = game.run(worker)
        row = json.loads(json.dumps(row, allow_nan=False, default=lambda x: x.item()))
    except Exception as exc:
        empty = digest(b'')
        trace = worker.last or dict(policy_sha256=worker.sha256, views=0, moves=0,
                                    rgb_sha256=empty, action_sha256=empty, trace_sha256=empty)
        row = dict(task='shoves', shifted=False, seed=seed, **trace, seconds=None,
                   penetration_mm=None, arms_hit=None, warnings=None, score=dict(ok=False),
                   error=f'Host {type(exc).__name__}: {exc}'[:180], ok=False)
    row.update(index=i, frames=camera.samples, pulses=game.pushes if game else None,
               contact=game.touch if game and row['seconds'] is not None else None)
    row['row_sha256'] = digest(encode(row))
    return row


def checked(raw, i, seed, p):
    pair = json.loads(raw)
    check(encode(pair) == raw and pair.keys() == PATHS.keys(), f'Invalid pair {i}')
    seen, pulses = {}, list(expected_pulses(seed))
    for key, row in pair.items():
        check_row(row, 'shoves-standard', i, seed, p['controllers'][key])
        touch = row['contact']
        if touch is None:
            check(not row['ok'] and row['error'] and row['seconds'] is None, 'Missing contact audit')
        else:
            n, first = touch['steps'], touch['first_ms']
            check(type(n) is int and 0 <= n <= 22800 and
                  ((not n and first is None) or (n and type(first) is int and 0 <= first < 45600)),
                  'Invalid contact measurement')
        if row['pulses'] is not None:
            check(len(row['pulses']) == 2, 'Invalid pulse count')
            for actual, expected in zip(row['pulses'], pulses):
                # Allow roundoff from recovering the original angle via atan2.
                check(len(actual) == 4 and math.dist(actual, expected) < 1e-12, 'Wrong scheduled shove')
        else:
            check(touch is None, 'Missing pulses')
        check(len(row['frames']) == row['views'], 'Frame count mismatch')
        for state, rgb in row['frames']:
            check(re.fullmatch('[0-9a-f]{64}', state) and re.fullmatch('[0-9a-f]{64}', rgb)
                  and seen.setdefault(state, rgb) == rgb, 'Inconsistent RGB for shared state')
    a, b = pair['old'], pair['new']
    if a['frames'] and b['frames']:
        check(a['frames'][0] == b['frames'][0], 'Unpaired opening')
    if a['pulses'] is not None and b['pulses'] is not None:
        check(a['pulses'] == b['pulses'], 'Unpaired shoves')
    return pair


def matched_triggers(pair):
    # Planned vectors match by design. Actual deposits are endogenous.
    a, b = (pair[key]['score'].get('pushes', []) for key in PATHS)
    return len(a) == len(b) == 2 and all(x[:2] == y[:2] and x[4] == y[4] for x, y in zip(a, b))


def report(out, p, ids, pack=False):
    archive = out/'pairs.jsonl.gz'
    if pack:
        data = b''.join((out/'pairs'/f'{i:03d}.json').read_bytes() for i in range(len(ids)))
        if not archive.exists():
            commit(archive, compress(data))
        check(gzip.decompress(archive.read_bytes()) == data, 'Archive and checkpoints differ')
    raw = gzip.decompress(archive.read_bytes())
    lines = raw.splitlines(keepends=True)
    n = len(ids)
    check(len(lines) == n, 'Wrong pair count')
    rows = [checked(line, i, ids[i], p) for i, line in enumerate(lines)]
    totals = {}
    for key in PATHS:
        runs = [pair[key] for pair in rows]
        k = sum(r['ok'] for r in runs)
        totals[key] = dict(success=k, rate=k/n, errors=sum(bool(r['error']) for r in runs),
                           contact=sum(bool(r['contact'] and r['contact']['steps']) for r in runs),
                           contact_unknown=sum(r['contact'] is None for r in runs))
    gains = [i for i, r in enumerate(rows) if r['new']['ok'] and not r['old']['ok']]
    losses = [i for i, r in enumerate(rows) if r['old']['ok'] and not r['new']['ok']]
    both = totals['old']['success'] - len(losses)
    net = len(gains)-len(losses)
    result = dict(schema=p['schema'], pilot=p['pilot'], primary=False, pairs=n, **totals,
                  both=both, neither=n-both-len(gains)-len(losses),
                  improved=len(gains), regressed=len(losses), net=net, delta_rate=net/n,
                  gains=gains, regressions=losses,
                  matched_openings=sum(bool(r['old']['frames'] and r['new']['frames']) for r in rows),
                  matched_plans=sum(all(v['pulses'] is not None for v in r.values()) for r in rows),
                  matched_targets_times_durations=sum(map(matched_triggers, rows)),
                  receipt_sha256=digest((out/'seed.json').read_bytes()), rows_sha256=digest(raw),
                  gzip_sha256=digest(archive.read_bytes()))
    target = out/'summary.json'
    if pack:
        commit(target, encode(result))
    check(target.read_bytes() == encode(result), 'Summary mismatch')
    print(encode(result).decode().strip())


def verify(out):
    report(out, *inputs(out))


def run(out, beacon):
    p, ids = inputs(out, True, beacon)
    import bench
    from isolated import Worker
    folder = out/'pairs'
    folder.mkdir(exist_ok=True)
    paths = [folder/f'{i:03d}.json' for i in range(len(ids))]
    pending = []
    for i, path in enumerate(paths):
        if path.exists():
            checked(path.read_bytes(), i, ids[i], p)
        else:
            check(not path.with_suffix('.json.writing').exists(), f'Inspect pending write: {path}')
            pending.append(i)
    if pending:
        check(not (out/'summary.json').exists() and not (out/'pairs.jsonl.gz').exists(),
              'Use verify for a finished archive')
        stop = False
        def pause(*_):
            nonlocal stop
            stop = True
        with ExitStack() as stack:
            cam = bench.Camera()
            stack.callback(cam.close)
            workers = {k:stack.enter_context(Worker(path, expected_sha256=p['controllers'][k], timeout=30))
                       for k, path in PATHS.items()}
            check(not any(w.in_process for w in workers.values()), 'Isolation required')
            previous = signal.signal(signal.SIGINT, pause)
            stack.callback(signal.signal, signal.SIGINT, previous)
            for i in pending:
                shared = SharedRGB(cam)
                order = ('new', 'old') if i % 2 else ('old', 'new')
                raw = encode({k:episode(i, ids[i], shared, workers[k]) for k in order})
                commit(paths[i], raw)
                checked(raw, i, ids[i], p)
                print(f'Saved pair {i+1}/{len(ids)}', flush=True)
                if stop:
                    raise SystemExit('Paused after pair. Run the same command to resume.')
    report(out, p, ids, pack=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('action', choices=('plan', 'run', 'verify'))
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--pilot', type=int)
    parser.add_argument('--beacon', type=Path)
    args = parser.parse_args()
    out = args.out.resolve()
    if args.action == 'plan':
        check(not args.beacon and (args.pilot is None or args.pilot > 0), 'Bad plan arguments')
        raw = encode(plan(args.pilot or 0))
        out.mkdir(parents=True, exist_ok=False)
        (out/'protocol.json').write_bytes(raw)
        print('Protocol SHA-256', digest(raw))
        return
    check(args.pilot is None and (args.action == 'run' or not args.beacon), 'Bad arguments')
    if args.action == 'run':
        with exclusive(out):
            run(out, args.beacon)
    else:
        verify(out)


if __name__ == '__main__':
    main()
