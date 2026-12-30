"""Capture one known replay on the shell-colored case at cue index 0.

The two original camera images come directly from the registered archive.
Only the revised controller is executed. The old counts are observations
of the archived 4,405-byte policy, never attributed to this replay.
"""
import argparse
import gzip
import json
import os
from pathlib import Path
import sys
from zipfile import ZipFile

sys.dont_write_bytecode = True
os.environ.update(OPENBLAS_NUM_THREADS='1', OMP_NUM_THREADS='1', MKL_NUM_THREADS='1')
ROOT = Path(__file__).resolve().parents[4]
TOOLS = ROOT/'tools/five'
FIVE = ROOT/'five'
OUT = ROOT/'.render/frontier-film'
EVIDENCE = FIVE/'analysis/cue/evidence'
sys.path[:0] = [str(FIVE), str(TOOLS), str(TOOLS/'repair')]
import cv2 as cv
import numpy as np
import bench
import cue
from freeze import check, digest, encode
from isolated import Worker
from poses import Recorder

cv.setNumThreads(1)
TARGET = 'a649648f60dbe798e2dccffb011fae6d6759b9b7ce48a0d8210f6f3d2a2dde66'
SUMMARY = 'f03f2c899d634e6153f77d6eead9a18d2a898d84dd8272bd5e25a1758016b31a'


def source():
    summary = (EVIDENCE/'summary.json').read_bytes()
    check(digest(summary) == SUMMARY, 'Unexpected paired study')
    s = json.loads(summary)
    check(not s['primary'] and s['policy_sha256'] == cue.TARGET and not s['unpaired'], 'Study mismatch')
    check(s['max_outside'] == 0 and s['both_disks_changed'] == 128, 'Unmatched images')
    counts = s['overall']
    check(counts['native']['success'] == counts['n'] == counts['shell']['no_command'] == 128
          and counts['shell']['success'] == 0, 'Unexpected paired outcomes')
    archive = (EVIDENCE/'pairs.jsonl.gz').read_bytes()
    rows = gzip.decompress(archive)
    check(digest(archive) == s['gzip_sha256'] and digest(rows) == s['rows_sha256'], 'Bad archive')
    first = rows.splitlines(keepends=True)[0]
    a = json.loads(first)
    pictures = EVIDENCE/'frames.zip'
    check(digest(pictures.read_bytes()) == s['frames_sha256'], 'Bad RGB archive')
    frames = {}
    with ZipFile(pictures) as z:
        check(z.read('000/record.json') == first, 'Wrong episode')
        for mode in cue.MODES:
            row = a[mode]
            check(row['index'] == 0 and row['task'] == 'earbuds' and not row['shifted']
                  and row['seed'] == a['native']['seed'] and row['opening'] == a['native']['opening'],
                  'Bad layout')
            frames[mode] = cue.decode(z, 0, mode, row)[0]
            (OUT/(mode+'.png')).write_bytes(z.read(cue.key(0, mode, 0)))
    diff = cue.compare(frames['native'], frames['shell'], a['native']['opening']['centres_px'])
    check(dict(index=0, **diff) == s['opening_differences'][0], 'Opening comparison mismatch')
    pixels = [r['changed'] for r in s['opening_differences']]
    changed = np.any(frames['native'] != frames['shell'], axis=2)
    stats = dict(summary_sha256=SUMMARY, policy_sha256=cue.TARGET, pairs=counts['n'],
                 native=counts['native']['success'], shell=counts['shell']['success'],
                 no_command=counts['shell']['no_command'], minimum=min(pixels), maximum=max(pixels),
                 changed_xy=np.argwhere(changed)[:, ::-1].tolist(), pixels=changed.size,
                 diff=diff, opening=a['native']['opening'], seed=a['native']['seed'], index=0,
                 png={m:digest((OUT/(m+'.png')).read_bytes()) for m in cue.MODES})
    return a, frames, stats


def shape(images, actions, n):
    """Recompute the actual selected contour and check the two commanded targets."""
    def parts(mask, area):
        return [f for f in cv.findContours(mask, 0, 2)[0] if cv.contourArea(f) > area]
    def xy(x, y):
        return (x-519.5 + 1j*(383.5-y))/2
    def box(f):
        (x, y), (w, h), angle = cv.minAreaRect(f)
        return xy(x, y), np.pi/2*(w > h) - np.radians(angle)
    def coords(v):
        return [float(v.real), float(v.imag)]

    # The code locates the wells once. The first is already filled when
    # the second earbud is selected from the next image.
    v = images[0][:, :, 0]
    t = float(np.median(v))
    wells = sorted([box(f)[0] for f in parts(cv.inRange(v, 0, t*.11), 20)
                    if 220 < cv.contourArea(f) < 900], key=lambda p: p.real)
    x, y = wells
    v = images[n][:, :, 0]
    t = float(np.median(v))
    white = cv.morphologyEx(cv.inRange(v, t*1.16, 255), cv.MORPH_CLOSE, np.ones((7, 7), np.uint8))
    loose = [f for f in parts(white, 300)
             if abs(box(f)[0]-(x+y)/2) > 43 and max(cv.minAreaRect(f)[1]) > 53]
    f = loose[0]
    p, a = box(f)
    yy, xx = np.where(cv.fillPoly(np.zeros_like(white), [f], 1))
    d = (xy(xx, yy)-p)/np.exp(1j*a)
    if d.imag.mean() < 0:
        a += np.pi
        d = -d
    tail = d[d.imag < -4].mean()
    side = np.sign(tail.real)
    grab = p + 7.5j*np.exp(1j*a)
    place = (x+y)/2 + side*18*np.exp(1j*np.angle(y-x))
    for goal, action in [(grab, actions[9*n]), (place, actions[9*n+4])]:
        check(np.allclose(coords(goal), np.array(action[2:4])*1000, rtol=0, atol=1e-9), 'Wrong shape target')
    outline = (xy(f[:, 0, 0].astype(float), f[:, 0, 1].astype(float))-p)/np.exp(1j*a)
    return dict(view=n, centroid=coords(d.mean()), tail=coords(tail), slot='L' if side < 0 else 'R',
                centre_mm=coords(p), outline_mm=list(map(coords, outline)), angle_rad=float(a),
                contour_px=f[:, 0].tolist(), grab_mm=coords(grab))


def record(policy):
    a, frames, stats = source()
    check(digest(policy.read_bytes()) == TARGET and policy.stat().st_size == 4740, 'Wrong revision')
    cam = bench.Camera()
    rec = Recorder()
    events = []
    grasps, slots = [[], []], [[], []]
    try:
        # The opening hero shot uses a single native-color pose. No old
        # controller or other layout is run to create this view.
        m, d, _ = bench.world('earbuds', False, stats['seed'])
        check(cue.opening(m, d) == stats['opening'], 'Native model mismatch')
        check(cue.paint(m, 'native') == a['native']['rgba_sha256'], 'Invalid native materials')
        still = Recorder()
        still(m, d)
        native = still.save(OUT/'native.r5z', dict(condition='original opening', index=0))
        rendered = dict(native=digest(cam(m, d)))

        def observe(model, data):
            rec(model, data)
            t = round(data.time-game.start, 4)
            j = game.judge
            events.append([t, j.seated, j.touch_lid, float(j.angle)])
            # Use the same pad-load threshold as the judge. These are
            # additional observations at recorder cadence, not input.
            masks = [0, 0]
            for c in data.contact:
                a, b = c.geom1, c.geom2
                if a in j.pads:
                    a, b = b, a
                body = model.geom_bodyid[a]
                if body in j.buds and b in j.pads and c.efc_address >= 0:
                    if data.efc_force[c.efc_address] > .0005:
                        masks[j.buds.index(body)] |= 1 << j.pads[b]
            for i in (0, 1):
                if masks[i] == 3:
                    grasps[i].append(t)
                if t and j.errors[i] < .004 and j.depth[i] < .0018 and j.angles[i] < 9:
                    slots[i].append(t)

        def camera(model, data):
            if not game.images:
                check(data.time == game.start, 'Opening observation requested late')
                rendered['shell'] = digest(cam(model, data))
                return frames['shell'].copy()
            return cam(model, data)

        game = bench.Experiment('earbuds', False, stats['seed'], camera, observer=observe, capture=True)
        check(cue.opening(game.m, game.d) == stats['opening'], 'Replay model mismatch')
        check(cue.paint(game.m, 'shell') == a['shell']['rgba_sha256'], 'Invalid recoloring')
        with Worker(policy, expected_sha256=TARGET) as worker:
            row = game.run(worker)
        check(digest(game.images[0]) == a['shell']['rgb_sha256'], 'Different first image')
        check(row['ok'] and row['moves'] == 22 and row['views'] == 3, 'Known replay did not pass')
        row = json.loads(json.dumps(row, default=lambda x:x.item(), allow_nan=False))
        shapes = [shape(game.images, game.actions, i) for i in range(2)]
        check({r['slot'] for r in shapes} == {'L','R'}, 'Expected two different slots')
        meta = dict(index=0, condition='known shell replay', actions=game.actions, views=game.views,
                    result=row, opening_sha256=digest(game.images[0]))
        replay = rec.save(OUT/'shell.r5z', meta)
        for i, frame in enumerate(game.images):
            ok, data = cv.imencode('.png', cv.cvtColor(frame, cv.COLOR_RGB2BGR))
            check(ok, 'Could not save observation')
            (OUT/f'view-{i}.png').write_bytes(data.tobytes())
        check(np.array_equal(game.d.geom('dockfloor').xpos, d.geom('dockfloor').xpos), 'Case shifted')
        result = dict(
            scope='Single known replay after the cue study. Only its stored first RGB is supplied. '
                  'Later views are fresh MuJoCo renders. This contributes to no registered score.',
            study=stats, revision_sha256=TARGET, bytes=policy.stat().st_size, replay=replay,
            native=native, row=row, views=game.views, actions=game.actions, shapes=shapes,
            two_pad_samples_s=grasps, slot_pose_s=[a[0] for a in slots],
            observation_sha256=list(map(digest, game.images)),
            render_matches={mode:rendered[mode] == digest(frames[mode]) for mode in cue.MODES},
            rendered_sha256=rendered, seated_s=next(t for t,s,_,_ in events if s),
            lid_touch_s=next(t for t,_,hit,_ in events if hit),
            closed_s=next(t for t,_,_,angle in events if abs(angle)<3))
        (OUT/'measurement.json').write_bytes(encode(result))
        print('Verified:', row, 'render_matches', result['render_matches'])
        print('Slot order:', [s['slot'] for s in shapes], 'times:',
              result['seated_s'], result['lid_touch_s'], result['closed_s'])
    finally:
        cam.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--policy', type=Path, default=FIVE/'frontier/policy.py')
    OUT.mkdir(parents=True, exist_ok=True)
    record(parser.parse_args().policy)
