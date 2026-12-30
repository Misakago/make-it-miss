/** Re-simulate the public example and a second failure, offline. */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { GEOMETRY as G, type Frame, type Policy } from '../../src/contract'
import { Run, evaluateRepair } from '../../src/lab/experiment'
import type { Scenario } from '../../src/lab/track'
import { parsePolicy } from '../../src/policy/program'
import { Episode } from '../../src/sim'
import { Plant } from '../../src/sim/plant'
import { proposeRepair } from '../../src/sim/recover'

const mm = (m:number) => 1000*m
function near(actual:number, expected:number, tolerance:number) {
  assert.ok(Math.abs(actual-expected) <= tolerance, `Expected ${expected} ± ${tolerance}, got ${actual}`)
}

function replay(plant:Plant, scenario:Scenario, policy:Policy) {
  const frames:Frame[] = []
  const sim = new Episode(plant)
  const run = new Run(sim,{scenario,policy})
  const point = () => {
    const [x,y,z] = plant.ball('orange')
    const [cx,cy] = plant.blue
    return {t:plant.d.time as number, dx:x-cx, dy:y-cy, z}
  }
  const flight:Array<ReturnType<typeof point>> = []
  let free:ReturnType<typeof point> | undefined
  // Observe each original integration step. Contacts are solved at the
  // start of the step, so pair them with the preceding position sample.
  const tick = plant.tick.bind(plant)
  plant.tick = (p,closed,cup,up,sample) => {
    if (!sample) return tick(p,closed,cup,up)
    if (!flight.length) flight.push(point())
    tick(p,closed,cup,up,elapsed=>{
      const fingers=plant.contacts('orange') & 3
      if (flight.length===1) assert.equal(fingers,3,'Expected a two-finger grasp')
      if (!fingers && !free) free=flight.at(-1)
      flight.push(point())
      sample(elapsed)
    })
  }
  try { run.finish(frames) } finally { plant.tick=tick }

  const events = frames.flatMap(f=>f.events)
  function event(type:string) {
    const e = events.find(e=>e.type===type)
    assert.ok(e,`Missing ${type} event`)
    return e
  }
  const open = event('release').t
  assert.ok(free,'Expected finger separation')
  near(free.t,event('detach').t,1e-6)
  const j=flight.findIndex(p=>p.z<=G.rim)
  assert.ok(j>0,'No downward crossing of the rim')
  const a=flight[j-1], b=flight[j]
  const f=(a.z-G.rim)/(a.z-b.z)
  const lerp=(x:number,y:number)=>x+(y-x)*f
  const rim=lerp(a.t,b.t)
  const errorMm=mm(Math.hypot(lerp(a.dx,b.dx),lerp(a.dy,b.dy)))
  near(rim,event('rim').t,1e-6)
  near(errorMm,mm(event('rim').value!),.001)

  const tail = frames.slice(-51)
  const retained = tail.length===51 && tail.every(frame=>{
    const [x,y,z] = frame.bodies.orange.p
    const [cx,cy] = frame.bodies.blue.p
    return Math.hypot(x-cx,y-cy)<=G.clearance+.002 &&
      z>=G.ballRadius && z<G.rim-G.ballRadius
  })
  const end=frames.at(-1)!
  assert.equal(retained,end.result?.success)
  if (retained) {
    near(end.t-tail[0].t,.5,1e-6)
    near(event('caught').t,end.t,1e-6)
  } else assert.equal(end.result?.reason,'Missed cup')

  // Bound the whole footprint, including the corners of the box walls.
  const walls=plant.m.body_geomnum[plant.ids.blue]-1
  const outerRadius=G.cupRadius/Math.cos(Math.PI/walls)
  const centerMm=mm(Math.hypot(free.dx,free.dy))
  const gapMm=centerMm-mm(outerRadius+G.ballRadius)
  const shot={open,detach:free.t,rim,errorMm,centerMm,gapMm,retained,end:end.t}
  return {frames,shot}
}

export async function proveDemo() {
  const saved=JSON.parse(await readFile('experiments/learning.json','utf8'))
  const scene:Scenario=saved.scenario
  const starter=parsePolicy(saved.request.previous)
  const lead=parsePolicy(saved.repair.policy,starter)
  const plant=await Plant.create()
  try {
    const first=replay(plant,scene,starter)
    const second=replay(plant,scene,lead)
    assert.ok(!first.shot.retained && second.shot.retained)
    assert.ok(second.shot.gapMm>0,'Cup overlapped the ball at separation')
    const initial=saved.tests.pairs[0]
    near(first.shot.errorMm,mm(initial.before.error),.05)
    near(second.shot.errorMm,mm(initial.after.error),.05)
    const count=Math.min(first.frames.length,second.frames.length)
    for (let i=0; i<count; i++) {
      const a=first.frames[i], b=second.frames[i]
      assert.deepEqual(a.bodies.blue.p,b.bodies.blue.p,'Cup drive changed between trials')
      if (b.t<=second.shot.open) assert.deepEqual(a.bodies.orange.p,b.bodies.orange.p)
    }

    const challenge:Scenario={...scene,events:[{kind:'speed',tick:282,speed:.55}]}
    const bumped=replay(plant,challenge,lead)
    assert.ok(!bumped.shot.retained)
    const patch=proposeRepair(lead,bumped.frames)
    assert.ok(patch,'No local repair proposed')
    const fixed=replay(plant,challenge,patch.policy)
    assert.ok(fixed.shot.retained && fixed.shot.gapMm>0)
    const check=evaluateRepair(new Episode(plant),{scenario:challenge,policy:lead},patch.policy)
    assert.ok(check.accepted,'Local repair failed regression checks')
    return {
      starter:first.shot, archived:second.shot, bump:bumped.shot, local:fixed.shot,
      passed:check.pairs.filter(p=>p.after.success).length, total:check.pairs.length,
    }
  } finally { plant.dispose() }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const proof=await proveDemo()
  for (const name of ['starter','archived','bump','local'] as const) {
    const s=proof[name]
    console.log(name.padEnd(9),`open ${s.open.toFixed(3)}s  free ${s.detach.toFixed(3)}s  rim ${s.rim.toFixed(3)}s  ${s.errorMm.toFixed(2)} mm  ${s.retained?'CAUGHT':'MISS'}`)
  }
  const {centerMm,gapMm}=proof.archived
  console.log(`At separation, ${centerMm.toFixed(2)} mm between centers and at least ${Math.floor(gapMm)} mm of clear space.`)
  console.log(`Each catch retained for 500 ms. Local patch passed ${proof.passed}/${proof.total} checks.`)
}
