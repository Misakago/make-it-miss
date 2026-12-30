// Node 22 + Chrome, with the dev server on port 38905. Pass --screenshots to retain images.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { tsImport } from 'tsx/esm/api'

const { recorded } = await tsImport('../../src/lab/recorded.ts', import.meta.url)
const { waitAfterTrigger } = await tsImport('../../src/lab/fixedWait.ts', import.meta.url)
const { translate } = await tsImport('../../src/i18n/index.ts', import.meta.url)
const origin = new URL(process.env.PAGE_URL || 'http://127.0.0.1:38905/')
assert(['https:', 'http:'].includes(origin.protocol) && !origin.username && !origin.password)
const screenshots = process.argv.includes('--screenshots')
if (screenshots) await mkdir('.tmp/fixed-wait', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-proxy-server', '--enable-unsafe-swiftshader'] })

async function check(mobile) {
  const width = mobile ? 390 : 1440, height = mobile ? 844 : 900
  const page = await browser.newPage({
    viewport: { width, height }, isMobile: mobile, hasTouch: mobile, locale: 'en-US',
    colorScheme: mobile ? 'dark' : 'light', reducedMotion: 'no-preference', serviceWorkers: 'block',
  })
  page.setDefaultTimeout(45_000)
  const errors = []
  page.on('pageerror', error => errors.push(error.name))
  await page.routeWebSocket('**', () => {})
  await page.route('**/*', route => {
    const request = route.request(), url = new URL(request.url())
    if (url.origin === origin.origin && ['GET', 'HEAD'].includes(request.method()) &&
        !request.headers().authorization && !url.pathname.startsWith('/api/')) return route.continue()
    errors.push('Unexpected request')
    return route.abort()
  })
  // Check exactly what goes into the real worker. Its messages and responses pass through unchanged.
  await page.addInitScript(() => {
    window.inputs = []
    const send = Worker.prototype.postMessage
    Worker.prototype.postMessage = function (data, ...rest) {
      if (data.kind === 'record') window.inputs.push(structuredClone(data.spec))
      return send.call(this, data, ...rest)
    }
  })
  const f = selector => page.locator(selector)
  const choose = selector => mobile ? f(selector).tap() : f(selector).click()
  const text = selector => f(selector).innerText()
  const shot = async name => {
    if (screenshots) await page.screenshot({ path: '.tmp/fixed-wait/' + name + '-' + width + '.png' })
  }
  const link = (n, mode) => new URL('?shot=' + n + '&compare=' + mode + '&play=1', origin).href
  async function inputs(n, delayed) {
    const prior = recorded({ n, rule: 'before' })
    if (delayed) prior.policy = waitAfterTrigger(prior.policy)
    const expected = [prior, recorded({ n, rule: 'after' })]
    assert.deepEqual(await page.evaluate(() => window.inputs.slice(-2)), JSON.parse(JSON.stringify(expected)))
  }
  async function visit(n, mode = 'wait') {
    await page.goto(link(n, mode), { waitUntil: 'domcontentloaded' })
    await f('#arena.split #outcome [data-action="drop"]').waitFor()
    assert.equal(page.url(), link(n, mode))
    await inputs(n, mode === 'wait')
    assert.deepEqual(errors, [])
  }
  async function finish(left, right) {
    await f('#before-label.' + left).waitFor()
    await f('#after-label.' + right).waitFor()
    await page.waitForTimeout(950)
  }
  async function share(mode) {
    await choose('header [data-action="share"]')
    assert.equal(await f('#copy-field input').inputValue(), link(12, mode))
    assert.equal((await text('#dialog .bodytext')).includes('not preregistered'), mode === 'wait')
    await choose('#dialog .dialog-footer [data-action="close"]')
  }
  async function layout() {
    assert.equal(await page.evaluate(() => document.body.scrollWidth <= innerWidth), true)
    const box = await f('#program .wait-comparison .support').first().boundingBox()
    assert(box && box.y + box.height < height - 60, 'Missing original result above the fold')
    assert(await f('#program .timing').evaluate(el => el.scrollWidth <= el.clientWidth + 1))
    const labels = await f('.compare-label').evaluateAll(items => items.map(el => {
      const box = el.getBoundingClientRect()
      const view = el.parentElement.getBoundingClientRect()
      const controls = document.querySelector('#outcome').getBoundingClientRect()
      return box.left >= view.left && box.right <= view.right && box.bottom <= controls.top
    }))
    assert.deepEqual(labels, [true, true])
  }
  try {
    await visit(12)
    const start = parseFloat(await text('#elapsed'))
    assert(start >= 9.42 && start < 9.84, 'Expected slow replay just before release, got ' + start)
    await shot('start')
    await finish('fail', 'pass')
    await shot('result')
    if (screenshots) {
      for (const tick of [999, 1024, 1038, 1086]) {
        await f('#scrub').evaluate((el, value) => {
          el.value = value
          el.dispatchEvent(new Event('input'))
        }, tick)
        await f('#elapsed').filter({ hasText: (tick / 100).toFixed(2) + ' s' }).waitFor()
        await shot('frame-' + tick)
      }
    }
    assert.equal(await text('#before-label'), 'Fixed +140 ms · Missed')
    assert.equal(await text('#after-label'), 'Fitted · Caught')
    const chart = await text('#program .timing')
    for (const value of ['Fitted 150 ms earlier', '9.99 s', '130.3 mm', '9.84 s', '0.95 mm']) {
      assert(chart.includes(value), chart)
    }
    assert.match(await text('#program pre'), /next waitTicks =/)
    assert.match(await text('#program pre'), /waitTicks >= 14/)
    await layout()
    await share('wait')
    for (const language of ['zh-CN', 'zh-TW', 'ja', 'ko', 'en']) {
      await page.waitForTimeout(400) // Let the preceding Material overlay finish closing.
      await choose('#languages')
      await f('#languages').getByRole('button', { expanded: true }).waitFor()
      await choose('#locale-menu [data-language="' + language + '"]')
      const t = key => translate(language, key)
      await f('#before-label').filter({ hasText: t('Fixed +140 ms') }).waitFor()
      await f('#languages').getByRole('button', { expanded: false }).waitFor()
      const note = await text('#program .wait-comparison')
      assert(note.includes(t('Extra test · not preregistered')))
      assert(note.includes(t('The original rule caught both balls in the registered trial.')))
      await layout()
      if (language === 'zh-CN') await shot('zh')
    }
    console.log(width, 'trial 12 matched the worker inputs, both releases, offsets, sharing and five locales')
    assert.match(await text('#primary'), /Teach the throw/)
    await choose('#program [data-action="compare-original"]')
    await finish('pass', 'pass')
    await inputs(12, false)
    assert.equal(page.url(), link(12, '1'))
    assert.match(await text('#before-label'), /Unfitted/)
    assert.match(await text('#program .timing'), /9\.85 s/)
    assert.doesNotMatch(await text('#program'), /waitTicks|not preregistered|Fixed \+/)
    await share('1')
    await choose('#outcome [data-action="single"]')
    assert.equal(new URL(page.url()).searchParams.get('compare'), null)
    assert.equal(await f('#reference-view').count(), 0)
    await visit(12)
    await finish('fail', 'pass')
    await choose('#primary')
    await f('#primary').filter({ hasText: 'Learn from this miss' }).waitFor()
    assert.match(await text('#outcome strong.loss'), /122\.4 mm/)
    assert.equal(new URL(page.url()).searchParams.get('challenge'), 'learn')
    assert.equal(await f('#reference-view').count(), 0)
    console.log(width, 'lesson started with a fresh 122.4 mm miss')
    if (mobile) return
    await visit(13)
    await finish('pass', 'fail')
    assert.match(await text('#program'), /original rule failed/)
    await shot('counterexample')
    await choose('#program [data-action="records"]')
    await choose('.records a[data-shot="11"][data-rule="after"]')
    await f('#outcome strong.win').waitFor()
    assert.equal(new URL(page.url()).searchParams.get('compare'), null)
    await choose('#primary')
    await finish('fail', 'pass')
    await inputs(11, false)
    assert.equal(page.url(), link(11, '1'))
    assert.match(await text('#program .timing'), /131\.4 mm/)
    assert.doesNotMatch(await text('#program'), /waitTicks|not preregistered/)
    await visit(71)
    await finish('fail', 'fail')
    assert.equal(await f('#program .timing').count(), 0)
    assert.match(await text('#program'), /first ball stayed/)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await visit(120)
    await f('#primary').filter({ hasText: 'Resume replay' }).waitFor()
    const at = await text('#elapsed')
    await page.waitForTimeout(500)
    assert.equal(await text('#elapsed'), at)
    console.log('Original, counterexample, no-release and reduced-motion cases passed')
  } finally {
    await page.close()
    assert.deepEqual(errors, [])
  }
}
try { await check(true); await check(false) }
finally { await browser.close() }
