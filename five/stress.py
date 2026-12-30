"""Paired camera interventions on an independent sample. No primary score.

python -B stress.py plan --out runs/stress
python -B stress.py run --out runs/stress --root ROOT_HEX --jobs 4
python -B stress.py verify --out runs/stress

For a non-scored smoke test, add --pilot 2 --task shoves to plan. Use the
same root as the main evaluation. Trial order refers to the manifest, never
to which worker happened to finish last.
"""
from collections import Counter
from concurrent.futures import ProcessPoolExecutor, as_completed
from multiprocessing.util import Finalize
from pathlib import Path
import argparse
import gzip
import hashlib
import json
import math
import multiprocessing as mp
import random
import signal

from evaluate import exclusive
from freeze import HERE, N, TASKS, check, derive, digest, encode, load, protocol, save
from verify import check_row, compress

COUNT = 64
MODES = {
    'native': 'Original camera on each request.',
    'blank': 'Every channel is 177.',
    'frozen': 'Always return this episode’s opening RGB.',
    'previous': 'Always return the preceding layout’s opening RGB in the same task, cyclically.',
    'stickers': 'Up to three colored decals in different corners on uniform gray background only.',
    'dim': 'Round all RGB channels times 0.78 to nearest uint8.',
    'calibration': 'Rotate the image by +/-0.6 degrees and translate it by 3 mm in a random direction.',
}


def plan(tasks, n, runtime=None):
    check(tasks == list(TASKS) or (len(tasks) == 1 and tasks[0] in TASKS), 'Unexpected task list')
    check(2 <= n <= COUNT and (n < COUNT or tasks == list(TASKS)), 'Invalid sample size')
    return dict(schema='five-stress-v1', main=protocol(N, runtime),
                stress_sha256=digest(Path(__file__).read_bytes()), tasks=tasks,
                conditions=MODES, order=list(MODES), per_task=n, pilot=n < COUNT,
                shifted=True, primary=False, endpoints='Pass counts and paired changes vs native. No pass threshold.')


def schedule(root, tasks, n):
    # The primary draw is regenerated even if the primary run has not started.
    used = {s for group in derive(root, N).values() for s in group}
    prefix = b'five-stress-v1/' + bytes.fromhex(root)
    counter = 0
    result = {task: [] for task in tasks}
    for task in tasks:
        while len(result[task]) < n:
            h = hashlib.sha256(prefix + counter.to_bytes(8, 'big')).digest()
            counter += 1
            seed = int.from_bytes(h[:8], 'big') >> 11
            if seed >= 1_000_000 and seed not in used:
                used.add(seed)
                result[task].append(seed)
    return result


def read_plan(out, running):
    raw = (out/'protocol.json').read_bytes()
    p = json.loads(raw)
    runtime = None if running else p['main']['runtime']
    check(raw == encode(plan(p['tasks'], p['per_task'], runtime)), 'Stress sources or protocol changed')
    return p


def inputs(out, p, root=None, primary=None):
    path = out/'seed.json'
    root = root if root is not None else json.loads(path.read_bytes())['root']
    if primary is not None:
        main, receipt, _ = load(primary)
        check(main == p['main'] and receipt['root'] == root, 'Primary protocol or root mismatch')
    ids = schedule(root, p['tasks'], p['per_task'])
    receipt = encode(dict(root=root, protocol_sha256=digest(encode(p)), seeds_sha256=digest(encode(ids))))
    if not path.exists():
        save(path, receipt)
    check(path.read_bytes() == receipt, 'Mismatched root or schedule')
    return ids


def stickers(rgb, seed):
    """Generate once using the opening picture alone. No segmentation or scene access."""
    rng = random.Random(seed)
    h, w = rgb.shape[:2]
    spots = []
    palette = [(218, 57, 48), (31, 120, 210), (48, 152, 76), (232, 173, 30)]
    for corner in rng.sample(range(4), 4):
        if len(spots) == 3:
            break
        for _ in range(20):
            # Orthographic calibration is 2 px/mm, so radius in px equals diameter in mm.
            radius = rng.randint(10, 24)
            x, y = rng.randint(30, 106), rng.randint(30, 106)
            if corner & 1:
                x = w-1-x
            if corner & 2:
                y = h-1-y
            if bare(rgb, x, y, radius):
                spots.append((x, y, radius, rng.choice(palette), len(spots)))
                break
    return spots


def bare(rgb, x, y, radius):
    r = radius+3
    crop = rgb[y-r:y+r+1, x-r:x+r+1]
    lo, hi = int(crop.min()), int(crop.max())
    return 130 <= lo and hi <= 224 and hi-lo <= 5


def frame_filter(mode, seed, first, prior, details):
    # All transformations apply to an RGB copy. No model or physics changes.
    if mode == 'native':
        return lambda rgb: rgb
    if mode == 'blank':
        return lambda rgb: np.full_like(rgb, 177)
    if mode == 'frozen':
        return lambda rgb: first
    if mode == 'previous':
        return lambda rgb: prior
    if mode == 'dim':
        return lambda rgb: np.rint(rgb * .78).astype(np.uint8)
    if mode == 'calibration':
        rng = random.Random(seed)
        angle, a = rng.choice([-.6, .6]), rng.uniform(0, 2*math.pi)
        h, w = first.shape[:2]
        matrix = cv2.getRotationMatrix2D(((w-1)/2, (h-1)/2), angle, 1.)
        matrix[:, 2] += [6*math.cos(a), 6*math.sin(a)]
        details['affine'] = matrix.tolist()
        return lambda rgb: cv2.warpAffine(rgb, matrix, (w, h), flags=cv2.INTER_LINEAR,
                                          borderMode=cv2.BORDER_REPLICATE)
    check(mode == 'stickers', 'Unknown intervention')
    spots = stickers(first, seed)
    details.update(spots=spots, visible=[])
    def overlay(rgb):
        out, count = rgb.copy(), 0
        for x, y, r, color, shape in spots:
            if not bare(rgb, x, y, r):
                continue  # a hand, shadow or object has moved into the patch
            dy, dx = np.ogrid[-r:r+1, -r:r+1]
            crop = out[y-r:y+r+1, x-r:x+r+1]
            if shape == 0:
                crop[dx*dx+dy*dy <= r*r] = color
            elif shape == 1:
                crop[np.abs(dx)+np.abs(dy) <= r] = color
            else:
                crop[:] = color
            count += 1
        details['visible'].append(count)
        return out
    return overlay


def initialize(out):
    global camera, worker, bench, cv2, np
    signal.signal(signal.SIGINT, signal.SIG_IGN)
    p = read_plan(out, True)
    import bench
    import cv2
    import numpy as np
    from isolated import Worker
    cv2.setNumThreads(1)
    cv2.ocl.setUseOpenCL(False)
    camera = bench.Camera()
    worker = Worker(HERE/'policy.py', expected_sha256=p['main']['files']['policy.py'],
                    timeout=p['main']['timeout_s'])
    check(not worker.in_process, 'Isolated policy required')
    Finalize(None, camera.close, exitpriority=1)
    Finalize(None, worker.close, exitpriority=2)


def episode(task, i, seed, previous, mode):
    details = {}
    worker.last = None
    opening = shown = None
    try:
        prior = None
        if mode == 'previous':
            m, d, _ = bench.world(task, True, previous)
            prior = camera(m, d).copy()
            details['previous_seed'] = previous
        scene = bench.Experiment(task, True, seed, camera)
        first = camera(scene.m, scene.d).copy()
        opening = digest(first)
        transform = frame_filter(mode, seed, first, prior, details)
        def observe(m, d):
            nonlocal shown
            # No commands are accepted before the first observation.
            image = transform(first if shown is None else camera(m, d))
            if shown is None:
                shown = digest(image)
            return image
        scene.cam = observe
        row = json.loads(json.dumps(scene.run(worker), default=lambda x: x.item(), allow_nan=False))
    except Exception as exc:
        empty = digest(b'')
        trace = worker.last or dict(policy_sha256=worker.sha256, views=0, moves=0,
                                    rgb_sha256=empty, action_sha256=empty, trace_sha256=empty)
        row = dict(task=task, shifted=True, seed=seed, **trace, seconds=None, penetration_mm=None,
                   arms_hit=None, warnings=None, score={'ok': False}, ok=False,
                   error=f'Host {type(exc).__name__}: {exc}'[:180])
    row.update(index=i, mode=mode, opening_sha256=opening, shown_sha256=shown, intervention=details)
    row['row_sha256'] = digest(encode(row))
    return row


def validate(row, task, i, ids, mode, policy):
    check_row(row, task+'-ood', i, ids[i], policy)
    check(row['mode'] == mode, 'Wrong intervention order')
    if row['views'] and mode in ('native', 'frozen'):
        check(row['opening_sha256'] == row['shown_sha256'], 'Opening image mismatch')
    if row['views'] == 1:
        check(row['shown_sha256'] == row['rgb_sha256'], 'Worker received a different image')
    if row['views'] and mode == 'previous':
        check(row['intervention']['previous_seed'] == ids[i-1], 'Wrong preceding seed')


def pair(path, task, i, ids):
    data = path.read_bytes() if path.exists() else b''
    rows = [json.loads(line) for line in data.splitlines()]
    check(len(rows) <= len(MODES) and data == b''.join(map(encode, rows)), 'Malformed shard')
    for j, mode in enumerate(MODES):
        if j >= len(rows):
            row = episode(task, i, ids[i], ids[i-1], mode)
            validate(row, task, i, ids, mode, worker.sha256)
            data += encode(row)
            save(path, data)
        else:
            validate(rows[j], task, i, ids, mode, worker.sha256)


def failure(row):
    """First failed check for grouping only. Full metrics stay in the archive."""
    if row['error']:
        return row['error']
    if row['warnings']:
        return 'solver warning'
    if row['arms_hit']:
        return 'arm collision'
    if row['penetration_mm'] > 2:
        return 'contact penetration'
    s = row['score']
    if row['task'] in ('letters','shoves'):
        if row['task'] == 'shoves' and len(s['pushes']) != 2:
            return 'incomplete perturbations'
        if len(s['lifted']) != 4:
            return 'missing lift or recovery'
        return 'letter pose, displacement or settling'
    if row['task'] == 'cube':
        return 'insufficient gripped turn' if s['gripped_deg'] < 70 else 'cube motion or settling'
    if row['task'] == 'pens':
        return 'missing marker lift' if not (s['red_lifted'] and s['blue_lifted']) else 'insertion or settling'
    return 'earbud seating' if not s['bothSeated'] else 'lid, contact, lift or settling'


def report(out, p, schedule, pack):
    result = dict(primary=False, pilot=p['pilot'], seed_sha256=digest((out/'seed.json').read_bytes()),
                  protocol_sha256=digest(encode(p)), policy_sha256=p['main']['files']['policy.py'],
                  episodes=p['per_task']*len(p['tasks'])*len(MODES), per_task=p['per_task'], tasks={})
    for task, ids in schedule.items():
        path = out/(task+'.jsonl.gz')
        if pack:
            raw = b''.join((out/'shards'/f'{task}-{i:03}.jsonl').read_bytes() for i in range(len(ids)))
            if path.exists():
                check(gzip.decompress(path.read_bytes()) == raw, 'Shard/archive mismatch')
            else:
                save(path, compress(raw))
        archive = path.read_bytes()
        raw = gzip.decompress(archive)
        rows = [json.loads(line) for line in raw.splitlines()]
        check(len(rows) == len(ids)*len(MODES) and raw == b''.join(map(encode, rows)), 'Malformed archive')
        paired = [dict(zip(MODES, rows[j:j+len(MODES)])) for j in range(0, len(rows), len(MODES))]
        for i, trials in enumerate(paired):
            for mode, row in trials.items():
                validate(row, task, i, ids, mode, p['main']['files']['policy.py'])
            check(len({r['opening_sha256'] for r in trials.values()} - {None}) <= 1, 'Unequal initial RGB')
            previous = paired[i-1]['native']['opening_sha256']
            if previous and trials['previous']['views']:
                check(previous == trials['previous']['shown_sha256'], 'Incorrect preceding image')
        counts = {}
        for mode in MODES:
            group = [trials[mode] for trials in paired]
            k = sum(row['ok'] for row in group)
            counts[mode] = dict(success=k, n=len(ids), rate=k/len(ids),
                lost=sum(t['native']['ok'] and not t[mode]['ok'] for t in paired),
                gained=sum(not t['native']['ok'] and t[mode]['ok'] for t in paired),
                changed_openings=sum(bool(r['views']) and r['shown_sha256'] != r['opening_sha256'] for r in group),
                same_commands=sum(t['native']['action_sha256'] == t[mode]['action_sha256'] for t in paired),
                failures=dict(Counter(failure(row) for row in group if not row['ok'])))
            if mode == 'stickers':
                counts[mode]['decal_counts'] = dict(Counter(str(len(r['intervention'].get('spots', []))) for r in group))
        result['tasks'][task] = dict(rows_sha256=digest(raw), gzip_sha256=digest(archive), counts=counts)
        print(task, {name: value['success'] for name, value in counts.items()}, 'out of', len(ids))
    raw = (json.dumps(result, indent=2, sort_keys=True, ensure_ascii=False)+'\n').encode()
    path = out/'summary.json'
    if pack and not path.exists():
        save(path, raw)
    check(path.read_bytes() == raw, 'Summary mismatch')
    print('Pilot' if p['pilot'] else 'Stress only', 'summary SHA-256', digest(raw))


def run(out, p, root, jobs, primary):
    ids = inputs(out, p, root, primary)
    if (out/'summary.json').exists():
        return report(out, p, ids, False)
    folder = out/'shards'
    folder.mkdir(exist_ok=True)
    with ProcessPoolExecutor(max_workers=jobs, mp_context=mp.get_context('spawn'),
                             initializer=initialize, initargs=(out,)) as pool:
        futures = [pool.submit(pair, folder/f'{task}-{i:03}.jsonl', task, i, group)
                   for task, group in ids.items() for i in range(len(group))]
        try:
            for n, f in enumerate(as_completed(futures), 1):
                f.result()
                if n % 8 == 0:
                    print(f'{n}/{len(futures)} paired layouts', flush=True)
        finally:
            for f in futures:
                f.cancel()
    check(p == read_plan(out, True), 'Protocol changed')
    report(out, p, ids, True)


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    cli.add_argument('action', choices=('plan','run','verify'))
    cli.add_argument('--out', type=Path, default=Path('runs/stress'))
    cli.add_argument('--task', choices=TASKS)
    cli.add_argument('--pilot', type=int)
    cli.add_argument('--root')
    cli.add_argument('--primary', type=Path, help='Also require the matching primary protocol and root')
    cli.add_argument('--jobs', type=int, default=4)
    args = cli.parse_args()
    out = args.out.resolve()
    if args.action == 'plan':
        check(not args.root and not args.primary and (args.pilot is None or 2 <= args.pilot < COUNT),
              'Plan before drawing a root')
        raw = encode(plan([args.task] if args.task else list(TASKS), args.pilot or COUNT))
        out.mkdir(parents=True, exist_ok=False)
        save(out/'protocol.json', raw)
        print('Stress protocol SHA-256', digest(raw))
    elif args.action == 'verify':
        check(not (args.root or args.pilot or args.task), 'Verification reads the receipt directly')
        p = read_plan(out, False)
        report(out, p, inputs(out, p, primary=args.primary), False)
    else:
        check(args.root and not (args.pilot or args.task) and args.jobs > 0, 'Run needs --root HEX and a positive job count')
        with exclusive(out):
            run(out, read_plan(out, True), args.root, args.jobs, args.primary)
