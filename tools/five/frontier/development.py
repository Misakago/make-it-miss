"""Preserve and verify the two independent development branches, offline.

python -B tools/five/frontier/development.py verify [--expect-manifest HEX]

Only the original development machine needs pack. The source, harness and raw
log digests below were measured after the development runs ended. All named
files must be complete. Verification needs only the public repository.
"""
import argparse
import gzip
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re
import sys

sys.dont_write_bytecode = True
TOOLS = Path(__file__).resolve().parents[1]
ROOT = TOOLS.parents[1]
FIVE = ROOT/'five'
OUT = FIVE/'frontier/history'
sys.path.insert(0, str(TOOLS))
from crosscheck import ROW_FIELDS, physical, require

PROGRAMS = {
    'a':'997cf76be3f228e177eb067b9bd7f4ac74d2b7468bedfc8516746b5102b73b42',
    'b':'ec6876cfc1d7d1579d19a68b55eac14f9420471feceaaab15699364722fcb448',
    'c':'c9b483d5c589c5f97a60d24d2301cd92b8976c606198ae38a39511cc21978ea8',
    'm1':'75aa644d7df3bdc98f5ea150bd2e84b4d93a9bde49c5885ce38e59be5bad5322',
    'm2':'49e98fbc902b98271c6a015344a751393c893162fef1f85485856efb20488d51',
    'm2b':'bb12ad308f08df42679548409ae9bd3ecf2cee510d855fc7ce1c24df496d4c9d',
    'm3':'a649648f60dbe798e2dccffb011fae6d6759b9b7ce48a0d8210f6f3d2a2dde66',
}
SCRIPTS = {
    'dev':'84f29ed4d66d8d6f3174f87d1a2293738a18beafcc3d08d5747f9dc652d78f23',
    'report':'19f9ea54e1be7433dd265f5d69f24b555d6a6c09e63de71420ad4298c3afcc14',
    'develop':'828d4660af668bb70aa918569c3eb02ededa3aa72461a6346509c6ab2de53d8f',
    'cal':'7387074b7bf91088497f903d37285f566b2388167cea704998a92db654182353',
}
# The names record the requested size. The tuples record actual completed pairs.
EARS = {
    'a-0-20':('a',0,20), 'a-20-100':('a',20,69), 'a-89-31':('a',89,31),
    'b-120-120':('b',120,24), 'b-144-96':('b',144,96), 'c-240-120':('c',240,120),
}
# Candidate, first seed, rows per group and ordered group names.
GROUPS = {
    'm1':('m1',0,48,'wide wide-ood'),
    'm1more':('m1',48,256,'wide wide-ood shoves shoves-ood letters letters-ood'),
    'm2':('m2',0,0,''),
    'm2b':('m2b',0,0,''),
    'm2b2':('m2b',0,48,'shoves-cal-ood wide-cal-ood letters-cal-ood wide shoves-ood'),
    'm3d':('m3',432,120,'earbuds earbuds-ood wide-ood shoves-cal-ood wide-cal-ood letters-ood shoves-ood'),
}
RAW = {
    'a-0-20':'8318ae6ea9366f6c7d2ec0a457e66ce9cf926ab855b297e38390d61a610a46fe',
    'a-20-100':'fe32437f194f59cc417fd14e02c6c301242b16890b01a62f96d0c0efc2d526c2',
    'a-89-31':'562bc33eb8e99701f7117ae39202cb10b8102f06f37c78573c476f84d71e390e',
    'b-120-120':'0349a9bbecfeb52f02fb8876ac5633898fd402fbbef0d1a48406eb0954dc6189',
    'b-144-96':'88e6711329e8f1c2955dc228865a15e5a8931a81efd7531c2c1414f8ab7ea517',
    'c-240-120':'618d4fd7552b0f7c52aeefb6c82df619154f4f8c79d854775d7cad9f863185bc',
    'm1':'9109e438d8e52929838362251bb0bd81128999293686499d987a61e43a9135fa',
    'm1more':'bf44606d144074fe4b48885f93dc6b81b12deed8874b122ede8f15e8edbfb346',
    'm2':sha256(b'').hexdigest(), 'm2b':sha256(b'').hexdigest(),
    'm2b2':'1dff0a7163e0597695985fafc013437aad6ff4dbc90261317729a163d71a30d5',
    'm3d':'56df95ebe2ffb094021bf7e8df9a1ac8d7fe0e9eaf57772e2b4de66a6750b1f2',
}


def digest(data):
    return sha256(data).hexdigest()


def source(name):
    return f'sources/{name}.py'


def archive(name):
    return f'logs/{name}.jsonl.gz'


def compress(raw):
    buf = BytesIO()
    with gzip.GzipFile(filename='', mode='wb', fileobj=buf, mtime=0, compresslevel=6) as f:
        f.write(raw)
    return buf.getvalue()


def filenames():
    names = [source(k) for k in (*PROGRAMS,*SCRIPTS) if k != 'm3']
    return names + [archive(k) for k in (*EARS,*GROUPS)]


def collect():
    # No working code is executed and only the enumerated files are copied.
    ear, other = ROOT/'.tmp/geometry5', ROOT/'.tmp/free5'
    files = {}
    for k in (*PROGRAMS,*SCRIPTS):
        raw = ((ear if k in ('a','b','c','dev','report') else other)/(k+'.py')).read_bytes()
        if k == 'm3':
            require(digest(raw) == PROGRAMS[k], 'Different merged development candidate')
        else:
            files[source(k)] = raw
    for k in (*EARS,*GROUPS):
        path = archive(k)
        raw = ((ear if k in EARS else other)/(k+'.jsonl')).read_bytes()
        files[path] = compress(raw)
        require(gzip.decompress(files[path]) == raw, f'Non-lossless archive {k}')
    return files


def sources(files):
    # Verify the exact merge even if the separate release file is absent.
    marker = b'  # Clear the rear jaw.'
    c, m = files[source('c')], files[source('m2b')]
    merged = c[:c.index(marker)] + m[m.index(marker):]
    public = FIVE/'frontier/policy.py'
    if public.is_file():
        require(public.read_bytes() == merged, 'The public policy differs from M3')
    data = {}
    for k, h in {**PROGRAMS,**SCRIPTS}.items():
        raw = merged if k == 'm3' else files[source(k)]
        require(digest(raw) == h, f'Changed source {k}')
        data[k] = dict(file='../policy.py' if k == 'm3' else source(k), bytes=len(raw), sha256=h)
    return data


def expected(k):
    if k in EARS:
        _, start, n = EARS[k]
        for seed in range(start,start+n):
            modes = ('native','shell') if (seed//2)%2 == 0 else ('shell','native')
            for mode in modes:
                yield seed, 'earbuds', bool(seed%2), mode
    else:
        _, start, n, groups = GROUPS[k]
        for group in groups.split():
            task = group.split('-')[0]
            for seed in range(start,start+n):
                yield seed, 'shoves' if task == 'wide' else task, group.endswith('-ood'), group


def validate(row, schedule, policy, key):
    seed, task, shifted, label = schedule
    require(set(row) == (ROW_FIELDS-{'index','row_sha256'}) | {key}, 'Unexpected row fields')
    require(type(row['seed']) is int and row['seed'] == seed and row['task'] == task
            and row['shifted'] is shifted and row[key] == label, 'Wrong input or order')
    require(row['policy_sha256'] == PROGRAMS[policy], 'Wrong controller')
    require(type(row['ok']) is bool and type(row['score']['ok']) is bool, 'Invalid outcome')
    for k, limit in (('views',64),('moves',96)):
        require(type(row[k]) is int and 0 <= row[k] <= limit, f'Wrong {k}')
    for k, count in (('rgb',row['views']), ('action',row['moves']), ('trace',row['views']+row['moves'])):
        value = row[k+'_sha256']
        require(re.fullmatch('[0-9a-f]{64}',value) and (value == digest(b'')) == (count == 0),
                'Invalid '+k+' digest')
    if row['ok']:
        physical(row, {})


def batch(k, data, ears):
    raw = gzip.decompress(data)
    require(digest(raw) == RAW[k], f'{k}: raw log differs from the development file')
    rows = raw.splitlines(keepends=True)
    order = list(expected(k))
    require(len(rows) == len(order), f'{k}: expected {len(order)} complete rows, found {len(rows)}')
    ear = k in EARS
    policy = (EARS if ear else GROUPS)[k][0]
    groups = {}
    for i, (line, item) in enumerate(zip(rows,order)):
        r = json.loads(line)
        # Keep the exact Windows CRLF or explicit LF emitted by the two harnesses.
        original = json.dumps(r, sort_keys=ear, allow_nan=False).encode() + (b'\r\n' if ear else b'\n')
        require(line == original, f'{k} line {i+1}: unexpected JSON or original newline')
        validate(r, item, policy, 'paint' if ear else 'group')
        seed, _, shifted, group = item
        if ear:
            pair = ears[policy].setdefault(seed,{})
            require(group not in pair, 'Duplicate paired observation')
            pair[group] = r
            group += '-ood' if shifted else '-standard'
        g = groups.setdefault(group, dict(first=seed,last=seed,n=0,success=0,failures=[],errors=[]))
        g['last'], g['n'] = seed, g['n']+1
        g['success'] += r['ok']
        if not r['ok']:
            g['failures'].append(seed)
        if r['error'] is not None:
            g['errors'].append(seed)
    return dict(policy=policy, file=archive(k), rows=len(rows), groups=groups,
                bytes=len(raw), raw_sha256=digest(raw), gzip_sha256=digest(data))


def summarize(files):
    require(set(files) == set(filenames()), 'Unexpected archive inventory')
    code = sources(files)
    ears = {key:{} for key in ('a','b','c')}
    batches = {k:batch(k,files[archive(k)],ears) for k in (*EARS,*GROUPS)}
    paired = {}
    for i,(key,pairs) in enumerate(ears.items()):
        require(list(pairs) == list(range(i*120,i*120+120)), f'{key}: missing development ID')
        a = {}
        for field in ('rgb_sha256','action_sha256','score','ok'):
            a[field] = [s for s,p in pairs.items() if p['native'][field] != p['shell'][field]]
        paired[key] = dict(pairs=len(pairs),differing_ids=a)
    return dict(schema='five-frontier-development-v1', primary=False, sources=code,
                batches=batches, earbud_comparisons=paired,
                unscored_starts={'m2':'Rejected API references', 'm2b':'Uninitialized test camera filter'},
                recorded_rows=sum(r['rows'] for r in batches.values()))


def audit(pack, expected=None):
    if pack:
        require(not (OUT/'SHA256SUMS').exists(), 'An archive exists. Use verify.')
        files = collect()
    else:
        files = {name:(OUT/name).read_bytes() for name in filenames()}
    report = summarize(files)
    files['README.md'] = (OUT/'README.md').read_bytes()
    files['summary.json'] = (json.dumps(report,indent=2,allow_nan=False)+'\n').encode()
    manifest = ''.join(f'{digest(files[name])}  {name}\n' for name in sorted(files)).encode()
    if expected is not None:
        require(digest(manifest) == expected, 'Different published checksum list')
    files['SHA256SUMS'] = manifest
    if pack:
        for name, raw in files.items():
            if name != 'README.md':
                path = OUT/name
                path.parent.mkdir(parents=True,exist_ok=True)
                with path.open('xb') as stream:
                    stream.write(raw)
    require({p.relative_to(OUT).as_posix() for p in OUT.rglob('*') if p.is_file()} == set(files),
            'Unexpected or missing archive files')
    for name, raw in files.items():
        require((OUT/name).read_bytes() == raw, f'Changed archive member {name}')
    print('Verified development rows',report['recorded_rows'],'and two zero-row starts')
    print('SHA256SUMS digest',digest(manifest))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__,formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('action',choices=('pack','verify'))
    parser.add_argument('--expect-manifest',help='Published SHA-256 digest of SHA256SUMS')
    args = parser.parse_args()
    audit(args.action=='pack',args.expect_manifest)
