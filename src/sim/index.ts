import {
  GEOMETRY as G, type Controller, type Decision, type Frame, type MissionStep, type Observation,
  type Phase, type SimConfig, type SimEvent, type Simulation, type StepInput, type Vec2, type Vec3,
} from '../contract'
import { Plant, clamp, dt } from './plant'
import { swingArc } from './swing'

// Measured time to first contact-free substep with the 50 mm sphere.
const initialSeparationDelay = .003

export async function createSim(): Promise<Simulation> {
  return new Episode(await Plant.create())
}

function distance(a: Vec3, b: Vec3) {
  return Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
}

interface Segment {
  from: Vec3
  to: Vec3
  ticks: number
  k: number
}

function trajectory(s: Segment, k: number): Vec3 {
  const u = Math.min(k/s.ticks,1)
  const a = u*u*u*(10+u*(6*u-15))
  return s.from.map((f,i) => f + (s.to[i]-f)*a) as Vec3
}

function obstructed(p: Vec3) {
  // Expand the slide separately by the payload, jaws and wider palm.
  const dx = Math.abs(p[0]-G.barrier[0]) - G.barrierSize[0]/2
  const dy = Math.abs(p[1]-G.barrier[1]) - G.barrierSize[1]/2
  const z = p[2]-G.barrierSize[2]
  return (z < .037 && dx < .036 && dy < .054) ||
    (z < -.016 && dx < .043 && dy < .118)
}

export class Episode implements Simulation {
  private config!: SimConfig
  private controller!: Controller
  private ticks = 0
  private index = 0
  private attempt = 0
  private started = 0
  private since = 0
  private phase: Phase = 'idle'
  private events: SimEvent[] = []
  private result?: Frame['result']
  private observation?: Observation
  private decision?: Decision
  private setpoint!: Vec3
  private route: Segment[] = []
  private closed = false
  private lost = 0
  private recovering = false
  private releaseAt = 0
  private detachment = initialSeparationDelay
  private entryError?: number
  private stable = 0
  private blocked = false
  private previousBall!: Vec3
  private previousCup!: Vec2

  constructor(private plant: Plant) {}

  private get task() { return this.config.steps[this.index] }
  private get t() { return this.ticks/100 }
  private get age() { return this.ticks - this.since }
  private get ball() { return this.plant.ball(this.task.ball) }
  private get white() { return this.task.cup === 'white' }
  private get cup() { return this.plant[this.task.cup] }
  private get anchor(): Vec2 {
    if (!this.white) return this.config.anchor
    return this.config.twin ? [G.white[0],-this.config.anchor[1]] : G.white
  }
  private get height() { return clamp(this.config.height, .21, .44) }
  private get toss() { return this.task.motion==='toss' }
  private get arc() { return swingArc(this.decision?.aim[1]??this.anchor[1]) }

  reset(config: SimConfig, controller: Controller) {
    this.config = config
    this.controller = controller
    this.events = []
    this.ticks = this.index = 0
    this.result = this.observation = this.decision = undefined
    const b = this.task.ball
    const [x,y] = config.offset?.[b] ?? [0,0]
    this.setpoint = [G[b][0]+x,G[b][1]+y,.18]
    this.plant.reset(config,this.setpoint)
    this.detachment = initialSeparationDelay
    this.begin()
    return this.frame()
  }

  private begin() {
    this.attempt = 0
    this.started = this.ticks
    this.closed = this.blocked = this.recovering = false
    this.entryError = undefined
    this.stable = this.lost = 0
    this.observation = this.decision = undefined
    this.pick()
  }

  private pick() {
    this.phaseTo('approach')
    const [x,y,z] = this.ball
    this.route = []
    if (this.index > 0 || this.attempt > 0) {
      if (this.setpoint[2] < .16) this.move([this.setpoint[0],this.setpoint[1],.18],48)
      this.move([x,y,.30])
    }
    this.move([x,y,z],46,.62)
    this.move([x,y,z],9)
  }

  private move(to: Vec3, min = 24, meanSpeed = .405) {
    const from = this.route.at(-1)?.to ?? this.setpoint
    const ticks = Math.max(min, Math.ceil(100 * distance(from,to) / meanSpeed))
    this.route.push({ from, to, ticks, k:0 })
  }

  private phaseTo(phase: Phase) {
    this.phase = phase
    this.since = this.ticks
  }

  private event(type:string, detail?:string, value?:number, t = this.t) {
    this.events.push({type, detail, value, step:this.index, t:+t.toFixed(6)})
  }

  private frame(): Frame {
    return {
      t:this.t, phase:this.phase, step:this.index, events:this.events,
      bodies:this.plant.bodies(), observation:this.observation, decision:this.decision, result:this.result,
    }
  }

  private fail(reason: string) {
    this.phaseTo('failure')
    this.event('miss', reason, this.entryError)
    this.result = {success:false, reason, error:this.entryError}
  }

  private get aim(): Vec3 {
    if (this.toss) return this.arc.from
    const anchor = this.anchor
    const [x,y] = this.decision?.aim ?? anchor
    if (!Number.isFinite(x+y)) return [...anchor,this.height]
    return this.white
      ? [clamp(x,anchor[0]-.04,anchor[0]+.04),clamp(y,anchor[1]-.04,anchor[1]+.04),this.height]
      : [clamp(x,G.xMin,G.xMax),clamp(y,G.yMin,G.yMax),this.height]
  }

  private carry() {
    this.phaseTo('carry')
    const [x,y] = this.setpoint
    const goal = this.aim
    // Start down the clear transfer lane before crossing the cup's swept area.
    if (y < G.barrier[1] && goal[1] > G.barrier[1]) this.move([x, G.barrier[1], .198],40)
    this.move(goal,this.toss?45:52)
  }

  private watchObstacle(input: StepInput) {
    if (this.phase !== 'carry') return
    if (!input.barrier && this.plant.barrier < .13) return
    const s = this.route[0]
    if (!s) return
    const nearby = [0,5,10,15,20].some(k => obstructed(trajectory(s,s.k+k)))
    if (!nearby) return
    this.blocked = true
    this.phaseTo('avoid')
    this.event('blocked', this.config.onBlocked)
    this.route = []
    const [x,y] = this.setpoint
    // A late slide command can put a waiting hand directly above the rail.
    // Back out vertically before holding or retreating in that situation.
    const overRail = obstructed(this.setpoint) || obstructed(this.ball)
    if (overRail || this.config.onBlocked === 'reroute') this.move([x,y,.325],42)
    if (this.config.onBlocked === 'retreat') {
      this.move([x, y < G.barrier[1] ? -.247 : .13, overRail ? .325 : .205],35)
    } else if (this.config.onBlocked === 'reroute') {
      this.move(this.aim,50)
    }
  }

  private observe(input: StepInput) {
    const [ballX,ballY,ballZ] = this.ball
    const [ballVx,ballVy,ballVz] = this.plant.velocity(this.task.ball)
    const [anchorX,anchorY] = this.anchor
    const [cupX,cupY] = this.cup
    const [vx,vy] = this.white ? [0,this.config.twin ? -input.velocity[1] : 0] : input.velocity
    const [ax,ay] = this.white ? [0,this.config.twin ? -input.acceleration[1] : 0] : input.acceleration
    const ready = this.phase === 'hover' && this.age >= 10 &&
      this.lost === 0 && (this.toss ? distance(this.ball,this.aim)<.008 : Math.abs(ballZ-this.height)<.008)
    this.observation = {
      cupX,cupY,vx,vy,ax,ay,ballX,ballY,ballZ,ballVx,ballVy,ballVz,anchorX,anchorY,
      rim:G.rim, clearance:G.clearance, g:9.81, delay:this.detachment, ready,
      blocked:this.blocked, elapsed:(this.ticks-this.started)/100, step:this.index, attempt:this.attempt,
      ...(this.toss?{swing:this.arc.ticks/200}:{}),
    }
    // Keep the actual command and its prediction on screen after opening.
    // No policy evaluation can influence the motion of the falling ball.
    if (this.phase === 'flight' || this.phase === 'release' || this.phase === 'settle') return
    if (this.phase==='swing') {
      if (this.age===this.arc.ticks/2) this.release()
      return
    }
    this.decision = this.controller(this.observation)
    if (ready && this.decision.release) {
      if (!this.toss) return this.release()
      // The expression commits a throw. The hand follows through while the
      // ball flies. No velocity or force is written to the ball on release.
      const {to,ticks}=this.arc
      this.route.push({from:this.setpoint,to,ticks,k:0})
      this.phaseTo('swing')
      this.event('swing',this.task.ball)
    }
  }

  private release() {
    this.phaseTo('release')
    this.closed = false
    this.releaseAt = this.t
    this.previousBall = this.ball
    this.previousCup = this.cup
    this.event('release',this.task.ball)
  }

  private goodGrip() {
    const bits = this.plant.contacts(this.task.ball)
    return (bits & 3) === 3 && this.plant.gap > .040 && this.plant.gap < .055 &&
      distance(this.plant.pinch, this.ball) < .012
  }

  private disturb(kind: NonNullable<StepInput['disturbance']>) {
    const b = this.task.ball
    if (kind === 'nudge') {
      if (this.phase !== 'approach' && this.phase !== 'grasp') return
      if (this.plant.disturb(b,'nudge')) this.event('nudge',b)
    } else if (kind === 'slip' && this.phase === 'lift' && this.goodGrip()) {
      // Limit the pull to a low, centered lift directly above the support.
      // Only subsequent contact readings can trigger a slip or a retry.
      const [x,y,z] = this.ball
      const [sx,sy] = this.plant.position(b+'Stand')
      if (z < .050 || z > .100 || Math.hypot(x-sx,y-sy) > .012) return
      if (this.plant.disturb(b,'pull')) this.event('pull',b)
    }
  }

  private inspectGrip() {
    const good = this.goodGrip()
    if (this.phase === 'grasp') {
      if (this.age < 19) return
      if (good) {
        this.event('grasp',this.task.ball,this.plant.gap)
        this.phaseTo('lift')
        this.move([this.setpoint[0],this.setpoint[1],.19],49)
      } else if (this.age > 45) this.lostGrip('Empty grasp')
    } else if (this.closed) {
      this.lost = good ? 0 : this.lost+1
      if (this.lost >= 6) this.lostGrip('Ball slipped')
    }
  }

  private lostGrip(reason:string) {
    const [x,y,z] = this.ball
    this.event('slip',reason)
    if (this.attempt >= this.config.retries || z > .055 || x < .60 || x > .65 || Math.abs(y) > .30) {
      this.fail(reason)
      return
    }
    this.attempt++
    this.event('retry',this.task.ball,this.attempt)
    this.closed = this.blocked = false
    this.lost = 0
    this.recovering = true
    this.phaseTo('approach')
    this.route = []
    this.move([this.setpoint[0],this.setpoint[1],.205],50)
  }

  private reacquire() {
    // Opening the jaws can displace an off-centre ball. Do not reuse the
    // pose from the failed grasp. Wait for it to stop and measure again.
    const [x,y,z] = this.ball
    if (this.age > 230 || x < .587 || x > .674 || Math.abs(y) > .33) {
      this.fail('Ball outside pickup area')
      return
    }
    if (Math.hypot(...this.plant.velocity(this.task.ball))>.003 || z>.044) return
    if (this.plant.barrier > .05 && obstructed([x,y,z])) return
    this.recovering = false
    this.pick()
  }

  private earlierBallEscaped() {
    for (let i=0; i<this.index; i++) {
      const { ball, cup } = this.config.steps[i]
      const [x,y] = this.plant[cup]
      const p = this.plant.ball(ball)
      if (Math.hypot(p[0]-x,p[1]-y) > G.cupRadius + G.ballRadius) return true
    }
    return false
  }

  /** Called at physics frequency while releasing. Detect the first empty
   * hand and interpolate the plane crossing without editing either body. */
  private sample = (elapsed:number) => {
    const t = this.t + elapsed
    if (this.phase === 'release' && !(this.plant.contacts(this.task.ball) & 3)) {
      // Contact data belongs to the start of MuJoCo's integration step.
      this.detachment = +(t-dt-this.releaseAt).toFixed(6)
      this.event('detach',this.task.ball,this.detachment,t-dt)
      this.phaseTo('flight')
    }
    const b = this.ball, c = this.cup, p = this.previousBall, q = this.previousCup
    if (this.entryError === undefined && b[2] <= G.rim && p[2] > G.rim) {
      const u = (p[2]-G.rim)/(p[2]-b[2])
      const err = (i:0|1) => (1-u)*(p[i]-q[i]) + u*(b[i]-c[i])
      this.entryError = Math.hypot(err(0),err(1))
      this.event('rim',this.task.cup,this.entryError,t-(1-u)*dt)
      this.phaseTo('settle')
    }
    this.previousBall = b
    this.previousCup = c
  }

  private retained({ball,cup}:MissionStep) {
    const [x,y,z] = this.plant.ball(ball)
    const [cx,cy] = this.plant[cup]
    return Math.hypot(x-cx,y-cy) <= G.clearance+.002 &&
      z >= G.ballRadius && z < G.rim-G.ballRadius && Math.abs(this.plant.velocity(ball)[2]) < .18
  }

  private settle() {
    // For the moving pair both catches must remain secure throughout the
    // final 0.5 seconds. The first ball is still a free body on its drive.
    let inCup = this.retained(this.task)
    if (this.config.twin) {
      for (let i=0; i<this.index; i++) inCup = inCup && this.retained(this.config.steps[i])
    }
    this.stable = inCup ? this.stable + 1 : 0
    if (this.stable >= 51 && this.entryError! < G.clearance+G.ballRadius) {
      this.event('caught',this.task.cup,this.entryError)
      if (this.index + 1 === this.config.steps.length) {
        this.phaseTo('success')
        this.result = {success:true,reason:'Ball retained for 0.5 s',error:this.entryError}
      } else {
        this.index++
        this.begin()
      }
    } else if (this.age >= 40) {
      const [x,y] = this.ball
      const [cx,cy] = this.cup
      if (this.age > 145 || Math.hypot(x-cx,y-cy)>.11) this.fail('Missed cup')
    }
  }

  step(input: StepInput): Frame {
    this.events = []
    if (this.result) return this.frame()
    if (input.disturbance) this.disturb(input.disturbance)
    this.watchObstacle(input)
    if (this.route.length) {
      const s = this.route[0]
      this.setpoint = trajectory(s,++s.k)
      if (s.k === s.ticks) this.route.shift()
    } else if (this.phase === 'hover') {
      const to = this.aim, from = this.setpoint
      const u = Math.min(1,.0028 / Math.max(1e-9,distance(from,to)))
      this.setpoint = from.map((f,i) => f + (to[i]-f)*u) as Vec3
    }

    const dropping = this.phase === 'release' || this.phase === 'flight'
    this.plant.tick(this.setpoint,this.closed,input.cup,input.barrier,dropping ? this.sample : undefined)
    this.ticks++
    if (this.earlierBallEscaped()) {
      this.fail('Earlier ball escaped')
      return this.frame()
    }
    if (this.closed) this.inspectGrip()
    if (!this.route.length) {
      if (this.phase === 'approach' && this.recovering) this.reacquire()
      else if (this.phase === 'approach') {
        this.phaseTo('grasp')
        this.closed = true
      } else if (this.phase === 'lift') {
        this.event('lift',this.task.ball)
        this.carry()
      } else if (this.phase === 'avoid' && this.blocked) {
        if (this.config.onBlocked === 'reroute' || (!input.barrier && this.plant.barrier < .12)) {
          this.blocked = false
          this.event('clear',this.config.onBlocked)
          if (this.config.onBlocked === 'reroute') this.phaseTo('hover')
          else this.carry()
        } else if (this.age > 400) this.fail('Blocked path')
      } else if (this.phase === 'carry') this.phaseTo('hover')
    }
    if (this.phase === 'settle') this.settle()
    else if (this.phase === 'hover' && this.age > 700) this.fail('No release window')
    else if (dropping && this.t - this.releaseAt > 1.5) this.fail('Ball did not cross the rim')
    if (!this.result) this.observe(input)
    return this.frame()
  }

  dispose() { this.plant.dispose() }
}
