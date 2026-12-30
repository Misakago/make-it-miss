"""Rebuild the follow-up rig offline. No imports from the rig, no draws or runs.

From the repository root, run python -B tools/five/assemble_followup.py.
The resulting root is five/runs/next-rig. From there, after a draw exists,
the original commands use only the copied apparatus and its own runs/:

    python -B five/beacon.py verify
    python -B tools/five/resume.py --jobs 5

Only before publication, use --before-registration to allow a missing
five/next/registration.json. From the build root use the original
python -B five/beacon.py seal --round NUMBER, then publish the exact bytes
of the generated five/registration.json as five/next/registration.json
in the repository. Reassemble without the flag before issuing a draw.
Use a new checkout for different bytes. This script never replaces a file.
"""
import argparse
from datetime import datetime, timezone
from hashlib import sha256
import json
import os
from pathlib import Path
import re

TOOLS = Path(__file__).resolve().parent
SOURCE = TOOLS.parents[1] / 'five'
NEXT = SOURCE / 'next'
ROOT = SOURCE / 'runs' / 'next-rig'
ORIGINAL = '5c050bd3e6267bbe4034a46341c1dd40d6dc5ae2a5e8809895a94d81a1d8ecc9'
# The optional recovery wrapper is outside the registered source set.
RESUME = '7e13fcd12352bfffca43aac63475419ca3dd74130b06cfcf9bb8918c312112c2'


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(raw):
    return sha256(raw).hexdigest()


def encode(obj):
    return (json.dumps(obj, sort_keys=True, ensure_ascii=False, allow_nan=False,
                       separators=(',', ':')) + '\n').encode()


def pinned(path, expected):
    raw = path.read_bytes()
    require(digest(raw) == expected, f'Changed source: {path}')
    return raw


def validate(raw, original, policy):
    """Reconstruct the canonical declaration using only permitted differences."""
    plan = json.loads(raw)
    expected = json.loads(original)
    k = plan['round']
    require(type(k) is int and k > expected['round'], 'Expected a later drand round')
    scheduled = datetime.fromtimestamp(1595431050 + (k - 1) * 30, timezone.utc)
    expected.update(round=k, scheduled_utc=scheduled.isoformat(),
                    url=f"https://api.drand.sh/{expected['chain']}/public/{k}")
    main = expected['primary']
    # freeze.py allows CPython 3.12 patch releases with exactly the same pins.
    version = plan['primary']['runtime']['python']
    require(re.fullmatch(r'3\.12\.[0-9]+', version), 'Expected CPython 3.12')
    main['runtime']['python'] = version
    main['policy_bytes'] = len(policy)
    main['files']['policy.py'] = digest(policy)
    expected['paired']['main'] = main
    for field in ('primary', 'paired'):
        expected[field + '_sha256'] = digest(encode(expected[field]))
    require(raw == encode(expected), 'Follow-up declaration, protocol or source mismatch')


def inputs(before, expected):
    if expected is not None:
        require(re.fullmatch('[0-9a-f]{64}', expected), 'Expected 64 lowercase SHA-256 digits')
    original = pinned(SOURCE / 'registration.json', ORIGINAL)
    manifest = json.loads(original)['primary']['files']
    files = {Path('five') / name: pinned(SOURCE / name, value)
             for name, value in manifest.items() if name != 'policy.py'}
    require(len(files) == 13, 'Unexpected original manifest')
    policy = (NEXT / 'policy.py').read_bytes()
    require(0 < len(policy) <= 5000, 'Policy must be 1..5000 raw bytes')
    policy.decode('utf-8')
    files[Path('five/policy.py')] = policy
    files[Path('tools/five/resume.py')] = pinned(TOOLS / 'resume.py', RESUME)
    # The camera study reuses the previously published capture-once method.
    files[Path('tools/five/capture_once.py')] = pinned(TOOLS / 'capture_once.py',
        '0442df3881e2d82a3fbe617d96d8c8c13cafe00a1b9b86ffe537383b8fc9a692')
    files[Path('five/replay.py')] = pinned(SOURCE / 'replay.py',
        '256a4f796ee4813d7a796abb6c8c9c51653f9765b7e0f86ab6b536f8782e262d')
    files[Path('tools/five/recheck.py')] = pinned(TOOLS / 'recheck.py',
        'b3d9d626d24f3952408a41e7823247274cf6016811fe85ad440f0e6e23ce393a')
    path = NEXT / 'registration.json'
    if path.exists():
        raw = pinned(path, expected) if expected else path.read_bytes()
        validate(raw, original, policy)
        files[Path('five/registration.json')] = raw
    else:
        require(before and not expected, f'Missing {path}. Only pre-registration setup allows --before-registration')
    return files


def assemble(files):
    # Check all existing destinations before creating any. Do not descend into
    # run outputs or let a symlink/junction redirect a write to another rig.
    rig, helpers = ROOT / 'five', ROOT / 'tools' / 'five'
    for path in (ROOT.parent, ROOT, rig, helpers.parent, helpers, rig / 'runs'):
        junction = os.name == 'nt' and path.is_junction()
        require(not path.is_symlink() and not junction and (not path.exists() or path.is_dir()),
                f'Unsafe directory: {path}')
    for folder in (rig, helpers):
        if folder.exists():
            for path in folder.iterdir():
                if path.name in ('runs', '__pycache__') and path.is_dir():
                    continue
                require(path.relative_to(ROOT) in files, f'Unexpected file in rig: {path}')
    missing = []
    for rel, data in files.items():
        path = ROOT / rel
        require(not path.is_symlink(), f'Unexpected link: {path}')
        if path.exists():
            require(path.is_file() and path.read_bytes() == data, f'Refusing to overwrite: {path}')
        else:
            missing.append((path, data))
    for path, data in missing:
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open('xb') as f:
            f.write(data)
    for rel, data in files.items():
        require((ROOT / rel).read_bytes() == data, f'Copy mismatch: {rel}')


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('--before-registration', action='store_true', help='Allow a missing follow-up registration')
    p.add_argument('--expect-registration', metavar='SHA256', help='Pin the published follow-up registration')
    args = p.parse_args()
    files = inputs(args.before_registration, args.expect_registration)
    assemble(files)
    policy = files[Path('five/policy.py')]
    registration = files.get(Path('five/registration.json'))
    print('Build root:', ROOT)
    print('Policy:', len(policy), 'bytes, SHA-256', digest(policy))
    print('Registration SHA-256:', digest(registration) if registration else 'UNREGISTERED')
    print('Recovery wrapper SHA-256 (outside registration):', RESUME)


if __name__ == '__main__':
    main()
