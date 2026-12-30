"""Commit to a fixed ten-cell protocol before issuing any evaluation seeds."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import secrets
import sys
from importlib.metadata import version

HERE = Path(__file__).resolve().parent
TASKS = ('letters', 'cube', 'pens', 'earbuds', 'shoves')
CELLS = {task + ('-ood' if shifted else '-standard'): (task, shifted)
         for task in TASKS for shifted in (False, True)}
SOURCES = ('policy.py', 'bench.py', 'robot.py', 'letters.py', 'cube.py',
           'pens.py', 'earbuds.py', 'isolated.py', 'requirements.txt',
           'freeze.py', 'evaluate.py', 'verify.py', 'stress.py', 'beacon.py')
N, SHARD = 5000, 20


def check(condition, message):
    if not condition:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def encode(obj):
    return (json.dumps(obj, sort_keys=True, ensure_ascii=False, allow_nan=False,
                       separators=(',', ':')) + '\n').encode()


def save(path, data):
    """One writer per path. Readers see only complete, durable snapshots."""
    tmp = path.with_suffix(path.suffix + '.writing')
    with tmp.open('wb') as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)


def protocol(n, runtime=None):
    check(type(n) is int and 0 < n <= N, 'Invalid cell size')
    raw = {name: (HERE / name).read_bytes() for name in SOURCES}
    size = len(raw['policy.py'])
    check(0 < size <= 5000, 'Policy size must be 1..5000 bytes')
    raw['policy.py'].decode('utf-8')
    pins = dict(line.strip().split('==') for line in raw['requirements.txt'].decode().splitlines()
                if line.strip() and not line.startswith('#'))
    if runtime is None:
        runtime = dict(python=platform.python_version(), implementation=platform.python_implementation(),
                       packages={pkg: version(pkg) for pkg in pins})
    check(runtime['python'].startswith('3.12.') and runtime['implementation'] == 'CPython',
          'Use CPython 3.12')
    check(pins.get('mujoco') == '4.2.0' and runtime['packages'] == pins, 'Install the locked requirements')
    return dict(schema=1, files={name: digest(data) for name, data in raw.items()},
                policy_bytes=size, runtime=runtime, cells=list(CELLS), per_cell=n,
                pilot=n < N, shard=SHARD, seed_scheme='five-v1/sha256-first53-rejection',
                isolated=True, timeout_s=30, simulation_limit_s=45, settle_s=.6,
                criterion='Every cell strictly above 99% observed success. Count errors and timeouts as failures.',
                interval='Wilson 95% two-sided, per cell, descriptive, no multiplicity correction')


def derive(root, n):
    """Uniform 53-bit integers readable exactly in Python and JavaScript.

    A single stream allocates all cells without replacement. Reserve the
    first million IDs for development. No task or outcome enters the draw.
    """
    check(isinstance(root, str) and re.fullmatch('[0-9a-f]{64}', root), 'Root must be 64 lowercase hex digits')
    prefix = b'five-v1/' + bytes.fromhex(root)
    seen, seeds = set(), {name: [] for name in CELLS}
    counter = 0
    for cell in seeds:
        while len(seeds[cell]) < n:
            block = hashlib.sha256(prefix + counter.to_bytes(8, 'big')).digest()
            counter += 1
            seed = int.from_bytes(block[:8], 'big') >> 11
            if seed < 1_000_000 or seed in seen:
                continue
            seeds[cell].append(seed)
            seen.add(seed)
    return seeds


def register(out, n, supplied=None):
    plan = protocol(n)
    if supplied is not None:
        check(re.fullmatch('[0-9a-f]{64}', supplied), 'Use 64 lowercase hex digits')
    out.mkdir(parents=True, exist_ok=False)
    save(out/'protocol.json', encode(plan))
    # New entropy is deliberately unavailable until the protocol is on disk.
    root = secrets.token_hex(32) if supplied is None else supplied
    draw = dict(root=root, source='fresh' if supplied is None else 'supplied',
                protocol_sha256=digest(encode(plan)), seeds_sha256=digest(encode(derive(root, n))))
    save(out/'seed.json', encode(draw))
    print('Protocol', draw['protocol_sha256'], 'policy bytes', plan['policy_bytes'])
    print('Pilot' if plan['pilot'] else 'Replay' if supplied else 'Fresh evaluation',
          len(CELLS) * n, 'episodes, seed schedule SHA-256', draw['seeds_sha256'])


def load(out, *, running=False):
    record = (out/'protocol.json').read_bytes()
    plan = json.loads(record)
    expected = protocol(plan['per_cell'], None if running else plan['runtime'])
    check(record == encode(expected), 'Protocol, frozen source or runtime mismatch')
    draw = json.loads((out/'seed.json').read_bytes())
    check(draw['protocol_sha256'] == digest(record), 'Draw belongs to a different protocol')
    check(draw['source'] in ('fresh', 'supplied', 'drand'), 'Unknown seed provenance')
    if draw['source'] == 'drand':
        from beacon import verify_draw
        verify_draw(out, draw)
    seeds = derive(draw['root'], plan['per_cell'])
    check(draw['seeds_sha256'] == digest(encode(seeds)), 'Seed schedule mismatch')
    return plan, draw, seeds


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, default=Path('runs'))
    parser.add_argument('--pilot', type=int, help='Unofficial sample count per cell, 1..4999')
    parser.add_argument('--root', help='Replay a supplied 64-digit lowercase hex root')
    args = parser.parse_args()
    if args.pilot is not None:
        check(0 < args.pilot < N and '--out' in sys.argv, 'Pilots require --out DIR and 1..4999 rows per cell')
    register(args.out, args.pilot or N, args.root)
