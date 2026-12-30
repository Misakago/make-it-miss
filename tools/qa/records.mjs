// Run with Node 22 and Chrome. Read the archived inputs and raw outcomes
// independently of the presentation summary. Only one registered case runs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { tsImport } from 'tsx/esm/api'

const base = new URL(process.env.PAGE_URL || 'http://127.0.0.1:38905/')
assert(['http:', 'https:'].includes(base.protocol) && !base.username && !base.password,
  'Use a page URL without credentials')
const { translate } = await tsImport('../../src/i18n/index.ts', import.meta.url)
const file = name => readFileSync(new URL('../../experiments/film-test/' + name, import.meta.url), 'utf8')
const { scenes } = JSON.parse(file('manifest.json'))
const rows = file('trial/rows.jsonl').trim().split('\n').map(row => JSON.parse(row))
assert.equal(scenes.length, 120)
assert.deepEqual(rows.map(r => r.id), scenes.map(s => s.id))
const misses = rows.filter(r => !r.scores.after.success).map(r => Number(r.id))
const replay = misses[0] ?? 1
base.search = '?lang=en&shot=' + (replay === 79 ? 80 : 79) + '&rule=before'
base.hash = ''
const rules = { before: 'Before', after: 'Fitted', hand: 'By hand' }
const tracks = { line: 'Straight', wave: 'Wave', bend: 'Arc', draw: 'Draw' }
const symbol = name => readFileSync(new URL(import.meta.resolve(
  '@material-symbols/svg-400/rounded/' + name + '.svg')), 'utf8').match(/<path d="([^"]+)"/)[1]
const pass = symbol('check_circle'), miss = symbol('cancel')
const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE ' + base.hostname],
})

async function checkTable(table, t) {
  // Batch all 360 cells so every locale and width gets the full comparison.
  const snapshot = await table.evaluate(el => ({
    head: Array.from(el.querySelectorAll('thead th'), th => th.innerText.trim()),
    entries: Array.from(el.tBodies[0].rows, row => ({
      info: row.cells[0].innerText.trim().replace(/\s+/g, ' '),
      speed: row.querySelector('small').title,
      links: Array.from(row.querySelectorAll('a'), a => ({
        url: a.href, path: a.querySelector('svg path')?.getAttribute('d'),
        label: a.getAttribute('aria-label'), size: Math.min(a.offsetWidth, a.offsetHeight),
      })),
    })),
    overflow: Array.from(document.querySelectorAll('#dialog *')).filter(item =>
      item.clientWidth && item.scrollWidth > item.clientWidth + 1).map(item => item.id || item.tagName),
  }))
  assert.deepEqual(snapshot.overflow, [])
  assert.deepEqual(snapshot.head, ['Trial', ...Object.values(rules)].map(t))
  assert.equal(snapshot.entries.length, scenes.length)
  for (const [i, entry] of snapshot.entries.entries()) {
    const { id, scenario } = scenes[i]
    assert.equal(entry.info, [id, t(tracks[scenario.track]), scenario.speed.toFixed(3), 'm/s'].join(' '))
    assert.equal(entry.speed, scenario.speed.toFixed(6) + ' m/s')
    assert.equal(entry.links.length, 3)
    for (const [k, rule] of Object.keys(rules).entries()) {
      const link = entry.links[k]
      const n = i + 1
      const ok = rows[i].scores[rule].success
      assert(link.size >= 59, 'Small replay target in ' + id)
      assert.equal(link.path, ok ? pass : miss, 'Unexpected result for ' + id + ' ' + rule)
      assert.equal(link.label, t('Replay trial {n} · {rule} · {result}', {
        n, rule: t(rules[rule]), result: t(ok ? 'Pass' : 'Miss'),
      }))
      assert.equal(link.url, new URL('?shot=' + n + '&rule=' + rule + '&play=1', base).href)
    }
  }
}

async function visit(width, height) {
  const touch = width < 800
  const context = await browser.newContext({
    locale: 'en-US', viewport: { width, height }, isMobile: touch, hasTouch: touch,
    reducedMotion: 'reduce', serviceWorkers: 'block',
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
  page.on('pageerror', error => issues.push('Uncaught ' + error.name))
  const find = selector => page.locator(selector)
  const choose = selector => touch ? find(selector).tap() : find(selector).click()
  const table = find('#dialog .records table')
  async function unobstructed(element) {
    const header = await table.locator('thead').boundingBox()
    const target = await element.boundingBox()
    const footer = await find('#dialog .dialog-footer').boundingBox()
    assert(header.y >= 0 && target.y >= header.y + header.height - 1)
    assert(target.y + target.height <= footer.y + 1)
  }
  async function jump(n) {
    await choose('#record-last')
    const focused = table.locator('a[data-rule="after"]:focus')
    assert.equal(await focused.getAttribute('data-shot'), String(n))
    await unobstructed(focused)
  }
  async function play() {
    const score = rows[replay - 1].scores.after
    console.log('Running trial ' + replay + ' with the fitted rule')
    await choose('.records a[data-shot="' + replay + '"][data-rule="after"]')
    await table.waitFor({ state: 'detached' })
    const query = new URL(page.url()).searchParams
    assert.equal(query.get('shot'), String(replay))
    assert.equal(query.get('rule'), 'after')
    await find('#outcome strong.' + (score.success ? 'win' : 'loss')).waitFor({ timeout: 95_000 })
    await find('#elapsed').filter({ hasText: (score.end / 100).toFixed(2) + ' s' }).waitFor()
    assert.equal(await find('#status').innerText(), score.success ? 'Caught' : score.reason)
    await choose('#history-tab')
    await find('#history .logrow').first().waitFor()
    const log = await find('#history .logrow').evaluateAll(items =>
      items.map(item => item.lastElementChild.textContent.trim().split(' ')))
    assert.deepEqual(log.map(event => event[0]), score.log.map(event => event[2]))
    for (const [i, event] of log.entries()) {
      // The UI rounds to tenths of a millimeter. Raw rows keep thousandths.
      if (event[0] === 'rim') assert(Math.abs(Number(event[1]) - score.log[i][3]) <= 0.051)
    }
  }
  try {
    await page.goto(base.href, { waitUntil: 'domcontentloaded' })
    await find('#arena:not(.loading) #stage').waitFor()
    for (const lang of ['en', 'zh-CN', 'zh-TW', 'ja', 'ko']) {
      console.log('Checking ' + width + '×' + height + ' ' + lang)
      const t = (key, args) => translate(lang, key, args)
      if (lang !== 'en') {
        await choose('#languages')
        await find('#languages').getByRole('button', { expanded: true }).waitFor()
        await choose('#locale-menu [data-language="' + lang + '"]')
        await find('#languages').getByRole('button', { expanded: false }).waitFor()
      }
      assert.equal(await find('html').getAttribute('lang'), lang)
      if (touch) await choose('#more')
      await choose((touch ? '#more-menu' : 'nav') + ' [data-action="results"]')
      const entry = find('#dialog .report [data-action="records"]')
      if (await entry.isHidden()) await choose('#dialog .report details:nth-of-type(2) summary')
      await choose('#dialog .report [data-action="records"]')
      await table.waitFor()
      await page.evaluate(() => document.fonts.ready)
      assert.equal(await find('#dialog-title').innerText(), t('Replay the trials'))
      assert.equal(await find('#record-all b').innerText(), String(scenes.length))
      await checkTable(table, t)
      const current = table.locator('tr[aria-current="true"]')
      assert.equal(await current.locator('b').innerText(), new URL(page.url()).searchParams.get('shot').padStart(3, '0'))
      await unobstructed(current)
      await jump(scenes.length)
      if (misses.length) {
        assert.equal(await find('#record-misses b').innerText(), String(misses.length))
        await choose('#record-misses')
        assert.equal(await find('#record-misses').getAttribute('aria-pressed'), 'true')
        const visible = await table.locator('a[data-rule="after"]:visible').evaluateAll(links =>
          links.map(link => Number(link.dataset.shot)))
        assert.deepEqual(visible, misses)
        await jump(misses.at(-1))
        await choose('#record-all')
        assert.equal(await table.locator('tbody tr:visible').count(), scenes.length)
      } else assert(await find('#record-misses').isHidden())
      if (!touch && lang === 'en') await play()
      else {
        await choose('#dialog .dialog-footer [data-action="results"]')
        await find('#dialog .report').waitFor()
        await choose('#dialog .dialog-head [data-action="close"]')
        await find('#dialog .report').waitFor({ state: 'detached' })
      }
      assert.deepEqual(issues, [])
    }
  } finally { await context.close() }
}

try {
  for (const size of [[320, 568], [390, 844], [1440, 900]]) await visit(...size)
  console.log('PASS — 360 replay links and scores in each of 15 layouts, filters and a physical replay')
} finally { await browser.close() }
