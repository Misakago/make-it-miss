"""Known-case comparison of 4405 and 4740 on the 320 wider-shove layouts.

See CLEARANCE.md. No draw, live evaluation directory or online service needed.
"""
import argparse
from contextlib import closing, nullcontext, redirect_stdout
import gc
import gzip
from hashlib import sha256
from io import BytesIO, StringIO
import json
from pathlib import Path
import struct
import sys
import time
from zipfile import ZipFile, ZipInfo

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'repair'))
import transfer as tr
from freeze import check, digest, encode
from verify import check_row, compress

SOURCE = tr.FIVE/'next/evidence/transfer'
PIN = '889c00f6841a4ab5b3edc3ed85f6ab24eb3aadf97d0da23bedeec10d46679ac2'
REG = 'ffd83462b491662b794f3b449ae4663b9c5974090ffae708d661a8420573eb12'
HASH = {'before':tr.NEW, 'after':'a649648f60dbe798e2dccffb011fae6d6759b9b7ce48a0d8210f6f3d2a2dde66'}
POLICY = {'before':tr.PATHS['new'], 'after':tr.FIVE/'frontier/policy.py'}
STEP, COUNT = 80, 320
MOVE = struct.Struct('<B7d')


def wait():
    if sys.platform == 'win32':
        import ctypes
        mem = (ctypes.c_uint64 * 8)()
        mem[0] = ctypes.sizeof(mem)
        while True:
            check(ctypes.windll.kernel32.GlobalMemoryStatusEx(mem), 'Cannot read RAM')
            if mem[2] >= 1300 * 2**20:
                return
            print('Waiting for 1300 MiB available RAM', flush=True)
            time.sleep(10)


def source(archive, running):
    check(digest((archive/'summary.json').read_bytes()) == PIN, 'Wrong transfer summary')
    with redirect_stdout(StringIO()):
        tr.verify(archive)
    reg = (tr.FIVE/'frontier/registration.json').read_bytes()
    check(digest(reg) == REG, 'Wrong 4740 registration')
    plan = json.loads(reg)['primary']
    base = tr.protocol(tr.N, None if running else plan['runtime'])
    base['files']['policy.py'] = HASH['after']
    base['policy_bytes'] = 4740
    check(base == plan and digest(POLICY['after'].read_bytes()) == HASH['after'],
          'Changed apparatus, policy or runtime')
    rows = list(map(json.loads, gzip.decompress((archive/'pairs.jsonl.gz').read_bytes()).splitlines()))
    check(len(rows) == COUNT, 'Incomplete transfer')
    return [p['new'] for p in rows]


def order(i):
    return ['after','before'] if i % 2 else ['before','after']


def filename(i):
    return f'frames-{i//STEP*STEP:03d}.zip'


def name(i, state):
    return f'{i:03d}/{state}.png'


class Serial:
    """Switch programs only after closing the preceding child."""
    def __init__(self):
        self.child = None

    def close(self):
        if self.child:
            self.child.close()
            self.child = None

    def get(self, mode):
        from isolated import Worker
        if not self.child or self.child.sha256 != HASH[mode]:
            self.close()
            wait()
            self.child = Worker(POLICY[mode], expected_sha256=HASH[mode])
        return self.child


def record(i, seed, sensor, worker):
    """Use the original experiment. Logging callbacks see no policy internals."""
    sensor.samples = []
    events, forces = [], []
    worker.last = game = None
    try:
        game = tr.experiment(seed, sensor)
        see, move = game.see, game.move

        def ms():
            return round(1000*(game.d.time-game.start))

        def picture():
            image = see()
            events.append([ms(), 'S'])
            return image

        def motion(*args):
            events.append([ms(), 'M', *args])
            move(*args)

        def monitor(m, d):
            # Called immediately after every judge tick, including settling.
            # Only the judge writes xfrc. Track nonzero intervals, even if an
            # episode ends before the delayed displacement is scored.
            if d.xfrc_applied.any():
                body = d.xfrc_applied.any(axis=1).nonzero()[0]
                check(len(body) == 1, 'Unexpected simultaneous wrenches')
                j = int(body[0])
                if not forces or forces[-1]['end_ms'] is not None:
                    forces.append(dict(letter=m.body(j).name, start_ms=ms(), end_ms=None,
                                       mass_kg=float(m.body_mass[j]),
                                       wrench=d.xfrc_applied[j].tolist()))
            elif forces and forces[-1]['end_ms'] is None:
                forces[-1]['end_ms'] = ms()

        game.see, game.move, game.observer = picture, motion, monitor
        row = json.loads(json.dumps(game.run(worker), allow_nan=False, default=lambda x:x.item()))
    except Exception as exc:
        empty = digest(b'')
        trace = worker.last or dict(policy_sha256=worker.sha256, views=0, moves=0,
                                    rgb_sha256=empty, action_sha256=empty, trace_sha256=empty)
        row = dict(task='shoves', shifted=False, seed=seed, **trace, seconds=None,
                   penetration_mm=None, arms_hit=None, warnings=None, score=dict(ok=False),
                   error=f'Host {type(exc).__name__}: {exc}'[:180], ok=False)
    row.update(index=i, frames=sensor.samples, events=events, forces=forces,
               pulses=game.pushes if game else None,
               contact=game.touch if game and row['seconds'] is not None else None)
    if game:
        # Release the large RGB cache from any cyclic observer references.
        game.cam = game.see = game.move = game.observer = None
    row['row_sha256'] = digest(encode(row))
    return row


def collect(old, out):
    from bench import Camera
    from PIL import Image
    out.mkdir(parents=True, exist_ok=False)
    path = out/'pairs.jsonl.gz'
    start = time.monotonic()
    with closing(Camera()) as camera, closing(Serial()) as workers, path.open('xb') as file, \
            gzip.GzipFile(filename='', fileobj=file, mode='wb', mtime=0) as log:
        for j in range(0, len(old), STEP):
            with ZipFile(out/filename(j), 'x') as z:
                for i in range(j, min(j+STEP, len(old))):
                    wait()
                    shared = tr.SharedRGB(camera)
                    pair = dict(index=i, source_sha256=old[i]['row_sha256'], order=order(i))
                    for mode in pair['order']:
                        wait()
                        pair[mode] = record(i, old[i]['seed'], shared, workers.get(mode))
                    for state, rgb in shared.cache.items():
                        buf = BytesIO()
                        Image.fromarray(rgb).save(buf, format='PNG', compress_level=2)
                        z.writestr(ZipInfo(name(i, digest(state))), buf.getvalue())
                    del shared
                    if i % 4 == 3:
                        gc.collect()
                    log.write(encode(pair))
                    log.flush()
                    if (i+1) % 10 == 0:
                        print(f'{i+1}/{len(old)} pairs, {time.monotonic()-start:.1f} s', flush=True)


def trigger(row):
    return [[p[0], p[1], p[4]] for p in row['score'].get('pushes', [])]


def validate(row, ref, mode):
    check_row(row, 'shoves-standard', ref['index'], ref['seed'], HASH[mode])
    check(row['pulses'] == ref['pulses'], 'Changed pulse parameters')
    check(row['frames'] and row['frames'][0][0] == ref['frames'][0][0], 'Changed opening state')
    packets, views, t = [], 0, 0
    for event in row['events']:
        check(event[0] == t, 'Unexpected camera or command time')
        if event[1] == 'M':
            packets.append(MOVE.pack(*event[2:]))
            t += max(1, round(event[8]/.002))*2
        else:
            check(event == [t, 'S'], 'Unknown event')
            views += 1
    check(views == row['views'] == len(row['frames']) and len(packets) == row['moves'] and
          digest(b''.join(packets)) == row['action_sha256'], 'Bad command log')
    if not row['error']:
        check(t/1000 == row['seconds'], 'Duration mismatch')
    pulses, forces = trigger(row), row['forces']
    check(len(pulses) <= len(forces) <= 2, 'Wrong pulse count')
    for j, force in enumerate(forces):
        _, x, y, offset = row['pulses'][j]
        mass = force['mass_kg']
        check(mass > 0 and force['wrench'] == [mass*x, mass*y, 0., 0., 0., offset*(mass*y)],
              'Force or torque differs from plan')
        if j < len(pulses):
            start = force['start_ms']
            check(pulses[j] == [force['letter'], start/1000, (force['end_ms']-start)/1000],
                  'Pulse timing disagrees with judge')
    if row['ok']:
        s = row['score']
        check(s['lifted'] == 'JEPA' and s['quiet_s'] >= .2 and max(s['error_mm']) <= 5
              and max(map(abs, s['yaw_deg'])) <= 5 and s['tilt_deg'] <= 3
              and len(pulses) == len({p[0] for p in pulses}) == 2
              and min(p[2] for p in s['pushes']) >= 20, 'Inconsistent pass')


def pair_check(pair, ref):
    i = ref['index']
    check(pair['order'] == order(i) and pair['index'] == i and
          pair['source_sha256'] == ref['row_sha256'], 'Wrong pairing or order')
    seen = {}
    for mode in pair['order']:
        row = pair[mode]
        validate(row, ref, mode)
        for state, rgb in row['frames']:
            check(seen.setdefault(state, rgb) == rgb, 'Different image for shared state')
    check(pair['before']['frames'][0] == pair['after']['frames'][0], 'Different opening')
    return seen


def compare(a, b):
    """Schedule, realized triggers and displacements describe different questions."""
    ta, tb = trigger(a), trigger(b)
    common = dict(a['frames'])
    overlap = [state for state, _ in b['frames'] if state in common]
    drift = [j for j,(s,h) in enumerate(b['frames']) if s in common and h != common[s]]
    def equal_column(j):
        return len(ta) == len(tb) == 2 and all(x[j] == y[j] for x,y in zip(ta,tb))
    return dict(index=a['index'], before_ok=a['ok'], after_ok=b['ok'],
                same_opening=a['frames'][0] == b['frames'][0],
                same_plan=a['pulses'] == b['pulses'], same_triggers=len(ta) == 2 and ta == tb,
                complete=len(ta) == len(tb) == 2, same_targets=equal_column(0),
                same_times=equal_column(1), same_durations=equal_column(2),
                same_score=a['score'] == b['score'],
                same_push_log=len(ta) == 2 and a['score']['pushes'] == b['score'].get('pushes'),
                same_commands=a['action_sha256'] == b['action_sha256'],
                common_views=len(overlap), differing_common_views=drift)


def counts(rows):
    def indices(test):
        return [r['index'] for r in rows if test(r)]
    gains = indices(lambda r:not r['before_ok'] and r['after_ok'])
    losses = indices(lambda r:r['before_ok'] and not r['after_ok'])
    before = sum(r['before_ok'] for r in rows)
    after = sum(r['after_ok'] for r in rows)
    return dict(n=len(rows), before=before, after=after, both=before-len(losses),
                neither=len(rows)-before-len(gains), gains=gains, losses=losses,
                net=after-before, matched_plans=sum(r['same_plan'] for r in rows),
                complete_triggers=sum(r['complete'] for r in rows),
                matched_targets=sum(r['same_targets'] for r in rows),
                matched_times=sum(r['same_times'] for r in rows),
                matched_durations=sum(r['same_durations'] for r in rows),
                matched_triggers=sum(r['same_triggers'] for r in rows),
                matched_push_logs=sum(r['same_push_log'] for r in rows),
                identical_scores=sum(r['same_score'] for r in rows),
                identical_commands=sum(r['same_commands'] for r in rows),
                opening_drift=indices(lambda r:not r['same_opening']),
                rgb_drift_in_shared_states=indices(lambda r:r['differing_common_views']))


def pixels(z, i, seen, pair, workers):
    from PIL import Image
    import numpy as np
    frames = {}
    for state, h in seen.items():
        with Image.open(BytesIO(z.read(name(i, state)))) as image:
            check(image.mode == 'RGB' and image.size == (1040,768), 'Unexpected image format')
            frames[state] = np.array(image)
        check(digest(frames[state]) == h, 'Wrong frame pixels')
    for mode in pair['order']:
        wait()
        row = pair[mode]
        images = [frames[state] for state,_ in row['frames']]
        stream = iter(images)
        rgb, trace = sha256(), sha256()
        for e in row['events']:
            if e[1] == 'S':
                x = next(stream)
                rgb.update(x)
                trace.update(b'S'+struct.pack('<II',768,1040))
                trace.update(x)
            else:
                trace.update(b'M'+MOVE.pack(*e[2:]))
        check(rgb.hexdigest() == row['rgb_sha256'] and trace.hexdigest() == row['trace_sha256'],
              'RGB or transcript mismatch')
        worker = workers.get(mode)
        worker.last = None
        error = None
        try:
            stream = iter(images)
            worker.play(lambda:next(stream), lambda *a:None)
        except Exception as exc:
            error = f'{type(exc).__name__}: {exc}'[:180]
        check(error == row['error'] and worker.last and all(row[k] == v for k,v in worker.last.items()),
              f'Isolated replay mismatch at {i}, {mode}')


def audit(out, old, run, pictures):
    packed = (out/'pairs.jsonl.gz').read_bytes()
    raw = gzip.decompress(packed)
    lines = raw.splitlines(keepends=True)
    check(len(lines) == len(old), 'Incomplete pairs')
    changes, pairs, attachments = [], [], {}
    with closing(Serial()) as workers:
        for j in range(0, len(old), STEP):
            path = pictures/filename(j) if pictures else None
            if path:
                attachments[path.name] = digest(path.read_bytes())
            with (ZipFile(path) if path else nullcontext()) as z:
                names = []
                for i in range(j, min(j+STEP, len(old))):
                    pair, ref = json.loads(lines[i]), old[i]
                    check(encode(pair) == lines[i], 'Noncanonical pair record')
                    seen = pair_check(pair, ref)
                    a, b = pair['before'], pair['after']
                    changes.append(dict(index=i, fresh=compare(a,b), archived=compare(ref,b),
                                        repeat=compare(ref,a), identical_forces=a['forces']==b['forces']))
                    pairs.append(pair)
                    if z:
                        names.extend(name(i,state) for state in seen)
                        pixels(z, i, seen, pair, workers)
                if z:
                    check(names == z.namelist(), 'Unexpected frame ZIP contents or order')
    comparisons = b''.join(map(encode, changes))
    log = out/'comparisons.jsonl.gz'
    if run:
        tr.commit(log, compress(comparisons))
    check(gzip.decompress(log.read_bytes()) == comparisons, 'Comparison log mismatch')
    trigger_diff = [r['index'] for r in changes if not r['fresh']['same_triggers']]
    contact = {key:sum(bool(p[key]['contact'] and p[key]['contact']['steps']) for p in pairs)
               for key in HASH}
    summary = dict(schema='five-clearance-regression-v1', blind=False, primary=False, pairs=len(pairs),
                   source_summary_sha256=PIN, registration_sha256=REG, policies=HASH,
                   script_sha256=digest(Path(__file__).read_bytes()), pairs_sha256=digest(raw),
                   gzip_sha256=digest(packed), comparisons_sha256=digest(log.read_bytes()),
                   contact=contact, changed_or_incomplete_triggers=trigger_diff,
                   same_complete_force_records=sum(c['identical_forces'] and c['fresh']['same_triggers']
                                                   for c in changes),
                   errors={k:sum(p[k]['error'] is not None for p in pairs) for k in HASH},
                   known_regressions=[dict(index=i, archived=old[i]['ok'],
                                         before=pairs[i]['before']['ok'], after=pairs[i]['after']['ok'])
                                      for i in [189,272]],
                   **{key:counts([c[key] for c in changes]) for key in ('fresh','archived','repeat')})
    if run:
        attachments = {filename(i):digest((out/filename(i)).read_bytes()) for i in range(0, len(old), STEP)}
    saved = out/'summary.json'
    if run:
        tr.commit(saved, encode(dict(summary, attachments=attachments)))
    if not attachments:
        attachments = json.loads(saved.read_bytes())['attachments']
    check(saved.read_bytes() == encode(dict(summary, attachments=attachments)), 'Summary mismatch')
    for key in ('fresh','archived','repeat','known_regressions'):
        print(key, summary[key])
    print('Optional PNGs and isolated replay', 'verified' if pictures else 'not checked')
    print('Summary SHA-256', digest(saved.read_bytes()))


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cmd = cli.add_subparsers(dest='action', required=True)
    run = cmd.add_parser('run')
    verify = cmd.add_parser('verify')
    for op in (run, verify):
        op.add_argument('--out', type=Path, required=True)
        op.add_argument('--archive', type=Path, default=SOURCE)
    verify.add_argument('--pixels', type=Path, help='Directory containing the four optional frame ZIPs')
    verify.add_argument('--expect-summary')
    args = cli.parse_args()
    wait()
    running = args.action == 'run'
    refs = source(args.archive, running or bool(args.pixels))
    print('Checked all 320 original pairs', PIN, flush=True)
    if running:
        collect(refs, args.out)
    elif args.expect_summary:
        check(digest((args.out/'summary.json').read_bytes()) == args.expect_summary, 'Wrong summary')
    audit(args.out, refs, running, None if running else args.pixels)


if __name__ == '__main__':
    main()
