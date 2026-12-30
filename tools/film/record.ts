import type { Frame } from '../../src/contract'
import { Episode } from '../../src/sim'
import { Plant } from '../../src/sim/plant'
import { Run, evaluateRepair } from '../../src/lab/experiment'
import { proposeRepair } from '../../src/sim/recover'
import { dualTransfer } from '../../src/lab/transfer'
import { pathPoints } from '../../src/lab/track'
import { preset } from '../../src/lab/challenges'

/** Run the public Teach the throw workflow. Sample the integrator after every
 * physics step. The camera can slow down without tweening any rigid bodies. */
export async function recordFilm() {
  const plant=await Plant.create()
  const tick=plant.tick.bind(plant)
  const sim=new Episode(plant)
  const training=preset('learn','en')
  const log:Frame[]=[]
  const miss=new Run(sim,training).finish(log)
  if(miss.success||miss.reason!=='Missed cup')throw Error('Training miss missing')
  const repair=proposeRepair(training.policy,log)
  if(!repair?.fit||!evaluateRepair(sim,training,repair.policy).accepted)throw Error('Rule rejected')
  const spec=dualTransfer(repair.policy)
  if(JSON.stringify(spec.policy.let)!==JSON.stringify(repair.policy.let))throw Error('Changed learned code')
  const samples:Frame['bodies'][]=[]
  const frames:Frame[]=[]
  try {
    const run=new Run(sim,spec)
    samples.push(plant.bodies())
    plant.tick=(pos,held,cup,up,observe)=>{
      tick(pos,held,cup,up,time=>{
        samples.push(plant.bodies())
        observe?.(time)
      })
    }
    run.finish(frames)
  }finally{plant.dispose()}

  const events=frames.flatMap(f=>f.events)
  const result=frames.at(-1)!.result!
  const count=samples.length-1
  const event=(type:string,step=0)=>{
    const match=events.findLast(e=>e.type===type&&e.step===step)
    if(!match)throw Error('Absent trial event '+type)
    return match
  }
  if(!result.success||count!==10040||event('swing',1).t!==8.83)throw Error('Trick shot failed')
  if(event('release').t!==5.1||event('release',1).t!==9.02||event('caught',1).t!==10.04)
    throw Error('Unexpected timing. Check the edit.')
  for(const [i,frame] of frames.entries()){
    if(JSON.stringify(frame.bodies)!==JSON.stringify(samples[i*10]))throw Error('Integrator mismatch at tick '+i)
  }
  const get=(seconds:number):Frame=>{
    const ms=Math.min(count,Math.max(0,Math.round(seconds*1000)))
    const frame=frames[Math.round(ms/10)]
    return {...frame,t:ms/1000,bodies:samples[ms],decision:undefined}
  }
  return {frames,scenario:spec.scenario,events,result,get,event,fit:repair.fit,policy:spec.policy,path:pathPoints(spec.scenario)}
}
