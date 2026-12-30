/** Strict browser command replay. See WASM.md. Only --fetch can use the network. */
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {join, resolve} from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {parseArgs} from 'node:util'

const root = fileURLToPath(new URL('../../', import.meta.url))
const cache = join(root, '.tmp', 'pyodide')
const runtime = '314.0.8'
const pins = {
  'pyodide.mjs':'1bb8cc14f9405aaa7cd4e00c12edd0a8539de9cc026618d6ee5a9663f367dc70',
  'pyodide.asm.mjs':'22514b8be6980e28a02c8b1d6387ce8dfe666fc4edf8d547cff5dce29ff4d972',
  'pyodide.asm.wasm':'e14d49ceca9b4a0e274ea918f3a898de2d3880b6e5573a6cfe1a2267ecc70329',
  'python_stdlib.zip':'2bd3394a145bfbbe5bbc9d9d6ab9136abbb986c6fef6c142b3a2962227aa5c28',
  'pyodide-lock.json':'5dc2fc119108bc148c7457dc86e7675b5c87e1cafd420b9c34c1eaef7b36c010',
  'numpy-2.4.6-cp314-cp314-pyemscripten_2026_0_wasm32.whl':'a292c1f5d7d8a2208cd5e94fc467604c131cabcd2fc14fed6eefde121e7fabdf',
  'opencv_python-4.11.0.86-cp314-cp314-pyemscripten_2026_0_wasm32.whl':'469a8ba6758ec4e0bce12436da977a1db3a953e320927c3f55ca6233a5d20acf',
}
const programs = [
  ['policy.py', 'f7a556eab5938ae54f502327ff82d0b56128ac714bdcae4a92761691d9ca0b32'],
  ['next/policy.py', '06f36f05640a9026363d557699d5f81c67740dafeefd61c239f620e359804753'],
  ['frontier/policy.py', 'a649648f60dbe798e2dccffb011fae6d6759b9b7ce48a0d8210f6f3d2a2dde66'],
]
const hash = data => createHash('sha256').update(data).digest('hex')
const check = (ok, message) => { if (!ok) throw Error(message) }
const rgbBytes = 1040*768*3, packetSize = 57
const errorText = 'Invalid arm or non-finite target'

async function assets(download) {
  // Keep the loader, stdlib and both wheels together. Never import from the ZIP.
  for (const dir of [join(root,'.tmp'), cache]) {
    if (existsSync(dir)) check(lstatSync(dir).isDirectory(), 'Expected a local cache directory')
  }
  for (const [name, digest] of Object.entries(pins)) {
    const dst = join(cache, name)
    const path = [cache,join(root,'dist','py-'+runtime),join(root,'public','py-'+runtime),
      join(root,'node_modules','pyodide')].map(dir => join(dir, name)).find(existsSync)
    let bytes
    if (path) {
      const info = lstatSync(path)
      check(info.isFile() && info.size < 16*1024*1024, 'Unexpected runtime file '+name)
      bytes = readFileSync(path)
    } else {
      check(download, 'Missing '+name+'. Stage the pinned runtime with --fetch first.')
      const response = await fetch('https://cdn.jsdelivr.net/pyodide/v'+runtime+'/full/'+name,
        {redirect:'error', signal:AbortSignal.timeout(120000)})
      check(response.ok, 'Download failed for '+name)
      bytes = new Uint8Array(await response.arrayBuffer())
    }
    check(hash(bytes) === digest, 'Runtime SHA-256 mismatch for '+name)
    if (path !== dst) {
      mkdirSync(cache, {recursive:true})
      writeFileSync(dst, bytes, {flag:'wx'})
    }
  }
}

function readReceipt(path, python) {
  const helper = join(root,'tools/five/wasm_receipt.py')
  const p = spawnSync(python, ['-I','-B',helper,resolve(path)], {
    maxBuffer:30*1024*1024, windowsHide:true, timeout:60000,
  })
  if (p.error) throw p.error
  check(p.status === 0, p.stderr.toString().trim() || 'Receipt decoding failed')
  const cut = p.stdout.indexOf(10)
  check(cut > 0 && cut < 16384, 'No receipt header')
  const meta = JSON.parse(p.stdout.toString('ascii',0,cut))
  const pixels = new Uint8Array(p.stdout.buffer, p.stdout.byteOffset+cut+1, p.stdout.length-cut-1)
  const commands = Buffer.from(meta.commands,'hex')
  check(pixels.length === meta.views*rgbBytes && hash(pixels) === meta.rgb_sha256, 'Wrong RGB stream')
  check(commands.length === meta.moves*packetSize && hash(commands) === meta.action_sha256, 'Wrong commands')
  const [file, digest] = programs[meta.version-1]
  const source = readFileSync(join(root,'five',file))
  check(meta.policy_sha256 === digest && hash(source) === digest, 'Local policy SHA-256 mismatch')
  return {meta, pixels, commands, source}
}

async function loadRuntime() {
  globalThis.fetch = async () => { throw Error('Network disabled for replay') }
  await assets(false)
  const {loadPyodide} = await import(pathToFileURL(join(cache,'pyodide.mjs')).href)
  const lock = JSON.parse(readFileSync(join(cache,'pyodide-lock.json'),'utf8'))
  const py = await loadPyodide({indexURL:cache, packageBaseUrl:cache, packageCacheDir:cache,
    lockFileContents:lock, stdout:()=>{}, stderr:()=>{}})
  await py.loadPackage('opencv-python', {checkIntegrity:true, messageCallback:()=>{}})
  const versions = py.runPython('import sys, numpy as np, cv2\n(sys.version.split()[0], np.__version__, cv2.__version__)')
  const [python, numpy, opencv] = versions.toJs()
  versions.destroy()
  check(py.version === runtime && python === '3.14.2' && numpy === '2.4.6' && opencv === '4.11.0',
    'Different Pyodide, Python, NumPy or OpenCV version')
  // Mirror src/five/live/five.worker.ts, including the Python -> JS conversions.
  const execute = py.runPython(`
def execute(policy, sensor, motors):
    scope={}
    exec(compile(policy,'<controller>','exec'),scope)
    def see():
        return np.frombuffer(sensor().to_py(),np.uint8).reshape(768,1040,3).copy()
    def move(arm,x,y,z,yaw,gap,seconds,roll=0.):
        motors(int(arm),*map(float,(x,y,z,yaw,gap,seconds,roll)))
    scope['play'](see,move)
execute
`)
  return {execute, versions:{node:process.versions.node, v8:process.versions.v8,
    pyodide:runtime, python, numpy, opencv_wheel:lock.packages['opencv-python'].version}}
}

function replay({execute, versions}, {meta, pixels, commands, source}) {
  const trace = createHash('sha256')
  const frameHeader = Buffer.alloc(9)
  frameHeader.write('S')
  frameHeader.writeUInt32LE(768,1)
  frameHeader.writeUInt32LE(1040,5)
  let index=0, views=0, moves=0, rejected=false
  const event = kind => {
    check(meta.order[index] === kind, 'Different RGB/action order at event '+(index+1))
    index++
  }
  const sensor = () => {
    event('S')
    const frame = pixels.subarray(views*rgbBytes,(views+1)*rgbBytes)
    check(frame.length === rgbBytes, 'Missing RGB frame')
    trace.update(frameHeader).update(frame)
    views++
    return frame
  }
  const motors = (arm,...values) => {
    check((arm===0 || arm===1) && values.length===7, 'Invalid motor arguments')
    if (!values.every(Number.isFinite)) {
      rejected = true
      throw RangeError(errorText)
    }
    event('M')
    const packet = Buffer.alloc(packetSize)
    packet[0] = arm
    values.forEach((n,i)=>packet.writeDoubleLE(n,1+8*i))
    const saved = commands.subarray(moves*packetSize,(moves+1)*packetSize)
    if (!packet.equals(saved)) {
      const byte = packet.findIndex((n,i)=>n!==saved[i])
      const slot = Math.ceil(byte/8)
      const field = ['arm','x_m','y_m','z_m','yaw_rad','gap_m','duration_s','roll_rad'][slot]
      const value = b => slot ? b.subarray(1+8*(slot-1),1+8*slot).toString('hex') : b[0]
      throw Error('Command '+(moves+1)+' differs in '+field+' at packet byte '+byte+
        '. Saved '+value(saved)+', replay '+value(packet))
    }
    trace.update('M').update(packet)
    moves++
  }
  try {
    execute(source.toString('utf8'),sensor,motors)
  } catch (err) {
    const reason = String(err).trim().split(/\r?\n/).at(-1)
    if (!meta.rejection || !rejected || reason !== 'pyodide.ffi.JsException: RangeError: '+errorText) {
      throw Error('Pyodide replay failed. '+reason.slice(0,200))
    }
  }
  check(rejected === meta.rejection, 'The recorded rejection did not recur')
  check(index === meta.order.length && moves === meta.moves && views === meta.views &&
    trace.digest('hex') === meta.trace_sha256, 'Different end of transcript')
  return {origin:'browser', runtime:versions, policy_bytes:source.length, policy_sha256:meta.policy_sha256,
    replay:rejected?'matched rejection before first command':'complete',
    views, moves, rgb_sha256:meta.rgb_sha256, action_sha256:meta.action_sha256,
    trace_sha256:meta.trace_sha256, reported_task_success:meta.reported_task_success,
    error:rejected?'RangeError: '+errorText:null,
    limit:(rejected?'Only the accepted prefix and rejection type match. The rejected vector was not recorded. ':'')+
      'No physics, score or provenance verification.'}
}

const usage = 'node tools/five/wasm_receipt.mjs --fetch | [--python PATH] episode.zip'
async function main() {
  const {positionals,values} = parseArgs({allowPositionals:true,options:{
    python:{type:'string'},fetch:{type:'boolean'},help:{type:'boolean'}}})
  if (values.help) return console.log(usage)
  if (values.fetch) {
    check(!positionals.length && !values.python, usage)
    await assets(true)
    return console.log('Checked all seven pinned assets for Pyodide '+runtime)
  }
  check(positionals.length===1, usage)
  const receipt = readReceipt(positionals[0],values.python ?? 'python')
  const engine = await loadRuntime()
  try {
    console.log(JSON.stringify(replay(engine,receipt),null,2))
  } finally {
    engine.execute.destroy()
  }
}

try { await main() }
catch (error) {
  console.error('NOT VERIFIED:', error.message)
  process.exitCode = 1
}
