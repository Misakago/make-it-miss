import { test } from 'node:test'
import assert from 'node:assert/strict'
import { names, recorded, registry, requestedShot, type Rule } from '../../src/lab/recorded'
import { pack,unpack } from '../../src/lab/share'
import { parsePolicy } from '../../src/policy'
import { dualTransfer } from '../../src/lab/transfer'
import manifest from '../../experiments/film-test/manifest.json' with {type:'json'}
import saved from '../../experiments/transfer/trial/frozen.json' with {type:'json'}

test('all public trial links restore registered inputs and the unmodified transferred program',()=>{
  assert.equal(registry.length,120)
  for(const rule of Object.keys(names) as Rule[]){
    const film=dualTransfer(parsePolicy(saved.policies[rule]))
    assert.deepEqual(recorded({n:0,rule}),film)
    assert.deepEqual(requestedShot(new URLSearchParams('shot=film&rule='+rule)),{n:0,rule})
    for(const {n} of registry){
      const ref=requestedShot(new URLSearchParams('shot='+n+'&rule='+rule+'&play=1'))
      assert.deepEqual(ref,{n,rule})
      const spec=recorded(ref!)
      assert.deepEqual(spec,{policy:film.policy,scenario:manifest.scenes[n-1].scenario})
      assert.deepEqual(unpack(pack(spec)),spec)
      spec.scenario.events.length=0
      spec.policy.steps.pop()
      assert.equal(recorded(ref!).scenario.events.length,3)
      assert.equal(recorded(ref!).policy.steps.length,2)
    }
  }
})

test('shot selection is bounded, uses a fitted default, and does not accept inherited keys',()=>{
  for(const query of ['shot=0','shot=00','shot=121','shot=-1','shot=1.5','shot=1foo','shot=1&rule=constructor',
      'shot=film&rule=__proto__','shot=film&rule=','shot=FILM','rule=hand','shot=1e1']){
    assert.equal(requestedShot(new URLSearchParams(query)),undefined)
  }
  assert.deepEqual(requestedShot(new URLSearchParams('shot=film')),{n:0,rule:'after'})
  assert.throws(()=>recorded({n:121,rule:'after'}))
  assert.throws(()=>recorded({n:1,rule:'toString' as Rule}))
})
