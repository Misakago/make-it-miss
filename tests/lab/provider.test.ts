import assert from 'node:assert/strict'
import { test } from 'node:test'
import { configure, requestPolicy } from '../../src/lab/provider'
import { classicPolicy, localPolicy, predictivePolicy } from '../../src/policy'
import { initialScenario } from '../../src/lab/track'
import { pack, unpack } from '../../src/lab/share'

// Only synthetic values. Every test calling requestPolicy replaces fetch first.
const selected = 'https://selected.invalid'
const marker = 'in-memory-test-marker'
const task = '请把橙球投进运动的蓝杯。'
const settings = () => configure(selected, marker, 'test-model')
const signal = () => new AbortController().signal
const completion = (content: unknown) => JSON.stringify({ choices: [{ message: { content } }] })

test('base URL accepts HTTPS including custom provider prefixes and normalizes a completion URL once', () => {
  for (const [base, expected] of [
    [selected, selected + '/v1/chat/completions'],
    [selected + '/', selected + '/v1/chat/completions'],
    [selected + '/api/v1///', selected + '/api/v1/chat/completions'],
    [selected + '/v1/chat/completions/', selected + '/v1/chat/completions'],
    ['https://selected.invalid:8443/models', 'https://selected.invalid:8443/models/chat/completions'],
  ]) {
    assert.equal(configure(' ' + base + ' ', marker, ' test-model ').endpoint, expected)
  }
  for (const address of [
    '', 'relative', '/model', '//selected.invalid/', 'http://selected.invalid',
    'file:///path', 'data:text/plain,test', 'https://info@selected.invalid',
    'https://info:placeholder@selected.invalid', selected + '?other=1', selected + '/#m1.test',
  ]) assert.throws(() => configure(address, marker, 'test-model'))
  assert.throws(() => configure(selected, ' ', 'test-model'))
  assert.throws(() => configure(selected, marker, ' '))
})

test('opening a share and using local commands are offline, only an explicit request invokes the chosen endpoint', async t => {
  const calls = t.mock.method(globalThis, 'fetch', async () =>
    new Response(completion(JSON.stringify(predictivePolicy))))
  const own = settings()
  const scenario = initialScenario()
  assert.deepEqual(unpack(pack({ policy: classicPolicy, scenario })).scenario, scenario)
  assert.equal(localPolicy(task).steps[0].cup, 'blue')
  assert.equal(calls.mock.callCount(), 0)
  const control = signal()
  assert.deepEqual(await requestPolicy(own, { task }, control), predictivePolicy)
  assert.equal(calls.mock.callCount(), 1)
  const [url, init] = calls.mock.calls[0].arguments
  assert.equal(url, selected + '/v1/chat/completions')
  assert.equal(init?.method, 'POST')
  assert.equal(init?.mode, 'cors')
  assert.equal(init?.redirect, 'error')
  assert.equal(init?.credentials, 'omit')
  assert.equal(init?.referrerPolicy, 'no-referrer')
  assert.equal(init?.cache, 'no-store')
  assert.equal(init?.signal, control)
  const headers = new Headers(init?.headers)
  assert.equal(headers.get('authorization'), 'Bearer ' + marker)
  assert.equal(headers.get('content-type'), 'application/json')
  const body = String(init?.body)
  assert.equal(body.includes(marker), false)
  assert.equal(body.includes(selected), false)
  const parsed = JSON.parse(body)
  assert.equal(parsed.stream, false)
  assert.equal(parsed.model, 'test-model')
  assert.deepEqual(parsed.messages.map((m: { role: string }) => m.role), ['system', 'user'])
  assert.deepEqual(JSON.parse(parsed.messages[1].content), { task })
})

test('repair sends the bounded task, program and trace only, then checks the original mission', async t => {
  const payload = { task, previous: classicPolicy, failure: { reason: 'No release window' } }
  const altered = { ...predictivePolicy, steps: [{ ball: 'red', cup: 'white' }] }
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response(completion(JSON.stringify(altered))))
  const extra = { ...payload, endpoint: 'https://unselected.invalid', privateNote: marker }
  await assert.rejects(requestPolicy(settings(), extra, signal()), /controller checks/i)
  const [url, init] = mock.mock.calls[0].arguments
  assert.equal(url, settings().endpoint)
  const body = JSON.parse(String(init?.body))
  assert.deepEqual(JSON.parse(body.messages[1].content), payload)
  await assert.rejects(requestPolicy(settings(), { ...payload, task: 'a'.repeat(601) }, signal()))
  assert.equal(mock.mock.callCount(), 1)
})

test('provider errors, invalid responses, oversized bodies and cancellation never echo response content', async t => {
  const replies = [
    () => new Response(marker, { status: 401 }),
    () => new Response(null, { status: 204 }),
    () => new Response(marker),
    () => new Response(completion(marker)),
    () => new Response(completion(JSON.stringify({ ...classicPolicy, release: 'neverDefined' }))),
    () => new Response(completion(JSON.stringify({ ...classicPolicy, release: 'false' }))),
    () => new Response(' '.repeat(524289)),
    () => { throw new Error(marker) },
  ]
  const mock = t.mock.method(globalThis, 'fetch', async () => replies.shift()!())
  for (let i = replies.length; i > 0; i--) {
    await assert.rejects(requestPolicy(settings(), { task }, signal()), (e: Error) => !e.message.includes(marker))
  }
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(requestPolicy(settings(), { task }, controller.signal), /cancel|abort|timed out/i)
  assert.ok(mock.mock.callCount() >= 8)
})

test('valid split UTF-8 and fenced JSON survive the streaming response reader', async t => {
  const content = completion('```json\n' + JSON.stringify(classicPolicy) + '\n```')
  const bytes = new TextEncoder().encode('{"note":"试验",' + content.slice(1))
  const chunks = new ReadableStream({
    start(s) {
      for (const byte of bytes) s.enqueue(new Uint8Array([byte]))
      s.close()
    },
  })
  t.mock.method(globalThis, 'fetch', async () => new Response(chunks))
  assert.deepEqual(await requestPolicy(settings(), { task }, signal()), classicPolicy)
})

test('a provider stream interrupted mid-response cannot relay error text back to the UI', async t => {
  const controller = new AbortController()
  const broken = (cancel: boolean) => new Response(new ReadableStream({
    start(s) {
      s.enqueue(new TextEncoder().encode('{"choices":['))
    },
    pull(s) {
      if (cancel) controller.abort()
      s.error(new Error(marker))
    },
  }))
  const replies = [() => broken(false), () => broken(true)]
  t.mock.method(globalThis, 'fetch', async () => replies.shift()!())
  await assert.rejects(requestPolicy(settings(), { task }, signal()), (e: Error) =>
    !e.message.includes(marker) && /connection|response/i.test(e.message))
  await assert.rejects(requestPolicy(settings(), { task }, controller.signal), (e: Error) =>
    !e.message.includes(marker) && /cancel|timeout|timed out/i.test(e.message))
})

test('sharing model output isolates the original task, tab settings and irrelevant reply metadata', async t => {
  const note = 'API credential: placeholder-for-unit-test'
  const instruction = 'Orange to blue. ' + note
  const response = { choices: [{ message: { content: JSON.stringify(predictivePolicy) } }], note }
  const mocked = t.mock.method(globalThis, 'fetch', async () => Response.json(response))
  const provider = settings()
  const policy = await requestPolicy(provider, { task: instruction }, signal())
  const scenario = initialScenario()
  const link = pack({ ...{ task: instruction, provider, note, title: instruction }, policy, scenario })
  assert.equal(link, pack({ scenario, policy: predictivePolicy }))
  assert.deepEqual(unpack(link), { scenario, policy: predictivePolicy })
  assert.equal(mocked.mock.callCount(), 1)
})
