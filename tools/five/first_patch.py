"""Post hoc, paired replay of the first two historical controllers.

    python -B tools/five/first_patch.py --primary five/evidence/primary --json first-patch.json

Requires the complete sealed primary archive and native evaluation environment.
No network access. No scoring changes. No retraining, resampling or exclusions.
"""
import argparse
import gzip
from hashlib import sha256
import json
import math
import os
from pathlib import Path
import struct
import sys

sys.dont_write_bytecode = True
os.environ.update(OPENBLAS_NUM_THREADS='1', MKL_NUM_THREADS='1', OMP_NUM_THREADS='1')
FIVE = Path(__file__).resolve().parents[2]/'five'
sys.path.insert(0, str(FIVE))
import mujoco as mj
import numpy as np
import bench
from freeze import check, digest, encode, load
from isolated import Worker
import verify

HISTORY = FIVE/'history'
CELLS = ('shoves-standard', 'shoves-ood')
LOGS = ('0a268747bb1c27454817dd1d6ff4925f5761aa79fffd03d398e8dc73f960ae66',
        '5c85ef50b4fa61c5553942df609f7dbb40ffbbd2867e3e17182ee8abc642eabd')
COMMAND = struct.Struct('<B7d')


def history():
    raw = (HISTORY/'index.json').read_bytes()
    versions = json.loads(raw)[:2]
    check([v['source'] for v in versions] == ['01_once.py', '02_rescan.py'], 'Unexpected history')
    groups = []
    for v, sha in zip(versions, LOGS):
        source = (HISTORY/v['source']).read_bytes()
        blob = (HISTORY/v['log']).read_bytes()
        check(digest(source) == v['sha256'] and len(source) == v['bytes'] and digest(blob) == sha,
              'Historical source or log mismatch')
        v['gzip_sha256'] = sha
        rows, totals = {}, {}
        for line in gzip.decompress(blob).splitlines():
            row = json.loads(line)
            check(row['policy_sha256'] == v['sha256'] and type(row['ok']) is bool and
                  type(row['shifted']) is bool and type(row['seed']) is int, 'Invalid development row')
            cell = row['task'] + ('-ood' if row['shifted'] else '-standard')
            counts = totals.setdefault(cell, [0, 0])
            counts[0] += row['ok']
            counts[1] += 1
            if cell in CELLS:
                key = cell, row['seed']
                check(key not in rows, 'Duplicate historical input')
                rows[key] = row
        check(totals == v['passed_total'] and set(rows) == {(c, i) for c in CELLS for i in range(16)},
              'Incomplete historical layout pairing or wrong totals')
        groups.append(rows)
    pairs = []
    for cell, seed in groups[0]:
        a, b = (g[cell, seed] for g in groups)
        pairs.append(dict(cell=cell, seed=seed, once=a, rescan=b,
                          logged_pushes_equal=a['score']['pushes'] == b['score']['pushes']))
    return digest(raw), versions, pairs


def transfer(primary):
    # Recheck all compressed rows, the public draw, runtime and frozen apparatus.
    check(not primary.resolve().is_relative_to(FIVE/'runs'), 'Use the completed evidence archive')
    plan, draw, seeds = load(primary, running=True)
    check(not plan['pilot'] and draw['source'] == 'drand', 'Expected full registered draw')
    summary = verify.report(primary)
    layouts = []
    for cell in CELLS:
        raw = gzip.decompress((primary/(cell+'.jsonl.gz')).read_bytes())
        check(digest(raw) == summary['cells'][cell]['rows_sha256'], 'Archive changed')
        for i, line in enumerate(raw.splitlines()[:64]):
            row = json.loads(line)
            verify.check_row(row, cell, i, seeds[cell][i], summary['policy_sha256'])
            layouts.append(dict(cell=cell, seed=row['seed'], index=i,
                                primary_row_sha256=row['row_sha256']))
    check(len(set(r['seed'] for r in layouts)) == 128, 'Invalid transfer sample')
    return digest(encode(summary)), layouts


def state(m, d, judge):
    """Compare the compiled model, integration state, rendered poses and pending shoves."""
    model = np.zeros(mj.mj_sizeModel(m), np.uint8)
    mj.mj_saveModel(m, buffer=model)
    mask = mj.mjtState.mjSTATE_INTEGRATION
    values = np.empty(mj.mj_stateSize(m, mask))
    mj.mj_getState(m, d, values, mask)
    pending = [(delay, acc.tolist(), offset) for delay, acc, offset in judge.pending]
    fields = (model, values, d.geom_xpos, d.geom_xmat, d.cam_xpos, d.cam_xmat,
              d.light_xpos, d.light_xdir, m.vis.headlight.ambient)
    return digest(b''.join(a.tobytes() for a in fields) + encode(pending))


def photograph(layout, camera):
    m, d, judge = bench.world('shoves', layout['cell'] == CELLS[1], layout['seed'])
    check(abs(d.time-.12) < 1e-10, 'Invalid opening time')
    key = state(m, d, judge)
    frame = camera(m, d).copy()
    frame.flags.writeable = False
    return key, digest(frame), frame


class Trial(bench.Experiment):
    def __init__(self, layout, camera, shot):
        super().__init__('shoves', layout['cell'] == CELLS[1], layout['seed'], camera)
        self.shot = shot
        self.initial = self.photo = self.at32 = self.trace32 = None
        self.commands, self.pulses, self.view_after_moves = [], [], []
        self.trace = sha256()
        self.steps = 0
        self.dt = self.m.opt.timestep
        self.bodies = [(s, self.m.body(s).id) for s in 'JEPA']

    def see(self):
        if self.photo is None:
            self.initial = state(self.m, self.d, self.judge)
            frame = self.shot.copy()
            self.shot = None
            self.photo = digest(frame)
        else:
            frame = super().see()
        self.view_after_moves.append(len(self.commands))
        self.trace.update(b'S' + struct.pack('<II', *frame.shape[:2]))
        self.trace.update(frame)
        return frame

    def move(self, *args):
        self.commands.append(COMMAND.pack(*args))
        self.trace.update(b'M' + self.commands[-1])
        super().move(*args)
        if len(self.commands) == 32:
            self.trace32 = self.trace.hexdigest()
            self.at32 = state(self.m, self.d, self.judge)

    def guard(self):
        super().guard()
        # The post-step guard sees the wrench used by this 2 ms step, before
        # the next judge tick. implicitfast's xpos is the pre-step position.
        k = self.steps
        self.steps += 1
        if not self.d.xfrc_applied.any():
            return
        for letter, b in self.bodies:
            w = self.d.xfrc_applied[b]
            if not w.any():
                continue
            force = w.tolist()
            p = self.pulses[-1] if self.pulses else None
            if not p or p['end'] != k or p['letter'] != letter or p['wrench'] != force:
                p = dict(letter=letter, start=k, wrench=force, on_s=round(k*self.dt, 6),
                         xy_m=self.d.xpos[b, :2].tolist(), displacement_mm=None)
                self.pulses.append(p)
            p.update(end=k+1, off_s=round((k+1)*self.dt, 6))

    def tick(self):
        n = len(self.judge.log)
        super().tick()
        if len(self.judge.log) > n:
            name = self.judge.log[n][0]
            b = self.m.body(name).id
            addr = self.m.jnt_qposadr[self.m.body_jntadr[b]]
            xy = self.d.qpos[addr:addr+2].tolist()
            for p in self.pulses:
                if p['letter'] == name and p['displacement_mm'] is None:
                    p.update(log_s=round(self.steps*self.dt, 6), log_xy_m=xy,
                             displacement_mm=1000*math.dist(p['xy_m'], xy))

    def measure(self, worker):
        row = self.run(worker)
        raw = b''.join(self.commands)
        row.update(state_sha256=self.initial, opening_sha256=self.photo, pulses=self.pulses,
                   state32_sha256=self.at32, trace32_sha256=self.trace32,
                   view_after_moves=self.view_after_moves,
                   trace_verified=self.trace.hexdigest() == row['trace_sha256'],
                   first32_sha256=digest(raw[:32*COMMAND.size]) if row['moves'] >= 32 else None,
                   commands_verified=len(self.commands) == row['moves'] and digest(raw) == row['action_sha256'])
        return row, raw


def compare(layout, shot, once, rescan):
    key, photo, _ = shot
    a, x = once
    b, y = rescan
    p, q = a['pulses'], b['pulses']
    def fields(events, *names):
        return [[e[k] for k in names] for e in events]
    flags = dict(
        same_state=key == a['state_sha256'] == b['state_sha256'],
        same_opening=photo == a['opening_sha256'] == b['opening_sha256'],
        move_prefix_equal=a['commands_verified'] and b['commands_verified'] and
                          a['moves'] == 32 and b['moves'] >= 32 and y.startswith(x),
        trace_prefix_equal=a['trace_verified'] and b['trace_verified'] and
                           a['trace_sha256'] == a['trace32_sha256'] == b['trace32_sha256'],
        same_state_after_32=a['state32_sha256'] is not None and a['state32_sha256'] == b['state32_sha256'],
        rescan_after_prefix=a['view_after_moves'] == [0] and b['views'] > 1 and
                            b['view_after_moves'][0] == 0 and b['view_after_moves'][1] >= 32,
        two_distinct_pushes=all(len(t) == 2 and t[0]['letter'] != t[1]['letter'] for t in (p, q)),
        same_letters=fields(p, 'letter') == fields(q, 'letter'),
        same_times=fields(p, 'start', 'end') == fields(q, 'start', 'end'),
        same_wrenches=fields(p, 'wrench') == fields(q, 'wrench'),
        same_displacements=all(e['displacement_mm'] is not None for e in p+q) and
                           fields(p, 'displacement_mm') == fields(q, 'displacement_mm'),
        same_pushes=p == q and a['score']['pushes'] == b['score']['pushes'])
    return dict(**layout, state_sha256=key, opening_sha256=photo, once=a, rescan=b,
                checks=flags, all_checks=all(flags.values()))


def replay(layouts, versions, camera):
    # Bound the photo cache and keep at most one isolated child alive.
    rows = []
    for start in range(0, len(layouts), 16):
        batch = layouts[start:start+16]
        shots = [photograph(layout, camera) for layout in batch]
        results = []
        for version in versions:
            with Worker(HISTORY/version['source'], expected_sha256=version['sha256']) as worker:
                results.append([Trial(layout, camera, shot[2]).measure(worker)
                                for layout, shot in zip(batch, shots, strict=True)])
        rows.extend(compare(*args) for args in zip(batch, shots, *results, strict=True))
        print('Paired layouts:', len(rows), '/', len(layouts), flush=True)
    return rows


def summarize(rows):
    for r in rows:
        a, b = r['once']['ok'], r['rescan']['ok']
        r.update(corrected=not a and b, lost=a and not b)
    def counts(group):
        out = dict(n=len(group), once=sum(r['once']['ok'] for r in group),
                   rescan=sum(r['rescan']['ok'] for r in group),
                   corrected=sum(r['corrected'] for r in group), lost=sum(r['lost'] for r in group))
        if 'checks' in group[0]:
            out.update(all_checks=sum(r['all_checks'] for r in group),
                       checks={k: sum(r['checks'][k] for r in group) for k in group[0]['checks']})
        else:
            out.update(logged_pushes_equal=sum(r['logged_pushes_equal'] for r in group))
        return out
    return dict(counts=counts(rows), cells={c: counts([r for r in rows if r['cell'] == c])
                                          for c in CELLS if any(r['cell'] == c for r in rows)}, rows=rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--primary', type=Path, default=FIVE/'evidence'/'primary')
    parser.add_argument('--json', type=Path, required=True, help='New report path')
    args = parser.parse_args()
    check(not args.json.exists() and args.json.parent.is_dir(), 'Specify a new file in an existing directory')
    index, versions, original = history()
    primary, extra = transfer(args.primary)
    dev = [dict(cell=r['cell'], seed=r['seed']) for r in original]
    camera = bench.Camera()
    try:
        rows = replay(dev + extra, versions, camera)
    finally:
        camera.close()
    result = dict(schema='five-first-patch-v1', primary=False, source_sha256=digest(Path(__file__).read_bytes()),
                  history_index_sha256=index, versions=versions, primary_summary_sha256=primary,
                  method=[
                      'Post hoc shoves comparison. No effect on primary scores. All failures and mismatches retained.',
                      'Historical logs are development data on an earlier rig. Only rounded push logs can be '
                      'compared there. Standard and OOD reuse development IDs 0..15, so these are related layouts.',
                      'Frozen rig: repeat the development layouts and reuse primary indices 0..63 per shoves cell. '
                      'These are additional tests for the two snapshots, not a new independent holdout.',
                      'One RGB capture per layout, copied on each controller’s first request. All later images live. '
                      'Compare 32 complete little-endian B7d commands byte for byte, plus the interleaved '
                      'image/action digest and physical state immediately after move 32, before settling.',
                      'Actual applied wrench [N, N, N, Nm, Nm, Nm] over [start, end) steps, relative to control '
                      'onset. Displacement from force onset to judge log uses unrounded XY positions. '
                      'The judge also reports a rounded distance from the earlier deposit trigger.',
                      'This compares entire program revisions, including extra motion and time, not vision alone.'],
                  historical=summarize(original), retest=summarize(rows[:len(dev)]),
                  transfer=summarize(rows[len(dev):]))
    with args.json.open('xb') as out:
        out.write(encode(result))
    for name in ('historical', 'retest', 'transfer'):
        print(name, json.dumps(result[name]['counts']))


if __name__ == '__main__':
    main()
