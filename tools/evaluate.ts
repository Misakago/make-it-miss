/** Paired evaluation. No model, API or parameter search in this command. */
import { writeFile, mkdir, readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { parsePolicy } from '../src/policy'
import { createSim } from '../src/sim'
import { Run } from '../src/lab/experiment'
import { challenge, rng, type Scenario } from '../src/lab/track'
import type { Controller, Frame, Simulation, Policy } from '../src/contract'

const root=process.argv[2] || '.tmp/evaluation'
const count=48
const seedBase=0x77bd2f00
const groups=['line','wave','bend','barrier','reverse'] as const
const {scenario,request,repair}=JSON.parse(await readFile('experiments/learning.json','utf8'))
const starter=parsePolicy(request.previous)
const updated=parsePolicy(repair.policy)
const version=createHash('sha256').update(JSON.stringify([starter,updated])).digest('hex')
await mkdir(root,{recursive:true})

function plan() {
  return groups.flatMap((group,k)=>Array.from({length:count},(_,i)=>{
    const seed=seedBase+1000*k+i
    const scene=challenge(seed,k<3 ? groups[k] as 'line'|'wave'|'bend':'line')
    const random=rng(seed+0x400000)
    if(group==='barrier') scene.events=[{kind:'barrier',tick:65+Math.floor(80*random()),up:true}]
    if(group==='reverse') scene.events=[{kind:'reverse',tick:220+Math.floor(180*random())}]
    return {group,scene}
  }))
}
function score(sim:Simulation,s:Scenario,policy:Policy,ctrl?:Controller) {
  const frames:Frame[]=[]
  const result=new Run(sim,{scenario:s,policy},ctrl).finish(frames)
  const all=frames.flatMap(f=>f.events)
  return {
    caught:result.success, reason:result.reason,
    rimMm:result.error===undefined?null:Math.round(result.error*1000000)/1000,
    release:all.find(e=>e.type==='release')?.t??null,blocked:all.some(e=>e.type==='blocked'),
    end:frames.at(-1)!.t,
  }
}
const sim=await createSim()
const nominal=score(sim,scenario,updated)
if(!nominal.caught || !nominal.release) throw Error('Reference failed')
const fireAt=nominal.release
const cases=plan()
const frozen={version,protocol:1,seedBase,count,groups,fixedRelease:fireAt,cases}
await writeFile(root+'/manifest.json',JSON.stringify(frozen,null,2)+'\n')
console.log('Manifest saved. Frozen policies',version,'fixed release',fireAt)
const start=performance.now()
const records=[]
for(const {group,scene} of cases) {
  const fixed=score(sim,scene,starter,o=>({aim:[o.anchorX,o.anchorY],release:o.ready && o.elapsed>=fireAt}))
  const current=score(sim,scene,starter)
  const patched=score(sim,scene,updated)
  records.push({group,seed:scene.seed,fixed,current,patched})
  if(records.length%12===0) console.log(records.length+'/'+cases.length,Math.round((performance.now()-start)/1000)+'s')
}
sim.dispose()
const summary=[...groups,'total'].map(group=>{
  const rows=records.filter(r=>group==='total'||r.group===group)
  return {group,n:rows.length,...Object.fromEntries((['fixed','current','patched'] as const).map(k=>[k,rows.filter(r=>r[k].caught).length]))}
})
console.table(summary)
await writeFile(root+'/results.json',JSON.stringify({version,summary,records},null,1)+'\n')
