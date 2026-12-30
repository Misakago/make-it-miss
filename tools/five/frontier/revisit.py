"""Post-hoc regression on the 128 archived earbud pairs. See REVISIT.md."""
import argparse
from contextlib import closing, nullcontext, redirect_stdout
import gzip
from io import BytesIO, StringIO
from itertools import zip_longest
import json
from pathlib import Path
import sys
import time
from zipfile import ZipFile

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'repair'))
import cue
from freeze import check, digest, encode
from verify import check_row, compress

SOURCE = cue.HOME/'evidence'
PIN = 'f03f2c899d634e6153f77d6eead9a18d2a898d84dd8272bd5e25a1758016b31a'
POLICY = cue.FIVE/'frontier/policy.py'
TARGET = 'a649648f60dbe798e2dccffb011fae6d6759b9b7ce48a0d8210f6f3d2a2dde66'


def wait_for_memory():
    # Only pause between episodes. Pausing a live worker would change timeouts.
    if sys.platform == 'win32':
        import ctypes
        info = (ctypes.c_uint64 * 8)()
        info[0] = ctypes.sizeof(info)
        while True:
            check(ctypes.windll.kernel32.GlobalMemoryStatusEx(info), 'Cannot read RAM')
            if info[2] >= 1.3 * 2**30:
                break
            print('Waiting for 1.3 GiB available RAM', flush=True)
            time.sleep(10)


def source(running, pixels):
    check(digest((SOURCE/'summary.json').read_bytes()) == PIN, 'Wrong 4405 archive')
    raw = POLICY.read_bytes()
    check(len(raw) == 4740 and digest(raw) == TARGET, 'Wrong 4740 program')
    wait_for_memory()
    if running or pixels:
        check(encode(cue.plan(True)) == cue.REG.read_bytes(), 'Runtime differs')
    # Check the original registration, draw, script, images, commands and scores.
    # Finish the optional 4405 worker before creating the 4740 worker.
    log = StringIO()
    try:
        with redirect_stdout(log):
            cue.evaluate(SOURCE, None, pixels, PIN)
    except Exception:
        print(log.getvalue())
        raise
    rows = gzip.decompress((SOURCE/'pairs.jsonl.gz').read_bytes()).splitlines()
    check(len(rows) == 128, 'Incomplete source')
    pairs = list(map(json.loads, rows))
    expected = []
    for i, pair in enumerate(pairs):
        for mode in cue.ordered(i):
            expected.extend(cue.key(i, mode, j) for j in range(pair[mode]['views']))
        expected.append(f'{i:03}/record.json')
    with ZipFile(SOURCE/'frames.zip') as archive:
        check(expected == archive.namelist(), 'Source condition order changed')
    return pairs


def rgb(z, name):
    import numpy as np
    from PIL import Image
    with Image.open(BytesIO(z.read(name))) as image:
        check(image.mode == 'RGB' and image.size == (1040, 768), 'Wrong image format')
        return np.array(image)


def fresh(i, mode):
    return f'{i:03}/{mode}/render.png'


def collect(old, path):
    from bench import Camera
    from isolated import Worker
    from PIL import Image
    wait_for_memory()
    start = time.monotonic()
    lines = []
    with closing(Camera()) as camera, ZipFile(SOURCE/'frames.zip') as archive, \
            ZipFile(path, 'x') as z, Worker(POLICY, expected_sha256=TARGET) as worker:
        for i, pair in enumerate(old):
            item = {'order':list(cue.ordered(i))}
            for mode in item['order']:
                wait_for_memory()
                opening = rgb(archive, cue.key(i, mode, 0))
                reference = pair[mode]
                check(digest(opening) == reference['events'][0][2], 'Source image changed')
                renders = []

                def see(m, d):
                    image = camera(m, d)
                    if renders:
                        return image
                    # Keep the fresh opening for audit. Only the first observation
                    # is supplied from the original camera archive.
                    renders.append(image.copy())
                    return opening

                item[mode] = cue.episode(i, reference['seed'], reference['shifted'],
                                         mode, see, worker, z)
                if renders:
                    png = BytesIO()
                    Image.fromarray(renders[0]).save(png, format='PNG')
                    cue.put(z, fresh(i, mode), png.getvalue())
            lines.append(encode(item))
            cue.put(z, f'{i:03}/record.json', lines[-1])
            if (i+1) % 8 == 0:
                print(f'{i+1}/{len(old)} pairs in {time.monotonic()-start:.1f} s', flush=True)
    return b''.join(lines)


def compare(a, b):
    """Compare exact wire packets, not rounded positions or similar outcomes."""
    def moves(row):
        return [cue.MOVE.pack(*e[2:]) for e in row['events'] if e[1] == 'M']
    def order(row):
        return [e[:2] for e in row['events']]
    diff = next((j for j, (x, y) in enumerate(zip_longest(moves(a), moves(b))) if x != y), None)
    check((diff is None) == (a['action_sha256'] == b['action_sha256']), 'Action comparison')
    return dict(same_moves=diff is None, first_different_move=diff,
                same_timed_event_order=order(a) == order(b),
                same_rgb_stream=a['rgb_sha256'] == b['rgb_sha256'])


def check_result(row, ref):
    cell = 'earbuds-' + ('ood' if ref['shifted'] else 'standard')
    check_row(row, cell, ref['index'], ref['seed'], TARGET)
    check(row['opening'] == ref['opening'] and row['rgba_sha256'] == ref['rgba_sha256'],
          'Different opening state, camera or colour')
    check(row['events'] and row['events'][0] == ref['events'][0], 'Different opening RGB')
    t = 0
    for event in row['events']:
        check(event[0] == round(.002*t, 4), 'Unexpected event time')
        if event[1] == 'M':
            t += max(1, round(event[8]/.002))
    if row['seconds'] is not None:
        s = row['score']
        check(round(min(row['lifts_mm']), 2) == s['liftMm'], 'Lift mismatch')
        if not row['error']:
            check(row['seconds'] == round(.002*t, 4), 'Duration mismatch')
        if row['ok']:
            check(s['legal'] and s['bothSeated'] and s['lidContact'] and s['stableS'] >= .35
                  and min(row['lifts_mm']) > 35 and 0 <= s['seatMm'] <= 4
                  and 0 <= s['depthMm'] <= 1.8 and 0 <= s['axisDeg'] <= 9
                  and abs(s['lidDeg']) <= 3 and 0 <= s['penetrationMm'] <= 2, 'Invalid pass')


def group(rows, details):
    changes = {}
    for mode in cue.MODES:
        items = [d[mode] for d in details]
        changes[mode] = dict(
            before=sum(d['before_ok'] for d in items), after=sum(d['after_ok'] for d in items),
            gained=[d['index'] for d in items if not d['before_ok'] and d['after_ok']],
            lost=[d['index'] for d in items if d['before_ok'] and not d['after_ok']],
            same_moves=sum(d['same_moves'] for d in items),
            first_move_changed_or_added=sum(d['first_different_move'] == 0 for d in items),
            same_timed_event_order=sum(d['same_timed_event_order'] for d in items),
            same_rgb_stream=sum(d['same_rgb_stream'] for d in items),
            matched_openings=len(items),
            render_drift=[d['index'] for d in items if d['changed_pixels']],
            max_channel_delta=max(d['max_channel_delta'] for d in items))
    return dict(after=cue.tally(rows), by_version=changes,
                same_native_shell_moves={k:sum(d[k]['same_moves'] for d in details)
                                         for k in ('before', 'after')},
                same_native_shell_timing={k:sum(d[k]['same_timed_event_order'] for d in details)
                                          for k in ('before', 'after')})


def audit(old, out, worker):
    import numpy as np
    packed = (out/'pairs.jsonl.gz').read_bytes()
    raw = gzip.decompress(packed)
    lines = raw.splitlines(keepends=True)
    check(len(lines) == len(old), 'Incomplete regression')
    names, rows, details, mismatches = [], [], [], []
    path = out/'frames.zip'
    with ZipFile(path) as z, ZipFile(SOURCE/'frames.zip') as archive:
        for i, (line, original) in enumerate(zip(lines, old)):
            wait_for_memory()
            row = json.loads(line)
            name = f'{i:03}/record.json'
            check(set(row) == {'order', *cue.MODES} and row['order'] == list(cue.ordered(i))
                  and encode(row) == line == z.read(name), 'Wrong record or condition order')
            delta = dict(index=i, order=row['order'],
                         before=compare(original['native'], original['shell']),
                         after=compare(row['native'], row['shell']))
            for mode in row['order']:
                ref, trial = original[mode], row[mode]
                check_result(trial, ref)
                images = cue.decode(z, i, mode, trial)
                names.extend(cue.key(i, mode, j) for j in range(len(images)))
                names.append(fresh(i, mode))
                if worker is not None:
                    if not cue.replay(worker, images, trial):
                        mismatches.append([i, mode])
                first = rgb(archive, cue.key(i, mode, 0))
                check(np.array_equal(first, images[0]), 'Reused input differs from source')
                render = rgb(z, fresh(i, mode))
                diff = np.abs(render.astype(np.int16) - first).max(axis=2)
                delta[mode] = dict(index=i, source_row_sha256=ref['row_sha256'],
                                   row_sha256=trial['row_sha256'], before_ok=ref['ok'],
                                   after_ok=trial['ok'], input_sha256=digest(first),
                                   render_sha256=digest(render), changed_pixels=int((diff>0).sum()),
                                   over_one=int((diff>1).sum()), max_channel_delta=int(diff.max()),
                                   **compare(ref, trial))
            names.append(name)
            rows.append(row)
            details.append(delta)
        check(names == z.namelist(), 'Wrong ZIP contents or order')
    check(not mismatches, f'4740 offline replay differences: {mismatches}')
    comparisons = b''.join(map(encode, details))
    result = dict(schema='earbud-cue-regression-v1', primary=False, blind=False,
                  opening='archived', subsequent='live', pairs=len(rows),
                  source_summary_sha256=PIN, script_sha256=digest(Path(__file__).read_bytes()),
                  before_sha256=cue.TARGET, after_sha256=TARGET,
                  rows_sha256=digest(raw), gzip_sha256=digest(packed),
                  frames_sha256=digest(path.read_bytes()), comparisons_sha256=digest(comparisons),
                  standard=group(rows[:64], details[:64]), shifted=group(rows[64:], details[64:]),
                  overall=group(rows, details))
    return result, comparisons


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    commands = cli.add_subparsers(dest='action', required=True)
    run = commands.add_parser('run')
    verify = commands.add_parser('verify')
    for cmd in (run, verify):
        cmd.add_argument('--out', type=Path, required=True)
    verify.add_argument('--pixels', action='store_true')
    verify.add_argument('--expect-summary')
    args = cli.parse_args()
    running, out = args.action == 'run', args.out
    pixels = not running and args.pixels
    old = source(running, pixels)
    print('Validated 128 original pairs and source summary', PIN, flush=True)
    summary = out/'summary.json'
    table = out/'comparisons.jsonl.gz'
    if running:
        out.mkdir(parents=True, exist_ok=False)
        cue.write(out/'pairs.jsonl.gz', compress(collect(old, out/'frames.zip')))
    elif args.expect_summary:
        check(digest(summary.read_bytes()) == args.expect_summary, 'Wrong regression summary')
    replay = nullcontext()
    if pixels:
        from isolated import Worker
        wait_for_memory()
        replay = Worker(POLICY, expected_sha256=TARGET)
    with replay as worker:
        report, raw = audit(old, out, worker)
    if running:
        cue.write(table, compress(raw))
    check(gzip.decompress(table.read_bytes()) == raw, 'Comparison mismatch')
    report['comparisons_gzip_sha256'] = digest(table.read_bytes())
    if running:
        cue.write(summary, encode(report))
    check(summary.read_bytes() == encode(report), 'Regression summary mismatch')
    print('Known-case regression only. No new draw.')
    print(json.dumps(report['overall'], indent=2))
    print('Summary SHA-256', digest(encode(report)))
    if pixels:
        print('Isolated RGB replay matched for both versions.')


if __name__ == '__main__':
    main()
