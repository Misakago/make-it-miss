"""End-to-end physics checks on development seed 1, never a scored draw.

Run with python -B test_physics.py next to bench.py. The five positive
episodes use the normal isolated worker. Negatives replay recorded commands
in fresh worlds without a camera. Only the arm servo and the benchmark's
own disturbances can affect the objects. No object state is assigned here.
"""
from __future__ import annotations

from hashlib import sha256
from typing import NamedTuple
import unittest

import numpy as np

from bench import Camera, Experiment, TASKS, ROOT
from isolated import Worker


class Move(NamedTuple):
    t: float
    arm: int
    x: float
    y: float
    z: float
    yaw: float
    gap: float
    seconds: float
    roll: float


class OpenLoop:
    """Only used for negative controls, never as an alternative policy."""
    last = {}

    def __init__(self, actions):
        self.actions = actions

    def play(self, see, move):
        for action in self.actions:
            move(*action[1:])


class PhysicsTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rows, cls.moves, cls.views, cls.images = {}, {}, {}, {}
        cls.motion = []
        camera = Camera()
        try:
            with Worker(ROOT/'policy.py') as worker:
                for task in TASKS:
                    ex = Experiment(task, False, 1, camera, capture=True)
                    if task == 'shoves':
                        ids = [ex.m.body(name).id for name in 'JEPA']
                        def observe(m, d):
                            cls.motion.append((round(d.time-ex.start, 6),
                                               d.xpos[ids, :2].copy(),
                                               d.xfrc_applied[ids, :2].copy()))
                        ex.observer = observe
                    row = ex.run(worker)
                    cls.rows[task] = row
                    cls.moves[task] = [Move(*a) for a in ex.actions]
                    cls.views[task] = ex.views
                    cls.images[task] = [sha256(frame).digest() for frame in ex.images]
                    if row['error'] is None:
                        # Fresh policy state, identical images, identical action hashes.
                        worker.verify(ex.images, row)
        finally:
            camera.close()

    def clean(self, row):
        self.assertIsNone(row['error'], row)
        self.assertEqual(row['warnings'], 0, row)
        self.assertLessEqual(row['penetration_mm'], 2, row)
        self.assertFalse(row['arms_hit'], row)

    def reject(self, task, actions):
        trial = Experiment(task, False, 1, None)
        row = trial.run(OpenLoop(actions))
        self.clean(row)  # A bad command, timeout or collision is not the intended failure.
        self.assertFalse(row['ok'], row)
        self.assertFalse(row['score']['ok'], row)
        return row['score']

    def test_isolated_positive_controls(self):
        for task in TASKS:
            with self.subTest(task=task):
                row = self.rows[task]
                self.clean(row)
                self.assertTrue(row['ok'] and row['score']['ok'], row)
                self.assertEqual(row['moves'], len(self.moves[task]))
                self.assertEqual(row['views'], len(self.images[task]))
                self.assertGreater(row['views'], 0)
        cube = self.rows['cube']['score']
        self.assertGreaterEqual(cube['gripped_deg'], 70)
        self.assertAlmostEqual(cube['face_deg'], 90, delta=3)
        self.assertGreaterEqual(cube['settled_s'], .2)
        pens = self.rows['pens']['score']
        for name in ('red', 'blue'):
            self.assertTrue(pens[name+'_lifted'] and pens[name+'_inside'])
            self.assertLess(pens[name+'_deg'], 15)
        self.assertGreaterEqual(pens['settled_s'], .3)
        buds = self.rows['earbuds']['score']
        self.assertTrue(buds['bothSeated'] and buds['lidContact'] and buds['legal'])
        self.assertGreaterEqual(buds['stableS'], .35)
        for task in ('letters', 'shoves'):
            score = self.rows[task]['score']
            self.assertEqual(score['lifted'], 'JEPA')
            self.assertLessEqual(max(score['error_mm']), 5)
            self.assertGreaterEqual(score['quiet_s'], .2)

    def test_no_actions(self):
        for task in TASKS:
            with self.subTest(task=task):
                self.reject(task, [])

    def test_cube_without_lower_hand(self):
        actions = [a for a in self.moves['cube'] if a.arm == 0]
        score = self.reject('cube', actions)
        self.assertEqual(score['gripped_deg'], 0)

    def test_cube_reverse_turn(self):
        # Exchange the two recorded yaw targets for the top hand only.
        actions = self.moves['cube']
        first, last = dict.fromkeys(a.yaw for a in actions if a.arm == 0)
        exchange = {first:last, last:first}
        reverse = [a if a.arm else a._replace(yaw=exchange[a.yaw]) for a in actions]
        score = self.reject('cube', reverse)
        self.assertLess(score['gripped_deg'], -70)
        self.assertAlmostEqual(score['face_deg'], -90, delta=3)

    def test_cube_must_be_released(self):
        # The correct turn is complete. Omit the lower hand's release and retreat.
        actions = self.moves['cube']
        last_top = max(i for i,a in enumerate(actions) if a.arm == 0)
        score = self.reject('cube', actions[:last_top+1])
        self.assertAlmostEqual(score['face_deg'], 90, delta=3)
        self.assertGreaterEqual(score['gripped_deg'], 70)
        self.assertEqual(score['settled_s'], 0)

    def test_one_marker_does_not_count(self):
        # The second photo is taken after depositing the first marker.
        t = self.views['pens'][1]
        score = self.reject('pens', [a for a in self.moves['pens'] if a.t < t])
        self.assertEqual(sum(score[n+'_inside'] for n in ('red','blue')), 1)
        self.assertEqual(sum(score[n+'_lifted'] for n in ('red','blue')), 1)

    def test_buds_seated_but_lid_open(self):
        t = self.views['earbuds'][-1]
        score = self.reject('earbuds', [a for a in self.moves['earbuds'] if a.t < t])
        self.assertTrue(score['bothSeated'] and score['legal'])
        self.assertFalse(score['lidContact'])
        self.assertGreater(score['lidDeg'], 80)

    def test_matching_prefix_and_actual_shoves(self):
        pushes = self.rows['shoves']['score']['pushes']
        self.assertEqual(len(pushes), 2)
        self.assertEqual(len({event[0] for event in pushes}), 2)
        first = pushes[0][1]
        prefix = [t for t in self.views['shoves'] if t < first]
        self.assertTrue(prefix)
        self.assertEqual(prefix, [t for t in self.views['letters'] if t < first])
        self.assertEqual(self.images['letters'][:len(prefix)], self.images['shoves'][:len(prefix)])
        self.assertNotEqual(self.images['letters'][len(prefix)], self.images['shoves'][len(prefix)])
        self.assertEqual([a for a in self.moves['letters'] if a.t < first],
                         [a for a in self.moves['shoves'] if a.t < first])
        # Verify the physical displacement independently of the judge's log.
        for name,t,mm,_,duration in pushes:
            i = 'JEPA'.index(name)
            on = [(s,p[i]) for s,p,f in self.motion if np.any(f[i])]
            self.assertAlmostEqual(on[0][0], t, delta=.001)
            self.assertGreater(duration, 0)
            origin = on[0][1]
            delta = max(np.linalg.norm(p[i]-origin) for s,p,_ in self.motion if t <= s <= t+.25)
            self.assertGreaterEqual(delta, .020)
            self.assertGreaterEqual(mm, 20)
            self.assertTrue(any(s > t+duration for s in self.views['shoves']))

    def test_nominal_commands_without_fresh_images(self):
        # Replay the entire successful unperturbed trajectory, not a timeout.
        score = self.reject('shoves', self.moves['letters'])
        self.assertTrue(score['pushes'])
        self.assertGreater(max(score['error_mm']), 5)

    def test_table_contact_overrides_an_otherwise_valid_score(self):
        # Replay the completed turn. At the retracted position give the taller
        # rear jaw the low grasp height recorded for the smaller marker jaw.
        actions = self.moves['cube']
        low = min(a.z for a in self.moves['pens'])
        touch = actions[-1]._replace(z=low)
        ex = Experiment('cube', False, 1, None)
        table = ex.m.geom('table').id
        rear = ex.m.body('arm1').id
        touched = set()
        def observe(m, d):
            for a,b in d.contact.geom:
                if a == table or b == table:
                    touched.add(m.geom_bodyid[b if a == table else a])
        ex.observer = observe
        row = ex.run(OpenLoop([*actions, touch]))
        self.assertIsNone(row['error'])
        self.assertIn(rear, touched)
        self.assertTrue(row['score']['ok'], row)
        self.assertTrue(row['arms_hit'], row)
        self.assertLess(row['penetration_mm'], 2, row)
        self.assertFalse(row['ok'], row)


if __name__ == '__main__':
    unittest.main()
