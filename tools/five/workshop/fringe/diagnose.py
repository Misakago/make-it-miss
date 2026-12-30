"""Post-hoc cube camera diagnostic. Read sealed pairs only. Print JSON on stdout."""
import cmath
import gzip
from hashlib import sha256
from io import BytesIO
import json
import math
import os
from pathlib import Path
from statistics import median
import struct
from zipfile import ZipFile

for key in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'MKL_NUM_THREADS', 'VECLIB_MAXIMUM_THREADS'):
    os.environ[key] = '1'
import cv2 as cv
import numpy as np

cv.setNumThreads(1)
cv.ocl.setUseOpenCL(False)
FIVE = Path(__file__).resolve().parents[4] / 'five'
ARCHIVE = FIVE / 'wrist/paired'
SUMMARY = '2392256ec378f26875549b79b76f89282b3cc631c4ac4537e6c66983fb19a0a5'
SIDES = ('frontier', 'wrist')
CENTER = (519.5, 383.5)
H = math.pi / 2


def require(test, message):
    if not test:
        raise ValueError(message)


def digest(data):
    return sha256(data).hexdigest()


def checked(path, expected):
    raw = path.read_bytes()
    require(digest(raw) == expected, 'Changed ' + path.name)
    return raw


def encode(data):
    return (json.dumps(data, sort_keys=True, separators=(',', ':'), allow_nan=False) + '\n').encode()


def fingerprint(row, key):
    require(digest(encode({k: v for k, v in row.items() if k != key})) == row[key], key)


def inputs():
    summary = json.loads(checked(ARCHIVE/'summary.json', SUMMARY))
    protocol = json.loads(checked(ARCHIVE/'protocol.json', summary['protocol_sha256']))
    receipt = json.loads(checked(ARCHIVE/'seed.json', summary['seed_sha256']))
    checked(ARCHIVE/'beacon.json', receipt['beacon_sha256'])
    require(receipt['protocol_sha256'] == summary['protocol_sha256'] and
            summary['policies'] == protocol['policies'] and not summary['primary'], 'Wrong study')
    for side in SIDES:
        pin = protocol['policies'][side]
        require(len(checked(FIVE/side/'policy.py', pin['sha256'])) == pin['bytes'], 'Policy size')
    checked(FIVE/'stress.py', protocol['apparatus_sha256']['stress.py'])
    cell = summary['tasks']['cube']
    table = gzip.decompress(checked(ARCHIVE/'cube.jsonl.gz', cell['gzip_sha256']))
    lines = table.splitlines(keepends=True)
    seeds = receipt['seeds']['cube']
    require(digest(table) == cell['rows_sha256'] and
            len(lines) == len(set(seeds)) == len(seeds) == cell['n'] == 1000, 'Cube table')
    return summary, lines, seeds


def commands(pair, side, pin):
    row = pair[side]
    fingerprint(row, 'row_sha256')
    require(row['seed'] == pair['seed'] and row['index'] == pair['index'] and
            row['task'] == 'cube' and row['shifted'] and type(row['ok']) is bool and
            row['error'] is row['refused'] is None and row['policy_sha256'] == pin and
            row['state_sha256'] == digest(encode(pair['opening']['state'])), 'Mismatched row')
    events = row['events']
    probe = side == 'wrist'
    require(events[0] == [0., 'S', pair['opening']['shown'], pair['opening']['raw']] and
            ''.join(e[1] for e in events) == ('SMS' if probe else 'S') + 'M'*11 and
            row['views'] == 1 + probe and row['moves'] == 11 + probe, 'Unexpected cube schedule')
    if probe:
        require(events[1] == [0., 'M', 0, 0., 0., .135, 0., .052, .62, 0.], 'Probe motion')
    ticks, actions = 0, sha256()
    for event in events:
        require(event[0] == round(ticks*.002, 4), 'Event clock')
        if event[1] == 'M':
            actions.update(struct.pack('<B7d', *event[2:]))
            ticks += round(event[8]/.002)
    require(actions.hexdigest() == row['action_sha256'] and row['seconds'] == round(ticks*.002, 4),
            'Motion transcript')
    aim = events[4 if probe else 2]
    require(aim[1:3] == ['M', 1] and aim[5] == .019 and aim[7:] == [.095, .25, 0.], 'Rear approach')
    return 1000 * complex(*aim[3:5]), aim[6]


def infer(before, after):
    """Cube yaw is reduced modulo 90 degrees. Choose the small rotation."""
    p, a = before
    q, b = after
    turn = math.remainder(a-b, H)
    return p - q*cmath.exp(1j*turn), turn


def xy(u, v):
    return complex(u-CENTER[0], CENTER[1]-v)/2


def warp(image, matrix):
    return cv.warpAffine(image, matrix, (1040, 768), flags=cv.INTER_LINEAR,
                         borderMode=cv.BORDER_REPLICATE)


def photos(pair, cell, line):
    name = f"captures/cube-{pair['index']:04}.zip"
    raw = checked(ARCHIVE/name, cell['captures'][name])
    with ZipFile(BytesIO(raw)) as z:
        names = [part+'-'+kind+'.png' for part in ('opening', 'wrist/01') for kind in ('raw', 'shown')]
        require(z.namelist() == ['record.json', *names] and z.read('record.json') == line, 'ZIP records')
        def read(key):
            bgr = cv.imdecode(np.frombuffer(z.read(key), np.uint8), cv.IMREAD_UNCHANGED)
            require(bgr.shape == (768, 1040, 3) and bgr.dtype == np.uint8, 'Not RGB8')
            return cv.cvtColor(bgr, cv.COLOR_BGR2RGB)
        images = list(map(read, names))
    for original, shown in (images[:2], images[2:]):
        require(np.array_equal(warp(original, np.asarray(pair['affine'])), shown), 'Warp mismatch')
    for side in SIDES:
        row = pair[side]
        rgb, trace, reads = sha256(), sha256(), iter((images[:2], images[2:]))
        for event in row['events']:
            if event[1] == 'S':
                original, shown = next(reads)
                require(event[2:] == [digest(shown), digest(original)], 'PNG digest')
                rgb.update(shown)
                trace.update(struct.pack('<cII', b'S', 768, 1040))
                trace.update(shown)
            else:
                trace.update(b'M' + struct.pack('<B7d', *event[2:]))
        require((rgb.hexdigest(), trace.hexdigest()) == (row['rgb_sha256'], row['trace_sha256']),
                'Captured transcript')
    return images


def contour(mask, area):
    return max((f for f in cv.findContours(mask, 0, 2)[0] if cv.contourArea(f) > area),
               key=cv.contourArea)


def palm(image):
    return cv.inRange(cv.cvtColor(image, cv.COLOR_RGB2HSV), (92, 30, 30), (118, 80, 255))


def fringe(images, matrix, estimate):
    opening, _, raw, shown = images
    mask = palm(shown)
    f, f0 = contour(mask, 300), contour(palm(raw), 300)
    (u, v), (w, h), angle = cv.minAreaRect(f)
    rotation = (H*(w > h) - math.radians(angle)) % math.pi - H
    require(abs(xy(u, v)-estimate[0]) < 1e-6 and abs(rotation-estimate[1]) < 1e-6,
            'Inferred hand reference differs from RGB')
    # Connected pixels only. Filling the contour would also include holes.
    _, labels = cv.connectedComponents(mask, connectivity=8)
    y, x = np.where(labels == labels[tuple(f[0, 0][::-1])])
    a, b = cv.invertAffineTransform(matrix) @ np.array([x, y, np.ones(len(x))])
    _, top, _, height = cv.boundingRect(f0)
    over = np.maximum(top-b, b-(top+height-1))
    extra = over > 2
    result = dict(raw_short_px=round(min(cv.minAreaRect(f0)[1]), 3), shown_short_px=round(min(w,h), 3),
                  extension_px=round(float(over.max()), 3), pixels=int(extra.sum()))
    if not extra.any():
        return result
    # Warp indicator arrays with the same interpolation to test sampling support.
    def contributes(indicator):
        return warp(indicator.astype(np.float32), matrix)[y[extra], x[extra]] > 0
    r, g, blue = (ch.astype(np.int16) for ch in cv.split(raw))
    mixed = contributes((blue-r > 20) & (blue-g > 20)) & contributes(np.ptp(raw, axis=2) <= 1)
    colored = cv.inRange(cv.cvtColor(opening, cv.COLOR_RGB2HSV), (0, 100, 40), (180, 255, 255))
    closed = cv.morphologyEx(colored, cv.MORPH_CLOSE, np.ones((7,7), np.uint8))
    edges = cv.boxPoints(cv.minAreaRect(contour(closed, 2400)))
    distances = [abs(cv.pointPolygonTest(edges, (float(s), float(t)), True))
                 for s,t in zip(a[extra], b[extra])]
    result.update(blue_and_gray=int(mixed.sum()), raw_hsv_match=int(contributes(palm(raw) > 0).sum()),
                  changed_support=int(contributes(np.any(opening != raw, axis=2)).sum()),
                  max_edge_distance_px=round(max(distances), 4))
    return result


def distribution(values):
    return dict(n=len(values), median_mm=round(median(values), 4), max_mm=round(max(values), 4),
                above_mm={str(t):sum(v > t for v in values) for t in (.5, 1, 2, 3, 4, 5, 6)})


def diagnose():
    summary, lines, seeds = inputs()
    cell = summary['tasks']['cube']
    captures, misses, passed, failed, gains, losses = {}, [], [], [], [], []
    for i, line in enumerate(lines):
        pair = json.loads(line)
        fingerprint(pair, 'pair_sha256')
        require(encode(pair) == line and pair['index'] == i and pair['seed'] == seeds[i] and
                pair['task'] == 'cube' and pair['order'] == list(SIDES[::1-2*(i%2)]) and
                pair['protocol_sha256'] == summary['protocol_sha256'], 'Cube assignment')
        estimate = infer(*(commands(pair, k, summary['policies'][k]['sha256']) for k in SIDES))
        matrix = np.asarray(pair['affine'])
        shift = xy(*(matrix @ [*CENTER, 1.]))
        require(abs(abs(shift)-3.) < 1e-8, 'Expected 3 mm extra offset')
        residual = estimate[0] - shift
        old, new = (pair[k]['ok'] for k in SIDES)
        (passed if new else failed).append(abs(residual))
        if old != new:
            (gains if new else losses).append(i)
        if i == 0 or not old or not new:
            info = fringe(photos(pair, cell, line), matrix, estimate)
            captures[i] = info
            if not new:
                misses.append(dict(index=i, earlier_pass=old, residual_mm=round(abs(residual), 4),
                                   y_mm=round(residual.imag, 4), face_deg=pair['wrist']['score']['face_deg'],
                                   **info))
    require({f'captures/cube-{i:04}.zip' for i in captures} == set(cell['captures']), 'Capture coverage')
    require(gains == cell['gain_indices'] and losses == cell['loss_indices'] and
            len(passed) == cell['wrist']['success'] and
            [m['index'] for m in misses] == [r['index'] for r in cell['wrist']['failures']], 'Outcomes')
    return dict(schema='five-fringe-1', post_hoc=True, primary=False, summary_sha256=SUMMARY,
                cube_rows_sha256=cell['rows_sha256'], opencv=cv.__version__, numpy=np.__version__,
                all_pairs=distribution(passed+failed), passed=distribution(passed), failed=distribution(failed),
                verified_captures=len(captures), misses=misses,
                captured_gains_with_extension={i:captures[i]['pixels'] for i in gains if captures[i]['pixels']})


if __name__ == '__main__':
    print(json.dumps(diagnose(), indent=2, allow_nan=False))
