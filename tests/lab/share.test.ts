import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate'
import { pack, unpack, validScene } from '../../src/lab/share'
import { addEvent, challenge, Drive, initialScenario, standStill, type Scenario } from '../../src/lab/track'
import { smoothSketch } from '../../src/lab/draw'
import { classicPolicy, compilePolicy, localPolicy, parsePolicy } from '../../src/policy'

const encodeText = (text: string) => '#m1.' + Buffer.from(deflateSync(strToU8(text))).toString('base64url')
const encode = (value: unknown) => encodeText(JSON.stringify(value))
const decode = (hash: string) => strFromU8(inflateSync(Buffer.from(hash.slice(4), 'base64url')))
const steps = (s: Scenario) => {
  const drive = new Drive(s)
  return Array.from({ length: 150 }, () => drive.next())
}

test('v1 links preserve program and ordered interventions, exclude transient outer fields and round-trip deterministically', () => {
  const scenario: Scenario = {
    ...initialScenario(), track: 'draw', sketch: [-9, -1, 6, 8, 5, 1, 0, -5, -7],
    events: [
      { tick: 1, kind: 'reverse' }, { tick: 1, kind: 'speed', speed: 0.21 },
      { tick: 15, kind: 'barrier', up: true }, { tick: 113, kind: 'barrier', up: false },
    ],
  }
  const policy = localPolicy('Red into white, then orange into blue.')
  const spec = { scenario, policy, title: 'hidden-note', provider: { endpoint: 'https://test.invalid' } }
  const link = pack(spec)
  assert.match(link, /^#m1\.[a-zA-Z0-9_-]+$/)
  assert.doesNotMatch(decode(link), /hidden-note|test\.invalid/)
  const restored = unpack(link)
  assert.deepEqual(restored, { scenario, policy })
  assert.deepEqual(steps(restored.scenario), steps(scenario))
  assert.equal(pack(restored), link)
})

test('v1 accepts saved controllers with missing optional defaults and validates formulas without calling the model', t => {
  const mock = t.mock.method(globalThis, 'fetch', () => { throw new Error('Unexpected network') })
  const { steps, aim, release } = classicPolicy
  const minimal = { steps, aim, release, let: classicPolicy.let }
  const restored = unpack(encode([1, initialScenario(), minimal]))
  assert.deepEqual(restored.policy, parsePolicy(minimal))
  assert.equal(typeof compilePolicy(restored.policy), 'function')
  assert.equal(mock.mock.callCount(), 0)
})

test('wrong versions, malformed fragments, URL suffixes and unavailable programs do not become trials', () => {
  const scene = initialScenario()
  const p = classicPolicy
  const good = pack({ scenario: scene, policy: p })
  for (const bad of [
    '', '#m1.', '#m1.bad!', '#m2.' + good.slice(4), '#m1.' + 'a'.repeat(12001),
    good + '#again', good + '?endpoint=https://other.invalid', good + '&model=fake',
    'https://other.invalid/' + good, encode({ version: 1 }), encode(null),
    encode([22, scene, p]), encode([1, scene]), encode([1, null, p]),
    encode([1, scene, { ...p, release: 'unknownSignal' }]),
    encode([1, scene, { ...p, aim: ['cupX', 'cupY[0]'] }]),
    encode([1, scene, { ...p, unlisted: 'not a policy field' }]),
    encode([1, scene, { ...p, let: { x: 'seed', y: 'cupY' } }]),
    encode([1, scene, { ...p, release: 'x'.repeat(250) }]),
  ]) assert.throws(() => unpack(bad))
})

test('scene validation checks finite ranges, shape, continuity and chronological event bounds', () => {
  const scene = initialScenario()
  for (const changes of [
    { seed: -1 }, { seed: 2 ** 32 }, { seed: 4.5 }, { direction: 0 }, { direction: '1' },
    { track: 'unknown' }, { phase: -8 }, { phase: Infinity }, { speed: 0.6501 }, { speed: -1 },
    { speed: NaN }, { speed: '0.42' }, { center: [0.46] }, { center: [0.6, 0] },
    { stands: [[0, 0]] }, { stands: [[0, 0], [0, 0.016]] }, { track: 'draw' },
    { track: 'draw', sketch: [1, 2] }, { sketch: Array(9).fill(45) }, { sketch: Array(9).fill(0.5) },
    { sketch: [0, 0, 0, 0, 40, 0, 0, 0, 0] }, { sketch: [0, 0, 0, 0, 18, 0, 0, 0, 0] },
    { events: null }, { events: [null] }, { events: [{ tick: 1, kind: 'blank' }] },
    { events: [{ tick: 0, kind: 'reverse' }] }, { events: [{ tick: 3201, kind: 'reverse' }] },
    { events: [{ tick: 1.5, kind: 'reverse' }] }, { events: [{ tick: 2, kind: 'speed', speed: 2 }] },
    { events: [{ tick: 23, kind: 'barrier', up: 'true' }] },
    { events: [{ tick: 2, kind: 'reverse' }, { tick: 1, kind: 'reverse' }] },
    { events: Array(161).fill({ tick: 1, kind: 'reverse' }) },
  ]) {
    const invalid = { ...scene, ...changes } as Scenario
    assert.equal(validScene(invalid), false, JSON.stringify(changes))
    assert.throws(() => pack({ scenario: invalid, policy: classicPolicy }))
    assert.throws(() => unpack(encode([1, invalid, classicPolicy])))
  }
  for (const seed of [0, 2 ** 32 - 1]) {
    const edge: Scenario = { ...scene, seed, phase: 7, speed: 0.65,
      events: Array.from({ length: 160 }, (_, i) => ({ tick: (i + 1) * 20, kind: 'reverse' })) }
    assert.deepEqual(unpack(pack({ scenario: edge, policy: classicPolicy })).scenario, edge)
  }
})

test('v1 rejects extra fields at every serialized level and enforces the decoded size cap', () => {
  const scene = initialScenario()
  const extra = { endpoint: 'https://unselected.invalid/v1', model: 'unknown', note: 'unlisted' }
  assert.throws(() => unpack(encode([1, scene, classicPolicy, extra])))
  assert.throws(() => unpack(encode([1, scene, { ...classicPolicy, ...extra }])))
  for (const patch of [
    extra, { sketch: false }, { sketch: 0 }, { sketch: '' }, { sketch: null },
    { events: [{ kind: 'reverse', tick: 4, ...extra }] },
    { events: [{ kind: 'speed', tick: 4, speed: 0.5, ...extra }] },
    { events: [{ kind: 'barrier', tick: 4, up: true, ...extra }] },
  ]) {
    const invalid = { ...scene, ...patch } as Scenario
    assert.equal(validScene(invalid), false)
    assert.throws(() => pack({ scenario: invalid, policy: classicPolicy }))
    assert.throws(() => unpack(encode([1, invalid, classicPolicy])))
  }
  const text = JSON.stringify([1, scene, classicPolicy])
  assert.deepEqual(unpack(encodeText(text.padEnd(14_000))), { scenario: scene, policy: classicPolicy })
  assert.throws(() => unpack(encodeText(text.padEnd(14_001))))
})

test('share replay survives path switches, speed edits, support jitter and drawing across seeded scenes', () => {
  const policy = localPolicy('先放橙球进白杯，再把红球放进蓝杯。')
  const sketch = smoothSketch([-15, 8, 12, 30, -11, -5, 44, 22, 9])
  for (const seed of [0, 1, 37, 808, 24510, 912345, 4294967295]) {
    const scene = challenge(seed, 'line')
    addEvent(scene, { tick: 41, kind: 'speed', speed: 0.6 })
    addEvent(scene, { tick: 41, kind: 'speed', speed: 0.39 })
    addEvent(scene, { tick: 79, kind: 'reverse' })
    addEvent(scene, { tick: 120, kind: 'barrier', up: true })
    const variants: Scenario[] = [
      scene, { ...scene, track: 'wave' }, { ...scene, track: 'bend', speed: 0.65 },
      { ...scene, track: 'draw', sketch }, { ...scene, track: 'line', sketch, speed: 0 },
      standStill(scene),
    ]
    for (const scenario of variants) {
      const link = pack({ policy, scenario })
      const decoded = unpack(link)
      assert.equal(pack(decoded), link)
      assert.deepEqual(steps(decoded.scenario), steps(scenario))
      assert.deepEqual(decoded.policy, policy)
      assert.equal(JSON.stringify(decoded.scenario.stands), JSON.stringify(scenario.stands))
    }
  }
})
