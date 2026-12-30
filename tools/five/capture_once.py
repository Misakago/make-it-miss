"""Post-registration replication of the secondary RGB interventions.

Capture each true opening image exactly once before invoking any policy.
All seven variants consume a copy of that photograph at t = 120 ms. The
previous-image control uses the preceding photograph, wrapping per task.
The frozen native engine handles every later camera request. The source
of the policy, scenes, interventions, original checker and scores is left
untouched. This script is never used for the primary holdout.
"""
import argparse
import gzip
import io
import json
from pathlib import Path
import sys
from zipfile import ZipFile, ZipInfo
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parents[2] / 'five'
sys.path.insert(0, str(HERE))
import stress
from evaluate import exclusive
from freeze import check, digest, encode, load, save
from resume import finish


def scene_key(m, d):
    """Bind a snapshot to the actual settled physical and visual state."""
    fields = (d.qpos, d.qvel, d.geom_xpos, d.geom_xmat, d.cam_xpos, d.cam_xmat,
              d.light_xpos, d.light_xdir, m.geom_type, m.geom_size, m.geom_rgba,
              m.light_diffuse, m.vis.headlight.ambient)
    return digest(b''.join(np.ascontiguousarray(field).tobytes() for field in fields))


def capture(root, primary):
    import bench
    p = stress.plan(list(stress.TASKS), stress.COUNT)
    check(p == json.loads((HERE/'registration.json').read_bytes())['paired'], 'Plan changed')
    _, draw, _ = load(primary, running=True)
    root.mkdir(parents=True, exist_ok=False)
    save(root/'protocol.json', encode(p))
    ids = stress.inputs(root, p, draw['root'], primary=primary)
    cam = bench.Camera()
    entries = []
    try:
        with ZipFile(root/'openings.zip', 'x') as photos:
            for task, group in ids.items():
                for i, seed in enumerate(group):
                    m, data, _ = bench.world(task, True, seed)
                    check(abs(data.time-.12)<1e-10, 'Invalid opening time')
                    key = scene_key(m, data)
                    rgb = cam(m, data).copy()
                    name = f'{task}-{i:03}.png'
                    buf = io.BytesIO()
                    Image.fromarray(rgb).save(buf, 'PNG')
                    photos.writestr(ZipInfo(name), buf.getvalue())
                    entries.append(dict(task=task, index=i, seed=seed, scene=key,
                                        file=name, rgb_sha256=digest(rgb)))
                print('Captured', task, len(group))
    finally:
        cam.close()
    index = dict(schema='five-replication-1', primary=False,
                 source_sha256=digest(Path(__file__).read_bytes()),
                 archive_sha256=digest((root/'openings.zip').read_bytes()),
                 captures=entries)
    save(root/'openings.json', encode(index))
    read(root, ids)


def decode(photos, entry):
    with Image.open(io.BytesIO(photos.read(entry['file']))) as im:
        check(im.mode == 'RGB' and im.size == (1040,768), 'Unexpected camera format')
        frame = np.array(im, dtype=np.uint8)
    check(digest(frame) == entry['rgb_sha256'], 'Different pixels')
    return frame


def read(root, ids):
    raw = (root/'openings.json').read_bytes()
    doc = json.loads(raw)
    check(encode(doc)==raw and doc['primary'] is False and doc['schema']=='five-replication-1',
          'Unexpected index')
    check(digest(Path(__file__).read_bytes())==doc['source_sha256'], 'Different capture tool')
    archive = root/'openings.zip'
    check(digest(archive.read_bytes())==doc['archive_sha256'], 'Different archive')
    records = doc['captures']
    check(len(records)==sum(map(len,ids.values())), 'Wrong photo count')
    check(len({r['scene'] for r in records})==len(records), 'Duplicate scene key')
    result = {}
    with ZipFile(archive) as photos:
        check(photos.namelist()==[r['file'] for r in records], 'Different image list')
        for task, group in ids.items():
            for i, seed in enumerate(group):
                entry = records[len(result)]
                check((entry['task'],entry['index'],entry['seed'],entry['file'])==
                      (task,i,seed,f'{task}-{i:03}.png'), 'Wrong photo assignment')
                decode(photos, entry)
                result[task,i] = entry
    print(len(result), 'PNG inputs verified. Index SHA-256', digest(raw))
    return result


class Camera:
    def __init__(self, native, photos, entries):
        self.native, self.photos = native, photos
        self.by_state = {entry['scene']: entry for entry in entries.values()}

    def __call__(self, model, data):
        if abs(data.time-.12) < 1e-10:
            # No task or seed is supplied to this camera. Fresh arrays prevent
            # an intervention from altering the next condition's photograph.
            return decode(self.photos, self.by_state[scene_key(model, data)])
        check(data.time > .12, 'Unexpected camera time')
        return self.native(model, data)


def verify(root, p, ids, entries):
    stress.report(root, p, ids, False)
    for task, group in ids.items():
        with gzip.open(root/(task+'.jsonl.gz'), 'rb') as rows:
            for line in rows:
                row = json.loads(line)
                i = row['index']
                check(row['opening_sha256']==entries[task,i]['rgb_sha256'], 'Unmatched opening')
                if row['mode']=='previous':
                    prior = entries[task,(i-1)%len(group)]
                    check(row['shown_sha256']==prior['rgb_sha256'], 'Unmatched previous image')
    print('Every opening and cyclic previous-image control matches the stored pixels.')


def run(root, primary, p, ids, entries):
    folder = root/'shards'
    folder.mkdir(exist_ok=True)
    with exclusive(root), ZipFile(root/'openings.zip') as photos:
        finish(root, primary)
        stress.initialize(root)
        stress.camera = Camera(stress.camera, photos, entries)
        for task, group in ids.items():
            for i in range(len(group)):
                path = folder/f'{task}-{i:03}.jsonl'
                while True:
                    try:
                        stress.pair(path, task, i, group)
                        break
                    except PermissionError:
                        if not finish(root, primary):
                            raise
                if (i+1)%8==0:
                    print('Replication', task, i+1, '/', len(group), flush=True)
        check(p==stress.read_plan(root, True), 'Different plan')
        stress.report(root, p, ids, True)
    verify(root, p, ids, entries)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('step', choices=('capture','run','verify'))
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--primary', type=Path, required=True)
    args = parser.parse_args()
    out, primary = args.out.resolve(), args.primary.resolve()
    if args.step=='capture':
        capture(out, primary)
        return
    p = stress.read_plan(out, args.step=='run')
    check(p==json.loads((HERE/'registration.json').read_bytes())['paired'], 'Unexpected plan')
    ids = stress.inputs(out, p, primary=primary)
    entries = read(out, ids)
    if args.step=='run':
        run(out, primary, p, ids, entries)
    else:
        verify(out, p, ids, entries)


if __name__=='__main__':
    main()
