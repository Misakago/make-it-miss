"""Private judge-side bridge for the five tasks. No state enters the RGB policy.

The JS host runs physics, guards every integration step and passes the same
post-step observations as bench.Experiment.tick. The optional challenges
change only speaker paint or the angle of the two planned shoves. Scoring
and force application stay with the original judges.
"""
from collections import namedtuple
from importlib import import_module
import json
import math
import re
from types import SimpleNamespace

import numpy as np
import robot


def _json(value):
    return json.dumps(value, separators=(',', ':'), allow_nan=False,
                      default=lambda x: x.item())


_scene = _data = _judge = None


def _shell(xml):
    # cue.paint changes only the two disks' RGBA. The browser constructs its
    # render geometry at model load, so set that same paint in the MJCF.
    import xml.etree.ElementTree as ET
    root = ET.fromstring(xml)
    geoms = {g.get('name'): g for g in root.iter('geom')}
    for i in (0, 1):
        shell = geoms[f'bud{i}shell'].attrib['rgba']
        disk = geoms[f'bud{i}speaker']
        if disk.attrib['rgba'] == shell:
            raise ValueError('Expected a contrasting speaker disk')
        disk.set('rgba', shell)
    return ET.tostring(root, encoding='unicode')


def _parse_challenge(task, challenge):
    if challenge is None:
        return None
    if type(challenge) is str:
        if (task, challenge) in (('shoves', 'wide'), ('earbuds', 'shell')):
            return challenge
        if task == 'shoves':
            match = re.fullmatch(r'aim:(0|-?[1-9][0-9]?),(0|-?[1-9][0-9]?)', challenge)
            if match:
                degrees = tuple(map(int, match.groups()))
                if all(abs(a) <= 60 for a in degrees):
                    return tuple(map(math.radians, degrees))
    raise ValueError('Invalid challenge for this task')


def _redirect(judge, mode):
    # Keep both native draws. Wide uses transfer.widen's quantiles, while
    # custom directions are absolute angles measured from -Y towards +X.
    if len(judge.pending) != 2:
        raise ValueError('Expected two pending pulses')
    for i, (delay, (x, y), offset) in enumerate(judge.pending):
        angle = math.atan2(x, -y) * ((math.pi / 3) / .27) if mode == 'wide' else mode[i]
        acc = math.hypot(x, y) * np.array([math.sin(angle), -math.cos(angle)])
        judge.pending[i] = delay, acc, offset


def setup(task: str, shifted: bool, seed: int, challenge=None) -> str:
    """Mirror bench.world up to construction of the native model."""
    global _scene, _data, _judge
    _scene = _data = _judge = None
    if task not in ('letters', 'cube', 'pens', 'earbuds', 'shoves'):
        raise ValueError('Unknown task')
    challenge = _parse_challenge(task, challenge)
    a, b, c = map(np.random.default_rng, np.random.SeedSequence(int(seed)).spawn(3))
    module = import_module('letters' if task == 'shoves' else task)
    objects = module.scene(a, shifted)
    xml = robot.xml(objects, b.uniform(.83, 1.10) if shifted else .96)
    if challenge == 'shell':
        xml = _shell(xml)
    options = dict(cameraXY=[0., 0.], ambient=1., light=1., cameraYaw=0.)
    if shifted:
        options.update(cameraXY=b.uniform(-.00035, .00035, 2).tolist(),
                       ambient=b.uniform(.89, 1.05), light=b.uniform(.75, 1.15),
                       cameraYaw=np.deg2rad(b.uniform(-.14, .14)))
    _scene = (module, c, shifted, task == 'shoves', challenge)
    return _json(dict(xml=xml, options=options))


def _lookup(rows):
    named = {r.name: r for r in rows if r.name}
    return lambda key: named[key] if isinstance(key, str) else rows[key]


class _Model:
    def __init__(self, meta):
        self.nbody = len(meta['bodies'])
        self.nq, self.nv = len(meta['qpos0']), meta['nv']
        self.jnt_qposadr = np.asarray(meta['jnt_qposadr'], dtype=np.int32)
        self.jnt_dofadr = np.asarray(meta['jnt_dofadr'], dtype=np.int32)
        self.qpos0 = np.asarray(meta['qpos0'], dtype=np.float64)
        self.body_mass = np.asarray(meta['body_mass'], dtype=np.float64)
        self.geom_bodyid = np.asarray(meta['geom_bodyid'], dtype=np.int32)
        self.geom_size = np.asarray(meta['geom_size'], dtype=np.float64).reshape(-1, 3)
        self.body = _lookup([SimpleNamespace(id=i, name=n)
                             for i, n in enumerate(meta['bodies'])])
        self.geom = _lookup([SimpleNamespace(id=i, name=n, size=self.geom_size[i])
                             for i, n in enumerate(meta['geoms'])])
        self.joint = _lookup([SimpleNamespace(id=i, name=n, qposadr=self.jnt_qposadr[i:i+1])
                              for i, n in enumerate(meta['joints'])])


_Contact = namedtuple('_Contact', 'geom1 geom2 dist efc_address')


class _Contacts:
    """Expose the dense and iterator views used by the native judges."""
    def __init__(self, rows):
        self.geom = rows[:, :2].astype(np.int32)
        self.dist = rows[:, 2]
        # All contact force tests require strictly positive normal force.
        # The host sends zero for inactive constraints and packs one normal
        # per contact, so addresses here index that compact force vector.
        self.efc_address = range(len(rows))

    def __iter__(self):
        return map(_Contact, self.geom[:, 0], self.geom[:, 1], self.dist, self.efc_address)


class _Data:
    def __init__(self, m, meta):
        # Judges retain qpos, qvel and body slices across ticks. Update a
        # single backing store in place, even if JS reuses its input buffer.
        n = m.nbody
        self._frame = np.empty(1 + m.nq + m.nv + 12*n, dtype=np.float64)
        q, v, p, r = np.split(self._frame[1:], [m.nq, m.nq+m.nv, m.nq+m.nv+3*n])
        self.qpos, self.qvel = q, v
        self.xpos, self.xmat = p.reshape(n, 3), r.reshape(n, 9)
        self.xfrc_applied = np.zeros((n, 6))
        self.body = _lookup([SimpleNamespace(id=i, name=name, xpos=self.xpos[i],
                                             xmat=self.xmat[i])
                             for i, name in enumerate(meta['bodies'])])
        qq = np.split(q, m.jnt_qposadr[1:])
        vv = np.split(v, m.jnt_dofadr[1:])
        self.joint = _lookup([SimpleNamespace(id=i, name=name, qpos=qq[i], qvel=vv[i])
                              for i, name in enumerate(meta['joints'])])

    def read(self, state):
        raw = state.to_py() if hasattr(state, 'to_py') else state
        src = np.frombuffer(raw, dtype=np.float64)
        k = self._frame.size
        self._frame[:] = src[:k]
        self.time = float(self._frame[0])
        rows = src[k:].reshape(-1, 4)
        self.contact = _Contacts(rows)
        self.efc_force = rows[:, 3]


def bind(meta_json: str, state) -> None:
    """Run once after the host's 120 ms gravity settle and mj_forward."""
    global _data, _judge
    module, rng, shifted, shove, challenge = _scene
    meta = json.loads(meta_json)
    model = _Model(meta)
    _data = _Data(model, meta)
    _data.read(state)
    _judge = module.Judge(model, _data, rng, shifted, **({'shove': True} if shove else {}))
    if shove and challenge is not None:
        _redirect(_judge, challenge)


def observe(state) -> str:
    """Observe one tick. JS replaces applied forces with the returned rows."""
    _data.read(state)
    _judge.tick()
    if _scene[3]:
        # Retain the previous wrench for the judge's pulse-end accounting.
        force = _data.xfrc_applied
        active = np.flatnonzero(force.any(axis=1))
        if active.size:
            return _json([[int(i), *force[i].tolist()] for i in active])
    return ''


def score() -> str:
    """Raw task score. The host additionally enforces its physics guards."""
    return _json(_judge.score())
