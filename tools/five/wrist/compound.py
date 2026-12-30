"""Frozen wrist policy under camera drift plus one additional intervention. See COMPOUND.md."""
import argparse
from concurrent.futures import FIRST_COMPLETED, ProcessPoolExecutor, wait
from contextlib import ExitStack, closing
import gzip
from hashlib import sha256
from io import BytesIO
import json
import multiprocessing as mp
from multiprocessing.util import Finalize
import os
from pathlib import Path
import signal
import sys
import time
from zipfile import ZipFile

sys.dont_write_bytecode = True
for key in ('OPENBLAS_NUM_THREADS','OMP_NUM_THREADS','MKL_NUM_THREADS'):
    os.environ[key] = '1'
HERE = Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
import pairs as p
from pairs import Worker, bench, check, digest, encode, existing, np, preserve, retry
from stressors import transfer

PRIOR = p.WRIST/'paired'
OUT = p.WRIST/'compound'
POLICY = p.WRIST/'policy.py'
PLAN = '4b08eb8c6ef9b05d051e983c281dbd2fb5a061335ac548a3d62a1ed25c66a841'
PIN = 'f6e6464eb3730bf1086252ebc736fddfdda9b37aa725dd2d2b900d9f6c88a7e9'
TASKS = ('earbuds','shoves')
COUNT = 1000


def method(running=False):
    """Build the outcome-independent declaration using the registered source checks."""
    base = p.plan(False,running)
    check(digest(encode(base)) == PLAN and (p.WRIST/'pairs.json').read_bytes() == encode(base)
          and base['policies']['wrist']['sha256'] == PIN,
          'Changed paired method')
    return dict(schema='five-wrist-compound-v1',primary=False,shifted=True,
                source_plan_sha256=PLAN,registration_sha256=p.REG4,controller=base['policies']['wrist'],
                tasks=list(TASKS),per_task=COUNT,reference='archived wrist, calibration only',
                extra=dict(earbuds='cue.paint(shell)',shoves='transfer.widen'),
                camera=base['intervention'],retain='first or either failed',
                target='more than 99% observed passes in each task',
                script_sha256=digest(Path(__file__).read_bytes()),
                instructions_sha256=digest((HERE/'COMPOUND.md').read_bytes()))


def history(row):
    """Preserve the sign of zero in the raw motion packets. Compare reads by request ordinal."""
    moves,views = [],[]
    for _,kind,*args in row['events']:
        if kind == 'M':
            moves.append(p.cue.MOVE.pack(*args))
        else:
            views.append(args[0])
    return dict(moves=moves,views=views)


def first_change(a,b):
    for j,(x,y) in enumerate(zip(a,b)):
        if x != y:
            return j
    return None if len(a) == len(b) else min(len(a),len(b))


def compare(ref,row):
    old = ref['wrist']
    a,b = ref['history'],history(row)
    visible = bool(a['views'] and b['views'])
    command = first_change(a['moves'],b['moves'])
    check((command is None) == (old['action_sha256'] == row['action_sha256']), 'Command comparison differs')
    return dict(reference_ok=old['ok'],reference_views=len(a['views']),reference_moves=len(a['moves']),
                reference_action_sha256=old['action_sha256'],reference_rgb_sha256=old['rgb_sha256'],
                first_command_change=command,views_comparable=visible,
                first_shown_change=first_change(a['views'],b['views']) if visible else None)


def source(expected,plan_pin,running):
    fixed = method(running)
    stamp = digest(encode(fixed))
    check(not plan_pin or stamp == plan_pin,'Different method')
    check(p.HEX.fullmatch(expected) and (PRIOR/'SHA256SUMS').is_file(),'Supply the sealed source and its digest')
    # Recheck the entire prior archive before using either ordered subset.
    report = p.report(PRIOR,expected=expected)
    plan = dict(method=fixed,method_sha256=stamp,source_summary_sha256=expected,
                source_manifest_sha256=digest((PRIOR/'SHA256SUMS').read_bytes()))
    rows = {}
    for task in TASKS:
        data = retry((PRIOR/(task+'.jsonl.gz')).read_bytes)
        check(digest(data) == report['tasks'][task]['gzip_sha256'],'Source changed while reading')
        rows[task] = []
        for line in gzip.decompress(data).splitlines():
            pair = json.loads(line)
            r = pair['wrist']
            prior = history(r)
            del r['events']  # Preserve packed commands and displayed view hashes instead of full event objects.
            rows[task].append(dict(seed=pair['seed'],index=pair['index'],task=task,
                                   pair_sha256=pair['pair_sha256'],opening=pair['opening'],
                                   affine=pair['affine'],wrist=r,history=prior))
        check(len(rows[task]) == COUNT,'Incomplete source')
    return plan,rows


def intervene(task,m,d,judge):
    if task == 'earbuds':
        change = dict(original_rgba=digest(m.geom_rgba.tobytes()),shell_rgba=p.cue.paint(m,'shell'))
    else:
        check(task == 'shoves','Unexpected intervention')
        change = dict(planned=transfer.widen(judge))
    return change,p.state(m,d,judge)


def changed(a,b):
    return {key:int(np.count_nonzero(np.any(u != v,axis=2))) for key,u,v in zip(('raw','shown'),a,b)}


def episode(task,i,seed,worker,camera):
    """The simulator is given an assignment only. It never reads a prior outcome."""
    warp,affine = p.transform(seed)
    events,images = [],[]
    prior = effect = start = audit = audit_error = refused = None
    trail = p.stressors.Timeline(None)

    class Logged(bench.Experiment):
        def see(self):
            nonlocal refused
            try:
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
    try:
        game = Logged(task,True,seed,camera,observer=trail)
        m,d,judge = game.m,game.d,game.judge
        prior = p.state(m,d,judge)
        try:
            # Diagnostic only. No replayed image or task metadata enters see().
            image = camera(m,d).copy()
            audit = image,warp(image)
        except Exception as exc:
            audit_error = p.failure(exc)
        check(prior == p.state(m,d,judge),'Diagnostic view changed state')
        effect,start = intervene(task,m,d,judge)
        trail(m,d)
        row = json.loads(json.dumps(game.run(worker),allow_nan=False,default=lambda x:x.item()))
    except Exception as exc:
        row = p.failed(task,seed,worker,p.failure(exc))
    row.update(index=i,events=events,refused=refused,frames=trail.count,frames_sha256=trail.sha.hexdigest(),
               state_sha256=digest(encode(start)) if start else None)
    row['row_sha256'] = digest(encode(row))

    def photo(data):
        return dict(raw=digest(data[0]),shown=digest(data[1])) if data else None

    info = dict(affine=affine,before=prior,intervention=effect,after=start,
                audit=photo(audit),audit_error=audit_error,opening=photo(images[0]) if images else None,
                pixels_changed=changed(audit,images[0]) if audit and images else None,combined=row)
    return info,audit,images


def attach(info,ref,stamp):
    doc = dict(**info,protocol_sha256=stamp,source_pair_sha256=ref['pair_sha256'],
               source_row_sha256=ref['wrist']['row_sha256'],comparison=compare(ref,info['combined']))
    return dict(doc,record_sha256=digest(encode(doc)))


def retain(doc,ref):
    return ref['index'] == 0 or not (ref['wrist']['ok'] and doc['combined']['ok'])


def archive_name(task,i):
    return f'captures/{task}-{i:04}.zip'


def photos(doc,ref):
    if retain(doc,ref):
        if doc['audit']:
            yield 'audit',None
        for j in range(doc['combined']['views']):
            yield f'{j:02}',j


def store(doc,ref,audit,images):
    buf = BytesIO()
    with ZipFile(buf,'w') as z:
        p.cue.put(z,'record.json',encode(doc))
        for name,j in photos(doc,ref):
            for k,image in zip(('raw','shown'),audit if j is None else images[j]):
                out = BytesIO()
                p.Image.fromarray(image).save(out,format='PNG',compress_level=3)
                p.cue.put(z,name+'-'+k+'.png',out.getvalue())
    return buf.getvalue()


def validate(doc,ref,stamp,policy,states=False):
    p.fingerprint(doc,'record_sha256')
    task,i,seed = ref['task'],ref['index'],ref['seed']
    row = doc['combined']
    p.check_row(row,task+'-ood',i,seed,policy)
    check(doc['protocol_sha256'] == stamp and doc['source_pair_sha256'] == ref['pair_sha256'] and
          doc['source_row_sha256'] == ref['wrist']['row_sha256'],'Source or protocol changed')
    check(encode(doc['comparison']) == encode(compare(ref,row)),'Changed comparison')
    warp,affine = p.transform(seed)
    check(encode(doc['affine']) == encode(ref['affine']) == encode(affine),'Mismatched calibration')
    check(type(row['frames']) is int and row['frames'] >= 0 and p.HEX.fullmatch(row['frames_sha256']),
          'Missing pose information')
    opening = doc['opening']
    check(bool(opening) == bool(row['views']),'Missing opening')
    p.timeline(row,opening)
    before,after,effect = doc['before'],doc['after'],doc['intervention']
    if after is None:
        check(row['error'] and not row['events'] and row['seconds'] is None and row['state_sha256'] is None,
              'Missing initial state')
    else:
        check(before and row['state_sha256'] == digest(encode(after)) and
              before['pending'] == p.expected_pulses(task,seed),'Different initial state or impulses')
        if task == 'earbuds':
            check(all(p.HEX.fullmatch(effect[k]) for k in ('original_rgba','shell_rgba')) and
                  effect['original_rgba'] != effect['shell_rgba'] and
                  before['scene_sha256'] != after['scene_sha256'] and
                  dict(before,scene_sha256=after['scene_sha256']) == after,'Wrong paint change')
        else:
            planned = effect['planned']
            check(dict(before,pending=planned) == after and np.shape(planned) == (2,4) and
                  np.allclose(planned,list(transfer.expected_pulses(seed)),atol=1e-12,rtol=0),
                  'Wrong push plan')
        if states:
            m,d,judge = bench.world(task,True,seed)
            check(p.state(m,d,judge) == before and intervene(task,m,d,judge) == (effect,after),
                  'Cannot reproduce setup and intervention')
    audit,change = doc['audit'],doc['pixels_changed']
    check(before is None or bool(audit) != bool(doc['audit_error']),'Missing diagnostic status')
    if audit and opening:
        for k in ('raw','shown'):
            check(type(change[k]) is int and 0 <= change[k] <= bench.H*bench.W and
                  (change[k] == 0) == (opening[k] == audit[k]), 'Inconsistent pixel count')
    else:
        check(change is None,'No view to compare')
    return warp


def captured(data,doc,ref,warp,worker=None):
    row = doc['combined']
    samples = p.timeline(row,doc['opening'])
    audit,images = None,[]
    with ZipFile(BytesIO(data)) as z:
        names = ['record.json']
        check(z.read('record.json') == encode(doc),'Capture and row differ')
        for name,j in photos(doc,ref):
            names.extend([name+'-raw.png',name+'-shown.png'])
            raw,shown = (p.read_png(z,n) for n in names[-2:])
            check(np.array_equal(shown,warp(raw)),'Invalid calibration image')
            if j is None:
                audit = raw,shown
                check(doc['audit'] == dict(raw=digest(raw),shown=digest(shown)),'Changed audit image')
            else:
                check(samples[j] == (digest(shown),digest(raw)),'Changed image')
                if j == 0 and audit:
                    check(changed(audit,(raw,shown)) == doc['pixels_changed'],'Changed pixel count')
                images.append(shown)
        check(z.namelist() == names,'Missing or unexpected capture')
    rgb,trace = sha256(),sha256()
    frames = iter(images)
    for _,kind,*args in row['events']:
        if kind == 'S':
            image = next(frames)
            rgb.update(image)
            trace.update(p.HEADER)
            trace.update(image)
        else:
            trace.update(b'M'+p.cue.MOVE.pack(*args))
    check(rgb.hexdigest() == row['rgb_sha256'] and trace.hexdigest() == row['trace_sha256'],
          'Incomplete RGB or trace')
    return worker is None or p.stressors.repeat(worker,images,row)


def tally(task,refs,docs):
    """All outcomes enter the table. A missing image is distinct from an equal image."""
    rows = []
    gains,losses,neither = [],[],[]
    metrics = {}
    def observe(name,i,a,b):
        stats = metrics.setdefault(name,dict(same=0,changed=0,unavailable_indices=[]))
        if a is None or b is None:
            stats['unavailable_indices'].append(i)
        else:
            stats['same' if a == b else 'changed'] += 1
    for i,(ref,doc) in enumerate(zip(refs,docs,strict=True)):
        a,b = ref['wrist'],doc['combined']
        rows.append(dict(reference=a,combined=b))
        if a['ok'] != b['ok']:
            (gains if b['ok'] else losses).append(i)
        elif not a['ok']:
            neither.append(i)
        observe('settled_setup',i,ref['opening'].get('state'),doc['before'])
        old = ref['opening'] if a['views'] else {}
        diag = doc['audit'] or {}
        new = doc['opening'] or {}
        for k in ('raw','shown'):
            observe('archived_to_audit_'+k,i,old.get(k),diag.get(k))
            observe('audit_to_new_'+k,i,diag.get(k),new.get(k))
            observe('archived_to_new_'+k,i,old.get(k),new.get(k))
        observe('rgb_stream',i,*[x['rgb_sha256'] if x['views'] else None for x in (a,b)])
        observe('actions',i,a['action_sha256'],b['action_sha256'])
        if task == 'shoves':
            observe('observed_pushes',i,a['score'].get('pushes'),b['score'].get('pushes'))
    result = dict(n=len(rows),reference=p.counts(rows,'reference',False),
                  combined=p.counts(rows,'combined',False),comparisons=metrics,
                  both=len(rows)-len(gains)-len(losses)-len(neither),neither=len(neither),
                  gains=len(gains),losses=len(losses),net=len(gains)-len(losses),
                  gain_indices=gains,loss_indices=losses,neither_indices=neither)
    if task == 'shoves':
        result['two_pushes_observed'] = {
            k:sum(len(r[k]['score'].get('pushes',[])) == 2 for r in rows) for k in ('reference','combined')}
    return result


def checkpoint(path,ref,stamp,policy):
    data = existing(path)
    if data is None:
        return None
    with ZipFile(BytesIO(data)) as z:
        line = z.read('record.json')
        doc = json.loads(line)
        check(line == encode(doc) and z.testzip() is None,'Corrupt checkpoint')
        expected = ['record.json']+[name+'-'+k+'.png' for name,_ in photos(doc,ref) for k in ('raw','shown')]
        check(z.namelist() == expected,'Unexpected checkpoint members')
    validate(doc,ref,stamp,policy)
    if not path.exists():
        preserve(path,data)
    return doc,data


def isolated():
    worker = Worker(POLICY,expected_sha256=PIN,timeout=30)
    check(not worker.in_process,'Isolated worker required')
    return worker


def init(plan):
    global worker,camera,protocol
    signal.signal(signal.SIGINT,signal.SIG_IGN)
    check(method(True) == plan['method'],'Runner changed')
    protocol = digest(encode(plan))
    camera = bench.Camera()
    Finalize(None,camera.close,exitpriority=1)
    worker = isolated()
    Finalize(None,worker.close,exitpriority=2)


def single(path,ref):
    info,audit,images = episode(ref['task'],ref['index'],ref['seed'],worker,camera)
    doc = attach(info,ref,protocol)
    preserve(path,store(doc,ref,audit,images))


def run(work,plan,source_rows,jobs):
    preserve(work/'protocol.json',encode(plan))
    stamp,policy = digest(encode(plan)),plan['method']['controller']['sha256']
    todo = []
    for task in TASKS:
        for ref in source_rows[task]:
            path = work/archive_name(task,ref['index'])
            if checkpoint(path,ref,stamp,policy) is None:
                # History is only used after episode() returns, for comparing and
                # saving the result. It never crosses the worker pipe.
                meta = {k:ref[k] for k in ('seed','index','task','pair_sha256','history')}
                meta['wrist'] = {k:ref['wrist'][k] for k in ('row_sha256','ok','rgb_sha256','action_sha256')}
                todo.append((path,meta))
    goal = len(TASKS)*COUNT
    done = prior = goal-len(todo)
    print('Checked',prior,'of',goal,'existing trials',flush=True)
    if not todo:
        return
    stop = False
    def drain(*_):
        nonlocal stop
        stop = True
    old = signal.signal(signal.SIGINT,drain)
    start = time.monotonic()
    try:
        with ProcessPoolExecutor(max_workers=jobs,mp_context=mp.get_context('spawn'),
                                 initializer=init,initargs=(plan,)) as pool:
            queue,active = iter(todo),set()
            while True:
                while not stop and len(active) < jobs:
                    item = next(queue,None)
                    if not item:
                        break
                    active.add(pool.submit(single,*item))
                if not active:
                    break
                ready,active = wait(active,timeout=.5,return_when=FIRST_COMPLETED)
                for job in ready:
                    job.result()
                    done += 1
                    if done % 20 == 0 or done == goal or stop:
                        rate = (done-prior)/(time.monotonic()-start)
                        print(f'Saved {done}/{goal} at {rate:.2f} trials/s',flush=True)
    finally:
        signal.signal(signal.SIGINT,old)
    if done != goal:
        print('Paused. Repeat the same command to resume.')


def archive(work,out,plan,source_rows):
    stamp,policy = digest(encode(plan)),plan['method']['controller']['sha256']
    check((work/'protocol.json').read_bytes() == encode(plan),'Different checkpoints')
    check(work.resolve() != out.resolve(),'Choose a separate archive directory')
    (out/'captures').mkdir(parents=True,exist_ok=True)
    preserve(out/'protocol.json',encode(plan))
    for task in TASKS:
        lines = []
        for ref in source_rows[task]:
            name = archive_name(task,ref['index'])
            saved = checkpoint(work/name,ref,stamp,policy)
            check(saved is not None,'Missing '+name+'. Resume before scoring.')
            doc,data = saved
            lines.append(encode(doc))
            if retain(doc,ref):
                preserve(out/name,data)
        preserve(out/(task+'.jsonl.gz'),p.compress(b''.join(lines)))
    return report(out,plan,source_rows,write=True)


def report(out,plan,source_rows,*,write=False,expected=None,pixels=False,states=False):
    stamp,policy = digest(encode(plan)),plan['method']['controller']['sha256']
    read = lambda name: retry((out/name).read_bytes)
    check(read('protocol.json') == encode(plan),'Different comparison protocol')
    if expected:
        check(digest(read('summary.json')) == expected,'Unexpected summary')
    hashes,tasks,disagreements = {'protocol.json':stamp},{},[]
    with ExitStack() as stack:
        agent = stack.enter_context(isolated()) if pixels else None
        for task in TASKS:
            name = task+'.jsonl.gz'
            blob = read(name)
            hashes[name] = digest(blob)
            payload = gzip.decompress(blob)
            lines = payload.splitlines(keepends=True)
            check(len(lines) == len(source_rows[task]) == COUNT,'Wrong number of starts')
            docs,captures = [],{}
            for ref,line in zip(source_rows[task],lines,strict=True):
                doc = json.loads(line)
                check(line == encode(doc),'Invalid record encoding')
                warp = validate(doc,ref,stamp,policy,states)
                if retain(doc,ref):
                    key = archive_name(task,ref['index'])
                    raw = read(key)
                    if not captured(raw,doc,ref,warp,agent):
                        disagreements.append(key)
                    hashes[key] = captures[key] = digest(raw)
                docs.append(doc)
            tasks[task] = dict(**tally(task,source_rows[task],docs),captures=captures,
                               gzip_sha256=hashes[name],rows_sha256=digest(payload))
            del docs,lines,payload
    result = dict(schema=plan['method']['schema'],primary=False,shifted=True,protocol_sha256=stamp,
                  policy_sha256=policy,source_summary_sha256=plan['source_summary_sha256'],tasks=tasks,
                  added_episodes=len(TASKS)*COUNT,all_above_99=all(t['combined']['above_99'] for t in tasks.values()))
    data = encode(result)
    hashes['summary.json'] = digest(data)
    manifest = ''.join(h+'  '+name+'\n' for name,h in sorted(hashes.items())).encode('ascii')
    if write:
        preserve(out/'summary.json',data)
        preserve(out/'SHA256SUMS',manifest)
    check(read('summary.json') == data and read('SHA256SUMS') == manifest,'Changed table, totals or manifest')
    for folder in (out,out/'captures'):
        names = {Path(k).name for k in hashes if (out/k).parent == folder}
        if folder == out:
            names.update({'captures','SHA256SUMS'})
        check({path.name for path in folder.iterdir()} == names and not any(x.is_symlink() for x in folder.iterdir()),
              'Wrong archive inventory')
    for task,t in tasks.items():
        print(task,'reference',t['reference']['success'],'combined',t['combined']['success'],'of',t['n'],
              'gains',t['gains'],'losses',t['losses'],'setup differences',t['comparisons']['settled_setup']['changed'])
    print('Supplementary summary SHA-256',hashes['summary.json'])
    print('Manifest SHA-256',digest(manifest))
    check(not disagreements,'Different saved-pixel replays '+str(disagreements))
    return result


def replay(out,plan,refs,expected,task,index):
    check(0 <= index < COUNT,'Index outside task')
    report(out,plan,refs,expected=expected)
    old = gzip.decompress((out/(task+'.jsonl.gz')).read_bytes()).splitlines(keepends=True)[index]
    ref = refs[task][index]
    with closing(bench.Camera()) as sensor,isolated() as agent:
        info,_,_ = episode(task,index,ref['seed'],agent,sensor)
        doc = attach(info,ref,digest(encode(plan)))
    fields = sorted(k for k,v in json.loads(old).items() if encode(doc[k]) != encode(v))
    print('Native reproduction',task,index,'changed fields',fields)
    check(encode(doc) == old,'Reproduction differs. Keep the original record.')


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    modes = ap.add_subparsers(dest='command',required=True)
    modes.add_parser('plan')
    cmd = {k:modes.add_parser(k) for k in ('run','score','verify','replay')}
    for name,parser in cmd.items():
        parser.add_argument('--expect-plan')
        parser.add_argument('--expect-source',required=True)
        if name != 'run':
            parser.add_argument('--out',type=Path,default=OUT)
        if name in ('run','score'):
            parser.add_argument('--work',type=Path,required=True)
        else:
            parser.add_argument('--expect-summary')
    cmd['run'].add_argument('--jobs',type=int,choices=(1,2,3),default=1)
    cmd['verify'].add_argument('--pixels',action='store_true')
    cmd['verify'].add_argument('--states',action='store_true')
    cmd['replay'].add_argument('--task',choices=TASKS,required=True)
    cmd['replay'].add_argument('--index',type=int,required=True)
    a = ap.parse_args()
    if a.command == 'plan':
        fixed = method()
        print(encode(fixed).decode(),end='')
        print('Method SHA-256',digest(encode(fixed)))
        return
    plan,rows = source(a.expect_source,a.expect_plan,a.command != 'verify' or a.pixels or a.states)
    for path in [getattr(a,'work',None),getattr(a,'out',None)]:
        if path is not None:
            check(not path.resolve().is_relative_to(PRIOR.resolve()),'Protected source archive')
    if a.command in ('run','score'):
        check(not (a.work/'summary.json').exists(),'Do not use a sealed archive as workspace')
        (a.work/'captures').mkdir(parents=True,exist_ok=True)
        with p.exclusive(a.work):
            if a.command == 'run':
                run(a.work,plan,rows,a.jobs)
            else:
                archive(a.work,a.out,plan,rows)
    elif a.command == 'verify':
        report(a.out,plan,rows,expected=a.expect_summary,pixels=a.pixels,states=a.states)
    else:
        replay(a.out,plan,rows,a.expect_summary,a.task,a.index)


if __name__ == '__main__':
    main()
