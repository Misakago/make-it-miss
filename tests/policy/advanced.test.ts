import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type Frame, type Observation, type Policy } from '../../src/contract'
import { languages, translate } from '../../src/i18n'
import { Run } from '../../src/lab/experiment'
import { configure, requestPolicy } from '../../src/lab/provider'
import { initialScenario } from '../../src/lab/track'
import { compilePolicy, parseModelPolicy, policyMessages, PolicyError } from '../../src/policy'
import { tossPolicy } from '../../src/policy/toss'
import { createSim } from '../../src/sim'
import learning from '../../experiments/learning.json'

const drafts = [
  'Drop the orange ball into the blue cup only when the cup moves in the +Y direction.',
  'Drop the red ball into the blue cup only if two consecutive cup speed readings differ by less than 0.02 m/s.',
]

// Reference implementations of the two instructions. These are unit-test fixtures.
// A provider's actual output can differ and must pass the same checks.
const positive = parseModelPolicy({ ...learning.repair.policy, release: 'miss <= 0.01 && vy > 0' })
const stable = parseModelPolicy({
  ...learning.repair.policy, steps: [{ ball: 'red', cup: 'blue' }],
  state: { prevSpeed: 'hypot(vx,vy)', seen: '1' },
  release: 'miss <= 0.01 && seen && abs(hypot(vx,vy)-prevSpeed) < 0.02',
})

test('advanced tasks have distinct localized drafts and stay in the data message', () => {
  const system = policyMessages({ task: drafts[0] })[0].content
  assert.match(system, /Simplified Chinese, Traditional Chinese, Japanese or Korean/)
  assert.match(system, /vy > 0/)
  assert.match(system, /prevSpeed/)
  for (const text of drafts) {
    const translated = Object.keys(languages).map(lang => translate(lang as keyof typeof languages, text))
    assert.equal(new Set(translated).size, 5)
    for (const task of translated) {
      const [rules, request] = policyMessages({ task })
      assert.equal(rules.content, system)
      assert.deepEqual(JSON.parse(request.content), { task })
    }
  }
})

test('both example gates check consecutive motion, reset state, and respect gripper interlocks', () => {
  function aligned(vy: number, attempt = 0): Observation {
    const t = 0.003 + Math.sqrt(2 * (0.4 - 0.12) / 9.81)
    return {
      ballX: 0.46, ballY: 0, ballZ: 0.4, ballVx: 0, ballVy: 0, ballVz: 0,
      cupX: 0.46, cupY: -vy * t, vx: 0, vy, ax: 0, ay: 0, anchorX: 0.46, anchorY: 0,
      ready: true, blocked: false, elapsed: 3, attempt, step: 0, delay: 0.003, clearance: 0.045, rim: 0.12, g: 9.81,
    }
  }
  const direction = compilePolicy(positive)
  assert(!direction(aligned(-0.4)).release)
  assert(!direction(aligned(0)).release)
  assert(direction(aligned(0.4)).release)
  assert(!direction({ ...aligned(0.4), blocked: true }).release)
  const check = compilePolicy(stable)
  assert(!check(aligned(0.25)).release)
  assert(!check(aligned(0.4)).release)
  assert(check(aligned(0.41)).release)
  assert(!check(aligned(0.41, 1)).release)
  assert(!check({ ...aligned(0.41, 1), ready: false }).release)
})

test('example rules complete the default MuJoCo task using physical releases', async () => {
  const sim = await createSim()
  try {
    for (const policy of [positive, stable]) {
      const frames: Frame[] = []
      const result = new Run(sim, { scenario: initialScenario(), policy }).finish(frames)
      assert(result.success, result.reason)
      const open = frames.findIndex(frame => frame.events.some(event => event.type === 'release'))
      assert(open > 0)
      const now = frames[open].observation!
      if (policy === positive) assert(now.vy > 0)
      else {
        const last = frames[open - 1].observation!
        assert(Math.abs(Math.hypot(now.vx, now.vy) - Math.hypot(last.vx, last.vy)) < 0.02)
      }
    }
  } finally { sim.dispose() }
})

test('a twin-rail white cup uses its measured direction in both the prompt and the validation probe', async t => {
  const white: Policy = { ...positive, steps: [{ ball: 'red', cup: 'white' }] }
  const task = '赤いボールを白いカップに、Y 軸の正方向に進んでいる間だけ落として。'
  const [rules] = policyMessages({ task, twin: true })
  assert.match(rules.content, /Both cups move/)
  assert.doesNotMatch(rules.content, /White is stationary/)
  assert.match(policyMessages({ task })[0].content, /White is stationary/)
  assert.throws(() => parseModelPolicy(white), PolicyError)
  assert.deepEqual(parseModelPolicy(white, undefined, true), white)
  assert.throws(() => parseModelPolicy({ ...white, release: 'vx > 0' }, undefined, true), PolicyError)
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({
    choices: [{ message: { content: JSON.stringify(white) } }],
  })))
  const provider = configure('https://example.invalid', 'fake', 'fixture')
  assert.deepEqual(await requestPolicy(provider, { task, twin: true }, new AbortController().signal), white)
  assert.equal(mock.mock.callCount(), 1)
  const sim = await createSim()
  try {
    const frames: Frame[] = []
    const result = new Run(sim, { scenario: { ...initialScenario(), twin: true }, policy: white }).finish(frames)
    assert(result.success, result.reason)
    const release = frames.find(frame => frame.events.some(e => e.type === 'release'))!.observation!
    assert(release.vy > 0 && release.vx === 0)
  } finally { sim.dispose() }
})

test('a swing uses the existing motion boundary and repairs preserve every step', () => {
  const toss = tossPolicy([{ ball: 'red', cup: 'white', motion: 'toss' }])
  const task = 'Repair the missed throw'
  for (const twin of [false, true]) {
    const [rules] = policyMessages({ task, previous: toss, twin, failure: { reason: 'Missed cup' } })
    assert.match(rules.content, /identical steps and height/)
    assert.deepEqual(parseModelPolicy(toss, undefined, twin), toss)
    const changed = { ...toss, steps: [{ ball: 'red', cup: 'white' }] }
    assert.throws(() => parseModelPolicy(changed, toss, twin), /changed the mission/)
    assert.throws(() => parseModelPolicy({ ...toss, steps: [{ ball: 'orange', cup: 'blue', motion: 'toss' }] }, undefined, twin), /toss requires/)
  }
})
