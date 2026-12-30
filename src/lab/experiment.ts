import type { Controller, Frame, Policy, SimConfig, SimEvent, Simulation } from '../contract'
import { compilePolicy, parsePolicy, PolicyError } from '../policy'
import { Drive, at, challenge, type Scenario } from './track'

export interface Experiment { scenario: Scenario; policy: Policy }
export type Result = NonNullable<Frame['result']>
export interface TestPair { name:string; before:Result; after:Result }
export interface Evaluation { pairs:TestPair[]; accepted:boolean }

export class Run {
  readonly drive: Drive
  frame: Frame

  constructor(private sim:Simulation, public spec:Experiment, override?:Controller) {
    const {scenario:s, policy:p} = spec
    this.drive=new Drive(s)
    const config:SimConfig={
      anchor:at(s,0), start:this.drive.start(), steps:p.steps, height:p.height??.4, twin:s.twin,
      seed:s.seed, onBlocked:p.onBlocked??'reroute', retries:p.retries??1,
      offset:{ orange:s.stands[0],red:s.stands[1] },
    }
    this.frame=sim.reset(config,override??compilePolicy(p))
  }
  next() {
    if (this.frame.result) return this.frame
    this.frame=this.sim.step(this.drive.next())
    if (this.frame.t >= 32 && !this.frame.result) {
      this.frame={...this.frame,phase:'failure',result:{success:false,reason:'Trial timed out'}}
    }
    return this.frame
  }
  finish(record?: Frame[]): Result {
    record?.push(this.frame)
    while (!this.frame.result) {
      const frame=this.next()
      record?.push(frame)
    }
    return this.frame.result
  }
}

export function validateScenes(s:Scenario,policy?:Policy):[string,Scenario][] {
  const straight = challenge((s.seed^0xa98d)>>>0,'line')
  const bend = challenge((s.seed^0xc23b)>>>0,'bend')
  const blocked = challenge((s.seed^0x776a)>>>0,'line')
  const toss=policy?.steps.some(step=>step.motion==='toss')
  const whiteOnly=toss&&policy?.steps.length===1
  if(s.twin||toss)straight.twin=bend.twin=blocked.twin=true
  // A stationary twin cup at the center rail (Y near 0) is outside a
  // throw's safe lane. Park white at the regular reachable stand instead.
  const parked:Scenario={...straight,track:'still',speed:0,twin:toss?false:straight.twin}
  // The white rail only mirrors Y, so bending the blue rail does not curve
  // white's path. Give a lone throw a change of direction while carrying.
  if(whiteOnly)bend.events=[{tick:143,kind:'reverse'}]
  blocked.events=whiteOnly?[{tick:116,kind:'speed',speed:.59}]:
    [{tick:99,kind:'barrier',up:true},{tick:198,kind:'barrier',up:false}]
  return [
    ['Same input',s], ['Stationary',parked],
    ['New starting point',straight], ['Opposite direction',{...straight,direction:straight.direction===1?-1:1}],
    [whiteOnly?'Direction change':'Curved path',bend], [whiteOnly?'Speed change':'Raised barrier',blocked],
  ]
}

export function evaluateRepair(sim:Simulation, spec: Experiment, candidate:Policy, onPair?:(pair:TestPair)=>void,record?:Frame[]): Evaluation {
  // Validate even when called outside the editor/model paths. An unchanged
  // control is a valid comparison and should still produce six paired results.
  const original=parsePolicy(spec.policy)
  const proposed=parsePolicy(candidate)
  if(JSON.stringify(original.steps)!==JSON.stringify(proposed.steps)) throw new PolicyError('Repair changed the mission')
  if(original.height!==proposed.height) throw new PolicyError('Repair changed height')
  const pairs=validateScenes(spec.scenario,original).map(([name,scenario],index)=>{
    const before=new Run(sim,{scenario,policy:original}).finish()
    const after=new Run(sim,{scenario,policy:proposed}).finish(index===0?record:undefined)
    const pair={name,before,after}
    onPair?.(pair)
    return pair
  })
  const accepted=!pairs[0].before.success && pairs[0].after.success && pairs.every(p=>!p.before.success||p.after.success)
  return {pairs,accepted}
}

/** Compare the transfer that failed, even when the repair unlocks later
 * transfers. Events carry the step ID across transitions to the next ball. */
export function comparedDrop(before:Frame[]|undefined, after:Frame[]) {
  const step=before?.at(-1)?.step ?? after.at(-1)?.step ?? 0
  function measure(frames:Frame[]) {
    let index=-1, release:SimEvent|undefined, error:number|undefined
    for(const [i,frame] of frames.entries()) {
      for(const event of frame.events) {
        if(event.step!==step) continue
        if(event.type==='release'){index=i;release=event}
        if(event.type==='rim') error=event.value
      }
    }
    return { index, at:release?.t, ball:release?.detail, error }
  }
  const prior=measure(before??[]), next=measure(after)
  const releases=[prior.index,next.index].filter(i=>i>=0)
  const first=releases.length?Math.min(...releases):after.length-1
  return { step, prior, next, start:Math.max(0,first-42) }
}

/** Keep the failure prompt small. It contains no path, seed, or withheld scenario. */
export function trace(frames: Frame[]) {
  const last=frames.at(-1)!
  const events=frames.flatMap(f=>f.events)
  const pick=(f:Frame|undefined)=>{
    const o=f?.observation
    if (!o) return undefined
    return {at:f!.t, cup:[o.cupX,o.cupY],v:[o.vx,o.vy],a:[o.ax,o.ay],ball:[o.ballX,o.ballY,o.ballZ],
      velocity:[o.ballVx,o.ballVy,o.ballVz],openingDelay:o.delay,rim:o.rim,clearance:o.clearance,anchor:[o.anchorX,o.anchorY],
      ...(o.swing ? {swing:o.swing} : {})}
  }
  const find=(kind:string)=>frames.findLast(f=>f.events.some(e=>e.type===kind && e.step===last.step))
  const hover=frames.filter(f=>f.step===last.step && f.observation?.ready)
  const closest=hover.reduce<Frame|undefined>((best,f)=>{
    const miss=(frame?:Frame)=>{
      const o=frame?.observation
      return o ? Math.hypot(o.ballX-o.cupX,o.ballY-o.cupY):Infinity
    }
    return miss(f)<miss(best)?f:best
  },undefined)
  const record={
    reason:last.result?.reason, failedStep:last.step, distanceAtRim:last.result?.error,
    events:events.slice(-14).map((e:SimEvent)=>[e.type,e.t,e.value??e.detail]),
    // A toss commits at swing start. The servo opens the fingers later,
    // at which point the program can no longer revise the throw.
    nearestWhileHolding:pick(closest), swingStart:pick(find('swing')),
    release:pick(find('release')), rimCrossing:pick(find('rim')),
  }
  return JSON.parse(JSON.stringify(record,(_k,v)=>typeof v==='number'?+v.toFixed(5):v))
}
