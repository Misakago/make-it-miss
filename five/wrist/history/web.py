"""Use the actual renderer with live poses from native Python MuJoCo."""
from run import HERE,FIVE,os,fmt,sha
import subprocess

def packet(m,d,first):
    state={key:getattr(d,key).reshape(-1).tolist() for key in ('geom_xpos','geom_xmat','cam_xpos','cam_xmat')}
    if not first:return dict(d=state)
    head=m.vis.headlight
    assert m.nmat==0 and m.ncam==1 and m.camera('overhead').id==0
    model=dict(cam_fovy=m.cam_fovy.tolist(),nlight=m.nlight,
               vis=dict(headlight={k:getattr(head,k).tolist() for k in ('ambient','diffuse','specular')}))
    model.update({k:getattr(m,k).reshape(-1).tolist() for k in ('light_dir','light_specular','light_diffuse')})
    types={0:'plane',2:'sphere',3:'capsule',4:'ellipsoid',5:'cylinder',6:'box'}
    geoms=[dict(type=types[t],size=sz.tolist(),rgba=rgba.tolist())
           for t,sz,rgba in zip(m.geom_type,m.geom_size,m.geom_rgba,strict=True)]
    return dict(m=model,d=state,geoms=geoms)

class Camera:
    def __init__(self,backend):
        cache=HERE/'tmp'
        cache.mkdir(exist_ok=True)
        env={k:os.environ[k] for k in ('PATH','SYSTEMROOT','WINDIR','PROGRAMFILES','PROGRAMFILES(X86)','LOCALAPPDATA','USERPROFILE','COMSPEC') if k in os.environ}
        env.update(TEMP=str(cache),TMP=str(cache),TMPDIR=str(cache),GOMAXPROCS='1',ESBUILD_WORKER_THREADS='0',UV_THREADPOOL_SIZE='1')
        self.proc=subprocess.Popen(['node','--v8-pool-size=1',str(HERE/'camera.mjs'),backend],
                cwd=FIVE.parent,env=env,stdin=subprocess.PIPE,stdout=subprocess.PIPE)
        self.version=self.proc.stdout.readline().decode().strip()
        self.m=None;self.pose=None
        if not self.version:
            self.close()
            raise RuntimeError('Sensor startup failed')
        print('Sensor',backend,self.version,flush=True)
    def __call__(self,m,d):
        import numpy as np
        p=packet(m,d,m is not self.m)
        if self.pose is not None:
            dx,dy,yaw=self.pose
            state=p['d']
            state['cam_xpos'][0]+=dx
            state['cam_xpos'][1]+=dy
            c,s=np.cos(yaw),np.sin(yaw)
            mat=np.array(state['cam_xmat']).reshape(3,3)
            state['cam_xmat']=(mat@[[c,-s,0],[s,c,0],[0,0,1]]).reshape(-1).tolist()
        self.m=m
        self.proc.stdin.write(fmt(p).encode()+b'\n')
        self.proc.stdin.flush()
        raw=self.proc.stdout.read(1040*768*3)
        if len(raw)!=1040*768*3:raise RuntimeError('Sensor quit')
        return np.frombuffer(raw,dtype=np.uint8).reshape(768,1040,3)
    def close(self):
        self.proc.stdin.close()
        self.proc.stdout.close()
        self.proc.wait(timeout=30)
