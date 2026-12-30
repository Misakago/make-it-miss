"""Summarise one candidate's development runs. No simulator or policy execution."""
from collections import Counter
import json,sys
from hashlib import sha256
from pathlib import Path

HERE=Path(__file__).resolve().parent
which=sys.argv[1]
assert which in ('a','b','c')
raw=(HERE/(which+'.py')).read_bytes()
old=Path('five/next/policy.py').read_bytes()
assert raw[:old.index(b'  # Use the acoustic')] == old[:old.index(b'  # Use the acoustic')]
common=old[old.index(b'  if not F:'):old.index(b'      Y,X=')]
if which=='c':common=common.replace(b't=float(v.mean())',b't=float(n.median(v))')
assert raw[raw.index(b'  if not F:'):].startswith(common)
assert raw[raw.index(b'      for z,w,t'):] == old[old.index(b'      for z,w,t'):]
program=sha256(raw).hexdigest()
records={}
archives={}
for path in sorted(HERE.glob(which+'-*.jsonl')):
    start,count=map(int,path.stem.split('-')[1:])
    data=path.read_bytes()
    lines=data.splitlines()
    assert len(lines)%2==0 and len(lines)<=2*count
    archives[path.name]=dict(sha256=sha256(data).hexdigest(),requested=count,completed=len(lines)//2)
    for index,line in enumerate(lines):
        seed=start+index//2
        expected=('native','shell')[(index+seed//2)%2]
        r=json.loads(line)
        assert r['policy_sha256']==program and r['seed']==seed and r['shifted']==bool(seed%2)
        assert r['task']=='earbuds' and r['paint']==expected and seed<1000000
        pair=records.setdefault(seed,{})
        assert expected not in pair
        pair[expected]=r

def counts(rows):
    scored=[row['score'] for row in rows if 'seatMm' in row['score']]
    return dict(n=len(rows),passed=sum(x['ok'] for x in rows),
                misses=[r['seed'] for r in rows if not r['ok']],
                errors=[r['seed'] for r in rows if r['error']],
                move_counts=dict(Counter(r['moves'] for r in rows)),
                max_seat_mm=max(x['seatMm'] for x in scored),
                max_axis_deg=max(x['axisDeg'] for x in scored),
                min_lift_mm=min(x['liftMm'] for x in scored),
                max_penetration_mm=max(r['penetration_mm'] for r in rows if r['penetration_mm']!=None))

report=dict(scope='Development only, in-process Worker. No registered trials.',
            bytes=len(raw),baseline_bytes=len(old),sha256=program,
            originals=archives,first=min(records),last=max(records),pairs=len(records),
            native={},shell={},
            differing={k:sorted(seed for seed,x in records.items() if x['native'][k]!=x['shell'][k])
                       for k in ('action_sha256','ok','score')},
            identical_image_streams=sum(x['native']['rgb_sha256']==x['shell']['rgb_sha256']
                                        for x in records.values()))
for mode in ('native','shell'):
    for flag,group in enumerate(('standard','shifted')):
        report[mode][group]=counts([p[mode] for seed,p in records.items() if seed%2==flag])
print(json.dumps(report,indent=2))
