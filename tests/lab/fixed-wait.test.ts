import { test } from 'node:test'
import assert from 'node:assert/strict'
import { waitAfterTrigger } from '../../src/lab/fixedWait'
import { recorded, registry } from '../../src/lab/recorded'
import { pack, unpack } from '../../src/lab/share'
import { preset } from '../../src/lab/challenges'
import { Run, type Experiment } from '../../src/lab/experiment'
import { createSim } from '../../src/sim'
import { proposeRepair } from '../../src/sim/recover'
import type { Frame } from '../../src/contract'

test('the wait is a separate shareable program on all 120 inputs', () => {
  for (const { n } of registry) {
    const spec = recorded({ n, rule:'before' })
    const policy = waitAfterTrigger(spec.policy)
    assert.deepEqual(spec, recorded({ n, rule:'before' }))
    assert.deepEqual(policy.steps, spec.policy.steps)
    assert.deepEqual(policy.let, spec.policy.let)
    assert.deepEqual(unpack(pack({ ...spec, policy })), { ...spec, policy })
  }
})

test('the wait cannot silently replace a register or accept partial ticks', () => {
  const { policy } = recorded({ n:12, rule:'before' })
  assert.deepEqual(waitAfterTrigger(policy, 0), policy)
  assert.throws(() => waitAfterTrigger(waitAfterTrigger(policy)), /waitTicks/)
  for (const n of [-1, 2.5, NaN, Infinity]) assert.throws(() => waitAfterTrigger(policy, n), RangeError)
})

test('copying the 140 ms shift reproduces practice but splits both ways on new starts', async () => {
  const sim = await createSim()
  try {
    function play(spec:Experiment) {
      const frames:Frame[] = []
      const result = new Run(sim,spec).finish(frames)
      const events = frames.flatMap(f => f.events)
      const open = events.findLast(e => e.type==='release')!.t
      return { frames, events, open, win:result.success }
    }
    const practice = preset('learn','en')
    const baseline = play(practice)
    const learned = proposeRepair(practice.policy,baseline.frames)!
    assert.ok(learned.fit)
    const fitted = play({ ...practice,policy:learned.policy })
    const delayed = play({ ...practice,policy:waitAfterTrigger(practice.policy) })
    assert.equal(baseline.win,false)
    assert.equal(fitted.win,true)
    assert.deepEqual(delayed.events,fitted.events)
    assert.deepEqual(delayed.frames.map(f => f.bodies),fitted.frames.map(f => f.bodies))
    for (const n of [12,13]) {
      const original = recorded({ n,rule:'before' })
      const a = play(original)
      const b = play({ ...original,policy:waitAfterTrigger(original.policy) })
      const c = play(recorded({ n,rule:'after' }))
      assert.equal(Math.round((b.open-a.open)*100),14)
      assert.deepEqual([a.win,b.win,c.win],n===12 ? [true,false,true] : [false,true,false])
    }
  } finally { sim.dispose() }
})
