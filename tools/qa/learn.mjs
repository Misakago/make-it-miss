// Real browser, physics worker and controller. No credentials or API fixtures.
// Run with --screenshots to save three views under .tmp/critic.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { inflateRawSync } from 'node:zlib'
import { chromium } from 'playwright'

const base = new URL(process.env.PAGE_URL || 'http://127.0.0.1:38905/')
assert(['http:', 'https:'].includes(base.protocol) && !base.username && !base.password,
  'Use a page URL without credentials')
base.search = base.hash = ''
const snapshots = process.argv.includes('--screenshots')
const directory = new URL('../../.tmp/critic/', import.meta.url)
if (snapshots) await mkdir(directory, { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE ' + base.hostname],
})

async function visit(mobile) {
  const lang = mobile ? 'zh-CN' : 'en'
  const label = (en, zh) => mobile ? zh : en
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1500, height: 980 },
    locale: label('en-US', 'zh-CN'), colorScheme: 'dark', serviceWorkers: 'block',
    isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce',
  })
  const issues = []
  const check = () => assert.deepEqual(issues, [])
  let disconnected = false
  // No live reload, model endpoint, remote assets or same-origin API.
  await context.routeWebSocket('**', socket => {
    if (new URL(socket.url()).host !== base.host) issues.push('Third-party socket')
  })
  await context.route('**/*', route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin !== base.origin || !['GET', 'HEAD'].includes(request.method()) ||
        request.headers().authorization || /^\/api(?:\/|$)/.test(url.pathname)) {
      issues.push('Unexpected ' + request.method() + ' request')
      return route.abort()
    }
    if (!disconnected) return route.continue()
    // The browser may retry the favicon. No new data may be needed to
    // reconstruct the robot in the second canvas or compute the repair.
    if (['fetch', 'xhr'].includes(request.resourceType())) issues.push('Data requested offline: ' + url.pathname)
    return route.abort('internetdisconnected')
  })
  const page = await context.newPage()
  page.setDefaultTimeout(65_000)
  page.on('pageerror', error => issues.push('Uncaught ' + error.name))
  const find = selector => page.locator(selector)
  const choose = selector => mobile ? find(selector).tap() : find(selector).click()
  const shown = (selector, hasText) => find(selector).filter({ hasText }).waitFor()
  const rows = selector => find(selector).evaluateAll(items =>
    items.map(row => Array.from(row.children, cell => cell.textContent.trim())))
  async function photograph(name) {
    if (snapshots) await page.screenshot({ path: fileURLToPath(new URL('learn-' + name + '.png', directory)) })
  }
  async function ready(url) {
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    await find('#arena:not(.loading) #stage').waitFor()
    await shown('#primary', label('Run trial', '开始实验'))
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await find('html').getAttribute('lang'), lang)
    assert(await find('#lesson').isHidden())
    assert.equal(await find('#provider-form').count(), 0)
    check()
  }
  async function share() {
    await choose('[data-action="share"]')
    const url = new URL(await find('#copy-field input').inputValue())
    assert.equal(url.origin, base.origin)
    assert.equal(url.pathname, base.pathname)
    assert(!url.username && !url.password && !url.search)
    assert.match(url.hash, /^#m1\.[\w-]+$/)
    const decoded = inflateRawSync(Buffer.from(url.hash.slice(4), 'base64url'), { maxOutputLength: 15000 })
    const [version, scenario, policy, ...extra] = JSON.parse(decoded.toString())
    assert.equal(version, 1)
    assert.deepEqual(extra, [])
    await choose('#dialog .dialog-footer [data-action="close"]')
    await find('#copy-field').waitFor({ state: 'detached' })
    check()
    return { url: url.href, scenario, policy }
  }
  async function verifyCatches() {
    await shown('#outcome strong.win', label('Caught', '接住了') + ' · 8.5 mm')
    await shown('#elapsed', '10.04 s')
    await choose('#history-tab')
    await find('#history .logrow').first().waitFor()
    // A successful final frame alone does not identify the first catch.
    const log = await rows('#history .logrow')
    const catches = log.filter(([, event]) => event.startsWith(label('caught ', '接住 ')))
    assert.deepEqual(catches, [
      ['5.980 s', label('caught blue', '接住 蓝杯')],
      ['10.040 s', label('caught white', '接住 白杯')],
    ])
    assert(log.some(([time, event]) => time === '8.830 s' && event.includes(label('red', '红球'))))
    check()
  }

  try {
    console.log('Checking ' + lang + ' Teach the throw')
    await ready(new URL('?challenge=learn&lang=' + lang, base).href)
    // Drop all network access as soon as the renderer and simulator are ready.
    // Both the repair and the transfer have to work from this point on.
    disconnected = true
    await context.setOffline(true)
    assert.equal(await page.evaluate(() => navigator.onLine), false)
    await choose('#primary')
    await shown('#outcome strong.loss', '122.4 mm')
    await shown('#elapsed', '4.58 s')
    await shown('#primary', label('Learn from this miss', '从这次失手学习'))
    const baseline = await share()
    assert.equal(baseline.policy.let.vz0, '1.12')
    assert.equal(baseline.policy.let.drift, undefined)
    await choose('#primary')
    await shown('#rate', '0.25×')
    check()
    await find('#arena.split #reference-view canvas').waitFor()
    await shown('#before-label.fail', label('Before · Missed', '修复前 · 没接住'))
    await shown('#after-label.pass', label('After · Caught', '修复后 · 接住了'))
    await shown('#primary', label('Try with two balls', '用两个球试试'))
    await shown('#elapsed', '4.89 s')
    assert.deepEqual((await rows('.timing-row')).map(row => row.slice(-2)), [
      ['3.74 s', '122.4 mm'], ['3.88 s', '5.6 mm'],
    ])
    await shown('#program .patch-summary.ok', label('Caught in 6 of 6 tests', '复测 6 个场景，成功 6 个'))
    const summary = await find('.patch-summary').textContent()
    for (const value of ['67.2', '3.8', '120']) assert(summary.includes(value), 'Missing fit statistic ' + value)
    await shown('.fit-report summary', label('How the rule was chosen', '为什么选这条规则'))
    await choose('.fit-report summary')
    await find('.fit-report[open] table').waitFor()
    const details = await find('.fit-report').innerText()
    for (const value of ['171', '295.0', '1.221']) assert(details.includes(value), 'Missing measurement ' + value)
    // Distinguish overlapping forecast windows in one recording from the six
    // paired contact trials, and both of those from the physical rim error.
    const fit = await rows('.fit-report tbody tr')
    assert.deepEqual(fit.map(row => row[1]), ['67.22 mm', '74.65 mm', '16.50 mm', '3.84 mm', '4.46 mm', '3.96 mm'])
    assert.deepEqual(fit.filter(row => row[0].includes(label('Selected', '已选用'))), [
      [label('Order 4 · Selected', '4 阶 · 已选用'), '3.84 mm'],
    ])
    const cases = label(
      ['Same input', 'Stationary', 'New starting point', 'Opposite direction', 'Direction change', 'Speed change'],
      ['相同输入', '杯子静止', '新起点', '反向移动', '中途反向', '突然加速'],
    )
    const pass = label('Pass', '通过')
    assert.deepEqual(await rows('#program > table tbody tr'),
      cases.map((name, i) => [name, i === 0 ? label('Miss', '失手') : pass, pass]))
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
    // Keep the final forecast clear of the sticky action row on mobile.
    if (snapshots) await find('.patch-summary').evaluate(element =>
      element.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await photograph(label('desktop-fit', 'mobile-fit'))
    const learned = await share()
    assert.deepEqual(learned.scenario, baseline.scenario)
    assert.deepEqual(learned.policy.steps, [{ ball: 'red', cup: 'white', motion: 'toss' }])
    assert.equal(learned.policy.let.vz0, '1.221')
    assert.match(learned.policy.let.flight, /0\.3512/)
    assert.match(learned.policy.let.w2, /0\.295/)
    assert.match(learned.policy.let.drift, /vy \/ 6 \+ ay \* t \/ 24/)
    assert.match(learned.policy.let.y, /drift/)
    console.log('Checking ' + lang + ' offline transfer and both contact events')
    await choose('#primary')
    await verifyCatches()
    if (!mobile) {
      await find('#history .logrow').last().scrollIntoViewIfNeeded()
      await photograph('desktop-transfer')
    }
    const transferred = await share()
    assert.deepEqual(transferred.policy, { ...learned.policy, steps: [
      { ball: 'orange', cup: 'blue' }, { ball: 'red', cup: 'white', motion: 'toss' },
    ] })
    assert.deepEqual(transferred.scenario.events, [
      { kind: 'slip', tick: 95 }, { kind: 'barrier', tick: 313, up: true }, { kind: 'reverse', tick: 844 },
    ])
    assert.equal(await page.evaluate(() => navigator.onLine), false)
    if (!mobile) {
      // Read the regular preset from its own page, then play the shared
      // controller in a new document. A hash-only navigation can reuse state.
      console.log('Comparing the built-in trick shot and reopening the shared program')
      disconnected = false
      await context.setOffline(false)
      await ready(new URL('?challenge=trick&lang=en', base).href)
      const standard = await share()
      assert.deepEqual(transferred.scenario, standard.scenario)
      assert.deepEqual(transferred.policy.steps, standard.policy.steps)
      assert.notDeepEqual(transferred.policy.let, standard.policy.let)
      await ready(transferred.url)
      await shown('#source-text', 'Shared')
      await choose('#primary')
      await verifyCatches()
      assert.deepEqual(await share(), transferred)
    }
    check()
  } catch (error) {
    console.error('Last displayed values', await find('#elapsed,#status,#primary,#before-label,#after-label,#notice').allTextContents(), issues)
    throw error
  } finally { await context.close() }
}

try {
  await visit(false)
  await visit(true)
  console.log('PASS — learned offline in two layouts, verified both catches and replayed the transferred program')
} finally { await browser.close() }
