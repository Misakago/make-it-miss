"""Supplementary RGB distractor audit. Fixed method and commands in DECALS.md."""
import argparse
from contextlib import closing, nullcontext
import gzip
from hashlib import file_digest, sha256
from io import BytesIO
import json
import os
from pathlib import Path
import sys
from tempfile import NamedTemporaryFile
from zipfile import ZipFile

sys.dont_write_bytecode = True
for key in ('OMP_NUM_THREADS','MKL_NUM_THREADS','OPENBLAS_NUM_THREADS'):
    os.environ[key] = '1'
HERE = Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
import pairs
from pairs import ROOT,FIVE,WRIST,Worker,check,check_row,cue,bench,stress,stressors,cv2,np
from pairs import digest,encode,compress,capture_once,preserve,existing
from losses import wait

SOURCE = WRIST/'evidence'
DEV = ROOT/'.tmp/wrist-decals'
ALBUM = 'five-wrist-decals-images.zip'
COL = (32,175,227)
RADII = {'native':0,'r20':20,'r27':27,'r32':32}
Y,X = np.ogrid[-40:41,-40:41]
DISK = {r:X*X+Y*Y <= r*r for r in (20,27,32)}
TASKS = list(stress.TASKS)


def order(i):
    names = list(RADII)
    k = i%len(names)
    return names[k:]+names[:k]


def center(rgb):
    for y in range(720,383,-16):
        for x in range(48,993,16):
            if stress.bare(rgb,x,y,37): # bare adds a three-pixel guard
                return [x,y]
    return None


def clear(rgb,xy):
    return xy is not None and stress.bare(rgb,*xy,37)


def crop(rgb,xy):
    x,y = xy
    return rgb[y-40:y+41,x-40:x+41]


def paint(rgb,xy,r):
    if not r or not clear(rgb,xy):
        return rgb
    out = rgb.copy()
    crop(out,xy)[DISK[r]] = COL
    return out


def footprint():
    def area(mask):
        closed = cv2.morphologyEx(mask.astype(np.uint8),cv2.MORPH_CLOSE,np.ones((7,7),np.uint8))
        return cv2.contourArea(cv2.findContours(closed,0,2)[0][0])
    return {k:dict(pixels=int(DISK[r].sum()),contour=area(DISK[r])) if r else
            dict(pixels=0,contour=0) for k,r in RADII.items()}


def file_sha(path):
    with path.open('rb') as f:
        return file_digest(f,'sha256').hexdigest()


def png(rgb):
    b = BytesIO()
    pairs.Image.fromarray(rgb).save(b,format='PNG')
    return b.getvalue()


def pilot(out,write):
    photos = out/'development-openings.zip'
    if write and existing(photos) is None:
        buf = BytesIO()
        with closing(bench.Camera()) as camera, ZipFile(buf,'w') as z:
            for task in TASKS:
                m,d,_ = bench.world(task,True,48012)
                cue.put(z,task+'.png',png(camera(m,d)))
        preserve(photos,buf.getvalue())
    refs = []
    with ZipFile(photos) as z:
        for task in TASKS:
            name = task+'.png'
            refs.append(dict(task=task,index=0,seed=48012,file=name,
                             raw=digest(pairs.read_png(z,name)),scene=None,native=None))
    return photos,refs,dict(development_id=48012)


def source():
    reg = json.loads(pairs.pinned(WRIST/'registration.json',pairs.REG4))
    root = SOURCE/'stress'
    archive = json.loads((SOURCE/'check.json').read_bytes())
    seed = pairs.check_beacon((SOURCE/'primary/beacon.json').read_bytes(),reg['round'])
    p = reg['paired']
    check(archive['schema']=='five-wrist-check-1' and archive['randomness']==seed
          and archive['primary']['registration_sha256']==pairs.REG4
          and p['tasks']==TASKS and p['per_task']==64 and p['shifted'] and not p['pilot'],
          'Fourth-draw seal')
    ids = stress.schedule(seed,TASKS,64)
    receipt = dict(root=seed,protocol_sha256=reg['paired_sha256'],seeds_sha256=digest(encode(ids)))
    seal = archive['camera']
    check((root/'protocol.json').read_bytes()==encode(p)
          and (root/'seed.json').read_bytes()==encode(receipt)
          and seal['summary_sha256']==file_sha(root/'summary.json')
          and seal['photos_sha256']==file_sha(root/'openings.json'), 'Camera source')
    entries = capture_once.read(root,ids)
    capture_once.verify(root,p,ids,entries)
    refs = []
    for task in TASKS:
        with gzip.open(root/(task+'.jsonl.gz'),'rb') as f:
            native = [r for r in map(json.loads,f) if r['mode']=='native']
        for i,(s,row) in enumerate(zip(ids[task],native,strict=True)):
            e = entries[task,i]
            check(row['index']==i and row['seed']==s,'Unmatched control')
            refs.append(dict(task=task,index=i,seed=s,file=e['file'],raw=e['rgb_sha256'],
                             scene=e['scene'],native=row))
    check(len(refs)==320 and len({r['seed'] for r in refs})==320,'Missing or repeated layouts')
    return root/'openings.zip',refs,dict(camera_sha256=seal['summary_sha256'],
             photos_sha256=seal['photos_sha256'],seed_sha256=file_sha(root/'seed.json'),randomness=seed)


def inputs(out,dev,write,live):
    pair = pairs.plan(False,live)
    photos,refs,info = pilot(out,write) if dev else source()
    plan = dict(schema='five-decals-1',post_hoc=True,primary=False,pilot=dev,registration=pairs.REG4,
                controller=pair['policies']['wrist'],pairs_sha256=pair['script_sha256'],
                method_sha256=file_sha(HERE/'DECALS.md'),script_sha256=file_sha(Path(__file__)),
                openings_sha256=file_sha(photos),source=info,n=len(refs),tasks=TASKS,
                order=list(RADII),radii=RADII,rgb=list(COL),footprint=footprint())
    return photos,refs,plan


def first_frame(z,ref):
    image = pairs.read_png(z,ref['file'])
    check(digest(image)==ref['raw'],'Wrong opening')
    return image


def info(ref):
    return dict(task=ref['task'],index=ref['index'],seed=ref['seed'],
                native_row_sha256=ref['native']['row_sha256'] if ref['native'] else None)


def start_state(ref):
    m,d,judge = bench.world(ref['task'],True,ref['seed'])
    state = pairs.state(m,d,judge)
    check(ref['scene'] is None or state['scene_sha256']==ref['scene'],'Different settled scene')
    return state


def key(h):
    return 'rgb/'+h+'.png'


def path(work,ref):
    return work/f"{ref['task']}-{ref['index']:03}.zip"


def simulate(camera,worker,ref,raw,plan_sha):
    xy = center(raw)
    doc = dict(**info(ref),plan_sha256=plan_sha,xy=xy,state=start_state(ref),
               order=order(ref['index']),observations={})
    saved = set()
    buf = BytesIO()
    with ZipFile(buf,'w') as z:
        def retain(image):
            h = digest(image)
            if h not in saved:
                cue.put(z,key(h),png(image))
                saved.add(h)
        retain(raw)
        for mode in doc['order']:
            wait()
            r = RADII[mode]
            warp = lambda a:paint(a,xy,r)
            photos = raw,warp(raw)
            opening = dict(state=doc['state'],raw=ref['raw'],shown=digest(photos[1]))
            record,frames = pairs.play(ref['task'],ref['index'],ref['seed'],worker,camera,opening,photos,warp)
            doc[mode] = record
            checks = []
            for src,shown in frames:
                retain(src)
                retain(shown)
                delta = np.any(src != shown,axis=2)
                checks.append([clear(src,xy),int(delta.sum())])
            doc['observations'][mode] = checks
            del frames
        cue.put(z,'record.json',encode(doc))
    return buf.getvalue()


def collect(work,refs,photos,policy,plan_sha):
    work.mkdir(parents=True,exist_ok=True)
    with ZipFile(photos) as z, closing(bench.Camera()) as cam, Worker(WRIST/'policy.py',expected_sha256=policy) as w:
        check(not w.in_process,'Isolated controller required')
        for i,ref in enumerate(refs,1):
            dest = path(work,ref)
            data = existing(dest)
            if data is None:
                data = simulate(cam,w,ref,first_frame(z,ref),plan_sha)
            with ZipFile(BytesIO(data)) as checkpoint:
                doc = json.loads(checkpoint.read('record.json'))
                check(doc['plan_sha256']==plan_sha and all(doc[k]==v for k,v in info(ref).items()),
                      'Conflicting checkpoint')
            if not dest.exists():
                preserve(dest,data)
            if i%10==0 or i==len(refs):
                print(i,'of',len(refs),'layout checkpoints',flush=True)


def album(work,refs,dest):
    if dest.exists():return
    dest.parent.mkdir(parents=True,exist_ok=True)
    seen = set()
    with NamedTemporaryFile(dir=dest.parent,suffix='.partial',delete=False) as tmp:
        with ZipFile(tmp,'w') as z:
            for ref in refs:
                with ZipFile(path(work,ref)) as checkpoint:
                    for name in checkpoint.namelist():
                        if name!='record.json' and name not in seen:
                            cue.put(z,name,checkpoint.read(name))
                            seen.add(name)
    check(not dest.exists(),'Image archive already present')
    Path(tmp.name).rename(dest)

def observation(src,shown,xy,r,recorded):
    check(src.shape==(768,1040,3) and shown.shape==src.shape, 'Camera shape')
    check(np.array_equal(paint(src,xy,r),shown),'Unexpected intervention pixels')
    changed = int(np.any(src!=shown,axis=2).sum())
    check(recorded==[clear(src,xy),changed],'Wrong visible pixel count')


def inspect(doc,ref,raw,plan_sha,policy,images,seen,worker):
    xy = center(raw)
    check(doc['order']==order(ref['index']) and doc['plan_sha256']==plan_sha
          and doc['xy']==xy and doc['state']==start_state(ref)
          and all(doc[k]==v for k,v in info(ref).items()), 'Plan or initial state mismatch')
    check(set(doc['observations'])==set(RADII),'Missing observations')
    def load(h):
        pixels = pairs.read_png(images,key(h))
        check(digest(pixels)==h,'PNG digest mismatch')
        return pixels
    seen.add(key(ref['raw']))
    if images:
        check(np.array_equal(load(ref['raw']),raw),'Album opening differs')
    replays = {}
    for label in doc['order']:
        r = RADII[label]
        run = doc[label]
        check_row(run,ref['task']+'-ood',ref['index'],ref['seed'],policy)
        check(run['state_sha256']==digest(encode(doc['state'])) or
              (run['error'] and not run['events'] and not run['ok']),'Controller started in wrong state')
        opening = dict(raw=ref['raw'],shown=digest(paint(raw,xy,r)))
        frames = pairs.timeline(run,opening)
        counts = doc['observations'][label]
        check(len(frames)==len(counts),'Incomplete counts')
        rgb,trace = sha256(),sha256()
        delivered = []
        i = 0
        for event in run['events']:
            if event[1]=='M':
                trace.update(b'M'+cue.MOVE.pack(*event[2:]))
                continue
            shown,src = frames[i]
            clean,n = counts[i]
            expected = int(DISK[r].sum()) if clean and r else 0
            check(type(clean) is bool and type(n) is int and n==expected and
                  (shown==src)==(not n) and (xy is not None or not clean)
                  and (i>0 or clean==(xy is not None)), 'Invalid exposure or hash')
            seen.update((key(src),key(shown)))
            if images:
                before = load(src)
                after = load(shown) if src!=shown else before
                observation(before,after,xy,r,counts[i])
                delivered.append(after)
                rgb.update(after)
                trace.update(pairs.HEADER)
                trace.update(after)
            i += 1
        if images:
            check(rgb.hexdigest()==run['rgb_sha256'] and trace.hexdigest()==run['trace_sha256'],
                  'RGB or combined digest changed')
            replays[label] = stressors.repeat(worker,delivered,run)
    if images:
        check('replay' not in doc or replays==doc['replay'],'RGB-only replay changed')
        doc['replay'] = replays
    check(set(doc['replay'])==set(RADII) and all(type(v) is bool for v in doc['replay'].values()),
          'Missing RGB-only audit')


def describe(docs,refs):
    results = {}
    for task in TASKS:
        selected = [(x,r) for x,r in zip(docs,refs,strict=True) if x['task']==task]
        rows = [x for x,_ in selected]
        def ids(test):
            return [x['index'] for x in rows if test(x)]
        drift = []
        for x,ref in selected:
            archived = ref['native']
            if archived:
                changes = sorted(k for k in x['native'] if k in archived and k!='row_sha256'
                                 and x['native'][k]!=archived[k])
                if changes:
                    drift.append(dict(index=x['index'],fields=changes))
        stats = {}
        for k in RADII:
            obs = [z for x in rows for z in x['observations'][k]]
            stats[k] = dict(success=sum(x[k]['ok'] for x in rows),
                failures=ids(lambda x:not x[k]['ok']),
                gains=ids(lambda x:x[k]['ok'] and not x['native']['ok']),
                losses=ids(lambda x:not x[k]['ok'] and x['native']['ok']),
                changed_commands=ids(lambda x:x[k]['action_sha256']!=x['native']['action_sha256']),
                errors=ids(lambda x:x[k]['error'] is not None),
                replay_mismatch=ids(lambda x:not x['replay'][k]),
                views=len(obs),eligible=sum(ok for ok,n in obs),visible=sum(bool(n) for ok,n in obs),
                pixels_changed=sum(n for ok,n in obs))
        results[task] = dict(n=len(rows),skipped_center=ids(lambda x:x['xy'] is None),
                             native_differences=drift,conditions=stats)
    return results


def panel(report):
    lines = ['# When did the disk change the outcome?', '',
             'Development smoke test only.' if report['pilot'] else 'Supplementary check on the fourth camera layouts.',
             'No primary score changes. Each cell shows passes / attempts. The control is a new run.',
             'A disk appears only when its entire 81 by 81 pixel neighborhood passes the background check.',
             '', '| Task | Original | 20 px | 27 px | 32 px |', '|---|---:|---:|---:|---:|']
    notes = []
    for task,t in report['tasks'].items():
        s = t['conditions']
        lines.append('| '+task+' | '+' | '.join(f"{s[k]['success']} / {t['n']}" for k in RADII)+' |')
        for k in RADII:
            if s[k]['replay_mismatch']:
                notes.append(f"* {task} {k} had {len(s[k]['replay_mismatch'])} RGB replay discrepancies.")
        if t['native_differences']:
            notes.append(f"* {task} had {len(t['native_differences'])} control records differing from the camera archive.")
        if t['skipped_center']:
            notes.append(f"* {task} retained {len(t['skipped_center'])} layouts with no qualifying center.")
    lines += ['', 'The isolated contour areas are 1,200, 2,212 and 3,118 square pixels.',
              'Only the last clears the initial 2,400 threshold. These observations',
              'do not identify which code branch ran or predict performance on real clutter.',
              '', *notes, '', '[Fixed method](../../../tools/five/wrist/DECALS.md) / [Counts and exceptions](summary.json)',
              '/ [Ordered logs](records.jsonl.gz). List indices start at zero. The optional',
              'release attachment is named `'+ALBUM+'`. Its SHA-256 is',
              '`'+report['images_sha256']+'`.', '']
    return '\n'.join(lines).encode()


def run(out,work,images,write,dev):
    wait()
    if write:out.mkdir(parents=True,exist_ok=True)
    shots,refs,plan = inputs(out,dev,write,write or images is not None)
    plan_sha = digest(encode(plan))
    policy = plan['controller']['sha256']
    hashes = {}
    def output(name,data):
        if write:
            preserve(out/name,data)
        check((out/name).read_bytes()==data,'Changed '+name)
        hashes[name] = digest(data)
    output('protocol.json',encode(plan))
    filenames = set()
    docs = []
    if write:
        work.mkdir(parents=True,exist_ok=True)
        preserve(work/'protocol.json',encode(plan))
        collect(work,refs,shots,policy,plan_sha)
        album(work,refs,images)
        stored = None
    else:
        stored = gzip.decompress((out/'records.jsonl.gz').read_bytes()).splitlines(keepends=True)
        check(len(stored)==len(refs),'Missing records')
    if images:
        archive_sha = file_sha(images)
    else:
        archive_sha = json.loads((out/'summary.json').read_bytes())['images_sha256']
    with ZipFile(shots) as source_photos, (ZipFile(images) if images else nullcontext()) as z, \
            (Worker(WRIST/'policy.py',expected_sha256=policy) if images else nullcontext()) as worker:
        for i,ref in enumerate(refs):
            wait()
            if write:
                with ZipFile(path(work,ref)) as checkpoint:
                    raw = checkpoint.read('record.json')
            else:
                raw = stored[i]
            doc = json.loads(raw)
            check(raw==encode(doc),'Noncanonical record')
            inspect(doc,ref,first_frame(source_photos,ref),plan_sha,policy,z,filenames,worker)
            docs.append(doc)
            if (i+1)%20==0:
                print('Checked',i+1,'of',len(refs),'layouts',flush=True)
        if z:
            check(len(z.namelist())==len(filenames) and set(z.namelist())==filenames,'Image inventory')
    raw = b''.join(map(encode,docs))
    output('records.jsonl.gz',compress(raw))
    report = dict(primary=False,post_hoc=True,pilot=dev,layouts=len(docs),episodes=4*len(docs),
                  protocol_sha256=plan_sha,images_sha256=archive_sha,pngs=len(filenames),
                  rows_sha256=digest(raw),tasks=describe(docs,refs))
    output('summary.json',encode(report))
    output('README.md',panel(report))
    output('SHA256SUMS',''.join(h+'  '+n+'\n' for n,h in sorted(hashes.items())).encode())
    print('Verified',report['episodes'],'episodes. Images',archive_sha if images else 'not supplied')
    print('Manifest SHA-256',hashes['SHA256SUMS'])


if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=['run','verify'])
    parser.add_argument('--out',type=Path)
    parser.add_argument('--work',type=Path)
    parser.add_argument('--images',type=Path)
    parser.add_argument('--pilot',action='store_true')
    a = parser.parse_args()
    directory = DEV/'pilot/verified' if a.pilot else DEV
    out = a.out or (directory/'report' if a.pilot else FIVE/'analysis/decals')
    write = a.action=='run'
    work = a.work or directory/'work'
    images = a.images or (directory/ALBUM if write else None)
    if a.pilot:
        check(all(p is None or p.resolve().is_relative_to((DEV/'pilot').resolve())
                  for p in (work,out,images)),'Keep the pilot separate')
    run(out,work,images,write,a.pilot)
