"""Paired earbud contrast test. See five/analysis/cue/protocol.md.

python -B tools/five/repair/cue.py pilot
python -B tools/five/repair/cue.py run --beacon FILE --out NEW_DIR
python -B tools/five/repair/cue.py verify --out DIR [--pixels] [--expect-summary SHA256]

No network. Only seal creates a registration. A pilot uses four development
IDs in memory, never a pulse or a published sample.
"""
import argparse
from collections import Counter
import gzip
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import struct
import sys
import time
from zipfile import ZipFile, ZipInfo

sys.dont_write_bytecode = True
FIVE = Path(__file__).resolve().parents[3] / 'five'
sys.path.insert(0, str(FIVE))
from freeze import check, digest, encode, derive, protocol, N, TASKS
from beacon import pulse_time
from stress import schedule as stress_seeds, COUNT
from verify import compress, check_row

HOME = FIVE/'analysis/cue'
REG = HOME/'registration.json'
NEXT = FIVE/'next'
POLICY = NEXT/'policy.py'
REGISTERED = '0d25a5768b31e85f015ae0dd1043bb367e1f7cfc2a1b889134b36b941ebc8e84'
TARGET = '06f36f05640a9026363d557699d5f81c67740dafeefd61c239f620e359804753'
EARLIER = ('96419d96c361574d19679cef54220733b17623517724abacd9c0634253c67ba1',
           'b1e6136c05969affecf21b96af4b45ee0cc4cb329053c5996d475d05ddf038b6')
DOMAIN = 'five-earbud-cue-v1/'
ROUND = 6774056
HALF = 64
MODES = ('native', 'shell')
MOVE = struct.Struct('<B7d')
EMPTY = digest(b'')


def plan(running=False):
    raw = (NEXT/'registration.json').read_bytes()
    check(digest(raw) == REGISTERED, 'Unexpected revision registration')
    p = json.loads(raw)['primary']
    check(digest(POLICY.read_bytes()) == p['files']['policy.py'] == TARGET and
          len(POLICY.read_bytes()) == p['policy_bytes'] == 4405, 'Wrong policy')
    base = protocol(N, None if running else p['runtime'])
    base['files']['policy.py'] = TARGET
    base['policy_bytes'] = 4405
    check(base == p, 'Apparatus or runtime differs from the revised draw')
    return dict(schema='five-earbud-cue-v1', primary=False, round=ROUND, domain=DOMAIN,
                pairs=2*HALF, conditions=list(MODES), standard=HALF, shifted=HALF,
                revised_registration_sha256=REGISTERED, policy_sha256=TARGET,
                runtime=p['runtime'], files=p['files'], script_sha256=digest(Path(__file__).read_bytes()),
                protocols={name:digest((HOME/name).read_bytes())
                           for name in ('protocol.md','protocol.zh-CN.md')})


def draw(root, domain, n, used):
    prefix = domain.encode('ascii') + bytes.fromhex(root)
    ids, counter = [], 0
    while len(ids) < n:
        block = sha256(prefix + counter.to_bytes(8,'big')).digest()
        counter += 1
        s = int.from_bytes(block[:8], 'big') >> 11
        if s >= 1_000_000 and s not in used:
            ids.append(s)
            used.add(s)
    return ids


def receipt(data):
    pulse = json.loads(data)
    root = pulse['randomness']
    check(pulse['round'] == ROUND and type(pulse['round']) is int and
          digest(bytes.fromhex(pulse['signature'])) == root and root not in EARLIER,
          'Unexpected drand pulse')
    used = set()
    for r in EARLIER:
        for table in (derive(r, N), stress_seeds(r, list(TASKS), COUNT)):
            for entries in table.values():
                used.update(entries)
    draw(EARLIER[1], 'five-contact-transfer-v1/', 320, used)
    return dict(registration_sha256=digest(REG.read_bytes()), beacon_sha256=digest(data),
                root=root, round=ROUND, seeds=draw(root, DOMAIN, 2*HALF, used))


def ordered(i):
    return MODES if i % 2 == 0 else MODES[::-1]


def write(path, raw):
    with path.open('xb') as stream:
        stream.write(raw)
    check(path.read_bytes() == raw, 'Output mismatch')


def put(z, name, data):
    z.writestr(ZipInfo(name), data)


def opening(m,d):
    """Fingerprint the settled physics, optical settings and visible transforms.

    Read the initial model before the colour intervention. Physical state
    and camera coordinates are private audit information, outside the worker.
    """
    import numpy as np
    import mujoco as mj
    spec = mj.mjtState.mjSTATE_INTEGRATION
    state = np.empty(mj.mj_stateSize(m, spec))
    mj.mj_getState(m,d,state,spec)
    buf = sha256()
    for a in (state, m.body_mass, m.body_inertia, m.body_pos, m.body_quat,
              m.geom_type, m.geom_size, m.geom_rgba, m.geom_friction, m.geom_contype,
              m.geom_conaffinity, m.geom_pos, m.geom_quat, d.geom_xpos, d.geom_xmat,
              d.cam_xpos, d.cam_xmat, d.light_xpos, d.light_xdir, m.light_diffuse,
              m.vis.headlight.ambient):
        buf.update(a.tobytes())
    uv = []
    for i in (0,1):
        g = m.geom(f'bud{i}speaker')
        check(g.contype[0] == g.conaffinity[0] == 0, 'Unexpected speaker collision')
        p = (d.geom_xpos[g.id]-d.cam_xpos[0]) @ d.cam_xmat[0].reshape(3,3)
        uv.append([519.5+2000*p[0], 383.5-2000*p[1]])
    return dict(state_sha256=buf.hexdigest(), centres_px=uv)


def paint(m, mode):
    import numpy as np
    before = m.geom_rgba.copy()
    expected = []
    if mode == 'shell':
        for i in (0,1):
            g = m.geom(f'bud{i}speaker')
            g.rgba[:] = m.geom(f'bud{i}shell').rgba
            expected.append(g.id)
    check(np.flatnonzero(np.any(before != m.geom_rgba,axis=1)).tolist() == expected,
          'Wrong paint intervention')
    return digest(m.geom_rgba.tobytes())


def key(i, mode, view):
    return f'{i:03}/{mode}/{view:02}.png'


def episode(i, seed, shifted, mode, sensor, worker, z):
    from bench import Experiment
    from PIL import Image

    # Log commands at the worker boundary, including any rejected by the host.
    events = []
    class Recorded(Experiment):
        def see(self):
            rgb = super().see()
            events.append([round(self.d.time-self.start,4),'S',digest(rgb)])
            return rgb

        def move(self,*args):
            events.append([round(self.d.time-self.start,4),'M',*args])
            super().move(*args)

    worker.last = None
    game = initial = rgba = lifts = None
    try:
        game = Recorded('earbuds',shifted,seed,sensor,capture=True)
        initial = opening(game.m,game.d)
        rgba = paint(game.m,mode)
        result = game.run(worker)
        lifts = [float(v*1000) for v in game.judge.lifts]
        row = json.loads(json.dumps(result,allow_nan=False,default=lambda v:v.item()))
    except Exception as exc:
        trace = worker.last or dict(policy_sha256=TARGET,views=0,moves=0,rgb_sha256=EMPTY,
                                    action_sha256=EMPTY,trace_sha256=EMPTY)
        row = dict(task='earbuds',shifted=shifted,seed=seed,**trace,ok=False,
                   score={'ok':False},seconds=None,penetration_mm=None,
                   arms_hit=None,warnings=None,error=f'Host {type(exc).__name__}: {exc}'[:180])
    if game:
        for j, frame in enumerate(game.images):
            png = BytesIO()
            Image.fromarray(frame).save(png,format='PNG')
            put(z,key(i,mode,j),png.getvalue())
    row.update(index=i,events=events,opening=initial,rgba_sha256=rgba,lifts_mm=lifts)
    row['row_sha256'] = digest(encode(row))
    return row


def collect(seeds, half, path):
    from bench import Camera
    from isolated import Worker
    sensor = Camera()
    start = time.monotonic()
    lines = []
    try:
        with Worker(POLICY,expected_sha256=TARGET) as worker, ZipFile(path,'w') as z:
            for i,seed in enumerate(seeds):
                pair = {mode:episode(i,seed,i>=half,mode,sensor,worker,z) for mode in ordered(i)}
                line = encode(pair)
                lines.append(line)
                put(z,f'{i:03}/record.json',line)
                if (i+1)%8 == 0 or i+1 == len(seeds):
                    print(f'{i+1}/{len(seeds)} pairs, {time.monotonic()-start:.1f} s',flush=True)
    finally:
        sensor.close()
    return b''.join(lines)


def decode(z, i, mode, row):
    from PIL import Image
    import numpy as np
    actions, rgb, trace = sha256(), sha256(), sha256()
    images = []
    moves = 0
    for event in row['events']:
        if event[1]=='S':
            with Image.open(BytesIO(z.read(key(i,mode,len(images))))) as image:
                check(image.mode=='RGB' and image.size==(1040,768), 'Wrong image format')
                frame = np.asarray(image)
            check(digest(frame)==event[2], 'Frame hash mismatch')
            images.append(frame)
            rgb.update(frame)
            trace.update(b'S'+struct.pack('<II',768,1040))
            trace.update(frame)
        else:
            check(event[1]=='M' and event[2] in (0,1), 'Invalid move record')
            packet = MOVE.pack(*event[2:])
            moves += 1
            actions.update(packet)
            trace.update(b'M'+packet)
    check(len(images)==row['views'] and moves==row['moves'], 'Event count mismatch')
    check((rgb.hexdigest(),actions.hexdigest(),trace.hexdigest()) ==
          (row['rgb_sha256'],row['action_sha256'],row['trace_sha256']), 'Bad transcript')
    return images


def replay(worker, images, row):
    # Re-execute even a failed policy on its saved images. A timeout or host
    # callback error need not repeat offline. Report divergences explicitly.
    pos = iter(images)
    error = None
    worker.last = None
    try:
        worker.play(lambda:next(pos),lambda *a:None)
    except Exception as exc:
        error = f'{type(exc).__name__}: {exc}'[:180]
    return (error == row['error'] and worker.last is not None and
            all(v==row[k] for k,v in worker.last.items()))


def compare(first, second, centres):
    """Check the two first views before the action streams can diverge."""
    import numpy as np
    change = np.abs(first.astype(np.int16)-second).max(axis=2)
    v,u = np.nonzero(change)
    delta = change[v,u]
    near = [(u-x)**2+(v-y)**2 <= 36 for x,y in centres]
    outside = ~(near[0] | near[1])
    return dict(changed=len(u), over_one=int((delta>1).sum()),
                outside=int(outside.sum()), outside_over_one=int((delta[outside]>1).sum()),
                outside_max=int(delta[outside].max(initial=0)),
                nearby_over_one=[int((delta[m]>1).sum()) for m in near])


def counts(rows, mode):
    trials = [p[mode] for p in rows]
    scores = [r for r in trials if r['seconds'] is not None]
    return dict(n=len(trials),success=sum(r['ok'] for r in trials),
                errors=sum(r['error'] is not None for r in trials),
                messages=dict(Counter(r['error'] for r in trials if r['error'] is not None)),
                no_command=sum(r['moves']==0 for r in trials),
                unavailable_score=len(trials)-len(scores),
                incomplete_lift=sum(min(r['lifts_mm'])<=35 for r in scores),
                not_seated=sum(not r['score']['bothSeated'] for r in scores))


def tally(rows):
    native, shell = (counts(rows,m) for m in MODES)
    table = Counter((p['native']['ok'],p['shell']['ok']) for p in rows)
    return dict(n=len(rows),native=native,shell=shell,both=table[True,True],
                neither=table[False,False],gained=table[False,True],lost=table[True,False],
                net=shell['success']-native['success'])


def summarise(lines, path, seeds, half, worker=None):
    pairs, changes, unpaired, differences = [], [], [], []
    names = []
    check(len(lines.splitlines())==len(seeds)==2*half, 'Incomplete schedule')
    with ZipFile(path) as z:
        for i,(line,seed) in enumerate(zip(lines.splitlines(keepends=True),seeds)):
            pair = json.loads(line)
            name = f'{i:03}/record.json'
            names.append(name)
            check(encode(pair)==line==z.read(name) and pair.keys()==set(MODES), 'Pair mismatch')
            pairs.append(pair)
            first = {}
            for mode in MODES:
                row = pair[mode]
                check_row(row, 'earbuds-'+('ood' if i>=half else 'standard'), i, seed, TARGET)
                check(not row['events'] or row['events'][0][:2]==[0.,'S'], 'Unexpected first event')
                images = decode(z,i,mode,row)
                names.extend(key(i,mode,j) for j in range(len(images)))
                if worker is not None and not replay(worker,images,row):
                    differences.append([i,mode])
                if images:
                    first[mode] = images[0]
                if row['seconds'] is not None:
                    check(round(min(row['lifts_mm']),2)==row['score']['liftMm'], 'Wrong lift')
                if row['ok']:
                    s = row['score']
                    check(s['bothSeated'] and s['lidContact'] and s['legal'] and
                          s['stableS']>=.35 and min(row['lifts_mm'])>35, 'Invalid pass')
            a,b = pair['native'],pair['shell']
            if (a['opening'] is None or a['opening']!=b['opening'] or len(first)!=2
                    or a['rgba_sha256']==b['rgba_sha256'] or not all(r['rgba_sha256'] for r in (a,b))):
                unpaired.append(i)
            else:
                changes.append(dict(index=i,**compare(first['native'],first['shell'],
                                                      a['opening']['centres_px'])))
        check(sorted(names)==sorted(z.namelist()),'Unexpected ZIP contents')
    if worker is not None:
        print('Offline RGB transcript mismatches:',differences)
    return dict(primary=False,standard=tally(pairs[:half]),shifted=tally(pairs[half:]),
                overall=tally(pairs),unpaired=unpaired,opening_differences=changes,
                both_disks_changed=sum(min(c['nearby_over_one'])>0 for c in changes),
                any_large_outside=sum(c['outside_over_one']>0 for c in changes),
                max_outside=max((c['outside_max'] for c in changes),default=None)), differences


def announce(report):
    print(json.dumps({k:v for k,v in report.items() if k!='opening_differences'},indent=2))
    if report['unpaired']:
        print('WARNING: Incomplete pairing. All scheduled rows count. No contrast attribution.')


def pilot():
    from isolated import Worker
    seeds = list(range(4))
    path = BytesIO()
    lines = collect(seeds,2,path)
    with Worker(POLICY,expected_sha256=TARGET) as w:
        summary, bad = summarise(lines,path,seeds,2,w)
    announce(summary)
    print('Development-only archive bytes',path.getbuffer().nbytes)
    check(not summary['unpaired'] and not bad, 'Review development pairing')


def evaluate(out, beacon, pixels, expected=None):
    running = beacon is not None
    check(REG.read_bytes()==encode(plan(running)), 'Public script or protocol has changed')
    if running:
        check(time.time()>=pulse_time(ROUND),'Too early for the public draw')
    data = (beacon or out/'beacon.json').read_bytes()
    draw = receipt(data)
    seeds = draw['seeds']
    file = out/'frames.zip'
    rows = out/'pairs.jsonl.gz'
    summary = out/'summary.json'
    if expected is not None:
        check(digest(summary.read_bytes())==expected, 'Unexpected published summary')
    if running:
        out.mkdir(parents=True,exist_ok=False)
        write(out/'beacon.json',data)
        write(out/'seed.json',encode(draw))
        lines = collect(seeds,HALF,file)
        write(rows,compress(lines))
    check((out/'seed.json').read_bytes()==encode(draw),'Draw changed')
    lines = gzip.decompress(rows.read_bytes())
    from contextlib import ExitStack
    with ExitStack() as stack:
        worker = None
        if pixels:
            from isolated import Worker
            worker = stack.enter_context(Worker(POLICY,expected_sha256=TARGET))
        report,bad = summarise(lines,file,seeds,HALF,worker)
    report.update(schema='five-earbud-cue-v1',round=ROUND,policy_sha256=TARGET,
                  registration_sha256=draw['registration_sha256'],seed_sha256=digest(encode(draw)),
                  frames_sha256=digest(file.read_bytes()),rows_sha256=digest(lines),
                  gzip_sha256=digest(rows.read_bytes()))
    if running:
        write(summary,encode(report))
    check(summary.read_bytes()==encode(report),'Summary mismatch')
    announce(report)
    print('Summary SHA-256',digest(encode(report)))
    check(not bad,'Offline replay differed. The archived results remain unchanged.')


def main():
    p = argparse.ArgumentParser(description=__doc__,formatter_class=argparse.RawDescriptionHelpFormatter)
    subs = p.add_subparsers(dest='action',required=True)
    subs.add_parser('seal')
    subs.add_parser('pilot')
    run = subs.add_parser('run')
    run.add_argument('--beacon',type=Path,required=True)
    run.add_argument('--out',type=Path,required=True)
    verify = subs.add_parser('verify')
    verify.add_argument('--out',type=Path,required=True)
    verify.add_argument('--pixels',action='store_true')
    verify.add_argument('--expect-summary',metavar='SHA256')
    a = p.parse_args()
    if a.action=='seal':
        check(time.time()<pulse_time(ROUND)-60, 'Not enough time before the draw')
        write(REG,encode(plan(True)))
        print('Registration SHA-256',digest(REG.read_bytes()))
    elif a.action=='pilot':
        pilot()
    else:
        evaluate(a.out, getattr(a,'beacon',None), getattr(a,'pixels',False),
                 getattr(a,'expect_summary',None))


if __name__ == '__main__':
    main()
