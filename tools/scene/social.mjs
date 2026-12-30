// Build the shared Open Graph and GitHub cover locally from a simulation still.
import { readFile, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'

const asset = path => readFile(new URL(path, import.meta.url), 'base64')
const [plate, inter] = await Promise.all([
  asset('social.png'),
  asset('../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'),
])
const browser = await chromium.launch({ channel: process.env.STAGE_BROWSER ?? 'chrome' })
try {
  const page = await browser.newPage()
  const jpeg = await page.evaluate(async ({plate, inter}) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + plate
    const face = new FontFace('Inter', 'url(data:font/woff2;base64,' + inter + ')', { weight: '100 900' })
    await Promise.all([image.decode(), face.load()])
    document.fonts.add(face)

    // Supersample the lettering independently so the WebGL plate stays sharp.
    const canvas = document.createElement('canvas')
    canvas.width = 1200
    canvas.height = 630
    const ctx = canvas.getContext('2d')
    ctx.drawImage(image, 0, 0)
    const layer = document.createElement('canvas')
    const scale = 3
    layer.width = 580 * scale
    layer.height = canvas.height * scale
    const g = layer.getContext('2d')
    g.scale(scale, scale)
    const ink = '#101217', blue = '#1646ec', orange = '#ff5e15'
    const left = 72
    function line(copy, baseline, size, weight, spacing, color) {
      g.font = weight + ' ' + size + 'px Inter'
      g.letterSpacing = spacing + 'px'
      g.fillStyle = color
      const offset = g.measureText(copy).actualBoundingBoxLeft
      g.fillText(copy, left + offset, baseline)
    }
    line('Make It', 221, 146, 745, -7, ink)
    line('Miss', 359, 145, 745, -7, blue)
    line('Draw a path for the cup.', 447, 39, 495, -1.3, ink)
    line('Watch the robot adapt.', 493, 39, 495, -1.3, ink)

    // The orange period traces an arc toward the cup in the project mark.
    g.lineCap = 'round'
    g.strokeStyle = blue
    g.lineWidth = 4
    g.setLineDash([5, 10])
    g.beginPath()
    g.moveTo(415, 320)
    g.bezierCurveTo(448, 235, 508, 242, 512, 318)
    g.stroke()
    g.setLineDash([])
    g.lineCap = 'butt'
    g.lineWidth = 10
    g.beginPath()
    g.arc(512, 333, 21, 0, Math.PI)
    g.stroke()
    g.fillStyle = orange
    g.beginPath()
    g.arc(404, 346, 14, 0, 2 * Math.PI)
    g.fill()
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(layer, 0, 0, layer.width / scale, canvas.height)
    return canvas.toDataURL('image/jpeg', .96).split(',')[1]
  }, {plate, inter})
  await writeFile(new URL('../../public/social.jpg', import.meta.url), Buffer.from(jpeg, 'base64'))
} finally {
  await browser.close()
}
