import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import {
  localExamples, localPolicy, parseModelPolicy, policyCases, PolicyError, unsupportedCases,
} from '../../src/policy'
import { mismatches } from '../../tools/policy/probe'

test('the offline grammar covers the bilingual task suite and menu examples', () => {
  for (const example of policyCases) {
    const policy = localPolicy(example.task)
    assert.deepEqual(mismatches(example, policy), [], example.task)
  }
  for (const example of localExamples) assert.doesNotThrow(() => parseModelPolicy(localPolicy(example)))
})

test('local assembly copies archived controllers without mutating future runs', () => {
  const data = readFileSync('tools/policy/results/intents.ndjson', 'utf8').split('\n')
  const third = JSON.parse(data[2])
  assert.deepEqual(localPolicy(third.task), third.program)
  const p = localPolicy('orange -> blue')
  p.steps[0].ball = 'red'
  p.let.x = '0'
  const another = localPolicy('Orange → Blue')
  assert.equal(another.steps[0].ball, 'orange')
  assert.notEqual(another.let.x, '0')
})

test('aliases, numerals, ordering and explicit behavioral constraints', () => {
  const p = localPolicy('先把橘色球放进蓝色移动杯，再放红球到静止的白杯，高度三十五厘米。最多重试两次。')
  assert.deepEqual(p.steps, [{ ball: 'orange', cup: 'blue' }, { ball: 'red', cup: 'white' }])
  assert.equal(p.height, 0.35)
  assert.equal(p.retries, 2)
  const q = localPolicy('Drop red in blue after orange in white. Release at 380 mm, pull back if blocked.')
  assert.deepEqual(q.steps, [{ ball: 'orange', cup: 'white' }, { ball: 'red', cup: 'blue' }])
  assert.equal(q.height, 0.38)
  assert.equal(q.onBlocked, 'retreat')
  assert.equal(localPolicy('Release both balls into the moving cup. Retry twice.').steps.length, 2)
  assert.equal(localPolicy('Put the orange ball in blue at .36 m').height, 0.36)
  assert.equal(localPolicy('橙球放蓝杯，遇到挡板就等。').onBlocked, 'wait')
})

test('unclear, unavailable and contradictory tasks give a local error', () => {
  for (const input of [
    ...unsupportedCases.map(t => t.task), '', 'a red car', 'Red, red, blue', 'Blue ball into the red cup',
    'orange to blue from 44 cm', 'red to white at 90 mm', '红球放蓝杯，重试三次', '橙球放白杯，再把橙球放蓝杯',
    'Orange into white. Retreat and reroute.', 'red to white at 0.5 m/s', 'Drop red in green',
    'red→blue ' + 'x'.repeat(601),
  ]) assert.throws(() => localPolicy(input), PolicyError, input)
})
