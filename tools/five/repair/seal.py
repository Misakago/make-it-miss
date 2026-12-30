"""Package completed follow-up archives, or check the public copy offline.

    python -B tools/five/repair/seal.py pack
    python -B tools/five/repair/seal.py verify [--expect-manifest SHA256]

Use the locked environment. No simulator, policy execution, network, shards,
or change to any input. The pack command requires a new output directory.
"""
import argparse
from collections import Counter
import gzip
from hashlib import sha256
from io import BytesIO
import json
import math
from pathlib import Path
import re
import struct
import sys
from zipfile import ZipFile, ZipInfo

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
FIVE = ROOT/'five'
NEXT = FIVE/'next'
RIG = FIVE/'runs/next-rig'
RUNS = RIG/'five/runs'
sys.path[:0] = [str(HERE), str(HERE.parent), str(FIVE)]
import assemble_followup
import capture_once
import crosscheck
from crosscheck import digest, encode, require
import stress
import transfer

REG = '0d25a5768b31e85f015ae0dd1043bb367e1f7cfc2a1b889134b36b941ebc8e84'
PULSE = 'b1e6136c05969affecf21b96af4b45ee0cc4cb329053c5996d475d05ddf038b6'
ROUND = 6773996
TASKS = ('letters', 'cube', 'pens', 'earbuds', 'shoves')
NAMES = ('protocol.json', 'seed.json', 'summary.json')
ARCHIVES = {
    'primary': (*NAMES, 'beacon.json', *(k+'.jsonl.gz' for k in crosscheck.CELLS)),
    'stress': (*NAMES, 'openings.json', 'openings.zip', *(k+'.jsonl.gz' for k in TASKS)),
    'transfer': (*NAMES, 'beacon.json', 'pairs.jsonl.gz'),
}
HELPERS = {
    'assemble_followup.py': '62f003ded3f734e887c96ab37e3b06a456a165b456663f16ecc5d605d37a1ab0',
    'crosscheck.py': 'bf7ac5d2d0569b42a7f5fa08b911c6673ea747f2a97f7acc1a2073c57c192462',
    'repair/transfer.py': 'cd39636ec7b1fc5d08e7b02c8fcea54460aeb5efe8a07d13b84709bcbbf8b8e4',
}


def sources(pack):
    for name, expected in HELPERS.items():
        assemble_followup.pinned(HERE.parent/name, expected)
    files = assemble_followup.inputs(False, REG)
    if pack:
        for name, raw in files.items():
            require((RIG/name).read_bytes() == raw, f'Changed rig file: {name}')
    reg = json.loads(files[Path('five/registration.json')])
    require(reg['round'] == ROUND and reg['primary']['policy_bytes'] == 4405, 'Registration')
    helpers = {'tools/five/'+name: h for name, h in HELPERS.items()}
    helpers['tools/five/repair/seal.py'] = digest(Path(__file__).read_bytes())
    for name, raw in files.items():
        if name.parts[0] == 'tools' or name.name == 'replay.py':
            helpers[name.as_posix()] = digest(raw)
    return reg, helpers


def draw(root, domain, count, used):
    """Separate implementation of the stream, including the rejection step."""
    result = []
    k = 0
    while len(result) < count:
        message = domain + bytes.fromhex(root) + struct.pack('>Q', k)
        seed = int.from_bytes(sha256(message).digest(), 'big') >> (256-53)
        k += 1
        if seed >= 1_000_000 and seed not in used:
            result.append(seed)
            used.add(seed)
    return result


def layout(root):
    seen = set()
    primary = draw(root, b'five-v1/', 50000, seen)
    camera = draw(root, b'five-stress-v1/', 320, seen)
    return ({k:primary[i*5000:(i+1)*5000] for i,k in enumerate(crosscheck.CELLS)},
            {k:camera[i*64:(i+1)*64] for i,k in enumerate(TASKS)}, seen)


def schedules():
    _, _, earlier = layout(crosscheck.ROOT)
    main, camera, current = layout(PULSE)
    occupied = current | earlier
    pairs = draw(PULSE, b'five-contact-transfer-v1/', 320, occupied)
    coverage = dict(primary=50000, camera=320, transfer=320, distinct_followup=50640,
                    distinct_both_draws_and_transfer=len(occupied),
                    overlap_with_first_primary_or_camera=sorted(earlier & current))
    return main, camera, pairs, coverage


def receipt(root, reg, field, seeds):
    plan = encode(reg[field])
    require((root/'protocol.json').read_bytes() == plan and digest(plan) == reg[field+'_sha256'],
            'Wrong registered protocol')
    expected = dict(root=PULSE, seeds_sha256=digest(encode(seeds)), protocol_sha256=digest(plan))
    if field == 'primary':
        expected.update(source='drand', round=ROUND)
    raw = (root/'seed.json').read_bytes()
    require(raw == encode(expected), 'Incorrect seed schedule')
    return digest(raw)


def beacon(raw):
    b = json.loads(raw)
    require(b['round'] == ROUND and b['randomness'] == PULSE and
            digest(bytes.fromhex(b['signature'])) == PULSE, 'Unexpected public pulse')


def primary(root, reg, seeds):
    beacon((root/'beacon.json').read_bytes())
    seed_hash = receipt(root, reg, 'primary', seeds)
    policy = reg['primary']['files']['policy.py']
    cells, details = {}, {}
    for cell, ids in seeds.items():
        cells[cell], details[cell] = crosscheck.inspect(root, cell, ids, policy)
    result = dict(cells=cells, episodes=50000, mode='drand', policy_sha256=policy,
                  observed_all_above_99=all(c['above_99'] for c in cells.values()),
                  seed_sha256=seed_hash, protocol_sha256=reg['primary_sha256'])
    raw = (root/'summary.json').read_bytes()
    require(raw == encode(result), 'Primary statistics mismatch')
    return dict(result, registration_sha256=REG, summary_sha256=digest(raw),
                policy_bytes=reg['primary']['policy_bytes'], cells=details,
                successes=sum(c['success'] for c in cells.values()))


def image(raw):
    import numpy as np
    from PIL import Image
    with Image.open(BytesIO(raw)) as frame:
        require(frame.format == 'PNG' and frame.size == (1040, 768) and frame.mode == 'RGB',
                'Unexpected RGB frame format')
        return np.array(frame, dtype=np.uint8)


def intervention(row, first, previous, prior_seed):
    """Rebuild the first image delivered to the controller, including edits."""
    mode = row['mode']
    details = {'previous_seed':prior_seed} if mode == 'previous' else {}
    shown = stress.frame_filter(mode, row['seed'], first, previous, details)(first)
    require(row['views'] and digest(shown) == row['shown_sha256'], 'Edited opening mismatch')
    recorded = row['intervention']
    if mode == 'stickers':
        visible = recorded['visible']
        require(len(visible) == row['views'] and visible[:1] == details['visible'] and
                all(type(x) is int and 0 <= x <= len(details['spots']) for x in visible),
                'Invalid decal counts')
        details['visible'] = visible
    if mode == 'calibration':
        require(stress.np.allclose(details['affine'], recorded['affine'], atol=1e-10, rtol=0),
                'Wrong calibration transform')
        details['affine'] = recorded['affine']
    require(encode(details) == encode(recorded), 'Wrong intervention parameters')
    if mode in ('blank', 'previous', 'frozen') or row['views'] == 1:
        stream = sha256()
        for _ in range(row['views']):
            stream.update(shown)
        require(stream.hexdigest() == row['rgb_sha256'], 'Inconsistent RGB stream')
        return 1
    return 0


def camera(root, reg, seeds):
    import cv2
    import numpy as np
    cv2.setNumThreads(1)
    cv2.ocl.setUseOpenCL(False)
    stress.np, stress.cv2 = np, cv2
    receipt(root, reg, 'paired', seeds)
    entries = capture_once.read(root, seeds)
    capture_once.verify(root, reg['paired'], seeds, entries)
    successes, streams = Counter(), 0
    with ZipFile(root/'openings.zip') as archive:
        for task, ids in seeds.items():
            previous = image(archive.read(entries[task,len(ids)-1]['file']))
            with gzip.open(root/(task+'.jsonl.gz'), 'rb') as rows:
                for i in range(len(ids)):
                    first = image(archive.read(entries[task,i]['file']))
                    for mode in reg['paired']['order']:
                        row = json.loads(next(rows))
                        if row['ok']:
                            crosscheck.physical(row, {})
                        successes[mode] += row['ok']
                        streams += intervention(row, first, previous, ids[i-1])
                    previous = first
    totals = json.loads((root/'summary.json').read_bytes())['tasks']
    for mode, k in successes.items():
        require(k == sum(t['counts'][mode]['success'] for t in totals.values()), 'Camera count')
    return dict(layouts=320, per_condition=320, episodes=2240, successes=dict(successes),
                openings_reconstructed=2240, whole_rgb_streams_checked=streams,
                photos_sha256=digest((root/'openings.json').read_bytes()),
                summary_sha256=digest((root/'summary.json').read_bytes()))


def contact(root, ids):
    beacon((root/'beacon.json').read_bytes())
    p, assigned = transfer.inputs(root)
    require(not p['pilot'] and assigned == ids, 'Transfer schedule mismatch')
    transfer.report(root, p, ids)
    raw = (root/'summary.json').read_bytes()
    stats = json.loads(raw)
    require(stats['matched_openings'] == stats['matched_plans'] == 320, 'Incomplete transfer pairing')
    table = Counter()
    with gzip.open(root/'pairs.jsonl.gz', 'rb') as rows:
        for line in rows:
            pair = json.loads(line)
            table[pair['old']['ok'], pair['new']['ok']] += 1
            for row in pair.values():
                if row['ok']:
                    crosscheck.physical(row, {})
    for pattern, name in [((False,False),'neither'), ((True,True),'both'),
                          ((False,True),'improved'), ((True,False),'regressed')]:
        require(table[pattern] == stats[name], 'Wrong paired outcome count')
    require(stats['net'] == stats['new']['success'] - stats['old']['success']
            == table[False,True] - table[True,False], 'Wrong paired difference')
    return dict(summary_sha256=digest(raw), **stats)


def sampled(root):
    """Use every 500th trial and every failure, in the frozen cell order."""
    for cell in crosscheck.CELLS:
        with gzip.open(root/(cell+'.jsonl.gz'), 'rb') as rows:
            for i, line in enumerate(rows):
                row = json.loads(line)
                if i % 500 == 0 or not row['ok']:
                    yield cell, i, row


def capture_names(case, count):
    require(type(count) is int and 0 <= count <= 64, 'Invalid image count')
    return [case+'/'+name for name in ('record.json', 'control.json', 'terminal.png',
                                        *(f'rgb-{i:02d}.png' for i in range(count)))]


def capture_zip(root, cases):
    """Deterministic allowlist. Original PNG and JSON bytes, no extraction."""
    buf = BytesIO()
    with ZipFile(buf, 'w') as archive:
        for case in cases:
            record = json.loads((root/case/'record.json').read_bytes())
            for name in capture_names(case, record['views']):
                info = ZipInfo(name)
                info.create_system = 3
                info.external_attr = 0o100644 << 16
                path = root/name
                require(path.resolve().is_relative_to(root.resolve()), 'Capture outside evidence')
                archive.writestr(info, path.read_bytes())
    return buf.getvalue()


def trace(archive, case, run):
    """Recover the isolated worker's exact byte streams from recorded events."""
    data = json.loads(archive.read(case+'/control.json'))
    # Experiment.save writes timestamps under frames_s. Only the result
    # record uses views, which is a count rather than a list of times.
    views, moves = data['frames_s'], data['actions']
    require(len(views) == run['views'] and len(moves) == run['moves'], 'Event count')
    image(archive.read(case+'/terminal.png'))  # Observer only, never in the input stream.
    rgb, actions, combined = sha256(), sha256(), sha256()
    # All policy moves have positive duration. Images at the same clock time
    # as the start of a move are delivered before that move, in input order.
    events = [(t, 0, i) for i, t in enumerate(views)] + [(a[0], 1, i) for i,a in enumerate(moves)]
    require(views and views[0] == 0, 'Missing initial image')
    for t, kind, i in sorted(events):
        require(0 <= t <= run['seconds'], 'Event timestamp')
        if kind:
            action = struct.pack('<B7d', *moves[i][1:])
            actions.update(action)
            combined.update(b'M' + action)
        else:
            frame = image(archive.read(f'{case}/rgb-{i:02d}.png'))
            rgb.update(frame)
            combined.update(b'S' + struct.pack('<II', *frame.shape[:2]))
            combined.update(frame)
    for name, value in [('rgb',rgb), ('action',actions), ('trace',combined)]:
        require(value.hexdigest() == run[name+'_sha256'], f'{case}: different {name} stream')


def trials(doc, root, revision):
    require(doc['primary'] is False and doc['policy_sha256'] == revision['policy_sha256'] and
            doc['source_summary_sha256'] == revision['summary_sha256'], 'Wrong recheck source')
    cases, tests = {}, doc['trials']
    expected = list(sampled(root))
    require(len(tests) == len(expected), 'Missing or extra reruns')
    for (cell, i, row), t in zip(expected, tests):
        require((t['cell'], t['index'], t['seed']) == (cell, i, row['seed']) and
                t['original_row_sha256'] == row['row_sha256'] and t['original'] is row['ok'] and
                type(t['rerun']) is bool, 'Wrong recheck assignment')
        diff = t['changed']
        require(diff == sorted(set(diff)) and set(diff) <= set(row)-{'row_sha256','index'} and
                ('ok' in diff) == (t['original'] != t['rerun']) and
                ('trace_sha256' in diff) == (t['rerun_trace_sha256'] != row['trace_sha256']) and
                re.fullmatch('[0-9a-f]{64}', t['rerun_trace_sha256']), 'Invalid changed fields')
        case = t['capture']
        if case is None:
            require(i != 0 and row['ok'] and t['rerun'] and 'error' not in diff,
                    'Required recheck capture missing')
        else:
            require(case == f'{cell}-{i:04d}', 'Unexpected capture path')
            cases[case] = (row, t)
    totals = dict(sample=len(tests), fixed=100, additional_misses=len(tests)-100,
                  outcome_matches=sum(x['original']==x['rerun'] for x in tests),
                  exact_rows=sum(not x['changed'] for x in tests),
                  rgb_only_matches=sum(x['rgb_replay']=='matched' for x in tests),
                  changed_fields=dict(Counter(k for x in tests for k in x['changed'])))
    require(encode(doc['totals']) == encode(totals), 'Recheck totals')
    return cases


def rechecks(raw, root, revision, captures, pack):
    doc = json.loads(raw)
    cases = trials(doc, root, revision)
    body = capture_zip(captures, cases) if pack else (captures/'recheck.zip').read_bytes()
    names = []
    with ZipFile(BytesIO(body)) as archive:
        for case, (old, t) in cases.items():
            run = json.loads(archive.read(case+'/record.json'))
            require(set(run) == set(old)-{'index','row_sha256'} and run['ok'] is t['rerun']
                    and run['trace_sha256'] == t['rerun_trace_sha256'] and
                    sorted(k for k in run if run[k] != old[k]) == t['changed'], 'Capture mismatch')
            require(not {'policy_sha256','seed','shifted','task'}.intersection(t['changed']),
                    'Rerun inputs changed')
            if run['ok']:
                crosscheck.physical(run, {})
            names.extend(capture_names(case, run['views']))
            trace(archive, case, run)
        require(archive.namelist() == names, 'Unexpected recheck archive members')
    return body, dict(**doc['totals'], captured_traces=len(cases), report_sha256=digest(raw),
                      archive_sha256=digest(body))


def instructions(results):
    main = results['primary']
    camera = results['camera']
    transfer = results['transfer']
    reruns = results['recheck']
    return f"""# Reproducing the follow-up

The [registration](../registration.json) binds the [4,405-byte controller](../policy.py)
and thirteen unchanged files to [drand round {ROUND}](https://api.drand.sh/8990e7a9aaed2ffed73dbd7092123d6f289930540d7651336225dc172e51b2ce/public/{ROUND}).
The verifier checks the recorded randomness against the pinned value and hashes the
supplied signature bytes. It does not authenticate the signature. The two rounds
use different starts, so their aggregate scores alone cannot measure the repair.

## Offline audit

From the repository root use the [locked dependencies](../../requirements.txt).
The check reads only public artifacts and source. It needs no simulator window
and does not execute a policy. Verify [SHA256SUMS](SHA256SUMS) against an
independently published digest with the optional --expect-manifest option.

```sh
python -B tools/five/repair/seal.py verify
```

* **Primary**. [The registered summary](primary/summary.json) records
  {main['successes']:,} passes in 50,000 trials. Every group of 5,000 must
  exceed 99% observed, with all failures counted. File names encode task
  and condition. Each gzip contains one JSON object per zero-based index.
  [The audit](check.json) recomputes the schedule, row digests, counts,
  descriptive Wilson intervals and necessary conditions on rounded pass
  measurements. Its one-sided Clopper–Pearson bounds are supplementary,
  with Bonferroni alpha 0.005 per group for 95% simultaneous coverage under
  binomial sampling. An audit of logs cannot reconstruct unrecorded physics.
* **Camera interventions**. [All seven conditions](stress/summary.json) use
  the same [320 lossless openings](stress/openings.zip) within each layout.
  Each photograph is captured once after settling. The checker reconstructs
  all 2,240 first inputs and checks {camera['whole_rgb_streams_checked']:,}
  complete input streams from single-view or repeated-frame conditions.
  Other subsequent frames are represented by stream hashes.
* **Wider pushes**. The [paired comparison](transfer/summary.json) covers all
  320 additional layouts under a wider distribution. The old program passed
  {transfer['old']['success']}, the revision {transfer['new']['success']}.
  There were {transfer['improved']} gains and {transfer['regressed']} regressions.
  Contact can depend on previous actions. No pairs were selected by contact.
  Each line in [pairs.jsonl.gz](transfer/pairs.jsonl.gz) holds both runs.
  Equal planned force vectors need not give identical targets or timings.
* **Re-rendering**. [The follow-up sample](recheck.json) includes every 500th
  index in each group and all original failures. Of {reruns['sample']} trials,
  {reruns['outcome_matches']} matched on outcome and {reruns['exact_rows']}
  matched on every measured field. [The capture ZIP](recheck.zip) contains
  {reruns['captured_traces']} fresh traces with all requested RGB frames, actions,
  and a separate terminal image. Their RGB, command and combined stream
  digests are rebuilt from the saved bytes. Images are new measurements.

Only the primary trials enter the five-task score. The other three studies
have no success threshold. The [method and rig instructions](../README.md)
explain how the revision and the independent samples were chosen.

## Original checkers

In a fresh checkout, create the isolated copy and run the registered checks
against these archives. Run these commands from the repository root.

```sh
python -B tools/five/assemble_followup.py --expect-registration {REG}
python -B five/runs/next-rig/five/beacon.py verify --out five/next/evidence/primary
python -B five/runs/next-rig/five/verify.py --out five/next/evidence/primary
python -B five/runs/next-rig/tools/five/capture_once.py verify --out five/next/evidence/stress --primary five/next/evidence/primary
python -B tools/five/repair/transfer.py verify --out five/next/evidence/transfer
```

After extracting the ZIP under five/runs/pixels, replay a captured trial
using only the saved pictures and the revision. Re-rendering the world can
produce different pixels on a new machine.

```sh
python -B five/runs/next-rig/five/replay.py --pixels five/runs/pixels/shoves-standard-0000
```

To repeat the separate transfer study, choose a new directory. No result
from this new run changes the archived score.

```sh
python -B tools/five/repair/transfer.py plan --out five/runs/repeat-transfer
python -B tools/five/repair/transfer.py run --out five/runs/repeat-transfer --beacon five/next/evidence/primary/beacon.json
python -B tools/five/repair/transfer.py verify --out five/runs/repeat-transfer
```
""".encode()


def manifest(files):
    return ''.join(digest(raw)+'  '+name+'\n' for name,raw in sorted(files.items())).encode()


def package(out, transfer_root, pack, expected=None):
    if pack:
        require(not out.exists(), 'Use a new output directory or verify the existing one')
        folders = dict(primary=RUNS/'primary', stress=RUNS/'camera', transfer=transfer_root)
        replay = RUNS/'recheck'
    else:
        folders = {k:out/k for k in ARCHIVES}
        replay = out
    reg, helpers = sources(pack)
    # Read only named, finalized files. Never follow a manifest-supplied path.
    paths = {key+'/'+name:folders[key]/name for key, names in ARCHIVES.items() for name in names}
    paths['recheck.json'] = replay/'recheck.json'
    for path in paths.values():
        require(path.is_file() and not path.is_symlink(), f'Missing finalized file: {path}')
    files = {name:path.read_bytes() for name, path in paths.items()}
    if not pack:
        for name in ('check.json', 'REPLICATION.md', 'recheck.zip'):
            files[name] = (out/name).read_bytes()
        require((out/'SHA256SUMS').read_bytes() == manifest(files), 'Checksum list mismatch')
        if expected:
            require(digest(manifest(files)) == expected, 'Unexpected public manifest')
        require({f.relative_to(out).as_posix() for f in out.rglob('*') if f.is_file()}
                == set(files) | {'SHA256SUMS'}, 'Missing or unlisted evidence')
    require(json.loads(files['primary/beacon.json']) == json.loads(files['transfer/beacon.json']),
            'Transfer and primary draw differ')
    main, camera_ids, pair_ids, coverage = schedules()
    measured = primary(folders['primary'], reg, main)
    replays, recheck = rechecks(files['recheck.json'], folders['primary'], measured, replay, pack)
    result = dict(schema='five-follow-up-check-1', round=ROUND, randomness=PULSE,
                  helpers_sha256=helpers, coverage=coverage, primary=measured, recheck=recheck,
                  camera=camera(folders['stress'], reg, camera_ids),
                  transfer=contact(folders['transfer'], pair_ids))
    generated = {'check.json':(json.dumps(result, indent=2, sort_keys=True, allow_nan=False)+'\n').encode(),
                 'REPLICATION.md':instructions(result), 'recheck.zip':replays}
    require(all(files[k] == path.read_bytes() for k,path in paths.items()), 'Input changed during audit')
    if pack:
        files.update(generated)
        out.mkdir(parents=True, exist_ok=False)
        for name, body in sorted(files.items()):
            path = out/name
            path.parent.mkdir(exist_ok=True)
            with path.open('xb') as f:
                f.write(body)
            require(path.read_bytes() == body, f'Output mismatch: {name}')
        with (out/'SHA256SUMS').open('xb') as f:
            f.write(manifest(files))
    else:
        for name, body in generated.items():
            require(files[name] == body, 'Different recomputed artifact: '+name)
    print('Primary passes', measured['successes'], 'of 50000')
    print('Camera episodes 2240, transfer pairs 320, rechecks', recheck['sample'])
    print('SHA256SUMS digest', digest(manifest(files)))


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('action', choices=('pack', 'verify'))
    p.add_argument('--out', type=Path, default=NEXT/'evidence')
    p.add_argument('--transfer', type=Path, help='Completed transfer directory for pack')
    p.add_argument('--expect-manifest', help='Independently obtained SHA-256 of SHA256SUMS for verify')
    args = p.parse_args()
    if args.action == 'verify' and args.transfer:
        p.error('verify reads the packaged transfer folder')
    if args.expect_manifest is not None and (args.action != 'verify' or
                                              not re.fullmatch('[0-9a-f]{64}', args.expect_manifest)):
        p.error('verify accepts a lowercase SHA-256 digest')
    package(args.out, args.transfer or FIVE/'runs/transfer', args.action == 'pack', args.expect_manifest)


if __name__ == '__main__':
    main()
