/** Prospective, one-pass evaluation. Only "run" imports the physics engine. */
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {appendFileSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import type {Frame,Policy,Simulation,Vec2} from '../../src/contract'
import {Run,validateScenes} from '../../src/lab/experiment'
import {dualTransfer} from '../../src/lab/transfer'
import {Drive,rng,type Scenario} from '../../src/lab/track'
import {pack,unpack} from '../../src/lab/share'

const [mode,revision,folder]=process.argv.slice(2)
const file='experiments/film-test/manifest.json'
const archived='experiments/transfer/trial/frozen.json'
const frozenHash='03e5777c57e99a2ba29372ddfda066fc9953a4905a25c2d319ab7b0df1d4636b'
const sha=(x:string|Buffer)=>createHash('sha256').update(x).digest('hex')
const lf=(x:string)=>x.replaceAll('\r\n','\n')
const text=(p:string)=>lf(readFileSync(p,'utf8'))
const pretty=(x:unknown)=>JSON.stringify(x,null,2)+'\n'
const save=(p:string,s:string)=>writeFileSync(p,s,{flag:'wx'})
const arms=['before','after','hand'] as const
type Arm=typeof arms[number]
const tracks=['line','wave','bend','draw'] as const
const ticks={slip:95,barrier:313,reverse:844}
const events:Scenario['events']=[{kind:'slip',tick:ticks.slip},{kind:'barrier',tick:ticks.barrier,up:true},
  {kind:'reverse',tick:ticks.reverse}]
const namespace='film-transfer-v1/'+frozenHash+'/'

function generate(){
  const old='experiments/transfer/manifest.json',bench='tools/policy/results/paired.ndjson'
  assert.equal(sha(text(archived)),frozenHash)
  const frozen=JSON.parse(text(archived)), prior=JSON.parse(text(old))
  assert.equal(sha(text(old)),frozen.manifest)
  const policies={} as Record<Arm,Policy>
  for(const arm of arms){
    const policy=frozen.policies[arm]
    const next=dualTransfer(structuredClone(policy))
    assert.deepEqual(next.scenario.events,events)
    assert.deepEqual(next.policy,{...policy,steps:[{ball:'orange',cup:'blue'},{ball:'red',cup:'white',motion:'toss'}]})
    policies[arm]=next.policy
  }
  const excluded=new Set(validateScenes(prior.training.scenario,prior.training.policy).map(([,s])=>s.seed))
  for(const {scene:{seed}} of JSON.parse(text('experiments/paired/manifest.json')).cases)excluded.add(seed).add(seed+0x400000)
  for(const {scenario:{seed}} of JSON.parse(text('experiments/holdout/manifest.json')).scenes)excluded.add(seed).add((seed^0xab4c712f)>>>0)
  for(const {scenario} of prior.scenes)excluded.add(scenario.seed)
  for(const line of text(bench).trimEnd().split('\n'))for(const {seed} of JSON.parse(line).rows)excluded.add(seed)
  const scenes=Array.from({length:120},(_,i)=>{
    const id=String(i+1).padStart(3,'0'),seed=parseInt(sha(namespace+id).slice(0,8),16)
    assert.ok(!excluded.has(seed),'Repeated seed '+id)
    excluded.add(seed)
    const random=rng(seed),sample=(a:number,b:number)=>+(a+(b-a)*random()).toFixed(6)||0
    const offset=():Vec2=>[sample(-.001,.012),sample(-.015,.015)]
    const track=tracks[Math.floor(i/30)],band=Math.floor(i/5)%3,sector=i%5
    const scenario:Scenario={seed,track,twin:true,direction:i%30<15?-1:1,
      speed:sample(.30+band*.35/3,.30+(band+1)*.35/3),
      phase:sample(sector*2*Math.PI/5,(sector+1)*2*Math.PI/5),
      center:[sample(.451,.469),sample(-.027,.027)],stands:[offset(),offset()],events:structuredClone(events)}
    if(track==='draw'){
      const a=random()*2*Math.PI,b=random()*2*Math.PI
      scenario.sketch=Array.from({length:9},(_,k)=>Math.round(20*Math.sin(a+k*Math.PI/4)+4*Math.sin(b+k*Math.PI/2))||0)
    }
    for(const arm of arms){
      const spec={scenario,policy:policies[arm]}
      assert.deepEqual(unpack(pack(spec)),spec,id+' '+arm)
    }
    return {id,band,sector,scenario}
  })
  const sources=[...Object.keys(prior.sha256).filter(name=>!name.startsWith('tools/')&&name!=='src/sim/learn.ts'),
    old,bench,archived,'src/lab/transfer.ts','tools/film-test/run.ts','tools/film-test/protocol.md']
  const binaries=[...Object.keys(prior.runtime),'node_modules/fflate/esm/index.mjs']
  return {namespace,node:process.version,sha256:Object.fromEntries(sources.map(p=>[p,sha(text(p))])),
    runtime:Object.fromEntries(binaries.map(p=>[p,sha(readFileSync(p))])),policies,scenes}
}

const manifest=generate(),digest=sha(pretty(manifest))
if(mode==='plan'){
  mkdirSync('experiments/film-test',{recursive:true})
  save(file,pretty(manifest))
}
assert.equal(sha(text(file)),digest,'Manifest, source files or runtime differ from registration')
if(mode==='plan'||mode==='check'){
  console.log('120 inputs, 360 share round trips, SHA-256',digest)
  process.exit(0)
}
if(mode==='link'){
  const scene=manifest.scenes.find(s=>s.id===revision)
  assert.ok(scene&&arms.includes(folder as Arm),'Use link ID before|after|hand')
  console.log('https://make-it-miss.togetherconsider.workers.dev/?tour=0'+pack({scenario:scene.scenario,policy:manifest.policies[folder as Arm]}))
  process.exit(0)
}
assert.ok(['registered','run','verify'].includes(mode))
assert.match(revision,/^[0-9a-f]{40}$/,'Supply the full registration commit')
for(const [p,h] of Object.entries({...manifest.sha256,[file]:digest})){
  const committed=execFileSync('git',['show',revision+':'+p],{encoding:'utf8',maxBuffer:8e6})
  assert.equal(sha(lf(committed)),h,p)
}
if(mode==='registered'){console.log('Registered inputs verified',digest);process.exit(0)}
assert.ok(folder,'Specify a results directory')

type Event=[tick:number,step:number,type:string,rimMm?:number]
function score(sim:Simulation,scenario:Scenario,policy:Policy){
  const frames:Frame[]=[],result=new Run(sim,{scenario:structuredClone(scenario),policy}).finish(frames)
  const drive=new Drive(scenario),alt=new Drive({...scenario,events:scenario.events.filter(e=>e.kind!=='reverse')})
  let prior=alt.start(),gate:number|null=null,changed:number|null=null,opposite:number|null=null
  const prefix=createHash('sha256'),log:Event[]=[]
  frames.forEach(({t,step,phase,bodies,events,decision,observation},i)=>{
    const [x,y]=bodies.blue.p,[a,b]=i?drive.next().cup:drive.start(),other=i?alt.next().cup:prior
    assert.ok(t===i/100&&Math.hypot(x-a,y-b,bodies.white.p[1]+b)<1e-10)
    if(step===0||frames[i-1]?.step===0)
      prefix.update(JSON.stringify([t,step,phase,bodies,events,decision?.aim,decision?.release,observation])+'\n')
    for(const e of events){
      const row:Event=[i,e.step!,e.type]
      if(e.type==='rim')row.push(+(e.value!*1000).toFixed(3))
      log.push(row)
    }
    if(i>=ticks.barrier&&bodies.barrier.p[2]+.125>=.100)gate??=i
    if(i>=ticks.reverse){
      if(Math.hypot(x-other[0],y-other[1])>=.001)changed??=i
      const v=(y-frames[i-1].bodies.blue.p[1])*100,w=(other[1]-prior[1])*100
      if(i<=ticks.reverse+40&&v*w<0&&Math.min(Math.abs(v),Math.abs(w))>.001)opposite??=i
    }
    prior=other
  })
  return {orange:prefix.digest('hex'),record:{end:frames.length-1,success:result.success,reason:result.reason,
    second:frames.some(f=>f.step===1),gate,changed,opposite,log}}
}
type Score=ReturnType<typeof score>['record']
type Row={id:string;orange:string;scores:Record<Arm,Score>}
const tickOf=(s:Score,type:string,step?:number)=>s.log.find(([,n,k])=>k===type&&(step===undefined||step===n))?.[0]??null
function summarize(rows:Row[]){
  const stats=Object.fromEntries(arms.map(arm=>{
    const scores=rows.map(r=>r.scores[arm])
    const count=(f:(s:Score)=>boolean)=>scores.filter(f).length
    const frequencies=(v:string[])=>Object.fromEntries([...new Set(v)].sort().map(k=>[k,v.filter(x=>x===k).length]))
    const requests=Object.fromEntries(Object.entries(ticks).map(([name,tick])=>[name,{
      delivered:count(s=>s.end>=tick),timing:frequencies(scores.map(s=>{
        const swing=tickOf(s,'swing',1)
        return s.end<tick?'unreached':swing===null?'noSwing':tick<swing?'before':tick===swing?'sameTick':'after'
      }))}]))
    const occurrences=(k:string,n?:number)=>count(s=>tickOf(s,k,n)!==null)
    return [arm,{orange:occurrences('caught',0),second:count(s=>s.second),swung:occurrences('swing',1),
      opened:occurrences('release',1),red:occurrences('caught',1),both:count(s=>s.success),
      failures:frequencies(scores.filter(s=>!s.success).map(s=>(s.second?'red':'orange')+' / '+s.reason)),
      requests,effects:{pull:occurrences('pull'),slip:occurrences('slip'),retry:occurrences('retry'),
        gate:count(s=>s.gate!==null),blocked:occurrences('blocked'),changed:count(s=>s.changed!==null),
        opposite:count(s=>s.opposite!==null)}}]
  }))
  function paired(reference:Arm){
    const only=(a:Arm,b:Arm)=>rows.filter(r=>r.scores[a].success&&!r.scores[b].success).map(r=>r.id)
    const gains=only('after',reference),losses=only(reference,'after')
    return {net:gains.length-losses.length,gains,losses,
      both:rows.filter(r=>r.scores.after.success&&r.scores[reference].success).length,
      neither:rows.filter(r=>!r.scores.after.success&&!r.scores[reference].success).length}
  }
  return {n:rows.length,stats,afterVsBefore:paired('before'),afterVsHand:paired('hand')}
}

const output=join(folder,'rows.jsonl'),report=join(folder,'summary.json')
if(mode==='run'){
  mkdirSync(folder)
  const {createSim}=await import('../../src/sim')
  const sim=await createSim()
  try{
    for(const {id,scenario} of manifest.scenes){
      const scores={} as Record<Arm,Score>,hashes=new Set<string>()
      for(const key of arms){
        const {orange,record}=score(sim,scenario,manifest.policies[key])
        scores[key]=record
        hashes.add(orange)
      }
      assert.equal(hashes.size,1,id+' first stage mismatch')
      appendFileSync(output,JSON.stringify({id,orange:[...hashes][0],scores})+'\n')
      if(+id%12===0)console.log('Completed',id,'of 120')
    }
  }finally{sim.dispose()}
}
const raw=text(output),rows:Row[]=raw.trimEnd().split('\n').map(s=>JSON.parse(s))
assert.deepEqual(rows.map(r=>r.id),manifest.scenes.map(s=>s.id))
for(const row of rows){
  assert.match(row.orange,/^[0-9a-f]{64}$/)
  for(const key of arms){
    const s=row.scores[key]
    assert.equal(s.second,tickOf(s,'caught',0)!==null)
    assert.equal(s.success,s.second&&tickOf(s,'caught',1)!==null)
    assert.equal(s.second,row.scores.before.second)
    assert.ok(s.end>=1&&s.end<=3200&&Number.isInteger(s.end))
    for(const [tick,earliest] of [[s.gate,ticks.barrier],[s.changed,ticks.reverse],[s.opposite,ticks.reverse]] as const)
      assert.ok(tick===null||(tick>=earliest&&tick<=s.end))
    assert.ok(s.log.every(([tick])=>tick>=0&&tick<=s.end))
  }
}
const primary=summarize(rows)
const byTrack=Object.fromEntries(tracks.map(track=>[track,arms.map(k=>
  rows.filter((r,i)=>manifest.scenes[i].scenario.track===track&&r.scores[k].success).length)]))
const data=pretty({revision,manifest:digest,rows:sha(raw),primary,order:arms,byTrack})
if(mode==='run')save(report,data)
else assert.equal(text(report),data,'Saved summary does not match the complete trial records')
console.log(pretty(primary))
