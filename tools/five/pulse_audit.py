"""Post hoc physical audit of a fixed systematic sample, separate from scoring.

    python -B tools/five/pulse_audit.py --primary five/evidence/primary --step 50 --json pulses.json

Run from the repository root in the native evaluation environment. Reproduce
indices 0, step, ... in both shoves archives exactly once. No filtering on
outcome. Measurements describe these fresh simulations, not missing data
recovered from the old hashes. No additional physics steps or forward calls.
"""
import argparse
import gzip
import json
import math
from pathlib import Path
import sys

sys.dont_write_bytecode = True
FIVE = Path(__file__).resolve().parents[2] / 'five'
sys.path.insert(0, str(FIVE))
import numpy as np
import bench
from freeze import check, digest, encode, load
from isolated import Worker
from verify import check_row

CELLS = ('shoves-standard', 'shoves-ood')
WORD = 'JEPA'


class Watched(bench.Experiment):
    def guard(self):
        super().guard()
        self.observer.step(self.d)


class Monitor:
    def bind(self, game):
        m = game.m
        self.judge = game.judge
        self.dt = m.opt.timestep
        self.k = 0
        self.ids = {name: m.body(name).id for name in WORD}
        self.xyz = {s: m.jnt_qposadr[m.body_jntadr[b]] for s, b in self.ids.items()}
        self.pads = [m.geom(f'arm0_{i}pad').id for i in (0, 1)]
        self.hits = {s: [] for s in WORD}
        # Count any reported contact, even zero-force contact, on either wrist,
        # palm, link or pad. Map both contact orderings to the same target.
        arms = [i for i in range(m.ngeom) if m.body(m.geom_bodyid[i]).name.startswith('arm')]
        self.pair = np.zeros((m.ngeom, m.ngeom), np.uint8)
        for code, b in enumerate(self.ids.values(), 1):
            for g in np.flatnonzero(m.geom_bodyid == b):
                self.pair[g, arms] = self.pair[arms, g] = code
        self.events = []
        self.logs = 0

    def step(self, d):
        # At this post-step guard the implicitfast contact list and xpos are
        # from the beginning of step k. The judge has not changed xfrc yet.
        k = self.k
        contacts = self.pair[d.contact.geom1, d.contact.geom2]
        if contacts.any():
            for code in set(contacts):
                if code:
                    self.hits[WORD[code-1]].append(k)
        if d.xfrc_applied.any():
            for name, b in self.ids.items():
                force = d.xfrc_applied[b]
                if not force.any():
                    continue
                if not self.events or self.events[-1]['end'] != k or self.events[-1]['letter'] != name:
                    self.events.append(dict(letter=name, start=k, wrench=force.tolist(),
                                            start_xy_m=d.xpos[b, :2].tolist(),
                                            log_s=None, displacement_mm=None, logged_mm=None,
                                            regrasp_s=None, credit_s=None, held=None))
                self.events[-1]['end'] = k+1
        self.k += 1

    def __call__(self, m, d):
        # Observer runs immediately after the unmodified 100 Hz judge.
        t = round(self.k*self.dt, 6)
        if len(self.judge.log) > self.logs:
            name, _, mm, _, _ = self.judge.log[self.logs]
            self.logs += 1
            # Free-joint translation gives the current position at log time.
            a = self.xyz[name]
            end = d.qpos[a:a+2].tolist()
            for p in self.events:
                if p['letter'] == name and p['log_s'] is None:
                    p.update(log_s=t, log_xy_m=end, logged_mm=mm,
                             displacement_mm=1000*math.dist(p['start_xy_m'], end))
                    break
        for p in self.events:
            if p['log_s'] is None or t <= p['log_s']:
                continue
            name = p['letter']
            if p['credit_s'] is None and WORD.index(name) in self.judge.lifted:
                p['credit_s'] = t
            if p['regrasp_s'] is not None:
                continue
            # Independently find both opposing upper pads on this same letter.
            b = self.ids[name]
            pads = set()
            if d.xpos[b, 2] > .031:
                for c in d.contact:
                    if c.dist > 0 or c.efc_address < 0 or d.efc_force[c.efc_address] <= .0005:
                        continue
                    a, z = c.geom1, c.geom2
                    if m.geom_bodyid[a] == b:
                        pads.add(z)
                    if m.geom_bodyid[z] == b:
                        pads.add(a)
            if not pads.issuperset(self.pads):
                p['held'] = None
            elif p['held'] is None:
                p['held'] = self.k
            elif (self.k-p['held'])*self.dt >= .05-1e-9:
                p['regrasp_s'] = t

    def finish(self):
        pulses = []
        for event in self.events:
            p = event.copy()
            start, end = p.pop('start'), p.pop('end')
            p.pop('held')
            hits = self.hits[p['letter']]
            last = max((k for k in hits if k < start), default=None)
            until = round(p['log_s']/self.dt) if p['log_s'] is not None else self.k
            p.update(on_s=round(start*self.dt, 6), off_s=round(end*self.dt, 6) if end < self.k else None,
                     duration_s=round((end-start)*self.dt, 6), forced_steps=end-start,
                     clear_before_ms=None if last is None else round((start-last-1)*self.dt*1000, 6),
                     touching_before=last == start-1, touching_at_start=start in hits,
                     contact_steps_during=sum(start <= k < end for k in hits),
                     contact_steps_after_to_log=sum(end <= k < until for k in hits))
            pulses.append(p)
        return pulses


def replay(camera, worker, old):
    watch = Monitor()
    game = Watched('shoves', old['shifted'], old['seed'], camera, observer=watch)
    watch.bind(game)
    new = game.run(worker)
    pulses = watch.finish()
    return dict(index=old['index'], seed=old['seed'], row_sha256=old['row_sha256'],
                archived_ok=old['ok'], replay_ok=new['ok'], error=new['error'],
                action_sha256=new['action_sha256'], rgb_sha256=new['rgb_sha256'],
                different_fields=sorted(key for key in new if old[key] != new[key]),
                two_distinct=len(pulses) == 2 and pulses[0]['letter'] != pulses[1]['letter'],
                pulses=pulses)


def totals(rows):
    events = [p for r in rows for p in r['pulses']]
    def minimum(key):
        return min((p[key] for p in events if p[key] is not None), default=None)
    return dict(episodes=len(rows), archived_passes=sum(r['archived_ok'] for r in rows),
                replay_passes=sum(r['replay_ok'] for r in rows),
                matches={k: sum(k not in r['different_fields'] for r in rows)
                         for k in ('ok', 'score', 'action_sha256', 'rgb_sha256', 'trace_sha256')},
                two_distinct=sum(r['two_distinct'] for r in rows), pulses=len(events),
                released_before=sum((p['clear_before_ms'] or 0) > 0 for p in events),
                min_clear_before_ms=minimum('clear_before_ms'),
                touching_at_start=sum(p['touching_at_start'] for p in events),
                touching_during=sum(p['contact_steps_during'] > 0 for p in events),
                touching_after_to_log=sum(p['contact_steps_after_to_log'] > 0 for p in events),
                full_40ms=sum(p['duration_s'] == .04 and p['off_s'] is not None for p in events),
                moved_20mm=sum((p['displacement_mm'] or 0) >= 20 for p in events),
                min_displacement_mm=minimum('displacement_mm'),
                regrasped=sum(p['regrasp_s'] is not None for p in events),
                regained_credit=sum(p['credit_s'] is not None for p in events))


def sample(primary, step):
    plan, draw, seeds = load(primary, running=True)
    check(not plan['pilot'] and draw['source'] == 'drand', 'Expected completed registered primary')
    raw = (primary/'summary.json').read_bytes()
    summary = json.loads(raw)
    policy = plan['files']['policy.py']
    check(summary['policy_sha256'] == policy and summary['protocol_sha256'] == draw['protocol_sha256']
          and summary['seed_sha256'] == digest((primary/'seed.json').read_bytes()), 'Summary mismatch')
    selected = {}
    for cell in CELLS:
        blob = (primary/(cell+'.jsonl.gz')).read_bytes()
        data = gzip.decompress(blob)
        spec = summary['cells'][cell]
        lines = data.splitlines(keepends=True)
        check(digest(blob) == spec['gzip_sha256'] and digest(data) == spec['rows_sha256']
              and len(lines) == len(seeds[cell]) == spec['n'], 'Archive mismatch: ' + cell)
        selected[cell] = []
        for i in range(0, len(lines), step):
            row = json.loads(lines[i])
            check(encode(row) == lines[i], 'Noncanonical row')
            check_row(row, cell, i, seeds[cell][i], policy)
            selected[cell].append(row)
    return selected, policy, digest(raw)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--primary', type=Path, default=FIVE/'evidence'/'primary')
    parser.add_argument('--step', type=int, default=50)
    parser.add_argument('--json', type=Path, required=True, help='New output file')
    args = parser.parse_args()
    check(args.step > 0 and not args.json.exists(), 'Use a positive stride and a new file')
    selected, policy, summary = sample(args.primary, args.step)
    cells = {}
    camera = bench.Camera()
    try:
        with Worker(FIVE/'policy.py', expected_sha256=policy) as worker:
            for cell, records in selected.items():
                rows = []
                for old in records:
                    rows.append(replay(camera, worker, old))
                    if len(rows) % 10 == 0:
                        print(cell, len(rows), '/', len(records), flush=True)
                cells[cell] = dict(counts=totals(rows), rows=rows)
    finally:
        camera.close()
    counts = totals([r for cell in cells.values() for r in cell['rows']])
    result = dict(scope='Post hoc systematic replay. No change to primary scores. No inference to unsampled trials.',
                  index_start=0, step=args.step, policy_sha256=policy, primary_summary_sha256=summary,
                  method=[
                      'All contacts with either arm, including zero-force contacts, sampled every 2 ms. '
                      'Clear time counts full steps after last contact and before first force. Null if no prior contact.',
                      'Wrench in N and N m. Pulse spans consecutive nonzero steps [on, off). '
                      'Displacement is XY distance from actual force onset to the judge log tick, without rounding. '
                      'The judge logs a rounded distance from an earlier trigger. No force-only causal claim.',
                      'Regrasp is the first 100 Hz observation confirming 50 ms with both upper pads above '
                      '0.0005 N on the target and its center above 31 mm after logging. Credit is the judge flag.',
                      'Match counts compare fresh runs with stored records. All counts include failed runs.'],
                  counts=counts, cells=cells)
    with args.json.open('xb') as f:
        f.write(encode(result))
    print(json.dumps(counts, indent=2))


if __name__ == '__main__':
    main()
