/** Freeze the four policies and all independent inputs before scoring. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Frame, Policy, Simulation, Vec2 } from '../../src/contract'
import { preset } from '../../src/lab/challenges'
import { Run } from '../../src/lab/experiment'
import { validScene } from '../../src/lab/share'
import { Drive, rng, type Intervention, type Scenario } from '../../src/lab/track'
import { parsePolicy } from '../../src/policy'

const revision='0b3805ff6924bab969ee58ea05e31964ea32465c'
const primary=['clean','recovery','reverse','speed'] as const
type Group=typeof primary[number]
const arms=['clock','velocity','quadratic','trick'] as const
const manifestPath='experiments/holdout/manifest.json'
const sha=(s:string)=>createHash('sha256').update(s).digest('hex')
const text=(file:string)=>readFileSync(file,'utf8').replaceAll('\r\n','\n')
const json=(x:unknown)=>JSON.stringify(x,null,2)+'\n'
const save=(file:string,s:string)=>writeFileSync(file,s,{flag:'wx'})
const source=[
  'tools/holdout/protocol.md','tools/holdout/run.ts','package-lock.json','public/physics/panda.xml',
  'experiments/learning.json','src/contract.ts','src/lab/challenges.ts','src/lab/experiment.ts',
  'src/lab/track.ts','src/lab/share.ts','src/sim/index.ts','src/sim/plant.ts','src/sim/swing.ts',
  'src/policy/expression.ts','src/policy/program.ts','src/policy/toss.ts',
]

function programs(){
  const trick=preset('trick','en').policy
  const forecast=(x:string,y:string)=>{
    const vars:Record<string,string>={...trick.let,x,y}
    delete vars['w2']
    delete vars['drift']
    return parsePolicy({...trick,let:vars})
  }
  const drop=JSON.parse(text('experiments/learning.json')).repair.policy
  return {
    clock:parsePolicy({...trick,release:'elapsed >= (step ? 2.85 : 5.10)'}),
    velocity:forecast('cupX + vx * t','cupY + vy * t'),
    quadratic:forecast(drop.let.x,drop.let.y),
    trick,
  }
}

function change(scene:Scenario,tick:number,reverse:boolean):Intervention {
  return reverse ? {tick,kind:'reverse'} : {tick,kind:'speed',speed:scene.speed<.475 ? .65 : .30}
}

function draw(group:Group,i:number){
  const id=group+'-'+String(i+1).padStart(2,'0')
  const seed=parseInt(sha('two-cups-v1/'+revision+'/'+id).slice(0,8),16)
  const random=rng(seed)
  const range=(a:number,b:number)=>a+(b-a)*random()
  const sample=(a:number,b:number)=>+range(a,b).toFixed(6)
  const integer=(a:number,b:number)=>Math.floor(range(a,b+1))
  const lane=Math.floor(i/6), band=Math.floor((i%6)/2)
  const track=(['line','wave','bend','draw'] as const)[lane]
  const offset=():Vec2=>[sample(-.001,.012),sample(-.015,.015)]
  const scenario:Scenario={
    seed,track,twin:true,direction:i%2 ? 1 : -1,
    speed:+(.30+.35*(band+random())/3).toFixed(6),phase:sample(0,2*Math.PI),
    center:[sample(.451,.469),sample(-.027,.027)],stands:[offset(),offset()],events:[],
  }
  if(track==='draw'){
    const a=range(0,2*Math.PI), b=range(0,2*Math.PI)
    scenario.sketch=Array.from({length:9},(_,k)=>
      Math.round(20*Math.sin(a+k*Math.PI/4)+4*Math.sin(b+k*Math.PI/2)))
  }
  if(group!=='clean') scenario.events.push({kind:'slip',tick:integer(90,97)},
    {kind:'barrier',tick:integer(299,325),up:true})
  if(group==='reverse'||group==='speed') scenario.events.push(change(scenario,integer(735,955),group==='reverse'))
  assert.ok(validScene(scenario),id)
  return {id,scenario}
}

function plan(){
  const scenes=primary.flatMap(group=>Array.from({length:24},(_,i)=>draw(group,i)))
  assert.equal(new Set(scenes.map(s=>s.scenario.seed)).size,96)
  const stress=scenes.filter(s=>s.id.startsWith('recovery-')).map(({id,scenario},i)=>({
    id:id.replace('recovery','stress'),parent:id,
    lag:2+Math.floor(15*rng(scenario.seed^0xab4c712f)()),
    reverse:(i+Math.floor(i/6))%2===0,
  }))
  return {revision,sha256:Object.fromEntries(source.map(f=>[f,sha(text(f))])),
    policies:programs(),scenes,stress,fallbackTick:883}
}

const manifest=plan()
const digest=sha(json(manifest))
const [mode,folder]=process.argv.slice(2)
if(mode==='plan'){
  mkdirSync('experiments/holdout',{recursive:true})
  save(manifestPath,json(manifest))
  console.log('manifest',digest,'primary',manifest.scenes.length,'stress',manifest.stress.length)
  process.exit(0)
}
assert.equal(sha(text(manifestPath)),digest,'Manifest or frozen inputs changed')
assert.ok(folder,'Specify a new output directory')
const file=(name:string)=>join(folder,name+'.json')

function exposure(scene:Scenario,event:Intervention,frames:Frame[],swing:number|null){
  const reached=event.tick<frames.length
  const timing=!reached?'unreached':swing===null?'noSwing':
    event.tick<swing?'before':event.tick===swing?'sameTick':'after'
  let effectTick:number|null=null, oppositeYTick:number|null=null
  if(reached){
    if(event.kind==='slip'||event.kind==='nudge'){
      if(frames[event.tick].events.some(e=>e.type===(event.kind==='slip'?'pull':'nudge'))) effectTick=event.tick
    } else if(event.kind==='barrier'){
      const at=frames.findIndex((f,i)=>i>=event.tick && f.bodies.barrier.p[2]+.125>=.100)
      if(at!==-1) effectTick=at
    } else {
      const alternative=new Drive({...scene,events:scene.events.filter(e=>e!==event)})
      let prior=alternative.start()
      for(let i=1;i<frames.length;i++){
        const forecast=alternative.next().cup
        const [x,y]=frames[i].bodies.blue.p
        if(i>=event.tick && Math.hypot(x-forecast[0],y-forecast[1])>=.001) effectTick??=i
        if(event.kind==='reverse' && i>=event.tick && i<=event.tick+40){
          const vy=100*(y-frames[i-1].bodies.blue.p[1]), other=100*(forecast[1]-prior[1])
          if(vy*other<0 && Math.min(Math.abs(vy),Math.abs(other))>.001) oppositeYTick??=i
        }
        prior=forecast
      }
    }
  }
  return {kind:event.kind,tick:event.tick,reached,timing,effectTick,oppositeYTick}
}

function score(sim:Simulation,scenario:Scenario,policy:Policy){
  const frames:Frame[]=[]
  const result=new Run(sim,{scenario,policy}).finish(frames)
  const events=frames.flatMap(f=>f.events)
  const captures=events.filter(e=>e.type==='caught')
  const swing=events.find(e=>e.type==='swing')
  const swingTick=swing ? Math.round(100*swing.t) : null
  const secondReached=frames.some(f=>f.step===1)
  const first=!!captures.find(e=>e.step===0)
  const second=!!captures.find(e=>e.step===1)
  assert.equal(first,secondReached)
  assert.equal(first&&second,result.success)
  // Verify the same physical drive prefix independently of termination.
  const verify=new Drive(scenario)
  for(let i=0;i<frames.length;i++){
    const [x,y]=i?verify.next().cup:verify.start()
    const {blue,white}=frames[i].bodies
    assert.ok(Math.hypot(blue.p[0]-x,blue.p[1]-y,white.p[1]+y)<1e-10)
  }
  const exposures=scenario.events.map(e=>exposure(scenario,e,frames,swingTick))
  return {first,secondReached,swingTick,second,both:result.success,endTick:frames.length-1,
    reason:result.reason,events,exposures}
}
type Score=ReturnType<typeof score>
type Scene=typeof manifest.scenes[number]
type Row=Scene & {scores:Record<typeof arms[number],Score>}
function read(group:string):Row[]{
  const {manifestSha256,rows}=JSON.parse(text(file(group)))
  assert.equal(manifestSha256,digest)
  assert.equal(rows.length,24)
  return rows
}
function cases(group:string):Scene[]{
  if(group!=='stress')return manifest.scenes.filter(s=>s.id.startsWith(group+'-'))
  const recovery=read('recovery')
  return manifest.stress.map(({id,parent,lag,reverse},i)=>{
    const {scenario,scores}=recovery[i]
    assert.equal(recovery[i].id,parent)
    assert.deepEqual(scenario,manifest.scenes.find(s=>s.id===parent)!.scenario)
    const tick=(scores.trick.swingTick??manifest.fallbackTick)+lag
    const resolved={...scenario,events:[...scenario.events,change(scenario,tick,reverse)]}
    assert.ok(validScene(resolved))
    return {id,scenario:resolved}
  })
}

function summarize(rows:Row[]){
  return Object.fromEntries(arms.map(arm=>{
    const scores=rows.map(r=>r.scores[arm])
    const tally=(f:(s:Score)=>boolean)=>scores.filter(f).length
    const all=scores.flatMap(s=>s.exposures)
    const exposureCounts=Object.fromEntries([...new Set(all.map(e=>e.kind))].map(kind=>{
      const group=all.filter(e=>e.kind===kind)
      const count=(f:(e:typeof group[number])=>boolean)=>group.filter(f).length
      const bins=['before','sameTick','after','noSwing','unreached']
      return [kind,{scheduled:group.length,reached:count(e=>e.reached),effect:count(e=>e.effectTick!==null),
        oppositeY:count(e=>e.oppositeYTick!==null),
        timing:Object.fromEntries(bins.map(b=>[b,count(e=>e.timing===b)]))}]
    }))
    return [arm,{n:rows.length,first:tally(s=>s.first),secondReached:tally(s=>s.secondReached),
      committed:tally(s=>s.swingTick!==null),second:tally(s=>s.second),both:tally(s=>s.both),
      trickOnly:rows.filter(r=>r.scores.trick.both&&!r.scores[arm].both).length,
      comparatorOnly:rows.filter(r=>!r.scores.trick.both&&r.scores[arm].both).length,
      exposureCounts}]
  }))
}

const groups=[...primary,'stress']
if(mode==='summary'){
  const sets=Object.fromEntries(groups.map(g=>{
    const rows=read(g)
    assert.deepEqual(rows.map(({id,scenario})=>({id,scenario})),cases(g))
    return [g,rows]
  }))
  const combined=primary.flatMap(g=>sets[g])
  const summary={manifestSha256:digest,primary:summarize(combined),
    groups:Object.fromEntries(groups.map(g=>[g,summarize(sets[g])])),
    stressFallbacks:sets.recovery.filter(r=>r.scores.trick.swingTick===null).length}
  save(file(mode),json(summary))
  console.log(json(summary))
}else{
  assert.ok(groups.includes(mode),'Expected a group or summary')
  const selected=cases(mode)
  assert.equal(selected.length,24)
  const {createSim}=await import('../../src/sim')
  const sim=await createSim()
  try{
    const rows=selected.map(({id,scenario})=>{
      const scores=Object.fromEntries(arms.map(arm=>[arm,score(sim,scenario,manifest.policies[arm])]))
      console.log(id)
      return {id,scenario,scores}
    })
    mkdirSync(folder,{recursive:true})
    save(file(mode),JSON.stringify({manifestSha256:digest,rows})+'\n')
  }finally{sim.dispose()}
}
