"""Exploratory, unscored local comparisons. No production archives are used."""
from pathlib import Path
import os,sys,json,time,ctypes,hashlib,struct,math,random,gc
HERE=Path(__file__).resolve().parent
FIVE=next(p/'five' for p in HERE.parents if (p/'five/frontier/policy.py').is_file())
sys.path.insert(0,str(FIVE))
for k in ['OMP_NUM_THREADS','MKL_NUM_THREADS','OPENBLAS_NUM_THREADS','OPENCV_FOR_THREADS_NUM','NUMEXPR_NUM_THREADS']:os.environ[k]='1'
def gb():
    if os.name=='nt':
        m=(ctypes.c_uint64*8)()
        m[0]=ctypes.sizeof(m)
        assert ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m))
        return m[2]/(1<<30)
    return os.sysconf('SC_AVPHYS_PAGES')*os.sysconf('SC_PAGESIZE')/(1<<30)
def wait():
    n=0
    while gb()<1.7:
        if n%8==0:print('Yielding, RAM',round(gb(),3),'GiB',flush=True)
        n+=1
        time.sleep(5)
sha=lambda data:hashlib.sha256(data).hexdigest()
fmt=lambda a:json.dumps(a,sort_keys=True,separators=(',',':'),allow_nan=False)
tasks=['earbuds','cube','pens']
all_tasks=tasks+['letters','shoves']
groups={
    'pilot':(48000,12,tasks,['calibration'],['original','A']),
    'corrected':(48000,12,tasks,['calibration'],['original','B']),
    'silhouette':(48000,12,tasks,['calibration'],['original','C']),
    'native':(48012,6,all_tasks,['native'],['original','C']),
    'check':(48020,24,tasks,['calibration'],['original','sham','C']),
    'vary':(48044,12,tasks,['broad'],['original','sham','C']),
    'other':(48018,2,['letters','shoves'],['calibration'],['original','C']),
    'dim':(48056,5,all_tasks,['dim'],['C']),
    'stickers':(48061,5,all_tasks,['stickers'],['C']),
    'larger':(48066,6,all_tasks,['broad'],['C']),
    'allfive':(48072,8,all_tasks,['calibration'],['C']),
}
for sensor in ['cpu','webgl']:
    groups[sensor+'cal']=(48080,2,all_tasks,['calibration'],['C'])
    groups[sensor+'base']=(48082,1,all_tasks,['native'],['C'])
    groups[sensor+'dim']=(48083,1,all_tasks,['dim'],['C'])
    groups[sensor+'stickers']=(48084,1,all_tasks,['stickers'],['C'])
    groups[sensor+'pose']=(48085,2,all_tasks,['pose'],['C'])

def episode(task,seed,mode,cam,w,label,folder):
    ex=bench.Experiment(task,True,seed,cam,capture=True)
    if mode=='pose':
        rng=random.Random(3907+seed)
        phi=rng.uniform(-math.pi,math.pi)
        cam.pose=[.003*math.cos(phi),.003*math.sin(phi),math.radians(rng.choice([-.6,.6]))]
    firstfile=folder/f'{task}-{seed}-{mode}.png'
    if firstfile.is_file():
        first=cv2.cvtColor(cv2.imread(str(firstfile)),cv2.COLOR_BGR2RGB)
    else:
        first=cam(ex.m,ex.d)
        firstfile.write_bytes(cv2.imencode('.png',cv2.cvtColor(first,cv2.COLOR_RGB2BGR))[1])
    meta={}
    if mode=='pose':
        meta['camera_delta_x_y_yaw']=cam.pose
        transform=lambda image:image
    elif mode=='broad':
        rng=random.Random(104729+seed)
        angle=rng.uniform(-1.4,1.4)
        scale,t=rng.uniform(0,10),rng.uniform(0,math.tau)
        A=cv2.getRotationMatrix2D((519.5,383.5),angle,1.)
        A[:,2]+=[scale*math.cos(t),scale*math.sin(t)]
        meta['affine']=A.tolist()
        transform=lambda rgb:cv2.warpAffine(rgb,A,(1040,768),borderMode=cv2.BORDER_REPLICATE)
    else:
        transform=stress.frame_filter(mode,seed,first,None,meta)
    ex.cam=lambda m,d:transform(first if not ex.images else cam(m,d))
    row=ex.run(w)
    assert len(ex.images)>=1
    if not row['ok'] or seed==48000:
        for j,f in enumerate(ex.images[:2]):
            (folder/f'{task}-{seed}-{mode}-{label}-{j}.png').write_bytes(cv2.imencode('.png',cv2.cvtColor(f,cv2.COLOR_RGB2BGR))[1])
    return dict(task=task,seed=seed,mode=mode,controller=label,opening=sha(first),meta=meta,row=row,views=ex.views,images=list(map(sha,ex.images)),actions=ex.actions)

def run(group):
    global cv2,bench,stress
    wait()
    import cv2,bench,stress,numpy as np,isolated
    cv2.setNumThreads(1)
    cv2.ocl.setUseOpenCL(False)
    stress.np,stress.cv2=np,cv2
    folder=HERE/group
    folder.mkdir(exist_ok=True)
    path=folder/'events.jsonl'
    start,count,ts,modes,policies=groups[group]
    assert start>=48000 and start+count<=50000
    details=dict(group=group,spec=groups[group],python=sys.version,numpy=np.__version__,opencv=cv2.__version__,mujoco=bench.mj.__version__,
                 programs={p:sha((HERE/f'{p}.py').read_bytes()) for p in policies},
                 rig={p:sha((FIVE/f'{p}.py').read_bytes()) for p in ['robot','isolated','bench','letters','cube','pens','earbuds','stress']})
    backend=next((k for k in ('cpu','webgl') if group.startswith(k)),None)
    if backend:
        details.update(sensor=backend,sources={p:sha((FIVE.parent/'src/five/live'/p).read_bytes()) for p in ['sensor.ts','cpu.ts']})
    if (folder/'plan.json').exists():assert (folder/'plan.json').read_text()==fmt(details)
    else:(folder/'plan.json').write_text(fmt(details))
    current=path.read_text().splitlines() if path.exists() else []
    idx=0
    for p in policies:
        worker=cam=None
        try:
            for mode in modes:
                for seed in range(start,start+count):
                    for task in ts:
                        idx+=1
                        if idx<=len(current):continue
                        if gb()<1.7:
                            if worker:worker.close()
                            if cam:cam.close()
                            worker=cam=None
                            gc.collect()
                            wait()
                        if not cam:
                            if backend:
                                from web import Camera
                                while gb()<(2.15 if backend=='webgl' else 1.92):
                                    print('Waiting for renderer headroom',gb(),flush=True)
                                    time.sleep(15)
                                cam=Camera(backend)
                            else:cam=bench.Camera()
                            worker=isolated.Worker(HERE/f'{p}.py',expected_sha256=details['programs'][p])
                        if gb()<1.7:
                            cam.close()
                            worker.close()
                            raise SystemExit('Low RAM at setup, rerun the same command.')
                        item=episode(task,seed,mode,cam,worker,p,folder)
                        if backend:item.update(renderer=backend,version=cam.version)
                        with path.open('ab') as f:f.write((fmt(item)+'\n').encode())
                        if not item['row']['ok'] or idx%12==0:print(idx,p,seed,task,item['row']['ok'],item['row']['error'],round(gb(),2),'GiB',flush=True)
        finally:
            if worker:worker.close()
            if cam:cam.close()
    verify(group)

def verify(group):
    folder=HERE/group
    plan=json.loads((folder/'plan.json').read_text())
    start,count,ts,modes,policies=plan['spec']
    for p,h in plan['programs'].items():assert sha((HERE/f'{p}.py').read_bytes())==h
    for p,h in plan['rig'].items():assert sha((FIVE/f'{p}.py').read_bytes())==h
    data=(folder/'events.jsonl').read_bytes()
    records=list(map(json.loads,data.splitlines()))
    order=[(p,mode,seed,task) for p in policies for mode in modes for seed in range(start,start+count) for task in ts]
    assert len(records)==len(order)
    lookup={}
    for a,key in zip(records,order):
        r=a['row']
        assert (a['controller'],a['mode'],a['seed'],a['task'])==key
        assert r['seed']==a['seed'] and r['task']==a['task'] and r['shifted']
        assert r['views']==len(a['views'])==len(a['images']) and r['moves']==len(a['actions'])
        assert r['action_sha256']==sha(b''.join(struct.pack('<B7d',*m[1:]) for m in a['actions']))
        assert r['policy_sha256']==plan['programs'][a['controller']]
        assert key not in lookup
        lookup[key]=a
    print(group,len(records),sha(data))
    for mode in modes:
        for task in ts:
            if len(policies)==1:
                print(mode,task,count,policies[0],sum(lookup[policies[0],mode,k,task]['row']['ok'] for k in range(start,start+count)))
            for p in policies[1:]:
                pairs=[(lookup[policies[0],mode,seed,task],lookup[p,mode,seed,task]) for seed in range(start,start+count)]
                assert all(a['opening']==b['opening'] and a['images'][0]==b['images'][0] and a['meta']==b['meta'] for a,b in pairs)
                hits=lambda k:sum(x[k]['row']['ok'] for x in pairs)
                changes=lambda k:[a['seed'] for a,b in pairs if a['row']['ok']==k and b['row']['ok']!=k]
                same=sum(a['row']['action_sha256']==b['row']['action_sha256'] for a,b in pairs)
                print(mode,task,count,policies[0],hits(0),p,hits(1),'gains',changes(False),'losses',changes(True),'same moves',same)
if __name__=='__main__':
    for k in sys.argv[2:]:{'verify':verify,'run':run}[sys.argv[1]](k)
