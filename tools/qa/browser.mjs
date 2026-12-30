// Run with Node 22 and Playwright's Chrome channel. No provider or API key needed.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { inflateRawSync } from 'node:zlib'
import { chromium } from 'playwright'

const app = new URL(process.env.PAGE_URL || 'http://127.0.0.1:38905/')
assert(['http:', 'https:'].includes(app.protocol) && !app.username && !app.password,
  'PAGE_URL must be a web page without credentials')
app.search = '?lang=en&tour=0'
app.hash = ''
const fixture = JSON.parse(await readFile(new URL('../../experiments/learning.json', import.meta.url), 'utf8'))
const provider = 'https://example.invalid/v1'
const model = 'browser-qa-fixture'
const key = 'synthetic-test-value-only'
const prompt = 'Please catch the orange ball in the blue cup. QA fixture 917.'
const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE ' + app.hostname],
})

try {
  const context = await browser.newContext({
    locale: 'en-US', viewport: { width: 1440, height: 920 },
    serviceWorkers: 'block', reducedMotion: 'reduce',
  })
  context.setDefaultTimeout(45_000)
  const violations = []
  const clean = () => assert.deepEqual(violations, [], 'Unexpected browser activity: ' + violations.join(', '))
  let armed = false
  let posts = 0

  // Set both routes before creating a page. No request to the provider leaves Chrome.
  await context.routeWebSocket('**/*', socket => {
    const url = new URL(socket.url())
    if (url.host === app.host && url.protocol === (app.protocol === 'https:' ? 'wss:' : 'ws:')) {
      socket.connectToServer() // Vite HMR
    } else {
      violations.push('third-party socket')
      void socket.close()
    }
  })
  await context.route('**/*', async route => {
    const request = route.request()
    const url = new URL(request.url())
    const headers = request.headers()
    if (url.origin === app.origin && ['GET', 'HEAD'].includes(request.method()) &&
        !headers.authorization && !url.href.includes(key)) return route.continue()

    if (!armed || url.href !== provider + '/chat/completions') {
      violations.push('unapproved ' + request.method() + ' during ' + phase)
      return route.abort()
    }
    const cors = {
      'access-control-allow-origin': app.origin,
      'access-control-allow-methods': 'POST, OPTIONS',
      'access-control-allow-headers': 'authorization, content-type',
    }
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    armed = false
    try {
      assert.equal(request.method(), 'POST')
      assert.equal(headers.authorization, 'Bearer ' + key)
      assert(!headers.referer && !headers.cookie)
      const body = request.postDataJSON()
      assert.equal(body.model, model)
      assert.equal(body.stream, false)
      assert.deepEqual(body.messages.map(m => m.role), ['system', 'user'])
      assert.deepEqual(JSON.parse(body.messages[1].content), { task: prompt })
      assert(!JSON.stringify(body).includes(key))
      posts++
    } catch {
      violations.push('invalid Chat Completions request')
      return route.abort()
    }
    return route.fulfill({
      status: 200, headers: cors,
      json: { choices: [{ message: { role: 'assistant', content: JSON.stringify(fixture.repair.policy) } }] },
    })
  })
  let phase = 'startup'
  const step = name => { clean(); phase = name; console.log('Checking ' + name) }
  const page = await context.newPage()
  page.on('pageerror', error => violations.push('uncaught ' + error.name + ' during ' + phase))
  const $ = selector => page.locator(selector)
  const click = selector => $(selector).click()
  async function shown(selector, hasText) {
    try {
      await $(selector).filter({ hasText }).waitFor({ state: 'visible' })
    } catch (error) {
      clean()
      console.error('Last visible controls', await page.locator(
        '#status,#rate,#elapsed,#primary,#before-label,#after-label,#notice',
      ).allTextContents())
      throw error
    }
  }
  const primary = async label => {
    await shown('#primary', label)
    assert.equal((await $('#primary').textContent()).trim(), label)
    await click('#primary')
  }
  const ready = async url => {
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    await $('#arena:not(.loading) #stage').waitFor()
    await shown('#primary', 'Run trial')
    assert.equal(await $('html').getAttribute('lang'), 'en')
  }
  const task = $('#task textarea')
  const openForm = () => click('[data-action="provider"]')
  const closed = () => $('#dialog [slot="content"]').waitFor({ state: 'detached' })
  async function share() {
    await click('[data-action="share"]')
    const link = new URL(await $('#copy-field input').inputValue())
    assert.equal(link.origin, app.origin)
    assert.equal(link.pathname, app.pathname)
    assert(!link.search && !link.username && !link.password)
    assert.match(link.hash, /^#m1\.[\w-]+$/)
    const raw = inflateRawSync(Buffer.from(link.hash.slice(4), 'base64url'), { maxOutputLength: 15000 }).toString()
    for (const value of [key, provider, model, prompt]) assert(!raw.includes(value))
    const [version, scenario, policy] = JSON.parse(raw)
    assert.equal(version, 1)
    await click('#dialog .dialog-footer [data-action="close"]')
    await closed()
    return { link: link.href, scenario, policy }
  }
  async function comparison(name, next) {
    await shown('#rate', '0.25×')
    await $('#arena.split #reference-view canvas').waitFor()
    await shown('#program h2', name)
    await shown('#program .patch-summary.ok', 'Repaired this miss')
    const rows = await $('#program tbody tr').evaluateAll(rows => rows.map(row =>
      Array.from(row.cells, cell => cell.textContent.trim())))
    assert.equal(rows.length, 6)
    assert.deepEqual(rows[0], ['Same input', 'Miss', 'Pass'])
    assert(rows.every(row => row[2] === 'Pass'))
    await shown('#before-label', 'Before · Missed')
    await shown('#after-label', 'After · Caught')
    await shown('#primary', next)
    assert.equal((await $('#rate').textContent()).trim(), '1×')
  }

  step('starter miss and saved patch')
  await ready(app.href)
  await primary('Run trial')
  await shown('#outcome strong.loss', 'Missed · 108.6 mm')
  await primary('Test AI patch')
  await comparison('AI patch', 'Try the speed change')
  await shown('#program', 'sqrt')
  await shown('#program', '325 B')

  step('speed change and local repair')
  await primary('Try the speed change')
  await shown('#outcome strong.loss', 'Missed · 112.9 mm')
  await primary('Test local repair')
  await comparison('Local patch', 'New challenge')
  await shown('#program', 'lastAccel')

  step('share link in a fresh document')
  const challenge = await share()
  assert.deepEqual(challenge.scenario.events, [{ kind: 'speed', tick: 282, speed: 0.55 }])
  assert.equal(challenge.policy.state.lastAccel, 'hypot(ax, ay)')
  await ready(challenge.link)
  await shown('#source-text', 'Shared')
  await primary('Run trial')
  await shown('#outcome strong.win', 'Caught · 15.5 mm')
  assert.deepEqual(await share(), challenge)

  step('five languages with an unsaved draft')
  const draft = 'Orange to blue, then red to white. 先橙后红。'
  await task.fill(draft)
  for (const [locale, build] of Object.entries({
    'zh-CN': '编译并运行', 'zh-TW': '編譯並執行', ja: '組み立てて実行', ko: '빌드 및 실행', en: 'Build & run',
  })) {
    await click('#languages')
    await click('#locale-menu [data-language="' + locale + '"]')
    await shown('#primary', build)
    assert.equal(await $('html').getAttribute('lang'), locale)
    assert.equal(await task.inputValue(), draft)
  }
  assert.equal(posts, 0)

  step('connection without sending a task')
  await click('#reset')
  const cdp = await context.newCDPSession(page)
  await cdp.send('DOMStorage.enable')
  for (const event of ['domStorageItemAdded', 'domStorageItemUpdated', 'domStorageItemRemoved', 'domStorageItemsCleared']) {
    cdp.on('DOMStorage.' + event, () => violations.push('web storage write during ' + phase))
  }
  const storage = async () => JSON.stringify({
    state: await context.storageState({ indexedDB: true }),
    session: await page.evaluate(() => Object.entries(sessionStorage)),
  })
  const initial = await storage()
  const unchanged = async () => {
    assert(await storage() === initial, 'Persistent state or session storage changed')
    clean()
  }
  await openForm()
  await $('#host-field input').fill(provider)
  await $('#model-field input').fill(model)
  await $('#key-field input').fill(key)
  await click('#dialog [form="provider-form"]')
  await closed()
  await shown('#source-text', 'Key · this tab')
  await task.fill(prompt)
  await task.press('Enter')
  await click('#transport')
  await shown('#primary', 'Generate & run')
  await unchanged()
  assert.equal(posts, 0)

  step('one explicitly requested, locally intercepted generation')
  armed = true
  await primary('Generate & run')
  await shown('#outcome strong.win', 'Caught · 13.8 mm')
  assert.equal(posts, 1)
  assert.deepEqual((await share()).policy, fixture.repair.policy)
  await unchanged()

  step('disconnect and run on device')
  await openForm()
  assert.equal(await $('#key-field input').inputValue(), '')
  await click('#disconnect')
  await closed()
  await shown('[data-action="provider"]', 'Use my model')
  await openForm()
  for (const field of ['host', 'model', 'key']) assert.equal(await $('#' + field + '-field input').inputValue(), '')
  await click('#disconnect')
  await closed()
  await task.fill('Orange to blue')
  await primary('Build & run')
  await shown('#source-text', 'On device')
  await shown('#outcome strong.win', 'Caught · 13.8 mm')
  await unchanged()
  assert.equal(posts, 1)
  console.log('PASS — two repairs, shared replay, five locales and one mock model request')
} finally {
  await browser.close()
}
