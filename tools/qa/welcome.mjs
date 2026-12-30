// Chrome smoke test for the first visit. Uses the real worker and never configures a model.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const base = new URL(process.env.PAGE_URL || 'http://127.0.0.1:38905/')
assert(['http:', 'https:'].includes(base.protocol) && !base.username && !base.password,
  'Use a web page URL without credentials')
base.search = ''
base.hash = ''
const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE ' + base.hostname],
})

async function visit(mobile) {
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    locale: 'en-US', colorScheme: 'dark', serviceWorkers: 'block',
    reducedMotion: mobile ? 'reduce' : 'no-preference',
    isMobile: mobile, hasTouch: mobile,
  })
  const issues = []
  const check = () => assert.deepEqual(issues, [])
  // Only static assets may load. Block provider calls, same-origin APIs and
  // Vite's hot reload so a rebuild cannot restart a running demonstration.
  await context.route('**/*', route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin === base.origin && ['GET', 'HEAD'].includes(request.method()) &&
        !request.headers().authorization && !/^\/api(?:\/|$)/.test(url.pathname)) return route.continue()
    issues.push('Blocked ' + request.method() + ' request')
    return route.abort()
  })
  await context.routeWebSocket('**', socket => {
    if (new URL(socket.url()).host !== base.host) issues.push('Third-party socket')
  })
  const page = await context.newPage()
  page.setDefaultTimeout(35_000)
  page.on('pageerror', error => issues.push(error.name + ' during the lesson'))
  const find = selector => page.locator(selector)
  const choose = selector => mobile ? find(selector).tap() : find(selector).click()
  // Material exposes menu items while still animating. The preference changes
  // before the old popover is gone. Observe the app's opened/closed events
  // through the trigger so the next click cannot race the previous transition.
  async function preference(trigger, item) {
    await choose(trigger)
    await find(trigger).getByRole('button', { expanded: true }).waitFor()
    await choose(item)
    await find(trigger).getByRole('button', { expanded: false }).waitFor()
    await find(item).waitFor({ state: 'hidden' })
  }
  const text = selector => find(selector).textContent()
  const time = () => text('#elapsed')
  const elapsed = seconds => find('#elapsed').filter({ hasText: seconds + ' s' }).waitFor()
  async function chapter(number, label) {
    await find('#lesson[data-chapter="' + number + '"]').waitFor()
    await find('#lesson-next').filter({ hasText: label }).waitFor()
    await page.waitForFunction(() => document.querySelector('#lesson-next')?.disabled === false)
    assert.equal((await text('#lesson-next')).trim(), label)
    assert(await find('#primary').isHidden())
    check()
  }
  async function lab() {
    await find('#arena:not(.loading) #stage').waitFor()
    await find('#primary').waitFor()
    assert(await find('#lesson').isHidden())
    check()
  }
  async function load(query = '') {
    const target = new URL(base.href)
    target.search = query
    await page.goto(target.href, { waitUntil: 'domcontentloaded' })
  }
  async function drag(selector, from, to) {
    await find(selector).scrollIntoViewIfNeeded()
    const box = await find(selector).boundingBox()
    assert(box && box.width > 60 && box.height > 0)
    const y = Math.round(box.y + box.height * 0.5)
    const points = Array.from({ length: 6 }, (_, i) => ({
      x: Math.round(box.x + box.width * (from + (to - from) * i / 5)), y,
    }))
    if (mobile) {
      const client = await context.newCDPSession(page)
      try {
        for (const [i, point] of points.entries()) {
          await client.send('Input.dispatchTouchEvent', { type: i ? 'touchMove' : 'touchStart', touchPoints: [point] })
        }
        await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      } finally { await client.detach() }
    } else {
      await page.mouse.move(points[0].x, y)
      await page.mouse.down()
      for (const point of points.slice(1)) await page.mouse.move(point.x, y)
      await page.mouse.up()
    }
  }

  try {
    console.log(mobile ? 'Checking mobile with reduced motion' : 'Checking desktop with normal motion')
    await load()
    await chapter(1, 'Reverse midair')
    await find('#arena:not(.loading) #stage').waitFor()
    assert.equal(await find('html').getAttribute('data-theme'), 'dark')
    assert.equal(await text('#lesson-title'), 'Move the target.')
    assert(await find('#provider-form').count() === 0)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
    if (mobile) {
      // An active drag must change the rendered camera while physics stays at t=0.
      await elapsed('0.00')
      const original = await find('#stage').screenshot()
      await drag('#stage', 0.34, 0.67)
      await page.waitForFunction(() => document.querySelector('#camera-label')?.textContent === 'Custom')
      assert(!original.equals(await find('#stage').screenshot()), 'The camera did not respond to touch')
      assert.equal(await time(), '0.00 s')
    } else {
      // Normal first visits autoplay. Let the ball actually settle before scrubbing.
      await elapsed('3.03')
      assert.equal(await text('#status'), 'Caught')
    }
    await drag('#scrub', 0.18, 0.64)
    await page.waitForFunction(() => {
      const t = parseFloat(document.querySelector('#elapsed').textContent)
      return t > 1.25 && t < 2.65
    })
    const scrubbed = await time()
    await preference('#languages', '#locale-menu [data-language="zh-CN"]')
    await chapter(1, '球离手后反向')
    assert.equal(await text('#lesson-title'), '试着让它投偏')
    await preference('#appearance', '#theme-menu [data-theme-choice="light"]')
    await find('html[data-theme="light"][lang="zh-CN"]').waitFor()
    assert.equal(await time(), scrubbed, 'Preference changes should preserve the paused frame')
    await preference('#languages', '#locale-menu [data-language="en"]')
    await chapter(1, 'Reverse midair')

    if (!mobile) {
      console.log('Checking skip, reload, explicit replay and deep links')
      await choose('#lesson-exit')
      await lab()
      await page.reload({ waitUntil: 'domcontentloaded' })
      await lab()
      assert.equal(await find('html').getAttribute('data-theme'), 'light')
      await choose('nav [data-action="tour"]')
      await chapter(1, 'Reverse midair')
      await choose('#lesson-exit')
      await load('?tour=1')
      await chapter(1, 'Reverse midair')
      await choose('#lesson-exit')
      await lab()
      assert(!new URL(page.url()).searchParams.has('tour'))
      await load('?challenge=clock&tour=1')
      await lab()
      await choose('nav [data-action="tour"]')
      await chapter(1, 'Reverse midair')
    }

    console.log('Checking an in-flight miss and a delayed catch')
    await choose('#lesson-next')
    await chapter(2, 'Reverse earlier')
    await elapsed('2.80')
    assert.match(await text('#lesson-note'), /173(?:\.0)? mm/)
    assert.match(await text('#lesson-note'), /0\.66 s/)
    assert.equal(await text('#status'), 'Missed cup')
    await choose('#lesson-next')
    await chapter(3, 'Play trick shot')
    await elapsed('3.53')
    assert.match(await text('#lesson-title'), /490 ms/)
    assert.equal(await text('#status'), 'Caught')
    await choose('#lesson-next')
    await lab()
    assert.equal(new URL(page.url()).searchParams.get('challenge'), 'trick')
    console.log('Checking trick shot through 10.04 s')
    await find('#outcome strong.win').filter({ hasText: 'Caught' }).waitFor({ timeout: 75_000 })
    await elapsed('10.04')
    assert.equal(await text('#status'), 'Caught')
    assert.equal((await text('#rate')).trim(), '1×')
    // Visiting the clean home URL distinguishes a saved completion from a
    // challenge URL that bypasses the lesson regardless of preferences.
    await load()
    await lab()
    check()
  } catch (error) {
    console.error('Lesson state', await find('#lesson-title,#lesson-next,#status,#elapsed,#primary').allTextContents(), issues)
    throw error
  } finally { await context.close() }
}

try {
  await visit(false)
  await visit(true)
  console.log('PASS — initial visit, preferences, skip, replay, touch, two reversals and trick shot without a model')
} finally { await browser.close() }
