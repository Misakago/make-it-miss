"""Check all ten compressed logs and recompute every reported count offline."""
import argparse
import gzip
import io
import json
import math
from pathlib import Path
import re

from freeze import CELLS, SHARD, check, digest, encode, load, save


def wilson(k, n):
    z = 1.959963984540054
    p = k / n
    middle = p + z*z/(2*n)
    radius = z * math.sqrt((p*(1-p) + z*z/(4*n))/n)
    return [round(max(0., min(1., x/(1+z*z/n))), 9) for x in (middle-radius, middle+radius)]


def check_row(row, cell, i, seed, policy):
    task, shifted = CELLS[cell]
    tag = f'{cell} row {i}'
    check(row['task'] == task and row['shifted'] is shifted and row['index'] == i and
          type(row['seed']) is int and row['seed'] == seed, tag + ' input mismatch')
    check(row['policy_sha256'] == policy, tag + ' program mismatch')
    for field in ('rgb_sha256', 'action_sha256', 'trace_sha256'):
        check(re.fullmatch('[0-9a-f]{64}', row[field]), tag + ' invalid ' + field)
    check(type(row['ok']) is bool and type(row['score']['ok']) is bool, tag + ' invalid status')
    check(type(row['views']) is int and 0 <= row['views'] <= 64 and
          type(row['moves']) is int and 0 <= row['moves'] <= 96, tag + ' invalid counters')
    if row['ok']:
        check(row['score']['ok'] and row['error'] is None and row['views'] and row['moves']
              and not row['arms_hit'] and row['warnings'] == 0 and 0 <= row['seconds'] <= 45.001
              and 0 <= row['penetration_mm'] <= 2., tag + ' conflicting pass')
    payload = {k: v for k, v in row.items() if k != 'row_sha256'}
    check(digest(encode(payload)) == row['row_sha256'], tag + ' bad row checksum')


def read_shard(path, cell, start, seeds, policy, *, partial=False):
    raw = path.read_bytes()
    rows = [json.loads(line) for line in raw.splitlines()]
    need = min(SHARD, len(seeds)-start)
    check(len(rows) == need or (partial and 0 < len(rows) < need), f'Bad length {path}')
    check(raw == b''.join(map(encode, rows)), f'Noncanonical shard {path}')
    for i, row in enumerate(rows, start):
        check_row(row, cell, i, seeds[i], policy)
    return rows


def compress(raw):
    buf = io.BytesIO()
    with gzip.GzipFile(filename='', fileobj=buf, mode='wb', compresslevel=6, mtime=0) as stream:
        stream.write(raw)
    return buf.getvalue()


def report(out, *, pack=False):
    plan, draw, seeds = load(out, running=pack)
    mode = 'pilot' if plan['pilot'] else 'replay' if draw['source'] == 'supplied' else draw['source']
    policy = plan['files']['policy.py']
    cells = {}
    for cell, ids in seeds.items():
        path = out / (cell + '.jsonl.gz')
        if pack:
            folder = out/'shards'/cell
            raw = b''.join(encode(row) for start in range(0, len(ids), SHARD)
                           for row in read_shard(folder/f'{start:05d}.jsonl', cell, start, ids, policy))
            if path.exists():
                check(gzip.decompress(path.read_bytes()) == raw, f'Archive and shards disagree for {cell}')
            else:
                save(path, compress(raw))
        archive = path.read_bytes()
        raw = gzip.decompress(archive)
        lines = raw.splitlines(keepends=True)
        n = len(ids)
        check(len(lines) == n, f'Incomplete cell {cell}')
        failures = []
        for i, line in enumerate(lines):
            row = json.loads(line)
            check(encode(row) == line, f'Noncanonical line in {cell}')
            check_row(row, cell, i, ids[i], policy)
            if not row['ok']:
                failures.append(dict(index=i, seed=ids[i], error=row['error']))
        k = n - len(failures)
        cells[cell] = dict(success=k, n=n, rate=k/n, above_99=k*100 > 99*n,
                           wilson95=wilson(k, n), failures=failures, rows_sha256=digest(raw),
                           gzip_sha256=digest(archive))
        print(f'{cell:18} {k}/{n}  Wilson lower {wilson(k,n)[0]:.5%}')
    result = dict(mode=mode, protocol_sha256=draw['protocol_sha256'],
                  seed_sha256=digest((out/'seed.json').read_bytes()), policy_sha256=policy,
                  observed_all_above_99=all(c['above_99'] for c in cells.values()),
                  episodes=sum(c['n'] for c in cells.values()), cells=cells)
    target = out/'summary.json'
    if pack and not target.exists():
        save(target, encode(result))
    check(target.read_bytes() == encode(result), 'Summary mismatch')
    print(mode, result['episodes'], 'episodes. All cells above 99% observed', result['observed_all_above_99'])
    print('Summary SHA-256', digest(encode(result)))
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, default=Path('runs'))
    report(parser.parse_args().out)
