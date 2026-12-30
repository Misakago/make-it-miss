"""Windows checkpoint recovery without editing or importing control code.

A scanner may temporarily lock an existing JSONL file. If the registered
evaluator has already flushed a longer snapshot and its final rename failed,
complete ONLY that rename. An extension must match the old bytes exactly and
all checksums and assigned indices are validated first. No simulated row is
discarded, changed or selected by its outcome. The separate child always runs
the original registered command and rechecks the shards.
"""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
import time

FIVE = Path(__file__).resolve().parents[2]/'five'
sys.path.insert(0,str(FIVE))
from freeze import check, encode, load
from verify import read_shard
import stress


def finish(root, primary):
    pending = sorted((root/'shards').rglob('*.jsonl.writing'))
    if not pending:
        return 0
    plan, _, seeds = load(primary,running=True)
    controller = plan['files']['policy.py']
    if root!=primary:
        ids = stress.inputs(root,stress.read_plan(root,True),primary=primary)
    for tmp in pending:
        path = tmp.with_suffix('')
        old = path.read_bytes() if path.exists() else b''
        new = tmp.read_bytes()
        check(new.startswith(old) and new.count(b'\n') == old.count(b'\n')+1,
              'New checkpoint must add exactly one row')
        if root==primary:
            cell = path.parent.name
            read_shard(tmp,cell,int(path.stem),seeds[cell],controller,partial=True)
        else:
            task, idx = path.stem.split('-')
            rows = [json.loads(line) for line in new.splitlines()]
            check(len(rows)<=len(stress.MODES) and new==b''.join(map(encode,rows)), 'Malformed shard')
            for row,mode in zip(rows,stress.MODES):
                stress.validate(row,task,int(idx),ids[task],mode,controller)
        for i in range(20):
            try:
                os.replace(tmp,path)
                break
            except PermissionError:
                if i==19:
                    raise
                time.sleep(.2)
        check(path.read_bytes()==new,'Checkpoint bytes changed')
        print('Committed the pending row in', path.name, flush=True)
    return len(pending)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--primary',type=Path,default=FIVE/'runs'/'primary')
    p.add_argument('--stress',type=Path)
    p.add_argument('--jobs',type=int,default=5)
    args = p.parse_args()
    primary=args.primary.resolve()
    root=args.stress.resolve() if args.stress else primary
    cmd=[sys.executable,'-B','-u']
    if args.stress:
        _,draw,_=load(primary,running=True)
        cmd.extend([FIVE/'stress.py','run','--primary',primary,'--root',draw['root']])
    else:
        cmd.append(FIVE/'evaluate.py')
    cmd.extend(['--out',root,'--jobs',str(args.jobs)])
    # Only run this after the interrupted process has released its writer lock.
    finish(root,primary)
    while True:
        run=subprocess.run(cmd,stderr=subprocess.PIPE,text=True)
        if not run.returncode:
            return
        if 'PermissionError' not in run.stderr or '.jsonl.writing' not in run.stderr or not finish(root,primary):
            sys.stderr.write(run.stderr)
            raise SystemExit(run.returncode)


if __name__=='__main__':
    main()
