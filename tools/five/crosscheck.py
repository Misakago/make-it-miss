"""Independent offline check of the published primary logs. Standard library only.

    python -B tools/five/crosscheck.py --out five/evidence/primary --json check.json

Use --expect-summary with a separately published SHA-256 to pin the results.
Checks recorded evidence, without running or importing the simulator or policy.
"""
import argparse
import gzip
from hashlib import sha256
import json
import math
from pathlib import Path
import re

FIVE = Path(__file__).resolve().parents[2] / 'five'
REGISTRATION = '5c050bd3e6267bbe4034a46341c1dd40d6dc5ae2a5e8809895a94d81a1d8ecc9'
# drand round 6773846, also recorded in the original stress receipt.
ROOT = '96419d96c361574d19679cef54220733b17623517724abacd9c0634253c67ba1'
CELLS = [f'{t}-{s}' for t in ('letters', 'cube', 'pens', 'earbuds', 'shoves')
         for s in ('standard', 'ood')]
N = 5000
ROW_FIELDS = set(('task shifted seed policy_sha256 views moves rgb_sha256 action_sha256 '
                  'trace_sha256 seconds penetration_mm arms_hit warnings error score ok '
                  'index row_sha256').split())


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(raw):
    return sha256(raw).hexdigest()


def encode(obj):
    return (json.dumps(obj, sort_keys=True, ensure_ascii=False, allow_nan=False,
                       separators=(',', ':')) + '\n').encode()


def setup(folder):
    raw = (FIVE/'registration.json').read_bytes()
    require(digest(raw) == REGISTRATION, 'Changed five-prereg-1 registration')
    reg = json.loads(raw)
    plan = reg['primary']
    protocol = (folder/'protocol.json').read_bytes()
    require(encode(plan) == protocol and digest(protocol) == reg['primary_sha256']
            and plan['cells'] == CELLS and plan['per_cell'] == N, 'Wrong primary protocol')
    for name, expected in plan['files'].items():
        require(digest((FIVE/name).read_bytes()) == expected, 'Changed source: ' + name)
    require(len((FIVE/'policy.py').read_bytes()) == plan['policy_bytes'] == 4050, 'Policy size')

    seen, seeds, counter = set(), {}, 0
    for cell in CELLS:
        ids = seeds[cell] = []
        while len(ids) < N:
            data = b'five-v1/' + bytes.fromhex(ROOT) + counter.to_bytes(8, 'big')
            counter += 1
            seed = int.from_bytes(sha256(data).digest(), 'big') >> (256-53)
            if seed >= 1_000_000 and seed not in seen:
                seen.add(seed)
                ids.append(seed)
    receipt = dict(source='drand', root=ROOT, round=6773846,
                   protocol_sha256=digest(protocol), seeds_sha256=digest(encode(seeds)))
    require((folder/'seed.json').read_bytes() == encode(receipt), 'Wrong draw or seed schedule')
    return seeds, dict(mode='drand', protocol_sha256=digest(protocol), seed_sha256=digest(encode(receipt)),
                       policy_sha256=plan['files']['policy.py'], episodes=len(seen))


def wilson(k, n):
    z = 1.959963984540054
    d = z * math.sqrt(k*(n-k)/n + z*z/4)
    return [round((k + z*z/2 + x)/(n + z*z), 9) for x in (-d, d)]


def cp_lower(k, n, alpha=.05/len(CELLS)):
    """Solve P_p(X >= k) = alpha on [0, k/n] by summing the binomial tail."""
    if not k:
        return 0.
    lo, hi = 0., k/n
    log_c = math.log(math.comb(n, k))
    for _ in range(60):
        p = (lo+hi)/2
        term = total = math.exp(log_c + k*math.log(p) + (n-k)*math.log1p(-p))
        for j in range(k, n):
            term *= (n-j)*p / ((j+1)*(1-p))
            total += term
        if total < alpha:
            lo = p
        else:
            hi = p
    return math.floor(lo*1e12)/1e12


def physical(row, ranges):
    """Check necessary conditions on rounded pass fields, never infer missing traces."""
    s, task = row['score'], row['task']

    def measure(key, value, lo=0, hi=math.inf, digits=3):
        require(type(value) in (int, float) and math.isfinite(value)
                and lo <= value <= hi and round(value, digits) == value, f'{key}={value!r}')
        a, b = ranges.get(key, (value, value))
        ranges[key] = [min(a, value), max(b, value)]

    def fields(names):
        require(set(s) == {'ok', *names.split()}, 'Unexpected score fields')

    require(row['error'] is None and row['arms_hit'] is False and s['ok'] is True
            and type(row['warnings']) is int and row['warnings'] == 0, 'Conflicting pass')
    measure('views', row['views'], 1, 64, 0)
    measure('moves', row['moves'], 1, 96, 0)
    measure('seconds', row['seconds'], .002, 45.001, 4)
    measure('penetration_mm', row['penetration_mm'], 0, 2, 4)
    end = round(row['seconds']+.6, 4)
    if task in ('letters', 'shoves'):
        fields('error_mm yaw_deg tilt_deg lifted pushes quiet_s')
        require(s['lifted'] == 'JEPA', 'Missing lift or recovery')
        for key, lo in [('error_mm', 0), ('yaw_deg', -5)]:
            require(type(s[key]) is list and len(s[key]) == 4, key)
            for value in s[key]:
                measure(key, value, lo, 5)
        measure('tilt_deg', s['tilt_deg'], 0, 3)
        measure('quiet_s', s['quiet_s'], .2, end)
        pushes = s['pushes']
        require(type(pushes) is list and len(pushes) == (2 if task == 'shoves' else 0),
                'Wrong number of shoves')
        hit, earliest = set(), .42
        for letter, t, mm, yaw, duration in pushes:
            require(letter in set('JEPA') - hit, 'Missing distinct target')
            hit.add(letter)
            measure('push_s', t, earliest, round(end-.25, 4))
            measure('push_mm', mm, 20, digits=2)
            measure('push_yaw_deg', yaw, -180, 180, 2)
            measure('push_duration_s', duration, .04, .04, 4)
            earliest = round(t + .25 + .42, 3)
    elif task == 'cube':
        fields('face_deg gripped_deg peak_move_mm peak_tilt_deg peak_yaw_deg settled_s')
        measure('face_deg', s['face_deg'], 87, 93)
        measure('gripped_deg', s['gripped_deg'], 70)
        for key in ('peak_move_mm', 'peak_tilt_deg', 'peak_yaw_deg'):
            measure(key, s[key], 0, 8)
        measure('settled_s', s['settled_s'], .2, end)
    elif task == 'pens':
        fields('red_deg red_inside red_lifted blue_deg blue_inside blue_lifted settled_s')
        for pen in ('red', 'blue'):
            require(s[pen+'_inside'] is True and s[pen+'_lifted'] is True, pen)
            measure(pen+'_deg', s[pen+'_deg'], 0, 15)
        measure('settled_s', s['settled_s'], .3, end)
    else:
        fields('legal lidContact bothSeated liftMm seatMm depthMm axisDeg lidDeg stableS penetrationMm')
        require(all(s[k] is True for k in ('legal', 'lidContact', 'bothSeated')), 'Earbud contact')
        # Strict thresholds can round to equality. No extra margin beyond the last digit.
        measure('liftMm', s['liftMm'], 35, digits=2)
        measure('seatMm', s['seatMm'], 0, 4)
        measure('depthMm', s['depthMm'], 0, 1.8)
        measure('axisDeg', s['axisDeg'], 0, 9, 2)
        measure('lidDeg', s['lidDeg'], -3, 3, 2)
        measure('stableS', s['stableS'], .35, end)
        measure('penetrationMm', s['penetrationMm'], 0, 2)
        # The 100 Hz subset is rounded to .001 mm, the 500 Hz maximum to .0001 mm.
        require(round(s['penetrationMm']*10000) <= round(row['penetration_mm']*10000)+5,
                'Earbud contact deeper than whole-run maximum')


def inspect(folder, cell, ids, policy):
    task, group = cell.split('-')
    archive = (folder/(cell+'.jsonl.gz')).read_bytes()
    raw = gzip.decompress(archive)
    lines = raw.splitlines(keepends=True)
    require(len(lines) == len(ids), cell + ': wrong row count')
    failures, ranges = [], {}
    singles = passed_singles = 0
    for i, (line, seed) in enumerate(zip(lines, ids)):
        try:
            r = json.loads(line)
            require(encode(r) == line and set(r) == ROW_FIELDS, 'Unexpected encoding or fields')
            checksum = r.pop('row_sha256')
            require(digest(encode(r)) == checksum, 'Row digest')
            require(r['task'] == task and r['shifted'] is (group == 'ood')
                    and type(r['index']) is int and r['index'] == i
                    and type(r['seed']) is int and r['seed'] == seed, 'Wrong input or order')
            require(r['policy_sha256'] == policy and type(r['ok']) is bool
                    and type(r['score']['ok']) is bool, 'Policy or status')
            for key, limit in [('views', 64), ('moves', 96)]:
                require(type(r[key]) is int and 0 <= r[key] <= limit, key)
            for key, count in [('rgb', r['views']), ('action', r['moves']),
                               ('trace', r['views']+r['moves'])]:
                h = r[key+'_sha256']
                require(re.fullmatch('[0-9a-f]{64}', h) and (h == digest(b'')) == (count == 0), key)
            singles += r['views'] == 1
            if r['ok']:
                physical(r, ranges)
                passed_singles += r['views'] == 1
            else:
                failures.append(dict(index=i, seed=seed, error=r['error']))
        except (KeyError, TypeError, ValueError, OverflowError) as exc:
            raise ValueError(f'{cell} row {i}: {exc}') from exc
    n, k = len(ids), len(ids)-len(failures)
    main = dict(n=n, success=k, rate=k/n, above_99=100*k > 99*n, failures=failures,
                wilson95=wilson(k, n), rows_sha256=digest(raw), gzip_sha256=digest(archive))
    extra = dict(success=k, n=n, single_view=singles, single_view_passes=passed_singles,
                 pass_ranges=ranges, cp_lower_bonferroni=cp_lower(k, n))
    for angle, label, target in [('yaw_deg', 'yaw', 0), ('face_deg', 'face', 90), ('lidDeg', 'lid', 0)]:
        if angle in ranges:
            extra[f'max_pass_{label}_error_deg'] = round(max(abs(x-target) for x in ranges[angle]), 3)
    if task == 'shoves':
        extra['recorded_pushes_in_passes'] = 2*k
    return main, extra


def audit(folder, expected):
    seeds, summary = setup(folder)
    raw = (folder/'summary.json').read_bytes()
    if expected is not None:
        require(digest(raw) == expected, 'Published summary SHA-256 mismatch')
    require({p.name for p in folder.glob('*.jsonl.gz')} == {s+'.jsonl.gz' for s in CELLS},
            'Missing or unexpected archives')
    cells, details = {}, {}
    for cell, ids in seeds.items():
        cells[cell], details[cell] = inspect(folder, cell, ids, summary['policy_sha256'])
    passed = all(c['above_99'] for c in cells.values())
    require(raw == encode(dict(summary, cells=cells, observed_all_above_99=passed)), 'Summary mismatch')
    return dict(registration_sha256=REGISTRATION, summary_sha256=digest(raw), policy_bytes=4050,
                scope='Necessary checks on rounded logs only. No physics, pixel or contact replay.',
                supplementary='Post hoc one-sided Clopper-Pearson lower bounds assuming binomial '
                              'sampling. Bonferroni alpha 0.005 per cell for 95% simultaneous coverage. '
                              'The registered test uses observed rates only.',
                observed_all_above_99=passed, cells=details, **summary)


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    cli.add_argument('--out', type=Path, default=FIVE/'evidence'/'primary')
    cli.add_argument('--expect-summary', help='Independently obtained lowercase SHA-256')
    cli.add_argument('--json', type=Path, help='Create a new report without overwriting')
    args = cli.parse_args()
    report = audit(args.out, args.expect_summary)
    body = json.dumps(report, sort_keys=True, indent=2, allow_nan=False)
    if args.json:
        with args.json.open('x', encoding='utf-8', newline='\n') as f:
            print(body, file=f)
        print('Verified 50,000 recorded rows. Summary SHA-256:', report['summary_sha256'])
    else:
        print(body)
