"""Re-run physics on every 500th primary row and every recorded miss.

This follow-up is not part of the original protocol. It never rescues or
overwrites a result. Save one full re-rendering per cell and every miss, and
run the frozen program a second time using only the captured RGB images.
"""
import argparse
from collections import Counter
import gzip
import json
from pathlib import Path
import sys

import numpy as np

FIVE = Path(__file__).resolve().parents[2]/'five'
sys.path.insert(0, str(FIVE))
from bench import Camera, Experiment
from freeze import CELLS, check, digest, encode, load
from isolated import Worker
from verify import report


def recheck(root, out):
    summary = report(root)
    plan, _, _ = load(root, running=True)
    check(summary['episodes']==50000 and plan['per_cell']==5000, 'Full results required')
    out.mkdir(exist_ok=False, parents=True)
    sampled = []
    cam = Camera()
    try:
        with Worker(FIVE/'policy.py',expected_sha256=plan['files']['policy.py']) as worker:
            for cell, (task,shifted) in CELLS.items():
                with gzip.open(root/(cell+'.jsonl.gz'),'rb') as log:
                    for i, line in enumerate(log):
                        row = json.loads(line)
                        if i%500 and row['ok']:
                            continue
                        trial = Experiment(task, shifted, row['seed'], cam, capture=True)
                        result = trial.run(worker)
                        result = json.loads(json.dumps(result,allow_nan=False,default=lambda x:x.item()))
                        changed = [key for key in sorted(result) if result[key]!=row[key]]
                        trace = None
                        if i==0 or not row['ok'] or row['ok']!=result['ok'] or result['error']:
                            trace = f'{cell}-{i:04d}'
                            trial.save(out/trace,result)
                        verification = 'matched'
                        try:
                            worker.verify((np.ascontiguousarray(x) for x in trial.images), result)
                        except Exception as exc:
                            verification = type(exc).__name__+': '+str(exc)[:200]
                        sampled.append(dict(cell=cell, index=i, seed=row['seed'], original=row['ok'],
                            rerun=result['ok'], changed=changed, capture=trace, rgb_replay=verification,
                            original_row_sha256=row['row_sha256'], rerun_trace_sha256=result['trace_sha256']))
                print('Re-rendered',cell,flush=True)
    finally:
        cam.close()
    totals = dict(sample=len(sampled), fixed=100, additional_misses=len(sampled)-100,
                  outcome_matches=sum(x['original']==x['rerun'] for x in sampled),
                  exact_rows=sum(not x['changed'] for x in sampled),
                  rgb_only_matches=sum(x['rgb_replay']=='matched' for x in sampled),
                  changed_fields=dict(Counter(k for x in sampled for k in x['changed'])))
    result = dict(primary=False, policy_sha256=summary['policy_sha256'],
                  source_summary_sha256=digest(encode(summary)), totals=totals, trials=sampled)
    (out/'recheck.json').write_bytes((json.dumps(result,indent=2,sort_keys=True)+'\n').encode())
    print(totals)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--primary', type=Path, default=FIVE/'evidence/primary')
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    recheck(args.primary,args.out)
