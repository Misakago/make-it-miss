"""Supplementary physical re-execution of all 10,000 frontier shoves starts.

    python -B tools/five/frontier/pulses.py run --jobs 5
    python -B tools/five/frontier/pulses.py verify [--expect-summary SHA256]

Run only after sealing the third primary archive. Ctrl+C drains active
episodes. Repeat the same run command to resume, optionally with a different
job count. Never overwrites the original evidence or replaces a completed row.
The offline check uses the native Python environment without creating a
renderer or executing a policy. Measurements describe the new runs only.
"""
import argparse
from concurrent.futures import FIRST_COMPLETED, ProcessPoolExecutor, wait
import gzip
import json
import math
import multiprocessing as mp
from multiprocessing.util import Finalize
import os
from pathlib import Path
import signal
import sys
import time

sys.dont_write_bytecode = True
TOOLS = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(TOOLS), str(TOOLS/'repair')]
import layouts
from pulse_audit import CELLS, FIVE, Monitor, Worker, bench, replay, totals
from evaluate import exclusive
from freeze import check, digest, encode, protocol, N
from verify import check_row, compress

WORK = FIVE/'runs/frontier-pulses'
OUT = FIVE/'analysis/pulses'
POLICY = FIVE/'frontier/policy.py'
TARGET = 'a649648f60dbe798e2dccffb011fae6d6759b9b7ce48a0d8210f6f3d2a2dde66'
REG = 'ffd83462b491662b794f3b449ae4663b9c5974090ffae708d661a8420573eb12'
AUDIT = 'a07413bdcef416a9919747378c83a4bd4127c2b3c3e1395f0626795e705e85cc'


def inputs(running):
    root, ids, summary, sha = layouts.inputs('frontier')
    check(digest((POLICY.parent/'registration.json').read_bytes()) == REG and
          summary['policy_sha256'] == TARGET and summary['episodes'] == 50000, 'Wrong draw')
    check(digest((TOOLS/'pulse_audit.py').read_bytes()) == AUDIT, 'Changed monitor')
    if running:
        p = protocol(N)
        p['files']['policy.py'] = TARGET
        p['policy_bytes'] = 4740
        check(encode(p) == (root/'protocol.json').read_bytes(), 'Different native apparatus')
    plan = dict(schema='frontier-pulse-audit-v1', primary=False, registration_sha256=REG,
                policy_sha256=TARGET, primary_summary_sha256=sha, monitor_sha256=AUDIT,
                script_sha256=digest(Path(__file__).read_bytes()), per_cell=N, cells=list(CELLS))
    originals = {}
    for cell in CELLS:
        meta = summary['cells'][cell]
        blob = (root/(cell+'.jsonl.gz')).read_bytes()
        raw = gzip.decompress(blob)
        lines = raw.splitlines(keepends=True)
        check(digest(blob) == meta['gzip_sha256'] and digest(raw) == meta['rows_sha256']
              and len(lines) == len(ids[cell]) == meta['n'] == 5000, 'Source mismatch')
        originals[cell] = []
        for i, line in enumerate(lines):
            row = json.loads(line)
            check(encode(row) == line, 'Noncanonical primary row')
            check_row(row, cell, i, ids[cell][i], TARGET)
            originals[cell].append(row)
        check(sum(r['ok'] for r in originals[cell]) == meta['success'], 'Wrong pass count')
    return plan, originals


def retry(op):
    # A scanner may temporarily hold a closed file on Windows. Only retry
    # the filesystem operation. Never evaluate a trial again on write failure.
    for n in range(40):
        try:
            return op()
        except OSError as e:
            if n == 39 or not (isinstance(e, PermissionError) or getattr(e,'winerror',0) in (32,33)):
                raise
            time.sleep(min(.1*(n+1), 1.))


def existing(path):
    tmp = path.with_suffix(path.suffix+'.writing')
    if not path.exists() and not tmp.exists():
        return None
    check(not (path.exists() and tmp.exists()), f'Conflicting files at {path}')
    return retry((path if path.exists() else tmp).read_bytes)


def preserve(path, data):
    tmp = path.with_suffix(path.suffix+'.writing')
    prior = existing(path)
    if prior is None:
        with retry(lambda:tmp.open('xb')) as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
    else:
        check(prior == data, f'Conflicting bytes at {path}')
    if not path.exists():
        retry(lambda:tmp.rename(path))
    check(retry(path.read_bytes) == data, f'Incomplete write at {path}')


class ObservedWorker(Worker):
    """Retain only a host-side reference. The child pipe stays unchanged."""
    game = None

    def play(self, see, move):
        self.game = see.__self__
        return super().play(see, move)


def normalize(value):
    return json.loads(json.dumps(value, allow_nan=False, default=lambda x:x.item()))


def measure(camera, worker, old):
    worker.game = worker.last = None
    try:
        evidence = replay(camera, worker, old)
    except Exception as exc:
        # Preserve a host failure as a failed re-execution with unavailable
        # measurements. Never infer success or the absence of real contacts.
        empty = digest(b'')
        trace = worker.last or dict(policy_sha256=worker.sha256, views=0, moves=0,
                                    rgb_sha256=empty, action_sha256=empty, trace_sha256=empty)
        error = f'Host {type(exc).__name__}: {exc}'[:180]
        new = dict(task='shoves', shifted=old['shifted'], seed=old['seed'], **trace,
                   seconds=None, penetration_mm=None, arms_hit=None, warnings=None,
                   error=error, ok=False, score={'ok':False})
        evidence = dict(index=old['index'], seed=old['seed'], row_sha256=old['row_sha256'],
                        archived_ok=old['ok'], replay_ok=False, error=error, two_distinct=False,
                        pulses=[], action_sha256=new['action_sha256'], rgb_sha256=new['rgb_sha256'],
                        different_fields=sorted(k for k in new if new[k] != old[k]))
    else:
        g = worker.game
        check(isinstance(g.observer, Monitor), 'Missing registered monitor')
        # replay() already stepped the entire episode. The letters score is
        # a pure read. Retain the fields behind replay's difference list so
        # a later verifier can recover it without trusting a list of labels.
        new = normalize(dict(task=g.task, shifted=g.ood, seed=g.seed, **worker.last,
                             seconds=round(g.d.time-g.start-bench.SETTLE, 4),
                             penetration_mm=round(1000*g.deepest, 4), arms_hit=g.collision,
                             warnings=int(sum(w.number for w in g.d.warning)), score=g.judge.score(),
                             error=evidence['error'], ok=evidence['replay_ok']))
    finally:
        worker.game = None
    new['index'] = old['index']
    new['row_sha256'] = digest(encode(new))
    evidence['fresh'] = new
    evidence['audit_sha256'] = digest(encode(evidence))
    return evidence


def validate_event(p):
    start = p['on_s']
    n = p['forced_steps']
    check(p['letter'] in tuple('JEPA') and type(n) is int and n > 0 and start >= 0
          and p['duration_s'] == round(.002*n,6) and
          (p['off_s'] is None or p['off_s'] == round(start+.002*n,6)), 'Bad pulse interval')
    check(len(p['wrench']) == 6 and p['wrench'][1] < 0 and
          len(p['start_xy_m']) == 2 and 0 <= p['contact_steps_during'] <= n
          and p['contact_steps_after_to_log'] >= 0, 'Bad force or contact count')
    gap = p['clear_before_ms']
    check((gap is None or (gap >= 0 and gap % 2 == 0)) and
          p['touching_before'] is (gap == 0) and type(p['touching_at_start']) is bool and
          (not p['touching_at_start'] or p['contact_steps_during']), 'Bad contact flag')
    log = p['log_s']
    if log is None:
        check(all(p[k] is None for k in ('displacement_mm','logged_mm','credit_s','regrasp_s')),
              'Measurements without log')
    else:
        check(p['off_s'] is not None and log >= p['off_s'] and len(p['log_xy_m']) == 2
              and p['displacement_mm'] == 1000*math.dist(p['start_xy_m'],p['log_xy_m'])
              and all(p[k] is None or p[k] > log for k in ('credit_s','regrasp_s')),
              'Bad logged displacement or lift time')


def checked(raw, cell, old):
    r = json.loads(raw)
    check(raw == encode(r) and r['audit_sha256'] ==
          digest(encode({k:v for k,v in r.items() if k != 'audit_sha256'})), 'Bad audit row')
    new = r['fresh']
    check_row(new, cell, old['index'], old['seed'], old['policy_sha256'])
    check(set(new) == set(old) and all(r[k] == old[k] for k in ('seed','index','row_sha256'))
          and r['archived_ok'] is old['ok'] and r['replay_ok'] is new['ok']
          and all(r[k] == new[k] for k in ('error','action_sha256','rgb_sha256')),
          'Wrong source or replay')
    diff = sorted(k for k in new if k not in ('row_sha256','index') and old[k] != new[k])
    check(r['different_fields'] == diff, 'Bad comparison')
    pulses = r['pulses']
    check(r['two_distinct'] is (len(pulses) == 2 and pulses[0]['letter'] != pulses[1]['letter']),
          'Bad distinct count')
    for p in pulses:
        validate_event(p)
    logged = [[p['letter'],p['on_s'],p['logged_mm'],p['duration_s']]
              for p in pulses if p['log_s'] is not None]
    check(logged == [[a,b,c,e] for a,b,c,d,e in new['score'].get('pushes',[])], 'Judge log mismatch')
    return r


def initialize():
    global CAMERA, WORKER
    signal.signal(signal.SIGINT, signal.SIG_IGN)
    CAMERA = bench.Camera()
    Finalize(None, CAMERA.close, exitpriority=1)
    WORKER = ObservedWorker(POLICY, expected_sha256=TARGET)
    Finalize(None, WORKER.close, exitpriority=2)


def single(cell, old, path):
    raw = encode(measure(CAMERA, WORKER, old))
    preserve(path, raw)
    checked(raw, cell, old)


def path_for(work, cell, i):
    return work/cell/f'{i:04}.json'


def pending(work, originals):
    todo = []
    for cell, rows in originals.items():
        (work/cell).mkdir(exist_ok=True)
        for old in rows:
            path = path_for(work, cell, old['index'])
            data = existing(path)
            if data is None:
                todo.append((cell, old, path))
            else:
                checked(data, cell, old)
                preserve(path, data)
    return todo


def collect(work, originals, jobs):
    check(jobs >= 1, 'Expected positive job count')
    todo = pending(work, originals)
    n = sum(map(len,originals.values()))
    done = start = n-len(todo)
    print('Verified', done, 'of', n, 'prior rows', flush=True)
    if not todo:
        return
    tasks = iter(todo)
    stopping = False
    def drain(*_):
        nonlocal stopping
        stopping = True
    previous = signal.signal(signal.SIGINT, drain)
    clock = time.monotonic()
    try:
        with ProcessPoolExecutor(max_workers=jobs, initializer=initialize,
                                 mp_context=mp.get_context('spawn')) as pool:
            active = set()
            while True:
                while len(active) < jobs and not stopping:
                    job = next(tasks, None)
                    if job is None:
                        break
                    active.add(pool.submit(single,*job))
                if not active:
                    break
                finished, active = wait(active, timeout=.5, return_when=FIRST_COMPLETED)
                for result in finished:
                    result.result()
                    done += 1
                    if done % 100 == 0 or done == n or stopping:
                        rate = (done-start)/(time.monotonic()-clock)
                        print(f'{done}/{n} {rate:.2f} episodes/s', flush=True)
    finally:
        signal.signal(signal.SIGINT, previous)
    if done < n:
        raise SystemExit('Paused after active episodes. Repeat the same run command to resume.')


def statistics(rows):
    events = [p for r in rows for p in r['pulses']]
    return dict(**totals(rows), touching_before=sum(p['touching_before'] for p in events),
                unknown_prior_contact=sum(p['clear_before_ms'] is None for p in events),
                missing_log=sum(p['log_s'] is None for p in events),
                unknown_measurements=sum(r['fresh']['seconds'] is None for r in rows),
                errors=sum(r['error'] is not None for r in rows),
                credit_time_mismatches=sum(p['credit_s'] != p['regrasp_s'] for p in events))


def report(plan, originals, out, work=None, expected=None):
    target = out/'summary.json'
    if expected:
        check(digest(target.read_bytes()) == expected, 'Unexpected audit summary')
    if work:
        out.mkdir(parents=True, exist_ok=True)
    cells, all_rows = {}, []
    for cell, refs in originals.items():
        path = out/(cell+'.jsonl.gz')
        if work:
            raw = b''.join(path_for(work,cell,i).read_bytes() for i in range(len(refs)))
            preserve(path, compress(raw))
        blob = path.read_bytes()
        raw = gzip.decompress(blob)
        lines = raw.splitlines(keepends=True)
        check(len(lines) == len(refs) == plan['per_cell'], 'Incomplete cell')
        rows = [checked(line, cell, ref) for line,ref in zip(lines,refs)]
        cells[cell] = dict(counts=statistics(rows), rows_sha256=digest(raw), gzip_sha256=digest(blob),
                           archived_failures=[r['index'] for r in rows if not r['archived_ok']],
                           replay_failures=[r['index'] for r in rows if not r['replay_ok']],
                           changed_outcomes=[r['index'] for r in rows if r['archived_ok'] != r['replay_ok']])
        all_rows.extend(rows)
    summary = dict(plan=plan, counts=statistics(all_rows), cells=cells,
                   scope='Fresh replay of both entire recovery cells. No primary result changes.',
                   method=['Any arm contact with the target at 2 ms resolution, including zero force.',
                           'XY displacement in mm from first actual applied force to the judge log. '
                           'The earlier placement-to-log measure is logged_mm. Neither isolates causality.',
                           'Regrasp checks two opposing pads above 0.0005 N at 100 Hz for 50 ms '
                           'with centre above 31 mm. Credit is the separate judge flag.',
                           'Failures and differences are retained. Host failures lack pulse measurements.'])
    raw = encode(summary)
    if work:
        preserve(target, raw)
    check(target.read_bytes() == raw, 'Inconsistent pulse summary')
    print(json.dumps(summary['counts'], indent=2))
    print('Summary SHA-256', digest(raw))
    return summary


def main():
    cli = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    cmd = cli.add_subparsers(dest='action', required=True)
    run = cmd.add_parser('run')
    run.add_argument('--jobs', type=int, default=5)
    run.add_argument('--work', type=Path, default=WORK)
    verify = cmd.add_parser('verify')
    verify.add_argument('--expect-summary')
    for sub in (run, verify):
        sub.add_argument('--out', type=Path, default=OUT)
    args = cli.parse_args()
    plan, originals = inputs(args.action == 'run')
    if args.action == 'verify':
        report(plan, originals, args.out, expected=args.expect_summary)
        return
    args.work.mkdir(parents=True, exist_ok=True)
    with exclusive(args.work):
        preserve(args.work/'plan.json', encode(plan))
        collect(args.work, originals, args.jobs)
        report(plan, originals, args.out, work=args.work)


if __name__ == '__main__':
    main()
