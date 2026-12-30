"""Audit and seal completed fourth-round evidence, covering primary, camera and rechecks.

    python -B tools/five/wrist/seal.py pack --registration-sha256 HEX --pulse HEX
    python -B tools/five/wrist/seal.py verify --registration-sha256 HEX --pulse HEX

Only pack accesses the rig. No simulation, policy execution, shard or network access.
Use independently obtained lowercase SHA-256 and drand randomness values.
"""
import argparse
from hashlib import sha256
from importlib import util
import json
from pathlib import Path
import re
import sys

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
TOOLS = HERE.parent
FIVE = TOOLS.parents[1]/'five'
DEFAULT = FIVE/'wrist/evidence'
SECOND = 'b1e6136c05969affecf21b96af4b45ee0cc4cb329053c5996d475d05ddf038b6'
THIRD = '1ac20ea1f968f29411ece240f991c39de3c8227f4958ff8ff802f1b69f7c2f38'
THIRD_ROUND = 6774146
CUE_ROUND = 6774056
CUE = '249eeb2963cf51675d82e47e556ef90f463e3ae55013e0593ce92eadfd6ca35a'
CUE_BEACON = '09228ff169df93992f84a991f2791c62b3e99bd31e4f9efafc15b287d73742d3'
EARLIER_PROGRAMS = {
    'a649648f60dbe798e2dccffb011fae6d6759b9b7ce48a0d8210f6f3d2a2dde66',
    'f7a556eab5938ae54f502327ff82d0b56128ac714bdcae4a92761691d9ca0b32',
    '06f36f05640a9026363d557699d5f81c67740dafeefd61c239f620e359804753',
}
PINNED = {
    'wrist/assemble.py': '7381e912c52ced5ff2e4e1f8378cab482b61bbfc52d1fff4dbe3c20f35d4350f',
    'repair/seal.py': 'f6751fa00dfc1a0e43ad0504302e234f72ace3ebfd1e26369b09aeec2e94531e',
    'crosscheck.py': 'bf7ac5d2d0569b42a7f5fa08b911c6673ea747f2a97f7acc1a2073c57c192462',
}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def hex64(value):
    if not re.fullmatch('[0-9a-f]{64}', value):
        raise argparse.ArgumentTypeError('Expected 64 lowercase hexadecimal digits')
    return value


def module(name):
    """Private module instance so fourth-round pins cannot change earlier checkers."""
    source = TOOLS/name
    require(sha256(source.read_bytes()).hexdigest() == PINNED[name], 'Changed helper '+name)
    spec = util.spec_from_file_location('wrist_'+source.stem, source)
    result = util.module_from_spec(spec)
    paths = sys.path.copy()
    try:
        spec.loader.exec_module(result)
    finally:
        sys.path[:] = paths
    return result


def checker(registration, number, pulse):
    # The published primary, camera and recheck functions use exactly these
    # three round-specific constants. No registered file is copied or edited.
    require(sha256((TOOLS/'crosscheck.py').read_bytes()).hexdigest() == PINNED['crosscheck.py'],
            'Changed log verifier')
    audit = module('repair/seal.py')
    audit.REG, audit.ROUND, audit.PULSE = hex64(registration), number, hex64(pulse)
    return audit


def sources(registration, pack):
    builder = module('wrist/assemble.py').builder()
    files = builder.inputs(False, registration)
    raw = files[Path('five/registration.json')]
    require(sha256(raw).hexdigest() == registration, 'Wrong registration digest')
    reg = json.loads(raw)
    plan = reg['primary']
    require(type(reg['round']) is int and reg['round'] > THIRD_ROUND, 'Expected a later round')
    require(plan['policy_bytes'] == len(files[Path('five/policy.py')]) and
            plan['files']['policy.py'] not in EARLIER_PROGRAMS, 'Expected the new controller')
    helpers = {'tools/five/'+k:v for k,v in PINNED.items()}
    for path in (TOOLS/'assemble_followup.py', Path(__file__)):
        helpers['tools/five/'+path.resolve().relative_to(TOOLS).as_posix()] = sha256(path.read_bytes()).hexdigest()
    for name, data in files.items():
        if pack:
            require((builder.ROOT/name).read_bytes() == data, f'Unexpected rig file: {name}')
        if name.parts[0] == 'tools' or name.name == 'replay.py':
            helpers[name.as_posix()] = sha256(data).hexdigest()
    return reg, helpers, builder.ROOT/'five/runs'


def cue_pulse():
    raw = (FIVE/'analysis/cue/evidence/beacon.json').read_bytes()
    require(sha256(raw).hexdigest() == CUE_BEACON, 'Changed earbud intervention beacon')
    packet = json.loads(raw)
    root = hex64(packet['randomness'])
    require(root == CUE and type(packet['round']) is int and packet['round'] == CUE_ROUND
            and sha256(bytes.fromhex(packet['signature'])).hexdigest() == root,
            'Different earbud intervention pulse')
    return root


def schedules(audit, cue):
    """Compare the assigned streams. Never skip, replace or resample a collision."""
    first = audit.crosscheck.ROOT
    require(len({first, SECOND, THIRD, cue, audit.PULSE}) == 5, 'Repeated public draw')
    earlier = audit.layout(first)[2] | audit.layout(SECOND)[2]
    transfer = audit.draw(SECOND, b'five-contact-transfer-v1/', 320, earlier)
    earbuds = audit.draw(cue, b'five-earbud-cue-v1/', 128, earlier)
    earlier.update(audit.layout(THIRD)[2])
    extra = audit.draw(THIRD, b'five-frontier-stress-v1/', 4000, earlier)
    raw = (FIVE/'frontier/evidence/extra/seed.json').read_bytes()
    require(audit.digest(raw) == '597fcca7a75000a070c0e2ebac08b7d8f6344428ae7e0f4f19430342e66d70ba',
            'Different supplementary draw')
    keys = ('shoves-standard','shoves-ood','earbuds-standard','earbuds-ood')
    previous = json.loads(raw)
    require(previous['root'] == THIRD and previous['cue_root'] == cue and
            [v for k in keys for v in previous['seeds'][k]] == extra, 'Supplementary schedule')
    require(len(earlier) == 3*50_320 + 448 + 4_000, 'Unexpected previous draw overlap')
    primary, camera, ids = audit.layout(audit.PULSE)
    require(len(ids) == 50320 and min(ids) >= 1_000_000, 'Duplicate or development ID')
    require(ids.isdisjoint(earlier), 'Fourth round overlaps an earlier draw')
    coverage = dict(distinct_current=len(ids), distinct_previous=len(earlier), overlap=0,
                    primary=sum(map(len,primary.values())), camera=sum(map(len,camera.values())),
                    previous_pulses=[first,SECOND,cue,THIRD], previous_extra=len(extra), previous_transfer=len(transfer),
                    previous_cue=len(earbuds), previous_ids_sha256=audit.digest(audit.encode(sorted(earlier))))
    return primary, camera, coverage


def instructions(report, url):
    p, camera, replay = report['primary'], report['camera'], report['recheck']
    pin = p['registration_sha256']
    return f"""# Checking the fourth draw

The [registration](../registration.json) records a [controller](../policy.py)
of {p['policy_bytes']:,} bytes and thirteen unchanged files. Independently compare the
registration digest with its pre-draw publication and the randomness with
[drand round {report['round']:,}]({url}). The verifier checks those supplied
values and the SHA-256 of the archived signature bytes. It does not authenticate
signatures. From the repository root use the [locked environment](../../requirements.txt).

~~~sh
python -B tools/five/wrist/seal.py verify --registration-sha256 {pin} --pulse {report['randomness']}
~~~

Use the optional --expect-manifest flag to pin [SHA256SUMS](SHA256SUMS) to an
independently published hash. The supplementary [camera comparison](../paired/) has its own verifier
and is outside this manifest. All checks run offline without a simulation or
controller execution.

## What the records show

* The [primary logs](primary/summary.json) contain {p['successes']:,} passes in
  {p['episodes']:,} episodes. The criterion is strictly over 99% observed in
  every cell of 5,000. Failures and errors count. Each gzip stores one JSON
  row per zero-based index. The [audit](check.json) checks order, IDs, source
  hashes, measured pass fields, counts and descriptive Wilson intervals.
  One-sided Clopper–Pearson lower bounds are additional diagnostics, with
  Bonferroni alpha 0.005 per cell for 95% simultaneous coverage under binomial
  sampling. Logged values cannot reconstruct unrecorded physics.
* The [camera study](stress/summary.json) uses {camera['layouts']} other layouts.
  One [base frame per layout](stress/openings.zip) precedes the seven interventions.
  The checker rebuilds {camera['openings_reconstructed']:,} first frames and
  {camera['whole_rgb_streams_checked']:,} complete single-view or repeated-image
  streams. Other later views are represented by digests.
* [Re-rendering](recheck.json) covers every 500th index in each cell plus all
  failures. Of {replay['sample']} trials, {replay['outcome_matches']} agreed on
  outcome and {replay['exact_rows']} agreed on every recorded result field.
  The [capture archive](recheck.zip) stores {replay['captured_traces']} new
  traces. RGB, command and event digests are rebuilt from these PNGs and
  commands. The terminal image is observer-only.

The checker reconstructs the three earlier primary and camera draws, 320 wider
push pairs, 128 earbud pairs and 4,000 extra starts from the public pulses.
It cross-checks the last group against the [archived IDs](../../frontier/evidence/extra/seed.json).
The fourth primary and camera schedules share none of their 50,320 IDs
with those 155,408 earlier layouts. No earlier outcome enters this check.
Only the primary rows enter the registered five-task score. Independent starts
preclude a paired comparison of successive primary totals.

## Registered checks

To run the original checks against this copy, build the rig in a fresh checkout.

~~~sh
python -B tools/five/wrist/assemble.py --expect-registration {pin}
python -B five/runs/wrist-rig/five/beacon.py verify --out five/wrist/evidence/primary
python -B five/runs/wrist-rig/five/verify.py --out five/wrist/evidence/primary
python -B five/runs/wrist-rig/tools/five/capture_once.py verify --out five/wrist/evidence/stress --primary five/wrist/evidence/primary
~~~

To separately re-execute the controller from a capture, extract recheck.zip
under five/runs/pixels and run the following from the repository root.

~~~sh
python -B five/runs/wrist-rig/five/replay.py --pixels five/runs/pixels/shoves-standard-0000
~~~
""".encode()


def directory(out, archives, pack):
    """The paired comparison lives outside this primary evidence tree."""
    if not out.exists():
        require(pack, 'Missing evidence directory')
        return
    require(out.is_dir() and not out.is_symlink(), 'Invalid evidence directory')
    listed = {p.name for p in out.iterdir()}
    if pack:
        require(not listed, 'Output must be new or empty')
        return
    root_files = {'check.json', 'recheck.json', 'recheck.zip', 'REPLICATION.md', 'SHA256SUMS'}
    require(listed == root_files | set(archives), 'Unexpected evidence inventory')
    for name in root_files:
        path = out/name
        require(path.is_file() and not path.is_symlink(), f'Invalid evidence file: {path}')
    for folder, names in archives.items():
        path = out/folder
        require(path.is_dir() and not path.is_symlink() and {p.name for p in path.iterdir()} == set(names),
                f'Unexpected archive inventory: {folder}')


def package(out, registration, pulse, pack, expected=None):
    reg, helpers, runs = sources(registration, pack)
    a = checker(registration, reg['round'], pulse)
    archives = {k:a.ARCHIVES[k] for k in ('primary','stress')}
    directory(out, archives, pack)
    folders = {'primary':runs/'primary', 'stress':runs/'camera'} if pack else {k:out/k for k in archives}
    replay = runs/'recheck' if pack else out
    paths = {k+'/'+name:folders[k]/name for k,names in archives.items() for name in names}
    paths['recheck.json'] = replay/'recheck.json'
    for path in paths.values():
        require(path.is_file() and not path.is_symlink(), f'Missing finalized file: {path}')
    files = {name:path.read_bytes() for name,path in paths.items()}
    if not pack:
        for name in ('check.json','recheck.zip','REPLICATION.md'):
            files[name] = (out/name).read_bytes()
        manifest = a.manifest(files)
        require((out/'SHA256SUMS').read_bytes() == manifest, 'Manifest mismatch')
        if expected:
            require(a.digest(manifest) == expected, 'Unexpected published digest')
    main, ids, coverage = schedules(a, cue_pulse())
    stats = a.primary(folders['primary'], reg, main)
    body, reruns = a.rechecks(files['recheck.json'], folders['primary'], stats, replay, pack)
    report = dict(schema='five-wrist-check-1', round=reg['round'], randomness=pulse,
                  helpers_sha256=helpers, coverage=coverage, primary=stats, recheck=reruns,
                  camera=a.camera(folders['stress'], reg, ids))
    generated = {'recheck.zip':body, 'REPLICATION.md':instructions(report, reg['url']),
                 'check.json':(json.dumps(report, sort_keys=True, indent=2, allow_nan=False)+'\n').encode()}
    require(all(path.read_bytes() == files[name] for name,path in paths.items()), 'Inputs changed during audit')
    if pack:
        files.update(generated)
        out.mkdir(parents=True, exist_ok=True)
        for name, raw in [*sorted(files.items()), ('SHA256SUMS',a.manifest(files))]:
            path = out/name
            path.parent.mkdir(exist_ok=True)
            with path.open('xb') as f:
                f.write(raw)
            require(path.read_bytes() == raw, f'Output mismatch: {name}')
    else:
        for name, raw in generated.items():
            require(files[name] == raw, f'Recomputed {name} differs')
    print('Primary passes', stats['successes'], 'of', stats['episodes'])
    print('Camera episodes', report['camera']['episodes'], 'rechecks', reruns['sample'])
    print('SHA256SUMS digest', a.digest(a.manifest(files)))


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('action', choices=('pack','verify'))
    parser.add_argument('--out', type=Path, default=DEFAULT)
    parser.add_argument('--registration-sha256', required=True, type=hex64)
    parser.add_argument('--pulse', required=True, type=hex64)
    parser.add_argument('--expect-manifest', type=hex64)
    args = parser.parse_args()
    if args.action == 'pack' and args.expect_manifest:
        parser.error('Use --expect-manifest with verify')
    package(args.out, args.registration_sha256, args.pulse, args.action == 'pack', args.expect_manifest)


if __name__ == '__main__':
    main()
