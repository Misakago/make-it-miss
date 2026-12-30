/** Post hoc replay of two archived throw programs on published two-ball inputs. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Frame, Policy, SimEvent } from '../../src/contract'
import type { Scenario } from '../../src/lab/track'

const [mode,out='experiments/replay-transfer']=process.argv.slice(2)
assert.ok(mode==='run'||mode==='verify','Use run NEW_DIRECTORY or verify DIRECTORY')
const sha=(s:string|Buffer)=>createHash('sha256').update(s).digest('hex')
const text=(file:string,hash?:string)=>{
  const raw=readFileSync(file,'utf8').replaceAll('\r\n','\n')
  if(hash)assert.equal(sha(raw),hash,file)
  return raw
}
const pins={
  transfer:'1f62ec365d27e83ecfb1a14bba42909836cd1da12467a879db841aaeef51e908',
  programs:'03e5777c57e99a2ba29372ddfda066fc9953a4905a25c2d319ab7b0df1d4636b',
  holdout:'0fd353089177de134ed015ffb34ceb50777919c1a44ee372d7106351c4c50eaf',
  adapter:'b1fbf28066eadbe447ccb45e0156b129c469994fb57d6c77e9ba70748fa5196a',
}
const transfer=JSON.parse(text('experiments/transfer/manifest.json',pins.transfer))
const frozen=JSON.parse(text('experiments/transfer/trial/frozen.json',pins.programs))
assert.equal(frozen.manifest,pins.transfer)
const holdout=JSON.parse(text('experiments/holdout/summary.json',pins.holdout))
const manifest=JSON.parse(text('experiments/holdout/manifest.json',holdout.manifestSha256))
const groups=['clean','recovery','reverse','speed','stress']
const arms=['before','after','hand'] as const
type Arm=typeof arms[number]
type Input={id:string;scenario:Scenario;scores:{trick:{events:SimEvent[];both:boolean;reason:string;endTick:number}}}
const inputs:Input[]=groups.flatMap(group=>{
  // Use the resolved stress schedules verbatim. Never shift them to a new swing.
  const data=JSON.parse(text('experiments/holdout/'+group+'.json',holdout.rawSha256[group]))
  assert.equal(data.manifestSha256,holdout.manifestSha256)
  assert.equal(data.rows.length,24)
  return data.rows
})
assert.equal(new Set(inputs.map(i=>i.id)).size,120)

function compact(events:SimEvent[],endTick:number,reason:string,scenario:Scenario){
  const caught=(step:number)=>events.some(e=>e.step===step&&e.type==='caught')
  const tick=(type:string,step:number)=>{
    const e=events.find(e=>e.type===type&&e.step===step)
    return e?Math.round(e.t*100):null
  }
  const first=caught(0),both=first&&caught(1),swing=tick('swing',1)
  const change=scenario.events.find(e=>e.kind==='reverse'||e.kind==='speed')
  const timing=!change?null:change.tick>endTick?'unreached':swing===null?'noSwing':
    change.tick<swing?'before':change.tick===swing?'sameTick':'after'
  const offset=events.find(e=>e.type==='rim'&&e.step===1)?.value
  return {first,both,swing,release:tick('release',1),rimMm:offset==null?null:+(1000*offset).toFixed(3),
    timing,endTick,failure:both?null:reason}
}
type Row={id:string;orangeSha256:string}&Record<Arm,ReturnType<typeof compact>>

async function replay(){
  for(const [file,hash] of Object.entries(transfer.sha256))text(file,String(hash))
  for(const [file,hash] of Object.entries(transfer.runtime))assert.equal(sha(readFileSync(file)),hash,file)
  text('src/lab/transfer.ts',pins.adapter)
  const {dualTransfer}=await import('../../src/lab/transfer')
  const {Run}=await import('../../src/lab/experiment')
  const {createSim}=await import('../../src/sim')
  const policies=arms.map(arm=>{
    const original:Policy=frozen.policies[arm]
    const {policy}=dualTransfer(structuredClone(original))
    assert.deepEqual(policy,{...original,steps:manifest.policies.trick.steps})
    return policy
  })
  assert.deepEqual(policies[2],manifest.policies.trick)
  const sim=await createSim()
  try{
    return inputs.map(({id,scenario,scores},i)=>{
      const signatures=new Set<string>()
      const [before,after,hand]=policies.map((policy,k)=>{
        const frames:Frame[]=[]
        const result=new Run(sim,{scenario:structuredClone(scenario),policy}).finish(frames)
        const events=frames.flatMap(f=>f.events)
        const score=compact(events,frames.length-1,result.reason,scenario)
        assert.equal(score.both,result.success,id)
        // Optional event fields with undefined values are absent in the JSON archive.
        if(arms[k]==='hand')assert.equal(JSON.stringify(events),JSON.stringify(scores.trick.events),id)
        // Include the transition tick. Only private expression locals may differ.
        const prefix=createHash('sha256')
        for(const {t,step,phase,bodies,events,decision,observation} of frames){
          prefix.update(JSON.stringify([t,step,phase,bodies,events,decision?.aim,decision?.release,observation])+'\n')
          if(step===1)break
        }
        signatures.add(prefix.digest('hex'))
        return score
      })
      assert.equal(signatures.size,1,id+' orange mismatch')
      if((i+1)%12===0)console.log('Replayed',i+1,'of',inputs.length,'starts')
      return {id,orangeSha256:[...signatures][0],before,after,hand}
    })
  }finally{sim.dispose()}
}

function summarize(rows:Row[]){
  const stats=Object.fromEntries(arms.map(key=>{
    const scores=rows.map(r=>r[key])
    const counts=(values:string[])=>Object.fromEntries([...new Set(values)].sort().map(v=>[v,values.filter(x=>x===v).length]))
    return [key,{both:scores.filter(s=>s.both).length,
      failures:counts(scores.flatMap(s=>s.failure?[(s.first?'red':'orange')+' / '+s.failure]:[])),
      requestVsSwing:counts(scores.flatMap(s=>s.timing?[s.timing]:[]))}]
  }))
  const compare=(key:Arm)=>{
    const only=(a:Arm,b:Arm)=>rows.filter(r=>r[a].both&&!r[b].both).map(r=>r.id)
    const gains=only('after',key),losses=only(key,'after')
    return {net:gains.length-losses.length,gains,losses,
      both:rows.filter(r=>r.after.both&&r[key].both).length,neither:rows.filter(r=>!r.after.both&&!r[key].both).length}
  }
  return {n:rows.length,orange:rows.filter(r=>r.hand.first).length,stats,
    afterVsBefore:compare('before'),afterVsHand:compare('hand')}
}

const path=join(out,'rows.jsonl'),report=join(out,'summary.json')
if(mode==='run'){
  mkdirSync(out,{recursive:true})
  assert.equal(readdirSync(out).length,0,'Choose an empty directory')
}
const rows:Row[]=mode==='run'?await replay():text(path).trimEnd().split('\n').map(line=>JSON.parse(line))
assert.deepEqual(rows.map(r=>r.id),inputs.map(r=>r.id))
rows.forEach(({id,before,after,hand,orangeSha256},i)=>{
  const {scenario,scores:{trick}}=inputs[i]
  assert.match(orangeSha256,/^[a-f0-9]{64}$/)
  assert.deepEqual(hand,compact(trick.events,trick.endTick,trick.reason,scenario),id)
  assert.equal(hand.both,trick.both,id)
  assert.equal(before.first,hand.first,id)
  assert.equal(after.first,hand.first,id)
})
const data=rows.map(r=>JSON.stringify(r)+'\n').join('')
const primary=summarize(rows.slice(0,96))
const summaries=Object.fromEntries(groups.map(g=>[g,summarize(rows.filter(r=>r.id.startsWith(g+'-')))]))
const summary=JSON.stringify({pins,rowsSha256:sha(data),primary,groups:summaries},null,2)+'\n'
if(mode==='run'){
  writeFileSync(path,data,{flag:'wx'})
  writeFileSync(report,summary,{flag:'wx'})
}else{
  assert.equal(text(path),data)
  assert.equal(text(report),summary)
}
console.log(JSON.stringify({primary,stress:summaries.stress},null,2))
