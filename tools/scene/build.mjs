/**
 * Rebuild the browser model with Node 22. Downloads only the official visual
 * meshes used by panda.xml. The runtime never contacts the upstream server.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js'

const revision = '0b8773ab17a2472e819ac366cd9f73d4df352435'
const source = 'google-deepmind/mujoco_menagerie/' + revision + '/franka_emika_panda/'
const cache = new URL('./.tmp/' + revision + '/', import.meta.url)
const out = new URL('../../public/models/', import.meta.url)
await mkdir(cache, { recursive: true })
await mkdir(out, { recursive: true })

async function acquire(file) {
  const dest = new URL(file.replace('/', '-'), cache)
  try {
    return await readFile(dest, 'utf8')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  for (let retry = 0; ; retry++) {
    try {
      const response = await fetch('https://raw.githubusercontent.com/' + source + file, {signal: AbortSignal.timeout(30000)})
      if (!response.ok) throw Error(file + ' ' + response.status)
      const text = await response.text()
      await writeFile(dest, text)
      return text
    } catch (error) {
      if (retry >= 3) throw error
    }
  }
}

const xml = await acquire('panda.xml')
const files = [...xml.matchAll(/<mesh file="(.*?\.obj)"\/>/g)].map(m => m[1])
let fileIndex = 0
await Promise.all(Array.from({length: 6}, async () => {
  while(fileIndex < files.length) await acquire('assets/' + files[fileIndex++])
}))
await writeFile(new URL('PANDA-LICENSE.txt', out), await acquire('LICENSE'))
console.log('Panda source meshes cached', files.length)

const {Vector3} = await import('three')
await MeshoptSimplifier.ready
const parts = new Map()

function simplify(obj, output) {
  // The OBJ files use per-corner normals. Weld the shared positions first,
  // simplify by geometric error, then split vertices only at hard creases.
  const positions = []
  const indices = []
  const lookup = new Map()
  const remap = [0]
  for (const line of obj.split('\n')) {
    if (line.startsWith('v ')) {
      if (!lookup.has(line)) {
        lookup.set(line, positions.length)
        positions.push(new Vector3().fromArray(line.slice(2).split(' ').map(Number)))
      }
      remap.push(lookup.get(line))
    }
    if (line.startsWith('f ')) {
      const vertices = line.slice(2).trim().split(' ')
      if (vertices.length !== 3) throw Error('expected triangles')
      for (const vertex of vertices) indices.push(remap[parseInt(vertex)])
    }
  }
  const coords = new Float32Array(positions.flatMap(p => p.toArray()))
  const [reduced] = MeshoptSimplifier.simplify(new Uint32Array(indices), coords, 3,
    Math.min(indices.length, Math.max(960, 3 * Math.ceil(indices.length * .115))), .0012, ['LockBorder'])
  const clusters = positions.map(() => [])
  const a = new Vector3(), b = new Vector3(), normal = new Vector3()
  for (let tri=0; tri < reduced.length; tri+=3) {
    const points = Array.from(reduced.subarray(tri, tri+3))
    for (let i=0;i<3;i++) {
      const index = points[i]
      const p = positions[index]
      a.subVectors(positions[points[(i+1)%3]], p)
      b.subVectors(positions[points[(i+2)%3]], p)
      normal.crossVectors(a,b).normalize()
      let c = clusters[index].find(c => c.axis.dot(normal) > .8)
      if (!c) {
        c = {id:output.p.length, axis:normal.clone(), sum:new Vector3()}
        clusters[index].push(c)
        output.p.push(p)
        output.n.push(c.sum)
      }
      c.sum.addScaledVector(normal,a.angleTo(b))
      output.i.push(c.id)
    }
  }
  return [indices.length/3, reduced.length/3]
}

for (const filename of files) {
  const mesh = filename.replace('.obj','')
  const link = mesh.split('_')[0]
  const geom = xml.match(new RegExp('<geom [^>]*mesh="' + mesh + '"[^>]*/>'))[0]
  const material = geom.match(/material="(.*?)"/)[1]
  const id = link + ':' + material
  if (!parts.has(id)) parts.set(id, {p:[], n:[], i:[]})
  const result = simplify(await acquire('assets/' + filename), parts.get(id))
  console.log(mesh, ...result, 'triangles')
}

// Decompress directly to aligned typed-array views in the browser. Positions
// are signed shorts, in units of 1/65536 m. Each part uses 16-bit indices.
const {bake}=await import('./ambient.mjs')
bake(parts)
const manifest = {ao:true, credit: 'Modified Franka Emika Panda, MuJoCo Menagerie, Apache-2.0. See PANDA-NOTICE.txt', parts:[]}
const chunks = []
let triangles=0
for (const [key, {p,n,i,ao}] of parts) {
  if (p.length > 65535 || p.some(v=>Math.max(...v.toArray().map(Math.abs))>=.5)) throw Error(key)
  manifest.parts.push([key,p.length,i.length])
  chunks.push(new Int16Array(p.flatMap(v=>v.toArray().map(x=>Math.round(x*65536)))),
    new Int16Array(n.flatMap(v=>v.normalize().toArray().map(x=>Math.round(x*32767)))),
    new Uint16Array(i), new Uint8Array([...ao,...(p.length%2?[0]:[])]))
  triangles += i.length/3
}
const header=Buffer.from(JSON.stringify(manifest))
const size=Buffer.alloc(2)
size.writeUInt16LE(header.byteLength)
const compressed=gzipSync(Buffer.concat([size,header,Buffer.alloc(header.length%2), ...chunks.map(t=>new Uint8Array(t.buffer))]),{level:9})
await writeFile(new URL('panda.bin',out), compressed)
console.log(parts.size, 'meshes', triangles, 'triangles', compressed.length, 'bytes')
