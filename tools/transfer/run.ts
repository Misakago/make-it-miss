/** Prospective, single-fit transfer comparison. Only "run" loads MuJoCo. */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import type { Frame, Policy, Simulation } from '../../src/contract'
import { preset } from '../../src/lab/challenges'
import { Run, validateScenes } from '../../src/lab/experiment'
import { validScene } from '../../src/lab/share'
import { Drive, rng, type Scenario } from '../../src/lab/track'
import { practicePolicy } from '../../src/policy/practice'
import { tossPolicy } from '../../src/policy/toss'

const root='experiments/transfer'
const file=root+'/manifest.json'
const paired='experiments/paired/manifest.json', previous='experiments/holdout/manifest.json'
const sha=(s:string|Buffer)=>createHash('sha256').update(s).digest('hex')
const lf=(s:string)=>s.replaceAll('\r\n','\n')
const text=(p:string)=>lf(readFileSync(p,'utf8'))
const pretty=(x:unknown)=>JSON.stringify(x,null,2)+'\n'
const save=(p:string,s:string)=>writeFileSync(p,s,{flag:'wx'})
const files=[
  'tools/transfer/run.ts','tools/transfer/protocol.md',paired,previous,'experiments/learning.json',
  'package.json','package-lock.json','tsconfig.json','public/physics/panda.xml','src/contract.ts',
  ...['challenges','experiment','share','track'].map(n=>'src/lab/'+n+'.ts'),
  ...['index','learn','plant','swing'].map(n=>'src/sim/'+n+'.ts'),
  ...['cases','display','examples','expression','index','local','model','practice','program','prompts','toss']
    .map(n=>'src/policy/'+n+'.ts'),
]

function plan(){
  const training={scenario:{...preset('trick','en').scenario,events:[]},policy:practicePolicy()}
  assert.deepEqual(training,preset('learn','en'))
  const hand=tossPolicy(training.policy.steps)
  const excluded=new Set(validateScenes(training.scenario,training.policy).map(([,s])=>s.seed))
  for(const {scene:{seed}} of JSON.parse(text(paired)).cases) excluded.add(seed).add(seed+0x400000)
  for(const {scenario:{seed}} of JSON.parse(text(previous)).scenes) excluded.add(seed).add((seed^0xab4c712f)>>>0)
  const namespace='red-throw-transfer-v1/'+sha(text(previous))+'/'
  const scenes=Array.from({length:96},(_,i)=>{
    const id=String(i+1).padStart(3,'0')
    const seed=parseInt(sha(namespace+id).slice(0,8),16)
    assert.ok(!excluded.has(seed),'Duplicate or previously used seed '+id)
    excluded.add(seed)
    const random=rng(seed)
    const draw=(a:number,b:number)=>+(a+(b-a)*random()).toFixed(6)
    const band=Math.floor(i/24), sector=i%12
    const scenario:Scenario={
      seed,twin:true,track:'wave',direction:i%24<12?-1:1,
      speed:draw(.30+band*.0875,.30+(band+1)*.0875),
      phase:draw(sector*Math.PI/6,(sector+1)*Math.PI/6),
      center:[.46,draw(-.027,.027)],stands:[[0,0],[draw(-.001,.012),draw(-.015,.015)]],events:[],
    }
    assert.ok(validScene(scenario),id)
    return {id,band,sector,scenario}
  })
  const binaries=['mujoco.js','mujoco.wasm'].map(f=>'node_modules/@mujoco/mujoco/'+f)
  return {namespace,node:process.version,
    sha256:Object.fromEntries(files.map(f=>[f,sha(text(f))])),
    runtime:Object.fromEntries(binaries.map(f=>[f,sha(readFileSync(f))])),
    training,hand,scenes}
}

const manifest=plan()
const digest=sha(pretty(manifest))
const [mode,revision,folder='trial']=process.argv.slice(2)
if(mode==='plan'){
  mkdirSync(root,{recursive:true})
  save(file,pretty(manifest))
  console.log('Planned',manifest.scenes.length,'matched scenes',digest)
  process.exit(0)
}
assert.equal(sha(text(file)),digest,'Working files differ from registration')
if(mode==='check'){
  console.log('Manifest verified',digest)
  process.exit(0)
}
assert.ok(['verify','run','summary'].includes(mode),'Expected plan, check, verify, run or summary')
assert.match(revision,/^[a-f0-9]{40}$/,'Supply the full registration commit')
for(const [name,expected] of Object.entries({...manifest.sha256,[file]:digest})){
  const content=execFileSync('git',['show',revision+':'+name],{encoding:'utf8',maxBuffer:8e6})
  assert.equal(sha(lf(content)),expected,'Unregistered content in '+name)
}
if(mode==='verify'){
  console.log('Registered inputs verified',revision,digest)
  process.exit(0)
}
assert.match(folder,/^[a-z0-9][a-z0-9_-]*$/)
const out=root+'/'+folder+'/'
const arms=['before','after','hand'] as const
type Arm=typeof arms[number]

function episode(sim:Simulation,scenario:Scenario,policy:Policy){
  const frames:Frame[]=[]
  const result=new Run(sim,{scenario,policy}).finish(frames)
  const drive=new Drive(scenario)
  for(const [i,f] of frames.entries()){
    const [x,y]=i?drive.next().cup:drive.start()
    const {blue,white}=f.bodies
    assert.equal(f.t,i/100)
    assert.ok(Math.hypot(blue.p[0]-x,blue.p[1]-y,white.p[1]+y)<1e-10)
  }
  const events=frames.flatMap(f=>f.events)
  assert.equal(events.some(e=>e.type==='caught'&&e.detail==='white'),result.success)
  return {frames,score:{...result,endTick:frames.length-1,events}}
}
type Score=ReturnType<typeof episode>['score']
type Row={id:string;scores:Record<Arm,Score>}

async function run(){
  mkdirSync(out) // Refuse to overwrite or resume any previous attempt.
  const {createSim}=await import('../../src/sim')
  const {learnThrow}=await import('../../src/sim/learn')
  const sim=await createSim()
  try{
    const {scenario,policy:before}=manifest.training
    const {frames,score}=episode(sim,scenario,before)
    assert.equal(score.reason,'Missed cup')
    const log=frames.map(({t,step,phase,observation,events,result})=>
      ({t,step,phase,observation,events,result}))
    const trace=log.map(f=>JSON.stringify(f)+'\n').join('')
    save(out+'training.jsonl',trace)
    const proposal=learnThrow(before,log)
    const policies={before,after:proposal?.policy??before,hand:manifest.hand}
    const frozen=pretty({revision,manifest:digest,training:sha(trace),score,
      fit:proposal?.fit??null,policies})
    save(out+'frozen.json',frozen)
    // No controller or simulator state crosses episodes. No further fitting.
    for(const {id,scenario} of manifest.scenes){
      const programs=JSON.parse(frozen).policies
      const scores=Object.fromEntries(arms.map(a=>[a,episode(sim,scenario,programs[a]).score]))
      appendFileSync(out+'rows.jsonl',JSON.stringify({id,scores})+'\n')
      if(+id%12===0)console.log('Completed',id,'of 096')
    }
  }finally{sim.dispose()}
}

function summarize(rows:Row[]){
  const stats=Object.fromEntries(arms.map(arm=>{
    const s=rows.map(r=>r.scores[arm])
    const count=(name:string)=>s.filter(v=>v.events.some(e=>e.type===name)).length
    const offsets=s.flatMap(v=>v.events.filter(e=>e.type==='rim').map(e=>e.value!))
    const failures=s.filter(v=>!v.success).map(v=>v.reason)
    return [arm,{caught:count('caught'),swung:count('swing'),opened:count('release'),rim:offsets.length,
      meanRimMm:offsets.length?+(1000*offsets.reduce((x,y)=>x+y)/offsets.length).toFixed(3):null,
      failures:Object.fromEntries([...new Set(failures)].map(k=>[k,failures.filter(v=>v===k).length]))}]
  }))
  function compare(a:Arm,b:Arm){
    const count=(x:boolean,y:boolean)=>rows.filter(r=>r.scores[a].success===x&&r.scores[b].success===y).length
    const gain=count(true,false),loss=count(false,true)
    return {gain,loss,both:count(true,true),neither:count(false,false),net:gain-loss}
  }
  return {n:rows.length,stats,afterVsBefore:compare('after','before'),
    afterVsHand:compare('after','hand'),handVsBefore:compare('hand','before')}
}

if(mode==='run')await run()
const frozen=text(out+'frozen.json'), registration=JSON.parse(frozen)
assert.equal(registration.revision,revision)
assert.equal(registration.manifest,digest)
assert.equal(registration.training,sha(text(out+'training.jsonl')))
const data=text(out+'rows.jsonl')
const rows:Row[]=data.trimEnd().split('\n').map(s=>JSON.parse(s))
assert.deepEqual(rows.map(r=>r.id),manifest.scenes.map(s=>s.id))
const slice=(test:(s:typeof manifest.scenes[number])=>boolean)=>
  summarize(rows.filter((_,i)=>test(manifest.scenes[i])))
const summary={revision,manifest:digest,frozen:sha(frozen),rows:sha(data),primary:summarize(rows),
  bands:[0,1,2,3].map(b=>slice(s=>s.band===b)),
  direction:[-1,1].map(d=>slice(s=>s.scenario.direction===d))}
if(mode==='run')save(out+'summary.json',pretty(summary))
else assert.equal(text(out+'summary.json'),pretty(summary),'Summary does not match rows')
console.log(pretty(summary.primary))
