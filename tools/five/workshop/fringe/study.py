"""One-line follow-up, with separate known and fresh results. See DESIGN.md."""
import argparse
from concurrent.futures import ProcessPoolExecutor
from contextlib import ExitStack
from io import BytesIO
import json
import multiprocessing as mp
from multiprocessing.util import Finalize
from pathlib import Path
import sys
import time
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import design as d
from design import HERE, HASHES, KNOWN, p, check, digest, encode
from beacon import fetch
import paired

PILOT = d.ROOT/'.tmp/fringe-pilot'
DEFAULT = d.ROOT/'.tmp/fringe-work'
PUBLISHED = d.FIVE/'analysis/fringe'
PREVIOUS = d.BASE/'paired'


def actors():
    return {k: p.Worker(path, expected_sha256=HASHES[k], timeout=30)
            for k, path in d.PROGRAMS.items()}


def init(protocol, pilot):
    global workers, camera, fingerprint
    check(d.plan(True) == protocol if pilot else d.registered(True) == protocol, 'Different worker sources')
    fingerprint = digest(encode(protocol))
    workers = actors()
    for w in workers.values():
        Finalize(None, w.close, exitpriority=2)
    camera = p.bench.Camera()
    Finalize(None, camera.close, exitpriority=1)


def one(args):
    path, task, index, seed = args
    raw = paired.run(task, index, seed, fingerprint, workers, camera)
    p.preserve(path, raw)


def get_plan(pilot, running):
    return d.plan(running) if pilot else d.registered(running)


def inputs(folder, pilot, running=False):
    protocol = get_plan(pilot, running)
    check((folder/'protocol.json').read_bytes() == encode(protocol), 'Changed local protocol')
    draw = d.schedule(protocol, None if pilot else (folder/'beacon.json').read_bytes(), pilot)
    check((folder/'seed.json').read_bytes() == encode(draw), 'Changed seed schedule')
    return protocol, draw


def prepare(folder, pilot, source):
    protocol = get_plan(pilot, True)
    folder.mkdir(parents=True, exist_ok=True)
    pulse = None
    if not pilot:
        check(time.time() >= d.pulse_time(d.DRAW), 'Public round not due')
        path = folder/'beacon.json'
        pulse = p.existing(path)
        if not pulse:
            pulse = source.read_bytes() if source else encode(fetch(protocol))
        p.check_beacon(pulse, d.DRAW)
        p.preserve(path, pulse)
    draw = d.schedule(protocol, pulse, pilot)
    p.preserve(folder/'protocol.json', encode(protocol))
    p.preserve(folder/'seed.json', encode(draw))
    print('Schedule', digest(encode(draw)), 'pilot' if pilot else 'fresh', flush=True)


def jobs(folder, draw):
    for task, seeds in draw['seeds'].items():
        for i, seed in enumerate(seeds):
            yield folder/'pairs'/task/f'{i:04}.zip', task, i, seed


def existing(row, stamp):
    path, task, i, seed = row
    raw = p.existing(path)
    if raw is None:
        return False
    paired.inspect(raw, task, i, seed, stamp, HASHES)
    p.preserve(path, raw)
    return True


def run(folder, pilot, count):
    protocol, draw = inputs(folder, pilot, True)
    for task in protocol['tasks']:
        (folder/'pairs'/task).mkdir(parents=True, exist_ok=True)
    schedule = list(jobs(folder, draw))
    n = len(schedule)
    todo = [row for row in schedule if not existing(row, draw['protocol_sha256'])]
    done = start = n-len(todo)
    print('Verified', done, 'of', n, 'prior pairs', flush=True)
    if not todo:
        return
    clock = time.monotonic()
    with ProcessPoolExecutor(max_workers=count, mp_context=mp.get_context('spawn'),
                             initializer=init, initargs=(protocol, pilot)) as pool:
        for _ in pool.map(one, todo, chunksize=1):
            done += 1
            if done % 50 == 0 or done == n:
                elapsed = time.monotonic()-clock
                print(f'Saved {done}/{n} at {(done-start)/elapsed:.2f} pairs/s', flush=True)


def bundle(rows):
    stream = BytesIO()
    with ZipFile(stream, 'w') as outer:
        for i, raw in rows:
            outer.writestr(ZipInfo(f'{i:04}.zip'), raw, compress_type=ZIP_DEFLATED, compresslevel=6)
    return stream.getvalue()


def archive(folder, dest, pilot):
    protocol, draw = inputs(folder, pilot, True)
    dest.mkdir(parents=True, exist_ok=True)
    for name in ['protocol.json', 'seed.json']+([] if pilot else ['beacon.json']):
        p.preserve(dest/name, (folder/name).read_bytes())
    for task, seeds in draw['seeds'].items():
        rows = []
        for i, seed in enumerate(seeds):
            path = folder/'pairs'/task/f'{i:04}.zip'
            raw = p.retry(path.read_bytes)
            paired.inspect(raw, task, i, seed, draw['protocol_sha256'], HASHES)
            rows.append((i, raw))
        p.preserve(dest/f'{task}.zip', bundle(rows))


def first_study():
    doc = json.loads(p.pinned(PREVIOUS/'summary.json', d.SOURCE))
    cases = doc['tasks']['cube']['wrist']['failures']
    _, original = d.prior_seeds()
    check([(r['index'], r['seed']) for r in cases] ==
          [(i, original['cube'][i]) for i in KNOWN], 'Different known failures')
    return {i: original['cube'][i] for i in KNOWN}


def photos(i):
    with ZipFile(PREVIOUS/p.filename('cube', i)) as z:
        pair = json.loads(z.read('record.json'))
        p.fingerprint(pair, 'pair_sha256')
        check(pair['task'] == 'cube' and pair['index'] == i and not pair['wrist']['ok'] and
              pair['wrist']['views'] == 2, 'Wrong archived miss')
        frames = [p.read_png(z, name+'-raw.png') for name in ('opening', 'wrist/01')]
        events = [e for e in pair['wrist']['events'] if e[1] == 'S']
        check([digest(a) for a in frames] == [e[3] for e in events], 'Different archive images')
        return pair, frames


def same_original(pair, old):
    check(encode(pair['wrist']) == encode(old['wrist']) and
          pair['opening'] == old['opening'], 'Original camera or judged replay did not reproduce')
    check(pair['clean']['events'][:3] == old['wrist']['events'][:3] and
          pair['clean']['views'] == 2 and pair['clean']['rgb_sha256'] == old['wrist']['rgb_sha256'],
          'The counterfactual does not use the same two photos')


def known(dest):
    """Only the cube. Both policies finish seeing before their first possible divergence."""
    protocol = d.registered(True)
    stamp = digest(encode(protocol))
    out = []
    dest.mkdir(parents=True, exist_ok=True)
    with ExitStack() as stack:
        workers = {k: stack.enter_context(w) for k,w in actors().items()}
        for i, seed in first_study().items():
            old, frames = photos(i)
            check(seed == old['seed'], 'Known seed changed')
            saved = iter(frames)
            raw = paired.run('cube', i, seed, stamp, workers, lambda m, data: next(saved), keep=True)
            pair = paired.inspect(raw, 'cube', i, seed, stamp, HASHES, keep=True, actors=workers)
            same_original(pair, old)
            out.append((i,raw))
    p.preserve(dest/'known.zip', bundle(out))
    print('Known replays', len(out), digest((dest/'known.zip').read_bytes()))


def tallies(pairs, descriptive=False):
    first, second = 'wrist', 'clean'
    gains = [a['index'] for a in pairs if not a[first]['ok'] and a[second]['ok']]
    losses = [a['index'] for a in pairs if a[first]['ok'] and not a[second]['ok']]
    same = lambda x, key: x[first][key] == x[second][key]
    def prefix(x):
        return [e for e in x[first]['events'] if e[1] == 'S'][:2]
    def two(x):
        frames = prefix(x)
        return len(frames) == 2 and frames == [e for e in x[second]['events'] if e[1] == 'S'][:2]
    def stats(k):
        detail = p.counts(pairs, k, True)
        detail.pop('above_99')
        if descriptive:
            detail.pop('wilson95')
        return detail
    return dict(n=len(pairs), gains=gains, losses=losses,
                both=sum(x[first]['ok'] and x[second]['ok'] for x in pairs),
                neither=sum(not x[first]['ok'] and not x[second]['ok'] for x in pairs),
                matching_openings=sum(bool(prefix(x)) and x[second]['views'] > 0 for x in pairs),
                first_two_views_identical=sum(two(x) for x in pairs),
                retained_pairs=sum(paired.retain(x,descriptive) for x in pairs),
                equal_command_streams=sum(same(x,'action_sha256') for x in pairs),
                wrist=stats(first), clean=stats(second))


def read_pairs(path, task, cases, stamp, replay=None, known_group=False):
    pairs = []
    with ZipFile(path) as archive:
        names = [f'{i:04}.zip' for i in cases]
        check(archive.namelist() == names, 'Unexpected assignment in '+path.name)
        for i, seed in cases.items():
            name = f'{i:04}.zip'
            info = archive.getinfo(name)
            check(info.compress_type == ZIP_DEFLATED and info.file_size <= 150*1024**2,
                  'Unexpected pair type or size')
            pair = paired.inspect(archive.read(name), task, i, seed, stamp, HASHES, known_group, replay)
            if known_group:
                same_original(pair, photos(i)[0])
            pairs.append(pair)
    return pairs


def report(dest, pilot, writing, replay, expected):
    protocol, draw = inputs(dest, pilot, replay)
    arms = None
    files = ['protocol.json', 'seed.json']
    stamp = draw['protocol_sha256']
    stats = dict(schema='five-workshop-opening-results-v1', primary=False, pilot=pilot,
                 protocol_sha256=stamp, policies=protocol['policies'], tasks={})
    with ExitStack() as stack:
        if replay:
            arms = {k:stack.enter_context(w) for k,w in actors().items()}
        if not pilot:
            files += ['beacon.json','known.zip']
            rows = read_pairs(dest/'known.zip','cube',first_study(),stamp,arms,True)
            stats['known'] = tallies(rows, True)
            stats['angles_deg'] = [
                [x['index'], x['wrist']['score']['face_deg'], x['clean']['score'].get('face_deg')]
                for x in rows]
        for task, seeds in draw['seeds'].items():
            file = f'{task}.zip'
            rows = read_pairs(dest/file,task,dict(enumerate(seeds)),stamp,arms)
            files.append(file)
            t = stats['tasks'][task] = tallies(rows)
            print(task, t['wrist']['success'], 'to', t['clean']['success'],
                  'gains', len(t['gains']), 'losses', len(t['losses']), flush=True)
    stats['sha256'] = {file:digest((dest/file).read_bytes()) for file in files}
    raw = encode(stats)
    target = dest/'summary.json'
    if writing:
        p.preserve(target, raw)
    check(target.read_bytes() == raw, 'Summary mismatch')
    check(sorted(files+[target.name]) == sorted(k.name for k in dest.iterdir()), 'Unexpected evidence file')
    check(not expected or digest(raw) == expected, 'Different public summary')
    print('Summary SHA-256',digest(raw),flush=True)
    return stats


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=['plan','register','prepare','run','archive','known','check'])
    parser.add_argument('--pilot', action='store_true', help='fixed local smoke test only')
    parser.add_argument('--jobs', type=int, default=1, choices=range(1,9))
    parser.add_argument('--work', type=Path, help='fresh study scratch path')
    parser.add_argument('--out', type=Path, help='fresh evidence archive')
    parser.add_argument('--pulse', type=Path, help='saved public JSON for prepare')
    parser.add_argument('--replay', action='store_true', help='re-execute every retained transcript')
    parser.add_argument('--expect', help='check against published summary SHA-256')
    args = parser.parse_args()
    cmd, pilot = args.command, args.pilot
    if pilot:
        check(not (args.out or args.work or args.pulse or cmd in ('register','known')),
              'Pilot files are confined to .tmp/fringe-pilot')
    dest = PILOT/'archive' if pilot else args.out or PUBLISHED
    folder = PILOT/'work' if pilot else args.work or DEFAULT
    check(not dest.resolve().is_relative_to(folder.resolve()) and
          not folder.resolve().is_relative_to(dest.resolve()), 'Overlapping work and archive directories')
    if cmd in ('register','plan'):
        doc = d.plan(True)
        if cmd == 'register':
            check(time.time()+120 < d.pulse_time(d.DRAW), 'Too late to register this round')
            with (HERE/'protocol.json').open('xb') as f:
                f.write(encode(doc))
        print(doc['round'], doc['scheduled_utc'], digest(encode(doc)), flush=True)
    elif cmd == 'prepare':
        prepare(folder, pilot, args.pulse)
    elif cmd == 'run':
        run(folder, pilot, args.jobs)
    elif cmd == 'known':
        known(dest)
    elif cmd == 'archive':
        archive(folder, dest, pilot)
        report(dest, pilot, True, args.replay, args.expect)
    else:
        report(dest, pilot, False, args.replay, args.expect)


if __name__ == '__main__':
    main()
