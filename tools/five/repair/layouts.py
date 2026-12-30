"""Post hoc XY strata for every published shifted start. No simulation or rescore.

Run from the repository root with the registered NumPy version.
    python -B tools/five/repair/layouts.py [--revision | --frontier] [--write]
The default checks the existing report byte for byte. --write creates it.
"""
import argparse
import gzip
import json
from importlib import import_module
from math import dist
from pathlib import Path
import sys
from xml.etree import ElementTree as ET

import numpy as np

sys.dont_write_bytecode = True
FIVE = Path(__file__).resolve().parents[3] / 'five'
OUT = FIVE/'analysis/layouts'
sys.path.insert(0, str(FIVE))
from freeze import check, derive, digest, encode
from verify import check_row

# Public registrations and drand randomness, pinned independently of the rows.
PINS = {
    'original': ('5c050bd3e6267bbe4034a46341c1dd40d6dc5ae2a5e8809895a94d81a1d8ecc9',
                 '96419d96c361574d19679cef54220733b17623517724abacd9c0634253c67ba1'),
    'revision': ('0d25a5768b31e85f015ae0dd1043bb367e1f7cfc2a1b889134b36b941ebc8e84',
                 'b1e6136c05969affecf21b96af4b45ee0cc4cb329053c5996d475d05ddf038b6'),
    'frontier': ('ffd83462b491662b794f3b449ae4663b9c5974090ffae708d661a8420573eb12',
                 '1ac20ea1f968f29411ece240f991c39de3c8227f4958ff8ff802f1b69f7c2f38'),
}
# Standard horizontal bounds for each top-level scene body, in millimetres.
# Buds swap sides. Their bounds use |x| with one centre required on each side.
BOUNDS = {
    'letters': {k: (-194, 194, 24, 114) for k in 'JEPA'},
    'cube': {'cube': (-42, 42, -22, 22)},
    'pens': {'cup': (-107, 107, 40, 95), 'red': (-170, 170, -110, 26),
             'blue': (-170, 170, -110, 26)},
    'earbuds': {'bud0': (53, 157, -125, -21), 'bud1': (53, 157, -125, -21),
                'dock': (-60, 60, 56, 82)},
}
SHIFT = {'letters': (5, 23), 'cube': (5, 52), 'pens': (5, 15), 'earbuds': (12, 12)}
GROUPS = ('within', 'spacing_only', 'outside_centres')


def inputs(version):
    src = {'original': FIVE, 'revision': FIVE/'next', 'frontier': FIVE/'frontier'}[version]
    root = src/'evidence/primary'
    reg_sha, pulse = PINS[version]
    raw = (src/'registration.json').read_bytes()
    check(digest(raw) == reg_sha, 'Registration mismatch')
    reg = json.loads(raw)
    plan = reg['primary']
    check((root/'protocol.json').read_bytes() == encode(plan) and
          reg['primary_sha256'] == digest(encode(plan)), 'Protocol mismatch')
    for name, sha in plan['files'].items():
        path = (src if name == 'policy.py' else FIVE)/name
        check(digest(path.read_bytes()) == sha, 'Changed source '+name)
    check(np.__version__ == plan['runtime']['packages']['numpy'], 'Use the registered NumPy')
    beacon = json.loads((root/'beacon.json').read_bytes())
    check(beacon['round'] == reg['round'] and beacon['randomness'] == pulse, 'Draw mismatch')
    ids = derive(pulse, plan['per_cell'])
    receipt = dict(root=pulse, source='drand', round=reg['round'],
                   protocol_sha256=reg['primary_sha256'], seeds_sha256=digest(encode(ids)))
    check((root/'seed.json').read_bytes() == encode(receipt), 'Schedule mismatch')
    summary = (root/'summary.json').read_bytes()
    seal = json.loads((root.parent/'check.json').read_bytes())
    if version != 'original':
        seal = seal['primary']
    check(digest(summary) == seal['summary_sha256'], 'Unsealed summary')
    if version == 'original':
        check(digest(summary) == 'dcc1daeb9a0fe89d8f7c194956998007db8d044a434e769a9b2d7a0c9540a6ad',
              'Original summary mismatch')
    public = json.loads(summary)
    check(public['policy_sha256'] == plan['files']['policy.py'] and
          public['seed_sha256'] == digest(encode(receipt)), 'Wrong summary')
    return root, ids, public, digest(summary)


def centres(family, seed, shifted):
    # Match bench.world's object stream. Parse the exact frozen scene XML before
    # any 120 ms settling. The two other RNG streams never set object positions.
    rng = np.random.default_rng(np.random.SeedSequence(seed).spawn(3)[0])
    xml = import_module(family).scene(rng, shifted)
    top = ET.fromstring('<scene>'+xml+'</scene>').findall('body')
    xy = {b.attrib['name']: tuple(float(v)*1000 for v in b.attrib['pos'].split()[:2]) for b in top}
    check(len(top) == len(xy) and xy.keys() == BOUNDS[family].keys(), 'Unexpected bodies')
    return xy


def classify(family, xy):
    outside = False
    for name, (left, right, low, high) in BOUNDS[family].items():
        x, y = xy[name]
        if name.startswith('bud'):
            x = abs(x)
        outside |= not (left <= x <= right and low <= y <= high)
    spacing = False
    if family == 'letters':
        spacing = any(dist(xy[a], xy[b]) < 101 for i,a in enumerate('JEPA') for b in 'JEPA'[:i])
    elif family == 'pens':
        spacing = (dist(xy['red'], xy['blue']) <= 175 or
                   min(dist(xy[k], xy['cup']) for k in ('red','blue')) <= 155)
    elif family == 'earbuds':
        check(xy['bud0'][0]*xy['bud1'][0] < 0, 'Expected one bud on each side')
    return 'outside_centres' if outside else 'spacing_only' if spacing else 'within'


def analyse(root, cell, ids, meta, policy):
    task = cell.split('-')[0]
    family = 'letters' if task == 'shoves' else task
    lo, hi = SHIFT[family]
    compressed = (root/(cell+'.jsonl.gz')).read_bytes()
    check(digest(compressed) == meta['gzip_sha256'], 'Archive mismatch')
    raw = gzip.decompress(compressed)
    check(digest(raw) == meta['rows_sha256'], 'Row archive mismatch')
    rows = raw.splitlines()
    check(len(rows) == meta['n'] == len(ids) == 5000, 'Incomplete cell')
    groups = {key:dict(n=0, success=0) for key in GROUPS}
    labels, distances = [], []
    for i, (line,seed) in enumerate(zip(rows,ids)):
        row = json.loads(line)
        check_row(row, cell, i, seed, policy)
        nominal = centres(family, seed, False)
        check(classify(family, nominal) == 'within', f'Invalid reference at {cell} {i}')
        actual = centres(family, seed, True)
        for obj,p in nominal.items():
            mm = dist(p, actual[obj])
            # The earbuds serializer prints positions to ten significant digits.
            check(lo-1e-6 <= mm <= hi+1e-6, f'Shift out of bounds at {cell} {i} {obj}')
            distances.append(mm)
        label = classify(family, actual)
        labels.append(label)
        groups[label]['n'] += 1
        groups[label]['success'] += row['ok']
    check(sum(x['success'] for x in groups.values()) == meta['success'], 'Count mismatch')
    print(cell, *(f"{key} {v['success']}/{v['n']}" for key,v in groups.items()), flush=True)
    return dict(groups=groups, centres=len(distances), rows_sha256=meta['rows_sha256'],
                ordered_labels_sha256=digest(encode(labels)),
                min_mm=round(min(distances), 3), max_mm=round(max(distances), 3))


def main():
    p = argparse.ArgumentParser(description=__doc__)
    versions = p.add_mutually_exclusive_group()
    versions.add_argument('--revision', action='store_true', help='Read the second published draw')
    versions.add_argument('--frontier', action='store_true', help='Read the third published draw')
    p.add_argument('--write', action='store_true', help='Create the report if absent')
    args = p.parse_args()
    version = 'frontier' if args.frontier else 'revision' if args.revision else 'original'
    root, seeds, summary, sha = inputs(version)
    policy = summary['policy_sha256']
    cells = {k:analyse(root,k,ids,summary['cells'][k],policy)
             for k,ids in seeds.items() if k.endswith('-ood')}
    check(len(cells) == 5, 'Missing shifted tasks')
    totals = {g:{f:sum(c['groups'][g][f] for c in cells.values()) for f in ('n','success')}
              for g in GROUPS}
    report = dict(schema='five-xy-1', post_hoc=True, draw=version, policy_sha256=policy,
                  registration_sha256=PINS[version][0], summary_sha256=sha,
                  centres=sum(c['centres'] for c in cells.values()), groups=totals, cells=cells)
    raw = (json.dumps(report, sort_keys=True, indent=2, allow_nan=False)+'\n').encode()
    target = OUT/(version+'.json')
    if args.write and not target.exists():
        OUT.mkdir(parents=True, exist_ok=True)
        with target.open('xb') as f:
            f.write(raw)
    check(target.read_bytes() == raw, 'Stored analysis differs')
    print(totals)
    print(target.name, digest(raw))


if __name__ == '__main__':
    main()
