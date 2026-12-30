"""Replay only the second draw's pens-ood #4279. See five/analysis/pen/README.md."""
import argparse
import csv
import gzip
import io
import json
import math
from pathlib import Path
import struct
import sys

import numpy as np
from PIL import Image

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[3]
FIVE = ROOT/'five'
NEXT = FIVE/'next'
sys.path[:0] = [str(FIVE), str(ROOT/'tools/five')]
import poses
from bench import Camera, Experiment
from freeze import check, digest, encode, N, protocol, SHARD
from isolated import Worker
from verify import check_row, compress

INDEX, SEED = 4278, 5788643035090674
ROW = '9e0849417e214bab40255e7121be2331d6910a727f3dca46e8358f06d1245d59'
SECOND = '0d25a5768b31e85f015ae0dd1043bb367e1f7cfc2a1b889134b36b941ebc8e84'
THIRD = 'a649648f60dbe798e2dccffb011fae6d6759b9b7ce48a0d8210f6f3d2a2dde66'
ARCHIVE = NEXT/'evidence/primary/pens-ood.jsonl.gz'
EVIDENCE = FIVE/'analysis/pen/evidence'


def inputs(path):
    registration = (NEXT/'registration.json').read_bytes()
    check(digest(registration) == SECOND, 'Second registration changed')
    original, later = [(FIVE/v/'policy.py').read_bytes() for v in ('next', 'frontier')]
    check(len(original) == 4405 and len(later) == 4740 and digest(later) == THIRD, 'Unexpected program')
    current = protocol(N)
    current['files']['policy.py'] = digest(original)
    current['policy_bytes'] = len(original)
    check(current == json.loads(registration)['primary'], 'Policy, apparatus or runtime changed')
    # Both the shared visual front end and the complete marker branch match.
    prefix = original[:original.index(b'  # Use the acoustic')]
    branch = original[original.index(b'  # Lift above'):original.index(b'  # Brace')]
    check(later.startswith(prefix) and branch == later[later.index(b'  # Lift above'):later.index(b'  # Brace')],
          'Marker code differs between versions')
    archive = path.suffix == '.gz'
    with (gzip.open if archive else open)(path, 'rb') as stream:
        # The standard gzip has 5,000 rows. A single uncompressed shard starts
        # at an index divisible by SHARD. Only decode the requested record.
        skip = INDEX if archive else (0 if path.suffix == '.json' else INDEX % SHARD)
        for _ in range(skip):
            stream.readline()
        raw = stream.readline()
    row = json.loads(raw)
    check(encode(row) == raw and row['row_sha256'] == ROW, 'Unexpected input row')
    check_row(row, 'pens-ood', INDEX, SEED, digest(original))
    return row


def inspect_tick(j, t):
    # Read only after the original Judge.tick(). Reconstruct its conjunction
    # from contact forces and speeds for diagnosis. Never write a physical state.
    m, d = j.m, j.d
    contacts, issues = [], []
    on_table, clear = False, True
    for c in d.contact:
        if c.efc_address < 0 or c.dist > 0 or d.efc_force[c.efc_address] <= 0:
            continue
        a, b = c.geom1, c.geom2
        contacts.append([m.geom(a).name, m.geom(b).name, float(d.efc_force[c.efc_address]), float(c.dist)])
        if {a, b} == {j.floor, j.table}:
            on_table = True
        x, y = m.geom_bodyid[a], m.geom_bodyid[b]
        if (x in j.target and y in j.arms) or (y in j.target and x in j.arms):
            clear = False
    if not on_table:
        issues.append('cup off table')
    if not clear:
        issues.append('arm contact')
    if j.cup.xmat[8] <= math.cos(math.pi/36):
        issues.append('cup tilt')
    sample = dict(time_s=t, settled_s=round(j.settled, 4))
    velocities = {}
    for name in ('red', 'blue', 'cup'):
        v = d.joint(name+'_free').qvel
        velocities[name] = v.tolist()
        sample[name+'_mm_s'] = round(1000*math.sqrt(v[:3]@v[:3]), 9)
        sample[name+'_rad_s'] = round(math.sqrt(v[3:]@v[3:]), 9)
        if v[:3]@v[:3] >= .02**2:
            issues.append(name+' speed')
        if v[3:]@v[3:] >= .35**2:
            issues.append(name+' angular speed')
    for name, body, _, half in j.pens:
        if abs(body.xmat[7]) <= math.cos(math.pi/12):
            issues.append(name+' tilt')
        for condition in ('inside', 'lifted'):
            if not j.metrics[name+'_'+condition]:
                issues.append(name+' missing '+condition)
        # Height of the lower end's centre relative to the inner floor.
        axis = body.xmat.reshape(3, 3)[:, 1]
        low = body.xpos - math.copysign(half, axis[2])*axis
        z = j.cup.xmat.reshape(3, 3)[:, 2] @ (low - j.cup.xpos)
        sample[name+'_gap_mm'] = round(1000*(z - m.geom_pos[j.floor, 2] - m.geom_size[j.floor, 1]), 6)
    check((not issues) == (j.start is not None), 'Sample differs from original judge')
    sample.update(j.metrics, invalid=' | '.join(issues))
    return sample, encode(dict(time_s=t, qvel=velocities, contacts=contacts))


def reproduce(expected):
    frames, samples, raw = [], [], []
    recorder = poses.Recorder()

    def observe(m, d):
        recorder(m, d)
        frames.append(np.r_[d.time, np.column_stack((d.xpos, d.xmat)).ravel()])
        sample, sensors = inspect_tick(game.judge, round(d.time-game.start, 4))
        samples.append(sample)
        raw.append(sensors)

    camera = Camera()
    try:
        with Worker(NEXT/'policy.py', expected_sha256=expected['policy_sha256']) as worker:
            check(not worker.in_process, 'Expected an isolated worker')
            game = Experiment('pens', True, SEED, camera, observer=observe, capture=True)
            result = game.run(worker)
    finally:
        camera.close()
    result['index'] = INDEX
    result['row_sha256'] = digest(encode(result))
    check(encode(result) == encode(expected), 'Native replay differs from recorded row')
    check(len(samples) == 859 and all(s['time_s'] == i/100 for i,s in enumerate(samples)),
          'Different sampling schedule')
    last = next(x for x in reversed(samples) if x['invalid'])
    check(last['time_s'] == 8.32 and last['invalid'] == 'red speed | red angular speed'
          and samples[-1]['settled_s'] == .25, 'Different failure')
    check(digest(b''.join(image.tobytes() for image in game.images)) == result['rgb_sha256'], 'RGB mismatch')
    check(digest(b''.join(struct.pack('<B7d', *a[1:]) for a in game.actions)) == result['action_sha256'],
          'Command mismatch')
    meta = dict(task='pens', result=result, actions=game.actions, views=game.views)
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=samples[0], lineterminator='\n')
    writer.writeheader()
    writer.writerows(samples)
    files = {'timeline.csv':buf.getvalue().encode(), 'physics.jsonl.gz':compress(b''.join(raw)),
             'record.json':encode(result), 'last-second.svg':plot(samples[-101:]).encode(),
             'control.json':encode(dict(views_s=game.views, actions=game.actions,
                 columns=['time_s','arm','x_m','y_m','z_m','yaw_rad','gap_m','duration_s','roll_rad']))}
    for i, image in enumerate(game.images):
        png = io.BytesIO()
        Image.fromarray(image).save(png, format='PNG')
        files[f'rgb-{i}.png'] = png.getvalue()
    return files, recorder, meta, np.asarray(frames)


def plot(rows):
    """One point per observation. Horizontal position is simulation time."""
    svg = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1160 760" width="1160" height="760" '
           'role="img" aria-labelledby="title detail">',
           '<title id="title">Why two upright markers missed the stability requirement</title>',
           '<desc id="detail">The red marker last exceeded both speed limits at 8.32 seconds. '
           'The clock reached 0.25 of the required 0.30 seconds.</desc>',
           '<rect width="1160" height="760" rx="18" fill="#fafbf9"/>',
           '<g font-family="Inter,Arial,sans-serif" fill="#142639">']

    def text(x,y,s,size=18,color='#142639',weight=500,align='start'):
        svg.append(f'<text x="{x}" y="{y}" fill="{color}" font-size="{size}" '
                   f'font-weight="{weight}" text-anchor="{align}">{s}</text>')

    def line(x,y,r,b,color='#c7d1d5',dash='none'):
        svg.append(f'<path d="M{x} {y}L{r} {b}" stroke="{color}" stroke-width="1.4" stroke-dasharray="{dash}"/>')

    muted, ink, alert, green = '#526474', '#214b7d', '#a53c13', '#036953'
    text(40, 48, 'The last second in the cup', 31, weight=700)
    text(40, 83, 'Red marker   /   Shifted start #4279   /   One sample every 10 ms', 19, muted)
    text(1100, 48, '250 of 300 ms', 30, alert, 700, 'end')
    text(1100, 83, 'Continuous stability at the end', 18, muted, align='end')
    line(40, 107, 1120, 107)
    # At this 100 Hz sample rate 10 SVG units represent one judge tick.
    left, right = 100, 1100
    end = left + 10*next(i for i,r in enumerate(rows) if r['time_s']==7.98)
    last = max(i for i,r in enumerate(rows) if r['invalid'])
    x = left+10*last
    svg.append(f'<rect x="{x+10}" y="158" width="{right-x-10}" height="532" fill="#d9f2e9"/>')
    text(end,140,'7.98 s · Last move ends',17, muted, 600, 'middle')
    text(x-10,140,'8.32 s · Last breach',17, alert, 700, 'end')
    text(x+30,140,'Stable from 8.33 s',17, green, 700)
    charts = [('red_mm_s', 'Linear speed', 'mm/s', 50, 20, '20', 3),
              ('red_rad_s', 'Angular speed', 'rad/s', .8, .35, '0.35', 5),
              ('settled_s', 'Stability clock', 's', .4, .3, '0.30', 2)]
    for k,(key,title,unit,top,limit,label,prec) in enumerate(charts):
        y = 193+195*k
        h = 107
        threshold = y+h*(1-limit/top)
        text(left,y-14,title+'  ·  '+unit,20,weight=700)
        text(84,y+6,f'{top:g}',16,muted,align='end')
        text(84,y+h+6,'0',16,muted,align='end')
        text(84,round(threshold+6,2),label,17,alert,700,'end')
        line(left,y,right,y,'#dce3e6')
        line(left,y+h,right,y+h)
        line(end,y-6,end,y+h,'#84939d','3 5')
        line(x,y-6,x,y+h,alert,'4 4')
        line(left,round(threshold,2),right,round(threshold,2),alert,'7 5')
        pts = [(left+i*10,round(y+h*(1-row[key]/top),2)) for i,row in enumerate(rows)]
        path = f'M{pts[0][0]} {pts[0][1]}'+''.join(
            (f'H{u}V{v}' if k==2 else f'L{u} {v}') for u,v in pts[1:])
        color = green if k==2 else ink
        svg.append(f'<path d="{path}" fill="none" stroke="{color}" stroke-width="3" stroke-linejoin="round"/>')
        i = -1 if k==2 else last
        u,v = pts[i]
        tint = green if k==2 else alert
        svg.append(f'<circle cx="{u}" cy="{v}" r="6.5" stroke="white" stroke-width="2.5" fill="{tint}"/>')
        value = f"{rows[i][key]:.{prec}f} {unit}"
        if k==2:
            text(u-17,v+48,value,18,tint,700,'end')
        else:
            text(u+20,v-16,value,18,tint,700)
    for i in range(0,101,20):
        text(left+10*i,720,f"{rows[i]['time_s']:.2f}",17,muted,align='middle')
    text(100,749,'Time since control began (s)',16,muted)
    line(685,743,745,743,alert,'7 5')
    text(763,749,'Required threshold',16,muted)
    svg.append('</g></svg>')
    return '\n'.join(svg)+'\n'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, help='Full pens-ood.jsonl.gz, original 04260.jsonl shard or record.json')
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--out', type=Path, help='Write to a new directory instead of checking published evidence')
    mode.add_argument('--pixels', action='store_true', help='Verify image-to-command replay only')
    args = parser.parse_args()
    row = inputs(args.source or (EVIDENCE/'record.json' if args.pixels else ARCHIVE))
    if args.pixels:
        images = [np.asarray(Image.open(EVIDENCE/f'rgb-{i}.png').convert('RGB')) for i in range(row['views'])]
        with Worker(NEXT/'policy.py', expected_sha256=row['policy_sha256']) as worker:
            print(json.dumps(worker.verify(images, row), indent=2))
        return
    files, recorder, meta, frames = reproduce(row)
    folder = args.out or EVIDENCE
    if args.out:
        folder.mkdir(parents=True, exist_ok=False)
        recorder.save(folder/'trace.r5z', meta)
    header, recorded = poses.read(folder/'trace.r5z')
    check(header['meta'] == meta and np.array_equal(frames, recorded), 'Pose trace differs')
    files['trace.r5z'] = (folder/'trace.r5z').read_bytes()
    files['manifest.json'] = encode(dict(schema='marker-replay-v1', cell='pens-ood', index=INDEX,
        seed=SEED, row_sha256=ROW, registration_sha256=SECOND, frames_sha256=header['frames_sha256'],
        sha256={name:digest(data) for name,data in files.items()}))
    for name, data in files.items():
        path = folder/name
        if args.out and name != 'trace.r5z':
            path.write_bytes(data)
        check(path.read_bytes() == data, 'Evidence differs at '+name)
    print('Verified pens-ood #4279, original failure retained')
    print('Row', ROW)
    print('Frames', len(frames), header['frames_sha256'])
    print('Manifest', digest(files['manifest.json']))


if __name__ == '__main__':
    main()
