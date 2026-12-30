"""Read-only per-step instrumentation for the supplemental fourth-draw check.

Only the host owns this object. The policy API and all scored components are
unchanged. Elliptic cones place normal force in the first constraint element
of each active contact. The timestamps below are step indices at 500 Hz.
"""
from collections import deque
import math
from pathlib import Path
import struct
import sys
import numpy as np

sys.dont_write_bytecode = True
TOOLS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(TOOLS))
from pulse_audit import Monitor, WORD, bench
from freeze import check
import earbuds
import mujoco

COMMAND = struct.Struct('<B7d')
NAMES = {'letters': tuple(WORD), 'shoves': tuple(WORD),
         'pens': ('red','blue'), 'earbuds': ('bud0','bud1')}
MIN_FORCE = .0005


class Span:
    """First-to-last elapsed ms. No extrapolation past the last reading."""
    def __init__(self):
        self.first = self.last = None
        self.best = self.count = 0

    def add(self, k):
        if self.last != k-1:
            self.first = k
        self.last = k
        self.count += 1
        self.best = max(self.best, (k-self.first)*2)

    def tail(self, steps):
        return (self.last-self.first)*2 if self.last == steps-1 else 0


class FourPads:
    def __init__(self, angle):
        self.previous = angle
        self.start = None
        self.max_turn = 0.
        self.closed = 0
        self.support = Span()

    def step(self, k, held, angle):
        if held:
            if self.start is None:
                self.start = self.previous
                self.closed += 1
            self.support.add(k)
            self.max_turn = max(self.max_turn, angle-self.start)
        else:
            self.start = None
        self.previous = angle


class Instrumented(bench.Experiment):
    def __init__(self, task, shifted, seed, camera):
        watch = Monitor() if task == 'shoves' else None
        super().__init__(task, shifted, seed, camera, observer=watch)
        self.commands = bytearray()
        self.view_steps = []
        self.monitor = Gauge(self, watch)
        if watch:
            watch.bind(self)

    def move(self, *args):
        self.commands.extend(COMMAND.pack(*args))
        super().move(*args)

    def see(self):
        rgb = super().see()
        self.view_steps.append(self.monitor.steps)
        return rgb

    def guard(self):
        super().guard()
        self.monitor.read(self.d)


class Gauge:
    def __init__(self, g, watch):
        m, d = g.m, g.d
        check(m.opt.timestep == .002 and m.opt.cone == mujoco.mjtCone.mjCONE_ELLIPTIC
              and m.opt.integrator == mujoco.mjtIntegrator.mjINT_IMPLICITFAST,
              'Assumptions about step size, solver or contact forces do not hold')
        self.task = g.task
        self.watch = watch
        self.steps = 0
        # Each pair maps to a bit set. Bits 0..15 encode pad contacts with
        # up to four target bodies. The upper bits record positive support,
        # hand/lid contact, and any hand contact (even with zero force).
        self.flags = np.zeros((m.ngeom,m.ngeom), np.int32)
        pads = [m.geom(f'arm{a}_{f}pad').id for a in range(2) for f in range(2)]
        bodies = m.geom_bodyid
        arms = [i for i,b in enumerate(bodies) if m.body(b).name.startswith('arm')]
        self.flags[arms,:] |= 1<<19
        self.flags[:,arms] |= 1<<19

        def pair(a,b,bit):
            self.flags[a,b] |= 1<<bit
            self.flags[b,a] |= 1<<bit

        def body(name):
            return np.flatnonzero(bodies == m.body(name).id)

        if self.task == 'cube':
            for i, p in enumerate(pads):
                pair(p, m.geom('top' if i<2 else 'base').id, i)
            self.angle = d.joint('face').qpos
            self.vel = d.joint('cube_free').qvel
            self.turn = FourPads(float(self.angle[0]))
            self.vlast = deque(maxlen=100)
            return

        self.names = NAMES[g.task]
        self.ids = [m.body(name).id for name in self.names]
        self.held = [Span() for _ in self.names]
        self.again = {}
        self.support = Span()
        self.lid = Span()
        for j, name in enumerate(self.names):
            targets = body(name)
            for i, p in enumerate(pads):
                pair(p, targets, 4*j+i)
            if self.task == 'pens':
                pair(m.geom('cup_floor').id, targets, 16+j)
            if self.task == 'earbuds':
                for a in body('dock'):
                    pair(a, targets, 16+j)
        if self.task == 'pens':
            self.sizes = [m.geom(name).size[:2].copy() for name in self.names]
        if self.task == 'earbuds':
            for a in body('lid'):
                pair(a, arms, 18)
            self.dock = m.body('dock').id

    def high(self, d, i):
        b = self.ids[i]
        z = d.xpos[b,2]
        if self.task == 'pens':
            r,h = self.sizes[i]
            x,y,w = d.xmat[b,6:9]
            return z - h*abs(y) - r*(abs(x)+abs(w)) > .050
        if self.task == 'earbuds':
            return z-d.xpos[self.dock,2]-earbuds.GRIP > .035
        return z > .031

    def read(self, d):
        k = self.steps
        self.steps += 1
        if self.watch:
            self.watch.step(d)
            while len(self.again) < self.watch.logs:
                # A post-log regrasp must supply fresh consecutive samples.
                letter = self.watch.judge.log[len(self.again)][0]
                check(letter not in self.again, 'Repeated force target')
                self.again[letter] = Span()
        contacts = d.contact
        labels = self.flags[contacts.geom1, contacts.geom2]
        force = 0
        clear = True
        if labels.any():
            for i in labels.nonzero()[0]:
                code = int(labels[i])
                if code & (1<<19):
                    clear = False
                if code & ((1<<19)-1):
                    addr = contacts.efc_address[i]
                    if addr>=0 and contacts.dist[i]<=0 and d.efc_force[addr]>MIN_FORCE:
                        force |= code
        if self.task == 'cube':
            self.turn.step(k, force & 15 == 15, float(self.angle[0]))
            v = self.vel
            self.vlast.append((math.hypot(*v[:3]), math.hypot(*v[3:])))
            return
        if clear and (force>>16)&3 == 3:
            self.support.add(k)
        if force & (1<<18):
            self.lid.add(k)
        for i,name in enumerate(self.names):
            mask = (force>>(4*i)) & 15
            if (mask&3 == 3 or mask&12 == 12) and self.high(d,i):
                self.held[i].add(k)
                if name in self.again:
                    self.again[name].add(k)

    def result(self):
        data = dict(steps=self.steps)
        if self.task == 'cube':
            return dict(data, uninterrupted_deg=math.degrees(self.turn.max_turn),
                        grip_intervals=self.turn.closed, max_grip_ms=self.turn.support.best,
                        end_peak_mm_s=1000*max(a for a,b in self.vlast),
                        end_peak_rad_s=max(b for a,b in self.vlast))
        data['lift_ms'] = {k:s.best for k,s in zip(self.names,self.held)}
        if self.task in ('pens','earbuds'):
            data['end_support_ms'] = self.support.tail(self.steps)
        if self.task == 'earbuds':
            data['lid_force_steps'] = self.lid.count
        if self.watch:
            data['pulses'] = self.watch.finish()
            data['relift_ms'] = {k:s.best for k,s in self.again.items()}
        return data
