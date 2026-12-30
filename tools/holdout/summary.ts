/** Post-run verifier. No simulator import, program edits or trial selection.
 * Compare decoded trial inputs with decoded registered JSON so a rounded
 * minus zero and its JSON representation agree. See README.md. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SimEvent } from '../../src/contract'
import type { Intervention, Scenario } from '../../src/lab/track'

const manifestSha256='0cfe644218765506aaa9cb439bf372f1c600bb466acf1b9da9a744fb22f199f0'
const folder=process.argv[2]
assert.ok(folder,'Specify the directory containing the five raw group files')
const text=(path:string)=>readFileSync(path,'utf8').replaceAll('\r\n','\n')
const sha=(s:string)=>createHash('sha256').update(s).digest('hex')
const registration=text('experiments/holdout/manifest.json')
assert.equal(sha(registration),manifestSha256)
type Input={id:string; scenario:Scenario}
const manifest:{
  revision:string; sha256:Record<string,string>; scenes:Input[]; fallbackTick:number
  stress:{id:string;parent:string;lag:number;reverse:boolean}[]
}=JSON.parse(registration)
for(const [file,digest] of Object.entries(manifest.sha256)) {
  if(process.argv.includes('--archive-only') && !file.startsWith('tools/holdout/')) continue
  assert.equal(sha(text(file)),digest,file)
}

const arms=['clock','velocity','quadratic','trick'] as const
const primary=['clean','recovery','reverse','speed']
const groups=[...primary,'stress']
const bins=['before','sameTick','after','noSwing','unreached']
type Exposure={
  kind:Intervention['kind'];tick:number;reached:boolean;timing:string
  effectTick:number|null;oppositeYTick:number|null
}
type Score={
  first:boolean;secondReached:boolean;swingTick:number|null;second:boolean;both:boolean
  endTick:number;reason:string;events:SimEvent[];exposures:Exposure[]
}
type Row=Input & {scores:Record<typeof arms[number],Score>}

function verify(row:Row){
  assert.deepEqual(Object.keys(row.scores).sort(),[...arms].sort())
  for(const s of Object.values(row.scores)){
    const catches=s.events.filter(e=>e.type==='caught')
    const swing=s.events.find(e=>e.type==='swing')
    assert.equal(s.swingTick,swing?Math.round(swing.t*100):null)
    assert.equal(s.first,catches.some(e=>e.step===0 && e.detail==='blue'))
    assert.equal(s.first,s.secondReached)
    assert.equal(s.second,catches.some(e=>e.step===1 && e.detail==='white'))
    assert.equal(s.both,s.first&&s.second)
    assert.equal(s.both,s.events.at(-1)!.type==='caught' && catches.length===2)
    assert.equal(s.exposures.length,row.scenario.events.length)
    for(const [i,e] of s.exposures.entries()){
      const request=row.scenario.events[i]
      assert.equal(e.kind,request.kind)
      assert.equal(e.tick,request.tick)
      assert.equal(e.reached,e.tick<=s.endTick)
      assert.equal(e.timing,!e.reached?'unreached':s.swingTick===null?'noSwing':
        e.tick<s.swingTick?'before':e.tick===s.swingTick?'sameTick':'after')
      for(const t of [e.effectTick,e.oppositeYTick]) {
        assert.ok(t===null || (t>=e.tick && t<=s.endTick))
      }
    }
  }
}

const rawSha256:Record<string,string>={}
const sets:Record<string,Row[]>={}
for(const group of groups){
  const raw=text(join(folder,group+'.json'))
  rawSha256[group]=sha(raw)
  const data=JSON.parse(raw)
  assert.equal(data.manifestSha256,manifestSha256)
  const rows:Row[]=data.rows
  assert.equal(rows.length,24)
  const expected=group==='stress'?manifest.stress.map(({id,parent,lag,reverse},i)=>{
    const base=sets.recovery[i]
    assert.equal(base.id,parent)
    const tick=(base.scores.trick.swingTick??manifest.fallbackTick)+lag
    const scene=structuredClone(base.scenario)
    scene.events.push(reverse?{kind:'reverse',tick}:
      {kind:'speed',tick,speed:scene.speed<.475 ? .65 : .30})
    return {id,scenario:scene}
  }):manifest.scenes.filter(x=>x.id.startsWith(group+'-'))
  assert.deepEqual(rows.map(({id,scenario})=>({id,scenario})),expected)
  rows.forEach(verify)
  sets[group]=rows
}

function summarize(rows:Row[]){
  return Object.fromEntries(arms.map(arm=>{
    const scores=rows.map(row=>row.scores[arm])
    const all=scores.flatMap(score=>score.exposures)
    const exposureCounts=Object.fromEntries([...new Set(all.map(e=>e.kind))].map(kind=>{
      const requests=all.filter(e=>e.kind===kind)
      return [kind,{
        scheduled:requests.length,reached:requests.filter(e=>e.reached).length,
        effect:requests.filter(e=>e.effectTick!==null).length,
        oppositeY:requests.filter(e=>e.oppositeYTick!==null).length,
        timing:Object.fromEntries(bins.map(b=>[b,requests.filter(e=>e.timing===b).length])),
      }]
    }))
    const failures:Record<string,number>={}
    for(const s of scores) if(!s.both){
      const key=(s.first?'red / ':'orange / ')+s.reason
      failures[key]=(failures[key]??0)+1
    }
    return [arm,{
      n:rows.length,first:scores.filter(s=>s.first).length,
      secondReached:scores.filter(s=>s.secondReached).length,
      committed:scores.filter(s=>s.swingTick!==null).length,
      second:scores.filter(s=>s.second).length,both:scores.filter(s=>s.both).length,
      trickOnly:rows.filter(r=>r.scores.trick.both&&!r.scores[arm].both).length,
      comparatorOnly:rows.filter(r=>!r.scores.trick.both&&r.scores[arm].both).length,
      exposureCounts,failures,
    }]
  }))
}

const independent=primary.flatMap(g=>sets[g])
assert.equal(new Set(independent.map(r=>r.scenario.seed)).size,96)
const summary={
  manifestSha256,rawSha256,primary:summarize(independent),
  groups:Object.fromEntries(groups.map(g=>[g,summarize(sets[g])])),
  stressFallbacks:sets.recovery.filter(r=>r.scores.trick.swingTick===null).length,
  recoveryToStress:Object.fromEntries(arms.map(arm=>[arm,{
    gained:sets.recovery.filter((r,i)=>!r.scores[arm].both&&sets.stress[i].scores[arm].both).length,
    lost:sets.recovery.filter((r,i)=>r.scores[arm].both&&!sets.stress[i].scores[arm].both).length,
  }])),
}
const output=JSON.stringify(summary,null,2)+'\n'
if(process.argv.includes('--write')) writeFileSync(join(folder,'summary.json'),output,{flag:'wx'})
else if(process.argv.includes('--verify')) assert.equal(output,text(join(folder,'summary.json')))
else process.stdout.write(output)
