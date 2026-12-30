"""Reproduce one primary row or replay its RGB sequence without a simulator."""
import argparse
import gzip
import json
from pathlib import Path

import numpy as np
from PIL import Image

from freeze import HERE, CELLS, check, load
from isolated import Worker
from verify import check_row


def pick(folder, cell, i):
    plan, _, seeds = load(folder)
    check(0 <= i < plan['per_cell'], 'Invalid zero-based index')
    path = folder / (cell+'.jsonl.gz')
    with gzip.open(path,'rb') as f:
        for n, line in enumerate(f):
            if n==i:
                row = json.loads(line)
                check_row(row,cell,i,seeds[cell][i],plan['files']['policy.py'])
                return row
    raise ValueError('Missing row')


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--results',type=Path,default=HERE/'evidence'/'primary')
    p.add_argument('--cell',choices=CELLS)
    p.add_argument('--index',type=int,default=0)
    p.add_argument('--save',type=Path,help="Save the locally reproduced record and camera pixels")
    p.add_argument('--pixels',type=Path,help="Re-execute using only the saved input PNGs")
    p.add_argument('--strict',action='store_true',help='Also require all pixel and floating-point hashes')
    args = p.parse_args()
    if args.pixels:
        path = args.pixels
        record = json.loads((path/'record.json').read_bytes())
        with Worker(HERE/'policy.py',expected_sha256=record['policy_sha256']) as worker:
            images = (np.asarray(Image.open(path/f'rgb-{i:02d}.png').convert('RGB'))
                      for i in range(record['views']))
            print(json.dumps(worker.verify(images,record),indent=2))
        return
    if not args.cell:
        p.error("Specify --cell or --pixels")
    from bench import Camera, Experiment
    row = pick(args.results,args.cell,args.index)
    cam = Camera()
    try:
        with Worker(HERE/'policy.py',expected_sha256=row['policy_sha256']) as w:
            ex = Experiment(row['task'], row['shifted'], row['seed'], cam, capture=bool(args.save))
            result = ex.run(w)
            if args.save:
                ex.save(args.save,result)
    finally:
        cam.close()
    changed = [k for k in result if result[k] != row[k]]
    print(json.dumps(dict(recorded=row['ok'],reproduced=result['ok'],different_fields=changed,
                          score=result['score']),indent=2))
    check(result['ok']==row['ok'],"Different outcome on this runtime")
    if args.strict:
        check(not changed,"Different trace or measurements")


if __name__=='__main__':
    main()
