import type { Frame } from '../../src/contract'
import { parsePolicy } from '../../src/policy/program'
import { Episode } from '../../src/sim'
import { Plant, dt } from '../../src/sim/plant'
import { Run } from '../../src/lab/experiment'
import { preset } from '../../src/lab/challenges'
import { pathPoints } from '../../src/lab/track'
import frozen from '../../experiments/transfer/trial/frozen.json'
import manifest from '../../experiments/transfer/manifest.json'
import results from '../../experiments/transfer/trial/summary.json'
import rows from '../../experiments/transfer/trial/rows.jsonl?raw'

const task=preset('learn','en')
const guard=(ok:boolean,why:string)=>{if(!ok)throw Error(why)}

/** Capture a fresh replay of the training input. The fitted program is read
 * from the frozen comparison, never selected or refitted by this video. */
async function replay(name:'before'|'after') {
  const plant=await Plant.create()
  const samples:Frame['bodies'][]=[]
  const frames:Frame[]=[]
  try {
    const policy=parsePolicy(frozen.policies[name])
    const run=new Run(new Episode(plant),{scenario:task.scenario,policy})
    samples.push(plant.bodies())
    const tick=plant.tick.bind(plant)
    plant.tick=(p,grip,cup,wall,observe)=>tick(p,grip,cup,wall,elapsed=>{
      samples.push(plant.bodies())
      observe?.(elapsed)
    })
    run.finish(frames)
  } finally {plant.dispose()}
  const events=frames.flatMap(f=>f.events)
  const at=(type:string)=>{
    const event=events.find(e=>e.type===type)
    if(!event)throw Error(name+' lacks '+type)
    return event
  }
  const end=samples.length-1
  guard(dt===.001 && end===10*(frames.length-1),'Expected a 1 ms physics step')
  frames.forEach((f,i)=>guard(JSON.stringify(f.bodies)===JSON.stringify(samples[i*10]),'Pose mismatch'))
  const opened=at('release').t
  const free=at('detach').t
  const rim=at('rim').t
  const offset=Number((1000*at('rim').value!).toFixed(1))
  const caught=frames.at(-1)!.result!.success
  function get(ms:number):Frame {
    if(!Number.isInteger(ms)||ms<0||ms>end)throw Error('Sample out of range')
    return {...frames[Math.floor(ms/10)],t:ms/1000,bodies:samples[ms],decision:undefined}
  }
  return {get,info:{name,opened,free,rim,offset,caught,end}}
}

export async function record(){
  guard(JSON.stringify(task)===JSON.stringify(manifest.training),'Training input changed')
  const before=await replay('before'),after=await replay('after')
  const a=before.info,b=after.info
  guard(a.opened===3.74&&b.opened===3.88&&a.offset===122.4&&b.offset===5.6&&!a.caught&&b.caught,
    'The matched trial changed. Review the edit.')
  for(let i=0;i<=Math.min(a.end,b.end);i++){
    const x=before.get(i).bodies,y=after.get(i).bodies
    for(const cup of ['white','blue'])guard(x[cup].p.every((v,j)=>v===y[cup].p[j]),'Cup inputs diverged')
  }
  const {stats,n}=results.primary
  const catches=rows.trim().split('\n').map(row=>{
    const {scores}=JSON.parse(row)
    return [scores.before.success,scores.after.success,scores.hand.success] as boolean[]
  })
  ;[stats.before,stats.after,stats.hand].forEach((s,i)=>
    guard(catches.filter(row=>row[i]).length===s.caught,'Raw catches disagree with summary'))
  const {forecasts,chosen}=frozen.fit
  guard(results.manifest===frozen.manifest&&stats.before.caught===86&&stats.after.caught===96&&
    stats.hand.caught===96&&n===96,'Expected the registered comparison')
  guard(forecasts.length===6&&forecasts[chosen].order===4,'Expected six candidate predictors')
  return {
    takes:[before,after],path:pathPoints(task.scenario),catches,
    info:{runs:[a,b],gap:Math.round((b.opened-a.opened)*1000),seed:task.scenario.seed,
      order:[forecasts[0].order,forecasts[chosen].order],candidates:forecasts.length,
      heldout:{n,catches:[stats.before.caught,stats.after.caught],hand:stats.hand.caught}},
  }
}
