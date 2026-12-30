/**
 * From the repository root, run node --import tsx tools/rewrite/proof.ts.
 * Recompute practice, its gate and three selected pairs in MuJoCo.
 * The 140 ms fixed wait was added after registration.
 * The timing distribution reads all 120 archived pairs. It is descriptive,
 * not another trial. Times are simulation seconds, independent of film edits.
 */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {GEOMETRY as G,type Policy} from '../../src/contract'
import {Drive} from '../../src/lab/track'
import {recordRewrite,type RewriteTake} from './record'

type EventRow=[number,number,string,number?]
type Score={end:number;success:boolean;reason:string;log:EventRow[]}
type Pair={id:string;orange:string;scores:{before:Score;after:Score;hand:Score}}
const sha=(s:string)=>createHash('sha256').update(s).digest('hex')
function archive(path:string,digest:string){
  const contents=readFileSync('experiments/'+path,'utf8').replaceAll('\r\n','\n')
  assert.equal(sha(contents),digest,path)
  return contents
}
const frozen=JSON.parse(archive('transfer/trial/frozen.json','03e5777c57e99a2ba29372ddfda066fc9953a4905a25c2d319ab7b0df1d4636b'))
archive('film-test/manifest.json','6283373e7df506c266e224941689c5329f185c5b9dca942a7050260e57320795')
const rows:Pair[]=archive('film-test/trial/rows.jsonl','284d201509a6097bfe71c0b5f10b727590b9ddb1864828409c9b10de586c71fa')
  .trimEnd().split('\n').map(line=>JSON.parse(line))

// Find the first downward crossing directly in the millisecond body samples.
// A miss can graze the lip before crossing. This is not a ballistic extrapolation.
function auditBall(take:RewriteTake,step:number){
  const {event,samples}=take,{ball,cup}=take.policy.steps[step]
  const release=event('release',step).t,detach=event('detach',step).t,rim=event('rim',step)
  assert.ok(event('grasp',step).t<release&&release<detach)
  let i=Math.round(detach*1000)
  assert.ok(samples[i][ball].p[2]>G.rim)
  while(samples[i][ball].p[2]>G.rim)i++
  const offset=(k:number,axis:number)=>samples[k][ball].p[axis]-samples[k][cup].p[axis]
  const z=samples[i-1][ball].p[2]
  const u=(z-G.rim)/(z-samples[i][ball].p[2])
  const dist=Math.hypot(...[0,1].map(axis=>offset(i-1,axis)*(1-u)+offset(i,axis)*u))
  assert.equal(+((i-1+u)/1000).toFixed(6),rim.t)
  assert.ok(Math.abs(dist-rim.value!)<1e-10&&rim.detail===cup)
  // Supplement the simulator's own 100 Hz scorer with 501 consecutive pose checks.
  const caught=take.events.find(e=>e.step===step&&e.type==='caught')
  if(caught){
    assert.equal(caught.detail,cup)
    for(const end of new Set([Math.round(caught.t*1000),...(take.result.success?[samples.length-1]:[])])){
      for(let k=end-500;k<=end;k++){
        const height=samples[k][ball].p[2]
        assert.ok(height>=G.ballRadius&&height<G.rim-G.ballRadius)
        assert.ok(Math.hypot(offset(k,0),offset(k,1))<=G.clearance+.002)
      }
    }
  }else assert.ok(!take.result.success&&take.event('miss',step))
  return {ball,swing:take.events.find(e=>e.step===step&&e.type==='swing')?.t,release,detach,
    rim:rim.t,offsetMm:+(dist*1000).toFixed(3),end:caught?.t??take.duration,outcome:caught?'caught':'miss'}
}

// Match the registered log and orange-prefix digest, including the step transition.
// Check the physical effects of the wall and reversal against an unreversed track.
function auditTrial(take:RewriteTake,pair:Pair,arm:'before'|'after'|'fixed'){
  const {frames,scenario,result}=take,log:EventRow[]=[]
  const prefix=createHash('sha256')
  const alt=new Drive({...scenario,events:scenario.events.filter(e=>e.kind!=='reverse')})
  const when=(name:string)=>scenario.events.find(e=>e.kind===name)!.tick
  const wall=when('barrier'),reverse=when('reverse')
  let gate:number|null=null,changed:number|null=null,opposite:number|null=null,prev=alt.start()
  frames.forEach(({t,step,phase,bodies,events,decision,observation},i)=>{
    if(!step||frames[i-1].step===0)
      prefix.update(JSON.stringify([t,step,phase,bodies,events,decision?.aim,decision?.release,observation])+'\n')
    for(const e of events){
      const entry:EventRow=[i,e.step!,e.type]
      if(e.type==='rim')entry.push(+(e.value!*1000).toFixed(3))
      log.push(entry)
    }
    if(i>=wall&&bodies.barrier.p[2]+G.barrierSize[2]/2>=.1)gate??=i
    const altCup=i?alt.next().cup:prev
    if(i>=reverse){
      const [x,y]=bodies.blue.p
      if(Math.hypot(x-altCup[0],y-altCup[1])>=.001)changed??=i
      const v=(y-frames[i-1].bodies.blue.p[1])*100,w=(altCup[1]-prev[1])*100
      if(i<=reverse+40&&v*w<0&&Math.min(Math.abs(v),Math.abs(w))>.001)opposite??=i
    }
    prev=altCup
  })
  assert.equal(prefix.digest('hex'),pair.orange)
  if(arm==='fixed'){
    const original=pair.scores.before.log
    for(const name of ['swing','release']){
      const tick=(events:EventRow[])=>events.find(([,step,k])=>step===1&&k===name)![0]
      assert.equal(tick(log)-tick(original),14)
    }
    assert.ok(pair.scores.before.success&&!result.success)
    return
  }
  assert.deepEqual({end:frames.length-1,success:result.success,reason:result.reason,
    second:frames.some(f=>f.step===1),gate,changed,opposite,log},pair.scores[arm])
}

// Compare red opening commands, not detachment or final success. A missing
// release on either side is never imputed as zero or dropped from the total.
function distribution(){
  const openings=(s:Score)=>s.log.find(([,step,k])=>step===1&&k==='release')?.[0]
  const counts={earlier:0,same:0,later:0,neither:0,beforeOnly:0,afterOnly:0}
  const deltas:number[]=[]
  for(const [index,{id,scores}] of rows.entries()){
    assert.equal(id,String(index+1).padStart(3,'0'))
    const a=openings(scores.before),b=openings(scores.after)
    if(a===undefined||b===undefined){
      counts[a!==undefined?'beforeOnly':b!==undefined?'afterOnly':'neither']++
    }else{
      counts[b<a?'earlier':a===b?'same':'later']++
      deltas.push(10*(b-a))
    }
  }
  assert.equal(rows.length,120)
  return {pairs:rows.length,comparable:deltas.length,...counts,minMs:Math.min(...deltas),maxMs:Math.max(...deltas)}
}

const reel=await recordRewrite()
const {before,after,hardBefore,hardAfter,earlyBefore,earlyAfter,fixedPractice,fixed12,fitted12,checks,fit}=reel
const training=before.frames.map(({t,step,phase,observation,events,result})=>
  JSON.stringify({t,step,phase,observation,events,result})+'\n').join('')
assert.ok(training===archive('transfer/trial/training.jsonl',frozen.training))
const body=({steps,...program}:Policy)=>JSON.stringify(program)
for(const arm of ['before','after'] as const){
  const original=body(frozen.policies[arm])
  assert.equal(original,body(reel[arm].policy))
  for(const [id,shots] of [['011',{before:hardBefore,after:hardAfter}],['002',{before:earlyBefore,after:earlyAfter}]] as const){
    const shot=shots[arm]
    assert.equal(original,body(shot.policy))
    auditTrial(shot,rows.find(r=>r.id===id)!,arm)
  }
  console.log(arm,'program SHA-256 excluding steps',sha(original))
}
const trial12=rows.find(r=>r.id==='012')!
auditTrial(fitted12,trial12,'after')
auditTrial(fixed12,trial12,'fixed')
assert.equal(body(after.policy),body(fitted12.policy))
assert.equal(body(fixedPractice.policy),body(fixed12.policy))
assert.equal(Math.round((fixedPractice.event('release').t-before.event('release').t)*1000),140)
const takes={before,after,hardBefore,hardAfter,earlyBefore,earlyAfter,fixedPractice,fixed12,fitted12}
console.table(Object.entries(takes).flatMap(([take,shot])=>shot.policy.steps.map((_,i)=>({take,...auditBall(shot,i)}))))
console.log('One practice trace',sha(training))
console.log('Fit',fit.observations,'observations,',fit.windows,'overlapping windows, selected',fit.forecasts[fit.chosen])
console.table(checks.map(p=>({check:p.name,before:p.before.success,after:p.after.success})))
console.log('Archived red opening shifts, fitted minus original in ms',distribution())
console.log('PASS. Fitted gains a catch on 011. Both pass 002. The post hoc 140 ms wait duplicates fitted practice motion.')
console.log('On 012 the registered original and fitted programs both passed. Only the added fixed wait misses.')
