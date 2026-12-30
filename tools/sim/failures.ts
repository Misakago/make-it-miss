/**
 * Reproduce two counterexamples for a real model-generated controller.
 * The comparison patches are handwritten probes of recoverability. They do
 * not change the saved policy, launch tests, site or any held-out record.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { type Frame, type Policy } from '../../src/contract'
import { createSim } from '../../src/sim'
import { initialScenario, type Scenario } from '../../src/lab/track'
import { evaluateRepair, Run, trace } from '../../src/lab/experiment'
import { parsePolicy } from '../../src/policy'

const input = 'tools/policy/results/intents.ndjson'
const output = 'tools/sim/cases'
const rows = (await readFile(input, 'utf8')).trim().split('\n').map(s=>JSON.parse(s))
const row = rows.find(r=>r.id === 1 && r.source === 'model' && r.matched)
if (!row) throw Error('Model record #1 missing')
const policy = parsePolicy(row.program)
const fresh: Scenario = { ...initialScenario(), seed:421201 }
const cases: {name:string; scenario:Scenario; explanation:string; condition:string}[] = [
  {
    name:'speed-bump',
    scenario:{...fresh,events:[{kind:'speed',tick:282,speed:.55}]},
    explanation:'Opening on a transient acceleration projects it across the entire fall. Wait if this term alone exceeds the radial clearance.',
    condition:policy.release+' && abs(ay)*t*t/2 <= clearance',
  },
  {
    name:'tight-bend',
    scenario:{...fresh,seed:421202,track:'bend',speed:.60},
    explanation:'At this speed the curved path keeps the estimated miss outside the 10 mm release window. A threshold of 40% of radial clearance allows a drop.',
    condition:'ready && !blocked && miss <= clearance * 0.4',
  },
]

const sim=await createSim()
function run(scenario:Scenario,policy:Policy) {
  const frames:Frame[]=[]
  const result=new Run(sim,{scenario,policy}).finish(frames)
  const release = frames.find(f=>f.phase==='release')
  const ready = frames.filter(f=>f.observation?.ready)
  const closestPredictedMiss = Math.min(...ready.map(f=>Number(f.decision?.vars?.miss)))
  return {
    result,trace:trace(frames),closestPredictedMiss,
    releaseDecision:release?.decision, releaseObservation:release?.observation,
    end:frames.at(-1)?.t,
  }
}

try {
  await mkdir(output,{recursive:true})
  const reference=run(fresh,policy)
  if (!reference.result.success) throw Error('Expected the unchanged run to succeed')
  for (const {name,scenario,explanation,condition} of cases) {
    const trial=run(scenario,policy)
    if (trial.result.success) throw Error('Unexpected success in '+name)
    const probe=parsePolicy({...policy,release:condition},policy)
    const changed=run(scenario,probe)
    const tests=evaluateRepair(sim,{scenario,policy},probe)
    const record={
      source:{file:input,id:row.id,model:row.model,task:row.task},
      scenario,
      request:{task:row.task,previous:policy,failure:trial.trace},
      original:{unmodifiedStraightTrack:reference.result,trial},
      manualProbe:{source:'handwritten',explanation,policy:probe,trial:changed,tests},
    }
    await writeFile(output+'/'+name+'.json',JSON.stringify(record,null,2)+'\n')
    console.log(name, trial.result.reason, trial.result.error, '=>', changed.result.reason, changed.result.error)
    console.table(tests.pairs.map(p=>({name:p.name,before:p.before.success,after:p.after.success})))
    if (!tests.accepted) process.exitCode=1
  }
} finally {
  sim.dispose()
}
