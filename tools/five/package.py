"""Create the portable native audit kit and lossless replay and subtitle ZIPs.

Run in the pinned Python environment after recheck.py and the film build.
Only the enumerated files may enter an archive. The recorded benchmark
source and all of its primary measurements travel together.
"""
from hashlib import sha256
import json
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_STORED, ZIP_DEFLATED

from crosscheck import audit

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT/'five'
PUBLIC = WORK/'evidence'
OUT = ROOT/'out/five'
RERUN = WORK/'runs/recheck'
LANG = ('en', 'zh-CN', 'zh-TW', 'ja', 'ko')


def put(name, items):
    """Portable, deterministic zip entries. Never include working paths."""
    with ZipFile(OUT/name, 'w') as archive:
        for path, body in sorted(items.items()):
            if not path.isascii() or '..' in path or path.startswith('/') or '\\' in path or ':' in path:
                raise ValueError('Invalid archive member')
            info = ZipInfo(path, date_time=(2026, 12, 30, 0, 0, 0))
            info.external_attr = 0o100644 << 16
            info.create_system = 3
            raw = body.read_bytes() if isinstance(body, Path) else body.encode('utf8')
            compress = ZIP_STORED if path.endswith(('.png','.gz')) else ZIP_DEFLATED
            archive.writestr(info, raw, compress_type=compress)
    with ZipFile(OUT/name) as archive:
        if archive.testzip() or sorted(archive.namelist()) != sorted(items):
            raise ValueError('Archive integrity mismatch')
    print(name, len(items), 'files', (OUT/name).stat().st_size, 'bytes')


def kit():
    checked = audit(PUBLIC/'primary', None)
    reg = json.loads((WORK/'registration.json').read_bytes())
    files = [*reg['primary']['files'], 'registration.json', 'ISOLATION.md', 'replay.py']
    data = ['summary.json', 'protocol.json', 'beacon.json', 'seed.json',
            *[key+'.jsonl.gz' for key in reg['primary']['cells']]]
    items = {'five/'+x: WORK/x for x in files}
    items.update({'five/evidence/primary/'+x: PUBLIC/'primary'/x for x in data})
    for x in ('LICENSE', 'NOTICE', 'tools/five/crosscheck.py', 'tools/five/resume.py'):
        items[x] = ROOT/x
    items['README.txt'] = f"""Make It Miss / Five manipulation tasks
https://github.com/Misakago/make-it-miss/tree/main/five

Run these commands from the extracted folder. This small kit includes the
exact controller, apparatus, judges and 50,000 original rows. It excludes
the earlier throwing app, its Panda assets and all third-party binaries.
Read five/ISOLATION.md for the RGB and motor interface.

1. Recompute the published counts with Python's standard library only.
   Compare the summary digest to the one published in the project release.

python -B tools/five/crosscheck.py --out five/evidence/primary --expect-summary {checked['summary_sha256']} --json check.json
python -B five/verify.py --out five/evidence/primary
python -B five/beacon.py verify --online --out five/evidence/primary

2. Install the pinned packages in an isolated CPython 3.12.16 environment
   with OpenGL. Reproduce one row, or set any cell and zero-based index.
   The replay saves newly generated images, including the opening view.

python -m pip install -r five/requirements.txt
python -B five/isolated.py inspect five/policy.py
python -B five/replay.py --cell shoves-standard --index 0 --save sample
python -B five/replay.py --pixels sample

3. For a complete independent rerun choose a fresh directory. This may take
   hours. Restart the second command to resume. The stored data is unchanged.

python -B five/beacon.py issue --out five/runs/primary
python -B tools/five/resume.py --jobs 4
python -B five/verify.py --out five/runs/primary

This is an independent MuJoCo simulation with finite-force Cartesian grippers.
Rendering and contact measurements can vary by hardware and software version.
All failed rows count. There is no physical robot or official certification.
The public beacon is read over HTTPS. No signature checker is provided.
"""
    put('five-audit.zip', items)


def traces():
    raw = (PUBLIC/'recheck.json').read_bytes()
    if raw != (RERUN/'recheck.json').read_bytes():
        raise ValueError('Unexpected local re-rendering report')
    summary = json.loads(raw)
    items = {'recheck.json':PUBLIC/'recheck.json',
             'README.txt':"""Native re-renderings, separate from the scored records.

Each directory holds freshly generated input PNGs and commands for the
first layout of a cell, a recorded miss or a reproduction discrepancy.
The terminal view is for the observer. It was never fed to the controller.
See recheck.json for all sampled rows, including any non-exact repetitions.

From the extracted five-audit kit or the repository root, run
python -B five/replay.py --pixels path/to/one/folder
"""}
    for row in summary['trials']:
        folder = row['capture']
        if not folder:
            continue
        if folder != f"{row['cell']}-{row['index']:04d}":
            raise ValueError('Bad trial identifier')
        path = RERUN/folder
        record = json.loads((path/'record.json').read_bytes())
        if (record['trace_sha256'] != row['rerun_trace_sha256'] or
                record['seed'] != row['seed'] or record['policy_sha256'] != summary['policy_sha256']):
            raise ValueError('Receipt mismatch')
        for name in ['control.json', 'record.json', 'terminal.png',
                     *[f'rgb-{i:02d}.png' for i in range(record['views'])]]:
            items[folder+'/'+name] = path/name
    put('native-traces.zip', items)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    kit()
    traces()
    put('captions.zip', {f'{loc}.{ext}': parent/'captions'/f'{loc}.{ext}' for loc in LANG
                         for ext, parent in [('vtt', ROOT/'public/five'), ('srt', OUT)]})
    files = ['five-audit.zip', 'native-traces.zip', 'captions.zip', 'camera-study.png',
             'five-tasks.mp4', 'five-tasks-music.mp4', 'source-frames.csv']
    lines = [sha256((OUT/p).read_bytes()).hexdigest()+'  '+p+'\n' for p in sorted(files)]
    (OUT/'SHA256SUMS.txt').write_bytes(''.join(lines).encode('ascii'))


if __name__ == '__main__':
    main()
