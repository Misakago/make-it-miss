import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Observation, Policy } from '../../src/contract'
import {
  classicPolicy, compilePolicy, parseModelPolicy, parsePolicy, policyCases, policyDiff, PolicyError, policyMessages,
  policySource, predictivePolicy, unsupportedCases,
} from '../../src/policy'
import { hoverProbe, mismatches, timingProbes } from '../../tools/policy/probe'

const obs: Observation = {
  cupX: 0.46, cupY: 0, vx: 0, vy: 0, ax: 0, ay: 0,
  ballX: 0.46, ballY: 0, ballZ: 0.4, ballVx: 0, ballVy: 0, ballVz: 0,
  anchorX: 0.46, anchorY: 0, delay: 0.004, rim: 0.12, g: 9.81, clearance: 0.045,
  elapsed: 2, step: 0, attempt: 0, ready: true, blocked: false,
}

test('parse a complete JSON controller or fenced model response only', () => {
  const json = JSON.stringify(predictivePolicy)
  assert.deepEqual(parsePolicy(json), predictivePolicy)
  assert.deepEqual(parsePolicy('```json\n' + json + '\n```'), predictivePolicy)
  for (const bad of [null, [], 'null', true, 'error', 'prefix ' + json, json + json, 'x'.repeat(6145)]) {
    assert.throws(() => parsePolicy(bad), PolicyError)
  }
  assert.throws(() => parsePolicy({ unsupported: true }), /Unsupported task/)
})

test('non-DSL instructions, invalid observations and out-of-range options fail closed', () => {
  const ob = classicPolicy.steps[0]
  for (const patch of [
    { steps: [] }, { steps: [ob, ob] }, { steps: [{ ...ob, cup: 'yellow' }] },
    { steps: [{ ...ob, ball: 'pen' }] }, { steps: [{ ...ob, hidden: 3 }] },
    { onBlocked: 'ignore' }, { retries: 1.5 }, { retries: 3 }, { retries: null },
    { height: '0.35' }, { height: Infinity }, { height: NaN }, { height: 3 },
    { let: { vx: '0' } }, { state: { x: '0' } }, { let: { x: 'y', y: '0' } },
    { let: { x: 'x + 1' } }, { let: JSON.parse('{"__proto__":"1"}') }, { let: { constructor: '1' } },
    { release: 'window.open()' }, { release: 'futureX > 0' }, { release: 'seed > 1' },
    { aim: ['0'] }, { aim: [0, 0] }, { release: 'score' }, { release: 'true\nfalse' },
    { let: { x: '0' }, state: { a: '1', b: '1', c: '1', d: '1', e: '1' } },
    { rawCode: 'eval(x)' },
  ]) {
    const p = { ...classicPolicy, ...patch }
    assert.throws(() => parsePolicy(p), PolicyError)
    assert.throws(() => compilePolicy(p as Policy), PolicyError)
  }
  const broken = compilePolicy({ ...classicPolicy, state: { ticks: '1 / vx' } })
  assert.deepEqual(broken(obs), { aim: [obs.anchorX, obs.anchorY], release: false, vars: { fault: true } })
})

test('step, attempt and controller isolation; synchronous read-before-write registers', () => {
  const p: Policy = {
    ...classicPolicy,
    let: { seen: 'count >= 2', increasing: 'cupY > lastY' },
    state: { count: 'count + 1', previousCount: 'count', lastY: 'cupY' },
    aim: ['anchorX', 'increasing ? anchorY + 0.01 : anchorY'],
    release: 'seen && increasing',
  }
  const act = compilePolicy(p)
  const y = { ...obs, cupY: 0.01 }
  assert.equal(act(obs).release, false)
  assert.equal(act(obs).vars?.previousCount, 0)
  const third = act(y)
  assert.equal(third.release, true)
  assert.deepEqual(third.aim, [0.46, 0.01])
  assert.equal(compilePolicy(p)(y).release, false)
  assert.equal(act({ ...y, attempt: 1 }).vars?.count, 0)
  assert.equal(act({ ...y, step: 1, attempt: 1 }).vars?.count, 0)
  assert.equal(act({ ...y, step: 1, attempt: 1, elapsed: 0 }).vars?.count, 0)
})

test('model cannot override readiness or the barrier interlock', () => {
  const act = compilePolicy({ ...classicPolicy, release: 'true' })
  assert.equal(act(obs).release, true)
  assert.equal(act({ ...obs, ready: false }).release, false)
  assert.equal(act({ ...obs, blocked: true }).release, false)
})

test('proposal gates reject gross failures without requiring a particular spelling or lead time', () => {
  assert.deepEqual(parseModelPolicy(classicPolicy), classicPolicy)
  assert.deepEqual(parseModelPolicy(predictivePolicy), predictivePolicy)
  assert.doesNotThrow(() => parseModelPolicy({ ...classicPolicy, let: {},
    release: 'abs(ballY - cupY) < 0.009 && abs(ballX - cupX) < 0.009' }))
  for (const patch of [
    { release: 'ballZ <= rim + clearance' }, { release: 'true' }, { release: 'elapsed > 3.1' },
    { release: 'false' }, { release: '1/0' }, { aim: ['0', '0'] }, { aim: ['x', 'y'] },
  ]) {
    assert.throws(() => parseModelPolicy({ ...classicPolicy, ...patch }), PolicyError)
  }
  assert.doesNotThrow(() => parseModelPolicy({
    ...classicPolicy, steps: [{ ball: 'red', cup: 'white' }], release: 'true',
  }))
})

test('a repair may revise the policy but must not silently swap task or height', () => {
  assert.deepEqual(parsePolicy(predictivePolicy, classicPolicy), predictivePolicy)
  assert.throws(() => parsePolicy({ ...predictivePolicy, height: 0.35 }, classicPolicy), /height/)
  assert.throws(() => parsePolicy({ ...predictivePolicy, steps: [{ ball: 'red', cup: 'blue' }] }, classicPolicy), /mission/)
  assert.throws(() => parsePolicy({ ...classicPolicy, release: 'miss<=0.01' }, classicPolicy), /Unchanged/)
  const lines = policyDiff(classicPolicy, predictivePolicy).split('\n')
  assert.ok(lines.includes('- x = cupX'))
  assert.ok(lines.includes('+ x = cupX + vx * t'))
  const reconstruct = (skip: string) => lines.filter(s => !s.startsWith(skip)).map(s => s.slice(2)).join('\n')
  assert.equal(reconstruct('+'), policySource(classicPolicy))
  assert.equal(reconstruct('-'), policySource(predictivePolicy))
})

test('stationary, forward and reverse motion with analytical flight at both height limits', () => {
  assert.equal(hoverProbe(classicPolicy, 0, 0).success, true)
  assert.equal(hoverProbe(classicPolicy, 0, 1).success, false)
  for (const height of [0.305, 0.4, 0.415]) {
    for (const direction of [-1, 0, 1] as const) {
      const result = hoverProbe({ ...predictivePolicy, height }, 0, direction)
      assert.ok(result.success && result.miss !== undefined && result.miss < 0.011)
    }
  }
})

test('20 intent fixtures and four refusal probes are separated from the system prompt', () => {
  assert.equal(policyCases.length, 20)
  assert.equal(unsupportedCases.length, 4)
  for (const { task, expected } of [...policyCases, ...unsupportedCases]) {
    const messages = policyMessages({ task })
    assert.equal(messages[0].role, 'system')
    assert.equal(messages[0].content.includes(task), false)
    assert.deepEqual(JSON.parse(messages[1].content), { task })
    if (expected) {
      const program = parsePolicy({ ...predictivePolicy, ...expected })
      assert.deepEqual(mismatches({ task, expected }, program), [])
      assert.equal(timingProbes(program).every(r => r.success), true)
    }
  }
})

test('repair includes the observed failure in user data, never in trusted instructions', () => {
  const request = { task: '橙球进蓝杯', previous: classicPolicy, failure: { reason: 'missed at 0.091 m' } }
  const [system, user] = policyMessages(request)
  assert.match(system.content, /Repair/)
  assert.equal(system.content.includes(request.failure.reason), false)
  assert.deepEqual(JSON.parse(user.content), request)
  assert.throws(() => policyMessages({ ...request, failure: 'x'.repeat(7000) }), PolicyError)
})
