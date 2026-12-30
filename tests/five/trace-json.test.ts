import {test} from 'node:test'
import assert from 'node:assert/strict'
import {traceJSON} from '../../src/five/trace-json'

test('receipt preserves signed zeros in rounded measurements and nested motion packets',()=>{
  const data={score:{lidDeg:-0},messages:['-0.0','"\\\n'],actions:[[0,1,-0,0,-1e-8,2.7,1e-300]],valid:false,error:null}
  const wire=traceJSON({...data,absent:undefined})
  assert.deepEqual(JSON.parse(wire),data)
  assert.ok(wire.includes('"lidDeg": -0.0'))
  assert.ok(!wire.includes('absent'))
})

test('trace JSON rejects missing array entries and non-finite measurements',()=>{
  for(const x of [NaN,Infinity,-Infinity,undefined])assert.throws(()=>traceJSON({moves:[[1,x]]}))
})
