"""Four loose wooden letters. The fifth task adds two external shoves.

The silhouette is also the collision geometry. All pieces share the same outer
dimensions and receive independently shuffled paints. No encoded orientations,
printed pose cues, teleports, or object locks.
"""
from math import atan2, cos, degrees, pi, sin
import numpy as np

WORD = "JEPA"
ROW = np.array([[-.111, -.070], [-.037, -.070], [.037, -.070], [.111, -.070]])
# Non-overlapping strokes in millimetres, left, bottom, right, top.
TOP = (-20, 17, 20, 27)
BOTTOM = (-20, -27, 20, -17)
SHAPES = (
    [TOP, (-5,-17,5,17), (-20,-27,5,-17), (-20,-17,-10,-6)],
    [TOP, (-20,-17,-10,17), (-10,-5,16,5), BOTTOM],
    [TOP, (-20,-27,-10,17), (-10,-5,20,5), (10,5,20,17)],
    [TOP, (-20,-27,-10,17), (10,-27,20,17), (-10,-5,10,5)],
)
PAINT = [[.85,.12,.14],[.98,.71,.05],[.04,.58,.34],[.085,.34,.92]]


def scene(rng, ood):
    # Separation uses the complete circumscribed radius, with clearance for pads.
    # Sample the nominal scene first. Resample jitter, never a simulated outcome.
    while True:
        xy = rng.uniform([-.194, .024], [.194, .114], (4, 2))
        if all(np.linalg.norm(x-y) >= .101 for i,x in enumerate(xy) for y in xy[:i]):
            break
    if ood:
        while True:
            r = rng.uniform(.005, .023, (4,1))
            a = rng.uniform(-pi, pi, (4,1))
            p = xy + r * np.hstack((np.cos(a),np.sin(a)))
            if all(np.linalg.norm(x-y) >= .089 for i,x in enumerate(p) for y in p[:i]):
                xy = p
                break
    # Unmarked fixed work surface, with a hairline horizontal registration rail.
    parts = ['<geom name="line" type="box" pos="0 -.103 .00002" size=".148 .00045 .00002" rgba=".4 .4 .4 1" contype="0" conaffinity="0"/>']
    for (x,y), name, rects, color in zip(xy, WORD, SHAPES, rng.permutation(PAINT)):
        yaw = rng.uniform(-pi,pi)
        rho = rng.uniform(390,640) if ood else 520
        paint = " ".join(str(v) for v in color)
        parts.append(f'<body name="{name}" pos="{x} {y} .0091" euler="0 0 {yaw}"><freejoint/>')
        for i,(l,b,r,t) in enumerate(rects):
            parts.append(f'<geom type="box" name="{name}{i}" size="{(r-l)/2000} {(t-b)/2000} .009" '
                         f'pos="{(r+l)/2000} {(t+b)/2000} 0" rgba="{paint} 1" density="{rho}"/>')
        parts.append('</body>')
    return "".join(parts)


class Judge:
    """Score final, individually grasped, unheld, upright letters after settling."""

    def __init__(self, m, d, rng, ood, shove=False):
        self.d = d
        self.ids = np.array([m.body(s).id for s in WORD])
        self.positions = d.xpos[self.ids[0]:self.ids[-1]+1]
        self.rot = d.xmat[self.ids[0]:self.ids[-1]+1]
        self.pads = [m.geom(f'arm0_{i}pad').id for i in (0,1)]
        self.gbid = m.geom_bodyid
        self.lifted = set()
        self.pending = []
        if shove:
            # No hint is sent to the worker. Trigger on a physical deposit,
            # not the expected program length or the number of commands issued.
            for _ in range(2):
                a = rng.uniform(-.27,.27)
                acc = rng.uniform(17,20)
                self.pending.append((float(rng.uniform(.42,.93)),
                                     acc*np.array([sin(a),-cos(a)]),
                                     rng.uniform(-.0016,.0016)))
        self.mass = m.body_mass
        self.start = self.end = None
        self.disturbed = set()
        self.log = []
        self.active = -1
        self.quiet = 0.
        self.held_since = [None]*4
        self.epoch = self.last = d.time
        self.applied = None

    def tick(self):
        d = self.d
        t = d.time
        z = self.positions[:,2]
        grabbed = -1
        pairs = d.contact.geom
        contacts = d.contact
        if len(pairs) and np.max(z) > .031:
            pads = self.pads
            if pads[0] in pairs and pads[1] in pairs:
                touched = []
                for pad in pads:
                    bodies = set()
                    for k,col in zip(*np.where(pairs==pad)):
                        addr = contacts.efc_address[k]
                        if addr>=0 and contacts.dist[k]<=0 and d.efc_force[addr] > .0005:
                            bodies.add(self.gbid[pairs[k,1-col]])
                    touched.append(bodies)
                for body in touched[0] & touched[1]:
                    i = int(body - self.ids[0])
                    if 0 <= i < 4 and z[i] > .031:
                        grabbed = i
        for i in range(4):
            if i != grabbed:
                self.held_since[i] = None
            elif self.held_since[i] is None:
                self.held_since[i] = t
            elif t-self.held_since[i] >= .05-1e-9:
                self.lifted.add(i)
        if self.active >= 0:
            i = self.active
            if self.start <= t < self.end:
                if self.applied is None:
                    self.applied = t
                w = d.xfrc_applied[self.ids[i]]
                w[:2] = self.force
                w[5] = self.moment
            elif t >= self.end:
                if self.applied is not None and d.xfrc_applied[self.ids[i],1]:
                    self.duration = t-self.applied
                d.xfrc_applied[self.ids[i],:] = 0.
                if t >= self.end + .21:
                    delta = float(np.linalg.norm(self.positions[i,:2] - self.origin))
                    dyaw = degrees(atan2(self.rot[i,3], self.rot[i,0]))
                    self.log.append([WORD[i],round(self.applied-self.epoch,3),
                                     round(1000*delta,2),round(dyaw,2),round(self.duration,4)])
                    self.applied = None
                    self.held_since[i] = None
                    self.lifted.discard(i)
                    self.disturbed.add(i)
                    self.active = -1
        elif self.pending:
            for i in sorted(self.lifted - self.disturbed):
                if i != grabbed and z[i] < .011 and np.linalg.norm(self.positions[i,:2]-ROW[i]) < .006:
                    delay,acc,offset = self.pending.pop(0)
                    self.start = t+delay
                    self.end = self.start+.040
                    self.active = i
                    self.origin = self.positions[i,:2].copy()
                    self.force = self.mass[self.ids[i]] * acc
                    self.moment = offset * self.force[1]
                    break
        # Terminal quiet window also disallows bracing a piece with the robot.
        if (len(self.lifted) == 4 and self.active < 0 and not self.pending and
            np.max(z) < .010 and np.max(np.abs(d.qvel[:24].reshape(4,6)[:,:3])) < .008 and
            np.max(np.abs(d.qvel[:24].reshape(4,6)[:,3:])) < .12 and
            not np.any(self.gbid[pairs] > self.ids[-1])):
            self.quiet += t-self.last
        else:
            self.quiet = 0.
        self.last = t

    def score(self):
        dist = 1000*np.linalg.norm(self.positions[:,:2] - ROW, axis=1)
        yaw = np.degrees(np.arctan2(self.rot[:,3],self.rot[:,0]))
        tilt = np.degrees(np.arccos(np.clip(self.rot[:,8],-1,1)))
        success = (np.max(dist) <= 5 and np.max(np.abs(yaw)) <= 5 and np.max(tilt) <= 3 and
                   np.max(np.abs(self.positions[:,2]-.009)) < .001 and self.quiet >= .20 and
                   len(self.lifted)==4 and not self.pending and self.active < 0 and
                   all(entry[2] >= 20 for entry in self.log))
        return dict(ok=bool(success), error_mm=dist.round(3).tolist(),
                    yaw_deg=yaw.round(3).tolist(), tilt_deg=float(tilt.max().round(3)),
                    lifted=''.join(WORD[i] for i in sorted(self.lifted)), pushes=self.log,
                    quiet_s=round(float(self.quiet),3))
