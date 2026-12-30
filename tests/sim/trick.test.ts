import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { readFileSync } from 'node:fs'
import { GEOMETRY as G, type Frame, type SimEvent, type Vec2 } from '../../src/contract'
import { preset } from '../../src/lab/challenges'
import { Run } from '../../src/lab/experiment'
import { addEvent, Drive } from '../../src/lab/track'
import { compilePolicy, parsePolicy } from '../../src/policy'
import { Episode } from '../../src/sim'
import { Plant } from '../../src/sim/plant'

let plant:Plant, sim:Episode
before(async () => { plant=await Plant.create(); sim=new Episode(plant) })
after(() => sim?.dispose())
const near=(a:number,b:number,tolerance=1e-9)=>assert.ok(Math.abs(a-b)<=tolerance,`${a} differs from ${b}`)
const xy=(a:number[],b:number[])=>Math.hypot(a[0]-b[0],a[1]-b[1])
const mm=(x:number)=>+(1000*x).toFixed(2)
const ms=(e:SimEvent)=>Math.round(e.t*1000)

function audit(run:Run) {
  const {mj,m,d,ids}=plant
  const steps=run.spec.policy.steps
  const drive=new Drive(run.spec.scenario)
  let from=drive.start(), to:Vec2=from
  const snapshot=()=>steps.map(({ball,cup})=>({
    p:plant.ball(ball), v:plant.velocity(ball), target:plant[cup], fingers:0, hit:false,
  }))
  const rows:ReturnType<typeof snapshot>[]=[]
  const free=steps.map(({ball})=>{
    const j=m.body_jntadr[ids[ball]]
    assert.equal(m.jnt_type[j],mj.mjtJoint.mjJNT_FREE.value)
    return {q:m.jnt_qposadr[j],v:m.jnt_dofadr[j]}
  })
  // Compare each native solver output with the next solver input. This
  // includes the handoff to the controller after every tenth substep.
  const state=()=>free.flatMap(({q,v})=>[...d.qpos.subarray(q,q+7),...d.qvel.subarray(v,v+6)])
  let last=state()
  let peakSpeed=0, fingerExcess=0, peakDepth=0
  const torque=Array<number>(7).fill(0)
  const integrate=mj.mj_step
  mj.mj_step=(model,data)=>{
    const k=rows.length
    near(d.time,k/1000)
    assert.deepEqual(state(),last)
    assert.ok(!d.qfrc_applied.some(Boolean))
    const external=d.xfrc_applied
    for(let i=0;i<external.length;i++){
      const pull=i===ids.orange*6+2 && k>=940 && k<990
      assert.equal(external[i],pull ? -5 : 0)
    }
    if(k%10===0){ from=to; to=drive.next().cup }
    const row=snapshot()
    for(let i=0;i<2;i++) near(row[0].target[i],from[i]+(to[i]-from[i])*(k%10)/10)
    near(row[1].target[0],G.white[0])
    near(row[1].target[1],-row[0].target[1])
    integrate(model,data)
    last=state()
    for(const {v} of free) assert.ok(!d.qfrc_actuator.subarray(v,v+6).some(Boolean))
    for(let j=0;j<9;j++){
      const q=d.qpos[j], excess=Math.max(m.jnt_range[j*2]-q,q-m.jnt_range[j*2+1])
      if(j>=7){ fingerExcess=Math.max(fingerExcess,excess); continue }
      assert.ok(excess<=0,`Arm joint ${j+1} outside range at ${k} ms`)
      peakSpeed=Math.max(peakSpeed,Math.abs(d.qvel[j]))
      const effort=d.actuator_force[j]
      assert.ok(effort>=m.actuator_forcerange[j*2] && effort<=m.actuator_forcerange[j*2+1])
      torque[j]=Math.max(torque[j],Math.abs(effort))
    }
    // MuJoCo's contact list belongs to the start of this integration step.
    const contacts=d.contact
    try {
      for(let i=0;i<d.ncon;i++){
        const hit=contacts.get(i)!
        const a=m.geom_bodyid[hit.geom1], b=m.geom_bodyid[hit.geom2]
        peakDepth=Math.max(peakDepth,-hit.dist)
        hit.delete()
        const j=steps.findIndex(({ball})=>a===ids[ball]||b===ids[ball])
        assert.ok(j>=0,`Unexpected contact at ${k} ms`)
        const {ball,cup}=steps[j]
        const other=a===ids[ball] ? b : a
        if(other===ids.left_finger) row[j].fingers|=1
        else if(other===ids.right_finger) row[j].fingers|=2
        else if(other===ids[cup]) row[j].hit=true
        else assert.equal(other,ids[ball+'Stand'],`Unexpected ${ball} contact at ${k} ms`)
      }
    } finally { contacts.delete() }
    rows.push(row)
  }
  const frames:Frame[]=[]
  try { assert.ok(run.finish(frames).success) } finally { mj.mj_step=integrate }
  assert.deepEqual(state(),last)
  rows.push(snapshot())
  assert.ok(fingerExcess<.000003 && peakDepth<.0035)
  near(peakSpeed,3.262,.001)
  console.log({steps:rows.length-1,peakSpeed,torque,fingerExcess,peakDepth})
  return {frames,rows}
}

test('the two balls leave real finger contacts and follow gravity until the cups arrive',()=>{
  const {frames,rows}=audit(new Run(sim,preset('trick','en')))
  const events=frames.flatMap(f=>f.events)
  assert.deepEqual(events.map(e=>e.type),[
    'grasp','pull','slip','retry','grasp','lift','blocked','clear','release','detach',
    'rim','caught','grasp','lift','swing','release','detach','rim','caught',
  ])
  assert.ok(frames[862].observation!.vy<0 && frames[863].observation!.vy>0)
  for(const j of [0,1]){
    const event=(type:string)=>events.find(e=>e.step===j&&e.type===type)!
    const track=rows.map(pair=>pair[j])
    const command=ms(event(j?'swing':'release')), release=ms(event('release'))
    const detach=track.findIndex((s,i)=>i>=release && !s.fingers)
    const hit=track.findIndex(s=>s.hit)
    assert.equal(track[release].fingers,3)
    assert.equal(detach,ms(event('detach')))
    assert.equal(detach-release,3)
    const free=track[detach]
    const gap=(i:number)=>mm(xy(track[i].p,track[i].target))
    const crossing=track.findIndex((s,i)=>i>detach && s.p[2]<=G.rim)
    assert.ok(hit>crossing && crossing>detach)
    let peak=detach
    for(let i=detach;i<hit;i++){
      const {p,v,fingers}=track[i], next=track[i+1]
      assert.equal(fingers,0)
      if(p[2]>track[peak].p[2]) peak=i
      for(let a=0;a<3;a++){
        near(next.v[a]-v[a],a===2 ? -.00981 : 0)
        near(next.p[a]-p[a],next.v[a]*.001)
      }
    }
    const a=track[crossing-1], b=track[crossing]
    const u=(a.p[2]-G.rim)/(a.p[2]-b.p[2])
    const lerp=(x:number[],y:number[])=>x.map((v,i)=>v+(y[i]-v)*u)
    const location=lerp(a.p,b.p)
    const error=xy(location,lerp(a.target,b.target))
    near(error,event('rim').value!)
    near((crossing-1+u)/1000,event('rim').t,1e-6)
    const travel=mm(xy(free.p,location)), rise=mm(track[peak].p[2]-free.p[2])
    const speed=Math.hypot(...free.v)
    console.log({j,command,release,detach,commandGapMm:gap(command),releaseGapMm:gap(release),
      freeGapMm:gap(detach),velocity:free.v,speed,peak,apexMm:mm(track[peak].p[2]),
      riseMm:rise,toRimMm:travel,hit,toContactMm:mm(xy(free.p,track[hit].p)),errorMm:mm(error)})
    near(gap(command),j?509.90:158.17,.02)
    near(gap(release),j?368.74:158.17,.02)
    near(mm(error),j?8.50:6.80,.02)
    if(j){
      assert.equal(release-command,190)
      near(speed,1.470,.001)
      near(rise,75.88,.02)
      near(travel,304.37,.02)
    }
    // Check every millisecond from the start of each catch window through
    // the end of the episode, including the first ball during the throw.
    const retained=track.slice(ms(event('caught'))-500)
    assert.ok(retained.length>=501)
    for(const {p,v,target} of retained) {
      assert.ok(xy(p,target)<=G.clearance+.002 && Math.abs(v[2])<.18)
      assert.ok(p[2]>=G.ballRadius && p[2]<G.rim-G.ballRadius)
    }
  }
})

test('the first drop needs lead, and a second throw needs its own commitment rule',()=>{
  const saved=JSON.parse(readFileSync('experiments/learning.json','utf8'))
  const spec=preset('trick','en')
  for(const base of [saved.request.previous,saved.repair.policy]){
    const policy=parsePolicy({...base,steps:spec.policy.steps})
    const frames:Frame[]=[]
    const result=new Run(sim,{...spec,policy}).finish(frames)
    const first=base===saved.request.previous
    assert.equal(result.success,false)
    assert.equal(result.reason,first?'Missed cup':'No release window')
    assert.equal(frames.at(-1)!.step,first?0:1)
    if(first) near(mm(result.error!),147.76,.02)
  }
})

test('a speed change before commitment retimes the throw, a later one can defeat it',()=>{
  function replay(tick?:number,fixed?:number){
    const spec=preset('trick','en')
    if(tick) addEvent(spec.scenario,{kind:'speed',tick,speed:.4})
    const act=compilePolicy(spec.policy)
    const run=new Run(sim,spec,o=>{
      const d=act(o)
      if(fixed!==undefined && o.step===1) d.release=o.ready && !o.blocked && o.elapsed>=fixed
      return d
    })
    const frames:Frame[]=[]
    const result=run.finish(frames)
    const swing=frames.find(f=>f.events.some(e=>e.type==='swing'))!
    return {result,swing,frames}
  }
  const reference=replay(), slowed=replay(876), frozen=replay(876,reference.swing.observation!.elapsed)
  assert.deepEqual(slowed.frames.slice(0,876),reference.frames.slice(0,876))
  assert.equal(reference.swing.t,8.83)
  assert.equal(slowed.swing.t,9.15)
  assert.ok(slowed.result.success)
  near(mm(slowed.result.error!),12.12,.02)
  assert.equal(frozen.swing.t,reference.swing.t)
  assert.equal(frozen.result.reason,'Missed cup')
  near(mm(frozen.result.error!),123.91,.02)
  const late=replay(888)
  assert.equal(late.result.reason,'Missed cup')
  assert.equal(late.swing.t,reference.swing.t)
  // The arm completes its swing even when the cup changes speed.
  for(let i=888;i<=935;i++) assert.deepEqual(late.frames[i].bodies.red,reference.frames[i].bodies.red)
})
