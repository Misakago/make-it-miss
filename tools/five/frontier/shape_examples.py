"""Rebuild the earbud diagrams from the published, shell-colored revisits.

Run python -B tools/five/frontier/shape_examples.py [--check].
rows[index] follows observation order. For each detection, view is zero-based
and time is in simulated seconds. center is the minimum-area box center in
image pixels. outline, centroid and tail are in local mm around (0, 0) with
the wide end up (+y). Rotate by angle radians counterclockwise to obtain a
world vector. grab and target are absolute world (x, y) in mm.
"""
import argparse
import gzip
import json
from math import atan2, cos, dist, pi, sin
import sys
from zipfile import ZipFile

sys.dont_write_bytecode = True
from film.record import ROOT, TARGET, check, cue, digest, shape

SOURCE = ROOT/'five/analysis/cue/revisit'
PIN = 'd91ad8f00f0146db1c16aa4cc59ee7dc2ca7b5fe7866647eed3377df45c6f6b2'
OUT = ROOT/'public/five/frontier/shapes.json'


def point(p, digits=4):
    return [round(v, digits) or 0 for v in p]


def trial(i, pair, archive):
    r = pair['shell']
    check(r['index'] == i and r['task'] == 'earbuds' and r['shifted'] == (i >= 64)
          and r['ok'] and r['policy_sha256'] == TARGET, f'Unexpected trial {i}')
    check(r['action_sha256'] == pair['native']['action_sha256'], f'Action mismatch {i}')
    # Validates every PNG, action packet and interleaved transcript digest.
    images = cue.decode(archive, i, 'shell', r)
    events = r['events']
    check(''.join(e[1] for e in events) == ('S'+'M'*9)*2+'S'+'M'*4, f'Unexpected order {i}')
    times = [e[0] for e in events if e[1] == 'S']
    moves = [[e[0], *e[2:]] for e in events if e[1] == 'M']
    result = []
    wells = {}
    for j in (0, 1):
        # shape uses both wells from view 0 but only selects one loose
        # contour from view j. It checks the derived grasp and 18 mm
        # offset from the well midpoint against the unrounded actions.
        s = shape(images, moves, j)
        x, y = s['centre_mm']
        commands = moves[9*j:9*j+8]
        angle = atan2(sin(s['angle_rad']), cos(s['angle_rad']))
        dest = [v*1000 for v in commands[4][2:4]]
        wells[s['slot']] = dest
        for n, cmd in enumerate(commands):
            expected = s['grab_mm'] if n < 4 else dest
            check(cmd[1] == 0 and dist([v*1000 for v in cmd[2:4]], expected) < 1e-9,
                  f'XY mismatch {i}/{j}/{n}')
            check(abs(cmd[8] - (0 if n < 4 else pi/2)) < 1e-12 and
                  abs(cmd[5] - (angle if n < 4 else commands[4][5])) < 1e-12,
                  f'Rotation mismatch {i}/{j}/{n}')
        result.append(dict(view=j, time=times[j], slot=s['slot'],
                           center=point([519.5+2*x, 383.5-2*y]), angle=round(angle, 8),
                           outline=[point(p, 2) for p in s['outline_mm']],
                           centroid=point(s['centroid']), tail=point(s['tail']),
                           grab=point(s['grab_mm']), target=point(dest)))
        # The compact coordinates must still recover every selected
        # source contour vertex on the original integer pixel grid.
        packed = result[-1]
        u, v = packed['center']
        a, b = 2*cos(packed['angle']), 2*sin(packed['angle'])
        projected = [[round(u+a*x-b*y), round(v-b*x-a*y)] for x,y in packed['outline']]
        check(projected == s['contour_px'], f'Contour round trip failed {i}/{j}')
    check(set(wells) == {'L','R'}, f'Repeated slot {i}')
    left, right = wells['L'], wells['R']
    yaw = atan2(right[1]-left[1], right[0]-left[0])
    check(left[0] < right[0] and abs(dist(left, right)-36) < 1e-9 and
          all(abs(moves[n][5]-yaw) < 1e-12 for n in (4, 13)), f'Wrong well pose {i}')
    return result


def build():
    raw = (SOURCE/'summary.json').read_bytes()
    check(digest(raw) == PIN, 'Unexpected revisit summary')
    summary = json.loads(raw)
    check(summary['after_sha256'] == TARGET and summary['pairs'] == 128, 'Unexpected policy')
    packed = (SOURCE/'pairs.jsonl.gz').read_bytes()
    check(digest(packed) == summary['gzip_sha256'], 'Unexpected trial archive')
    records = gzip.decompress(packed)
    check(digest(records) == summary['rows_sha256'], 'Wrong rows')
    path = SOURCE/'frames.zip'
    check(digest(path.read_bytes()) == summary['frames_sha256'], 'Wrong frames')
    rows = []
    with ZipFile(path) as z:
        for i, line in enumerate(records.splitlines(keepends=True)):
            check(z.read(f'{i:03}/record.json') == line, f'Wrong record {i}')
            rows.append(trial(i, json.loads(line), z))
    check(len(rows) == summary['pairs'], 'Incomplete archive')
    return (json.dumps(dict(source=PIN, rows=rows), separators=(',', ':'), allow_nan=False)+'\n').encode()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    data = build()
    if args.check:
        check(OUT.read_bytes() == data, 'Stored diagrams differ from the archive')
    else:
        OUT.write_bytes(data)
    print(OUT.name, len(data), 'bytes', digest(data))
