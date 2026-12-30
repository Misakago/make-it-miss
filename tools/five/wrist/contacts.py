"""All 50,000 starts, re-rendered once for an independent contact check.

Run only after the fourth primary seal. See five/wrist/CONTACTS.md.
    python -B tools/five/wrist/contacts.py run --jobs 5 --pulse HEX
    python -B tools/five/wrist/contacts.py verify --pulse HEX --expect-summary HEX
    python -B tools/five/wrist/contacts.py simulate --pulse HEX --step 500

The simulate command uses the saved motor bytes alone to check the physics.
It cannot recover a policy input. It renders nothing and runs no controller.
"""
import argparse
import base64
from concurrent.futures import FIRST_COMPLETED, ProcessPoolExecutor, wait
import gzip
import json
import math
import multiprocessing as mp
from multiprocessing.util import Finalize
from pathlib import Path
import signal
import statistics
import sys
import time

sys.dont_write_bytecode = True
from contact_monitor import Instrumented, COMMAND, NAMES, TOOLS, bench
from freeze import check, digest, encode, protocol, derive, N
from isolated import Worker
from evaluate import exclusive
from verify import check_row, compress
from frontier.pulses import preserve, existing, normalize, validate_event
from pulse_audit import totals

FIVE = bench.ROOT
POLICY = FIVE/'wrist/policy.py'
TARGET = 'f6e6464eb3730bf1086252ebc736fddfdda9b37aa725dd2d2b900d9f6c88a7e9'
REG = 'aeb2e4aff3afc95486c6d36cd2d9c713f5dbb3d41050166ea927d8520ac1761a'
SOURCE = FIVE/'wrist/evidence'
WORK = FIVE/'runs/wrist-contacts'
OUT = FIVE/'analysis/contacts'
PINS = {
    'five/wrist/CONTACTS.md':'6dcf5165e0fdfb62a2dd57b00a732b8ad2e5825e4d5e24ef6e23a76b0068c636',
    'tools/five/pulse_audit.py':'a07413bdcef416a9919747378c83a4bd4127c2b3c3e1395f0626795e705e85cc',
    'tools/five/frontier/pulses.py':'11291921ac5ed149bba706bb82bbc15e2788dd527aec05cc5a4a82a87e6c453d',
    'tools/five/wrist/contact_monitor.py':'09729a5063e34619b70d081fd4c8d820caa85c5cbe079440c9dad9340e317657',
}


def pinned():
    for name,h in PINS.items():
        check(digest((FIVE.parent/name).read_bytes()) == h, 'Changed file '+name)
    raw = (POLICY.parent/'registration.json').read_bytes()
    check(digest(raw) == REG and digest(POLICY.read_bytes()) == TARGET, 'Registration mismatch')
    return json.loads(raw)


def inputs(pulse, run):
    reg = pinned()
    root = SOURCE/'primary'
    receipt = (SOURCE/'check.json').read_bytes()
    audit = json.loads(receipt)
    check(audit['schema']=='five-wrist-check-1' and audit['round']==reg['round']==6774356
          and audit['randomness']==pulse and audit['primary']['registration_sha256']==REG,
          'Wrong sealed draw')
    plan = protocol(N, None if run else reg['primary']['runtime'])
    plan['files']['policy.py'] = TARGET
    plan['policy_bytes'] = len(POLICY.read_bytes())
    check(encode(plan)==(root/'protocol.json').read_bytes()==encode(reg['primary'])
          and digest(encode(plan))==reg['primary_sha256'], 'Unexpected apparatus')
    ids = derive(pulse,N)
    origin = dict(source='drand',root=pulse,round=reg['round'],
                  protocol_sha256=reg['primary_sha256'],seeds_sha256=digest(encode(ids)))
    check((root/'seed.json').read_bytes()==encode(origin), 'Wrong assigned starts')
    raw = (root/'summary.json').read_bytes()
    src = json.loads(raw)
    check(audit['primary']['summary_sha256']==digest(raw) and src['policy_sha256']==TARGET
          and src['episodes']==50000 and src['seed_sha256']==digest(encode(origin))
          and list(ids)==plan['cells'], 'Different source summary')
    spec = dict(schema='five-contact-check-v1', primary=False, cells=list(ids), per_cell=N,
                policy_sha256=TARGET, registration_sha256=REG, randomness=pulse,
                check_sha256=digest(receipt), summary_sha256=digest(raw),
                script_sha256=digest(Path(__file__).read_bytes()), files=PINS)
    return spec, ids, src


def originals(cell, ids, src):
    info = src['cells'][cell]
    blob = (SOURCE/'primary'/(cell+'.jsonl.gz')).read_bytes()
    raw = gzip.decompress(blob)
    lines = raw.splitlines(keepends=True)
    check(digest(blob)==info['gzip_sha256'] and digest(raw)==info['rows_sha256']
          and len(lines)==len(ids)==info['n']==N, 'Source cell mismatch')
    rows = []
    for i,line in enumerate(lines):
        obj = json.loads(line)
        check(encode(obj)==line, 'Noncanonical row')
        check_row(obj,cell,i,ids[i],TARGET)
        rows.append(obj)
    check(sum(r['ok'] for r in rows)==info['success'], 'Source count mismatch')
    return rows


def measure(camera, worker, old):
    worker.last = None
    game = None
    try:
        game = Instrumented(old['task'],old['shifted'],old['seed'],camera)
        fresh = normalize(game.run(worker))
        measures = normalize(game.monitor.result())
    except Exception as exc:
        # No selecting a replacement in the event of a host-side failure.
        empty = digest(b'')
        trace = worker.last or dict(policy_sha256=TARGET,views=0,moves=0,rgb_sha256=empty,
                                    action_sha256=empty,trace_sha256=empty)
        fresh = dict(task=old['task'], shifted=old['shifted'], seed=old['seed'], **trace,
                     seconds=None, penetration_mm=None, arms_hit=None, warnings=None,
                     error='Host '+type(exc).__name__, ok=False, score=dict(ok=False))
        measures = None
    fresh['index'] = old['index']
    fresh['row_sha256'] = digest(encode(fresh))
    raw = bytes(game.commands) if game else b''
    row = dict(primary_row_sha256=old['row_sha256'],fresh=fresh,physical=measures,
               view_steps=game.view_steps if game else [],
               commands_b64=base64.b64encode(raw).decode('ascii'),
               changed=sorted(k for k in fresh if k!='row_sha256' and fresh[k]!=old[k]))
    row['audit_sha256'] = digest(encode(row))
    return row


def commands(row):
    raw = base64.b64decode(row['commands_b64'],validate=True)
    f = row['fresh']
    check(digest(raw)==f['action_sha256'] and len(raw)==COMMAND.size*f['moves']
          and base64.b64encode(raw).decode('ascii')==row['commands_b64'], 'Motor bytes mismatch')
    out = list(COMMAND.iter_unpack(raw))
    check(all(a[0] in (0,1) and all(map(math.isfinite,a)) for a in out),'Invalid command')
    return out


def validate(raw, cell, old):
    r = json.loads(raw)
    check(encode(r)==raw and r['audit_sha256']==digest(encode({k:v for k,v in r.items()
          if k!='audit_sha256'})), 'Contact record checksum')
    f = r['fresh']
    check_row(f,cell,old['index'],old['seed'],TARGET)
    check(set(f)==set(old) and r['primary_row_sha256']==old['row_sha256']
          and r['changed']==sorted(k for k in f if k!='row_sha256' and f[k]!=old[k]),
          'Rerun comparison mismatch')
    motor = commands(r)
    v = r['view_steps']
    check(len(v)==f['views'] and v==sorted(v) and all(type(n) is int and n>=0 for n in v),
          'Broken RGB clock')
    x = r['physical']
    if x is None:
        check(f['seconds'] is None and not f['ok'] and f['error'].startswith('Host '),
              'Missing measurements')
        return r
    n = x['steps']
    check(type(n) is int and n==round(500*(f['seconds']+bench.SETTLE)) and n>=300
          and (not v or v[-1]<=n-300),'Episode clock')
    if not f['error']:
        check(n==300+sum(max(1,round(a[6]/.002)) for a in motor),'Action clock')
    task = f['task']

    def interval(value):
        return type(value) is int and 0<=value<=2*(n-1) and value%2==0

    if task=='cube':
        check(interval(x['max_grip_ms']) and 0<=x['grip_intervals']<=n
              and all(x[k]>=0 and math.isfinite(x[k])
                      for k in ('uninterrupted_deg','end_peak_mm_s','end_peak_rad_s')),
              'Invalid cube measurement')
    else:
        check(set(x['lift_ms'])==set(NAMES[task]) and all(map(interval,x['lift_ms'].values())),
              'Invalid lift measurement')
    if task in ('pens','earbuds'):
        check(interval(x['end_support_ms']), 'Invalid floor contact')
    if task=='earbuds':
        check(type(x['lid_force_steps']) is int and 0<=x['lid_force_steps']<=n,
              'Invalid lid force count')
    if task=='shoves':
        for p in x['pulses']:
            validate_event(p)
        measured = [[p['letter'],p['on_s'],p['logged_mm'],p['duration_s']]
                    for p in x['pulses'] if p['log_s'] is not None]
        logged = [[a,b,c,e] for a,b,c,d,e in f['score']['pushes']]
        check(measured==logged and set(x['relift_ms'])=={a for a,b,c,e in logged}
              and all(map(interval,x['relift_ms'].values())), 'Invalid renewed hold')
    return r


def physics(row):
    """CPU-only check. No camera, policy or original actions are consulted."""
    f = row['fresh']
    check(f['error'] is None, 'Cannot infer interruption time from a failed command stream')
    g = Instrumented(f['task'],f['shifted'],f['seed'],None)
    for command in commands(row):
        g.move(*command)
    g.settle()
    check(encode(normalize(g.judge.score()))==encode(f['score']) and
          g.collision==f['arms_hit'] and round(g.deepest*1000,4)==f['penetration_mm']
          and int(sum(w.number for w in g.d.warning))==f['warnings'],
          'CPU judge discrepancy')
    check(encode(normalize(g.monitor.result()))==encode(row['physical']),
          'CPU contact discrepancy')


def distribution(values):
    a = sorted(values)
    if not a:
        return None
    return dict(n=len(a), minimum=a[0], median=statistics.median(a), maximum=a[-1])


def stats(rows):
    task = rows[0]['fresh']['task']
    data = [r['physical'] for r in rows if r['physical'] is not None]
    report = dict(n=len(rows),missing_measurements=len(rows)-len(data),
                  errors=sum(r['fresh']['error'] is not None for r in rows),
                  successes=sum(r['fresh']['ok'] for r in rows),
                  physics_steps=sum(x['steps'] for x in data),
                  motors=sum(r['fresh']['moves'] for r in rows),
                  identical_fields={k:sum(k not in r['changed'] for r in rows) for k in
                                    ('ok','score','action_sha256','rgb_sha256','trace_sha256')},
                  changed_outcomes=[r['fresh']['index'] for r in rows if 'ok' in r['changed']],
                  changed_commands=[r['fresh']['index'] for r in rows if 'action_sha256' in r['changed']],
                  failed=[r['fresh']['index'] for r in rows if not r['fresh']['ok']])
    if task=='cube':
        for name in ('uninterrupted_deg','max_grip_ms','grip_intervals','end_peak_mm_s','end_peak_rad_s'):
            report[name] = distribution(x[name] for x in data)
        report['continuous_70_deg'] = sum(x['uninterrupted_deg']>=70 for x in data)
    else:
        shortest = [min(x['lift_ms'].values()) for x in data]
        report['shortest_lift_ms'] = distribution(shortest)
        report['all_lifts_50_ms'] = sum(t>=50 for t in shortest)
    if task in ('pens','earbuds'):
        report['end_support_ms'] = distribution(x['end_support_ms'] for x in data)
        report['positive_end_interval'] = sum(x['end_support_ms']>0 for x in data)
    if task=='earbuds':
        report['lid_force_steps'] = distribution(x['lid_force_steps'] for x in data)
        report['lid_force'] = sum(x['lid_force_steps']>0 for x in data)
    if task=='shoves':
        lifts = [min(x['relift_ms'].values()) for x in data if len(x['relift_ms'])==2]
        report['shortest_relift_ms'] = distribution(lifts)
        report['both_relifts_50_ms'] = sum(t>=50 for t in lifts)
        audits = []
        for r in rows:
            events = (r['physical'] or {}).get('pulses',[])
            ok = r['fresh']['ok']
            audits.append(dict(pulses=events,archived_ok=(not ok if 'ok' in r['changed'] else ok),
                               replay_ok=ok,different_fields=r['changed'],
                               two_distinct=len(events)==2 and events[0]['letter']!=events[1]['letter']))
        report['pulses'] = totals(audits)
    return report


def initialize():
    global CAMERA, WORKER
    signal.signal(signal.SIGINT,signal.SIG_IGN)
    CAMERA = bench.Camera()
    Finalize(None,CAMERA.close,exitpriority=1)
    WORKER = Worker(POLICY,expected_sha256=TARGET)
    Finalize(None,WORKER.close,exitpriority=2)


def single(path, cell, old):
    raw = encode(measure(CAMERA,WORKER,old))
    preserve(path,raw)
    validate(raw,cell,old)


def populate(folder, cell, refs, pool, jobs, halted):
    folder.mkdir(parents=True,exist_ok=True)
    todo = []
    for old in refs:
        path = folder/('%04d.json' % old['index'])
        data = existing(path)
        if data is None:
            todo.append((path,cell,old))
        else:
            validate(data,cell,old)
            preserve(path,data)
    start = done = len(refs)-len(todo)
    print(cell,'verified',done,'prior rows',flush=True)
    remaining = iter(todo)
    active = set()
    clock = time.monotonic()
    while True:
        while len(active)<jobs and not halted():
            item = next(remaining,None)
            if item is None:
                break
            active.add(pool.submit(single,*item))
        if not active:
            break
        ready,active = wait(active,timeout=.5,return_when=FIRST_COMPLETED)
        for future in ready:
            future.result()
            done += 1
        if ready and (done%100<len(ready) or done==len(refs) or halted()):
            print(f'{cell} {done}/{len(refs)} {(done-start)/(time.monotonic()-clock):.2f} episodes/s',
                  flush=True)
    if done!=len(refs):
        raise SystemExit('Stopped after draining active trials. Run the same command to resume.')


def cell_report(out, cell, refs, work=None, step=None):
    dest = out/(cell+'.jsonl.gz')
    if work:
        raw = b''.join((work/cell/('%04d.json'%i)).read_bytes() for i in range(len(refs)))
        preserve(dest,compress(raw))
    blob = dest.read_bytes()
    raw = gzip.decompress(blob)
    lines = raw.splitlines(keepends=True)
    check(len(lines)==len(refs),'Missing contact rows')
    rows = [validate(line,cell,ref) for line,ref in zip(lines,refs)]
    value = dict(rows_sha256=digest(raw),gzip_sha256=digest(blob),
                 primary_successes=sum(old['ok'] for old in refs), stats=stats(rows))
    if step:
        selected = skipped = 0
        for i,r in enumerate(rows):
            if i%step==0 or not refs[i]['ok'] or not r['fresh']['ok'] or 'action_sha256' in r['changed']:
                if r['fresh']['error'] is not None:
                    skipped += 1
                    continue
                try:
                    physics(r)
                except Exception as exc:
                    raise ValueError(f'Physics mismatch at {cell} row {i}') from exc
                selected += 1
        print(cell,'CPU physics matches',selected,'unreplayable errors',skipped,flush=True)
    return value


def finish(plan,cells,out,write):
    summary = dict(plan=plan, cells=cells, episodes=sum(v['stats']['n'] for v in cells.values()),
                   scope='Independent, read-only monitoring of new closed-loop simulations.')
    raw = encode(summary)
    path = out/'summary.json'
    if write:
        preserve(path,raw)
    check(path.read_bytes()==raw, 'Different contact summary')
    print('Verified',summary['episodes'],'measurements. Summary SHA-256',digest(raw))


def run(args,plan,ids,src):
    args.work.mkdir(parents=True,exist_ok=True)
    args.out.mkdir(parents=True,exist_ok=True)
    stop = False
    def drain(*_):
        nonlocal stop
        stop = True
    with exclusive(args.work):
        preserve(args.work/'plan.json',encode(plan))
        cells = {}
        prior = signal.signal(signal.SIGINT,drain)
        try:
            with ProcessPoolExecutor(max_workers=args.jobs,initializer=initialize,
                                     mp_context=mp.get_context('spawn')) as pool:
                for cell,seeds in ids.items():
                    refs = originals(cell,seeds,src)
                    populate(args.work/cell,cell,refs,pool,args.jobs,lambda:stop)
                    cells[cell] = cell_report(args.out,cell,refs,args.work)
                    if stop:
                        raise SystemExit('Stopped between cells. Re-run to resume.')
        finally:
            signal.signal(signal.SIGINT,prior)
        finish(plan,cells,args.out,True)


def main():
    p = argparse.ArgumentParser(description=__doc__,formatter_class=argparse.RawDescriptionHelpFormatter)
    modes = p.add_subparsers(dest='mode',required=True)
    make = modes.add_parser('run')
    make.add_argument('--jobs',type=int,default=5)
    make.add_argument('--work',type=Path,default=WORK)
    verify = modes.add_parser('verify')
    simulate = modes.add_parser('simulate')
    simulate.add_argument('--step',type=int,default=500)
    for sub in (make,verify,simulate):
        sub.add_argument('--out',type=Path,default=OUT)
        sub.add_argument('--pulse',required=True)
        if sub!=make:
            sub.add_argument('--expect-summary')
    args = p.parse_args()
    write = args.mode=='run'
    plan,ids,src = inputs(args.pulse,write)
    if write:
        check(args.jobs>0,'Expected a positive job count')
        return run(args,plan,ids,src)
    if args.expect_summary:
        check(digest((args.out/'summary.json').read_bytes())==args.expect_summary,
              'Unexpected contact report')
    step = getattr(args,'step',None)
    if args.mode=='simulate':
        check(0<step<=N,'Step outside 1..5000')
    cells = {k:cell_report(args.out,k,originals(k,v,src),step=step) for k,v in ids.items()}
    finish(plan,cells,args.out,False)


if __name__=='__main__':
    main()
