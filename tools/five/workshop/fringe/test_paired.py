"""Synthetic images, clocks and isolated-worker doubles. Never create a physics scene."""
from copy import deepcopy
from hashlib import sha256
from io import BytesIO
from pathlib import Path
import sys
import unittest
from unittest.mock import patch
from zipfile import ZipFile

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import paired as q
from paired import p, digest, encode

PLAN = 'c'*64
PINS = dict(wrist='a'*64, clean='b'*64)
CMD = [0, 0., 0., .135, -0., .052, .62, 0.]
SEED = 3


def resign(pair):
    for obj, key in [(pair[k], 'row_sha256') for k in q.ARMS]+[(pair, 'pair_sha256')]:
        obj.pop(key, None)
        obj[key] = digest(encode(obj))


def fixture(i=1):
    warp, affine = p.transform(SEED)
    raw = p.np.zeros((768, 1040, 3), dtype=p.np.uint8)
    raw[30:40, 90:300] = (219, 45, 10)
    later = p.np.roll(raw, 20, axis=0)
    first, second = (raw, warp(raw)), (later, warp(later))
    state = dict(scene_sha256='1'*64, integration_sha256='2'*64, model_sha256='3'*64, pending=[])
    opening = dict(state=state, raw=digest(raw), shown=digest(first[1]))
    pair = dict(index=i, task='cube', seed=SEED, protocol_sha256=PLAN, order=q.order(i),
                affine=affine, opening=opening, camera={})
    packet = q.MOVE.pack(*CMD)
    rgb, trace = sha256(), sha256()
    events = []
    for j, (a, b) in enumerate((first, second)):
        events.append([j*.62, 'S', digest(b), digest(a)])
        rgb.update(b)
        trace.update(p.HEADER)
        trace.update(b)
        if j == 0:
            events.append([0., 'M', *CMD])
            trace.update(b'M'+packet)
    for k in pair['order']:
        score = dict(ok=True, face_deg=90., gripped_deg=89., peak_move_mm=.4, peak_yaw_deg=.2,
                     peak_tilt_deg=.1, settled_s=.42)
        pair[k] = dict(task='cube', shifted=True, index=i, seed=SEED, score=score, ok=True,
                       seconds=.62, penetration_mm=.03, warnings=0, arms_hit=False, error=None,
                       policy_sha256=PINS[k], views=2, moves=1, events=deepcopy(events), refused=None,
                       action_sha256=digest(packet), trace_sha256=trace.hexdigest(), rgb_sha256=rgb.hexdigest(),
                       frames=123, frames_sha256='4'*64, state_sha256=digest(encode(state)))
        pair['camera'][k] = [q.witness(0, digest(encode(state)), q.EMPTY, True),
                             q.witness(2, '5'*64, digest(packet), k == pair['order'][1])]
    resign(pair)
    return pair, first, {k: [first, second] for k in q.ARMS}


class Actor:
    in_process = False
    calls = 0

    def __init__(self, row, command=CMD):
        self.row = row
        self.sha256 = row['policy_sha256']
        self.command = command

    def play(self, see, move):
        self.calls += 1
        see()
        move(*self.command)
        see()
        self.last = {k: self.row[k] for k in ('moves', 'views', 'policy_sha256', 'rgb_sha256',
                                            'trace_sha256', 'action_sha256')}


class TestPaired(unittest.TestCase):
    def test_first_side_order_keep_and_replay(self):
        for i in (0, 1):
            pair, first, images = fixture(i)
            self.assertEqual(pair['order'], ['clean','wrist'] if i else ['wrist','clean'])
            actors = {k: Actor(pair[k]) for k in q.ARMS}
            raw = q.pack(pair, first, images, False)
            self.assertEqual(q.inspect(raw, 'cube', i, SEED, PLAN, PINS, actors=actors), pair)
            self.assertEqual([v.calls for v in actors.values()], [1-i]*2)
            if i:
                with ZipFile(BytesIO(raw)) as z:
                    self.assertEqual(z.namelist(), ['record.json'])
                with self.assertRaises(ValueError):
                    q.inspect(raw, 'cube', i, SEED, PLAN, PINS, keep=True)
                raw = q.pack(pair, first, images, True)
                q.inspect(raw, 'cube', i, SEED, PLAN, PINS, keep=True, actors=actors)
                self.assertEqual([v.calls for v in actors.values()], [1, 1])

    def test_miss_retains_both_and_signed_zero_matters(self):
        pair, first, images = fixture()
        r = pair['wrist']
        r['ok'] = False
        r['score'].update(ok=False, face_deg=94.)
        resign(pair)
        raw = q.pack(pair, first, images, False)
        with ZipFile(BytesIO(raw)) as z:
            self.assertEqual(len(z.namelist()), 7)
            self.assertTrue({'wrist/01-shown.png', 'clean/01-shown.png'} <= set(z.namelist()))
        q.inspect(raw, 'cube', 1, SEED, PLAN, PINS)
        actors = {k: Actor(pair[k]) for k in q.ARMS}
        actors['wrist'].command = CMD[:4]+[0.]+CMD[5:]
        with self.assertRaisesRegex(ValueError, 'Actor replay mismatch'):
            q.inspect(raw, 'cube', 1, SEED, PLAN, PINS, actors=actors)

    def test_metadata_and_inner_checks_after_resigning(self):
        original, first, images = fixture()
        changes = [
            lambda x: x.update(index=2), lambda x: x.update(task='pens'), lambda x: x.update(seed=4),
            lambda x: x.update(protocol_sha256='e'*64), lambda x: x.update(extra=3),
            lambda x: x['wrist']['score'].update(face_deg=94.),
            lambda x: x['clean'].update(policy_sha256='0'*64),
            lambda x: x['clean']['events'][2].__setitem__(0, .63),
            lambda x: x['camera']['wrist'][1].update(motion_sha256=q.EMPTY),
            lambda x: x['camera']['wrist'][1].update(reused=False),
            lambda x: x['camera']['wrist'][1].update(state_sha256='6'*64),
            lambda x: x['wrist']['events'][2].__setitem__(2, '4'*64),
            lambda x: x['wrist'].update(action_sha256=q.EMPTY),
        ]
        for change in changes:
            pair = deepcopy(original)
            change(pair)
            resign(pair)
            with self.assertRaises(ValueError):
                q.inspect(q.pack(pair, first, images, False), 'cube', 1, SEED, PLAN, PINS)

    def test_payload_and_capture_inventory(self):
        pair, first, images = fixture()
        images['clean'][1] = first
        with self.assertRaisesRegex(ValueError, 'Different pixels'):
            q.inspect(q.pack(pair, first, images, True), 'cube', 1, SEED, PLAN, PINS, True)
        raw = BytesIO(q.pack(pair, first, images, False))
        with ZipFile(raw, 'a') as z:
            z.writestr('extra', b'')
        with self.assertRaisesRegex(ValueError, 'inventory'):
            q.inspect(raw.getvalue(), 'cube', 1, SEED, PLAN, PINS)
        pair['wrist']['views'] += 1
        with self.assertRaises(ValueError):
            q.inspect(q.pack(pair, first, images, False), 'cube', 1, SEED, PLAN, PINS)

    def test_prefix_reuses_only_while_equal(self):
        pair, first, images = fixture(0)
        marks = pair['camera']['wrist']
        marks.extend(q.witness(n, '5'*64, digest(q.MOVE.pack(*CMD)), False) for n in (3, 4))
        images['wrist'].extend([first, first])
        calls = []
        def render(m, d):
            calls.append(d)
            return 'live'
        with patch.object(q, 'snapshot', lambda m, d: d):
            cam = q.Session(Actor(pair['clean']), render, pair['opening'], (marks, images['wrist']))
            cam.play(lambda: None, lambda *a: None)
            self.assertIs(cam.camera(None, '5'*64), images['wrist'][1][0])
            self.assertEqual(cam.camera(None, '6'*64), 'live')
            self.assertEqual(cam.camera(None, '5'*64), 'live')
            self.assertEqual([r['reused'] for r in cam.marks], [True, True, False, False])
            changed = Actor(pair['clean'], CMD[:4]+[0.]+CMD[5:])
            cam = q.Session(changed, render, pair['opening'], (marks, images['wrist']))
            cam.play(lambda: None, lambda *a: None)
            self.assertEqual(cam.camera(None, '5'*64), 'live')
            self.assertEqual(len(calls), 3)

    def test_failed_opening_counts_both(self):
        pair, _, _ = fixture()
        pair['opening'] = dict(error='Synthetic camera error')
        for k in q.ARMS:
            row = pair[k]
            row.update(seconds=None, score={'ok': False}, error=pair['opening']['error'], ok=False,
                       penetration_mm=None, warnings=None, arms_hit=None, views=0, moves=0, events=[],
                       action_sha256=q.EMPTY, rgb_sha256=q.EMPTY, trace_sha256=q.EMPTY,
                       state_sha256=None, frames=0, frames_sha256=q.EMPTY)
            pair['camera'][k] = []
        resign(pair)
        raw = q.pack(pair, None, {}, True)
        self.assertEqual(q.inspect(raw, 'cube', 1, SEED, PLAN, PINS, True), pair)


if __name__ == '__main__':
    unittest.main()
