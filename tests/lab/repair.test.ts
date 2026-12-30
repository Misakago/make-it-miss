import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Frame, MissionStep, Policy } from '../../src/contract'
import { comparedDrop, evaluateRepair, Run, trace } from '../../src/lab/experiment'
import { lesson } from '../../src/lab/lesson'
import { initialScenario } from '../../src/lab/track'
import { classicPolicy, parsePolicy, policyMessages } from '../../src/policy'
import { createSim } from '../../src/sim'
import learning from '../../experiments/learning.json'

const steps: MissionStep[] = [{ ball: 'orange', cup: 'blue' }, { ball: 'red', cup: 'white' }]
const scenario = initialScenario()

test('a failed toss records the policy decision separately from physical opening', async () => {
  const sim = await createSim()
  try {
    const spec = lesson(1)
    const frames: Frame[] = []
    assert(!new Run(sim, spec).finish(frames).success)
    const failure = trace(frames)
    const swing = frames.find(f => f.events.some(e => e.type === 'swing'))!
    const opening = frames.find(f => f.events.some(e => e.type === 'release'))!
    assert.equal(swing.phase, 'swing')
    assert.equal(swing.observation?.ready, true)
    assert.equal(swing.decision?.release, true)
    assert.equal(opening.observation?.ready, false)
    assert.equal(failure.swingStart.at, swing.t)
    assert.equal(failure.release.at, opening.t)
    assert.equal(Math.round((opening.t - swing.t) * 1000), 190)
    assert.equal(failure.swingStart.swing, 0.19)
    assert.equal(failure.swingStart.v[1], +swing.observation!.vy.toFixed(5))
    assert.equal(failure.release.v[1], +opening.observation!.vy.toFixed(5))
    assert.notDeepEqual(failure.swingStart.ball, failure.release.ball)
    assert.notDeepEqual(failure.swingStart.v, failure.release.v)
    const [_, payload] = policyMessages({ task: 'Repair the toss', twin: true, previous: spec.policy, failure })
    assert.deepEqual(JSON.parse(payload.content).failure.swingStart, failure.swingStart)
    const drop: Frame[] = []
    new Run(sim, { scenario, policy: classicPolicy }).finish(drop)
    assert(!Object.hasOwn(trace(drop), 'swingStart'))
  } finally { sim.dispose() }
})

test('a fixed clock can pass the local repair gate with only two catches and no motion feedback', async () => {
  const sim = await createSim()
  try {
    // Uses only a fixed time window. Passing the replay and preserving the
    // stopped cup does not demonstrate dependence on cup measurements.
    const clock = parsePolicy({ ...classicPolicy, let: {}, release: 'elapsed >= 2.98 && elapsed < 3.00' }, classicPolicy)
    const result = evaluateRepair(sim, { scenario, policy: classicPolicy }, clock)
    assert.equal(result.accepted, true)
    assert.deepEqual(result.pairs.map(p => p.before.success), [false, true, false, false, false, false])
    assert.deepEqual(result.pairs.map(p => p.after.success), [true, true, false, false, false, false])
  } finally { sim.dispose() }
})

test('the evaluator rejects a new mission, motion or height before running any pair', async () => {
  const sim = await createSim()
  try {
    const policy = { ...classicPolicy, steps }
    const change = (changes: Partial<Policy>) => () =>
      evaluateRepair(sim, { scenario, policy }, { ...policy, ...changes })
    assert.throws(change({ steps: [steps[1]] }), /mission/)
    assert.throws(change({ steps: [steps[1], steps[0]] }), /mission/)
    assert.throws(change({ steps: [{ ...steps[0], cup: 'white' }, steps[1]] }), /mission/)
    assert.throws(change({ steps: [steps[0], { ...steps[1], motion: 'toss' }] }), /mission/)
    assert.throws(change({ height: 0.35 }), /height/)
  } finally { sim.dispose() }
})

test('an identical baseline remains measurable without being counted as a repair', async () => {
  const sim = await createSim()
  try {
    const original = { ...classicPolicy, height: undefined }
    const result = evaluateRepair(sim, { scenario, policy: original }, classicPolicy)
    assert.equal(result.accepted, false)
    assert.equal(result.pairs.length, 6)
    for (const { before, after } of result.pairs) assert.deepEqual(before, after)
  } finally { sim.dispose() }
})

test('a two-ball replay compares the failed orange release with the repaired orange release', async () => {
  const sim = await createSim()
  try {
    const before: Frame[] = [], after: Frame[] = []
    const original = { ...classicPolicy, steps }
    const candidate = parsePolicy({ ...learning.repair.policy, steps, release: 'miss <= clearance * 0.35' })
    assert(!new Run(sim, { scenario, policy: original }).finish(before).success)
    assert(new Run(sim, { scenario, policy: candidate }).finish(after).success)
    assert.equal(before.at(-1)?.step, 0)
    assert.equal(after.at(-1)?.step, 1)
    const pair = comparedDrop(before, after)
    assert.equal(pair.step, 0)
    assert.equal(pair.prior.at, 3.23)
    assert.equal(pair.next.at, 2.97)
    assert.equal(pair.prior.ball, 'orange')
    assert.equal(pair.next.ball, 'orange')
    assert.equal(Math.round(pair.prior.error! * 10000), 1086)
    assert.equal(Math.round(pair.next.error! * 10000), 188)
    assert.equal(pair.start, 297 - 42)
    const last = comparedDrop(undefined, after)
    assert.equal(last.next.ball, 'red')
    assert.equal(last.next.at, 6.88)
    assert.notEqual(pair.next.error, last.next.error)
  } finally { sim.dispose() }
})

test('a timeout on the second ball cannot borrow the first successful release', async () => {
  const sim = await createSim()
  try {
    const before: Frame[] = [], after: Frame[] = []
    const candidate = parsePolicy({ ...learning.repair.policy, steps })
    const original = { ...candidate, release: 'step == 0 && miss <= 0.01' }
    assert(!new Run(sim, { scenario, policy: original }).finish(before).success)
    assert(new Run(sim, { scenario, policy: candidate }).finish(after).success)
    const pair = comparedDrop(before, after)
    assert.equal(pair.step, 1)
    assert.equal(pair.prior.at, undefined)
    assert.equal(pair.prior.error, undefined)
    assert.equal(pair.next.ball, 'red')
    assert.equal(pair.start, pair.next.index - 42)
  } finally { sim.dispose() }
})
