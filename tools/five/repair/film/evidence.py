"""Recompute the two-pixel seam and overlays from the program's actual RGB."""
from base64 import b64encode
from hashlib import sha256
from pathlib import Path
import gzip
import json
import os

os.environ.update(OPENBLAS_NUM_THREADS='1', MKL_NUM_THREADS='1', OMP_NUM_THREADS='1')
import cv2 as cv
import numpy as np

cv.setNumThreads(1)
ROOT = Path(__file__).resolve().parents[4]
PAIR = ROOT / 'public/five/repair'
data = json.loads((PAIR / 'comparison.json').read_bytes())
vision = data['vision']


def check(condition, message):
    if not condition:
        raise ValueError(message)


def digest(raw):
    return sha256(raw).hexdigest()


def frames(label):
    row = data[label]
    raw = (PAIR / (label + '.r5z')).read_bytes()
    check(digest(raw) == row['sha256'], 'Incorrect replay')
    stream = gzip.decompress(raw)
    first = 8 + int.from_bytes(stream[4:8], 'little')
    header = json.loads(stream[8:first])
    check(digest(stream[first:]) == row['frames_sha256'], 'Incorrect samples')
    meta = header['meta']
    check(meta['result'] == row['result'], 'Different scores')
    check(meta['views'] == [i['t'] for i in row['images']], 'Different camera times')
    image_stream = sha256()
    for image in row['images']:
        blob = (PAIR / image['file']).read_bytes()
        check(digest(blob) == image['sha256'], 'Incorrect image')
        frame = cv.imdecode(np.frombuffer(blob, np.uint8), cv.IMREAD_COLOR)
        rgb = cv.cvtColor(frame, cv.COLOR_BGR2RGB)
        check(digest(rgb) == image['rgb_sha256'], 'Incorrect pixels')
        image_stream.update(rgb)
    check(image_stream.hexdigest() == row['result']['rgb_sha256'], 'Image stream mismatch')
    v = np.frombuffer(stream[first:], '<f8').reshape(row['frames'], -1)
    z = [3 + 12*header['bodies'].index(name) for name in ('E', 'P')]
    actions = meta['actions']
    _, _, x, y, *_ = actions[37]
    observed = [519.5 + 2000*x, 383.5 - 2000*y]
    check(np.allclose(observed, vision[label]['grasp_px'], atol=1e-6, rtol=0), 'Incorrect target overlay')
    return actions, v[:, z]


def encode(image):
    return b64encode(cv.imencode('.png', image)[1]).decode('ascii')


def contours(mask):
    return [f for f in cv.findContours(mask, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE)[0]
            if cv.contourArea(f) > 2400]


def main():
    old, old_z = frames('before')
    new, new_z = frames('after')
    check(data['split_s'] == old[37][0] == new[37][0] == 14.36 and
          old[:37] == new[:37] and old[37] != new[37], 'Action prefix mismatch')
    check(data['before']['forces'] == data['after']['forces'], 'Changed shoves')
    check(data['before']['images'][4]['rgb_sha256'] == data['after']['images'][4]['rgb_sha256']
          and vision['image'] == 4, 'Different evidence images')
    check(vision['before']['glyph'] == 'J' and round(old[41][2], 4) == -.111, 'Expected J slot')
    check(vision['after']['glyph'] == 'E' and round(new[41][2], 4) == -.049, 'Expected E spine')
    left = data['before']['contacts']['E arm0_0pad'][1:]
    right = data['before']['contacts']['P arm0_1pad'][1:]
    check(len(left) == 6 and left == right and old_z[1436:].max() < .011, 'Six failed pickups required')
    check(new_z[1436:].max(axis=0).min() > .075, 'Both pieces must be lifted')

    rgb = cv.imread(str(PAIR / 'before-4.png'))
    hsv = cv.cvtColor(rgb, cv.COLOR_BGR2HSV)
    mask = cv.inRange(hsv, (0, 100, 40), (180, 255, 255))
    hue = hsv[:, :, 0].astype(int)
    # Apply the exact four hue bands to the same photograph. Preserve all
    # holes in the binary mask. The drawn outline uses external contours only.
    v = mask.copy()
    peaks, pieces = [], []
    for _ in range(4):
        peak = int(np.bincount(hue[v > 0], minlength=180).argmax())
        peaks.append(peak)
        band = abs((hue - peak + 90) % 180 - 90) < 8
        pieces += contours(v * band)
        v[band] = 0
    check(peaks == vision['after']['hue_peaks'], 'Different hue bands')
    for mode, found in [('before', contours(mask)), ('after', pieces)]:
        recorded = vision[mode]['contours']
        check(len(found) == len(recorded) and
              all(any(f[:, 0].tolist() == poly for poly in recorded) for f in found), 'Different contours')
    # Enumerate every horizontal green/yellow shared pixel edge, in either
    # direction, and rule out other vertical joins between those two bands.
    e, p = [(mask != 0) & (abs((hue - h + 90) % 180 - 90) < 8) for h in (77, 22)]
    joins = np.argwhere((e[:, :-1] & p[:, 1:]) | (p[:, :-1] & e[:, 1:]))
    check(joins.tolist() == [[663, 515], [664, 515]] and
          not ((e[:-1] & p[1:]) | (p[:-1] & e[1:])).any(), 'Unexpected seam')
    result = dict(mask=encode(mask), seam_edges_yx=joins.tolist(),
                  contacts=left, before_peak_mm=old_z[1436:].max(axis=0).tolist(),
                  after_peak_mm=new_z[1436:].max(axis=0).tolist())
    for k in ('before_peak_mm', 'after_peak_mm'):
        result[k] = [1000*z for z in result[k]]
    print(json.dumps(result))


if __name__ == '__main__':
    main()
