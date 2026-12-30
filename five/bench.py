"""MuJoCo trial host. Only camera pixels cross to the policy process."""
from __future__ import annotations
from importlib import import_module
from pathlib import Path
import json
import mujoco as mj
import numpy as np

import robot

TASKS = ("letters","cube","pens","earbuds","shoves")
ROOT = Path(__file__).resolve().parent
LIMIT = 45.
SETTLE = .6
CAMERA = "overhead"
H,W = 768,1040


class Camera:
    """Native MuJoCo OpenGL, normal shaded RGB.

    Reuse the context across trials. Each scene uses primitives only, no
    model-specific textures, meshes or heightfields in the GPU resource pool.
    """
    def __init__(self):
        self.engine = None
        self.view = mj.MjvCamera()
        self.view.type = mj.mjtCamera.mjCAMERA_FIXED
        self.options = mj.MjvOption()

    def __call__(self, m, d):
        if self.engine is None:
            base = mj.MjModel.from_xml_string(robot.xml(""))
            self.engine = mj.Renderer(base, height=H, width=W, max_geom=1024)
        assert m.ntex == m.nmesh == m.nhfield == 0
        self.view.fixedcamid = m.camera(CAMERA).id
        mj.mjv_updateScene(m, d, self.options, None, self.view,
                           mj.mjtCatBit.mjCAT_ALL, self.engine.scene)
        return np.ascontiguousarray(self.engine.render())

    def close(self):
        if self.engine:
            self.engine.close()
            self.engine = None


def world(task, ood, seed):
    """Use separate random streams for setup, common hardware and shoves."""
    a,b,c = map(np.random.default_rng, np.random.SeedSequence(seed).spawn(3))
    mod = import_module("letters" if task == "shoves" else task)
    objects = mod.scene(a, ood)
    grip = b.uniform(.83,1.10) if ood else .96
    xml = robot.xml(objects, grip)
    m = mj.MjModel.from_xml_string(xml)
    if ood:
        m.cam_pos[0,:2] += b.uniform(-.00035,.00035,2)
        m.vis.headlight.ambient[:] *= b.uniform(.89,1.05)
        m.light_diffuse[:] *= b.uniform(.75,1.15)
        theta = np.deg2rad(b.uniform(-.14,.14))
        m.cam_quat[0] = [np.cos(theta/2),0,0,np.sin(theta/2)]
    d = mj.MjData(m)
    # Allow gravity to settle everything. No writes to object coordinates.
    mj.mj_step(m, d, nstep=round(.12/m.opt.timestep))
    mj.mj_forward(m,d)
    judge = mod.Judge(m,d,c,ood,**({"shove":True} if task=="shoves" else {}))
    return m,d,judge


class Experiment:
    def __init__(self, task, ood, seed, camera, observer=None, capture=False):
        self.task, self.ood, self.seed = task, bool(ood), int(seed)
        self.m, self.d, self.judge = world(task, ood, seed)
        self.start = self.d.time
        self.cam, self.observer = camera, observer
        self.arm = robot.Arm(self.m, self.d, self.tick, self.guard)
        self.capture = capture
        self.views, self.actions, self.images = [], [], []
        self.deepest = 0.
        self.collision = False
        self.penetrating = None
        self.arm_ids = np.array([int(n[3])+1 if n.startswith("arm") else 0
                                for n in [self.m.geom(i).name for i in range(self.m.ngeom)]],
                                dtype=np.uint8)
        self.arm_ids[self.m.geom("table").id] = 3
        x = self.arm_ids[:, None]
        self.forbidden = (x != self.arm_ids) & (x != 0) & (self.arm_ids != 0)

    def guard(self):
        # Audit every 2 ms of the controlled episode, including the final rest.
        # Forbid arm/arm and arm/table contacts, not just large penetrations.
        if not self.d.ncon:
            return
        contacts = self.d.contact
        depth = -contacts.dist.min()
        if depth > self.deepest:
            self.deepest = float(depth)
            if self.capture:
                i = contacts.dist.argmin()
                self.penetrating = [round(self.d.time-self.start,3),
                                    *[self.m.geom(g).name for g in contacts.geom[i]]]
        if self.forbidden[contacts.geom1,contacts.geom2].any():
            self.collision = True

    def tick(self):
        m,d = self.m,self.d
        self.judge.tick()
        if self.observer:
            self.observer(m,d)

    def see(self):
        # The wrapper never renders auxiliary channels. The next timestep's
        # RGB is the only new observation after the requested movement.
        image = self.cam(self.m, self.d)
        if self.capture:
            self.views.append(round(self.d.time-self.start,4))
            self.images.append(image.copy())
        return image

    def move(self, arm,x,y,z,yaw,gap,seconds,roll=0.):
        if self.d.time-self.start+seconds > LIMIT+1e-7:
            raise TimeoutError("Virtual time budget exceeded")
        if not (-.36<=x<=.36 and -.29<=y<=.33 and 0<=z<=.36):
            raise ValueError("Outside workspace")
        if self.capture:
            self.actions.append([round(self.d.time-self.start,4),arm,x,y,z,yaw,gap,seconds,roll])
        self.arm.move(arm,x,y,z,yaw,gap,seconds,roll)

    def settle(self):
        d,m = self.d,self.m
        for _ in range(round(SETTLE/.01)):
            for _ in range(round(.01/m.opt.timestep)):
                mj.mj_step(m,d)
                self.guard()
            self.tick()

    def run(self, worker):
        error = None
        try:
            worker.play(self.see,self.move)
        except Exception as exc:
            error = f"{type(exc).__name__}: {exc}"[:180]
        elapsed = self.d.time-self.start
        self.settle()
        score = self.judge.score()
        warnings = int(sum(w.number for w in self.d.warning))
        valid = (not error and not self.collision and not warnings and
                 np.isfinite(self.d.qpos).all() and np.isfinite(self.d.qvel).all()
                 and self.deepest <= .002 and 0 <= elapsed <= LIMIT+.001)
        result = dict(task=self.task, shifted=self.ood, seed=self.seed,
                      **worker.last, seconds=round(elapsed,4),
                      penetration_mm=round(1000*self.deepest,4), arms_hit=self.collision,
                      warnings=warnings, error=error, score=score, ok=bool(score["ok"] and valid))
        return result

    def save(self, dst, row):
        from PIL import Image
        dst = Path(dst)
        dst.mkdir(parents=True, exist_ok=True)
        (dst/"record.json").write_text(json.dumps(row,indent=2),encoding="utf-8")
        (dst/"control.json").write_text(json.dumps(dict(frames_s=self.views,actions=self.actions,
                                              max_contact=self.penetrating),indent=1),encoding="utf-8")
        for i,frame in enumerate(self.images):
            Image.fromarray(frame).save(dst/f"rgb-{i:02d}.png")
        Image.fromarray(self.cam(self.m,self.d)).save(dst/"terminal.png")


if __name__ == '__main__':
    import argparse
    from isolated import Worker
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('task', choices=TASKS)
    p.add_argument('--ood', action='store_true')
    p.add_argument('--seed', type=int, default=1)
    p.add_argument('--policy',type=Path,default=ROOT/"policy.py")
    p.add_argument('--out', type=Path)
    p.add_argument('--local', action='store_true', help="in-process debugging only")
    args = p.parse_args()
    cam = Camera()
    try:
        with Worker(args.policy, in_process=args.local) as w:
            ex = Experiment(args.task,args.ood,args.seed,cam,capture=bool(args.out))
            row = ex.run(w)
            print(json.dumps(row, indent=2))
            if args.out:
                ex.save(args.out,row)
    finally:
        cam.close()
