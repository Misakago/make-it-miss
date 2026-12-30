import assert from 'node:assert/strict'
import { test } from 'node:test'
import { GEOMETRY, type BallId, type CupId, type Frame } from '../../src/contract'
import { preset } from '../../src/lab/challenges'
import { Run, type Experiment } from '../../src/lab/experiment'
import { lesson } from '../../src/lab/lesson'
import { createSim } from '../../src/sim'

function retained(frames: Frame[], ball: BallId, cup: CupId) {
  const tail = frames.slice(-51)
  assert.equal(tail.length, 51)
  assert.equal(Math.round((tail[50].t - tail[0].t) * 1000), 500)
  for (const frame of tail) {
    const [x, y, z] = frame.bodies[ball].p
    const [cx, cy] = frame.bodies[cup].p
    assert(z >= GEOMETRY.ballRadius && z < GEOMETRY.rim - GEOMETRY.ballRadius)
    assert(Math.hypot(x - cx, y - cy) <= GEOMETRY.clearance + 0.002)
  }
}

function replay(sim: Awaited<ReturnType<typeof createSim>>, spec: Experiment) {
  const frames: Frame[] = []
  const result = new Run(sim, spec).finish(frames)
  const events = frames.flatMap(f => f.events)
  const time = (type: string, step = 0) => {
    const event = events.find(e => e.type === type && e.step === step)
    assert(event, 'Missing ' + type + ' at step ' + step)
    return event.t
  }
  return { frames, events, result, time }
}

test('quick start changes only the instant of reversal and always builds a fresh scene', () => {
  const base = lesson(0)
  assert.deepEqual(base.policy.steps, [{ ball: 'red', cup: 'white', motion: 'toss' }])
  assert.equal(base.scenario.twin, true)
  assert.deepEqual(base.scenario.events, [])
  for (const [chapter, tick] of [[1, 209], [2, 143]] as const) {
    const example = lesson(chapter)
    assert.deepEqual(example.policy, base.policy)
    assert.deepEqual(example.scenario, { ...base.scenario, events: [{ kind: 'reverse', tick }] })
    example.scenario.events.length = 0
    example.policy.release = '0'
    assert.equal(lesson(chapter).scenario.events.length, 1)
    assert.equal(lesson(chapter).policy.release, base.policy.release)
  }
})

test('midair reversal moves the target, while an earlier reversal delays the same throw by 490 ms', async () => {
  const sim = await createSim()
  try {
    const original = replay(sim, lesson(0))
    const late = replay(sim, lesson(1))
    const early = replay(sim, lesson(2))
    assert.deepEqual([original, late, early].map(run => run.result.success), [true, false, true])
    assert.deepEqual([original, late, early].map(run => Math.round(run.result.error! * 1000)), [5, 173, 7])
    const turn = lesson(1).scenario.events[0].tick / 100
    assert(late.time('detach') < turn && turn < late.time('rim'))
    assert.equal(late.time('release'), original.time('release'))
    assert.equal(late.time('rim'), original.time('rim'))
    // The moving cup changes course under the same free ball. The first
    // contact after crossing the rim can change the later ball positions.
    for (let i = 0; original.frames[i].t < original.time('rim'); i++) {
      assert.deepEqual(late.frames[i].bodies.red.p, original.frames[i].bodies.red.p)
    }
    const beforeRim = Math.floor(original.time('rim') * 100)
    assert(Math.abs(original.frames[beforeRim].bodies.white.p[1] - late.frames[beforeRim].bodies.white.p[1]) > 0.15)
    assert(lesson(2).scenario.events[0].tick / 100 < original.time('swing'))
    for (const action of ['swing', 'release']) {
      assert.equal(Math.round((early.time(action) - original.time(action)) * 1000), 490)
    }
    for (const run of [original, early]) {
      assert(run.time('swing') < run.time('release'))
      assert(run.time('release') < run.time('detach'))
      assert(run.time('rim') - run.time('detach') > 0.35)
      retained(run.frames, 'red', 'white')
    }
  } finally { sim.dispose() }
})

test('trick shot recovers a slip, clears a barrier and keeps both balls through 10.04 s', async () => {
  const sim = await createSim()
  try {
    const { frames, events, result, time } = replay(sim, preset('trick', 'en'))
    assert(result.success, result.reason)
    assert.equal(frames.at(-1)?.t, 10.04)
    assert.deepEqual(events.filter(e => e.type === 'grasp').map(e => e.detail), ['orange', 'orange', 'red'])
    assert.deepEqual(events.filter(e => e.type === 'caught').map(e => e.detail), ['blue', 'white'])
    assert(time('slip') <= time('retry') && time('retry') < time('blocked'))
    assert(time('blocked') < time('clear') && time('clear') < time('release'))
    assert(time('caught') < time('swing', 1) && time('swing', 1) < time('release', 1))
    assert.equal(time('caught', 1), 10.04)
    retained(frames, 'orange', 'blue')
    retained(frames, 'red', 'white')
  } finally { sim.dispose() }
})
