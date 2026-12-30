import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GEOMETRY as G, type Frame, type MissionStep } from '../../src/contract'
import { Run, type Experiment } from '../../src/lab/experiment'
import { initialScenario } from '../../src/lab/track'
import { parsePolicy } from '../../src/policy'
import { Episode } from '../../src/sim'
import { Plant } from '../../src/sim/plant'

const archive = JSON.parse(readFileSync('experiments/learning.json','utf8'))
let plant:Plant, sim:Episode
before(async () => { plant=await Plant.create(); sim=new Episode(plant) })
after(() => sim?.dispose())

function pair():Experiment {
  const scenario=initialScenario()
  scenario.twin=true
  scenario.speed=.65
  scenario.events=[{tick:95,kind:'slip'},{tick:313,kind:'barrier',up:true}]
  const policy=parsePolicy(archive.repair.policy)
  policy.steps=[{ball:'orange',cup:'blue'},{ball:'red',cup:'white'}]
  return {scenario,policy}
}

function retained(f:Frame,{ball,cup}:MissionStep) {
  const [x,y,z]=f.bodies[ball].p
  const [cx,cy]=f.bodies[cup].p
  assert.ok(Math.hypot(x-cx,y-cy)<=G.clearance+.002)
  assert.ok(z>=G.ballRadius && z<G.rim-G.ballRadius)
}

test('two empty-air releases, two physical catches, one continuous world', () => {
  const spec=pair(), frames:Frame[]=[]
  const run=new Run(sim,spec)
  const {m,d,ids}=plant
  const whiteJoint=m.body_jntadr[ids.white]
  assert.ok(whiteJoint>=0)
  const whiteV=m.jnt_dofadr[whiteJoint]
  const walls=m.body_geomnum[ids.white]-1
  const footprint=G.ballRadius+G.cupRadius/Math.cos(Math.PI/walls)
  const gaps:number[][]=[]
  let blueContact=false, whiteContact=false, fastest=0
  // Observe the two contacts and both slider positions at 1 ms resolution.
  const tick=plant.tick.bind(plant)
  plant.tick=(target,closed,cup,up,sample)=>tick(target,closed,cup,up,t=>{
    assert.ok(Math.abs(plant.white[1]+plant.blue[1])<1e-12)
    fastest=Math.max(fastest,Math.abs(d.qvel[whiteV]))
    const hits=d.contact
    for(let i=0;i<d.ncon;i++){
      const hit=hits.get(i)!
      const a=m.geom_bodyid[hit.geom1], b=m.geom_bodyid[hit.geom2]
      hit.delete()
      blueContact ||= a===ids.orange&&b===ids.blue || b===ids.orange&&a===ids.blue
      whiteContact ||= a===ids.red&&b===ids.white || b===ids.red&&a===ids.white
    }
    hits.delete()
    gaps[Math.round(d.time*1000)]=spec.policy.steps.map(({ball,cup})=>{
      const [x,y]=plant.ball(ball), [cx,cy]=plant[cup]
      return Math.hypot(x-cx,y-cy)-footprint
    })
    sample?.(t)
  })
  try { assert.ok(run.finish(frames).success) } finally { plant.tick=tick }
  assert.ok(blueContact&&whiteContact&&fastest>.64)
  const events=frames.flatMap(f=>f.events)
  assert.deepEqual(events.map(e=>e.type),[
    'grasp','pull','slip','retry','grasp','lift','blocked','clear',
    'release','detach','rim','caught','grasp','lift','release','detach','rim','caught',
  ])
  for(const event of events.filter(e=>e.type==='detach')) {
    assert.ok(gaps[Math.round(event.t*1000)][event.step!]>.05)
  }
  for(const f of frames.filter(f=>f.events.some(e=>e.type==='release'))) {
    assert.ok(Math.abs(f.observation!.vy)>.5)
  }
  for(const f of frames) if(f.step===1) retained(f,spec.policy.steps[0])
  for(const f of frames.slice(-51)) for(const step of spec.policy.steps) retained(f,step)
})

test('white follows the opposite Y rail even when blue also moves in X', () => {
  const spec=pair(), frames:Frame[]=[]
  spec.scenario.events=[]
  spec.scenario.track='wave'
  spec.scenario.center[1]=.021
  spec.policy.steps.reverse()
  assert.ok(new Run(sim,spec).finish(frames).success)
  let prevY=frames[0].bodies.blue.p[1], prevV=0
  for(const f of frames.slice(1)){
    const y=f.bodies.blue.p[1], white=f.bodies.white.p
    assert.ok(white[0]===G.white[0] && Math.abs(y+white[1])<1e-12)
    const vy=(y-prevY)*100
    const ay=f.t===.01 ? 0 : (vy-prevV)*100
    const o=f.observation
    if(f.step===0 && o){
      assert.equal(o.anchorX,G.white[0])
      assert.equal(o.anchorY,-.021)
      assert.equal(o.cupX,G.white[0])
      assert.equal(o.cupY,-y)
      assert.equal(o.vx,0)
      assert.equal(o.ax,0)
      assert.ok(Math.abs(o.vy+vy)<1e-10 && Math.abs(o.ay+ay)<1e-9)
    }
    if(f.step===1) retained(f,spec.policy.steps[0])
    prevY=y
    prevV=vy
  }
})

test('switching worlds restores fixed white and the original single-cup dynamics', () => {
  const solo={scenario:initialScenario(),policy:parsePolicy(archive.repair.policy)}
  const before:Frame[]=[], after:Frame[]=[], fixed:Frame[]=[]
  const first=new Run(sim,solo).finish(before)
  assert.deepEqual(first,archive.tests.pairs[0].after)
  assert.ok(!before[0].bodies.white)
  const both=pair()
  assert.ok(new Run(sim,both).finish().success)
  both.scenario.twin=false
  assert.ok(new Run(sim,both).finish(fixed).success)
  for(const f of fixed) {
    assert.deepEqual(f.bodies.white.p,[...G.white,0])
    if(f.step===1 && f.observation){
      const {vx,vy,ax,ay,anchorX,anchorY}=f.observation
      assert.deepEqual([vx,vy,ax,ay,anchorX,anchorY],[0,0,0,0,...G.white])
    }
  }
  new Run(sim,solo).finish(after)
  assert.deepEqual(after,before)
})
