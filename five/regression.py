"""Replay development failures with historical programs on the current rig.

Seed IDs here are developer counterexamples, never scored as holdouts.
This script measures whether the patch transfers to the present simulator.
"""
import argparse
from collections import defaultdict
from pathlib import Path
import json

from bench import Camera, Experiment, ROOT
from isolated import Worker

CHECKS = [
    ('01_once',    'shoves', True, 1),
    ('02_rescan',  'shoves', False, 9),
    ('03_narrow',  'shoves', False, 9),
    ('04_edge',    'shoves', False, 171),
    ('04_edge',    'shoves', True, 85),
    ('06_axial',   'letters',True, 196),
    ('07_refresh', 'earbuds',False,4),
    ('08_shadow',  'shoves', True, 286),
]


def regression(out=None):
    history = ROOT/'history'
    rows = []
    jobs = defaultdict(list)
    for name,task,shift,seed in CHECKS:
        spec = (task,shift,seed)
        jobs[history/(name+'.py')].append(spec)
        if spec not in jobs[ROOT/'policy.py']:
            jobs[ROOT/'policy.py'].append(spec)
    cam = Camera()
    try:
        for policy, tests in jobs.items():
            with Worker(policy) as w:
                for task,shift,seed in tests:
                    ex = Experiment(task,shift,seed,cam,capture=bool(out))
                    r = ex.run(w)
                    label = f"{policy.stem}-{task}-{'ood' if shift else 'standard'}-{seed}"
                    print(label, 'pass' if r['ok'] else 'miss',r['error'] or '')
                    rows.append(dict(version=policy.stem,**r))
                    if out:
                        ex.save(out/label,r)
    finally:
        cam.close()
    if out:
        (out/'comparison.json').write_text(json.dumps(rows,indent=2),encoding='utf-8')
    if not all(r['ok'] for r in rows if r['version']=='policy'):
        raise RuntimeError('Current controller regressed on a development case')
    return rows


if __name__=="__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--out', type=Path)
    regression(p.parse_args().out)
