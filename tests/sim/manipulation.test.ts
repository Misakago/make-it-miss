import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createSim, Episode } from '../../src/sim'
import { Plant } from '../../src/sim/plant'
import {
  GEOMETRY as G, type Controller, type Frame, type SimConfig, type SimEvent,
  type Simulation, type StepInput, type Vec2,
} from '../../src/contract'

let sim: Simulation
before(async () => { sim = await createSim() })
after(() => sim?.dispose())

const aligned: Controller = o => ({
  aim:[o.anchorX,o.anchorY],
  release:Math.hypot(o.cupX-o.ballX,o.cupY-o.ballY)<.01,
})
const leading: Controller = o => {
  const t = o.delay + Math.sqrt(2*Math.max(0,o.ballZ-o.rim)/o.g)
  return {
    aim:[o.anchorX,o.anchorY],
    release:Math.hypot(o.cupX+o.vx*t-o.ballX,o.cupY+o.vy*t-o.ballY)<.01,
  }
}

const moving = (t:number): StepInput => {
  const a = (.55+t*.5)%1.28
  const sign = a < .64 ? 1 : -1
  return {cup:[.46,sign*(a-.64)+.32],velocity:[0,sign*.5],acceleration:[0,0],barrier:false}
}

function play(controller:Controller, drive = moving, config:Partial<SimConfig> = {}) {
  const events:SimEvent[] = []
  const options:SimConfig = {
    seed:0, steps:[{ball:'orange',cup:'blue'}], anchor:G.blue, height:.4,
    onBlocked:'reroute', retries:1, start:drive(0).cup, ...config,
  }
  const frames:Frame[] = [sim.reset(options,controller)]
  for (let i=1; i<=2200 && !frames.at(-1)?.result; i++) {
    const f = sim.step(drive(i/100))
    events.push(...f.events)
    frames.push(f)
  }
  return { events, frames, result:frames.at(-1)!.result! }
}

test('both real jaws lift and release from 20 stand poses, with no unplanned drop', () => {
  for (let i=0; i<20; i++) {
    const id = i%2 === 0 ? 'orange' : 'red'
    const cup:Vec2 = [.46+.02*Math.sin(i),.12*Math.cos(i)]
    const trial = play(aligned, () => ({cup,velocity:[0,0],acceleration:[0,0],barrier:false}), {
      steps:[{ball:id,cup:'blue'}], anchor:cup, seed:i,
      offset:{[id]:[.009*Math.cos(i*3.7),.012*Math.sin(i*5.1)]},
      retries:0, height:.305+.11*i/19,
    })
    assert.deepEqual(trial.events.map(e=>e.type),['grasp','lift','release','detach','rim','caught'])
    const open = trial.frames.find(f=>f.phase==='release')!
    const separated = trial.events.find(e=>e.type==='detach')!
    const plane = trial.events.find(e=>e.type==='rim')!
    const p = open.bodies[id].p
    assert.ok(trial.result.success, 'failed at stand '+i)
    assert.ok(p[2]>.30 && open.observation!.ready)
    assert.ok(separated.t > open.t && separated.t <= open.t+.02)
    assert.ok(Math.abs((plane.t-open.t)-Math.sqrt(2*(p[2]-G.rim)/9.81))<.01)
    assert.ok(trial.events.at(-1)!.t-plane.t > .5)
  }
})

test('same lane, same physics, different release logic', () => {
  const early = play(leading)
  const late = play(aligned)
  assert.ok(early.result.success && !late.result.success)
  assert.ok(early.result.error! < .02 && late.result.error! > .10)
  const open = early.frames.find(f=>f.phase==='release')!
  const { orange, blue, red, white } = open.bodies
  assert.ok(!red && !white)
  assert.ok(Math.abs(orange.p[1]-blue.p[1])>G.cupRadius+G.ballRadius)
  assert.deepEqual(open.bodies,late.frames[Math.round(open.t*100)].bodies)
  const repeat = play(leading)
  assert.deepEqual(repeat.events, early.events)
})

test('sensor-triggered reroute clears the slide and finishes with it still raised', () => {
  const run = play(leading, t=>({...moving(t),barrier:t>.75}))
  assert.ok(run.result.success)
  assert.deepEqual(run.events.map(e=>e.type),['grasp','lift','blocked','clear','release','detach','rim','caught'])
  const overhead = run.frames.filter(f => Math.abs(f.bodies.orange.p[1]-G.barrier[1])<.045 &&
    Math.abs(f.bodies.orange.p[0]-G.barrier[0])<.03)
  assert.ok(overhead.every(f => f.bodies.orange.p[2]>G.barrierSize[2]+G.ballRadius))
})

test('a waiting controller cannot silently switch to a detour', () => {
  const run = play(leading, t=>({...moving(t),barrier:true}), {onBlocked:'wait'})
  assert.equal(run.result.reason,'Blocked path')
  assert.ok(!run.events.some(e=>e.type==='release'))
  const next = play(leading, t=>({...moving(t),barrier:t<1.9}), {onBlocked:'wait'})
  assert.ok(next.result.success)
  assert.ok(next.events.find(e=>e.type==='clear')!.t > 1.9)
})

test('two distinct transfers share one uninterrupted world', () => {
  const run = play(leading,moving,{steps:[{ball:'red',cup:'white'},{ball:'orange',cup:'blue'}]})
  assert.deepEqual(run.events.filter(e=>e.type==='caught').map(e=>e.detail),['white','blue'])
  const {white,red} = run.frames.at(-1)!.bodies
  assert.ok(Math.hypot(red.p[0]-white.p[0],red.p[1]-white.p[1])<G.clearance)
  assert.ok(run.result.success)
})

test('two balls can share a moving cup and an already scored ball stays in play', () => {
  const run = play(leading,moving,{steps:[{ball:'orange',cup:'blue'},{ball:'red',cup:'blue'}]})
  assert.ok(run.result.success)
  assert.deepEqual(run.events.filter(e=>e.type==='caught').map(e=>e.detail),['blue','blue'])
  const {blue,orange,red} = run.frames.at(-1)!.bodies
  for (const b of [orange,red]) {
    assert.ok(Math.hypot(b.p[0]-blue.p[0],b.p[1]-blue.p[1])<G.clearance+.002)
    assert.ok(b.p[2]<G.rim-G.ballRadius)
  }
})

test('an unexpected but bounded reversal after release changes the outcome, never the drop', () => {
  const go = play(leading)
  const release = go.frames.find(f=>f.phase==='release')!
  const [x,y] = release.bodies.blue.p
  assert.equal(release.observation!.vy,-.5)
  const reverse = play(leading,t=>{
    if (t<=release.t) return moving(t)
    const elapsed = t-release.t
    const ramp = Math.min(1/4.8,elapsed)
    const pos = y-.5*ramp+2.4*ramp*ramp+.5*(elapsed-ramp)
    return {
      cup:[x,Math.min(G.yMax,pos)], velocity:[0,pos>=G.yMax?0:-.5+4.8*ramp],
      acceleration:[0,ramp<1/4.8?4.8:0], barrier:false,
    }
  })
  assert.ok(go.result.success && !reverse.result.success)
  const k = Math.round(release.t*100)
  assert.deepEqual(reverse.frames[k],release)
  for (let i=k+1; i<k+23; i++) {
    assert.deepEqual(reverse.frames[i].bodies.orange,go.frames[i].bodies.orange)
    assert.deepEqual(reverse.frames[i].decision,release.decision)
  }
})

test('a controller that keeps holding times out once and terminal steps do not advance', () => {
  const held = play(o=>({aim:[o.anchorX,o.anchorY],release:false}))
  const f = held.frames.at(-1)!
  assert.equal(held.result.reason,'No release window')
  assert.ok(!held.events.some(e=>e.type==='release'))
  const stopped = sim.step(moving(f.t+.01))
  assert.equal(stopped.t,f.t)
  assert.deepEqual(stopped.bodies,f.bodies)
  assert.deepEqual(stopped.events,[])
})

test('the same physical disturbance produces an empty grasp or a measured retry', async () => {
  const plant = await Plant.create()
  const episode = new Episode(plant)
  const drive: StepInput = {cup:G.blue, velocity:[0,0], acceleration:[0,0], barrier:false}
  function push(retries:number, firstTick:number, axis:number, force:number, duration:number) {
    const events:SimEvent[] = []
    let f = episode.reset({
      seed:0, steps:[{ball:'orange',cup:'blue'}], anchor:G.blue, height:.4,
      onBlocked:'reroute', retries, start:G.blue,
    },o=>({aim:[o.anchorX,o.anchorY],release:o.elapsed>3}))
    for(let k=0; k<1200 && !f.result; k++) {
      // Test-only external force in newtons. No position or velocity edits.
      plant.d.xfrc_applied[6*plant.ids.orange+axis] = k>=firstTick && k<firstTick+duration ? force : 0
      f=episode.step(drive)
      events.push(...f.events)
    }
    return {events, result:f.result!}
  }
  try {
    const empty = push(0,18,1,.8,2)
    assert.equal(empty.result.reason,'Empty grasp')
    assert.ok(!empty.events.some(e=>e.type==='grasp'))
    const retried = push(1,18,1,.8,2)
    assert.deepEqual(retried.events.map(e=>e.type),['slip','retry','grasp','lift','release','detach','rim','caught'])
    assert.ok(retried.result.success)
    const slipped = push(0,100,2,-5,5)
    assert.equal(slipped.result.reason,'Ball slipped')
    assert.deepEqual(slipped.events.map(e=>e.type),['grasp','slip','miss'])
  } finally {
    episode.dispose()
  }
})
