import { GEOMETRY as G, type Vec2, type StepInput } from '../contract'

export type Track = 'line' | 'wave' | 'bend' | 'draw' | 'still'
type Disturbance = { tick:number; kind:NonNullable<StepInput['disturbance']> }
export type Intervention = { tick: number; kind:'reverse' } | Disturbance |
  { tick: number; kind:'barrier'; up:boolean } | { tick:number; kind:'speed'; speed:number }
export const isDisturbance = (e:Intervention):e is Disturbance => e.kind==='nudge'||e.kind==='slip'
export interface Scenario {
  seed: number
  track: Track
  /** In two-lane mode the white cup moves oppositely on a parallel rail. */
  twin?: boolean
  /** Peak speed along Y in m/s, before interventions. */
  speed: number
  /** Initial phase of the shuttle, in radians. */
  phase: number
  direction: 1|-1
  /** Lateral offsets in millimetres, evenly spaced along the travel axis. */
  sketch?: number[]
  /** The public target mark, perturbed in paired evaluation. */
  center: Vec2
  /** Offsets of the two support rings, in metres. */
  stands: [Vec2, Vec2]
  events: Intervention[]
}
export const initialScenario = ():Scenario => ({
  seed: 23897, track:'line', speed:0.50, phase:.78, direction:1,
  center:[.46,0], stands:[[0,0],[0,0]], events:[],
})
export const clamp = (v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v))
export const offset = (a:Vec2,b:Vec2):Vec2=>[a[0]-b[0],a[1]-b[1]]
export const norm = (v:Vec2)=>Math.hypot(v[0],v[1])
const A = .295

/** Smooth a sketch using a cubic uniform B-spline with clamped ends.
 * The cup always travels on the line shown on the table, in both directions. */
function spline(sketch:number[],u:number) {
  const v=(u+1)*.5*(sketch.length-1)
  const i=Math.floor(v), q=v-i
  const k=(j:number)=>sketch[clamp(i+j,0,sketch.length-1)]
  return ((1-q)**3*k(-1)+(4-6*q*q+3*q**3)*k(0)+(1+3*q+3*q*q-3*q**3)*k(1)+q**3*k(2))/6
}
export function at(s:Scenario, u:number):Vec2 {
  let x=s.center[0]
  if (s.track==='wave') x+=.036*Math.sin(Math.PI*u)
  if (s.track==='bend') x+=.043*(1-Math.cos(Math.PI*u))*.5
  if (s.track==='draw' && s.sketch?.length) x+=spline(s.sketch,u)/1000
  return [clamp(x,G.xMin,G.xMax),s.center[1]+A*u]
}

export function pathPoints(s:Scenario): Vec2[] {
  return s.track==='still' ? [] : Array.from({length:91},(_,i)=>at(s,1-i/45))
}

export function standStill(s:Scenario):Scenario {
  return {...s,track:'still',events:s.events.filter(e=>e.kind==='barrier'||isDisturbance(e))}
}

/** Drive the cup independently of arm state. Only this object knows the route.
 * The controller receives current measured kinematics, never the path or next input. */
export class Drive {
  private phase: number
  private speed: number
  private rate: number
  private sign: 1|-1
  private previous: Vec2
  private velocity: Vec2 = [0,0]
  private barrier=false
  private tick=0
  private index=0
  constructor(public readonly scene:Scenario) {
    this.phase=scene.phase
    this.sign=scene.direction
    this.rate=this.speed=scene.speed
    this.previous=this.start()
  }
  start() {
    return at(this.scene,this.scene.track==='still' ? 0 : Math.sin(this.phase))
  }
  next(): StepInput {
    const s=this.scene
    this.tick++
    let disturbance:StepInput['disturbance']
    while (s.events[this.index] && s.events[this.index].tick<=this.tick) {
      const e=s.events[this.index++]
      if (e.kind==='barrier') this.barrier=e.up
      if (isDisturbance(e)) disturbance=e.kind
      if (e.kind==='speed') this.speed=e.speed
      if (e.kind==='reverse') this.sign=this.sign===1?-1:1
    }
    if(this.tick===1) this.rate*=s.direction
    this.rate+=clamp(this.sign*this.speed-this.rate,-.034,.034)
    this.phase+=this.rate/(100*A)
    const cup=this.start()
    const velocity:Vec2=[(cup[0]-this.previous[0])*100,(cup[1]-this.previous[1])*100]
    const acceleration:Vec2=this.tick===1 ? [0,0] : [
      (velocity[0]-this.velocity[0])*100,(velocity[1]-this.velocity[1])*100,
    ]
    this.previous=cup
    this.velocity=velocity
    const input:StepInput={cup,velocity,acceleration,barrier:this.barrier}
    if(disturbance) input.disturbance=disturbance
    return input
  }
}

/** Seeded scene generation. This is upstream of the perception boundary. */
export function rng(seed:number) {
  return ()=>{
    let x=seed+=0x6D2B79F5
    x=Math.imul(x^(x>>>15), x|1)
    x^=x+Math.imul(x^(x>>>7),x|61)
    return ((x^(x>>>14))>>>0)/4294967296
  }
}
export function challenge(seed:number,track?:Track):Scenario {
  const r=rng(seed)
  const d=(n:number)=>Math.round(n*10000)/10000
  const jitter=(limit:number)=>d((2*r()-1)*limit)
  const ring=():Vec2=>[d(.004+jitter(.005)),jitter(.009)]
  const s=initialScenario()
  s.seed=seed
  s.track=track??(['line','bend','wave'] as const)[Math.floor(3*r())]
  s.direction=r()<.5?1:-1
  s.speed=d(.28+.35*r())
  s.phase=d(r()*2*Math.PI)
  s.center=[d(.46+jitter(.008)),jitter(.023)]
  s.stands=[ring(),ring()]
  return s
}

export function addEvent(s:Scenario,change:Intervention) {
  if(isDisturbance(change) && s.events.some(isDisturbance)) return
  // Preserve stable order. Replace a speed change in the very same tick.
  if(change.kind==='speed' && s.events.at(-1)?.tick===change.tick && s.events.at(-1)?.kind==='speed')
    s.events.pop()
  s.events.push(change)
  s.events.sort((a,b)=>a.tick-b.tick)
}
