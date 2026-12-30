import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import type { Frame, Policy, Simulation } from '../../src/contract'
import { evaluateRepair, Run } from '../../src/lab/experiment'
import { initialScenario, type Scenario } from '../../src/lab/track'
import { classicPolicy, predictivePolicy } from '../../src/policy/examples'
import { createSim } from '../../src/sim'
import { proposeRepair } from '../../src/sim/recover'

let sim: Simulation
before(async () => { sim = await createSim() })
after(() => sim?.dispose())

function record(policy:Policy, scenario:Scenario) {
  const frames:Frame[] = []
  new Run(sim,{scenario,policy}).finish(frames)
  return frames
}

for (const name of ['speed-bump','tight-bend']) {
  test('a local edit fixes '+name+' and preserves the other five cases', async () => {
    const file = new URL('../../tools/sim/cases/'+name+'.json',import.meta.url)
    const {scenario,request} = JSON.parse(await readFile(file,'utf8'))
    const previous:Policy = request.previous
    const frames = record(previous,scenario)
    assert.equal(frames.at(-1)?.result?.success,false)
    const original = structuredClone(previous)
    const repair = proposeRepair(previous,frames)
    assert.ok(repair)
    assert.deepEqual(previous,original)
    assert.deepEqual(repair.policy.steps,previous.steps)
    assert.equal(repair.policy.height,previous.height)
    assert.notEqual(repair.policy.release,previous.release)
    assert.doesNotMatch(repair.policy.release,/elapsed|attempt/)
    if (name==='speed-bump') assert.equal(repair.policy.state?.lastAccel,'hypot(ax, ay)')
    else assert.match(repair.explanation,/12\.8 mm/)
    const scores = evaluateRepair(sim,{scenario,policy:previous},repair.policy)
    assert.ok(scores.accepted && scores.pairs.every(pair=>pair.after.success))
  })
}

test('classifies opposite timing errors from the observed rim crossing', () => {
  const scenario = initialScenario()
  const tooEarly = {...predictivePolicy,let:{...predictivePolicy.let,t:'delay + 1.95 * flight'}}
  for (const [previous,pattern] of [[classicPolicy,/already passed/],[tooEarly,/yet to reach/]] as const) {
    const proposal = proposeRepair(previous,record(previous,scenario))
    assert.ok(proposal)
    assert.match(proposal.explanation,pattern)
    assert.ok(record(proposal.policy,scenario).at(-1)?.result?.success)
  }
})

test('a gate timeout changes the recovery action and leaves timing alone', () => {
  const scenario = initialScenario()
  scenario.events.push({kind:'barrier',tick:80,up:true})
  const wait:Policy = {...predictivePolicy,onBlocked:'wait'}
  const proposal = proposeRepair(wait,record(wait,scenario))
  assert.ok(proposal)
  assert.equal(proposal.policy.onBlocked,'reroute')
  assert.equal(proposal.policy.release,wait.release)
  assert.ok(record(proposal.policy,scenario).at(-1)?.result?.success)
})

test('declines a success, incomplete run or log without a feasible release', () => {
  const frames = record(predictivePolicy,initialScenario())
  assert.ok(frames.at(-1)?.result?.success)
  assert.equal(proposeRepair(predictivePolicy,frames),null)
  assert.equal(proposeRepair(predictivePolicy,frames.slice(0,-1)),null)
  assert.equal(proposeRepair(predictivePolicy,[]),null)
  const stopped = {...initialScenario(),speed:0}
  const parked = record(predictivePolicy,stopped)
  assert.equal(parked.at(-1)?.result?.reason,'No release window')
  assert.equal(proposeRepair(predictivePolicy,parked),null)
})
