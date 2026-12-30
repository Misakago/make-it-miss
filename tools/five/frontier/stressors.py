"""Supplementary RGB stress tests for the third frozen policy. See OOD.md."""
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
import os
from pathlib import Path
import signal
import sys
import time
from zipfile import ZipFile

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
TOOLS = HERE.parent
FIVE = TOOLS.parents[1]/'five'
sys.path[:0] = [str(FIVE), str(TOOLS/'repair'), str(TOOLS)]
from beacon import declaration, pulse_time
from evaluate import exclusive
from freeze import N, TASKS, check, derive, digest, encode
from stress import COUNT, schedule as camera_ids
from verify import check_row, compress
import crosscheck
import cue
import transfer

CELLS = ('shoves-standard','shoves-ood','earbuds-standard','earbuds-ood')
DOMAIN = 'five-frontier-stress-v1/'
CAPTURE = 2
TOTAL = 1000
BASE = ('protocol.json','registration.json','policy.py','seed.json')
PULSES = ('beacon.json','cue-beacon.json')
HELPERS = {
    'repair/transfer.py':'cd39636ec7b1fc5d08e7b02c8fcea54460aeb5efe8a07d13b84709bcbbf8b8e4',
    'repair/cue.py':'02b119b71e84e482bce63af62ad63cdd3a552da8041ec4128af2a371555fc303',
    'crosscheck.py':'bf7ac5d2d0569b42a7f5fa08b911c6673ea747f2a97f7acc1a2073c57c192462',
    'poses.py':'b1ecc26eb134da8560ccd1ba7d64858d33393d82caff916b473f84a55243fc5e',
}


def plan(registration, pilot=False, running=False):
    """Only a registered policy may replace the original rig's policy.py."""
    check(type(pilot) is bool, 'Expected a boolean pilot flag')
    raw = registration.read_bytes()
    reg = json.loads(raw)
    code = registration.with_name('policy.py').read_bytes()
    check(0 < len(code) <= 5000, 'Policy size')
    code.decode('utf-8')
    if running:
        from isolated import _compile
        _compile(code)  # Check syntax and the original API restriction before the draw.
    expected = declaration(reg['round'], None if running else reg['primary']['runtime'])
    expected['primary']['files']['policy.py'] = digest(code)
    expected['primary']['policy_bytes'] = len(code)
    expected['paired']['main'] = expected['primary']
    for k in ('primary','paired'):
        expected[k+'_sha256'] = digest(encode(expected[k]))
    check(raw == encode(expected), 'Changed registration, runtime, policy or rig')
    if not pilot:
        check(reg['round'] > cue.ROUND and digest(code) not in (cue.TARGET,digest((FIVE/'policy.py').read_bytes())),
              'A new revision and a later draw are required')
    for name,sha in HELPERS.items():
        check(digest((TOOLS/name).read_bytes()) == sha, 'Changed dependency '+name)
    return dict(schema='five-frontier-stress-v1',primary=False,pilot=pilot,
                cells=list(CELLS),per_cell=4 if pilot else TOTAL,
                round=None if pilot else reg['round'],domain=DOMAIN,
                registration_sha256=digest(raw),policy_sha256=digest(code),policy_bytes=len(code),
                runtime=expected['primary']['runtime'],files=expected['primary']['files'],
                helper_sha256=HELPERS,script_sha256=digest(Path(__file__).read_bytes()),
                method_sha256=digest((HERE/'OOD.md').read_bytes()),
                exclusions=dict(earlier_roots=cue.EARLIER,cue_round=cue.ROUND,
                                transfer_pairs=320,cue_pairs=128,development_below=1_000_000),
                interventions=dict(shoves='Map the forward cone from +/-0.27 radians to +/-pi/3',
                                   earbuds='Match the two speaker disks to the shells'),
                capture_first=CAPTURE,capture_all_failures=True,
                endpoints='Report counts and rates separately. No target or outcome exclusions.')


def block(root):
    return {s for table in (derive(root,N),camera_ids(root,list(TASKS),COUNT))
            for group in table.values() for s in group}


def receipt(p, pulses):
    record = dict(protocol_sha256=digest(encode(p)),pilot=p['pilot'])
    if p['pilot']:
        # Technical test only. IDs repeat across tasks and never enter a draw.
        record['seeds'] = {c:list(range(4,8) if c.endswith('ood') else range(4)) for c in CELLS}
        return record
    main, probe = [json.loads(pulses[k]) for k in PULSES]
    for packet,k in ((main,p['round']),(probe,cue.ROUND)):
        check(type(packet['round']) is int and packet['round']==k and
              digest(bytes.fromhex(packet['signature']))==packet['randomness'],'Wrong public pulse')
    root, source = main['randomness'], probe['randomness']
    check(len({*cue.EARLIER,root,source})==4,'Repeated pulse')
    used = block(cue.EARLIER[0]) | block(cue.EARLIER[1])
    cue.draw(cue.EARLIER[1],'five-contact-transfer-v1/',320,used)
    cue.draw(source,cue.DOMAIN,2*cue.HALF,used)
    used.update(block(root))
    stream = cue.draw(root,DOMAIN,TOTAL*len(CELLS),used)
    record.update(root=root,cue_root=source,pulse_sha256={k:digest(v) for k,v in pulses.items()},
                  seeds={c:stream[i*TOTAL:(i+1)*TOTAL] for i,c in enumerate(CELLS)})
    return record


def files(p):
    return BASE if p['pilot'] else BASE+PULSES


def prepare(a):
    raw = a.plan.read_bytes()
    reg = a.registration or a.plan.with_name('registration.json')
    p = plan(reg, json.loads(raw)['pilot'], True)
    check(raw==encode(p),'Unexpected plan')
    check(bool(a.beacon)==bool(a.cue_beacon)==(not p['pilot']), 'Supply both pulses only for a real draw')
    pulses = {}
    if not p['pilot']:
        check(time.time()>=pulse_time(p['round']), 'Round not due')
        pulses = dict(zip(PULSES,[a.beacon.read_bytes(),a.cue_beacon.read_bytes()]))
    draw = receipt(p,pulses)
    content = dict(zip(BASE,[raw,reg.read_bytes(),reg.with_name('policy.py').read_bytes(),encode(draw)]))
    a.out.mkdir(parents=True,exist_ok=False)
    for k,data in {**content,**pulses}.items():
        cue.write(a.out/k,data)
    inputs(a.out,True)
    print('Pilot' if p['pilot'] else 'Draw',len(CELLS)*p['per_cell'],'receipt',digest(encode(draw)))


def inputs(folder, running=False):
    raw = (folder/'protocol.json').read_bytes()
    p = plan(folder/'registration.json',json.loads(raw)['pilot'],running)
    check(raw==encode(p),'Changed plan or files')
    pulses = {} if p['pilot'] else {k:(folder/k).read_bytes() for k in PULSES}
    draw = receipt(p,pulses)
    check((folder/'seed.json').read_bytes()==encode(draw),'Unmatched seed receipt')
    return p,draw['seeds']


class Timeline:
    """Hash timestamp and world-frame poses exactly as the R5V1 writer does."""
    def __init__(self, recorder):
        self.sha = sha256()
        self.last = None
        self.recorder = recorder
        self.count = 0

    def __call__(self,m,d):
        if d.time==self.last:
            return
        if self.last is None:
            import numpy as np
            self.sample = np.empty(1+m.nbody*12,dtype='<f8')
            self.pose = self.sample[1:].reshape(-1,12)
        self.sample[0] = self.last = d.time
        self.pose[:,:3] = d.xpos
        self.pose[:,3:] = d.xmat
        self.sha.update(self.sample)
        self.count += 1
        if self.recorder is not None:
            self.recorder(m,d)


def retain(i,row):
    return i<CAPTURE or not row['ok']


def episode(cell,i,seed,worker,sensor,recorder=None):
    from bench import Experiment
    task,condition = cell.split('-')
    shifted = condition=='ood'
    events = []
    refused = None
    class Recorded(Experiment):
        def see(self):
            nonlocal refused
            try:
                image = super().see()
            except Exception:
                refused = 'S'
                raise
            events.append([round(self.d.time-self.start,4),'S',digest(image)])
            return image

        def move(self,*args):
            nonlocal refused
            events.append([round(self.d.time-self.start,4),'M',*args])
            try:
                super().move(*args)
            except Exception:
                refused = 'M'
                raise

    worker.last = None
    game = variant = None
    trail = Timeline(recorder)
    try:
        game = Recorded(task,shifted,seed,sensor,observer=trail,capture=True)
        if task=='shoves':
            variant = dict(planned=transfer.widen(game.judge))
        else:
            variant = dict(original_rgba=digest(game.m.geom_rgba.tobytes()),
                           shell_rgba=cue.paint(game.m,'shell'))
        trail(game.m,game.d)
        result = game.run(worker)
        row = json.loads(json.dumps(result,allow_nan=False,default=lambda x:x.item()))
    except Exception as exc:
        empty = digest(b'')
        trace = worker.last or dict(policy_sha256=worker.sha256,views=0,moves=0,
                                    rgb_sha256=empty,action_sha256=empty,trace_sha256=empty)
        row = dict(task=task,shifted=shifted,seed=seed,**trace,ok=False,score={'ok':False},
                   seconds=None,penetration_mm=None,arms_hit=None,warnings=None,
                   error=f'Host {type(exc).__name__}: {exc}'[:180])
    row.update(index=i,intervention=variant,frames=trail.count,frames_sha256=trail.sha.hexdigest(),
               refused=refused)
    if retain(i,row):
        row['events'] = events
    row['row_sha256'] = digest(encode(row))
    return row,game.images if game is not None else []


def validate(row,cell,i,seed,p):
    check_row(row,cell,i,seed,p['policy_sha256'])
    check(('events' in row)==retain(i,row), 'Unexpected capture choice')
    check(type(row['frames']) is int and row['frames']>=0 and
          len(row['frames_sha256'])==64 and len(bytes.fromhex(row['frames_sha256']))==32,
          'Bad pose stream')
    check(row['refused'] is None or (row['refused'] in ('S','M') and row['error']), 'Bad rejection')
    effect = row['intervention']
    if effect is None:
        check(row['error'] and row['seconds'] is None and not row['ok'],'Missing intervention')
    elif cell.startswith('shoves'):
        check(len(effect['planned'])==2,'Missing scheduled pulse')
        for vector,want in zip(effect['planned'],transfer.expected_pulses(seed)):
            check(math.dist(vector,want)<1e-12,'Incorrect wide-push parameters')
    else:
        check(effect['shell_rgba']!=effect['original_rgba'] and
              all(len(k)==64 and len(bytes.fromhex(k))==32 for k in effect.values()),
              'Incorrect disk color record')


def base(cell,i):
    return f'{i:03}/{cell}/record.json'


def store(cell,i,row,images):
    from PIL import Image
    buffer = BytesIO()
    with ZipFile(buffer,'w') as z:
        cue.put(z,base(cell,i),encode(row))
        if retain(i,row):
            check(len(images)==row['views'],'Incomplete pixels')
            for j,image in enumerate(images):
                buf = BytesIO()
                Image.fromarray(image).save(buf,format='PNG')
                cue.put(z,cue.key(i,cell,j),buf.getvalue())
    return buffer.getvalue()


def entries(cell,i,row):
    return [base(cell,i)]+[cue.key(i,cell,j) for j in range(row['views']) if retain(i,row)]


def checkpoint(folder,cell,i):
    return folder/'rows'/cell/f'{i:03}.zip'


def inspect(z,cell,i,seed,p):
    raw = z.read(base(cell,i))
    row = json.loads(raw)
    check(raw==encode(row) and z.namelist()==entries(cell,i,row),'Malformed checkpoint')
    validate(row,cell,i,seed,p)
    return row


def renamed(tmp,path):
    check(not path.exists(),'Refusing to replace a checkpoint')
    for retry in range(12):
        try:
            os.rename(tmp,path)
            return
        except PermissionError:
            if retry==11:
                raise
            time.sleep(.15)


def pending(folder,p,seeds):
    todo = []
    for cell in CELLS:
        for i,seed in enumerate(seeds[cell]):
            path = checkpoint(folder,cell,i)
            tmp = path.with_suffix('.zip.writing')
            if tmp.exists():
                # Recover a fully flushed record left by a failed rename. Never
                # discard a partial or conflicting result and simulate it anew.
                with ZipFile(tmp) as z:
                    inspect(z,cell,i,seed,p)
                    check(z.testzip() is None,'Corrupt pending PNG')
                renamed(tmp,path)
            if path.exists():
                with ZipFile(path) as z:
                    inspect(z,cell,i,seed,p)
                    check(z.testzip() is None,'Corrupt checkpoint')
            else:
                todo.append((cell,i,seed))
    return todo


def init(folder,p):
    global camera, agent
    signal.signal(signal.SIGINT,signal.SIG_IGN)
    check(plan(folder/'registration.json',p['pilot'],True)==p,'Worker source drift')
    from bench import Camera
    from isolated import Worker
    camera = Camera()
    agent = Worker(folder/'policy.py',expected_sha256=p['policy_sha256'],timeout=30)
    check(not agent.in_process,'Policy must run in isolation')
    Finalize(None,camera.close,exitpriority=1)
    Finalize(None,agent.close,exitpriority=2)


def job(cell,i,seed):
    row,images = episode(cell,i,seed,agent,camera)
    return store(cell,i,row,images)


def run(folder,jobs,limit):
    p,seeds = inputs(folder,True)
    check(limit is None or (p['pilot'] and limit>0),'Bounded batches are for pilots only')
    todo = pending(folder,p,seeds)
    total = p['per_cell']*len(CELLS)
    done = total-len(todo)
    print(f'Verified {done}/{total} existing checkpoints',flush=True)
    if not todo:
        return
    for c in CELLS:
        (folder/'rows'/c).mkdir(parents=True,exist_ok=True)
    stop = False
    def pause(*_):
        nonlocal stop
        stop = True
    prior = signal.signal(signal.SIGINT,pause)
    start = time.monotonic()
    saved = done
    try:
        with ProcessPoolExecutor(max_workers=jobs,mp_context=mp.get_context('spawn'),
                                 initializer=init,initargs=(folder,p)) as pool:
            active = {}
            work = iter(todo[:limit])
            while True:
                while not stop and len(active)<jobs:
                    item = next(work,None)
                    if item is None:
                        break
                    active[pool.submit(job,*item)] = item
                if not active:
                    break
                ready,_ = wait(active,timeout=.5,return_when=FIRST_COMPLETED)
                for f in ready:
                    cell,i,seed = active.pop(f)
                    raw = f.result()
                    with ZipFile(BytesIO(raw)) as z:
                        inspect(z,cell,i,seed,p)
                    path = checkpoint(folder,cell,i)
                    tmp = path.with_suffix('.zip.writing')
                    with tmp.open('xb') as output:
                        output.write(raw)
                        output.flush()
                        os.fsync(output.fileno())
                    renamed(tmp,path)
                    done += 1
                    if done%20==0 or done==total or stop:
                        rate = (done-saved)/(time.monotonic()-start)
                        print(f'Saved {done}/{total} at {rate:.2f} episodes/s',flush=True)
    finally:
        signal.signal(signal.SIGINT,prior)
    if done<total:
        print('Paused. Rerun the same command to continue.',flush=True)


def file_digest(path):
    h = sha256()
    with path.open('rb') as stream:
        for data in iter(lambda:stream.read(1024*1024),b''):
            h.update(data)
    return h.hexdigest()


def pack(folder,target):
    p,seeds = inputs(folder,True)
    check(not pending(folder,p,seeds),'Incomplete checkpoints. Resume the run before scoring.')
    target.mkdir(parents=True,exist_ok=False)
    for name in files(p):
        cue.write(target/name,(folder/name).read_bytes())
    with ZipFile(target/'captures.zip','x') as saved:
        for cell in CELLS:
            lines = []
            for i,seed in enumerate(seeds[cell]):
                with ZipFile(checkpoint(folder,cell,i)) as z:
                    row = inspect(z,cell,i,seed,p)
                    lines.append(encode(row))
                    if retain(i,row):
                        for entry in z.namelist():
                            cue.put(saved,entry,z.read(entry))
            cue.write(target/(cell+'.jsonl.gz'),compress(b''.join(lines)))
    report(target,write=True)


def repeat(worker,images,row):
    """Re-inject a recorded refusal at the corresponding callback, then check
    the complete prefix, including the rejected move packet."""
    if not row['refused']:
        return cue.replay(worker,images,row)
    class Rejected(Exception):
        pass
    pos = iter(images)
    count = 0
    def see():
        image = next(pos,None)
        if image is None and row['refused']=='S':
            raise Rejected
        return image
    def move(*args):
        nonlocal count
        count += 1
        if count==row['moves'] and row['refused']=='M':
            raise Rejected
    worker.last = None
    try:
        worker.play(see,move)
    except Rejected:
        return all(v==row[k] for k,v in worker.last.items())
    except Exception:
        pass
    return False


def read_rows(folder,cell,ids,p):
    blob = (folder/(cell+'.jsonl.gz')).read_bytes()
    raw = gzip.decompress(blob)
    lines = raw.splitlines(keepends=True)
    check(len(lines)==len(ids),'Incomplete archive '+cell)
    rows = []
    for i,(seed,line) in enumerate(zip(ids,lines)):
        row = json.loads(line)
        check(encode(row)==line,'Non-canonical row')
        validate(row,cell,i,seed,p)
        rows.append(row)
    return rows,dict(gzip_sha256=digest(blob),rows_sha256=digest(raw))


def report(folder,write=False,pixels=False,expected=None):
    p,seeds = inputs(folder,pixels)
    archive = folder/'captures.zip'
    summary = folder/'summary.json'
    if expected:
        check(file_digest(summary)==expected,'Wrong public summary')
    wanted = set(files(p)) | {'captures.zip'} | {c+'.jsonl.gz' for c in CELLS}
    if not write:
        wanted.add('summary.json')
    check({e.name for e in folder.iterdir()}==wanted,'Unexpected or missing archive files')
    cells = {}
    saved, mismatches = [], []
    with ExitStack() as stack:
        z = stack.enter_context(ZipFile(archive))
        if pixels:
            from isolated import Worker
            worker = stack.enter_context(Worker(folder/'policy.py',expected_sha256=p['policy_sha256']))
        for cell in CELLS:
            rows,checks = read_rows(folder,cell,seeds[cell],p)
            failures, captures, warnings = [], [], []
            for i,row in enumerate(rows):
                if not row['ok']:
                    failures.append(dict(index=i,seed=row['seed'],error=row['error']))
                else:
                    try:
                        crosscheck.physical(row,{})
                    except ValueError as exc:
                        # Supplementary diagnostics cannot change a judge's score.
                        warnings.append(dict(index=i,diagnostic=str(exc)))
                if retain(i,row):
                    captures.append(i)
                    saved.extend(entries(cell,i,row))
                    check(z.read(base(cell,i))==encode(row),'Changed retained result')
                    images = cue.decode(z,i,cell,row)
                    if pixels and not repeat(worker,images,row):
                        mismatches.append((cell,i))
                    del images
            n = len(rows)
            passed = n-len(failures)
            cells[cell] = dict(n=n,success=passed,rate=passed/n,failures=failures,captured=captures,
                               errors=sum(row['error'] is not None for row in rows),
                               no_commands=sum(not row['moves'] for row in rows),
                               diagnostic_warnings=warnings,**checks)
        check(z.namelist()==saved,'Unexpected or reordered captures')
    result = dict(schema=p['schema'],pilot=p['pilot'],primary=False,cells=cells,
                  episodes=sum(c['n'] for c in cells.values()),policy_sha256=p['policy_sha256'],
                  protocol_sha256=digest(encode(p)),seed_sha256=file_digest(folder/'seed.json'),
                  captures_sha256=file_digest(archive))
    if write:
        cue.write(summary,encode(result))
    check(summary.read_bytes()==encode(result),'Score mismatch')
    print('DEVELOPMENT ONLY' if p['pilot'] else 'Supplementary tests')
    for c,r in cells.items():
        print(c,r['success'],'/',r['n'],'errors',r['errors'],'captures',len(r['captured']),
              'diagnostic warnings',len(r['diagnostic_warnings']))
    print('Summary SHA-256',file_digest(summary))
    if pixels:
        print('Offline policy mismatches',mismatches)
        check(not mismatches,'Replay differs. No saved outcome has changed.')
    return result


def replay(folder,cell,i,target,expected):
    from isolated import Worker
    from poses import Recorder
    # No new rendering. Reconstruct the original sequence from its raw pixels
    # and compare both the commands and every body pose sampled by the host.
    result = report(folder,expected=expected)
    check(i in result['cells'][cell]['captured'],'No RGB archive for this row')
    p,seeds = inputs(folder,True)
    with ZipFile(folder/'captures.zip') as z:
        row = json.loads(z.read(base(cell,i)))
        images = cue.decode(z,i,cell,row)
    with Worker(folder/'policy.py',expected_sha256=p['policy_sha256']) as w:
        check(repeat(w,images,row),'Offline commands differ')
        print('Recorded outcome',row['ok'],'commands',row['moves'],'error',row['error'])
        if target is None:
            return
        check(not target.exists() and row['frames']>0,'Use a new file for a row with poses')
        rec = Recorder()
        photos = iter(images)
        actual,_ = episode(cell,i,seeds[cell][i],w,lambda *_:next(photos),rec)
        changed = [k for k in row if encode(actual.get(k))!=encode(row[k])]
        check(encode(actual)==encode(row),'Native reproduction differs in '+str(changed))
        meta = dict(task=row['task'],result=row,experiment=p['schema'],
                    views=[event[0] for event in row['events'] if event[1]=='S'],
                    actions=[[event[0],*event[2:]] for event in row['events'] if event[1]=='M'])
        tmp = target.with_suffix(target.suffix+'.writing')
        check(not tmp.exists(),'Existing temporary replay')
        info = rec.save(tmp,meta)
        check(info['frames_sha256']==row['frames_sha256'] and info['frames']==row['frames'],
              'Pose reconstruction mismatch')
        renamed(tmp,target)
        print('Verified R5V1',info['frames'],'frames',info['frames_sha256'])


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    actions = cli.add_subparsers(dest='action',required=True)
    parser = {k:actions.add_parser(k) for k in ('plan','prepare','run','score','verify','replay')}
    for sub in parser.values():
        sub.add_argument('--out',type=Path,required=True)
    parser['plan'].add_argument('--registration',type=Path,required=True)
    parser['plan'].add_argument('--pilot',action='store_true')
    parser['prepare'].add_argument('--plan',type=Path,required=True)
    parser['prepare'].add_argument('--registration',type=Path)
    parser['prepare'].add_argument('--beacon',type=Path)
    parser['prepare'].add_argument('--cue-beacon',type=Path)
    parser['run'].add_argument('--jobs',type=int,choices=(1,2,3),default=1)
    parser['run'].add_argument('--pilot-limit',type=int)
    parser['score'].add_argument('--archive',type=Path)
    parser['verify'].add_argument('--pixels',action='store_true')
    parser['replay'].add_argument('--cell',choices=CELLS,required=True)
    parser['replay'].add_argument('--index',type=int,required=True)
    parser['replay'].add_argument('--r5z',type=Path)
    for cmd in ('verify','replay'):
        parser[cmd].add_argument('--expect-summary')
    a = cli.parse_args()
    if a.action=='plan':
        p = plan(a.registration,a.pilot,True)
        check(a.pilot or time.time()<pulse_time(p['round'])-60,'Too late to register')
        a.out.parent.mkdir(parents=True,exist_ok=True)
        cue.write(a.out,encode(p))
        print('Plan SHA-256',digest(encode(p)))
    elif a.action=='prepare':
        prepare(a)
    elif a.action=='run':
        with exclusive(a.out):
            run(a.out,a.jobs,a.pilot_limit)
    elif a.action=='score':
        with exclusive(a.out):
            pack(a.out,a.archive or a.out/'archive')
    elif a.action=='verify':
        report(a.out,pixels=a.pixels,expected=a.expect_summary)
    else:
        replay(a.out,a.cell,a.index,a.r5z,a.expect_summary)


if __name__=='__main__':
    main()
