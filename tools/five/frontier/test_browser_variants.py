"""Run with python -B tools/five/frontier/test_browser_variants.py.

Use the native MuJoCo model and the public development replays. Exercise the
Python side of the Web bridge without a browser, a renderer or an evaluation.
"""
import json
import math
from pathlib import Path
import sys
import unittest

import mujoco as mj
import numpy as np

ROOT = Path(__file__).resolve().parents[3]
TOOLS = ROOT / 'tools/five'
EXAMPLES = ROOT / 'public/five'
sys.path[:0] = list(map(str, (ROOT/'src/five/live', ROOT/'five', TOOLS, TOOLS/'repair')))
import adapter
import bench
import cue
import poses
import transfer


def settled(xml):
    model = mj.MjModel.from_xml_string(xml)
    data = mj.MjData(model)
    mj.mj_step(model, data, nstep=round(.12 / model.opt.timestep))
    mj.mj_forward(model, data)
    return model, data


def metadata(m):
    # Same flat model arrays and names as live/measure.ts.
    payload = {key: getattr(m, key).ravel().tolist() for key in (
        'geom_bodyid', 'geom_size', 'body_mass', 'jnt_qposadr', 'jnt_dofadr', 'qpos0')}
    return json.dumps(dict(payload, nv=m.nv, bodies=[m.body(i).name for i in range(m.nbody)],
                           geoms=[m.geom(i).name for i in range(m.ngeom)],
                           joints=[m.joint(i).name for i in range(m.njnt)]))


def state(d):
    contacts = [(c.geom1, c.geom2, c.dist, 0 if c.efc_address < 0 else d.efc_force[c.efc_address])
                for c in d.contact]
    return np.concatenate(([d.time], d.qpos, d.qvel, d.xpos.ravel(), d.xmat.ravel(),
                           np.asarray(contacts).ravel()))


def schedule(judge):
    return [[delay, *acc, offset] for delay, acc, offset in judge.pending]


class BrowserVariants(unittest.TestCase):
    def test_reject_mismatched_tasks(self):
        for task in bench.TASKS:
            for challenge in ('wide', 'shell', 'aim:45,-60', 'unknown', '', False, ['wide']):
                if (task, challenge) in (('shoves', 'wide'), ('earbuds', 'shell'),
                                          ('shoves', 'aim:45,-60')):
                    continue
                with self.subTest(task=task, challenge=challenge), self.assertRaises(ValueError):
                    adapter.setup(task, False, 0, challenge)
                self.assertIsNone(adapter._scene)
                self.assertIsNone(adapter._judge)

    def test_reject_invalid_angles(self):
        for challenge in (
            'aim:', 'aim:1', 'aim:1,', 'aim:,0', 'aim:0,1,2', 'AIM:1,2',
            ' aim:1,2', 'aim: 1,2', 'aim:1, 2', 'aim:1,2\n', 'aim:1,2 ',
            'aim:+1,2', 'aim:1,+2', 'aim:-0,2', 'aim:0,-0', 'aim:01,-2',
            'aim:0,00', 'aim:-01,0', 'aim:1,-02', 'aim:0.0,0', 'aim:1,1e1',
            'aim:0,１', 'aim:١,0', 'aim:1,−2', 'aim:-61,0', 'aim:0,61',
            'aim:61,-61', 'aim:-100,0', b'aim:0,0', (0, 0), ['aim:0,0'], 0,
        ):
            with self.subTest(challenge=challenge):
                with self.assertRaises(ValueError):
                    adapter.setup('shoves', False, 0, challenge)
                self.assertIsNone(adapter._scene)
                self.assertIsNone(adapter._judge)
                self.assertIsNone(adapter._data)

    def test_aim_changes_only_two_directions(self):
        for shifted, seed in ((False, 0), (True, 7)):
            args = 'shoves', shifted, seed
            m, d, native = bench.world(*args)
            inputs = metadata(m), state(d)
            original = schedule(native)
            opening = adapter.setup(*args)
            adapter.bind(*inputs)
            self.assertEqual(schedule(adapter._judge), original)
            rng = adapter._scene[1].bit_generator.state
            for angles in ((-60, 60), (60, -60), (0, 0), (45, -60), (-1, 9)):
                with self.subTest(shifted=shifted, seed=seed, angles=angles):
                    mode = f'aim:{angles[0]},{angles[1]}'
                    self.assertEqual(adapter.setup(*args, mode), opening)  # XML + camera
                    adapter.bind(*inputs)
                    self.assertEqual(adapter._scene[1].bit_generator.state, rng)
                    actual = schedule(adapter._judge)
                    self.assertEqual(len(actual), 2)
                    for expected, before, after in zip(angles, original, actual):
                        delay, x, y, offset = after
                        self.assertEqual((delay, offset), (before[0], before[3]))
                        length = math.hypot(*before[1:3])
                        self.assertAlmostEqual(math.hypot(x, y), length, delta=1e-12)
                        self.assertAlmostEqual(math.degrees(math.atan2(x, -y)), expected, delta=1e-12)
                        if expected == 0:
                            self.assertEqual((x, y), (0, -length))
                    self.assertEqual(adapter.observe(inputs[1]), '')
            # A second run on the same worker must get its native draws back.
            self.assertEqual(adapter.setup(*args), opening)
            adapter.bind(*inputs)
            self.assertEqual(schedule(adapter._judge), original)

    def test_legacy_openings(self):
        for folder, count in [('examples', 12), ('revised', 10), ('frontier', 10)]:
            manifest = json.loads((EXAMPLES/folder/'manifest.json').read_bytes())
            self.assertEqual(len(manifest), count)
            for name, entry in manifest.items():
                with self.subTest(name=name, folder=folder):
                    header, frames = poses.read(EXAMPLES/folder/(name + '.r5z'), entry['sha256'])
                    result = header['meta']['result']
                    args = result['task'], result['shifted'], result['seed']
                    self.assertLess(result['seed'], 1_000_000)
                    packed = adapter.setup(*args)
                    self.assertEqual(packed, adapter.setup(*args, None))
                    m, d = settled(json.loads(packed)['xml'])
                    self.assertEqual(header['bodies'], [m.body(i).name for i in range(m.nbody)])
                    np.testing.assert_array_equal(m.geom_rgba, [g['rgba'] for g in header['geoms']])
                    actual = np.column_stack((d.xpos, d.xmat)).ravel()
                    np.testing.assert_allclose(actual, frames[0, 1:], rtol=0, atol=1e-9)
                    adapter.bind(metadata(m), state(d))
                    self.assertEqual(adapter.observe(state(d)), '')

    def test_native_equivalence(self):
        for task, challenge in (('earbuds', 'shell'), ('shoves', 'wide')):
            for shifted in (False, True):
                for seed in (0, 1, 7):
                    with self.subTest(task=task, shifted=shifted, seed=seed):
                        args = task, shifted, seed
                        base = json.loads(adapter.setup(*args))
                        changed = json.loads(adapter.setup(*args, challenge))
                        self.assertEqual(base['options'], changed['options'])
                        native, initial, judge = bench.world(*args)
                        m, d = settled(changed['xml'])
                        adapter.bind(metadata(m), state(d))
                        if challenge == 'shell':
                            cue.paint(native, 'shell')
                        else:
                            self.assertEqual(changed, base)
                            expected = transfer.widen(judge)
                            np.testing.assert_array_equal(schedule(adapter._judge), expected)
                            np.testing.assert_allclose(expected, list(transfer.expected_pulses(seed)),
                                                       rtol=0, atol=1e-12)
                        np.testing.assert_array_equal(native.geom_rgba, m.geom_rgba)
                        np.testing.assert_array_equal(native.geom_size, m.geom_size)
                        np.testing.assert_array_equal(native.body_mass, m.body_mass)
                        np.testing.assert_array_equal(state(initial), state(d))
                        # Reuse this process with the original settings. No mode may leak.
                        self.assertEqual(json.loads(adapter.setup(*args)), base)
                        if challenge == 'wide':
                            adapter.bind(metadata(m), state(d))
                            self.assertFalse(np.array_equal(schedule(adapter._judge), expected))

    def test_real_pulses_against_native_judge(self):
        # Reuse a public action sequence. A wider push can change the outcome.
        header, _ = poses.read(EXAMPLES/'frontier/shoves-standard.r5z')
        row = header['meta']['result']
        args = row['task'], row['shifted'], row['seed']
        for mode in (None, 'wide'):
            with self.subTest(mode=mode):
                game = bench.Experiment(*args, camera=None)
                adapter.setup(*args, mode)
                adapter.bind(metadata(game.m), state(game.d))
                if mode:
                    transfer.widen(game.judge)
                self.assertEqual(schedule(adapter._judge), schedule(game.judge))
                active = []

                def compare(m, d):
                    # Both judges see exactly the same real contacts and poses.
                    out = adapter.observe(state(d))
                    applied = [[i, *v] for i, v in enumerate(d.xfrc_applied) if v.any()]
                    self.assertEqual(json.loads(out) if out else [], applied)
                    if out:
                        active.append(d.time)

                game.observer = compare
                for _, *action in header['meta']['actions']:
                    game.move(*action)
                game.settle()
                self.assertEqual(len(active), 8)
                self.assertEqual(json.loads(adapter.score()), game.judge.score())


if __name__ == '__main__':
    unittest.main()
