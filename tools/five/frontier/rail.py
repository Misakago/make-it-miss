"""Post-hoc 2 x 2 visual reference check on the third camera study's known starts.

    python -B tools/five/frontier/rail.py run
    python -B tools/five/frontier/rail.py verify [--expect-summary SHA256]

See RAIL.md. A fresh closed-loop experiment, outside all registered scores.
"""
import argparse
from contextlib import closing, redirect_stdout
from copy import copy
import gzip
from io import BytesIO, StringIO
import json
import math
from pathlib import Path
import signal
import sys
from zipfile import ZipFile, ZipInfo

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent), str(HERE.parent/'repair')]
import cv2
import numpy as np
from PIL import Image
import pulses
from pulses import FIVE, TARGET, POLICY, bench, layouts, existing, preserve
import capture_once
import stress
from evaluate import exclusive
from freeze import check, digest, encode, protocol, N
from isolated import Worker
from verify import check_row, compress

cv2.setNumThreads(1)
cv2.ocl.setUseOpenCL(False)
stress.np, stress.cv2 = np, cv2
TASKS = ('letters', 'shoves')
MODES = ('native', 'calibration')
CONDITIONS = ('native', 'native_hidden', 'calibration', 'calibration_hidden')
MEMBERS = ('state.json', *(k+'.png' for k in CONDITIONS))
OUT, WORK = FIVE/'analysis/rail', FIVE/'runs/frontier-rail'
CAPTURE = '0442df3881e2d82a3fbe617d96d8c8c13cafe00a1b9b86ffe537383b8fc9a692'


def inputs(running):
    primary, _, _, primary_hash = layouts.inputs('frontier')
    root = primary.parent/'stress'
    camera = json.loads((root.parent/'check.json').read_bytes())['camera']
    reg = json.loads((POLICY.parent/'registration.json').read_bytes())
    check(digest((POLICY.parent/'registration.json').read_bytes()) == pulses.REG and
          digest(Path(capture_once.__file__).read_bytes()) == CAPTURE and
          digest(POLICY.read_bytes()) == TARGET, 'Study inputs changed')
    p = reg['paired']
    if running:
        base = protocol(N)
        base['files']['policy.py'] = TARGET
        base['policy_bytes'] = 4740
        check(base == p['main'], 'Wrong runtime')
    check((root/'protocol.json').read_bytes() == encode(p) and p['per_task'] == 64 and
          p['tasks'] == list(stress.TASKS) and p['shifted'] and not p['pilot'], 'Camera protocol')
    ids = stress.schedule(layouts.PINS['frontier'][1],p['tasks'],64)
    receipt = dict(root=layouts.PINS['frontier'][1], protocol_sha256=reg['paired_sha256'],
                   seeds_sha256=digest(encode(ids)))
    check((root/'seed.json').read_bytes() == encode(receipt) and
          camera['photos_sha256'] == digest((root/'openings.json').read_bytes()) and
          camera['summary_sha256'] == digest((root/'summary.json').read_bytes()), 'Camera seal')
    with redirect_stdout(StringIO()):
        entries = capture_once.read(root,ids)
        capture_once.verify(root,p,ids,entries)
    refs = []
    for task in TASKS:
        with gzip.open(root/(task+'.jsonl.gz'),'rb') as stream:
            for i, seed in enumerate(ids[task]):
                rows = {k:json.loads(next(stream)) for k in p['order']}
                refs.append(dict(task=task, index=i, seed=seed, photo=entries[task,i],
                                 **{k:rows[k] for k in MODES}))
    plan = dict(schema='five-rail-v1', post_hoc=True, primary=False, fresh_draw=False,
                registration_sha256=pulses.REG, policy_sha256=TARGET,
                primary_summary_sha256=primary_hash, camera_summary_sha256=camera['summary_sha256'],
                photos_sha256=camera['photos_sha256'], script_sha256=digest(Path(__file__).read_bytes()),
                conditions=list(CONDITIONS), tasks=list(TASKS), per_task=64)
    return plan, refs, root/'openings.zip'


def order(i):
    k = i % 4
    return list(CONDITIONS[k:]+CONDITIONS[:k])


def transform(mode, seed, first):
    details = {}
    fn = stress.frame_filter(mode,seed,first,None,details)
    return fn, details


def projection(seed):
    """Reconstruct the nominal rail projection from the original hardware stream."""
    b = np.random.default_rng(np.random.SeedSequence(seed).spawn(3)[1])
    b.uniform(.83,1.10)
    dx,dy = b.uniform(-.00035,.00035,2)
    b.uniform(.89,1.05)
    b.uniform(.75,1.15)
    a = math.radians(b.uniform(-.14,.14))
    c,s = math.cos(a),math.sin(a)
    x,y = -dx,-.103-dy
    return [519.5+2000*(c*x+s*y), 383.5-2000*(-s*x+c*y), a]


def support(seed, mode):
    # Rectangle/pixel-square intersection by the four separating axes.
    # Units: pixel centres. Projected half dimensions: 296 and 0.9 pixels.
    u,v,a = projection(seed)
    c,s = math.cos(a),math.sin(a)
    y,x = np.ogrid[:768,:1040]
    x,y = x-u,y-v
    pad = .5*(abs(c)+abs(s))+1e-7
    region = ((abs(c*x+s*y) <= 296+pad) & (abs(-s*x+c*y) <= .9+pad) &
              (abs(x) <= 296*abs(c)+.9*abs(s)+.5000001) &
              (abs(y) <= 296*abs(s)+.9*abs(c)+.5000001))
    # A positive bilinear weight from any covered input pixel can affect
    # the calibrated output. Never use this mask to alter a camera image.
    mask = region.astype(np.float32)
    return transform(mode,seed,mask)[0](mask) > 0


def compare(a, b, mask=None):
    diff = np.abs(a.astype(np.int16)-b).max(axis=2)
    y,x = np.nonzero(diff)
    box = [int(x.min()),int(y.min()),int(x.max()),int(y.max())] if len(x) else None
    result = dict(changed=len(x), over_one=int((diff>1).sum()), max_delta=int(diff.max()), xyxy=box)
    if mask is not None:
        outside = diff[~mask]
        result.update(support_pixels=int(mask.sum()), outside=int(np.count_nonzero(outside)),
                      outside_over_one=int((outside>1).sum()), outside_max=int(outside.max(initial=0)),
                      strict=bool(len(x) and not outside.any()))
    return result


class View:
    """Only the model passed to mjv_updateScene has a hidden visibility group."""
    def __init__(self, camera, model, hidden):
        import mujoco as mj
        line = model.geom('line').id
        check(model.geom_contype[line] == model.geom_conaffinity[line] == 0 and
              not model.geom_group.any(), 'Expected only default group and non-colliding rail')
        self.model = model
        self.visual = copy(model) if hidden else model
        if hidden:
            check(not np.shares_memory(self.visual.geom_group, model.geom_group), 'Shared group array')
            self.visual.geom_group[line] = 5
        self.objtype = int(mj.mjtObj.mjOBJ_GEOM)
        self.expected = set(range(model.ngeom)) - ({line} if hidden else set())
        self.camera = camera

    def __call__(self,m,d):
        check(m is self.model and not m.geom_group.any(), 'Changed live model')
        camera = self.camera
        old = int(camera.options.geomgroup[5])
        try:
            camera.options.geomgroup[5] = 0
            rgb = camera(self.visual,d)
            scene = camera.engine.scene
            actual = {g.objid for g in scene.geoms[:scene.ngeom] if g.objtype == self.objtype}
            check(actual == self.expected, 'Wrong geometry list in native renderer')
            return rgb
        finally:
            camera.options.geomgroup[5] = old


def state(m, d, ref):
    import mujoco as mj
    key = capture_once.scene_key(m,d)
    check(key == ref['photo']['scene'] and abs(d.time-.12) < 1e-10, 'Different opening scene')
    line = m.geom('line').id
    delta = d.geom_xpos[line]-d.cam_xpos[0]
    frame = d.cam_xmat[0].reshape(3,3)
    x,y,_ = delta @ frame
    actual = [519.5+2000*x,383.5-2000*y,math.atan2(frame[1,0],frame[0,0])]
    check(np.allclose(projection(ref['seed']), actual, atol=1e-8, rtol=0) and
          np.allclose(m.geom_size[line,:2], [.148,.00045], atol=1e-12, rtol=0),
          'Unexpected projection')
    spec = mj.mjtState.mjSTATE_INTEGRATION
    values = np.empty(mj.mj_stateSize(m,spec))
    mj.mj_getState(m,d,values,spec)
    return dict(scene=key, integration_sha256=digest(values))


def capture(ref, camera):
    m,d,_ = bench.world(ref['task'],True,ref['seed'])
    before = state(m,d,ref)
    images = {}
    for hidden in ([True,False] if ref['index']%2 else [False,True]):
        suffix = '_hidden' if hidden else ''
        first = View(camera,m,hidden)(m,d).copy()
        check(state(m,d,ref) == before, 'Rendering changed state')
        for mode in MODES:
            images[mode+suffix] = transform(mode,ref['seed'],first)[0](first)
    data = BytesIO()
    with ZipFile(data,'w') as z:
        z.writestr(ZipInfo('state.json'), encode(before))
        for cond in CONDITIONS:
            png = BytesIO()
            Image.fromarray(images[cond]).save(png,format='PNG')
            z.writestr(ZipInfo(cond+'.png'),png.getvalue())
    return data.getvalue()


def decode(z, ref, prefix=''):
    opening = json.loads(z.read(prefix+'state.json'))
    check(opening['scene'] == ref['photo']['scene'] and len(opening['integration_sha256']) == 64,
          'Opening mismatch')
    images = {}
    for key in CONDITIONS:
        with Image.open(BytesIO(z.read(prefix+key+'.png'))) as image:
            check(image.mode == 'RGB' and image.size == (1040,768), 'Unexpected input format')
            images[key] = np.array(image)
    for suffix in ('','_hidden'):
        first = images['native'+suffix]
        warped = transform('calibration',ref['seed'],first)[0](first)
        check(np.array_equal(warped, images['calibration'+suffix]), 'Wrong transformed pixels')
    return opening, images


def record(camera, worker, ref, cond, opening, images):
    mode = cond.split('_')[0]
    first = images[cond]
    warp, details = transform(mode,ref['seed'],first)
    game = bench.Experiment(ref['task'],True,ref['seed'],None)
    before = state(game.m,game.d,ref)
    check(before == opening, 'Unequal initial state')
    view = View(camera,game.m,cond != mode)
    hashes = []

    def observe(m,d):
        # Each condition starts with its saved opening at t=120 ms.
        # No other view is replayed or substituted from another trajectory.
        rgb = warp(view(m,d)) if hashes else first.copy()
        hashes.append(digest(rgb))
        return rgb

    game.cam = observe
    worker.last = None
    result = game.run(worker)
    row = json.loads(json.dumps(result,allow_nan=False,default=lambda x:x.item()))
    row.update(index=ref['index'], condition=cond, opening=before, frame_sha256=hashes,
               intervention=details)
    row['row_sha256'] = digest(encode(row))
    return row


def validate(row, ref, cond, opening, images):
    check_row(row,ref['task']+'-ood',ref['index'],ref['seed'],TARGET)
    mode = cond.split('_')[0]
    check(row['opening'] == opening and row['condition'] == cond and
          row['intervention'] == transform(mode,ref['seed'],images[cond])[1],
          'Unequal physical state or intervention')
    h = row['frame_sha256']
    check(len(h) == row['views'] and h and h[0] == digest(images[cond]) and
          all(len(bytes.fromhex(s)) == 32 for s in h), 'Wrong frame receipts')
    if len(h) == 1:
        check(row['rgb_sha256'] == h[0], 'Different single observation')


def describe(ref, rows, images, archive):
    original = capture_once.decode(archive,ref['photo'])
    comparisons = {}
    for mode in MODES:
        shown, hidden, old = rows[mode], rows[mode+'_hidden'], ref[mode]
        expected = transform(mode,ref['seed'],original)[0](original)
        check(digest(expected) == old['shown_sha256'], 'Original camera input mismatch')
        comparisons[mode] = dict(
            changed=compare(images[mode],images[mode+'_hidden'],support(ref['seed'],mode)),
            same_commands=shown['action_sha256'] == hidden['action_sha256'],
            archive=dict(row_sha256=old['row_sha256'],ok=old['ok'],
                         changed=compare(expected, images[mode]),
                         same_commands=shown['action_sha256'] == old['action_sha256'],
                         same_rgb_stream=shown['rgb_sha256'] == old['rgb_sha256'],
                         same_score=shown['score'] == old['score']))
    return dict(task=ref['task'],index=ref['index'],seed=ref['seed'],order=order(ref['index']),
                runs=rows, comparisons=comparisons)


def key(ref):
    return f"{ref['task']}-{ref['index']:03d}"


def collect(work, refs):
    stop = False
    def drain(*_):
        nonlocal stop
        stop = True
    previous = signal.signal(signal.SIGINT, drain)
    try:
        with closing(bench.Camera()) as camera, Worker(POLICY,expected_sha256=TARGET) as worker:
            for ref in refs:
                prefix = work/key(ref)
                path = prefix.with_suffix('.zip')
                blob = existing(path)
                if blob is None:
                    blob = capture(ref,camera)
                with ZipFile(BytesIO(blob)) as z:
                    check(z.namelist()==list(MEMBERS), 'Unexpected checkpoint files')
                    opening,images = decode(z,ref)
                preserve(path,blob)
                for cond in order(ref['index']):
                    dest = prefix.with_suffix('.'+cond+'.json')
                    raw = existing(dest)
                    if raw is None:
                        raw = encode(record(camera,worker,ref,cond,opening,images))
                    preserve(dest,raw)
                    row = json.loads(raw)
                    check(raw == encode(row),'Noncanonical checkpoint')
                    validate(row,ref,cond,opening,images)
                    if stop:
                        raise SystemExit('Paused. Repeat the same command to resume.')
                print('Checked', key(ref), flush=True)
    finally:
        signal.signal(signal.SIGINT, previous)


def stats(pairs):
    rates = {}
    for cond in CONDITIONS:
        rows = [item['runs'][cond] for item in pairs]
        rates[cond] = dict(n=len(rows), success=sum(r['ok'] for r in rows),
                           errors=sum(r['error'] is not None for r in rows),
                           failures=[r['index'] for r in rows if not r['ok']])
    comparisons = {}
    for mode in MODES:
        data = [item['comparisons'][mode] for item in pairs]
        def indices(test):
            return [item['index'] for item in pairs if test(item['runs'][mode],item['runs'][mode+'_hidden'])]
        counts = [c['changed']['changed'] for c in data]
        comparisons[mode] = dict(gains=indices(lambda a,b:not a['ok'] and b['ok']),
                                 losses=indices(lambda a,b:a['ok'] and not b['ok']),
                                 same_commands=sum(c['same_commands'] for c in data),
                                 strict_openings=sum(c['changed']['strict'] for c in data),
                                 non_strict=[p['index'] for p,c in zip(pairs,data) if not c['changed']['strict']],
                                 changed_range=[min(counts),max(counts)],
                                 outside_pixels=sum(c['changed']['outside'] for c in data),
                                 outside_max=max(c['changed']['outside_max'] for c in data),
                                 archive_success=sum(c['archive']['ok'] for c in data),
                                 archive_outcomes_matched=sum(p['runs'][mode]['ok']==c['archive']['ok']
                                                              for p,c in zip(pairs,data)),
                                 archive_openings_matched=sum(c['archive']['changed']['changed']==0 for c in data),
                                 archive_commands_matched=sum(c['archive']['same_commands'] for c in data))
    return dict(conditions=rates,visible_to_hidden=comparisons)


def report(plan,refs,photos,out,work=None,expected=None):
    summary, log, pngs = out/'summary.json',out/'layouts.jsonl.gz',out/'openings.zip'
    if expected:
        check(digest(summary.read_bytes()) == expected, 'Unexpected rail summary')
    if work:
        out.mkdir(parents=True,exist_ok=True)
        body = BytesIO()
        with ZipFile(body,'w') as z:
            for ref in refs:
                stem = key(ref)
                with ZipFile(work/(stem+'.zip')) as small:
                    for file in MEMBERS:
                        z.writestr(ZipInfo(stem+'/'+file),small.read(file))
        preserve(pngs,body.getvalue())
    else:
        lines = gzip.decompress(log.read_bytes()).splitlines(keepends=True)
        check(len(lines) == len(refs), 'Incomplete rows')
    data = []
    with ZipFile(photos) as archive, ZipFile(pngs) as z:
        check(z.namelist() == [key(r)+'/'+n for r in refs for n in MEMBERS], 'Changed opening schedule')
        for i,ref in enumerate(refs):
            stem = key(ref)
            opening, images = decode(z,ref,stem+'/')
            rows = ({k:json.loads((work/f'{stem}.{k}.json').read_bytes()) for k in CONDITIONS}
                    if work else json.loads(lines[i])['runs'])
            check(set(rows)==set(CONDITIONS), 'Unknown condition')
            for k,row in rows.items():
                validate(row,ref,k,opening,images)
            data.append(describe(ref,rows,images,archive))
    raw = b''.join(map(encode,data))
    if work:
        preserve(log,compress(raw))
    check(gzip.decompress(log.read_bytes()) == raw,'Rail comparison mismatch')
    result = dict(plan=plan, layouts=len(refs), episodes=4*len(refs),
                  openings_sha256=digest(pngs.read_bytes()), gzip_sha256=digest(log.read_bytes()),
                  rows_sha256=digest(raw),
                  tasks={k:stats([p for p in data if p['task']==k]) for k in plan['tasks']})
    if work:
        preserve(summary,encode(result))
    check(summary.read_bytes() == encode(result),'Summary mismatch')
    print(json.dumps(result['tasks'],indent=2))
    print('Summary SHA-256',digest(encode(result)))
    return result


def main():
    cli = argparse.ArgumentParser(description=__doc__,formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = cli.add_subparsers(dest='action',required=True)
    run = sub.add_parser('run')
    run.add_argument('--work',type=Path,default=WORK)
    verify = sub.add_parser('verify')
    verify.add_argument('--expect-summary')
    for op in (run,verify):
        op.add_argument('--out',type=Path,default=OUT)
    args = cli.parse_args()
    plan, refs, photos = inputs(args.action=='run')
    if args.action=='verify':
        report(plan,refs,photos,args.out,expected=args.expect_summary)
        return
    args.work.mkdir(parents=True,exist_ok=True)
    with exclusive(args.work):
        preserve(args.work/'plan.json',encode(plan))
        collect(args.work,refs)
        report(plan,refs,photos,args.out,work=args.work)


if __name__=='__main__':
    main()
