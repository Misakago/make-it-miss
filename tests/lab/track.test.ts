import assert from 'node:assert/strict'
import { test } from 'node:test'
import { GEOMETRY as G } from '../../src/contract'
import { smoothSketch } from '../../src/lab/draw'
import { validScene } from '../../src/lab/share'
import { Drive, addEvent, at, challenge, initialScenario, pathPoints, rng, standStill, type Scenario } from '../../src/lab/track'

test('nine-bin drawings stay within mechanical and serialization bounds, including abrupt corners', () => {
  const rand = rng(7439)
  const samples = [
    Array(9).fill(0), Array(9).fill(1000),
    [44, -44, 44, -44, 44, -44, 44, -44, 44],
    [-44, -44, -44, -44, 0, 44, 44, 44, 44],
    ...Array.from({ length: 100 }, () => Array.from({ length: 9 }, () => 180 * rand() - 90)),
  ]
  for (const sample of samples) {
    const untouched = sample.slice()
    const sketch = smoothSketch(sample)
    assert.deepEqual(sample, untouched)
    assert.equal(sketch.length, 9)
    assert.ok(sketch.every(n => Math.abs(n) <= 44 && Number.isInteger(n)))
    const scene: Scenario = { ...initialScenario(), track: 'draw', sketch }
    assert.ok(validScene(scene))
    const points = pathPoints(scene)
    assert.equal(points.length, 91)
    assert.deepEqual(points[45], at(scene, 0))
    for (const [x, y] of points) assert.ok(x >= G.xMin && x <= G.xMax && y >= G.yMin && y <= G.yMax)
  }
})

test('the seeded drive cannot look ahead to later interventions and reports only measured differences', () => {
  const scene = challenge(317, 'wave')
  assert.deepEqual(scene, challenge(317, 'wave'))
  const changed = structuredClone(scene)
  addEvent(changed, { tick: 21, kind: 'reverse' })
  const a = new Drive(scene), b = new Drive(changed)
  let last = a.start()
  let priorVelocity = [0, 0]
  for (let i = 1; i <= 20; i++) {
    const sample = a.next()
    assert.deepEqual(sample, b.next())
    assert.deepEqual(sample.velocity, sample.cup.map((x, j) => (x - last[j]) * 100))
    if (i > 1) assert.deepEqual(sample.acceleration, sample.velocity.map((x, j) => (x - priorVelocity[j]) * 100))
    last = sample.cup
    priorVelocity = sample.velocity
  }
  assert.notDeepEqual(a.next().cup, b.next().cup)
})

test('events retain order within a tick, supersede duplicate slider updates and preserve stationary gates', () => {
  const scene = initialScenario()
  addEvent(scene, { tick: 3, kind: 'speed', speed: 0.4 })
  addEvent(scene, { tick: 3, kind: 'speed', speed: 0.2 })
  addEvent(scene, { tick: 1, kind: 'barrier', up: true })
  addEvent(scene, { tick: 2, kind: 'reverse' })
  addEvent(scene, { tick: 4, kind: 'barrier', up: true })
  addEvent(scene, { tick: 4, kind: 'barrier', up: false })
  assert.equal(scene.events.length, 5)
  assert.deepEqual(scene.events[2], { tick: 3, kind: 'speed', speed: 0.2 })
  const still = standStill(scene)
  assert.equal(still.events.length, 3)
  assert.deepEqual(pathPoints(still), [])
  const drive = new Drive(still)
  for (let i = 1; i <= 5; i++) {
    const state = drive.next()
    assert.equal(state.barrier, i < 4)
    assert.deepEqual(state.velocity, [0, 0])
    assert.deepEqual(state.cup, still.center)
  }
})
