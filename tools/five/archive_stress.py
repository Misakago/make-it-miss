"""Preserve the rejected first camera stress batch. Python standard library only.

    python -B tools/five/archive_stress.py pack --source five/runs/stress --out five/evidence/stress-original
    python -B tools/five/archive_stress.py verify --out five/evidence/stress-original

Pack reads completed shards and creates a new directory. Verify reads only
the archive and repository sources. Neither command runs the simulator or
issues a paired score. Exit status zero means the rejected batch is intact.
"""
import argparse
import gzip
import json
from pathlib import Path
import re
import sys

FIVE = Path(__file__).resolve().parents[2] / 'five'
sys.dont_write_bytecode = True
sys.path.insert(0, str(FIVE))
import beacon
import stress
from freeze import check, digest, encode
from verify import compress


# The first hash is the public five-prereg-1 registration. The latter two
# were measured after the failed pairing check, before creating this archive.
# BATCH hashes exact shard bytes concatenated in task then index order.
REGISTRATION = '5c050bd3e6267bbe4034a46341c1dd40d6dc5ae2a5e8809895a94d81a1d8ecc9'
RECEIPT = 'c4ac23673b2414407d6443706b1487b238cea8835c8efbf378399ee84ab6dec4'
BATCH = '0fd8d3fa2bf316ade021af8aae96a25d035d49b78b8c5908fb3570f584133b35'


def schedule(folder):
    check(digest(beacon.PLAN.read_bytes()) == REGISTRATION, 'Changed registration')
    reg = beacon.read_declaration()
    plan = stress.read_plan(folder, running=False)
    check(plan == reg['paired'], 'Expected the registered full stress protocol')
    files = {name: (folder / name).read_bytes() for name in ('protocol.json', 'seed.json')}
    check(digest(files['seed.json']) == RECEIPT, 'Different original seed receipt')
    root = json.loads(files['seed.json'])['root']
    ids = stress.schedule(root, plan['tasks'], plan['per_task'])
    expected = dict(root=root, protocol_sha256=reg['paired_sha256'],
                    seeds_sha256=digest(encode(ids)))
    check(files['seed.json'] == encode(expected), 'Seed schedule mismatch')
    return files, plan, ids


def collect(folder, ids, packing):
    names = {t + '.jsonl.gz' for t in ids}
    present = {p.name for p in folder.iterdir()} - {'protocol.json', 'seed.json'}
    if packing:
        check(present <= names | {'evaluation.lock', 'shards'}, 'Unexpected source files')
        shards = folder / 'shards'
        expected = {f'{t}-{i:03}.jsonl' for t in ids for i in range(len(ids[t]))}
        check({p.name for p in shards.iterdir()} == expected, 'Missing or extra shards')
    else:
        check(present == names | {'diagnostic.json'}, 'Unexpected archive contents')
    for task, seeds in ids.items():
        path = folder / (task + '.jsonl.gz')
        if packing:
            chunks = []
            for i in range(len(seeds)):
                data = (shards / f'{task}-{i:03}.jsonl').read_bytes()
                check(len(data.splitlines()) == len(stress.MODES), 'Incomplete layout')
                chunks.append(data)
            raw = b''.join(chunks)
            archive = path.read_bytes() if path.exists() else compress(raw)
            check(gzip.decompress(archive) == raw, f'{task}: shards and archive differ')
        else:
            archive = path.read_bytes()
            raw = gzip.decompress(archive)
        yield task, raw, archive


def counts(rows):
    success = sum(r['ok'] for r in rows)
    return dict(n=len(rows), success=success, failed=len(rows)-success)


def diagnose(folder, packing):
    files, plan, ids = schedule(folder)
    policy = plan['main']['files']['policy.py']
    modes = plan['order']
    changed, previous = [], []
    all_rows = {mode: [] for mode in modes}
    tasks = {}
    batch = bytearray()
    for task, raw, archive in collect(folder, ids, packing):
        files[task + '.jsonl.gz'] = archive
        batch.extend(raw)
        rows = [json.loads(line) for line in raw.splitlines()]
        width = len(modes)
        seeds = ids[task]
        check(len(rows) == width*len(seeds) and b''.join(map(encode, rows)) == raw,
              f'{task}: invalid row count or encoding')
        groups = [dict(zip(modes, rows[k:k+width])) for k in range(0, len(rows), width)]
        for i, group in enumerate(groups):
            for mode, row in group.items():
                stress.validate(row, task, i, seeds, mode, policy)
                check(row['views'] > 0 and all(re.fullmatch('[0-9a-f]{64}', row[key])
                      for key in ('opening_sha256', 'shown_sha256')), 'Missing RGB evidence')
                all_rows[mode].append(row)
            # The frozen stress.report stops at the first of these errors.
            # Enumerate both violations for every layout without changing rows.
            openings = {m: r['opening_sha256'] for m, r in group.items()}
            if len(set(openings.values())) > 1:
                changed.append(dict(task=task, index=i, seed=seeds[i], opening_sha256=openings))
            expected = groups[i-1]['native']['opening_sha256']
            shown = group['previous']['shown_sha256']
            if expected != shown:
                previous.append(dict(task=task, index=i, seed=seeds[i],
                                     previous_index=(i-1) % len(seeds), previous_seed=seeds[i-1],
                                     expected_sha256=expected, shown_sha256=shown))
        tasks[task] = dict(rows_sha256=digest(raw), gzip_sha256=digest(archive),
                           counts={m: counts([g[m] for g in groups]) for m in modes})
    check(digest(batch) == BATCH, 'Different batch or changed raw records')
    check(changed or previous, 'This tool is only for the rejected batch')
    diag = dict(
        schema='five-original-stress-diagnostic-v1', primary=False, strict_pairing=False,
        status='REJECTED', registration_sha256=REGISTRATION, protocol_sha256=digest(files['protocol.json']),
        seed_sha256=RECEIPT, policy_sha256=policy, batch_sha256=BATCH,
        note='Raw counts include every episode. The registered RGB pairing checks failed. '
             'No paired effects are reported. Indices are zero-based within each task. '
             'A layout can fail both checks. Hash differences alone do not identify the cause.',
        task_order=list(ids), condition_order=modes, layouts=sum(map(len, ids.values())),
        episodes=sum(map(len, all_rows.values())), tasks=tasks,
        counts={m: counts(rows) for m, rows in all_rows.items()},
        opening_mismatch_count=len(changed), opening_mismatches=changed,
        previous_mismatch_count=len(previous), previous_mismatches=previous)
    files['diagnostic.json'] = (json.dumps(diag, indent=2, sort_keys=True) + '\n').encode()
    return files, diag


def main():
    cli = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = cli.add_subparsers(dest='action', required=True)
    pack = sub.add_parser('pack')
    pack.add_argument('--source', type=Path, default=FIVE/'runs'/'stress')
    for cmd in (pack, sub.add_parser('verify')):
        cmd.add_argument('--out', type=Path, default=FIVE/'evidence'/'stress-original')
    args = cli.parse_args()
    out = args.out.resolve()
    if args.action == 'pack':
        source = args.source.resolve()
        check(not out.is_relative_to(source), 'Keep the source directory read-only')
        files, _ = diagnose(source, True)
        out.mkdir(parents=True, exist_ok=False)
        for name, data in files.items():
            with (out/name).open('xb') as f:
                f.write(data)
    files, diag = diagnose(out, False)
    check((out/'diagnostic.json').read_bytes() == files['diagnostic.json'], 'Diagnostic mismatch')
    print('Original archive intact.', diag['episodes'], 'rows. Strict RGB pairing REJECTED.')
    print('Unequal opening groups:', diag['opening_mismatch_count'],
          'Incorrect previous references:', diag['previous_mismatch_count'])
    print('Raw successes:', {mode: c['success'] for mode, c in diag['counts'].items()},
          'out of', diag['layouts'])
    print('Diagnostic SHA-256:', digest(files['diagnostic.json']))


if __name__ == '__main__':
    main()
