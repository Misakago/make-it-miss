"""Reproduce the sole primary miss and run a post-test revision on the same layout.

From the repository root in the pinned environment, run
python -B tools/five/repair/record.py --out PATH
python -B tools/five/repair/record.py --verify public/five/repair
The first command requires a renderer reproducing the primary RGB exactly.
The second checks the published inputs and controller outputs without a GPU.
The original controller always runs first. A second run can reuse its exact
native RGB only while the simulation states match byte for byte.
The offline contour analysis is diagnostic. Neither policy receives it.
"""
import argparse
import difflib
import gzip
import json
from pathlib import Path
import struct
import sys

import cv2 as cv
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
sys.path[:0] = [str(ROOT/'tools/five'), str(ROOT/'five')]
from poses import Recorder, read
from freeze import check, digest, encode, load
from verify import check_row
from isolated import Worker
from bench import Experiment, Camera

PRIMARY = ROOT/'five/evidence/primary'
SEALED = 'dcc1daeb9a0fe89d8f7c194956998007db8d044a434e769a9b2d7a0c9540a6ad'
REVISION = '06f36f05640a9026363d557699d5f81c67740dafeefd61c239f620e359804753'
CELL = 'shoves-standard'
PROGRAMS = {'before': ROOT/'five/policy.py', 'after': ROOT/'five/next/policy.py'}


def source():
    plan, _, seeds = load(PRIMARY)
    data = (PRIMARY/'summary.json').read_bytes()
    check(digest(data)==SEALED, 'Primary summary mismatch')
    report = json.loads(data)
    check(sum(c['n']-c['success'] for c in report['cells'].values())==1, 'Not a unique failure')
    cell = report['cells'][CELL]
    miss, = cell['failures']
    archive = (PRIMARY/(CELL+'.jsonl.gz')).read_bytes()
    check(digest(archive)==cell['gzip_sha256'], 'Cell archive mismatch')
    raw = gzip.decompress(archive)
    check(digest(raw)==cell['rows_sha256'], 'Cell data mismatch')
    i = miss['index']
    row = json.loads(raw.splitlines()[i])
    check_row(row, CELL, i, seeds[CELL][i], plan['files']['policy.py'])
    check(not row['ok'] and row['seed']==miss['seed'], 'Wrong source row')
    return row


def record(mode, policy, expected, row, camera, cache, out):
    rec = Recorder()
    forces, contacts = [], []
    def observe(m,d):
        rec(m,d)
        t = round(d.time-scene.start,4)
        for i in np.flatnonzero(d.xfrc_applied.any(axis=1)):
            forces.append([t,m.body(i).name,*d.xfrc_applied[i].tolist()])
        for c in d.contact:
            if c.efc_address<0 or c.dist>0 or d.efc_force[c.efc_address]<=.0005:
                continue
            for a,b in ((c.geom1,c.geom2),(c.geom2,c.geom1)):
                if m.geom(a).name in ('arm0_0pad','arm0_1pad'):
                    target = m.body(m.geom_bodyid[b]).name
                    if target in ('J','E','P','A'):
                        contacts.append([t,m.geom(a).name,target])
    shared = []
    def sense(m,d):
        state = tuple(x.tobytes() for x in (d.qpos,d.qvel,d.geom_xpos,d.geom_xmat,d.cam_xpos,d.cam_xmat))
        if mode=='after' and d.time in cache and cache[d.time][0]==state:
            shared.append(len(scene.images))
            return cache[d.time][1].copy()
        rgb = camera(m,d)
        if mode=='before':
            cache[d.time] = state, rgb.copy()
        return rgb

    scene = Experiment('shoves',False,row['seed'],sense,observer=observe,capture=True)
    rec(scene.m,scene.d)
    with Worker(policy,expected_sha256=expected) as worker:
        result = json.loads(json.dumps(scene.run(worker),allow_nan=False,default=lambda v:v.item()))
        worker.verify(scene.images,result)
    check(result['ok']==(mode=='after'), 'Outcome differs')
    changes = [k for k in result if result[k]!=row[k]] if mode=='before' else None
    print(mode, result['ok'], len(scene.images), 'photos,', len(scene.actions), 'moves',
          'changed fields', changes, flush=True)
    check(not changes, 'Primary row differs. Use --verify for the archived RGB on other renderers.')
    meta = dict(task='shoves',experiment='post-test-repair',condition=mode,result=result,
                actions=scene.actions,views=scene.views,opening_sha256=digest(scene.images[0]))
    path = out/(mode+'.r5z')
    info = rec.save(path,meta)
    read(path,info['sha256'])
    images = []
    for i,(rgb,t) in enumerate(zip(scene.images,scene.views)):
        name = f'{mode}-{i}.png'
        Image.fromarray(rgb).save(out/name)
        images.append(dict(file=name,t=t,sha256=digest((out/name).read_bytes()),rgb_sha256=digest(rgb)))
    spans = {}
    for t,pad,target in contacts:
        group = spans.setdefault(target+' '+pad,[])
        if not group or t-group[-1][1]>.0101:
            group.append([t,t])
        else:
            group[-1][1]=t
    info.update(result=result,images=images,policy_bytes=len(policy.read_bytes()),contacts=spans,
                forces=forces,changed_on_replay=changes)
    if mode=='after':
        info['shared_images']=shared
    return info


def perception(rgb, revised, actions):
    """Evaluate the actual colour masks on an archived photo, without poses.

    Store external pixel contours and the probe pixels read for the *chosen*
    region only. The program breaks out after the first required correction.
    Check both the pick pose and the later deposit command against the log.
    """
    hsv = cv.cvtColor(rgb,cv.COLOR_RGB2HSV)
    mask = cv.inRange(hsv,(0,100,40),(180,255,255))
    def parts(image):
        return [f for f in cv.findContours(image,0,2)[0] if cv.contourArea(f)>2400]
    contours = parts(mask)
    peaks = []
    if revised and len(contours)<4:
        h = hsv[:,:,0].astype(int)
        v = mask.copy()
        contours = []
        for _ in range(4):
            peak = np.bincount(h[v>0],minlength=180).argmax()
            band = abs((h-peak+90)%180-90)<8
            contours.extend(parts(v*band))
            peaks.append(int(peak))
            v[band] = 0
    half = np.pi/2
    def box(f):
        (x,y),(w,h),angle = cv.minAreaRect(f)
        return (x-519.5+1j*(383.5-y))/2,half*(w>h)-np.radians(angle)
    contours.sort(key=lambda f:-box(f)[0].imag)
    for i,f in enumerate(contours):
        p,a = box(f)
        probes = []
        def hit(x,y):
            q = p+np.exp(1j*a)*(x+y*1j)
            u,v = round(519.5+2*q.real),round(383.5-2*q.imag)
            value = bool(mask[v,u])
            probes.append([int(u),int(v),value])
            return value
        j = hit(0,11)
        e = not j and hit(0,22) and hit(0,-22)
        if not (hit(0,22) and hit(-15,22) and hit(15,22) and (not e or hit(-15,11))):
            a += 2*half
        a = (a+2*half)%(4*half)-2*half
        k = 0 if j else 1 if e else 3 if hit(15,-22) else 2
        q = k*74-111-70j
        if abs(p-q)<3 and abs(a)<.06:
            continue
        offset = 0 if j else -12
        pick = p+offset*np.exp(1j*a)
        u = half if a<0 else -half
        check(actions[0][2:6]==[pick.real/1000,pick.imag/1000,.082,a+u],'Pick differs from pixels')
        check(actions[4][2:6]==[(q.real+offset)/1000,q.imag/1000,.082,u],'Deposit differs from pixels')
        return dict(contours=[c[:,0,:].tolist() for c in contours],selected=i,probes=probes,
                    glyph='JEPA'[k],hue_peaks=peaks,grasp_px=[519.5+2*pick.real,383.5-2*pick.imag])
    raise ValueError('No correction found')


def describe(out, a, b):
    row = source()
    data, frames, commands = {}, {}, {}
    for name,info in [('before',a),('after',b)]:
        header,frames[name] = read(out/(name+'.r5z'),info['sha256'])
        meta = data[name] = header['meta']
        check(meta['result']==info['result'] and meta['condition']==name,'Replay mismatch')
        check(header['frames_sha256']==info['frames_sha256'] and header['frames']==info['frames'],
              'Frames differ')
        check(digest(PROGRAMS[name].read_bytes())==info['result']['policy_sha256'],'Program mismatch')
        check(meta['views']==[image['t'] for image in info['images']],'View times differ')
        check(meta['opening_sha256']==info['images'][0]['rgb_sha256'],'Opening differs')
        # Timestamps are outside the controller protocol. Preserve signed zero.
        commands[name] = [struct.pack('<B7d',*x[1:]) for x in meta['actions']]
        check(digest(b''.join(commands[name]))==info['result']['action_sha256'],'Actions differ')
        check(info['result']['seed']==row['seed'] and not info['result']['shifted'] and
              info['result']['task']==row['task'],'Wrong task or seed')
    actions = data['before']['actions']
    updated = data['after']['actions']
    split = next(i for i,(x,y) in enumerate(zip(commands['before'],commands['after'])) if x!=y)
    check(actions[:split]==updated[:split],'Timing differs')
    t = actions[split][0]
    def prefix(values):
        return values[values[:,0]-values[0,0] <= t+1e-8].tobytes()
    check(prefix(frames['before'])==prefix(frames['after']),'Poses differ before first new action')
    image = data['before']['views'].index(t)
    check(updated[split][0]==t and data['after']['views'][image]==t,'Different decision times')
    check(a['forces']==b['forces'] and len(a['forces'])==8,'Expected two matched 40 ms pulses')
    check(a['result']['score']['pushes']==b['result']['score']['pushes'],'Push effects differ')
    check(b['shared_images']==list(range(image+1)),'Unmatched inputs')
    for i in b['shared_images']:
        check(a['images'][i]['rgb_sha256']==b['images'][i]['rgb_sha256'],'Pixels differ')
    rgb = np.asarray(Image.open(out/a['images'][image]['file']))
    vision = dict(image=image,before=perception(rgb,False,actions[split:]),
                  after=perception(rgb,True,updated[split:]))
    print('Common frames',image+1,'first differing command',split+1,'at',t,'s',
          vision['before']['glyph'],'->',vision['after']['glyph'])
    diff = ''.join(difflib.unified_diff(PROGRAMS['before'].read_text().splitlines(True),
                                        PROGRAMS['after'].read_text().splitlines(True),
                                        fromfile='five/policy.py',tofile='five/next/policy.py'))
    return dict(summary_sha256=SEALED,source=row,cell=CELL,before=a,after=b,
                first_different_action=split,split_s=t,diff=diff,vision=vision)


def verify(out):
    """Verify saved pixels and isolated execution without a new rendering."""
    report = json.loads((out/'comparison.json').read_bytes())
    check(report==describe(out,report['before'],report['after']),'Evidence differs')
    row = report['source']
    for name,path in PROGRAMS.items():
        info = report[name]
        result = info['result']
        if name=='before':
            check(not info['changed_on_replay'] and
                  result=={k:v for k,v in row.items() if k not in ('index','row_sha256')},
                  'Source mismatch')
        check(result['ok']==(name=='after'),'Unexpected outcome')
        photos = []
        for i,item in enumerate(info['images']):
            png = out/f'{name}-{i}.png'
            check(png.name==item['file'] and digest(png.read_bytes())==item['sha256'],'PNG mismatch')
            photos.append(np.asarray(Image.open(png)))
            check(digest(photos[-1])==item['rgb_sha256'],'RGB mismatch')
        with Worker(path,expected_sha256=row['policy_sha256'] if name=='before' else REVISION) as worker:
            worker.verify(photos,result)
        print(name,'verified',result['trace_sha256'])


def run(out):
    cv.setNumThreads(1)
    row = source()
    out.mkdir(parents=True,exist_ok=True)
    camera = Camera()
    cache = {}
    try:
        a = record('before',PROGRAMS['before'],row['policy_sha256'],row,camera,cache,out)
        b = record('after',PROGRAMS['after'],REVISION,row,camera,cache,out)
    finally:
        camera.close()
    (out/'comparison.json').write_bytes(encode(describe(out,a,b)))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    group=parser.add_mutually_exclusive_group(required=True)
    group.add_argument('--out',type=Path)
    group.add_argument('--verify',type=Path)
    args=parser.parse_args()
    if args.verify:
        verify(args.verify)
    else:
        run(args.out)
