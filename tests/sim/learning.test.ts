import {before,after,test} from 'node:test'
import assert from 'node:assert/strict'
import type {Frame,Simulation} from '../../src/contract'
import {createSim} from '../../src/sim'
import {preset} from '../../src/lab/challenges'
import {evaluateRepair,Run} from '../../src/lab/experiment'
import {learnThrow} from '../../src/sim/learn'
import {proposeRepair} from '../../src/sim/recover'
import {dualTransfer} from '../../src/lab/transfer'
import {pack,unpack} from '../../src/lab/share'

let sim:Simulation
const lesson=preset('learn','en')
const log:Frame[]=[]
before(async()=>{
  sim=await createSim()
  new Run(sim,lesson).finish(log)
})
after(()=>sim?.dispose())

test('one missed swing revises the formula without poses, decisions, test episodes or a scenario',()=>{
  assert.equal(log.at(-1)?.result?.reason,'Missed cup')
  const expected=JSON.stringify(lesson.policy)
  const frames=log.map(({t,observation,events,step,phase,result})=>({t,observation,events,step,phase,result}))
  const edit=learnThrow(lesson.policy,frames)
  assert.ok(edit)
  const {fit,policy}=edit
  assert.equal(fit.forecasts.length,6)
  assert.equal(fit.forecasts[fit.chosen].order,4)
  assert.ok(fit.forecasts[fit.chosen].rmseMm<.8*fit.forecasts[0].rmseMm)
  assert.equal(fit.amplitude,.295)
  assert.equal(fit.launchVz,1.221)
  assert.equal(fit.launchZ,.3512)
  assert.equal(policy.let.vz0,String(fit.launchVz))
  assert.notEqual(policy.let.y,lesson.policy.let.y)
  assert.deepEqual(policy.steps,lesson.policy.steps)
  assert.equal(policy.height,lesson.policy.height)
  assert.equal(policy.release,lesson.policy.release)
  assert.doesNotMatch(JSON.stringify(policy),/elapsed|attempt|23897|3\.55/)
  assert.equal(JSON.stringify(lesson.policy),expected)
  assert.deepEqual(proposeRepair(lesson.policy,log)?.policy,policy)
})

test('new measured amplitudes produce different code for the same seed and training policy',()=>{
  for(const amplitude of [.26,.28,.31]){
    const run=new Run(sim,lesson)
    const frames=[run.frame]
    while(!frames.at(-1)!.result&&frames.length<1200){
      const input=structuredClone(run.drive.next())
      for(const axis of ['cup','velocity','acceleration'] as const)input[axis][1]*=amplitude/.295
      frames.push(sim.step(input))
    }
    const edit=learnThrow(lesson.policy,frames)
    assert.ok(edit)
    assert.equal(edit.fit.amplitude,amplitude)
    assert.ok(edit.policy.let.w2.includes('('+amplitude+' * '+amplitude+')'))
    assert.ok(!edit.policy.let.w2.includes('0.295'))
  }
})

test('the learner declines insufficient observations, missing flight and user changes',()=>{
  assert.equal(learnThrow(lesson.policy,log.slice(0,-1)),null)
  assert.equal(learnThrow(lesson.policy,log.filter(f=>f.phase!=='flight')),null)
  assert.equal(learnThrow(lesson.policy,log.slice(-66)),null)
  const other={...lesson.policy,release:lesson.policy.release+' && vy < 0'}
  assert.equal(learnThrow(other,log),null)
  assert.equal(proposeRepair(other,log),null)
})

test('the derived formula passes the local gate and runs unaltered on both moving cups',()=>{
  const edit=learnThrow(lesson.policy,log)!
  const scored=evaluateRepair(sim,lesson,edit.policy)
  assert.ok(scored.accepted)
  assert.equal(scored.pairs.length,6)
  assert.equal(scored.pairs.filter(pair=>pair.after.success).length,6)
  assert.ok(scored.pairs[0].before.error!>.12&&scored.pairs[0].after.error!<.006)
  const trick=preset('trick','en')
  const {policy,scenario}=dualTransfer(edit.policy)
  assert.deepEqual(scenario,trick.scenario)
  assert.notDeepEqual(policy.let,trick.policy.let)
  const next=unpack(pack({scenario,policy}))
  assert.deepEqual(next.policy.let,edit.policy.let)
  const frames:Frame[]=[]
  assert.ok(new Run(sim,next).finish(frames).success)
  assert.deepEqual(frames.flatMap(f=>f.events).filter(e=>e.type==='caught').map(e=>e.detail),['blue','white'])
  assert.equal(learnThrow(policy,frames),null)
  // The launch programs differ, but quantization gives identical decisions
  // and body poses on the particular input used by the one-take camera.
  const reference:Frame[]=[]
  new Run(sim,trick).finish(reference)
  assert.equal(frames.length,reference.length)
  for(const [i,f] of frames.entries()){
    assert.deepEqual(f.bodies,reference[i].bodies)
    assert.deepEqual(f.events,reference[i].events)
  }
})
