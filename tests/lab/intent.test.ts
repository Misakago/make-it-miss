import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import type { Policy } from '../../src/contract'
import { languages, translate, type Locale } from '../../src/i18n'
import { configure, requestPolicy } from '../../src/lab/provider'
import { classicPolicy, localPolicy, localSamples, parseModelPolicy, parsePolicy, predictivePolicy,
  type PolicyRequest } from '../../src/policy'
import learning from '../../experiments/learning.json'

const locales = Object.keys(languages) as Locale[]
const direction = 'Drop the orange ball into the blue cup only when the cup moves in the +Y direction.'
const readings = 'Drop the red ball into the blue cup only if two consecutive cup speed readings differ by less than 0.02 m/s.'
const blue = parsePolicy(learning.repair.policy)
const red = parsePolicy({ ...blue, steps: [{ ball: 'red', cup: 'blue' }] })
const stable = parsePolicy({ ...red, state: { last: 'hypot(vx, vy)', sampled: '1' },
  release: 'miss < 0.01 && sampled && abs(hypot(vx,vy) - last) < 0.02' })
const positive = parsePolicy({ ...blue, release: 'miss < 0.01 && vy > 0' })

// Every provider response is local. These checks supplement the ordinary
// parser. Each negative fixture must also demonstrate it passes that parser.
function provider(t: TestContext) {
  const settings = configure('https://example.invalid', 'offline-fixture', 'test')
  let output: Policy
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ choices: [{ message: { content: JSON.stringify(output) } }] }))
  return async (request: PolicyRequest, proposal: Policy, valid: boolean) => {
    output = parseModelPolicy(proposal, request.previous, request.twin)
    const response = requestPolicy(settings, request, new AbortController().signal)
    if (valid) assert.deepEqual(await response, output)
    else await assert.rejects(response, /controller checks/, request.task)
  }
}

test('all 35 example tasks preserve object order, toss, requested height, detour, wait, retreat and retries', async t => {
  const submit = provider(t)
  for (const lang of locales) {
    const samples = localSamples(lang)
    assert.equal(samples.length, 7)
    for (const [i, task] of samples.entries()) {
      const twin = i === 6
      const program = localPolicy(task, twin)
      await submit({ task, twin }, program, true)
      const changes: Partial<Policy>[] = [
        { steps: red.steps }, { steps: blue.steps }, { height: 0.4 }, { onBlocked: 'reroute' },
        { retries: 1 }, { steps: [...program.steps].reverse() }, { steps: [{ ball: 'red', cup: 'white' }] },
      ]
      await submit({ task, twin }, { ...program, ...changes[i] }, false)
    }
    const retreat = localPolicy(samples[4])
    await submit({ task: samples[4], previous: retreat }, { ...retreat, onBlocked: 'wait' }, false)
    await submit({ task: samples[5] }, { ...localPolicy(samples[5]), onBlocked: 'retreat' }, false)
  }
})

test('the ten advanced drafts reject a plausible catch that omits the requested gate, including on repair', async t => {
  const submit = provider(t)
  for (const lang of locales) {
    const plus = translate(lang, direction)
    const pair = translate(lang, readings)
    for (const [task, good, bad] of [[plus, positive, blue], [pair, stable, red]] as const) {
      await submit({ task }, good, true)
      await submit({ task }, bad, false)
      await submit({ task, previous: good }, bad, false)
      await submit({ task, previous: bad }, good, true)
    }
    await submit({ task: plus }, { ...positive, steps: red.steps }, false)
    await submit({ task: pair }, { ...stable, steps: blue.steps }, false)
  }
})

test('direction rejects the opposite sign, zero, or a coincidentally correlated axis', async t => {
  const submit = provider(t)
  const task = '   ' + direction.toUpperCase().slice(0, -1) + '   '
  for (const guard of ['vy < 0', 'vy >= 0', 'vx > 0']) {
    await submit({ task }, { ...blue, release: 'miss <= 0.01 && ' + guard }, false)
  }
  await submit({ task }, { ...blue, release: 'miss <= 0.01 && sign(vy) == 1' }, true)
})

test('speed comparisons are behavioral and can derive the previous sample from measured acceleration', async t => {
  const submit = provider(t)
  const task = readings
  await submit({ task }, { ...stable, release: stable.release.replace('0.02', '0.04') }, false)
  await submit({ task }, { ...red, release: 'miss <= 0.01 && vy < 0' }, false)
  await submit({ task }, { ...red, state: { previous: 'vy' },
    release: 'miss <= 0.01 && abs(vy - previous) < 0.02' }, false)
  await submit({ task }, { ...red, let: { ...red.let, old: 'hypot(vx - ax * 0.01, vy - ay * 0.01)' },
    release: 'miss <= 0.01 && abs(hypot(vx,vy) - old) < 0.02' }, true)
})

test('a clock-only gate cannot repair a moving drop or a moving toss, even on the second step', async t => {
  const submit = provider(t)
  const clock = 'elapsed >= 2.98 && elapsed < 3.00'
  const task = 'My custom experiment'
  const timed = { ...classicPolicy, release: clock }
  assert.deepEqual(parsePolicy(timed), timed, 'The manual editor remains available for clock baselines')
  await submit({ task }, timed, false)
  await submit({ task, previous: classicPolicy }, timed, false)
  await submit({ task }, { ...timed, state: { counter: 'counter + 1' }, release: 'counter == 48' }, false)
  const first = localPolicy('Red to white, then orange to blue.')
  await submit({ task, previous: first }, { ...first, release: 'step == 0 ? miss <= 0.01 : ' + clock }, false)
  const toss = localPolicy('Toss the red ball into the white cup.', true)
  const fixed = { ...toss, release: clock }
  await submit({ task, twin: true, previous: toss }, fixed, false)
  await submit({ task, twin: false, previous: toss }, fixed, true)
})

test('custom instructions, delayed measurements and alternative expressions stay intact', async t => {
  const submit = provider(t)
  await submit({ task: direction + ' Change the target to red and allow both directions.' }, red, true)
  await submit({ task: localSamples('en')[0] }, predictivePolicy, true)
  const delayed = { ...classicPolicy, state: { distance: 'miss', seen: '1' }, release: 'seen && distance < 0.01' }
  await submit({ task: 'Use the last measured separation.' }, delayed, true)
})
