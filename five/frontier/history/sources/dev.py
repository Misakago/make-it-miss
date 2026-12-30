"""Development-only, single-process paired simulations. Never issue registered draws."""
import os,sys,ctypes,pathlib,json,time,collections
from pathlib import Path

def memory():
    buf=(ctypes.c_uint64*8)()
    buf[0]=64
    assert ctypes.windll.kernel32.GlobalMemoryStatusEx(buf)
    return buf[2]/2**30

if memory()<=1.2: raise SystemExit("Available physical memory <= 1.2 GiB; stopped")
os.environ['OMP_NUM_THREADS']=os.environ['OPENBLAS_NUM_THREADS']=os.environ['MKL_NUM_THREADS']='1'
sys.path[:0]=['five','tools/five/repair']
import cv2, bench, cue, isolated
cv2.setNumThreads(1)
cv2.ocl.setUseOpenCL(False)
HERE=Path(__file__).resolve().parent
name,start,count=sys.argv[1:]
start,count=int(start),int(count)
assert start>=0 and 0<count<=500 and start+count<1000000
program=HERE/(name+'.py')
archive=HERE/f"{name}-{start}-{count}.jsonl"
clock=time.monotonic()
def measured(seed,mode):
    game=bench.Experiment('earbuds',bool(seed%2),seed,sensor)
    cue.paint(game.m,mode)
    row=game.run(controller)
    row['paint']=mode
    return row
def report(n):
    print(n,round(time.monotonic()-clock,2),'s',round(memory(),3),'GiB',dict(tallies),flush=True)
tallies=collections.Counter()
sensor=bench.Camera()
try:
    with isolated.Worker(program,in_process=True) as controller, archive.open('x') as out:
        print('dev',program.name,len(controller.raw),controller.sha256,flush=True)
        ran=0
        for seed in range(start,start+count):
            if memory()<=1.2:
                print('memory limit reached');break
            for mode in cue.ordered(seed//2):
                row=measured(seed,mode)
                print(json.dumps(row,sort_keys=True,allow_nan=False,default=lambda x:x.item()),file=out,flush=True)
                tallies[mode,int(row['shifted']),int(row['ok'])]+=1
                if not row['ok']: print('miss',seed,mode,row['error'],row['moves'],row['score'],flush=True)
            ran+=1
            if ran%10==0:report(ran)
        report(ran)
finally:sensor.close()
