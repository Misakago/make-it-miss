"""Descriptive measurements from the four locked supplementary logs. No physics."""
from collections import Counter
from hashlib import sha256
from pathlib import Path
import gzip
import json
import math

EXTRA = Path(__file__).resolve().parents[3] / 'five/frontier/evidence/extra'
SUMMARY = '545536618e28e6fbb48a5076d18aa8430b548f7bd9ef91881248e9bb3d78d962'


def check(condition, reason):
    if not condition:
        raise ValueError(reason)


def read():
    raw = (EXTRA/'summary.json').read_bytes()
    check(sha256(raw).hexdigest() == SUMMARY, 'Use the published supplementary archive')
    for name, meta in json.loads(raw)['cells'].items():
        blob = (EXTRA/(name+'.jsonl.gz')).read_bytes()
        check(sha256(blob).hexdigest() == meta['gzip_sha256'], 'Compressed file changed')
        body = gzip.decompress(blob)
        check(sha256(body).hexdigest() == meta['rows_sha256'], 'Rows changed')
        rows = [json.loads(line) for line in body.splitlines()]
        check(len(rows) == meta['n'] and sum(r['ok'] for r in rows) == meta['success'], 'Group mismatch')
        yield name, rows


def describe(rows):
    counts = dict(episodes=len(rows), passes=sum(x['ok'] for x in rows),
                  commands=dict(Counter(r['moves'] for r in rows)),
                  images=dict(Counter(r['views'] for r in rows)),
                  max_penetration_mm=max(r['penetration_mm'] for r in rows))
    scores = [r['score'] for r in rows]
    if rows[0]['task'] == 'earbuds':
        counts.update(max_seat_mm=max(s['seatMm'] for s in scores),
                      max_heading_deg=max(s['axisDeg'] for s in scores),
                      max_depth_mm=max(s['depthMm'] for s in scores),
                      min_stable_s=min(s['stableS'] for s in scores),
                      lid_contacts=sum(s['lidContact'] for s in scores))
    else:
        angles = [[math.degrees(math.atan2(x, -y)) for _,x,y,_ in r['intervention']['planned']]
                  for r in rows]
        check(all(len(a) == 2 for a in angles), 'Expected two planned vectors')
        flat = [a for pair in angles for a in pair]
        pushes = [p for s in scores for p in s['pushes']]
        counts.update(planned_range_deg=[min(flat), max(flat)],
                      plans_outside_normal=sum(any(abs(math.radians(a)) > .27 for a in p) for p in angles),
                      plans_at_least_45_deg=sum(any(abs(a) >= 45 for a in p) for p in angles),
                      plans_both_at_least_45_deg=sum(all(abs(a) >= 45 for a in p) for p in angles),
                      logged_40ms=sum(p[4] == .04 for p in pushes),
                      min_logged_displacement_mm=min(p[2] for p in pushes),
                      max_logged_displacement_mm=max(p[2] for p in pushes),
                      max_final_error_mm=max(max(s['error_mm']) for s in scores),
                      max_final_abs_yaw_deg=max(max(map(abs,s['yaw_deg'])) for s in scores))
    return counts


if __name__ == '__main__':
    print(json.dumps({k:describe(rows) for k,rows in read()}, indent=2, allow_nan=False))
