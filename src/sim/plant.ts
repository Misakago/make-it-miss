import loadMujoco, { type MainModule, type MjData, type MjModel } from '@mujoco/mujoco'
import { GEOMETRY as G, type BallId, type Pose, type SimConfig, type Vec2, type Vec3 } from '../contract'

const substeps = 10
export const dt = 0.01 / substeps
export const ballStartZ = 0.032
const jawDepth = 0.0584 + 0.0445
const shoulder = Math.hypot(0.316, 0.0825)
const forearm = Math.hypot(0.384, 0.0825)
const alpha = Math.atan2(0.0825, 0.316), beta = Math.atan2(0.0825, 0.384)
const gains = [4500, 4500, 3500, 3500, 2000, 2000, 2000]
export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

/** Elbow-out solution on the vertical-tool manifold. Shoulder yaw follows the
 * radius, with counter-rotation at the wrist to keep the jaws on the Y axis. */
export function joints([x, y, z]: Vec3): number[] {
  const yaw = Math.atan2(y, x)
  const r = Math.hypot(x, y) - 0.088
  const h = z + jawDepth + 0.107 - 0.333
  const cos = (r*r + h*h - shoulder*shoulder - forearm*forearm) / (2*shoulder*forearm)
  const angle = Math.acos(clamp(cos, -1, 1))
  const q2 = Math.atan2(r, h) - alpha - Math.atan2(forearm*Math.sin(angle), shoulder + forearm*cos)
  const q4 = -(angle + alpha + beta)
  return [yaw, q2, 0, q4, 0, q2-q4, yaw + Math.PI/4]
}

function ring(n: number, inner: number, outer: number, z: number, height: number): string {
  const r = (outer + inner) / 2
  const half = outer * Math.tan(Math.PI / n)
  return Array.from({ length: n }, (_, i) => {
    const a = 2 * Math.PI * i / n
    return `<geom type="box" size="${(outer-inner)/2} ${half} ${height/2}"
      pos="${r*Math.cos(a)} ${r*Math.sin(a)} ${z + height/2}" euler="0 0 ${a}"
      contype="2" conaffinity="1" />`
  }).join('\n')
}

function buildXML(panda: string, twin:boolean) {
  // A compound open cup: a floor and separate convex wall segments, never
  // a single convex hull across the mouth. The tray drive is independent.
  const cup = `<geom type="cylinder" size="${G.cupRadius} .004" pos="0 0 .004" contype="2" conaffinity="1"/>
      ${ring(28, G.clearance + G.ballRadius, G.cupRadius, 0, G.rim)}`
  const white = twin
    ? `<body name="white" pos="${G.white[0]} 0 0">
      <inertial pos="0 0 .06" mass="10" diaginertia=".1 .1 .1"/>
      <joint type="slide" axis="0 1 0" name="whiteY"/>
      ${cup}
    </body>`
    : `<body name="white" mocap="true" pos="${G.white.join(' ')} 0">${cup}</body>`
  const [bx,by,bz] = G.barrierSize
  const station = `
    <geom name="table" type="plane" size="0 0 .05" contype="2" conaffinity="1"/>
    <body name="blue">
      <inertial pos="0 0 .06" mass="10" diaginertia=".1 .1 .1"/>
      <joint type="slide" axis="1 0 0" name="driveX"/>
      <joint type="slide" axis="0 1 0" name="driveY"/>
      ${cup}
    </body>
    ${white}
    <body name="barrier" gravcomp="1" pos="${G.barrier.join(' ')} ${-bz/2}">
      <joint type="slide" axis="0 0 1" name="slide" range="0 ${bz}"/>
      <inertial mass=".1" pos="0 0 0" diaginertia=".00062 .00053 .00011"/>
      <geom type="box" size="${bx/2} ${by/2} ${bz/2}" contype="2" conaffinity="1"/>
    </body>
    ${(['orange','red'] as const).map(id => `
    <body name="${id}Stand" mocap="true" pos="${G[id].join(' ')} 0">
      <geom type="cylinder" size="${G.standRadius} .0035" pos="0 0 .0035" contype="2" conaffinity="1"/>
      ${ring(10, .014, .020, .007, .004)}
    </body>
    <body name="${id}" pos="${G[id].join(' ')} ${ballStartZ}">
      <freejoint name="${id}Joint"/>
      <geom type="sphere" size="${G.ballRadius}" mass=".030" friction=".9 .002 .0008"
        condim="6" solref=".003 1" solimp=".95 .995 .001" priority="1"/>
    </body>`).join('')}
  `
  return panda.replace('<option integrator="implicitfast" />',
    `<option integrator="implicitfast" timestep="${dt}" cone="elliptic" impratio="40" iterations="30" />`)
    .replace('<body name="left_finger"', `<site name="pinch" pos="0 0 ${jawDepth}" /><body name="left_finger"`)
    .replace('</actuator>', `<position joint="slide" kp="800" kv="18" forcerange="-3 3"/></actuator>`)
    .replace('</worldbody>', station + '</worldbody>')
}

async function load() {
  if (typeof location === 'undefined') {
    const fs = await import(/* @vite-ignore */ 'node:fs/promises')
    return { mj: await loadMujoco(), xml: await fs.readFile('public/physics/panda.xml','utf8') }
  }
  const [wasm, response] = await Promise.all([
    import('@mujoco/mujoco/mujoco.wasm?url'), fetch(new URL('/physics/panda.xml',location.origin))
  ])
  if (!response.ok) throw new Error('Could not load the Panda collision model')
  const [mj, panda] = await Promise.all([
    loadMujoco({ locateFile: () => new URL(wasm.default,location.origin).href }), response.text(),
  ])
  return { mj, xml:panda }
}
let library: ReturnType<typeof load> | undefined

const vec = (a: Float64Array, i: number): Vec3 => [a[i],a[i+1],a[i+2]]
const names = ['link0','link1','link2','link3','link4','link5','link6','link7',
  'hand','left_finger','right_finger','blue','white','barrier','orange','red','orangeStand','redStand']

type World = { twin:boolean; m:MjModel; d:MjData }

export class Plant {
  static async create() {
    const { mj, xml } = await (library ??= load())
    return new Plant(mj, xml)
  }

  private readonly worlds = new Map<boolean,World>()
  private world!:World
  get m() { return this.world.m }
  get d() { return this.world.d }
  readonly ids: Record<string,number> = {}
  private readonly v: Record<string,number> = {}
  private readonly q: Record<string,number> = {}
  private readonly mocap: Record<string,number> = {}
  private readonly hidden = new Set<string>()
  private previous: number[] = []
  cup: Vec2 = [0,0]
  private slideTarget = 0
  private push?: { axis:number; remaining:number }

  private constructor(readonly mj: MainModule, private readonly xml:string) {
    this.selectWorld(false)
  }

  // Keep the original number of degrees of freedom for single-drive runs.
  // Compile the second rail lazily and reset every state on a mode change.
  private selectWorld(twin:boolean) {
    if (this.world?.twin === twin) return
    let world = this.worlds.get(twin)
    if (!world) {
      const m = this.mj.MjModel.from_xml_string(buildXML(this.xml,twin))
      world = {twin,m,d:new this.mj.MjData(m)}
      this.worlds.set(twin,world)
    }
    this.world = world
    const {m} = world
    for (const name of names) {
      const body = m.body(name)
      this.ids[name] = body.id
      this.mocap[name] = m.body_mocapid[body.id] * 3
      const j = m.body_jntadr[body.id]
      if (j >= 0) {
        this.v[name] = m.jnt_dofadr[j]
        this.q[name] = m.jnt_qposadr[j]
      }
      body.delete()
    }
  }

  dispose() {
    for (const {m,d} of this.worlds.values()) {
      d.delete()
      m.delete()
    }
    this.worlds.clear()
  }

  reset(config: SimConfig, start: Vec3) {
    this.selectWorld(!!config.twin)
    const {mj,m,d} = this
    mj.mj_resetData(m,d)
    this.push = undefined
    this.previous = joints(start)
    d.qpos.set([...this.previous,.04,.04])
    d.ctrl.set([...this.previous,255])
    this.cup = [...config.start]
    d.qpos.set(this.cup, this.q.blue)
    this.slideTarget = 0
    this.hidden.clear()
    // Park unused equipment outside the table at reset. Render filtering
    // alone would leave invisible colliders in the way of a missed throw.
    if (this.world.twin) {
      d.qpos[this.q.white] = -this.cup[1]
    } else if (!config.steps.some(s => s.cup === 'white')) {
      this.hidden.add('white')
      d.mocap_pos[this.mocap.white] = 3
    }
    // Initial conditions only. After reset neither the policy nor the servo
    // can write a free joint: both balls are moved exclusively by forces.
    for (const b of ['orange','red'] as const) {
      const [dx, dy] = config.offset?.[b] ?? [0,0]
      const p = [G[b][0]+dx, G[b][1]+dy]
      if (!config.steps.some(s => s.ball === b)) {
        this.hidden.add(b)
        this.hidden.add(b+'Stand')
        p[0] = 4
      }
      d.mocap_pos.set(p, this.mocap[b+'Stand'])
      d.qpos.set(p, this.q[b])
    }
    mj.mj_forward(m,d)
  }

  position(name: string) { return vec(this.d.xpos, this.ids[name]*3) }
  ball(b: BallId) { return vec(this.d.qpos, this.q[b]) }
  velocity(b: BallId) { return vec(this.d.qvel, this.v[b]) }
  get pinch() { return vec(this.d.site_xpos, 0) }
  get gap(): number { return this.d.qpos[7] + this.d.qpos[8] }
  get barrier(): number { return this.d.qpos[this.q.barrier] }
  get blue(): Vec2 {
    const q = this.q.blue
    return [this.d.qpos[q],this.d.qpos[q+1]]
  }
  get white(): Vec2 {
    return this.world.twin ? [G.white[0],this.d.qpos[this.q.white]] : G.white
  }

  /** One force pulse at the ball's center of mass per world reset.
   * Sideways nudges point toward the middle of the table. */
  disturb(b: BallId, kind: 'nudge'|'pull'): boolean {
    if (this.push) return false
    const pull = kind === 'pull'
    const axis = 6 * this.ids[b] + (pull ? 2 : 1)
    this.push = {axis, remaining:Math.round((pull ? .050 : .020) / dt)}
    this.d.xfrc_applied[axis] = pull ? -5 : b === 'orange' ? .8 : -.8
    return true
  }

  /** Bit 1 = left pad, 2 = right pad, 4 = barrier against payload or tool. */
  contacts(b: BallId) {
    const {d, m, ids} = this
    if (!d.ncon) return 0
    const contacts = d.contact, bodies = m.geom_bodyid
    let bits = 0
    for (let i=0; i<d.ncon; i++) {
      const c = contacts.get(i)!
      const a = bodies[c.geom1], z = bodies[c.geom2]
      c.delete()
      const other = a===ids[b] ? z : z===ids[b] ? a : -1
      if (other===ids.left_finger) bits |= 1
      if (other===ids.right_finger) bits |= 2
      if (a===ids.barrier || z===ids.barrier) bits |= 4
    }
    contacts.delete()
    return bits
  }

  tick(p: Vec3, closed: boolean, cup: Vec2, raise: boolean, sample?: (t:number) => void) {
    const {d,m,mj} = this
    const target = joints(p)
    const dq = target.map((u,i) => (u-this.previous[i])/0.01)
    const dx = (cup[0]-this.cup[0])/.01, dy = (cup[1]-this.cup[1])/.01
    const qp = this.q.blue, vp = this.v.blue
    const { ctrl, qpos, qvel, qfrc_bias } = d
    for (let j=0; j<substeps; j++) {
      const t = j*dt
      // Position servos with feedforward velocity (kd/kp = 0.1 s in
      // Menagerie) and bias compensation. Joint ranges and torque limits
      // are enforced by the model and the payload is not compensated.
      for (let i=0; i<7; i++) {
        ctrl[i] = this.previous[i] + (t+.1)*dq[i] + qfrc_bias[i]/gains[i]
      }
      ctrl[7] = closed ? 0 : 255
      qvel[vp] = dx
      qvel[vp+1] = dy
      if (this.world.twin) qvel[this.v.white] = -dy
      this.slideTarget = clamp(this.slideTarget + (raise ? .9 : -.9)*dt, 0, G.barrierSize[2])
      ctrl[8] = this.slideTarget
      mj.mj_step(m,d)
      if (this.push?.remaining && --this.push.remaining === 0) this.d.xfrc_applied[this.push.axis] = 0
      // The drive is an external input. Remove the slider's tiny numerical
      // recoil so both controllers see the same prescribed path at every tick.
      qpos[qp] = j===substeps-1 ? cup[0] : this.cup[0] + (t+dt)*dx
      qpos[qp+1] = j===substeps-1 ? cup[1] : this.cup[1] + (t+dt)*dy
      if (this.world.twin) qpos[this.q.white] = -qpos[qp+1]
      sample?.(t + dt)
    }
    this.previous = target
    this.cup = [...cup]
  }

  bodies(): Record<string,Pose> {
    // mj_step computes kinematics before integrating the final substep.
    // Update just the transforms for a coherent, end-of-tick render frame.
    this.mj.mj_kinematics(this.m,this.d)
    const bodies: Record<string,Pose> = {}
    const x = this.d.xquat
    for (const name of names) {
      if (this.hidden.has(name)) continue
      const i = 4*this.ids[name]
      bodies[name] = { p:this.position(name), q:[x[i],x[i+1],x[i+2],x[i+3]] }
    }
    return bodies
  }
}
