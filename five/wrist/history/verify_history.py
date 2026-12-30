"""Recompute development metrics from full ordered logs. No simulated episodes."""
from pathlib import Path
import argparse
import gzip
import hashlib
import json
import math
import random
import struct
import sys
import zipfile
from run import groups, HERE, FIVE, wait

def sha(b):
    return hashlib.sha256(b).hexdigest()

def require(value,name):
    if not value:raise ValueError(name)

def canonical(item):
    return json.dumps(item,sort_keys=True,indent=2,allow_nan=False).encode()+b'\n'

def checked(group,plan):
    start,n,tasks,modes,variants=groups[group]
    require(plan['group']==group and plan['spec']==list(groups[group]),'Plan '+group)
    for name,h in plan['programs'].items():
        source=(HERE/(name+'.py')).read_bytes()
        require(0<len(source)<=5000 and sha(source)==h,name)
    for name,h in plan['rig'].items():
        require(sha((FIVE/(name+'.py')).read_bytes())==h,name)
    for name,h in plan.get('sources',{}).items():
        require(sha((FIVE.parent/'src/five/live'/name).read_bytes())==h,name)
    raw=gzip.decompress((HERE/'logs'/(group+'.jsonl.gz')).read_bytes())
    rows=list(map(json.loads,raw.splitlines()))
    schedule=[(p,m,s,t) for p in variants for m in modes for s in range(start,start+n) for t in tasks]
    require(len(rows)==len(schedule)==len(set(schedule)),group+' coverage')
    first={}
    for x,key in zip(rows,schedule,strict=True):
        p,mode,seed,task=key
        require((x['controller'],x['mode'],x['seed'],x['task'])==key,'Order')
        r=x['row']
        require(r['task']==task and r['seed']==seed and 48000<=seed<50000 and r['shifted'] is True,'ID')
        require(r['policy_sha256']==plan['programs'][p] and x.get('renderer')==plan.get('sensor'),'Program')
        require(r['views']==len(x['views'])==len(x['images']) and 1<=r['views']<=64,'View count')
        require(r['moves']==len(x['actions'])<=96,'Commands')
        require(sha(b''.join(struct.pack('<B7d',*a[1:]) for a in x['actions']))==r['action_sha256'],'Command digest')
        # Necessary consistency checks on logged quantities, not a new judge.
        valid=(not r['error'] and not r['arms_hit'] and not r['warnings'] and
               r['penetration_mm']<=2 and 0<=r['seconds']<=45.001)
        require(r['ok']==(valid and r['score']['ok']),'End-to-end flag')
        opening=x['opening'],x['images'][0],x['meta']
        require(first.setdefault(key[1:],opening)==opening,'Opening mismatch')
    return raw,rows

def summarize(group,plan):
    raw,rows=checked(group,plan)
    start,n,tasks,modes,variants=plan['spec']
    details={}
    for task in tasks:
        by={p:[x for x in rows if x['task']==task and x['controller']==p] for p in variants}
        details[task]={}
        for p,xs in by.items():
            failures=[x['seed'] for x in xs if not x['row']['ok']]
            stats={'passes':n-len(failures),'failures':failures}
            for ref in ('original','sham'):
                if ref not in by or ref==p or p=='original':continue
                pairs=list(zip(by[ref],xs,strict=True))
                if ref=='sham':
                    require(all(a['actions'][0]==b['actions'][0] and a['views'][:2]==b['views'][:2]==[0,.62]
                                for a,b in pairs),'Wrist controls')
                stats['vs_'+ref]=dict(
                    gains=[a['seed'] for a,b in pairs if not a['row']['ok'] and b['row']['ok']],
                    losses=[a['seed'] for a,b in pairs if a['row']['ok'] and not b['row']['ok']],
                    same_commands=sum(a['row']['action_sha256']==b['row']['action_sha256'] for a,b in pairs))
                if ref=='sham':
                    stats['vs_sham']['same_first_two_frames']=sum(a['images'][:2]==b['images'][:2] for a,b in pairs)
                    stats['vs_sham']['different_second_frame_ids']=[b['seed'] for a,b in pairs if a['images'][1]!=b['images'][1]]
            details[task][p]=stats
    return dict(mode=modes[0],start=start,ids_per_task=n,rows=len(rows),uncompressed_sha256=sha(raw),tasks=details,
                sensor=plan.get('sensor','native'),versions=sorted(set(x['version'] for x in rows if 'version' in x)))

def evidence(spec):
    allfiles={}
    for group in spec['order']:
        _,rows=checked(group,spec['plans'][group])
        for x in rows:
            base=group+'/'+x['task']+'-'+str(x['seed'])+'-'+x['mode']
            allfiles[base+'.png']=(x['opening'],x)
            if not x['row']['ok'] or x['seed']==48000:
                for j,h in enumerate(x['images'][:2]):
                    allfiles[base+'-'+x['controller']+'-'+str(j)+'.png']=(h,None)
    return allfiles

def pixels(spec,archive):
    # Optional. Use the original dependency versions for the image filters.
    wait()
    import cv2,numpy as np,stress
    stress.np,stress.cv2=np,cv2
    cv2.setNumThreads(1)
    cv2.ocl.setUseOpenCL(False)
    require(sha(archive.read_bytes())==spec['zip_sha256'],'Optional ZIP digest')
    expected=evidence(spec)
    with zipfile.ZipFile(archive) as z:
        require(len(z.namelist())==len(expected)==spec['png_count'] and set(z.namelist())==set(expected),'PNG inventory')
        for name,(h,x) in expected.items():
            wait()
            rgb=cv2.cvtColor(cv2.imdecode(np.frombuffer(z.read(name),np.uint8),1),cv2.COLOR_BGR2RGB)
            require(rgb.shape==(768,1040,3) and sha(rgb)==h,name)
            if x is None:continue
            mode=x['mode']
            seed=x['seed']
            if mode=='pose':
                rng=random.Random(3907+seed)
                a=rng.uniform(-math.pi,math.pi)
                require(x['meta']['camera_delta_x_y_yaw']==[.003*math.cos(a),.003*math.sin(a),math.radians(rng.choice([-.6,.6]))],'Pose')
                out=rgb
            elif mode=='broad':
                rng=random.Random(104729+seed)
                yaw=rng.uniform(-1.4,1.4)
                r,t=rng.uniform(0,10),rng.uniform(0,math.tau)
                a=cv2.getRotationMatrix2D((519.5,383.5),yaw,1.)
                a[:,2]+=[r*math.cos(t),r*math.sin(t)]
                require(np.allclose(a,x['meta']['affine'],rtol=0,atol=1e-9),'Affine')
                out=cv2.warpAffine(rgb,np.array(x['meta']['affine']),(1040,768),borderMode=cv2.BORDER_REPLICATE)
            else:
                meta={}
                out=stress.frame_filter(mode,seed,rgb,None,meta)(rgb)
                if mode=='stickers':
                    require(json.loads(json.dumps(meta['spots']))==x['meta']['spots'] and meta['visible']==x['meta']['visible'][:1],'Stickers')
            require(sha(out)==x['images'][0],name+' delivered opening')
        for local,remote in spec['included'].items():
            require((HERE/'frames'/local).read_bytes()==z.read(remote),'Included frame '+local)
            task,seed,number=local.removesuffix('.png').split('-')
            group=remote.split('/')[0]
            if group=='corrected':group='silhouette'
            _,rows=checked(group,spec['plans'][group])
            matching=next(r for r in rows if r['seed']==int(seed) and r['task']==task and r['controller']=='C')
            require(matching['images'][int(number)]==expected[remote][0],'Candidate image '+local)
    print('Verified PNGs and opening frames:',len(expected))

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--images',type=Path)
    args=parser.parse_args()
    spec=json.loads((HERE/'manifest.json').read_bytes())
    for name,h in spec['sha256'].items():
        require(sha((HERE/name).read_bytes())==h,'File digest: '+name)
    require((FIVE/'frontier/policy.py').read_bytes()==(HERE/'original.py').read_bytes(),'Original')
    require(len(spec['order'])==len(groups) and set(spec['order'])==set(spec['plans'])==set(groups),'Groups')
    stats={name:summarize(name,spec['plans'][name]) for name in spec['order']}
    require(canonical(stats)==(HERE/'results.json').read_bytes(),'Computed results')
    print('Verified',sum(s['rows'] for s in stats.values()),'development runs in',len(stats),'groups')
    for name in spec['order']:
        tx=stats[name]['tasks']
        counts={p:sum(t[p]['passes'] for t in tx.values()) for p in spec['plans'][name]['spec'][-1]}
        print(name,'out of',len(tx)*stats[name]['ids_per_task'],counts)
    if args.images:pixels(spec,args.images)

if __name__=='__main__':main()
