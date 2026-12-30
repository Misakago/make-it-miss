import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Run, type Experiment } from '../../src/lab/experiment'
import { addEvent, Drive, initialScenario, standStill } from '../../src/lab/track'
import { pack, unpack, validScene } from '../../src/lab/share'
import { parsePolicy } from '../../src/policy'
import { Episode } from '../../src/sim'
import { Plant } from '../../src/sim/plant'
import type { Frame } from '../../src/contract'

const archive = JSON.parse(readFileSync('experiments/learning.json','utf8'))
const trial = (tick=15, kind:'nudge'|'slip'='nudge'):Experiment => ({
  scenario:{...initialScenario(),events:[{kind,tick}]},
  policy:parsePolicy(archive.repair.policy),
})
let plant:Plant, sim:Episode
before(async () => { plant=await Plant.create(); sim=new Episode(plant) })
after(() => sim?.dispose())

function replay(spec:Experiment) {
  const frames:Frame[]=[]
  const result=new Run(sim,spec).finish(frames)
  return {frames,result,events:frames.flatMap(f=>f.events)}
}

test('a shared nudge is a single edge and has no user-adjustable force', () => {
  const spec=trial(), scene=spec.scenario
  addEvent(scene,{kind:'nudge',tick:50})
  addEvent(scene,{kind:'slip',tick:95})
  assert.equal(scene.events.length,1)
  assert.deepEqual(unpack(pack(spec)),spec)
  const drive=new Drive(standStill(scene))
  for(let i=1;i<=20;i++) assert.equal(drive.next().disturbance,i===15?'nudge':undefined)
  assert.ok(!validScene({...scene,events:[...scene.events,{kind:'nudge',tick:100}]}))
  assert.ok(!validScene({...scene,events:[...scene.events,{kind:'slip',tick:95}]}))
  for(const tick of [0,3201,1.1]) assert.ok(!validScene(trial(tick).scenario))
  Object.assign(scene.events[0],{force:1})
  assert.throws(()=>pack(spec))
})

test('the ball follows exactly the same motion as a direct 0.8 N force for 20 ms', () => {
  const live=new Run(sim,trial())
  const frames=Array.from({length:25},()=>live.next())
  assert.deepEqual(frames.flatMap(f=>f.events),[{type:'nudge',t:.14,detail:'orange',value:undefined,step:0}])
  assert.ok(!('disturbance' in frames[14].observation!))
  const manual=new Run(sim,{...trial(),scenario:initialScenario()})
  for (let i=1; i<=frames.length; i++) {
    plant.d.xfrc_applied[6*plant.ids.orange+1] = i===15||i===16 ? .8 : 0
    assert.deepEqual(manual.next().bodies,frames[i-1].bodies)
  }
  // A reset during a push must clear both the force and the one-shot latch.
  new Run(sim,trial(1)).next()
  assert.ok(plant.d.xfrc_applied.some(Boolean))
  const fresh=new Run(sim,trial())
  assert.ok(!plant.d.xfrc_applied.some(Boolean))
  for (const frame of frames) assert.deepEqual(fresh.next(),frame)
})

test('the same push produces an empty grasp, then a new pickup point and catch only with retries', () => {
  const spec=unpack(pack(trial()))
  const saved=replay(spec)
  assert.ok(saved.result.success)
  assert.deepEqual(saved.events.map(e=>e.type),['nudge','slip','retry','grasp','lift','release','detach','rim','caught'])
  assert.equal(saved.events[1].detail,'Empty grasp')
  const grip=saved.frames.find(f=>f.events.some(e=>e.type==='grasp'))!
  assert.equal(grip.observation!.attempt,1)
  assert.ok(grip.bodies.orange.p[1]-saved.frames[0].bodies.orange.p[1]>.09)
  assert.ok(saved.result.error!<.015)
  const once=replay({...spec,policy:{...spec.policy,retries:0}})
  assert.equal(once.result.reason,'Empty grasp')
  assert.equal(once.events.at(-1)!.t,saved.events[1].t)
  assert.deepEqual(once.frames.at(-1)!.bodies,saved.frames[once.frames.length-1].bodies)
  assert.deepEqual(replay(spec).events,saved.events)
})

test('the active ball takes the push and late inputs cannot force a miss or steer a falling ball', () => {
  const red=trial()
  red.policy.steps=[{ball:'red',cup:'blue'}]
  const second=replay(red)
  assert.equal(second.events[0].detail,'red')
  assert.ok(second.result.success)
  const late=replay(trial(33))
  assert.ok(late.result.success)
  assert.equal(late.events[0].type,'nudge')
  assert.ok(!late.events.some(e=>e.type==='retry'))
  const base=replay({...trial(),scenario:initialScenario()})
  assert.deepEqual(replay(trial(305)).frames,base.frames)
})

test('a 5 N downward pull lasts 50 ms and contact loss alone triggers a second pickup', () => {
  const spec=unpack(pack(trial(95,'slip')))
  const {frames,events,result}=replay(spec)
  assert.ok(result.success)
  assert.deepEqual(events.map(e=>e.type),['grasp','pull','slip','retry','grasp','lift','release','detach','rim','caught'])
  assert.equal(events[1].t,.94)
  assert.equal(events[2].t,1)
  assert.equal(events[2].detail,'Ball slipped')
  assert.ok(frames[94].bodies.orange.p[2]>.08)
  assert.ok(frames[100].bodies.orange.p[2]<.04)
  // The manual run has no scheduled event. It must still detect the slip.
  const manual=new Run(sim,{...spec,scenario:initialScenario()})
  for (let i=1; i<=100; i++) {
    plant.d.xfrc_applied[6*plant.ids.orange+2] = i>=95 && i<=99 ? -5 : 0
    const frame=manual.next()
    if(i===94) assert.equal(plant.contacts('orange')&3,3)
    if(i===100) assert.equal(plant.contacts('orange')&3,0)
    assert.deepEqual(frame.bodies,frames[i].bodies)
  }
  assert.deepEqual(manual.frame.events.map(e=>e.type),['slip','retry'])
  const once=replay({...spec,policy:{...spec.policy,retries:0}})
  assert.equal(once.result.reason,'Ball slipped')
  assert.deepEqual(once.frames.at(-1)!.bodies,frames[100].bodies)
})

test('only a low lift allows a pull, and the recovered ball can clear a raised barrier', () => {
  const base=replay({...trial(),scenario:initialScenario()})
  for(const tick of [15,80,101]) assert.deepEqual(replay(trial(tick,'slip')).frames,base.frames)
  const spec=trial(95,'slip')
  addEvent(spec.scenario,{kind:'barrier',tick:99,up:true})
  const combined=replay(unpack(pack(spec)))
  assert.ok(combined.result.success)
  assert.deepEqual(combined.events.map(e=>e.type),
    ['grasp','pull','slip','retry','grasp','lift','blocked','clear','release','detach','rim','caught'])
})
