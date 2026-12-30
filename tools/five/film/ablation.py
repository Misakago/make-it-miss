"""Re-render the first shoves layout from the follow-up camera experiment.

Save both observer views, with direct comparisons to the archived outcome.
The two controllers receive the same first RGB photo. Interventions change
the later commands, which can also change whether another push is triggered.
"""
import gzip
import json
from pathlib import Path
import sys
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[3]
sys.path[:0] = [str(ROOT/'tools/five'), str(ROOT/'five')]
from capture_once import Camera, read
from poses import Recorder
from freeze import check, digest
from isolated import Worker
import stress
import bench

FOLDER = ROOT/'five/evidence/stress'
DEST = ROOT/'.render/five-mix/pair'


def run():
    plan = stress.read_plan(FOLDER, True)
    ids = stress.inputs(FOLDER,plan)
    entries = read(FOLDER,ids)
    stress.report(FOLDER,plan,ids,False)
    seed = ids['shoves'][0]
    with gzip.open(FOLDER/'shoves.jsonl.gz','rb') as f:
        rows = {r['mode']: r for r in map(json.loads,f) if r['index']==0}
    DEST.mkdir(exist_ok=True, parents=True)
    native = bench.Camera()
    results = {}
    try:
        with ZipFile(FOLDER/'openings.zip') as photos, Worker(ROOT/'five/policy.py',
                                             expected_sha256=plan['main']['files']['policy.py']) as w:
            cam = Camera(native, photos, entries)
            for mode in ('native','frozen'):
                rec = Recorder()
                scene = bench.Experiment('shoves', True, seed, cam, observer=rec, capture=True)
                rec(scene.m,scene.d)
                first = cam(scene.m,scene.d)
                check(digest(first)==rows[mode]['opening_sha256'], 'Opening differs')
                change = stress.frame_filter(mode, seed, first, None, {})
                scene.cam = lambda m,d: change(cam(m,d))
                current = scene.run(w)
                current = json.loads(json.dumps(current, allow_nan=False, default=lambda v:v.item()))
                check(current['ok']==rows[mode]['ok'], 'A different outcome was observed')
                changes = sorted(k for k in current if current[k]!=rows[mode][k])
                check(digest(scene.images[0])==digest(first), 'Wrong camera input')
                if mode=='frozen':
                    check(all(digest(im)==digest(first) for im in scene.images), 'Unfrozen photo')
                w.verify(scene.images,current)
                meta=dict(task='shoves',result=current,actions=scene.actions,views=scene.views,
                          condition=mode,opening_sha256=digest(first),experiment='camera-follow-up')
                archive=rec.save(DEST/(mode+'.r5z'),meta=meta)
                results[mode]=dict(source_row_sha256=rows[mode]['row_sha256'],seed=seed,
                    source_index=0,changed_on_replay=changes,result=current,**archive)
                print(mode,seed,current['views'],current['moves'],current['ok'],changes)
    finally:
        native.close()
    (DEST/'comparison.json').write_bytes((json.dumps(results,sort_keys=True,indent=2)+'\n').encode())


if __name__=='__main__':
    run()
