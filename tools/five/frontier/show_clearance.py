"""Replay three *known* wider-push layouts with the 4,740-byte controller.

    python -B tools/five/frontier/show_clearance.py
    python -B tools/five/frontier/show_clearance.py --verify

Export checks both isolated policies and every 10 ms pose of each existing
4,405-byte track. Verification reads the signed-off logs and pose files
offline. The optional PNG bundles are unnecessary. All indices and command
numbers are zero-based. Filenames use the one-based labels shown in the UI.
"""
import argparse
from contextlib import closing
import gzip
import json
from pathlib import Path
import sys

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT/'tools/five'))
import clearance as c
import show_transfer as prior
from freeze import check, digest, encode
from poses import Recorder, read

SUMMARY = '92a2b289a349c518bc88141d7c621c90b77f5a55be9af73bd3a5696030754078'
MANIFEST = '0dd9bd13e3d97aabe69c1bd76a034aa0f95c5711f7c39ab4b409ac05daa67562'
SCHEMA = 'five-clearance-replay-v1'
OUT = ROOT/'public/five/transfer'


def filename(i):
    return f'third-{i+1}.r5z'


def legacy(row):
    """Compare the common fields without the new event and force logs."""
    result = {k:v for k,v in row.items() if k not in ('events','forces','row_sha256')}
    result['row_sha256'] = digest(encode(result))
    return result


def transcript(row):
    moves = [[t/1000, *args] for t,k,*args in row['events'] if k == 'M']
    views = [t/1000 for t,k,*_ in row['events'] if k == 'S']
    return dict(actions=moves, views=views, result=row)


def source(folder, running):
    raw = (folder/'summary.json').read_bytes()
    check(digest(raw) == SUMMARY, 'Unexpected clearance summary')
    summary = json.loads(raw)
    check(summary['policies'] == c.HASH and summary['source_summary_sha256'] == prior.SUMMARY and
          summary['registration_sha256'] == c.REG and not summary['blind'] and not summary['primary'],
          'Wrong revision or experiment')
    reg = (c.tr.FIVE/'frontier/registration.json').read_bytes()
    check(digest(reg) == c.REG, 'Different registration')
    plan = json.loads(reg)['primary']
    apparatus = c.tr.protocol(c.tr.N, None if running else plan['runtime'])
    apparatus['files']['policy.py'] = c.HASH['after']
    apparatus['policy_bytes'] = 4740
    check(apparatus == plan and all(digest(p.read_bytes()) == c.HASH[k] for k,p in c.POLICY.items()),
          'Different runtime, controller or physical apparatus')
    packed = (folder/'pairs.jsonl.gz').read_bytes()
    check(digest(packed) == summary['gzip_sha256'], 'Wrong archive')
    raw = gzip.decompress(packed)
    check(digest(raw) == summary['pairs_sha256'], 'Wrong pair receipts')
    lines = raw.splitlines(keepends=True)
    check(len(lines) == c.COUNT == summary['pairs'], 'Missing pairs')
    manifest = (OUT/'manifest.json').read_bytes()
    check(digest(manifest) == MANIFEST, 'Unexpected existing transfer manifest')
    archive = json.loads(manifest)
    check(archive['summary_sha256'] == prior.SUMMARY, 'Different transfer archive')
    stored = {p['index']:p['new'] for p in archive['pairs']}
    check(tuple(stored) == prior.SELECT, 'Unexpected selection')
    selected = {}
    for i, track in stored.items():
        pair = json.loads(lines[i])
        ref = track['result']
        c.pair_check(pair, ref)
        check(encode(pair) == lines[i], 'Different source row')
        prior.compare(ref, legacy(pair['before']))
        header, values = read(OUT/track['file'], track['sha256'])
        meta = header['meta']
        check(meta['experiment'] == prior.SCHEMA and meta['condition'] == 'new' and
              meta['index'] == i and meta['source_row_sha256'] == ref['row_sha256'] and
              header['frames_sha256'] == track['frames_sha256'] and len(values) == track['frames'],
              'Different 4405 replay')
        prior.compare(legacy(pair['before']), meta['result'])
        expected = transcript(pair['before'])
        check(prior.commands(meta) == prior.commands(expected) and meta['views'] == expected['views']
              and meta['actions'] == expected['actions'], 'Different 4405 command timeline')
        selected[i] = pair, track
    return selected


def capture(shared, worker, original, existing):
    """Reproduce the clearance observer alongside the pose recorder."""
    shared.samples = []
    game = c.tr.experiment(original['seed'], shared)
    game.capture = True
    recorder = Recorder()
    forces = []
    def observe(m, d):
        recorder(m, d)
        t = round(1000*(d.time-game.start))
        if d.xfrc_applied.any():
            body, = d.xfrc_applied.any(axis=1).nonzero()[0]
            if not forces or forces[-1]['end_ms'] is not None:
                forces.append(dict(letter=m.body(int(body)).name, start_ms=t, end_ms=None,
                                   mass_kg=float(m.body_mass[body]),
                                   wrench=d.xfrc_applied[body].tolist()))
        elif forces and forces[-1]['end_ms'] is None:
            forces[-1]['end_ms'] = t

    check(not worker.in_process, 'Expected an isolated worker')
    game.observer = observe
    recorder(game.m, game.d)
    result = json.loads(json.dumps(game.run(worker), allow_nan=False, default=lambda x:x.item()))
    events = [[round(1000*t), 'S'] for t in game.views]
    events.extend([round(1000*t), 'M', *args] for t,*args in game.actions)
    result.update(index=original['index'], frames=shared.samples, events=sorted(events, key=lambda e:e[0]),
                  contact=game.touch, pulses=game.pushes, forces=forces)
    result['row_sha256'] = digest(encode(result))
    drift = prior.compare(original, result)
    worker.verify(game.images, result)
    print('Layout', original['index']+1, 'reused' if existing else 'third',
          'changed RGB views vs clearance', drift['different_rgb_views'], flush=True)
    if existing:
        # Hash every frame, including all float64 timestamps and body matrices.
        check(recorder.frames == existing['frames'] and digest(recorder._raw) == existing['frames_sha256'],
              'Existing 4405 replay has different poses')
    else:
        meta = dict(task='shoves', experiment=SCHEMA, index=original['index'], condition='third',
                    source_row_sha256=original['row_sha256'], result=result,
                    actions=game.actions, views=game.views)
        return recorder, meta


def export(selected):
    from bench import Camera
    check(not any((OUT/filename(i)).exists() for i in selected) and not (OUT/'third.json').exists(),
          'Output already exists. Use --verify.')
    ready = {}
    with closing(Camera()) as camera, closing(c.Serial()) as workers:
        for i,(pair,track) in selected.items():
            sensor = c.tr.SharedRGB(camera)
            for mode in pair['order']:
                shot = capture(sensor, workers.get(mode), pair[mode], track if mode=='before' else None)
                if mode == 'after':
                    ready[i] = shot
    for i,(recorder,meta) in ready.items():
        recorder.save(OUT/filename(i), meta)


def describe(i, pair, track):
    path = OUT/filename(i)
    blob = path.read_bytes()
    header, poses = read(path)
    previous, old = read(OUT/track['file'], track['sha256'])
    left, right = previous['meta'], header['meta']
    a, b = pair['before'], pair['after']
    check(right['experiment'] == SCHEMA and right['task'] == 'shoves' and
          right['condition'] == 'third' and right['index'] == i and
          right['source_row_sha256'] == b['row_sha256'], 'Wrong 4740 binding')
    drift = prior.compare(b, right['result'])
    expected = transcript(b)
    check(prior.commands(right) == prior.commands(expected) and right['actions'] == expected['actions']
          and right['views'] == expected['views'], 'Different 4740 command timeline')
    duration = float(poses[-1,0]-poses[0,0])
    check(abs(duration-b['seconds']-.6) < 1e-8, 'Missing settling period')
    split = prior.divergence(i, dict(old=transcript(a), new=expected))
    check(all(header[k] == previous[k] for k in ('bodies','geoms','timestep','mujoco')),
          'Different physical model')
    def prefix(v):
        return v[v[:,0]-v[0,0] <= split['split_s']+1e-8].tobytes()
    check(prefix(old) == prefix(poses), 'Different poses through the first changed action')
    before = dict(sha256=track['sha256'], **prior.compare(legacy(a), left['result']))
    result = {k:v for k,v in b.items() if k not in ('events','forces')}
    third = dict(file=path.name, sha256=digest(blob), bytes=len(blob), duration=duration,
                 frames=header['frames'], frames_sha256=header['frames_sha256'], result=result, **drift)
    print('Layout', i+1, 'first changed move', split['first_different_action']+1, 'at', split['split_s'],
          's. RGB differences in stored 4405/4740 tracks vs clearance',
          before['different_rgb_views'], drift['different_rgb_views'])
    return dict(**split, before=before, third=third)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--archive', type=Path, default=ROOT/'five/analysis/clearance')
    p.add_argument('--verify', action='store_true')
    args = p.parse_args()
    selected = source(args.archive, not args.verify)
    if not args.verify:
        export(selected)
    pairs = [describe(i, *info) for i, info in selected.items()]
    raw = encode(dict(schema=SCHEMA, summary_sha256=SUMMARY, manifest_sha256=MANIFEST, pairs=pairs))
    target = OUT/'third.json'
    if not args.verify:
        with target.open('xb') as f:
            f.write(raw)
    check(raw == target.read_bytes(), 'Manifest differs')
    print('Manifest SHA-256', digest(raw))


if __name__ == '__main__':
    main()
