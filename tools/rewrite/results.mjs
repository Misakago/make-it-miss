// Generate a social-size figure from all 120 paired outcomes. No network.
import assert from 'node:assert/strict'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'

const rows = async p => (await readFile(p, 'utf8')).trim().split('\n').map(JSON.parse)
const trials = (await rows('tools/fixed-wait/rows.jsonl')).filter(r => r.suite === 'film-test')
const registered = await rows('experiments/film-test/trial/rows.jsonl')
assert.equal(trials.length, 120)
assert.equal(registered.length, trials.length)
for (const [i, row] of trials.entries()) {
  assert.equal(row.id, String(i + 1).padStart(3, '0'))
  assert.equal(row.id, registered[i].id)
  for (const key of ['before', 'after']) assert.equal(row[key].success, registered[i].scores[key].success)
  assert.equal(typeof row.wait.success, 'boolean')
  if (row.before.open != null) assert.equal(row.wait.open - row.before.open, 14)
}
const original = trials.filter(r => r.before.success).length
const hand = registered.filter(r => r.scores.hand.success).length
const groups = ['wait', 'after'].map(key => {
  const dots = trials.map(r => r.before.success
    ? r[key].success ? 'kept' : 'lost'
    : r[key].success ? 'gained' : 'miss')
  const count = type => dots.filter(t => t === type).length
  const score = count('kept') + count('gained')
  return { dots, score, kept: count('kept'), gained: count('gained'), lost: count('lost'), miss: count('miss') }
})
assert.deepEqual([original, ...groups.map(s => s.score), hand], [98, 97, 105, 105])
assert.deepEqual(groups.map(g => [g.kept, g.gained, g.lost]), [[89, 8, 9], [98, 7, 0]])

const inter = await readFile('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', 'base64')
const browser = await chromium.launch({channel: process.env.STAGE_BROWSER || 'chrome'})
try {
  const page = await browser.newPage()
  const chart = await page.evaluate(async ({ inter, groups, baseline, total, hand }) => {
    const face = new FontFace('Inter', 'url(data:font/woff2;base64,' + inter + ')', { weight: '100 900' })
    document.fonts.add(await face.load())
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1800
    const c = canvas.getContext('2d')
    c.scale(1.5, 1.5)
    const bg = '#0d1017', fg = '#fcfcf8', sub = '#b2bdcf', green = '#daff5f'
    const blue = '#9fbfff', orange = '#ff9a66'
    c.fillStyle = bg
    c.fillRect(0, 0, 1200, 1200)
    function type(str, x, y, size, weight = 560, color = fg, align = 'left') {
      c.font = weight + ' ' + size + 'px Inter'
      c.letterSpacing = -size * (size > 68 ? .057 : size > 42 ? .042 : .023) + 'px'
      c.fillStyle = color
      c.textAlign = align
      const w = c.measureText(str).width
      const left = x - (align === 'right' ? w : align === 'center' ? w / 2 : 0)
      if (left < 38 || left + w > 1162) throw Error('Line does not fit: ' + str + ', width ' + w)
      c.fillText(str, x, y)
      return w
    }
    function line(x, y, a, b, color, width) {
      c.strokeStyle = color
      c.lineCap = 'round'
      c.lineWidth = width
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(a, b)
      c.stroke()
    }
    function rule(y) { line(64, y, 1136, y, '#383f4c', 2) }
    function symbol(kind, x, y, scale = 1) {
      c.save()
      c.translate(x, y)
      c.scale(scale, scale)
      if (kind === 'lost' || kind === 'gained') {
        if (kind === 'lost') c.rotate(Math.PI / 4)
        const color = kind === 'lost' ? orange : green
        const length = kind === 'lost' ? 12.5 : 10
        line(-length, 0, length, 0, color, 6.5)
        line(0, -length, 0, length, color, 6.5)
      } else {
        c.beginPath()
        c.arc(0, 0, kind === 'kept' ? 8.5 : 7, 0, Math.PI * 2)
        if (kind === 'kept') { c.fillStyle = blue; c.fill() }
        else { c.strokeStyle = '#697584'; c.lineWidth = 3; c.stroke() }
      }
      c.restore()
    }
    type('Heuristic Learning', 61, 82, 42, 625)
    type('Make It Miss   /   MuJoCo sim', 1137, 82, 36, 510, sub, 'right')
    const n = type(groups[1].gained + ' new wins.', 56, 216, 103, 730)
    type('None lost.', 56 + n + 25, 216, 103, 730, green)
    type('The original caught both balls in ' + baseline + ' of ' + total + ' trials.', 62, 292, 48, 505)
    rule(344)
    for (const [i, g] of groups.entries()) {
      const base = 434 + i * 348
      type(i ? 'Learned from one miss' : 'Fixed delay of 140 ms*', 61, base, 64, 665, i ? green : fg)
      const suffix = type(' / ' + total, 1135, base, 46, 480, sub, 'right')
      type(String(g.score), 1130 - suffix, base, 79, 710, i ? green : fg, 'right')
      for (const [j, kind] of g.dots.entries()) {
        symbol(kind, 76 + (j % 40) * 1048 / 39, base + 59 + Math.floor(j / 40) * 34)
      }
      for (const [key, x, color, word] of [['kept', 80, blue, 'kept'], ['gained', 338, green, 'gained'],
        ['lost', 631, orange, 'lost'], ['miss', 827, sub, 'still failed']]) {
        symbol(key, x, base + 198, 1.32)
        type(g[key] + ' ' + word, x + 30, base + 211, 40, 570, color)
      }
      rule(base + 258)
    }
    type('Each mark compares one trial with the original.', 62, 1106, 39, 490, sub)
    type('*Delay added after scoring. Handwritten rule won ' + hand + '/' + total + '.', 62, 1160, 37, 490, sub)
    return canvas.toDataURL('image/png').split(',')[1]
  }, { inter, groups, baseline: original, total: trials.length, hand })
  await mkdir('out/v2', { recursive: true })
  await writeFile('out/v2/two-ball-results.png', Buffer.from(chart, 'base64'))
  console.log('two-ball-results.png', groups.map(({dots, ...counts}) => counts))
} finally { await browser.close() }
