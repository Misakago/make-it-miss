import type {Frame,Policy} from '../../src/contract'
import {Episode} from '../../src/sim'
import {Plant} from '../../src/sim/plant'
import {proposeRepair} from '../../src/sim/recover'
import {Run,evaluateRepair,type Experiment} from '../../src/lab/experiment'
import {dualTransfer} from '../../src/lab/transfer'
import {preset} from '../../src/lab/challenges'
import {pathPoints,type Scenario} from '../../src/lab/track'
import {parsePolicy} from '../../src/policy/program'
import {waitAfterTrigger} from '../fixed-wait/index'
import frozen from '../../experiments/transfer/trial/frozen.json'
import registered from '../../experiments/film-test/manifest.json'

function check(ok:unknown,message:string):asserts ok {
  if(!ok)throw Error(message)
}
const same=(a:unknown,b:unknown,message:string)=>check(JSON.stringify(a)===JSON.stringify(b),message)

function capture(plant:Plant,sim:Episode,spec:Experiment){
  const run=new Run(sim,spec)
  const samples:Frame['bodies'][]=[plant.bodies()]
  const frames:Frame[]=[]
  const tick=plant.tick
  // Tap the end of each 1 ms integration step, preserving the scorer callback.
  plant.tick=(pos,held,cup,up,observe)=>tick.call(plant,pos,held,cup,up,time=>{
    samples.push(plant.bodies())
    observe?.(time)
  })
  try{run.finish(frames)}finally{plant.tick=tick}
  const events=frames.flatMap(f=>f.events)
  const result=frames.at(-1)!.result!
  const last=samples.length-1
  check(last===(frames.length-1)*10,'Unexpected integrator rate')
  for(const [i,f] of frames.entries()){
    check(f.t===i/100,'Frame clock drift')
    same(f.bodies,samples[i*10],'Integrator mismatch at tick '+i)
  }
  const event=(type:string,step=0)=>{
    const e=events.findLast(e=>e.type===type&&e.step===step)
    check(e,'Missing event '+type+' on step '+step)
    return e
  }
  // No tweening or extrapolation. Measurements use the latest completed tick.
  // Use frames for the actual control decisions and events for sub-tick times.
  const get=(seconds:number):Frame=>{
    const ms=Math.min(last,Math.max(0,Math.round(seconds*1000)))
    return {...frames[Math.floor(ms/10)],t:ms/1000,bodies:samples[ms],decision:undefined,
      events:events.filter(e=>Math.round(e.t*1000)===ms)}
  }
  const {scenario,policy}=spec
  return {spec,scenario,policy,frames,samples,events,result,get,event,duration:last/1000,path:pathPoints(scenario)}
}
export type RewriteTake=ReturnType<typeof capture>

function transfer(original:Policy,arm:'before'|'after'|'fixed'){
  if(arm!=='fixed')same(original,frozen.policies[arm],arm+' differs from the one-throw archive')
  const {policy}=dualTransfer(structuredClone(original))
  const {steps:oldSteps,...oldBody}=original
  const {steps:newSteps,...newBody}=policy
  check(oldSteps.length===1&&newSteps.length===2,'Expected one throw followed by a two-ball mission')
  same(oldBody,newBody,'Transfer changed program bytes outside steps')
  const expected=arm==='fixed'?waitAfterTrigger(parsePolicy(registered.policies.before)):registered.policies[arm]
  same(policy,expected,arm+' differs from expected two-ball controller')
  return policy
}

function sameMotion(a:RewriteTake,b:RewriteTake,through:number){
  for(let i=0;i<=Math.round(through*1000);i++)
    same(a.samples[i],b.samples[i],'Physical trajectories differ at ms '+i)
}

/** Recompute practice and three selected paired starts in Node or a browser.
 * The fixed wait is a later comparison, not a registered arm.
 * The failed practice trajectory is the only record passed to the learner. */
export async function recordRewrite(){
  const plant=await Plant.create()
  const sim=new Episode(plant)
  try{
    const training=preset('learn','en')
    const before=capture(plant,sim,training)
    check(!before.result.success&&before.result.reason==='Missed cup','Missing practice failure')
    const repair=proposeRepair(before.policy,before.frames)
    check(repair?.fit,'The local learner declined the practice miss')
    same(repair.fit,frozen.fit,'Unexpected fit')
    const {accepted,pairs:checks}=evaluateRepair(sim,training,repair.policy)
    check(accepted&&checks.length===6&&checks.every(p=>p.after.success),'Practice gate failed')
    const after=capture(plant,sim,{scenario:training.scenario,policy:repair.policy})
    same(before.result,checks[0].before,'Practice failure did not reproduce')
    same(after.result,checks[0].after,'Practice catch did not reproduce')

    const fixedPractice=capture(plant,sim,{scenario:training.scenario,policy:waitAfterTrigger(before.policy)})
    same(fixedPractice.result,after.result,'The fixed wait should also pass practice')
    same(fixedPractice.events,after.events,'Practice events differ')
    sameMotion(fixedPractice,after,after.duration)

    const replay=(id:'011'|'002'|'012')=>{
      const scene=registered.scenes.find(s=>s.id===id)
      check(scene,'Missing registered trial '+id)
      const scenario=structuredClone(scene.scenario) as Scenario
      const reference=id==='012'?transfer(fixedPractice.policy,'fixed'):transfer(before.policy,'before')
      const a=capture(plant,sim,{scenario,policy:reference})
      const b=capture(plant,sim,{scenario,policy:transfer(after.policy,'after')})
      same(a.events.filter(e=>e.step===0),b.events.filter(e=>e.step===0),'Orange events changed')
      const caught=a.event('caught',0)
      check(caught.detail==='blue'&&b.result.success&&b.event('caught',1).detail==='white','Wrong targets')
      sameMotion(a,b,Math.min(a.event('swing',1).t,b.event('swing',1).t))
      const deltaMs=Math.round(1000*(b.event('release',1).t-a.event('release',1).t))
      if(id==='011')check(!a.result.success&&a.result.reason==='Missed cup'&&deltaMs===150,
        'Expected a gain and a 150 ms delay on trial 011')
      else if(id==='002')check(a.result.success&&a.event('caught',1).detail==='white'&&deltaMs===-4400,
        'Expected two successes and a 4.40 s advance on trial 002')
      else check(!a.result.success&&a.result.reason==='Missed cup'&&deltaMs===-150,
        'Expected a fixed-wait miss and a fitted opening 150 ms earlier on trial 012')
      return [a,b] as const
    }
    const [hardBefore,hardAfter]=replay('011')
    const [earlyBefore,earlyAfter]=replay('002')
    const [fixed12,fitted12]=replay('012')
    return {before,after,hardBefore,hardAfter,earlyBefore,earlyAfter,fixedPractice,fixed12,fitted12,
      fit:repair.fit,checks,accepted}
  }finally{plant.dispose()}
}
export type RewriteRecord=Awaited<ReturnType<typeof recordRewrite>>
