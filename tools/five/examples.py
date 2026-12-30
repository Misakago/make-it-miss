"""Create the built-in development examples from real, isolated RGB executions.

Regenerate only from the project root with the five/requirements.txt runtime.
No holdout seed, reward-directed search or best-of selection.
"""
from hashlib import sha256
import json
from pathlib import Path
import sys
from PIL import Image
from poses import Recorder,read

PROJECT = Path(__file__).resolve().parents[2]
sys.path.insert(0,str(PROJECT/'five'))
from bench import Camera,Experiment,TASKS
from isolated import Worker

OUT=PROJECT/'public'/'five'/'examples'
ROOT=PROJECT/'five'


def sample(key,task,shifted,worker,cam):
    rec = Recorder()
    ex = Experiment(task,shifted,1,cam,observer=rec,capture=True)
    rec(ex.m,ex.d)
    row = ex.run(worker)
    worker.verify(ex.images,row)
    meta=dict(task=task,development=True,result=row,actions=ex.actions,views=ex.views)
    path = OUT/(key+'.r5z')
    item = rec.save(path,meta=meta)
    read(path,item['sha256'])
    item['images']=[]
    for i,a in enumerate(ex.images):
        name=f'{key}-{i}.png'
        file = OUT/name
        Image.fromarray(a).save(file)
        item['images'].append(dict(file=name,sha256=sha256(file.read_bytes()).hexdigest()))
    print(key,row['ok'],row['moves'],row['views'],row['score'].get('pushes',[]))
    return item,meta


def main():
    OUT.mkdir(parents=True,exist_ok=True)
    cam=Camera()
    manifest={}
    history=[]
    try:
        with Worker(ROOT/'policy.py') as worker:
            for task in TASKS:
                for shifted in [False,True]:
                    key=task+('-ood' if shifted else '-standard')
                    manifest[key],_=sample(key,task,shifted,worker,cam)
        for file,key in [('01_once.py','once'),('02_rescan.py','rescan')]:
            with Worker(ROOT/'history'/file) as worker:
                item,meta=sample(key,'shoves',True,worker,cam)
                history.append(meta)
                manifest[key]=item
        before,after=history
        assert before['actions']==after['actions'][:len(before['actions'])]
        assert before['result']['score']['pushes']==after['result']['score']['pushes']
        assert not before['result']['ok'] and after['result']['ok']
        assert manifest['once']['images'][0]['sha256']==manifest['rescan']['images'][0]['sha256']
        (OUT/'manifest.json').write_bytes((json.dumps(manifest,indent=2)+'\n').encode())
    finally:
        cam.close()


if __name__=='__main__':
    main()
