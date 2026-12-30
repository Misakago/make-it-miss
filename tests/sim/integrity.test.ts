import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSim } from '../../src/sim'
import { proposeRepair } from '../../src/sim/recover'
import { Run } from '../../src/lab/experiment'
import { initialScenario } from '../../src/lab/track'
import { classicPolicy } from '../../src/policy/examples'
import { localPolicy, localSamples } from '../../src/policy/local'
import { translate, languages, type Locale } from '../../src/i18n'
import type { Frame } from '../../src/contract'

test('a local patch cannot erase a guard, state, aim or other custom expression to get a catch', async () => {
  const sim=await createSim()
  try{
    const scenario=initialScenario()
    for(const policy of [
      {...classicPolicy,release:'miss <= 0.01 && vy < 0'},
      {...classicPolicy,state:{previous:'vy'},release:'miss <= 0.01 && previous < 0'},
      {...classicPolicy,state:{previous:'vy'}},
      {...classicPolicy,let:{...classicPolicy.let,x:'cupX + 0.0 * vy'}},
      {...classicPolicy,aim:['anchorX','anchorY + 0.0'] as [string,string]},
    ]){
      const frames:Frame[]=[]
      const result=new Run(sim,{policy,scenario}).finish(frames)
      assert.equal(result.reason,'Missed cup')
      assert.equal(proposeRepair(policy,frames),null)
    }
  } finally {sim.dispose()}
})

test('the offline grammar rejects advanced model-only conditions in each language',()=>{
  for(const locale of Object.keys(languages) as Locale[]){
    const tasks=[
      'Drop the orange ball into the blue cup only when the cup moves in the +Y direction.',
      'Drop the red ball into the blue cup only if two consecutive cup speed readings differ by less than 0.02 m/s.',
    ]
    for (const task of tasks)assert.throws(()=>localPolicy(translate(locale,task)),/custom release conditions/)
    for (const example of localSamples(locale))assert.doesNotThrow(()=>localPolicy(example))
    assert.throws(()=>localPolicy(localSamples(locale)[6]+' 35 cm'),/fixed swing/)
  }
})
