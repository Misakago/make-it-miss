// Verify the real Results dialog against the local experimental archives.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { tsImport } from 'tsx/esm/api'

const { report } = await tsImport('../summary.ts', import.meta.url)
const { translate } = await tsImport('../../src/i18n/index.ts', import.meta.url)
const base = new URL(process.env.PAGE_URL || 'http://127.0.0.1:38905/')
assert(['http:', 'https:'].includes(base.protocol) && !base.username && !base.password,
  'Use a page URL without credentials')
base.search = '?tour=0&lang=en'
base.hash = ''
const labels = {
  en: ['Stress replays', 'Post hoc replay'],
  'zh-CN': ['压力重放', '事后重放'],
  'zh-TW': ['壓力重播', '事後重播'],
  ja: ['負荷試験', '事後検証'],
  ko: ['스트레스 시험', '사후 검증'],
}
const { throws, both, totals, rows, repeat, film } = report
// Do not mix the previously published, matched runs with the later replay.
assert.deepEqual(both.map(r => r.slice(1)), [[3, 0], [53, 10], [74, 5], [89, 5]])
assert.deepEqual(repeat, { before: 78, after: 89, n: 96, stress: 5, m: 24 })
const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE ' + base.hostname],
})

// Run inside Chrome after opening all sections. Scroll height alone cannot
// catch text clipped by a narrow column or a wrapped Material action label.
function clipping() {
  const dialog = document.querySelector('#dialog')
  const issues = []
  const scroller = dialog.shadowRoot.querySelector('.scroller')
  if (!['auto', 'scroll'].includes(getComputedStyle(scroller).overflowY) ||
      scroller.scrollHeight <= scroller.clientHeight) issues.push('Dialog cannot scroll')
  for (const item of [document.documentElement, scroller, ...dialog.querySelectorAll('*')]) {
    if (item.clientWidth && item.scrollWidth > item.clientWidth + 1) {
      issues.push('Horizontal overflow in ' + (item.id || item.tagName))
    }
  }
  for (const item of dialog.querySelectorAll('.dialog-head,.dialog-footer,.report')) {
    const box = item.getBoundingClientRect()
    if (box.left < -1 || box.right > innerWidth + 1 ||
        (!item.matches('.report') && (box.top < -1 || box.bottom > innerHeight + 1))) {
      issues.push('Outside dialog: ' + item.className)
    }
    const walker = document.createTreeWalker(item, NodeFilter.SHOW_TEXT)
    const range = document.createRange()
    for (let node; (node = walker.nextNode());) {
      if (!node.textContent.trim()) continue
      const parent = node.parentElement
      const bounds = parent.getBoundingClientRect()
      range.selectNodeContents(node)
      const lines = Array.from(range.getClientRects())
      if (!lines.length || lines.some(rect => rect.left < Math.max(box.left, bounds.left) - 2 ||
          rect.right > Math.min(box.right, bounds.right) + 2 ||
          rect.top < bounds.top - 2 || rect.bottom > bounds.bottom + 2)) {
        issues.push('Clipped text: ' + node.textContent.trim().slice(0, 50))
      }
    }
  }
  return issues
}

async function visit(width, height) {
  const touch = width < 800
  const context = await browser.newContext({
    viewport: { width, height }, isMobile: touch, hasTouch: touch, serviceWorkers: 'block',
    reducedMotion: 'reduce', locale: 'en-US',
  })
  const issues = []
  await context.routeWebSocket('**', socket => {
    if (new URL(socket.url()).host !== base.host) issues.push('Unexpected socket')
  })
  await context.route('**/*', route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin === base.origin && ['GET', 'HEAD'].includes(request.method()) &&
        !request.headers().authorization && !/^\/api(?:\/|$)/.test(url.pathname)) return route.continue()
    issues.push('Unexpected ' + request.method())
    return route.abort()
  })
  const page = await context.newPage()
  page.setDefaultTimeout(25_000)
  page.on('pageerror', e => issues.push('Uncaught ' + e.name))
  const find = selector => page.locator(selector)
  const choose = locator => touch ? locator.tap() : locator.click()
  const reportUI = find('#dialog .report')
  const details = reportUI.locator('details')
  const scroller = find('#dialog .scroller')
  const read = index => details.nth(index).locator('tr').evaluateAll(items =>
    items.map(row => Array.from(row.cells, cell => cell.innerText.trim())))
  try {
    await page.goto(base.href, { waitUntil: 'domcontentloaded' })
    await find('#arena:not(.loading) #stage').waitFor()
    for (const [lang, [stress, postHoc]] of Object.entries(labels)) {
      const t = key => translate(lang, key)
      console.log('Checking ' + width + '×' + height + ' ' + lang)
      if (lang !== 'en') {
        await choose(find('#languages'))
        await find('#languages').getByRole('button', { expanded: true }).waitFor()
        await choose(find('#locale-menu [data-language="' + lang + '"]'))
        await find('#languages').getByRole('button', { expanded: false }).waitFor()
      }
      assert.equal(await find('html').getAttribute('lang'), lang)
      if (touch) await choose(find('#more'))
      await choose(find((touch ? '#more-menu' : 'nav') + ' [data-action="results"]'))
      await reportUI.waitFor()
      assert.equal(await find('#dialog-title').innerText(), t('Results'))
      assert.deepEqual(await details.evaluateAll(sections => sections.map(s => s.open)), [true, false, false, false])
      assert.deepEqual(await reportUI.locator('summary span').allTextContents(),
        ['Throw timing', 'Film test', 'Two moving cups', 'Vertical drop'].map(t))
      assert.deepEqual(await reportUI.locator('summary b').allTextContents(), [
        '86/96 → 96/96', film.before + '/120 → ' + film.after + '/120', t('Main test') + ' 89/96 · ' + stress + ' 5/24', '30/240 → 233/240',
      ])
      for (const i of [1, 2, 3]) await choose(details.nth(i).locator('summary'))
      await reportUI.locator('table').last().waitFor()
      await page.evaluate(() => document.fonts.ready)
      assert.deepEqual(await read(0), [
        ['Program', 'Catches', 'Mean offset'].map(t),
        ...throws.map(([name, n, mm]) => [t(name), n + '/96', mm.toFixed(3) + ' mm']),
      ])
      assert.deepEqual(await read(1), [
        [t('Program'), t('Both caught')],
        [t('Original rule'), film.before + '/120'],
        [t('Fitted rule'), film.after + '/120'],
        [t('Handwritten'), film.hand + '/120'],
      ])
      assert.deepEqual(await read(2), [
        [t('Program'), t('Main test'), stress],
        ...both.map(([name, main, n]) => [t(name), main + '/96', n + '/24']),
      ])
      const paired = details.nth(2)
      const replay = paired.locator('p').filter({ has: page.locator('strong') })
      assert.equal(await replay.locator('strong').innerText(), postHoc)
      assert.deepEqual((await replay.innerText()).match(/\d+\/\d+/g),
        [repeat.before + '/96', repeat.after + '/96', repeat.stress + '/24'])
      assert.match(await paired.locator('p').filter({ hasText: stress }).first().innerText(), /24.*23/s)
      assert.deepEqual(await read(3), [
        ['Scene', 'Fixed', 'Current', 'Patched'].map(t),
        ...rows.map(([name, ...counts]) => [t(name) + (name === 'Reverse' ? '¹' : ''), ...counts.map(String)]),
      ])
      const bars = reportUI.locator('.bars > div')
      assert.deepEqual(await bars.locator('b').allTextContents(), totals.map(([name]) => t(name)))
      assert.deepEqual(await bars.locator('strong').allTextContents(), totals.map(([, n]) => n + '/240'))
      const widths = await bars.locator('i').evaluateAll(items => items.map(item =>
        item.getBoundingClientRect().width / item.parentElement.getBoundingClientRect().width))
      assert(widths.every((w, i) => Math.abs(w - totals[i][1] / 240) < 0.001))
      assert.deepEqual(await reportUI.locator('a').evaluateAll(links => links.map(a => new URL(a.href).pathname)),
        ['blob/main/tools/transfer/README.md', 'blob/main/tools/film-test/README.md', 'blob/main/tools/holdout/README.md',
          'tree/main/tools/replay-transfer', 'blob/main/docs/experiment.md'].map(s => '/Misakago/make-it-miss/' + s))
      assert.deepEqual(await page.evaluate(clipping), [])

      // Reach the very last scope note and return to the first heading without
      // moving the page behind the native dialog. The close button must work.
      if (!touch) {
        const position = await scroller.evaluate(el => el.scrollTop)
        await scroller.hover()
        await page.mouse.wheel(0, 360)
        await page.waitForFunction(start =>
          document.querySelector('#dialog').shadowRoot.querySelector('.scroller').scrollTop > start, position)
      }
      const final = reportUI.locator(':scope > .footnote')
      await final.scrollIntoViewIfNeeded()
      assert.match(await final.innerText(), /MuJoCo/)
      assert(await scroller.evaluate(el => el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 20))
      await reportUI.locator('summary').first().scrollIntoViewIfNeeded()
      assert(await scroller.evaluate(el => el.scrollTop <= 10))
      assert.equal(await page.evaluate(() => scrollY), 0)
      await choose(find('#dialog .dialog-head [data-action="close"]'))
      await reportUI.waitFor({ state: 'detached' })
      assert.deepEqual(issues, [])
    }
  } finally { await context.close() }
}

try {
  for (const size of [[320, 568], [390, 844], [1440, 900]]) await visit(...size)
  console.log('PASS — four results sections, stress and post hoc labels, five languages and three viewports')
} finally { await browser.close() }
