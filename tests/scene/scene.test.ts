import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { Mesh } from 'three'
import { GEOMETRY as G } from '../../src/contract'
import { Lens } from '../../src/scene/camera'
import { decodePanda } from '../../src/scene/panda'

test('Panda asset decodes to all rigid links, with valid vertex indices', async () => {
  const source = await readFile('public/models/panda.bin')
  assert.ok(source.length < 4_000_000)
  const bytes = gunzipSync(source)
  const robot = decodePanda(Uint8Array.from(bytes).buffer)
  const names = ['link0','link1','link2','link3','link4','link5','link6','link7','hand','left_finger','right_finger']
  assert.deepEqual(Object.keys(robot).sort(), names.sort())
  for (const link of Object.values(robot)) {
    assert.ok(link.children.length)
    for (const part of link.children) {
      assert.ok(part instanceof Mesh)
      const geometry = part.geometry
      const size = geometry.getAttribute('position').count
      assert.ok(size > 0)
      assert.equal(geometry.getAttribute('normal').count, size)
      assert.equal(geometry.getAttribute('color').count, size)
      assert.equal(geometry.index.count % 3, 0)
      for (const i of geometry.index.array) assert.ok(i < size)
      geometry.computeBoundingSphere()
      assert.ok(geometry.boundingSphere.radius < .4)
    }
  }
})

test('Pointer and projection coordinates round-trip in every lens, including a scrolled mobile canvas', () => {
  for (const [width, height] of [[390, 510], [1440, 760], [1024, 1024]]) {
    const rect = {left:27, top:-82, width, height}
    const canvas = {getBoundingClientRect:()=>rect, clientWidth:width} as HTMLCanvasElement
    const lens = new Lens(canvas)
    lens.resize(width,height)
    for (const view of ['main','top','side','close'] as const) {
      lens.set(view,0)
      assert.equal(lens.moving, false)
      for (const [x,y] of [G.orange,G.red,G.white,G.blue,[G.xMin,G.yMin],[G.xMax,G.yMax]]) {
        const p = lens.project([x,y,0])
        const hit = lens.screenToTable(...p)
        assert.ok(hit)
        assert.ok(Math.hypot(x-hit[0],y-hit[1]) < 1e-8)
        if (view === 'main') {
          assert.ok(p[0]>=rect.left && p[0]<=rect.left+width)
          assert.ok(p[1]>=rect.top && p[1]<=rect.top+height)
        }
      }
    }
  }
})
