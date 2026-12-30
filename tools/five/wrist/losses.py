"""Post-hoc closed-loop checks on archived failures. See LOSSES.md."""
import argparse
from contextlib import closing
from hashlib import sha256
from io import BytesIO
import gzip
import json
import os
from pathlib import Path
import sys
import time
from zipfile import ZipFile

sys.dont_write_bytecode = True
for key in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'MKL_NUM_THREADS'):
    os.environ[key] = '1'
HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]
import pairs
from pairs import FIVE, ROOT, Worker, bench, capture_once, check, check_row, compress, cue
from pairs import digest, encode, np, preserve, stress, stressors
from repair import layouts, seal

OUT = FIVE/'analysis/losses'
DEV = ROOT/'.tmp/wrist-losses'
DRAWS = ('original', 'revision', 'frontier')
FILES = dict(zip(('v1','v2','v3','v4'), [(FIVE/k/'policy.py') for k in ('','next','frontier','wrist')]))
FILES['sham'] = FIVE/'wrist/history/sham.py'
SHAM = '84702437a3d576b6e0abdfb01540fc02986178d4855af3e0c6e39b6326360180'


def wait():
    if sys.platform == 'win32':
        import ctypes
        info = (ctypes.c_uint64*8)()
        info[0] = ctypes.sizeof(info)
        def free():
            check(ctypes.windll.kernel32.GlobalMemoryStatusEx(info), 'Memory check')
            return info[2]
    else:
        def free():
            return os.sysconf('SC_AVPHYS_PAGES')*os.sysconf('SC_PAGESIZE')
    while free() < 1.7*2**30:
        print('Waiting for 1.7 GiB free RAM', flush=True)
        time.sleep(10)


def failed_rows(root, cell, ids, meta, program):
    data = (root/(cell+'.jsonl.gz')).read_bytes()
    check(digest(data) == meta['gzip_sha256'], 'Cell archive differs')
    raw = gzip.decompress(data)
    check(digest(raw) == meta['rows_sha256'], 'Cell rows differ')
    rows = raw.splitlines()
    check(len(rows) == meta['n'] == len(ids), 'Wrong primary coverage')
    misses = []
    for i,line in enumerate(rows):
        r = json.loads(line)
        if not r['ok']:
            check_row(r,cell,i,ids[i],program)
            misses.append(r)
    check(meta['n']-meta['success'] == len(misses) and
          meta['failures'] == [{k:r[k] for k in ('index','seed','error')} for r in misses],
          'Failures disagree with source summary')
    return misses


def primary_photo(draw, root, cell, r):
    # Primary rows only committed to the full stream. Bind a later image
    # through all the pixels in the corresponding reconstruction.
    if draw == 1:
        folder = ROOT/'public/five/repair'
        stream = sha256()
        for j in range(r['views']):
            image = seal.image((folder/f'before-{j}.png').read_bytes())
            if not j:
                first = image
            stream.update(image)
        check(stream.hexdigest() == r['rgb_sha256'], 'Published RGB sequence differs')
        return first,'public/five/repair/before-0.png',True
    archive = root.parent/'recheck.zip'
    sealed = json.loads((root.parent/'check.json').read_bytes())['recheck']
    check(digest(archive.read_bytes()) == sealed['archive_sha256'], 'Changed recheck')
    key = f"{cell}-{r['index']:04d}"
    with ZipFile(archive) as z:
        run = json.loads(z.read(key+'/record.json'))
        check(all(run[k] == r[k] for k in ('policy_sha256','task','seed','shifted')), 'Wrong recheck')
        seal.trace(z,key,run)
        first = pairs.read_png(z,key+'/rgb-00.png')
    return first,archive.relative_to(ROOT).as_posix()+'#'+key+'/rgb-00.png',run['rgb_sha256']==r['rgb_sha256']


def case(draw,cell,r,first,photo,match,summary,scene=None):
    mode = 'calibration' if scene else 'primary'
    stem = f"d{draw}-{mode}-{cell}-{r['index']+1}"
    path = ('five','five/next','five/frontier')[draw-1]+'/evidence/'
    path += ('stress/'+r['task'] if scene else 'primary/'+cell)+'.jsonl.gz'
    if scene:
        warp,affine = pairs.transform(r['seed'])
        check(np.allclose(affine,r['intervention']['affine'],atol=1e-10,rtol=0)
              and digest(first)==r['opening_sha256'] and digest(warp(first))==r['shown_sha256'],
              'Different camera input')
    ref = dict(id=stem,draw=draw,group=mode,cell=cell,trial=r['index']+1,archive=path,
               summary_sha256=summary,photo=photo,full_rgb_match=match,source=r,scene=scene)
    return ref,first


def camera_cases():
    root = FIVE/'frontier/evidence/stress'
    stamp = json.loads((root.parent/'check.json').read_bytes())['camera']
    p = pairs.BASELINE['paired']
    pulse = layouts.PINS['frontier'][1]
    ids = stress.schedule(pulse,p['tasks'],p['per_task'])
    receipt = dict(root=pulse,protocol_sha256=digest(encode(p)),seeds_sha256=digest(encode(ids)))
    check((root/'protocol.json').read_bytes()==encode(p) and (root/'seed.json').read_bytes()==encode(receipt)
          and stamp['summary_sha256']==digest((root/'summary.json').read_bytes())
          and stamp['photos_sha256']==digest((root/'openings.json').read_bytes()), 'Third camera seal')
    entries = capture_once.read(root,ids)
    capture_once.verify(root,p,ids,entries)
    result = []
    with ZipFile(root/'openings.zip') as z:
        for task in p['tasks']:
            with gzip.open(root/(task+'.jsonl.gz'),'rb') as rows:
                for r in map(json.loads,rows):
                    if r['mode']=='calibration' and not r['ok']:
                        e = entries[task,r['index']]
                        image = capture_once.decode(z,e)
                        path = 'five/frontier/evidence/stress/openings.zip#'+e['file']
                        result.append(case(3,task+'-ood',r,image,path,None,stamp['summary_sha256'],e['scene']))
    check(len(result)==7, 'Unexpected count of third calibration misses')
    return result


def inputs(pilot,running):
    declaration = pairs.plan(False,running)
    programs = {k:digest(p.read_bytes()) for k,p in FILES.items()}
    check(programs['sham']==SHAM and programs['v4']==declaration['policies']['wrist']['sha256'],
          'Changed wrist programs')
    found,refs = [],{}
    for draw,key in enumerate(DRAWS[:2] if pilot else DRAWS,1):
        root,ids,report,sha = layouts.inputs(key)
        refs[key] = sha
        check(report['policy_sha256']==programs[f'v{draw}'] and set(ids)==set(report['cells']), 'Primary inputs')
        for cell,seeds in ids.items():
            for r in failed_rows(root,cell,seeds,report['cells'][cell],report['policy_sha256']):
                found.append(case(draw,cell,r,*primary_photo(draw,root,cell,r),sha))
    if not pilot:
        found.extend(camera_cases())
    names = [ref['id'] for ref,_ in found]
    check(len(names)==len(set(names)) and names[:2]==['d1-primary-shoves-standard-1372','d2-primary-pens-ood-4279'],
          'Unexpected primary cohort')
    plan = dict(schema='five-known-losses-v1',post_hoc=True,primary=False,pilot=pilot,
                cases=names,programs=programs,primary_summaries=refs,
                script_sha256=digest(Path(__file__).read_bytes()),pairs_sha256=digest(Path(pairs.__file__).read_bytes()))
    return plan,found

def setup(ref,first):
    r = ref['source']
    m,d,judge = bench.world(r['task'],r['shifted'],r['seed'])
    state = pairs.state(m,d,judge)
    if ref['scene'] is not None:
        check(state['scene_sha256']==ref['scene'], 'Different camera scene')
    warp = pairs.transform(r['seed'])[0] if ref['group']=='calibration' else lambda img:img
    opening = dict(state=state, raw=digest(first), shown=digest(warp(first)))
    return opening,warp


ORDER = list(FILES)


def frame(z,name,image):
    png = BytesIO()
    pairs.Image.fromarray(image).save(png,format='PNG')
    cue.put(z,name,png.getvalue())


def episode(camera,agent,ref,opening,first,warp):
    events,photos = [],[]
    refused = None
    trail = stressors.Timeline(None)
    class Recorded(bench.Experiment):
        def see(self):
            nonlocal refused
            try:
                raw = camera(self.m,self.d).copy() if photos else first.copy()
                shown = warp(raw)
                events.append([round(self.d.time-self.start,4),'S',digest(shown),digest(raw)])
                photos.append((raw,shown))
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

    r = ref['source']
    game = Recorded(r['task'],r['shifted'],r['seed'],camera,observer=trail)
    state = pairs.state(game.m,game.d,game.judge)
    check(state==opening['state'],'Mismatched start')
    trail(game.m,game.d)
    result = json.loads(json.dumps(game.run(agent),allow_nan=False,default=lambda x:x.item()))
    result.update(index=r['index'],events=events,refused=refused,state_sha256=digest(encode(state)),
                  frames=trail.count,frames_sha256=trail.sha.hexdigest())
    result['row_sha256'] = digest(encode(result))
    return result,photos


def collect(camera,ref,first,programs):
    opening,warp = setup(ref,first)
    doc = dict(reference=ref,opening=opening,order=ORDER)
    buf = BytesIO()
    with ZipFile(buf,'w') as z:
        frame(z,'opening.png',first)
        if ref['scene']:
            frame(z,'delivered.png',warp(first))
        for key in doc['order']:
            wait()
            with Worker(FILES[key],expected_sha256=programs[key]) as agent:
                check(not agent.in_process,'Isolation required')
                result,photos = episode(camera,agent,ref,opening,first,warp)
            doc[key] = result
            for j,(raw,shown) in enumerate(photos[1:],1):
                frame(z,f'{key}/{j:02}.png',raw)
                if ref['scene']:
                    frame(z,f'{key}/{j:02}-delivered.png',shown)
            del photos
            print(ref['id'],key,result['ok'],result['error'] or '',flush=True)
        cue.put(z,'record.json',encode(doc))
    return buf.getvalue()


def inspect(data,ref,first,programs,replay):
    opening,warp = setup(ref,first)
    r = ref['source']
    with ZipFile(BytesIO(data)) as z:
        raw = z.read('record.json')
        doc = json.loads(raw)
        check(encode(doc)==raw and doc['reference']==ref and doc['opening']==opening
              and doc['order']==ORDER and set(doc)=={'reference','opening','order',*ORDER},
              'Changed case or order')
        names = []
        def read(name):
            names.append(name)
            return pairs.read_png(z,name)
        check(np.array_equal(read('opening.png'),first), 'Changed first photo')
        initial = read('delivered.png') if ref['scene'] else first
        check(np.array_equal(initial,warp(first)), 'Changed first input')
        for key in doc['order']:
            run = doc[key]
            check_row(run,ref['cell'],r['index'],r['seed'],programs[key])
            check(run['state_sha256']==digest(encode(opening['state'])),'Different initial state')
            frames = pairs.timeline(run,opening)
            rgb,trace,images = sha256(),sha256(),[]
            for event in run['events']:
                if event[1]=='M':
                    trace.update(b'M'+cue.MOVE.pack(*event[2:]))
                    continue
                j = len(images)
                if j==0:
                    image = initial
                else:
                    source = read(f'{key}/{j:02}.png')
                    image = read(f'{key}/{j:02}-delivered.png') if ref['scene'] else source
                    check(np.array_equal(image,warp(source)) and frames[j]==(digest(image),digest(source)),
                          'Changed camera input')
                images.append(image)
                rgb.update(image)
                trace.update(pairs.HEADER)
                trace.update(image)
            check(rgb.hexdigest()==run['rgb_sha256'] and trace.hexdigest()==run['trace_sha256'],
                  'Changed RGB or trace')
            if replay:
                wait()
                with Worker(FILES[key],expected_sha256=programs[key]) as worker:
                    check(stressors.repeat(worker,images,run), f"RGB replay changed {ref['id']} {key}")
        check(z.namelist()==names+['record.json'],'Missing or extra images')
    return doc


def describe(doc):
    ref = doc['reference']
    r = ref['source']
    original = doc['v'+str(ref['draw'])]
    fields = sorted(k for k in original if k in r and k!='row_sha256' and original[k]!=r[k])
    statuses = {k:doc[k]['ok'] for k in doc['order']}
    row = dict(id=ref['id'],draw=ref['draw'],group=ref['group'],cell=ref['cell'],trial=ref['trial'],
               archive=ref['archive'],seed=r['seed'],source_sha256=r['row_sha256'],ok=statuses,
               rerender_differences=fields,full_rgb_match=ref['full_rgb_match'])
    if r['task']=='pens':
        def stability(result):
            seconds = result['score'].get('settled_s')
            return None if seconds is None else round(seconds*1000)
        row['settled_ms'] = {k:stability(doc[k]) for k in doc['order']}
        row['settled_ms']['published'] = stability(r)
    if r['task']=='shoves':
        row['pushes'] = {k:doc[k]['score'].get('pushes') for k in doc['order']}
    if r['task'] not in ('letters','shoves'):
        def second(key):
            return [e for e in doc[key]['events'] if e[1]=='S'][1:2]
        a,b = second('v4'),second('sham')
        row['same_second_view'] = (a==b) if a and b else None
        row['same_first_move'] = all(len(doc[k]['events'])>1 for k in ('v4','sham')) and (
            doc['v4']['events'][1]==doc['sham']['events'][1] and doc['v4']['events'][1][1]=='M')
    return row

def panel(rows,pilot):
    lines = ['# What happened to the misses?', '',
        '**Post hoc. No scores changed.** These are new closed-loop simulations on known failures.',
        'Each row starts from a sealed setup and a shared opening RGB image. Later images are',
        'rendered live. The same shove plan can hit different letters at different times as',
        'commands change. These rows cannot estimate an overall improvement rate.', '',
        'All source trials failed. The columns show new outcomes, including the original',
        'controller rerun. The sham disables the correction after measuring the wrist.',
        'Neither wrist program takes the extra picture for letters or shoves.', '',
        '| Draw, condition, cell and trial | Seed | 4,050 B | 4,405 B | 4,740 B | 4,796 B | Sham |',
        '| --- | ---: | --- | --- | --- | --- | --- |']
    if pilot:
        lines.insert(2,'**Pilot on the first two draws only.**')
    for x in rows:
        values = ['pass' if x['ok'][k] else 'fail' for k in x['ok']]
        label = f"D{x['draw']} {x['group']} {x['cell']} #{x['trial']}"
        lines.append(f"| [{label}](captures/{x['id']}.zip) | [{x['seed']}](../../../{x['archive']}) | "+' | '.join(values)+' |')
    pens = next(x for x in rows if x['id']=='d2-primary-pens-ood-4279')
    ms = pens['settled_ms']
    lines += ['', 'For pens trial #4279, both markers must satisfy all conditions continuously',
              'for at least 300 ms at the end. Final uninterrupted duration in milliseconds',
              'was '+', '.join(f"{k} {ms[k]}" for k in ['published',*ORDER])+'.',
              'A zero means no qualifying interval at the end. It does not establish which condition failed.',
              '', 'Trial numbers start at one. Archive indices start at zero.',
              'The original primary RGB streams were committed by hash. Opening images',
              'come from the published reconstructions. The calibration images use the',
              'third camera archive and its original misalignment filter.', '']
    for x in rows:
        if x['full_rgb_match'] is False:
            lines.append(f"* {x['id']} has a reconstruction whose full RGB hash differs from the primary.")
        if x['rerender_differences']:
            lines.append(f"* {x['id']} differs from the original log on "+', '.join(x['rerender_differences'])+'.')
        if 'same_first_move' in x and not (x['same_first_move'] and x['same_second_view']):
            lines.append(f"* {x['id']} lacks a matched wrist move or matching second photograph.")
    lines += ['', 'Each ZIP contains record.json with the source row, full scores, movements and',
              'hashes, plus raw RGB and any filtered observations. [Summary](summary.json) and',
              '[method and replay instructions](../../../tools/five/wrist/LOSSES.md).', '']
    return '\n'.join(lines).encode()


def evaluate(out,pilot,write,replay=False):
    wait()
    plan,cases = inputs(pilot,write or replay)
    if write:
        (out/'captures').mkdir(parents=True,exist_ok=True)
        preserve(out/'protocol.json',encode(plan))
    check((out/'protocol.json').read_bytes()==encode(plan),'Protocol mismatch')
    hashes = {'protocol.json':digest(encode(plan))}
    docs = []
    with closing(bench.Camera()) as camera:
        for ref,first in cases:
            wait()
            name = 'captures/'+ref['id']+'.zip'
            path = out/name
            existing = pairs.existing(path) if write else path.read_bytes()
            data = existing if existing is not None else collect(camera,ref,first,plan['programs'])
            if write and not path.exists():
                preserve(path,data)
            docs.append(inspect(data,ref,first,plan['programs'],replay))
            hashes[name] = digest(data)
    rows = list(map(describe,docs))
    results = dict(primary=False,post_hoc=True,pilot=pilot,cases=rows,episodes=sum(len(x['order']) for x in docs))
    def output(name,b):
        if write:
            preserve(out/name,b)
        check((out/name).read_bytes()==b,'Changed '+name)
        hashes[name] = digest(b)
    output('summary.json',encode(results))
    output('records.jsonl.gz',compress(b''.join(map(encode,docs))))
    output('README.md',panel(rows,pilot))
    output('SHA256SUMS',''.join(h+'  '+k+'\n' for k,h in sorted(hashes.items())).encode())
    print('Verified',len(rows),'known failures and',results['episodes'],'new runs. Manifest SHA-256',hashes['SHA256SUMS'])


if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=['run','verify'])
    parser.add_argument('--pilot',action='store_true',help='First two sealed draws only')
    parser.add_argument('--out',type=Path)
    parser.add_argument('--replay',action='store_true',help='Re-execute policy on every saved RGB sequence')
    a = parser.parse_args()
    path = a.out or (DEV/'all-five' if a.pilot else OUT)
    if a.pilot:
        check(path.resolve().is_relative_to(DEV.resolve()),'Keep pilots separate')
    evaluate(path,a.pilot,a.action=='run',a.replay)
