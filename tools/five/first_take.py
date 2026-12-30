"""Reconstruct the five predetermined shifted trial #1s for the first-take film.

    python -B tools/five/first_take.py --build
    python -B tools/five/first_take.py --verify

Verification uses the actual stored RGB frames in an isolated worker and
advances the native physics again. It does not require an OpenGL context.
The archive, not the re-render, is authoritative. See five/frontier/SELECTION.md.
"""
from argparse import ArgumentParser
import gzip
from hashlib import sha256
import json
from pathlib import Path
import struct
import sys
import tempfile

import numpy as np
from PIL import Image
from poses import Recorder, read
from repair.layouts import inputs

ROOT = Path(__file__).resolve().parents[2]
FIVE = ROOT / 'five'
POLICY = FIVE / 'frontier/policy.py'
sys.path.insert(0, str(FIVE))
from bench import Camera, Experiment, H, W, TASKS
from freeze import check, digest, encode
from isolated import Worker
from verify import check_row

OUT = ROOT / '.render/first-take/inputs'
SHA = 'a649648f60dbe798e2dccffb011fae6d6759b9b7ce48a0d8210f6f3d2a2dde66'


def selection():
    root, ids, summary, _ = inputs('frontier')
    check(summary['mode'] == 'drand' and summary['policy_sha256'] == SHA
          and summary['episodes'] == 50000 and len(summary['cells']) == 10, 'Bad draw')
    check(len(POLICY.read_bytes()) == 4740 and digest(POLICY.read_bytes()) == SHA, 'Wrong program')
    for task in TASKS:
        key = task + '-ood'
        c = summary['cells'][key]
        archive = (root/(key+'.jsonl.gz')).read_bytes()
        check(digest(archive) == c['gzip_sha256'], key+' archive')
        raw = gzip.decompress(archive)
        lines = raw.splitlines(keepends=True)
        check(digest(raw) == c['rows_sha256'] and len(lines) == c['n'] == 5000, key+' ledger')
        row = json.loads(lines[0])
        check(encode(row) == lines[0], key+' noncanonical record')
        check_row(row, key, 0, ids[key][0], SHA)
        yield key, row


def differences(src, result):
    reference = {k: v for k, v in src.items() if k not in ('row_sha256','index')}
    check(result.keys() == reference.keys(), 'Unexpected result schema')
    changes = sorted(k for k,v in result.items() if reference[k] != v)
    check(set(changes) <= {'rgb_sha256','trace_sha256'},
          f"{src['task']} could not be reproduced: {changes}. Keep the original result, do not swap trials.")
    return changes


def reconstruct(src, worker, camera, path):
    task = src['task']
    rec = Recorder()
    ex = Experiment(task, True, src['seed'], camera, observer=rec, capture=True)
    rec(ex.m, ex.d)
    row = json.loads(json.dumps(ex.run(worker), allow_nan=False, default=lambda x:x.item()))
    changes = differences(src, row)
    worker.verify(ex.images, row)
    meta = dict(task=task, development=False, index=0, source_row_sha256=src['row_sha256'],
                result=row, views=ex.views, actions=ex.actions)
    item = rec.save(path, meta=meta)
    item.update(result_sha256=src['row_sha256'], differences=changes, images=[])
    return item, ex.images


def build(folder, rows, worker):
    folder.mkdir(parents=True, exist_ok=False)
    files = {}
    cam = Camera()
    try:
        for key, row in rows.items():
            item, frames = reconstruct(row, worker, cam, folder/(key+'.r5z'))
            for i, a in enumerate(frames):
                path = folder/f'{key}-{i}.png'
                Image.fromarray(a).save(path)
                item['images'].append(dict(file=path.name, sha256=digest(path.read_bytes())))
            files[key] = item
    finally:
        cam.close()
    (folder/'manifest.json').write_bytes((json.dumps(files, sort_keys=True, indent=2)+'\n').encode())


def verify(folder, rows, worker):
    files = json.loads((folder/'manifest.json').read_bytes())
    check(files.keys() == rows.keys(), 'Wrong trial selection')
    names = {'manifest.json'}
    for key, src in rows.items():
        item = files[key]
        path = folder/(key+'.r5z')
        names.add(path.name)
        head, poses = read(path, item['sha256'])
        meta = head['meta']
        row, views, actions = meta['result'], meta['views'], meta['actions']
        check(item['differences'] == differences(src, row) and meta['development'] is False
              and meta['index'] == 0 and meta['task'] == src['task']
              and meta['source_row_sha256'] == item['result_sha256'] == src['row_sha256'], key+' origin')
        check(item['frames_sha256'] == head['frames_sha256'] and item['frames'] == len(poses)
              and path.stat().st_size == item['bytes'] and poses[-1,0]-poses[0,0] == item['duration']
              and np.allclose(np.diff(poses[:,0]), .01, rtol=0, atol=1e-9), key+' timeline')
        check(len(item['images']) == len(views) == row['views'] and len(actions) == row['moves'], key+' counts')
        rgb = []
        for i, image in enumerate(item['images']):
            png = folder/f'{key}-{i}.png'
            names.add(png.name)
            check(image == dict(file=png.name, sha256=digest(png.read_bytes())), 'PNG checksum')
            with Image.open(png) as im:
                check(im.mode == 'RGB' and im.size == (W,H), 'RGB input shape')
                rgb.append(np.array(im))
        check(sha256(b''.join(struct.pack('<B7d', *a[1:]) for a in actions)).hexdigest()
              == row['action_sha256'], key+' command packets')
        stream = iter(rgb)
        with tempfile.TemporaryDirectory() as tmp:
            rerun = Path(tmp)/path.name
            replay, observed = reconstruct(src, worker, lambda *_:next(stream), rerun)
            header, _ = read(rerun)
            check(next(stream,None) is None and len(observed) == len(rgb), key+' unused views')
            check(head == header and replay['frames_sha256'] == item['frames_sha256'],
                  key+' repeated physics with the stored RGB differed')
        print(key, 'trial 1', src['seed'], 'success', src['ok'], len(poses), 'poses',
              len(rgb), 'views', len(actions), 'commands', 'differences', item['differences'], flush=True)
    check(names == {p.name for p in folder.iterdir()}, 'Unexpected input files')


if __name__ == '__main__':
    p = ArgumentParser(description=__doc__)
    modes = p.add_mutually_exclusive_group(required=True)
    modes.add_argument('--build', action='store_true')
    modes.add_argument('--verify', action='store_true')
    p.add_argument('--folder', type=Path, default=OUT)
    args = p.parse_args()
    selected = dict(selection())
    with Worker(POLICY, expected_sha256=SHA) as isolated:
        if args.build:
            build(args.folder, selected, isolated)
        verify(args.folder, selected, isolated)
    print('First-take manifest SHA-256', digest((args.folder/'manifest.json').read_bytes()))
