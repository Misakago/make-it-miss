"""Development only. No trial selection. Hold-out data never enters this test."""
import json, sys, math,hashlib
from pathlib import Path
import os
root=Path.cwd()
sys.path[0:0]=[str(root/'five'),str(root/'tools/five/repair')]
from bench import Camera,Experiment
from isolated import Worker
from transfer import widen
from stress import frame_filter
import cv2,numpy as np,stress
cv2.setNumThreads(1)
cv2.ocl.setUseOpenCL(False)
stress.np=np
stress.cv2=cv2
import argparse
p=argparse.ArgumentParser()
p.add_argument("candidate",type=Path)
p.add_argument("--start",type=int,default=0)
p.add_argument("--n",type=int,default=48)
p.add_argument("--out",type=Path,required=True)
p.add_argument("--groups",nargs='+',default=['wide','shoves','letters','wide-ood','shoves-ood','letters-ood'])
args=p.parse_args()
assert 0<=args.start<args.start+args.n<1_000_000
assert len(args.candidate.read_bytes())<5000
cam=Camera()
try:
  with args.out.open('x',encoding='utf-8',newline='\n') as output,Worker(args.candidate) as worker:
    for name in args.groups:
        ok=0
        failures=[]
        for seed in range(args.start,args.start+args.n):
            task=name.split('-')[0]
            ex=Experiment('shoves' if task=='wide' else task,name.endswith('-ood'),seed,cam)
            if task=='wide':widen(ex.judge)
            if 'cal' in name:
                warper=frame_filter('calibration',seed,cam(ex.m,ex.d),None,{})
                ex.cam=lambda m,d:warper(cam(m,d))
            row=ex.run(worker)
            print(json.dumps(dict(group=name,**row),default=lambda x:x.item(),allow_nan=False),file=output,flush=True)
            if row['ok']: ok+=1
            else:
                failures.append(seed)
                if len(failures)<=3:print(name,seed,row['error'],row['moves'],row['score'])
        print(name,ok,'/',args.n,failures[:25],flush=True)
finally: cam.close()
