"""Re-render the first gain and all regressions of the wider-push comparison.

    python -B tools/five/repair/show_transfer.py
    python -B tools/five/repair/show_transfer.py --verify

The manifest contains the original result rows. Each R5V1 file records fresh
body transforms and the corresponding new row. No new outcome enters the study.
Recording also checks the isolated controller against its newly captured RGB.
Offline verification checks archives, actions and pose files without rendering.
"""
import argparse
from contextlib import ExitStack
import gzip
import json
from pathlib import Path
import struct
import sys

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[3]
sys.path[:0] = [str(Path(__file__).resolve().parent), str(ROOT/'tools/five'), str(ROOT/'five')]
import transfer
from freeze import check, digest, encode
from poses import Recorder, read

SUMMARY = '889c00f6841a4ab5b3edc3ed85f6ab24eb3aadf97d0da23bedeec10d46679ac2'
SELECT = (6, 189, 272)
SCHEMA = 'five-transfer-replay-v1'


def source(root):
    transfer.verify(root)
    raw = (root/'summary.json').read_bytes()
    check(digest(raw) == SUMMARY, 'Unexpected comparison')
    report = json.loads(raw)
    check(tuple([report['gains'][0], *report['regressions']]) == SELECT, 'Wrong selection')
    with gzip.open(root/'pairs.jsonl.gz', 'rb') as stream:
        return {i:json.loads(line) for i,line in enumerate(stream) if i in SELECT}


def compare(original, replay):
    """Allow raster differences only. Frame entries hold [state hash, RGB hash]."""
    check(original.keys() == replay.keys(), 'Row fields changed')
    changed = sorted(k for k in replay if encode(original[k]) != encode(replay[k]))
    check(set(changed) <= {'frames','rgb_sha256','trace_sha256','row_sha256'},
          f'Commands or physics differ: {changed}')
    check(digest(encode({k:v for k,v in replay.items() if k != 'row_sha256'})) == replay['row_sha256'],
          'Invalid re-rendered receipt')
    a, b = original['frames'], replay['frames']
    check(len(a) == len(b) == replay['views'] and [x[0] for x in a] == [x[0] for x in b],
          'Physical or visible state changed at a camera request')
    changed_views = [i for i,(x,y) in enumerate(zip(a,b)) if x[1] != y[1]]
    check(bool(changed_views) == bool(changed) and len(changed) in (0,4), 'Inconsistent stream hashes')
    return dict(changed_on_replay=changed, different_rgb_views=changed_views)


def record(shared, worker, row, mode):
    recorder = Recorder()
    shared.samples = []
    game = transfer.experiment(row['seed'], shared)
    game.capture, game.observer = True, recorder
    recorder(game.m, game.d)
    measured = game.run(worker)
    measured = json.loads(json.dumps(measured, allow_nan=False, default=lambda x:x.item()))
    measured.update(index=row['index'], frames=shared.samples, pulses=game.pushes, contact=game.touch)
    measured['row_sha256'] = digest(encode(measured))
    drift = compare(row, measured)
    worker.verify(game.images, measured)
    print(row['index'], mode, 'same physical results and actions, different RGB views',
          drift['different_rgb_views'], flush=True)
    meta = dict(task='shoves', experiment=SCHEMA, index=row['index'], condition=mode,
                result=measured, source_row_sha256=row['row_sha256'],
                actions=game.actions, views=game.views)
    return recorder, meta


def commands(meta):
    row = meta['result']
    packets = [struct.pack('<B7d', *a[1:]) for a in meta['actions']]
    check(len(packets) == row['moves'] and digest(b''.join(packets)) == row['action_sha256'],
          'Commands differ from recorded stream')
    t = meta['views']
    check(len(t) == row['views'] and t[0] == 0 and t == sorted(t), 'View count or order')
    return packets


def divergence(index, pair):
    a, b = pair['old'], pair['new']
    x, y = commands(a), commands(b)
    split = next(i for i,(left,right) in enumerate(zip(x,y)) if left != right)
    t = a['actions'][split][0]
    check(t == b['actions'][split][0] and a['actions'][:split] == b['actions'][:split],
          'Controller clocks differ before the first changed action')
    common = [s for s in a['views'] if s <= t]
    n = len(common)
    check(common == [s for s in b['views'] if s <= t] and
          a['result']['frames'][:n] == b['result']['frames'][:n],
          'Different observations before the first changed command')
    return dict(index=index, seed=a['result']['seed'], first_different_action=split,
                split_s=t, shared_views=n)


def filename(index, mode):
    return f'{index:03}-{mode}.r5z'


def render(out, rows):
    from bench import Camera
    from isolated import Worker
    check(not out.exists() or not any(out.iterdir()), 'Use a new directory or --verify')
    staged = {}
    with ExitStack() as stack:
        camera = Camera()
        stack.callback(camera.close)
        workers = {name:stack.enter_context(Worker(path, expected_sha256=rows[6][name]['policy_sha256']))
                   for name,path in transfer.PATHS.items()}
        check(all(not w.in_process for w in workers.values()), 'Isolation required')
        for index in SELECT:
            shared = transfer.SharedRGB(camera)
            pair = {}
            for mode in (('new','old') if index % 2 else ('old','new')):
                rec, meta = record(shared, workers[mode], rows[index][mode], mode)
                staged[filename(index,mode)] = rec, meta
                pair[mode] = meta
            divergence(index, pair)
    # No files until all six replays agree on commands, state hashes and scores.
    out.mkdir(parents=True, exist_ok=True)
    for name,(rec,meta) in staged.items():
        rec.save(out/name, meta)


def describe(out, rows):
    pairs = []
    for i in SELECT:
        meta, tracks, info = {}, {}, {}
        for mode in ('old','new'):
            original = rows[i][mode]
            name = filename(i, mode)
            path = out/name
            blob = path.read_bytes()
            sha = digest(blob)
            header, values = read(path, sha)
            data = meta[mode] = header['meta']
            tracks[mode] = values
            check(data['experiment'] == SCHEMA and data['task'] == 'shoves' and
                  data['condition'] == mode and data['index'] == i and
                  data['source_row_sha256'] == original['row_sha256'], 'Wrong replay binding')
            delta = compare(original, data['result'])
            duration = float(values[-1,0] - values[0,0])
            check(abs(duration - original['seconds'] - .6) < 1e-8, 'Missing final settling period')
            info[mode] = dict(file=name, sha256=sha, bytes=len(blob), duration=duration,
                              frames=header['frames'], frames_sha256=header['frames_sha256'],
                              result=original, **delta)
        pair = divergence(i, meta)
        def prefix(v):
            return v[v[:,0]-v[0,0] <= pair['split_s']+1e-8].tobytes()
        check(prefix(tracks['old']) == prefix(tracks['new']), 'Different poses before first changed command')
        print('Index', i, 'first different command', pair['first_different_action'],
              'at', pair['split_s'], 's, shared observations', pair['shared_views'])
        pairs.append(dict(**pair, **info))
    return dict(schema=SCHEMA, summary_sha256=SUMMARY, pairs=pairs)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('--archive', type=Path, default=ROOT/'five/next/evidence/transfer')
    p.add_argument('--out', type=Path, default=ROOT/'public/five/transfer')
    p.add_argument('--verify', action='store_true')
    args = p.parse_args()
    rows = source(args.archive)
    if not args.verify:
        render(args.out, rows)
    manifest = args.out/'manifest.json'
    expected = encode(describe(args.out, rows))
    if not args.verify:
        with manifest.open('xb') as f:
            f.write(expected)
    check(manifest.read_bytes() == expected, 'Transfer manifest mismatch')
    print('Manifest SHA-256', digest(expected))


if __name__ == '__main__':
    main()
