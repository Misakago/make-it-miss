import type {Frame,Observation,Policy} from '../contract'
import {compilePolicy,parsePolicy} from '../policy/program'
import {isPractice} from '../policy/practice'

const median=(xs:number[])=>{
  const a=xs.slice().sort((l,r)=>l-r)
  return (a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])*.5
}
const round=(x:number,places:number)=>Number(x.toFixed(places))
export interface Fit {
  observations:number
  windows:number
  amplitude:number
  launchZ:number
  launchVz:number
  chosen:number
  forecasts:{order:number;rmseMm:number}[]
}

/**
 * Offline program revision on one completed trace. No Scenario, Drive, rigid
 * body poses, seed, future event queue or validation episodes enter this code.
 * Start with constant acceleration. Infer a harmonic correction from the cup
 * history and rank its truncations on a later slice of the same recording.
 * This is candidate selection. The contact runs in evaluateRepair are the gate.
 */
export function learnThrow(before:Policy,log:Pick<Frame,'observation'|'phase'|'events'|'result'|'t'|'step'>[]):{policy:Policy;fit:Fit}|null {
  const last=log.at(-1)
  if(last?.result?.reason!=='Missed cup'||before.steps[last.step]?.motion!=='toss')return null
  if(last.result.success||!isPractice(before))return null
  const events=log.flatMap(f=>f.events).filter(e=>e.step===last.step)
  const start=events.find(e=>e.type==='swing')
  const out=events.find(e=>e.type==='detach')
  if(!start||!out||out.t<=start.t)return null

  // Estimate launch conditions using only the first 80 ms of free flight,
  // well before a possible contact with the cup or a miss at the rim.
  const flight=log.filter(f=>f.step===last.step&&f.observation&&f.phase==='flight'&&f.t>=out.t && f.t<=out.t+.08)
  if(flight.length<5)return null
  const launchVz=round(median(flight.map(f=>{
    const o=f.observation!
    return o.ballVz+o.g*(f.t-out.t)
  })),3)
  const launchZ=round(median(flight.map(f=>{
    const o=f.observation!, dt=f.t-out.t
    return o.ballZ-launchVz*dt+.5*o.g*dt*dt
  })),4)

  const trace=log.filter(f=>f.step===last.step&&f.t<start.t&&f.observation)
  const cut=Math.floor(trace.length/2)
  const estimates:number[]=[]
  // For sinusoidal travel, a = -w² (y-y0). Acceleration is a second
  // difference centered one observation earlier. Velocity sits halfway.
  for(let i=1;i<cut;i++){
    const dt=trace[i].t-trace[i-1].t
    const {cupY,anchorY,vy,ay}=trace[i].observation!
    const z=cupY-anchorY
    if(dt<=0||Math.abs(z-vy*dt)<.015||Math.abs(ay)<.01)continue
    const w2=-ay/(z-vy*dt)
    if(w2<=0||w2*dt*dt>=1)continue
    estimates.push(Math.sqrt(vy*vy/w2+(z-.5*dt*vy)**2/(1-.25*dt*dt*w2)))
  }
  if(estimates.length<32)return null
  const amplitude=round(median(estimates),4)
  const noise=median(estimates.map(a=>Math.abs(a-amplitude)))
  if(!Number.isFinite(amplitude)||amplitude<.01||noise>amplitude*.05)return null

  // One candidate per Taylor order. Jerk and snap use the observed rate,
  // so changing speed does not require a lookup by trial or a release clock.
  const candidates:Policy[]=[parsePolicy(before)]
  for(const order of [2,3,4,5,6]){
    const {h,line,t,x,y,miss}=before.let
    const terms=['vy / 6','ay * t / 24','-w2 * vy * t * t / 120','-w2 * ay * t * t * t / 720']
    const correction=terms.slice(0,order-2).join(' + ').replaceAll('+ -','- ')
    const dynamics=order<3?{}:{
      w2:`(vy * vy - ay * (cupY - anchorY)) / (${amplitude} * ${amplitude})`,
      drift:`w2 * t * t * t * (${correction})`,
    }
    candidates.push(parsePolicy({
      ...before,
      let:{
        h,line,vz0:String(launchVz),
        flight:`(vz0 + sqrt(vz0 * vz0 + 2 * g * (${launchZ} - rim))) / g`,
        t,...dynamics,x,
        y:y+(order<3?'':' - (swing ? drift : 0)'),miss,
      },
    }))
  }

  // Past validation windows never straddle the fit boundary or the swing.
  // Score the different lookaheads at one common reference horizon, from
  // the fitted launch, known swing lead time and ballistic flight model.
  const reference=compilePolicy(candidates[1])(trace[0].observation!).vars?.t
  if(typeof reference!=='number'||!Number.isFinite(reference))return null
  const checks:{o:Observation;y:number}[]=[]
  for(const frame of trace.slice(cut)){
    const future=frame.t+reference
    const j=trace.findIndex(f=>f.t>=future)
    if(j<1)break
    const a=trace[j-1],b=trace[j]
    const u=(future-a.t)/(b.t-a.t)
    checks.push({o:frame.observation!,y:(1-u)*a.observation!.cupY+u*b.observation!.cupY})
  }
  if(checks.length<20)return null
  const forecasts=candidates.map((policy,i)=>{
    const act=compilePolicy(policy)
    const squares=checks.map(({o,y})=>(Number(act(o).vars?.y)-y)**2)
    const rmseMm=round(1000*Math.sqrt(squares.reduce((a,b)=>a+b)/checks.length),3)
    return {order:i===0?2:i+1,rmseMm}
  })
  if(forecasts.some(f=>!Number.isFinite(f.rmseMm)))return null
  let chosen=0
  // Pay for additional terms only when they save at least one millimetre.
  for(let i=1;i<candidates.length;i++){
    if(forecasts[i].rmseMm+1<forecasts[chosen].rmseMm)chosen=i
  }
  if(!chosen||forecasts[chosen].rmseMm>.8*forecasts[0].rmseMm)return null
  return {
    policy:parsePolicy(candidates[chosen],before),
    fit:{chosen,observations:estimates.length,windows:checks.length,amplitude,launchZ,launchVz,forecasts:forecasts.slice()},
  }
}
