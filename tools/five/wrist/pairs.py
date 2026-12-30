"""Fourth draw, independent paired RGB camera-drift study. See PAIRS.md."""
import argparse
from concurrent.futures import FIRST_COMPLETED, ProcessPoolExecutor, wait
from contextlib import ExitStack
import gzip
from hashlib import sha256
from io import BytesIO
import json
import math
import multiprocessing as mp
from multiprocessing.util import Finalize
from pathlib import Path
import re
import signal
import statistics
import struct
import sys
import time
from zipfile import ZipFile

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
TOOLS = HERE.parent
ROOT = TOOLS.parents[1]
FIVE = ROOT/'five'
WRIST = FIVE/'wrist'
PILOT = ROOT/'.tmp/wrist-pair-dev'
REG3 = 'ffd83462b491662b794f3b449ae4663b9c5974090ffae708d661a8420573eb12'
REG2 = '0d25a5768b31e85f015ae0dd1043bb367e1f7cfc2a1b889134b36b941ebc8e84'
REG4 = 'aeb2e4aff3afc95486c6d36cd2d9c713f5dbb3d41050166ea927d8520ac1761a'
HELPERS = {
    'capture_once.py': '0442df3881e2d82a3fbe617d96d8c8c13cafe00a1b9b86ffe537383b8fc9a692',
    'resume.py': '7e13fcd12352bfffca43aac63475419ca3dd74130b06cfcf9bb8918c312112c2',
    'crosscheck.py': 'bf7ac5d2d0569b42a7f5fa08b911c6673ea747f2a97f7acc1a2073c57c192462',
    'repair/cue.py': '02b119b71e84e482bce63af62ad63cdd3a552da8041ec4128af2a371555fc303',
    'repair/transfer.py': 'cd39636ec7b1fc5d08e7b02c8fcea54460aeb5efe8a07d13b84709bcbbf8b8e4',
    'repair/layouts.py': 'ad1d4d6550a6297480dd59e698e9e1b5e2273b00d59acfd279a32cb6db86b2db',
    'frontier/stressors.py': 'f52ecc8c0a63625620f06ed476b6d0f364d6b738a94f3e764ed4fad3d26a6fd2',
    'frontier/pulses.py': '11291921ac5ed149bba706bb82bbc15e2788dd527aec05cc5a4a82a87e6c453d',
    'pulse_audit.py': 'a07413bdcef416a9919747378c83a4bd4127c2b3c3e1395f0626795e705e85cc',
}
HISTORY = {
    'next/evidence/transfer/seed.json': 'fd656d4e21519d108b9c00ff611f7f9b352d1a40a2862dffd21d393e3c33a3e9',
    'analysis/cue/evidence/seed.json': 'ac15dd9f3768f6eb6fd8b3a08dc6d6b005f126ce07f929400f02faf39fb67510',
    'frontier/evidence/extra/beacon.json': '0447d3c71a33ff74a21ee902b38d246375fc378a5f11adba6e26169cbb072170',
    'frontier/evidence/extra/cue-beacon.json': '09228ff169df93992f84a991f2791c62b3e99bd31e4f9efafc15b287d73742d3',
    'frontier/evidence/extra/seed.json': '597fcca7a75000a070c0e2ebac08b7d8f6344428ae7e0f4f19430342e66d70ba',
}


def pinned(path, expected):
    data = path.read_bytes()
    if sha256(data).hexdigest() != expected:
        raise ValueError('Changed dependency '+path.name)
    return data


def sources():
    baseline = json.loads(pinned(FIVE/'frontier/registration.json', REG3))
    for name, sha in baseline['primary']['files'].items():
        pinned((FIVE/'frontier' if name == 'policy.py' else FIVE)/name, sha)
    for name, sha in HELPERS.items():
        pinned(TOOLS/name, sha)
    for name, sha in HISTORY.items():
        pinned(FIVE/name, sha)
    return baseline


BASELINE = sources()
sys.path[:0] = [str(FIVE), str(TOOLS), str(TOOLS/'repair'), str(TOOLS/'frontier')]
import cv2
import numpy as np
from PIL import Image
import bench
from beacon import declaration, pulse_time
import capture_once
import crosscheck
import cue
from evaluate import exclusive
from freeze import N, TASKS, check, derive, digest, encode
from isolated import Worker, _compile
from pulses import existing, preserve, retry
import stress
import stressors
from verify import check_row, compress, wilson

cv2.setNumThreads(1)
cv2.ocl.setUseOpenCL(False)
stress.cv2, stress.np = cv2, np
ARMS = ('frontier','wrist')
DOMAIN = 'five-wrist-pairs-v1/'
COUNT = 1000
HEX = re.compile('[a-f0-9]{64}')
HEADER = b'S'+struct.pack('<II',768,1040)


def programs(pilot):
    # A dry run substitutes the *second* registered program for the candidate.
    return dict(frontier=FIVE/'frontier/policy.py',
                wrist=(FIVE/'next' if pilot else WRIST)/'policy.py')


def plan(pilot=False, running=False):
    check(type(pilot) is bool, 'Missing pilot flag')
    check(sources() == BASELINE, 'Baseline changed')
    files = programs(pilot)
    declaration_file = files['wrist'].with_name('registration.json')
    raw = pinned(declaration_file, REG2 if pilot else REG4)
    reg = json.loads(raw)
    policies = {}
    for name, path in files.items():
        code = path.read_bytes()
        _compile(code)
        policies[name] = dict(sha256=digest(code), bytes=len(code))
    candidate = policies['wrist']
    expected = declaration(reg['round'], None if running else reg['primary']['runtime'])
    expected['primary']['files']['policy.py'] = candidate['sha256']
    expected['primary']['policy_bytes'] = candidate['bytes']
    expected['paired']['main'] = expected['primary']
    for key in ('primary','paired'):
        expected[key+'_sha256'] = digest(encode(expected[key]))
    check(raw == encode(expected), 'Changed registration, runtime, policy or rig')
    check(type(reg['round']) is int and (pilot or reg['round'] > BASELINE['round']),
          'Fourth registration must use a later round')
    check(pilot or (candidate['bytes'] == 4796 and reg['round'] == 6774356),
          'Expected the fourth controller and draw')
    return dict(schema='five-wrist-pairs-v1', primary=False, shifted=True, pilot=pilot,
                round=None if pilot else reg['round'], domain=DOMAIN,
                tasks=list(TASKS), per_task=2 if pilot else COUNT, policies=policies,
                registration_sha256=digest(raw), frontier_registration_sha256=REG3,
                runtime=reg['primary']['runtime'], apparatus_sha256={
                    k:v for k,v in reg['primary']['files'].items() if k != 'policy.py'},
                helpers_sha256=HELPERS, history_sha256=HISTORY,
                script_sha256=digest(Path(__file__).read_bytes()),
                method_sha256=digest((HERE/'PAIRS.md').read_bytes()),
                exclusion='IDs below 1000000, draws 1..4 primary and camera, transfer, cue, frontier extra',
                intervention=stress.MODES['calibration'], capture='index 0 or either controller failed',
                order='frontier first at even zero-based indices, wrist first at odd indices',
                endpoint='Wrist strictly over 99% separately in every task. All attempts. Paired gains and losses.')


def check_beacon(raw, number):
    doc = json.loads(raw)
    check(type(doc['round']) is int and doc['round'] == number and
          HEX.fullmatch(doc['randomness']) and re.fullmatch('[a-f0-9]{192}',doc['signature'])
          and digest(bytes.fromhex(doc['signature'])) == doc['randomness'], 'Beacon mismatch')
    return doc['randomness']


def excluded(root):
    """Reconstruct the earlier streams in their original order, never from result rows."""
    transfer, cue_ids, third, cue_beacon, extra = [pinned(FIVE/path,h) for path,h in HISTORY.items()]
    r3 = check_beacon(third, BASELINE['round'])
    rc = check_beacon(cue_beacon, cue.ROUND)
    check(len(set((*cue.EARLIER,r3,rc,root))) == 5, 'Repeated public randomness')
    used, streams = set(), {}

    def block(i, key):
        primary = derive(key,N)
        camera = stress.schedule(key,list(TASKS),stress.COUNT)
        for kind, groups in [('primary',primary), ('camera',camera)]:
            streams[str(i)+'-'+kind] = digest(encode(groups))
            used.update(x for group in groups.values() for x in group)

    for i, key in enumerate(cue.EARLIER, 1):
        block(i,key)
    check(cue.draw(cue.EARLIER[1],'five-contact-transfer-v1/',320,used) ==
          json.loads(transfer)['seeds'], 'Different transfer IDs')
    check(cue.draw(rc,cue.DOMAIN,128,used) == json.loads(cue_ids)['seeds'], 'Different cue IDs')
    block(3,r3)
    third_extra = json.loads(extra)
    ids = cue.draw(r3,stressors.DOMAIN,4000,used)
    check(third_extra['root'] == r3 and third_extra['cue_root'] == rc and
          third_extra['seeds'] == {c:ids[i*1000:i*1000+1000] for i,c in enumerate(stressors.CELLS)},
          'Different wider-push or speaker IDs')
    check(len(used) == 155408,'Incomplete historical exclusion set')
    block(4,root)
    return used, streams


def crosscheck_ids(root,used,ids):
    """Second derivation using the complete digest as one big-endian integer."""
    prefix = DOMAIN.encode('ascii')+bytes.fromhex(root)
    counter = 0
    for actual in ids:
        while True:
            payload = prefix+struct.pack('>Q',counter)
            candidate = int(digest(payload),16) >> (256-53)
            counter += 1
            if candidate >= 1_000_000 and candidate not in used:
                break
        check(type(actual) is int and candidate == actual,'Changed supplementary seed')
        used.add(candidate)


def receipt(p, beacon):
    data = dict(protocol_sha256=digest(encode(p)), pilot=p['pilot'])
    count = p['per_task']
    if p['pilot']:
        check(beacon is None, 'Pilot cannot use a beacon')
        data['seeds'] = {task:list(range(count)) for task in TASKS}
    else:
        check(beacon is not None and time.time() >= pulse_time(p['round']), 'No due fourth pulse')
        root = check_beacon(beacon,p['round'])
        used, streams = excluded(root)
        data.update(root=root, beacon_sha256=digest(beacon), streams=streams,
                    excluded=len(used), excluded_sha256=digest(encode(sorted(used))))
        ids = cue.draw(root,DOMAIN,len(TASKS)*count,used.copy())
        crosscheck_ids(root,used,ids)
        data['seeds'] = {t:ids[i*count:(i+1)*count] for i,t in enumerate(TASKS)}
    return data


def checked(raw, running):
    p = plan(json.loads(raw)['pilot'], running)
    check(raw == encode(p), 'Changed study protocol or source files')
    if not p['pilot']:
        check(raw == (WRIST/'pairs.json').read_bytes(), 'Different public protocol')
    return p


def scope(path,p):
    local = path.resolve().is_relative_to(PILOT.resolve())
    check(local == p['pilot'],'Reserve .tmp/wrist-pair-dev exclusively for dry runs')


def inputs(folder, running=False):
    read = lambda name: retry((folder/name).read_bytes)
    p = checked(read('protocol.json'),running)
    scope(folder,p)
    draw = receipt(p,None if p['pilot'] else read('beacon.json'))
    check(read('seed.json') == encode(draw), 'Changed receipt or seed order')
    return p,draw


def prepare(a):
    raw = a.plan.read_bytes()
    p = checked(raw, True)
    scope(a.out,p)
    check(not a.expect_plan or a.expect_plan == digest(raw), 'Unexpected plan SHA-256')
    beacon = a.beacon.read_bytes() if a.beacon else None
    draw = receipt(p,beacon)
    check(a.pulse is None or a.pulse == draw.get('root'),'Unexpected public randomness')
    a.out.mkdir(parents=True,exist_ok=False)
    preserve(a.out/'protocol.json',raw)
    if beacon is not None:
        preserve(a.out/'beacon.json',beacon)
    preserve(a.out/'seed.json',encode(draw))
    print('Unscored pilot' if p['pilot'] else 'Paired draw',digest(encode(draw)))


def order(i):
    return list(ARMS if i % 2 == 0 else ARMS[::-1])


def transform(seed):
    # frame_filter's only use of the first frame in calibration mode is its shape.
    size = np.broadcast_to(np.uint8(0),(bench.H,bench.W,3))
    info = {}
    warp = stress.frame_filter('calibration',seed,size,None,info)
    return warp, info['affine']


def state(m,d,judge):
    """Inspect the true opening inside the host. No data is given to a controller."""
    import mujoco as mj
    spec = mj.mjtState.mjSTATE_INTEGRATION
    values = np.empty(mj.mj_stateSize(m,spec))
    mj.mj_getState(m,d,values,spec)
    check(abs(d.time-.12) < 1e-10, 'Wrong settle time')
    pushes = [[float(t),float(x),float(y),float(offset)]
              for t,(x,y),offset in getattr(judge,'pending',[])]
    model = sha256()
    for a in (m.geom_friction,m.geom_pos,m.geom_quat,m.body_mass,m.body_inertia,
              m.body_pos,m.body_quat,m.geom_contype,m.geom_conaffinity):
        model.update(a.tobytes())
    return dict(scene_sha256=capture_once.scene_key(m,d), integration_sha256=digest(values),
                model_sha256=model.hexdigest(), pending=pushes)


def opening(camera,task,seed,warp):
    m,d,judge = bench.world(task,True,seed)
    start = state(m,d,judge)
    raw = camera(m,d).copy()
    shown = warp(raw)
    check(start == state(m,d,judge),'Rendering changed the opening')
    return dict(state=start,raw=digest(raw),shown=digest(shown)), (raw,shown)


def failure(exc):
    return f'Host {type(exc).__name__}: {exc}'[:180]


def failed(task,seed,worker,error):
    empty = digest(b'')
    trace = worker.last or dict(policy_sha256=worker.sha256, views=0, moves=0, rgb_sha256=empty,
                                action_sha256=empty, trace_sha256=empty)
    return dict(task=task,shifted=True,seed=seed,**trace,seconds=None,penetration_mm=None,
                warnings=None,arms_hit=None,score={'ok':False},ok=False,error=error)


def play(task,i,seed,worker,camera,first,photos,warp):
    images, events = [], []
    initial = refused = None
    trail = stressors.Timeline(None)

    class Recorded(bench.Experiment):
        def see(self):
            nonlocal refused
            try:
                if not images:
                    check(self.d.time == self.start, 'Late first photo')
                    raw,shown = photos
                    shown = shown.copy()
                else:
                    raw = self.cam(self.m,self.d).copy()
                    shown = warp(raw)
                events.append([round(self.d.time-self.start,4),'S',digest(shown),digest(raw)])
                images.append((raw,shown))
                return shown
            except Exception:
                refused = 'S'
                raise

        def move(self,*args):
            nonlocal refused
            events.append([round(self.d.time-self.start,4),'M',*args])
            try:
                super().move(*args)
            except Exception:
                refused = 'M'
                raise

    worker.last = None
    if 'error' in first:
        row = failed(task,seed,worker,first['error'])
    else:
        try:
            game = Recorded(task,True,seed,camera,observer=trail)
            initial = digest(encode(state(game.m,game.d,game.judge)))
            check(initial == digest(encode(first['state'])), 'Different paired start')
            trail(game.m,game.d)
            result = game.run(worker)
            row = json.loads(json.dumps(result,allow_nan=False,default=lambda x:x.item()))
        except Exception as exc:
            row = failed(task,seed,worker,failure(exc))
    row.update(index=i, state_sha256=initial, events=events, refused=refused,
               frames=trail.count, frames_sha256=trail.sha.hexdigest())
    row['row_sha256'] = digest(encode(row))
    return row,images


def retain(pair):
    return pair['index'] == 0 or any(not pair[k]['ok'] for k in ARMS)


def episode(task,i,seed,plan_sha,workers,camera):
    warp,affine = transform(seed)
    try:
        first,photos = opening(camera,task,seed,warp)
    except Exception as exc:
        first,photos = dict(error=failure(exc)), None
    pair = dict(task=task,index=i,seed=seed,protocol_sha256=plan_sha,order=order(i),
                opening=first,affine=affine)
    images = {}
    for k in pair['order']:
        pair[k],images[k] = play(task,i,seed,workers[k],camera,first,photos,warp)
    pair['pair_sha256'] = digest(encode(pair))
    return pair,photos,images


def records(pair):
    """Shared opening first, then private later RGB pairs in executed order."""
    if not retain(pair) or 'error' in pair['opening']:
        return
    yield 'opening',None,0
    for k in pair['order']:
        for j in range(1,pair[k]['views']):
            yield f'{k}/{j:02}',k,j


def store(pair,photos,images):
    buf = BytesIO()
    with ZipFile(buf,'w') as z:
        cue.put(z,'record.json',encode(pair))
        for name,k,j in records(pair):
            raw,shown = images[k][j] if k else photos
            for suffix,img in (('raw',raw),('shown',shown)):
                png = BytesIO()
                Image.fromarray(img).save(png,format='PNG',compress_level=3)
                cue.put(z,name+'-'+suffix+'.png',png.getvalue())
    return buf.getvalue()


def fingerprint(doc,field):
    check(doc[field] == digest(encode({k:v for k,v in doc.items() if k != field})),
          'Incorrect '+field)


def expected_pulses(task,seed):
    if task != 'shoves':
        return []
    rng = np.random.default_rng(np.random.SeedSequence(seed).spawn(3)[2])
    result = []
    for _ in range(2):
        a,r = rng.uniform(-.27,.27),rng.uniform(17,20)
        result.append([rng.uniform(.42,.93),r*math.sin(a),-r*math.cos(a),rng.uniform(-.0016,.0016)])
    return result


def timeline(r,opening):
    """Recompute command bytes and discrete clocks even for uncaptured pairs."""
    events = r['events']
    check(r['refused'] is None or (r['refused'] in ('S','M') and r['error']),'Unmarked refusal')
    if r['refused'] == 'M':
        check(events and events[-1][1] == 'M','Missing rejected motion')
    check(type(r['frames']) is int and r['frames'] >= 0 and HEX.fullmatch(r['frames_sha256']),
          'Invalid pose record')
    frames, commands, ticks = [], sha256(), 0
    samples = 1+round(bench.SETTLE/.01)
    for j,event in enumerate(events):
        t,kind,*payload = event
        check(t == round(ticks*.002,4), 'Discontinuous command clock')
        if kind == 'S':
            shown,raw = payload
            check(HEX.fullmatch(shown) and HEX.fullmatch(raw),'Invalid frame digest')
            if not frames:
                check(t == 0 and (shown,raw) == (opening['shown'],opening['raw']), 'Opening differs')
            frames.append((shown,raw))
        else:
            check(kind == 'M' and frames and len(payload) == 8 and type(payload[0]) is int
                  and payload[0] in (0,1) and all(map(math.isfinite,payload)), 'Invalid motion event')
            commands.update(cue.MOVE.pack(*payload))
            if j == len(events)-1 and r['refused'] == 'M':
                continue
            check(0 < payload[6] <= 45, 'Invalid duration')
            steps = max(1,round(payload[6]/.002))
            ticks += steps
            samples += (steps+4)//5
    check(len(frames) == r['views'] and len(events)-len(frames) == r['moves']
          and commands.hexdigest() == r['action_sha256'], 'Action digest or event count')
    if not frames:
        check(r['error'] and r['rgb_sha256'] == r['trace_sha256'] == digest(b''),'Missing observation')
    elif len(frames) == 1:
        check(frames[0][0] == r['rgb_sha256'],'Single photograph mismatch')
    if r['seconds'] is not None and not r['refused']:
        check(r['seconds'] == round(ticks*.002,4) and r['frames'] == samples,
              'Different duration or pose count')
    return frames


def validate(pair,task,i,seed,p):
    fingerprint(pair,'pair_sha256')
    check(pair['task'] == task and type(pair['index']) is int and pair['index'] == i and
          type(pair['seed']) is int and pair['seed'] == seed and
          pair['protocol_sha256'] == digest(encode(p)) and pair['order'] == order(i),
          'Pair assignment mismatch')
    warp,affine = transform(seed)
    check(encode(pair['affine']) == encode(affine),'Wrong camera transform')
    first = pair['opening']
    if 'error' not in first:
        s = first['state']
        check(all(HEX.fullmatch(v) for v in (first['raw'],first['shown'],s['scene_sha256'],
                  s['integration_sha256'],s['model_sha256'])) and
              s['pending'] == expected_pulses(task,seed), 'Invalid camera or shove plan')
    for k in ARMS:
        r = pair[k]
        check_row(r,task+'-ood',i,seed,p['policies'][k]['sha256'])
        check(type(r['index']) is int and (r['error'] is None or
              (type(r['error']) is str and r['error'] and not r['ok'])), 'Bad attempt status')
        if r['seconds'] is None:
            check(r['error'] and r['score'] == {'ok':False} and
                  all(r[q] is None for q in ('warnings','arms_hit','penetration_mm')),
                  'Missing simulated result')
        else:
            check(type(r['seconds']) in (int,float) and 0 <= r['seconds'] <= 45.001 and
                  type(r['warnings']) is int and r['warnings'] >= 0 and type(r['arms_hit']) is bool
                  and r['penetration_mm'] >= 0, 'Invalid host fields')
        if 'error' in first or digest(encode(first['state'])) != r['state_sha256']:
            check(not r['ok'] and r['error'] and not r['events'] and r['seconds'] is None,
                  'Played on an unpaired state')
        timeline(r,first)
    return warp


def inspect(raw,task,i,seed,p):
    with ZipFile(BytesIO(raw)) as z:
        doc = z.read('record.json')
        pair = json.loads(doc)
        check(doc == encode(pair),'Noncanonical pair')
        validate(pair,task,i,seed,p)
        names = ['record.json']+[name+'-'+kind+'.png' for name,k,j in records(pair)
                                 for kind in ('raw','shown')]
        check(z.namelist() == names and z.testzip() is None,'Capture members or CRC')
    return pair


def checkpoint(folder,task,i):
    return folder/'pairs'/task/f'{i:04}.zip'


def restored(path,task,i,seed,p):
    raw = existing(path)
    if raw is None:
        return None
    row = inspect(raw,task,i,seed,p)
    if not path.exists():
        # A complete checkpoint can survive a sharing violation on rename.
        # Fail on a corrupt temporary file rather than replacing the run.
        preserve(path,raw)
    return row,raw


def initializer(p):
    global workers, camera, plan_sha
    signal.signal(signal.SIGINT,signal.SIG_IGN)
    check(plan(p['pilot'],True) == p,'Worker source drift')
    plan_sha = digest(encode(p))
    camera = bench.Camera()
    Finalize(None,camera.close,exitpriority=1)
    workers = {}
    for k,path in programs(p['pilot']).items():
        w = workers[k] = Worker(path,expected_sha256=p['policies'][k]['sha256'],timeout=30)
        check(not w.in_process,'Isolated worker required')
        Finalize(None,w.close,exitpriority=2)


def single(path,task,i,seed):
    raw = store(*episode(task,i,seed,plan_sha,workers,camera))
    preserve(path,raw)


def run(folder,jobs,limit):
    p,draw = inputs(folder,True)
    check(limit is None or (p['pilot'] and limit > 0),'Partial batches are for pilots only')
    check(not p['pilot'] or jobs == 1,'Pilot requires a single job')
    todo = []
    for task in TASKS:
        (folder/'pairs'/task).mkdir(parents=True,exist_ok=True)
        for i,seed in enumerate(draw['seeds'][task]):
            path = checkpoint(folder,task,i)
            if restored(path,task,i,seed,p) is None:
                todo.append((path,task,i,seed))
    n = len(TASKS)*p['per_task']
    done = prior = n-len(todo)
    print('Verified',done,'of',n,'prior pairs',flush=True)
    if not todo:
        return
    stop = False
    def drain(*_):
        nonlocal stop
        stop = True
    previous = signal.signal(signal.SIGINT,drain)
    start = time.monotonic()
    try:
        with ProcessPoolExecutor(max_workers=jobs,mp_context=mp.get_context('spawn'),
                                 initializer=initializer,initargs=(p,)) as pool:
            queue = iter(todo[:limit])
            active = set()
            while True:
                while len(active) < jobs and not stop:
                    item = next(queue,None)
                    if item is None:
                        break
                    active.add(pool.submit(single,*item))
                if not active:
                    break
                ready,active = wait(active,timeout=.5,return_when=FIRST_COMPLETED)
                for job in ready:
                    job.result()
                    done += 1
                    if done % 20 == 0 or done == n or stop:
                        rate = (done-prior)/(time.monotonic()-start)
                        print(f'Saved {done}/{n} at {rate:.2f} pairs/s',flush=True)
    finally:
        signal.signal(signal.SIGINT,previous)
    if done != n:
        print('Paused. Repeat run to resume.')


def read_png(z,name):
    with Image.open(BytesIO(z.read(name)),formats=['PNG']) as im:
        check(im.mode == 'RGB' and im.size == (1040,768) and im.n_frames == 1,'Invalid RGB photo')
        return np.asarray(im)


def check_images(raw,pair,warp,agents):
    """Rebuild every retained read from raw pixels and the registered filter."""
    samples = {k:timeline(pair[k],pair['opening']) for k in ARMS}
    images = {k:[] for k in ARMS}
    with ZipFile(BytesIO(raw)) as z:
        for name,k,j in records(pair):
            original = read_png(z,name+'-raw.png')
            shown = read_png(z,name+'-shown.png')
            check(np.array_equal(warp(original),shown),'Different transformed pixels')
            hashes = digest(shown),digest(original)
            if not k:
                a = pair['opening']
                check(hashes == (a['shown'],a['raw']),'Different opening pixels')
            for side in ([k] if k else ARMS):
                if samples[side]:
                    check(hashes == samples[side][j], 'Camera frame mismatch')
                    images[side].append(shown)
    mismatches = []
    for k in pair['order']:
        r = pair[k]
        rgb,trace = sha256(),sha256()
        pos = iter(images[k])
        for event in r['events']:
            if event[1] == 'S':
                image = next(pos)
                rgb.update(image)
                trace.update(HEADER)
                trace.update(image)
            else:
                trace.update(b'M'+cue.MOVE.pack(*event[2:]))
        check(len(images[k]) == r['views'] and rgb.hexdigest() == r['rgb_sha256'] and
              trace.hexdigest() == r['trace_sha256'],'Incomplete retained transcript')
        if agents and not stressors.repeat(agents[k],images[k],r):
            mismatches.append([r['task'],r['index'],k])
    return mismatches


def counts(rows,k,pilot):
    n = len(rows)
    failures,diagnostics,durations = [],[],[]
    for pair in rows:
        r = pair[k]
        if r['seconds'] is not None:
            durations.append(r['seconds'])
        if not r['ok']:
            failures.append(dict(index=r['index'],seed=r['seed'],reason=stress.failure(r)))
        else:
            try:
                crosscheck.physical(r,{})
            except ValueError as exc:
                # Report discrepancies in necessary rounded fields, never rescore.
                diagnostics.append(dict(index=r['index'],reason=str(exc)))
    passed = n-len(failures)
    return dict(n=n,success=passed,rate=passed/n,wilson95=wilson(passed,n),
                above_99=None if pilot else 100*passed > 99*n,
                errors=sum(r[k]['error'] is not None for r in rows),
                no_moves=sum(r[k]['moves'] == 0 for r in rows),
                timed=len(durations),median_simulated_s=statistics.median(durations) if durations else None,
                failures=failures,diagnostic_warnings=diagnostics)


def tally(rows,pilot):
    gains,losses,unmatched = [],[],[]
    both = neither = 0
    for pair in rows:
        a,b = [pair[k] for k in ARMS]
        if not (a['views'] and b['views']):
            unmatched.append(pair['index'])
        if a['ok'] and b['ok']:
            both += 1
        elif b['ok']:
            gains.append(pair['index'])
        elif a['ok']:
            losses.append(pair['index'])
        else:
            neither += 1
    return dict(n=len(rows),both=both,neither=neither,gains=len(gains),losses=len(losses),
                gain_indices=gains,loss_indices=losses,net=len(gains)-len(losses),
                matched_openings=len(rows)-len(unmatched),unmatched_indices=unmatched,
                **{k:counts(rows,k,pilot) for k in ARMS})


def filename(task,i):
    return f'captures/{task}-{i:04}.zip'


def archive(work,out):
    p,draw = inputs(work,True)
    scope(out,p)
    check(work.resolve() != out.resolve(),'Choose a separate archive directory')
    (out/'captures').mkdir(parents=True,exist_ok=True)
    for name in ['protocol.json','seed.json']+([] if p['pilot'] else ['beacon.json']):
        preserve(out/name,retry((work/name).read_bytes))
    for task in TASKS:
        lines = []
        for i,seed in enumerate(draw['seeds'][task]):
            saved = restored(checkpoint(work,task,i),task,i,seed,p)
            check(saved is not None, f'Missing pair {task}/{i}. Resume before scoring.')
            pair,raw = saved
            lines.append(encode(pair))
            if retain(pair):
                preserve(out/filename(task,i),raw)
        preserve(out/(task+'.jsonl.gz'),compress(b''.join(lines)))
    report(out,write=True)


def report(out,write=False,pixels=False,states=False,expected=None):
    p,draw = inputs(out,pixels or states)
    read = lambda name: retry((out/name).read_bytes)
    if expected:
        check(digest(read('summary.json')) == expected,'Wrong published summary')
    hashes = {name:digest(read(name)) for name in
              ['protocol.json','seed.json']+([] if p['pilot'] else ['beacon.json'])}
    cells, agents, mismatches = {},{},[]
    with ExitStack() as stack:
        if pixels:
            for k,path in programs(p['pilot']).items():
                agents[k] = stack.enter_context(Worker(path,expected_sha256=p['policies'][k]['sha256']))
        for task in TASKS:
            name = task+'.jsonl.gz'
            blob = read(name)
            hashes[name] = digest(blob)
            raw = gzip.decompress(blob)
            lines = raw.splitlines(keepends=True)
            check(len(lines) == p['per_task'], 'Wrong pair count')
            rows,captures = [],{}
            for i,(line,seed) in enumerate(zip(lines,draw['seeds'][task])):
                pair = json.loads(line)
                check(encode(pair) == line,'Noncanonical pair row')
                warp = validate(pair,task,i,seed,p)
                if states:
                    check(state(*bench.world(task,True,seed)) == pair['opening'].get('state'),
                          f'Cannot reproduce start {task}/{i}')
                if retain(pair):
                    key = filename(task,i)
                    data = read(key)
                    check(encode(inspect(data,task,i,seed,p)) == line,'Changed captured pair')
                    mismatches.extend(check_images(data,pair,warp,agents))
                    hashes[key] = captures[key] = digest(data)
                rows.append(pair)
            cells[task] = dict(**tally(rows,p['pilot']), rows_sha256=digest(raw),
                               gzip_sha256=hashes[name],captures=captures)
            del rows,lines,raw,blob
    result = dict(schema=p['schema'],primary=False,pilot=p['pilot'],shifted=True,
                  protocol_sha256=hashes['protocol.json'],seed_sha256=hashes['seed.json'],
                  registration_sha256=p['registration_sha256'],policies=p['policies'],
                  pairs=len(TASKS)*p['per_task'],episodes=2*len(TASKS)*p['per_task'],tasks=cells,
                  all_above_99={k:None if p['pilot'] else all(c[k]['above_99'] for c in cells.values())
                                for k in ARMS})
    summary = encode(result)
    hashes['summary.json'] = digest(summary)
    manifest = ''.join(h+'  '+k+'\n' for k,h in sorted(hashes.items())).encode('ascii')
    if write:
        preserve(out/'summary.json',summary)
        preserve(out/'SHA256SUMS',manifest)
    check(read('summary.json') == summary and read('SHA256SUMS') == manifest, 'Changed totals or manifest')
    for folder in (out,out/'captures'):
        expected_names = {Path(k).name for k in hashes if (out/k).parent == folder}
        if folder == out:
            expected_names.update({'SHA256SUMS','captures'})
        check({path.name for path in folder.iterdir()} == expected_names and
              not any(path.is_symlink() for path in folder.iterdir()),'Unexpected archive members')
    print('Unscored pilot' if p['pilot'] else 'Supplementary paired study',result['pairs'],'pairs')
    for t,c in cells.items():
        print(t,*(c[k]['success'] for k in ARMS),'gains',c['gains'],'losses',c['losses'],
              'matched starts',c['matched_openings'])
    print('Summary SHA-256',hashes['summary.json'])
    print('Manifest SHA-256',digest(manifest))
    if pixels:
        print('Controller replay mismatches',len(mismatches),flush=True)
        check(not mismatches,'Different saved-pixel replays '+str(mismatches))
    return result


def replay(out,task,i,expected):
    """One new pair with a native camera. Never overwrite an old result."""
    p,draw = inputs(out,True)
    check(0 <= i < p['per_task'],'Index outside this task')
    summary = (out/'summary.json').read_bytes()
    check(not expected or digest(summary) == expected,'Wrong published summary')
    doc = json.loads(summary)
    blob = (out/(task+'.jsonl.gz')).read_bytes()
    check(doc['protocol_sha256'] == digest(encode(p)) and doc['seed_sha256'] == digest(encode(draw))
          and doc['tasks'][task]['gzip_sha256'] == digest(blob),'Different pair archive')
    line = gzip.decompress(blob).splitlines(keepends=True)[i]
    ref = json.loads(line)
    seed = draw['seeds'][task][i]
    validate(ref,task,i,seed,p)
    with ExitStack() as stack:
        camera = bench.Camera()
        stack.callback(camera.close)
        agents = {k:stack.enter_context(Worker(path,expected_sha256=p['policies'][k]['sha256']))
                  for k,path in programs(p['pilot']).items()}
        fresh,_,_ = episode(task,i,seed,digest(encode(p)),agents,camera)
    for k in ARMS:
        diff = sorted(key for key,v in ref[k].items() if encode(fresh[k].get(key)) != encode(v))
        print(k,'archived',ref[k]['ok'],'rerun',fresh[k]['ok'],'different fields',diff)
    check(encode(fresh) == line,'Native reproduction differs. Keep the original pair.')


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    actions = cli.add_subparsers(dest='action',required=True)
    parsers = {k:actions.add_parser(k) for k in ('plan','prepare','run','score','verify','replay')}
    for cmd,parser in parsers.items():
        parser.add_argument('--out',type=Path,required=cmd not in ('verify','replay'),default=WRIST/'paired')
    parsers['plan'].add_argument('--registration',type=Path)
    parsers['plan'].add_argument('--pilot',action='store_true')
    parsers['prepare'].add_argument('--plan',type=Path,required=True)
    parsers['prepare'].add_argument('--beacon',type=Path)
    parsers['prepare'].add_argument('--pulse',help='Independently obtained fourth drand randomness')
    parsers['prepare'].add_argument('--expect-plan')
    parsers['run'].add_argument('--jobs',type=int,choices=(1,2,3),default=1)
    parsers['run'].add_argument('--pilot-limit',type=int)
    parsers['score'].add_argument('--archive',type=Path)
    parsers['verify'].add_argument('--pixels',action='store_true')
    parsers['verify'].add_argument('--states',action='store_true')
    parsers['replay'].add_argument('--task',choices=TASKS,required=True)
    parsers['replay'].add_argument('--index',type=int,required=True)
    for cmd in ('verify','replay'):
        parsers[cmd].add_argument('--expect-summary')
    a = cli.parse_args()
    if a.action == 'plan':
        if a.pilot:
            check(a.registration is None,'Dry run uses the fixed revision-two substitute')
        else:
            check(a.registration and a.registration.resolve() == (WRIST/'registration.json').resolve(),
                  'Use five/wrist/registration.json')
        p = plan(a.pilot,True)
        scope(a.out,p)
        check(p['pilot'] or time.time() < pulse_time(p['round'])-60,'Too late to register')
        a.out.parent.mkdir(parents=True,exist_ok=True)
        check(existing(a.out) is None,'Plan already exists')
        preserve(a.out,encode(p))
        print('Unscored pilot' if p['pilot'] else 'Supplementary plan','SHA-256',digest(encode(p)))
    elif a.action == 'prepare':
        prepare(a)
    elif a.action in ('run','score'):
        check((a.out/'seed.json').is_file() and not (a.out/'summary.json').exists()
              and not (a.out/'captures').exists(),'Use a prepared working directory')
        scope(a.out,json.loads((a.out/'protocol.json').read_bytes()))
        with exclusive(a.out):
            if a.action == 'run':
                run(a.out,a.jobs,a.pilot_limit)
            else:
                archive(a.out,a.archive or WRIST/'paired')
    elif a.action == 'verify':
        report(a.out,pixels=a.pixels,states=a.states,expected=a.expect_summary)
    else:
        replay(a.out,a.task,a.index,a.expect_summary)


if __name__ == '__main__':
    main()
