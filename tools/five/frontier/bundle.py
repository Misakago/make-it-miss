"""Build or check the portable three-draw kit. See AUDIT.md. Standard library only."""
import argparse
import gzip
from hashlib import sha256
from importlib import util
import json
from pathlib import Path
import re
import stat
import sys
from zipfile import ZipFile, ZipInfo, ZIP_STORED

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[3]
DEFAULT = ROOT/'out/five/three-draws-audit.zip'
TOOLS = 'tools/five/'
AUDIT = TOOLS+'frontier/AUDIT.md'
PREFIX = ('five/', 'five/next/', 'five/frontier/')
LABEL = ('original', 'revision', 'frontier')
REG = ('5c050bd3e6267bbe4034a46341c1dd40d6dc5ae2a5e8809895a94d81a1d8ecc9',
       '0d25a5768b31e85f015ae0dd1043bb367e1f7cfc2a1b889134b36b941ebc8e84',
       'ffd83462b491662b794f3b449ae4663b9c5974090ffae708d661a8420573eb12')
TASKS = ('letters', 'cube', 'pens', 'earbuds', 'shoves')
CELLS = [t+'-'+m for t in TASKS for m in ('standard', 'ood')]
EXTRA = ('shoves-standard', 'shoves-ood', 'earbuds-standard', 'earbuds-ood')
RECOVERY = ('shoves-standard', 'shoves-ood')
MEASUREMENTS = 'five/analysis/pulses/'
PINS = {
    TOOLS+'crosscheck.py':'bf7ac5d2d0569b42a7f5fa08b911c6673ea747f2a97f7acc1a2073c57c192462',
    TOOLS+'pulse_audit.py':'a07413bdcef416a9919747378c83a4bd4127c2b3c3e1395f0626795e705e85cc',
    TOOLS+'frontier/pulses.py':'11291921ac5ed149bba706bb82bbc15e2788dd527aec05cc5a4a82a87e6c453d',
    'five/evidence/primary/summary.json':'dcc1daeb9a0fe89d8f7c194956998007db8d044a434e769a9b2d7a0c9540a6ad',
    'five/evidence/stress/summary.json':'12c44bc07b588dc8edae6989ff1949844b8dd85a157a5bba76ac14dac61ce964',
    'five/analysis/cue/registration.json':'8b35c9371cf16f8bf2120f40fb83bdf6a4f30920c5d3b10ba153e4f48694749b',
    'five/analysis/cue/evidence/summary.json':'f03f2c899d634e6153f77d6eead9a18d2a898d84dd8272bd5e25a1758016b31a',
    'five/analysis/cue/revisit/summary.json':'d91ad8f00f0146db1c16aa4cc59ee7dc2ca7b5fe7866647eed3377df45c6f6b2',
    'five/analysis/pen/evidence/manifest.json':'156c3a36ad3174d969a41694420506797448d8c48a2d73e43efcf112ed466cd6',
    'five/next/transfer/protocol.json':'d9e975b348f285919413bb53f6b23146ad20385d4702e4dbd6a4ddefa664a591',
    'five/frontier/stress.json':'c351078946a80bc6727973be482e8977e45242e8667d6e4595e6b1690b067642',
}
TRANSFER = '889c00f6841a4ab5b3edc3ed85f6ab24eb3aadf97d0da23bedeec10d46679ac2'


def require(condition, message):
    if not condition:
        raise ValueError(message)


def inventory(partial):
    """Fixed names only. Neither a source checkout nor a receipt supplies paths."""
    names = {'LICENSE', 'NOTICE'}

    def add(prefix, paths):
        names.update(prefix+p for p in paths.split())

    def logs(prefix, keys):
        names.update(prefix+k+'.jsonl.gz' for k in keys)

    add('five/', 'ISOLATION.md README.zh-CN.md requirements.txt replay.py bench.py robot.py '
        'letters.py cube.py pens.py earbuds.py isolated.py freeze.py evaluate.py verify.py stress.py beacon.py')
    for p in PREFIX:
        add(p, 'registration.json policy.py README.md')
    add('five/frontier/', 'stress.json SCOPE.md WALKTHROUGH.md SELECTION.md CONTACTS.md')
    add('five/next/transfer/', 'protocol.json')
    add(TOOLS, 'crosscheck.py assemble_followup.py resume.py archive_stress.py capture_once.py '
        'recheck.py poses.py renderer_probe.py pulse_audit.py receipt.py first_take.py')
    add(TOOLS+'repair/', 'seal.py transfer.py cue.py layouts.py pen_diagnosis.py')
    add(TOOLS+'frontier/', 'bundle.py AUDIT.md assemble.py seal.py clearance.py CLEARANCE.md '
        'stressors.py OOD.md revisit.py REVISIT.md pulses.py rail.py RAIL.md margins.py')
    add('five/evidence/', 'check.json FOLLOW_UPS.md REPLICATION.md first-patch.json '
        'pulses.json recheck.json renderer-probe.json stress-original/protocol.json '
        'stress-original/seed.json stress-original/diagnostic.json')
    logs('five/evidence/stress-original/', TASKS)
    add('five/analysis/layouts/', 'README.md original.json earbud-outline.md')
    add('five/analysis/cue/', 'README.md registration.json protocol.md protocol.zh-CN.md '
        'evidence/beacon.json evidence/seed.json revisit/comparisons.jsonl.gz')
    for folder in ('evidence', 'revisit'):
        add('five/analysis/cue/'+folder+'/', 'pairs.jsonl.gz frames.zip summary.json')
    add('five/analysis/pen/', 'README.md')
    add('five/analysis/pen/evidence/', 'record.json control.json manifest.json physics.jsonl.gz '
        'rgb-0.png rgb-1.png timeline.csv last-second.svg trace.r5z')
    for p in PREFIX[:1] if partial else PREFIX:
        root = p+'evidence/'
        add(root+'primary/', 'protocol.json seed.json summary.json beacon.json')
        logs(root+'primary/', CELLS)
        add(root+'stress/', 'protocol.json seed.json summary.json openings.json openings.zip')
        logs(root+'stress/', TASKS)
        if p != PREFIX[0]:
            add(root, 'check.json recheck.json recheck.zip SHA256SUMS REPLICATION.md')
    if not partial:
        add('five/frontier/', 'SUPPLEMENT.md')
        add('five/next/evidence/transfer/', 'protocol.json seed.json beacon.json pairs.jsonl.gz summary.json')
        add('five/frontier/evidence/extra/', 'protocol.json registration.json policy.py seed.json beacon.json '
            'cue-beacon.json captures.zip summary.json')
        logs('five/frontier/evidence/extra/', EXTRA)
        add('five/analysis/layouts/', 'revision.json frontier.json')
        add('five/analysis/clearance/', 'README.md pairs.jsonl.gz comparisons.jsonl.gz summary.json')
        add('five/analysis/rail/', 'README.md layouts.jsonl.gz openings.zip summary.json')
        add(MEASUREMENTS, 'README.md summary.json')
        logs(MEASUREMENTS, RECOVERY)
    return sorted(names)


def safe(root, name):
    parts = name.split('/')
    require(all(re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.-]*', part) and part.lower() != 'runs'
                for part in parts), 'Unsafe member '+name)
    path = root
    for part in parts:
        path /= part
        require(not path.is_symlink() and not getattr(path, 'is_junction', lambda: False)(),
                'Refusing redirected member '+name)
    return path


def index(root, partial):
    paths, missing = {}, []
    for name in inventory(partial):
        source = safe(root, name)
        if not source.is_file():
            missing.append(name)
        else:
            require(source.stat().st_size > 0, 'Empty member '+name)
            paths[name] = source
    return paths, missing


def fingerprint(file):
    h = sha256()
    for block in iter(lambda: file.read(256*1024), b''):
        h.update(block)
    return h.hexdigest()


def digest(path):
    with path.open('rb') as stream:
        return fingerprint(stream)


def manifest(hashes):
    return ''.join(f'{h}  {name}\n' for name,h in sorted(hashes.items())).encode('ascii')


# The existing PNG archives are carried as-is. No archive is extracted here.
NESTED = {
    'openings.zip':r'(?:pens|cube|letters|earbuds|shoves)-[0-9]{3}\.png',
    'frames.zip':r'[0-9]{3}/(?:record\.json|(?:native|shell)/(?:render|[0-9]{2})\.png)',
    'recheck.zip':r'(?:pens|cube|letters|earbuds|shoves)-(?:standard|ood)-[0-9]{4}/'
                  r'(?:record\.json|control\.json|terminal\.png|rgb-[0-9]{2}\.png)',
    'captures.zip':r'[0-9]{3}/(?:earbuds|shoves)-(?:standard|ood)/(?:record\.json|[0-9]{2}\.png)',
}


def photos(path):
    rail = path.parent.name == 'rail' and path.name == 'openings.zip'
    pattern = (r'(?:letters|shoves)-[0-9]{3}/(?:state\.json|(?:native|calibration)(?:_hidden)?\.png)'
               if rail else NESTED[path.name])
    with ZipFile(path) as z:
        keys = z.namelist()
        if rail:
            require(len(keys) == 640, 'Missing calibration shots or state records')
        require(keys and len(set(keys)) == len(keys) and all(
            re.fullmatch(pattern, item.filename)
            and not stat.S_ISLNK(item.external_attr >> 16) and not item.comment
            for item in z.infolist()) and not z.comment and z.testzip() is None,
            'Unexpected photograph archive '+path.name)


def check_sources(hashes, read):
    for name, expected in PINS.items():
        require(hashes[name] == expected, 'Pinned input changed '+name)
    for prefix, pin in zip(PREFIX, REG):
        require(hashes[prefix+'registration.json'] == pin, 'Wrong registration '+prefix)
        reg = read(prefix+'registration.json')
        for name, expected in reg['primary']['files'].items():
            key = (prefix if name == 'policy.py' else 'five/')+name
            require(hashes[key] == expected, 'Registered file changed '+key)
    for doc, helper in [('five/frontier/stress.json', 'frontier/stressors.py'),
                        ('five/analysis/cue/registration.json', 'repair/cue.py'),
                        ('five/analysis/cue/revisit/summary.json', 'frontier/revisit.py')]:
        require(hashes[TOOLS+helper] == read(doc)['script_sha256'], 'Program changed '+helper)
    plan = read('five/frontier/stress.json')
    require(hashes[TOOLS+'frontier/OOD.md'] == plan['method_sha256'], 'Supplementary method')
    for name,h in plan['helper_sha256'].items():
        require(hashes[TOOLS+name] == h, 'Supplementary helper '+name)
    for name,h in read('five/analysis/cue/registration.json')['protocols'].items():
        require(hashes['five/analysis/cue/'+name] == h, 'Earbud protocol '+name)
    prefix = 'five/analysis/pen/evidence/'
    for name,h in read(prefix+'manifest.json')['sha256'].items():
        require(hashes[prefix+name] == h, 'Marker artifact '+name)


def check_seal(prefix, hashes):
    root = prefix+'evidence/'
    items = {name[len(root):]:v for name,v in hashes.items() if name.startswith(root)
             and name != root+'SHA256SUMS' and not name.startswith(root+'extra/')}
    require(sha256(manifest(items)).hexdigest() == hashes[root+'SHA256SUMS'],
            'Invalid evidence seal '+prefix)


def primary(paths, hashes, read, p, checker):
    """Re-derive the current primary seed stream and recount every cell."""
    reg = read(p+'registration.json')
    base = p+'evidence/'
    main = base+'primary/'
    pulse = read(main+'beacon.json')
    root = pulse['randomness']
    require(pulse['round'] == reg['round'] and sha256(bytes.fromhex(pulse['signature'])).hexdigest() == root,
            'Beacon receipt '+p)
    for key, path in [('primary', 'primary'), ('paired', 'stress')]:
        require(hashes[base+path+'/protocol.json'] == reg[key+'_sha256'], 'Wrong plan '+p+path)
    seen, groups, n = set(), {}, 0
    prefix = b'five-v1/'+bytes.fromhex(root)
    for cell in CELLS:
        ids = groups[cell] = []
        while len(ids) < 5000:
            seed = int.from_bytes(sha256(prefix+n.to_bytes(8,'big')).digest()[:8],'big') >> 11
            n += 1
            if seed >= 1_000_000 and seed not in seen:
                seen.add(seed)
                ids.append(seed)
    receipt = dict(source='drand', root=root, round=reg['round'], protocol_sha256=reg['primary_sha256'],
                   seeds_sha256=checker.digest(checker.encode(groups)))
    require(checker.encode(receipt) == paths[main+'seed.json'].read_bytes(), 'Seed schedule '+p)
    policy = hashes[p+'policy.py']
    folder = paths[main+'summary.json'].parent
    cells = {key:checker.inspect(folder,key,ids,policy)[0] for key,ids in groups.items()}
    wanted = dict(mode='drand', cells=cells, protocol_sha256=reg['primary_sha256'], episodes=50000,
                  seed_sha256=hashes[main+'seed.json'], policy_sha256=policy,
                  observed_all_above_99=all(row['above_99'] for row in cells.values()))
    require(checker.digest(checker.encode(wanted)) == hashes[main+'summary.json'], 'Primary totals '+p)
    layout = read('five/analysis/layouts/'+LABEL[PREFIX.index(p)]+'.json')
    require(layout['summary_sha256'] == hashes[main+'summary.json'] and layout['policy_sha256'] == policy,
            'Layout analysis '+p)
    camera = read(base+'stress/summary.json')
    require(camera['episodes'] == 2240 and camera['pilot'] is False and camera['primary'] is False and
            camera['policy_sha256'] == policy and camera['protocol_sha256'] == reg['paired_sha256'] and
            camera['seed_sha256'] == hashes[base+'stress/seed.json'] and
            read(base+'stress/openings.json')['archive_sha256'] == hashes[base+'stress/openings.zip'],
            'Camera study '+p)
    for cell in TASKS:
        require(camera['tasks'][cell]['gzip_sha256'] == hashes[base+'stress/'+cell+'.jsonl.gz'],
                'Camera rows '+p+cell)
    if p != PREFIX[0]:
        check_seal(p, hashes)
        sealed = read(base+'check.json')
        require(sealed['randomness'] == root and sealed['round'] == reg['round']
                and sealed['primary']['summary_sha256'] == hashes[main+'summary.json'], 'Sealed report '+p)
        for helper, h in sealed['helpers_sha256'].items():
            require(hashes[helper] == h, 'Sealed helper changed '+helper)
    print(reg['round'], 'verified', sum(row['success'] for row in cells.values()), 'of 50000')
    return root


def studies(hashes, read, partial):
    for version in ('evidence', 'revisit'):
        path = 'five/analysis/cue/'+version+'/'
        doc = read(path+'summary.json')
        require(doc['gzip_sha256'] == hashes[path+'pairs.jsonl.gz'] and
                doc['frames_sha256'] == hashes[path+'frames.zip'], 'Earbud evidence '+version)
    path = 'five/analysis/cue/revisit/'
    require(read(path+'summary.json')['comparisons_gzip_sha256'] == hashes[path+'comparisons.jsonl.gz'],
            'Earbud comparison')
    if partial:
        return
    path = 'five/next/evidence/transfer/'
    require(hashes[path+'summary.json'] == TRANSFER and
            hashes[path+'protocol.json'] == hashes['five/next/transfer/protocol.json'] and
            hashes[path+'pairs.jsonl.gz'] == read(path+'summary.json')['gzip_sha256'], 'Transfer')
    path = 'five/analysis/clearance/'
    doc = read(path+'summary.json')
    require(doc['pairs'] == 320 and doc['source_summary_sha256'] == TRANSFER and
            doc['gzip_sha256'] == hashes[path+'pairs.jsonl.gz'] and
            doc['comparisons_sha256'] == hashes[path+'comparisons.jsonl.gz'] and
            doc['script_sha256'] == hashes[TOOLS+'frontier/clearance.py'], 'Clearance study')
    path = 'five/frontier/evidence/extra/'
    extra = read(path+'summary.json')
    require(hashes[path+'summary.json'] == '545536618e28e6fbb48a5076d18aa8430b548f7bd9ef91881248e9bb3d78d962'
            and extra['pilot'] is False and extra['primary'] is False and extra['episodes'] == 4000
            and extra['protocol_sha256'] == hashes[path+'protocol.json'] == PINS['five/frontier/stress.json']
            and hashes[path+'registration.json'] == REG[2]
            and extra['policy_sha256'] == hashes[path+'policy.py'] == hashes['five/frontier/policy.py']
            and extra['seed_sha256'] == hashes[path+'seed.json']
            and extra['captures_sha256'] == hashes[path+'captures.zip']
            and read(path+'beacon.json') == read('five/frontier/evidence/primary/beacon.json')
            and read(path+'cue-beacon.json') == read('five/analysis/cue/evidence/beacon.json'),
            'Extra study')
    for cell in EXTRA:
        row = extra['cells'][cell]
        require(row['n'] == 1000 and row['gzip_sha256'] == hashes[path+cell+'.jsonl.gz'], 'Extra '+cell)
    path = 'five/analysis/rail/'
    rail = read(path+'summary.json')
    plan = rail['plan']
    require(rail['layouts'] == 128 and rail['episodes'] == 512 and
            rail['gzip_sha256'] == hashes[path+'layouts.jsonl.gz'] and
            rail['openings_sha256'] == hashes[path+'openings.zip'] and
            plan['primary'] is False and plan['post_hoc'] is True and plan['fresh_draw'] is False and
            plan['primary_summary_sha256'] == hashes['five/frontier/evidence/primary/summary.json'] and
            plan['camera_summary_sha256'] == hashes['five/frontier/evidence/stress/summary.json'] and
            plan['photos_sha256'] == hashes['five/frontier/evidence/stress/openings.json'] and
            plan['registration_sha256'] == REG[2] and
            plan['policy_sha256'] == hashes['five/frontier/policy.py'] and
            plan['script_sha256'] == hashes[TOOLS+'frontier/rail.py'], 'Reference line study')


def canonical(obj):
    return (json.dumps(obj, sort_keys=True, ensure_ascii=False, separators=(',',':'), allow_nan=False)+'\n').encode()


def checked_object(row, key='row_sha256'):
    payload = {k:v for k,v in row.items() if k != key}
    require(row[key] == sha256(canonical(payload)).hexdigest(), 'Incorrect pulse replay '+key)


def pulse_counts():
    fields = ('episodes archived_passes replay_passes two_distinct pulses released_before '
              'touching_at_start touching_during touching_after_to_log full_40ms moved_20mm '
              'regrasped regained_credit touching_before unknown_prior_contact missing_log '
              'unknown_measurements errors credit_time_mismatches')
    return dict.fromkeys(fields.split(), 0) | dict(min_clear_before_ms=None, min_displacement_mm=None,
        matches=dict.fromkeys(('ok','score','action_sha256','rgb_sha256','trace_sha256'), 0))


def accumulate(counts, row):
    counts['episodes'] += 1
    counts['archived_passes'] += row['archived_ok']
    counts['replay_passes'] += row['replay_ok']
    counts['errors'] += row['error'] is not None
    counts['unknown_measurements'] += row['fresh']['seconds'] is None
    counts['two_distinct'] += row['two_distinct']
    for field in counts['matches']:
        counts['matches'][field] += field not in row['different_fields']
    for event in row['pulses']:
        counts['pulses'] += 1
        for key in ('clear_before_ms', 'displacement_mm'):
            x, lo = event[key], counts['min_'+key]
            if x is not None and (lo is None or x < lo):
                counts['min_'+key] = x
        counts['unknown_prior_contact'] += event['clear_before_ms'] is None
        counts['released_before'] += (event['clear_before_ms'] or 0) > 0
        counts['touching_before'] += event['touching_before']
        counts['touching_at_start'] += event['touching_at_start']
        counts['touching_during'] += event['contact_steps_during'] > 0
        counts['touching_after_to_log'] += event['contact_steps_after_to_log'] > 0
        counts['full_40ms'] += event['duration_s'] == .04 and event['off_s'] is not None
        counts['missing_log'] += event['log_s'] is None
        counts['moved_20mm'] += (event['displacement_mm'] or 0) >= 20
        counts['regrasped'] += event['regrasp_s'] is not None
        counts['regained_credit'] += event['credit_s'] is not None
        counts['credit_time_mismatches'] += event['credit_s'] != event['regrasp_s']


def pulse_cell(primary, replay, cell, policy, count, combined):
    """Pair the two ledgers in constant space. Mismatches are data to count."""
    h = sha256()
    result = dict(archived_failures=[], replay_failures=[], changed_outcomes=[], counts=pulse_counts())
    with gzip.open(primary, 'rb') as originals, gzip.open(replay, 'rb') as reports:
        for i in range(count):
            source, raw = originals.readline(), reports.readline()
            require(source and raw, 'Missing pulse pair')
            old, row = json.loads(source), json.loads(raw)
            new = row['fresh']
            require(canonical(old) == source and canonical(row) == raw, 'Noncanonical pulse record')
            h.update(raw)
            checked_object(old)
            checked_object(new)
            checked_object(row, 'audit_sha256')
            require(set(old) == set(new) and row['row_sha256'] == old['row_sha256']
                    and row['index'] == old['index'] == new['index'] == i
                    and row['seed'] == old['seed'] == new['seed']
                    and old['task'] == new['task'] == 'shoves'
                    and old['shifted'] is new['shifted'] is cell.endswith('-ood')
                    and old['policy_sha256'] == new['policy_sha256'] == policy
                    and row['archived_ok'] is old['ok'] and row['replay_ok'] is new['ok']
                    and type(new['ok']) is bool and type(old['ok']) is bool
                    and all(row[k] == new[k] for k in ('error','rgb_sha256','action_sha256')),
                    f'Unlinked replay {cell} {i}')
            diff = sorted(k for k in old if k not in ('row_sha256','index') and old[k] != new[k])
            events = row['pulses']
            require(diff == row['different_fields'] and row['two_distinct'] is
                    (len(events) == 2 and events[0]['letter'] != events[1]['letter']),
                    f'Incorrect comparison {cell} {i}')
            if not old['ok']:
                result['archived_failures'].append(i)
            if not new['ok']:
                result['replay_failures'].append(i)
            if old['ok'] != new['ok']:
                result['changed_outcomes'].append(i)
            accumulate(result['counts'], row)
            accumulate(combined, row)
        require(not originals.readline() and not reports.readline(), 'Extra pulse rows')
    return dict(result, gzip_sha256=digest(replay), rows_sha256=h.hexdigest())


def check_pulses(paths, hashes):
    main = 'five/frontier/evidence/primary/'
    raw = paths[MEASUREMENTS+'summary.json'].read_bytes()
    doc = json.loads(raw)
    plan = dict(schema='frontier-pulse-audit-v1', primary=False, per_cell=5000, cells=list(RECOVERY),
                registration_sha256=REG[2], policy_sha256=hashes['five/frontier/policy.py'],
                primary_summary_sha256=hashes[main+'summary.json'], monitor_sha256=hashes[TOOLS+'pulse_audit.py'],
                script_sha256=hashes[TOOLS+'frontier/pulses.py'])
    require(raw == canonical(doc) and doc['plan'] == plan, 'Changed pulse study plan')
    combined, cells = pulse_counts(), {}
    for cell in RECOVERY:
        name = cell+'.jsonl.gz'
        cells[cell] = pulse_cell(paths[main+name], paths[MEASUREMENTS+name], cell,
                                 plan['policy_sha256'], plan['per_cell'], combined)
        require(cells[cell]['gzip_sha256'] == hashes[MEASUREMENTS+name], 'Pulse file changed during check')
    require(canonical(cells) == canonical(doc['cells']) and canonical(combined) == canonical(doc['counts']),
            'Different pulse study totals')
    print('Recovery replays',combined['episodes'],'matching outcomes',combined['matches']['ok'],
          'matching transcripts',combined['matches']['trace_sha256'],'errors',combined['errors'])


def audit(paths, hashes, partial):
    def read(name):
        return json.loads(paths[name].read_bytes())

    check_sources(hashes, read)
    studies(hashes, read, partial)
    for path in paths.values():
        if path.suffix == '.zip':
            photos(path)
    # Only this pinned, standard-library log checker is imported. No simulation.
    spec = util.spec_from_file_location('log_check', paths[TOOLS+'crosscheck.py'])
    checker = util.module_from_spec(spec)
    spec.loader.exec_module(checker)
    roots = [primary(paths,hashes,read,p,checker) for p in (PREFIX[:1] if partial else PREFIX)]
    if not partial:
        check_pulses(paths, hashes)
    return roots


def readme(path, hashes, pulses, partial):
    if partial:
        header = '# DEVELOPMENT SAMPLE · INCOMPLETE\n\nOnly the first draw is present. '
        header += 'The release commands for later draws do not apply. Use the following check.\n\n'
        header += '~~~sh\npython -B tools/five/frontier/bundle.py --check --partial\n~~~\n'
    else:
        header = '# Three draws · Offline evidence kit\n\n'
        header += 'Start with the offline commands below. Pins in this copy identify the bundled files. '
        header += 'Compare the release digest to an independent copy before trusting them.\n\n'
        header += '~~~sh\npython -B tools/five/frontier/bundle.py --check\n~~~\n\n'
        header += '## Exact native verification commands for this build\n\n'
        header += 'Use the pinned Python environment described below for these additional checks.\n\n~~~sh\n'
        header += 'python -B tools/five/repair/seal.py verify --expect-manifest '+hashes['five/next/evidence/SHA256SUMS']+'\n'
        header += 'python -B tools/five/frontier/seal.py verify --registration-sha256 '+REG[2]
        header += ' --pulse '+pulses[2]+' --expect-manifest '+hashes['five/frontier/evidence/SHA256SUMS']+'\n'
        header += 'python -B tools/five/frontier/stressors.py verify --out five/frontier/evidence/extra '
        header += '--expect-summary '+hashes['five/frontier/evidence/extra/summary.json']+'\n'
        header += 'python -B tools/five/frontier/pulses.py verify --expect-summary '
        header += hashes[MEASUREMENTS+'summary.json']+'\n~~~\n'
    header += '\n## Recorded pulses and primary summary SHA-256 digests\n\n'
    for i, pulse in enumerate(pulses):
        header += f"* Draw {i+1} uses `{pulse}` and summary `{hashes[PREFIX[i]+'evidence/primary/summary.json']}`.\n"
    return (header+'\n---\n\n').encode()+path.read_bytes()


def write_archive(target, paths, generated, hashes):
    """No compression variance across ZIP libraries. Source archives stay intact."""
    require(not target.exists() and not target.is_symlink(), 'Output must not exist')
    target.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(target, 'x') as package:
        for name in sorted(hashes):
            info = ZipInfo(name, date_time=(1980,1,1,0,0,0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            info.compress_type = ZIP_STORED
            with package.open(info, 'w') as member:
                if name in generated:
                    member.write(generated[name])
                else:
                    with paths[name].open('rb') as stream:
                        for block in iter(lambda: stream.read(256*1024), b''):
                            member.write(block)
    with ZipFile(target) as package:
        require(package.namelist() == sorted(hashes), 'ZIP inventory differs')
        for name in sorted(hashes):
            with package.open(name) as item:
                require(fingerprint(item) == hashes[name], 'ZIP content differs '+name)
    print('ZIP SHA-256', digest(target), target.stat().st_size, 'bytes')


def run(root, target=None, partial=False, inspect=False, expected=None):
    if target is not None:
        require(not partial or target.name.endswith('.partial.zip'), 'Use an explicit *.partial.zip file')
        require(not target.exists() and not target.is_symlink(), 'Output must not exist')
    paths, missing = index(root, partial)
    if inspect:
        print(len(paths), 'allowlisted files present,', len(missing), 'missing')
        for name in missing:
            print('Missing', name)
        return
    require(not missing, f'Missing {len(missing)} required files. Use --inspect to list them')
    hashes = {name:digest(path) for name,path in paths.items()}
    pulses = audit(paths, hashes, partial)
    generated = {'README.md':readme(paths[AUDIT], hashes, pulses, partial)}
    hashes['README.md'] = sha256(generated['README.md']).hexdigest()
    generated['SHA256SUMS'] = manifest(hashes)
    pin = hashes['SHA256SUMS'] = sha256(generated['SHA256SUMS']).hexdigest()
    require(expected is None or expected == pin, 'Unexpected SHA256SUMS digest')
    if target is None:
        for name, raw in generated.items():
            require(safe(root,name).read_bytes() == raw, 'Wrong kit file '+name)
    else:
        write_archive(target, paths, generated, hashes)
    print('DEVELOPMENT SUBSET' if partial else 'Three draws', len(hashes), 'files')
    print('SHA256SUMS SHA-256', pin)
    return pin


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--out', type=Path, help='New ZIP destination')
    mode.add_argument('--inspect', action='store_true', help='List missing public files without building')
    mode.add_argument('--check', action='store_true', help='Check an extracted kit, including all primary rows')
    parser.add_argument('--expect-manifest', help='Independently obtained digest of SHA256SUMS')
    parser.add_argument('--partial', action='store_true', help='Development subset, omitting all pending results')
    a = parser.parse_args()
    if a.partial and not (a.out or a.inspect or a.check):
        parser.error('Development output needs --out NAME.partial.zip')
    if a.expect_manifest and a.inspect:
        parser.error('--expect-manifest requires a full check or build')
    try:
        run(ROOT, None if a.inspect or a.check else (a.out or DEFAULT), a.partial, a.inspect, a.expect_manifest)
    except (OSError, KeyError, ValueError) as exc:
        parser.error(str(exc))


if __name__ == '__main__':
    main()
