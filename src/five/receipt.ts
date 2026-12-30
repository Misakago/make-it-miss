import {strToU8,zlibSync,zipSync,type Zippable} from 'fflate'
import {source as controller} from './controllers'
import {editions,identify,firstTakes} from './edition'
import type {Meta,Example} from './model'
import {traceJSON} from './trace-json'

const W=1040,H=768,RGB=W*H*3,MOVE=57

async function sha(bytes:Uint8Array<ArrayBuffer>){
  const hash=await crypto.subtle.digest('SHA-256',bytes)
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
}

// PNG colour type 2. No canvas colour conversion, alpha or display effects.
const table=Uint32Array.from({length:256},(_,n)=>{
  for(let bit=0;bit<8;bit++)n=(n>>>1)^((n&1)?0xedb88320:0)
  return n
})
function png(rgb:Uint8Array){
  if(rgb.length!==RGB)throw Error('Expected a 1040 by 768 RGB frame')
  const rows=new Uint8Array(RGB+H)
  for(let y=0;y<H;y++)rows.set(rgb.subarray(y*W*3,(y+1)*W*3),1+y*(1+W*3))
  const data=zlibSync(rows,{level:3}),bytes=new Uint8Array(57+data.length)
  const view=new DataView(bytes.buffer)
  bytes.set([137,80,78,71,13,10,26,10])
  let k=8
  function chunk(tag:string,part:Uint8Array){
    view.setUint32(k,part.length)
    const start=k+4
    bytes.set(strToU8(tag),start)
    bytes.set(part,k+8)
    k+=8+part.length
    let crc=0xffffffff
    for(let i=start;i<k;i++)crc=table[(crc^bytes[i])&255]^(crc>>>8)
    view.setUint32(k,~crc)
    k+=4
  }
  const hdr=new Uint8Array(13),ihdr=new DataView(hdr.buffer)
  ihdr.setUint32(0,W)
  ihdr.setUint32(4,H)
  hdr.set([8,2],8)
  chunk('IHDR',hdr)
  chunk('IDAT',data)
  chunk('IEND',new Uint8Array())
  return bytes
}

function pack(actions:number[][]){
  const out=new Uint8Array(MOVE*actions.length),view=new DataView(out.buffer)
  actions.forEach((a,i)=>{
    if(a.length!==9||!a.every(Number.isFinite)||(a[1]!==0&&a[1]!==1))throw Error('Invalid motor command')
    out[i*MOVE]=a[1]
    for(let j=0;j<7;j++)view.setFloat64(i*MOVE+1+8*j,a[j+2],true)
  })
  return out
}

// Same framing as isolated.py. A photo taken at a movement boundary comes
// before the next command. Every accepted move advances the simulation clock.
async function webHashes(meta:Meta,frames:Uint8Array[],commands:Uint8Array<ArrayBuffer>){
  const bytes=new Uint8Array((RGB+9)*frames.length+(MOVE+1)*meta.actions.length)
  const view=new DataView(bytes.buffer)
  let k=0,photo=0
  function takeUntil(t:number){
    while(photo<frames.length&&meta.views[photo]<=t){
      bytes[k++]=83
      view.setUint32(k,H,true)
      view.setUint32(k+4,W,true)
      bytes.set(frames[photo++],k+8)
      k+=RGB+8
    }
  }
  meta.actions.forEach(([t],i)=>{
    takeUntil(t)
    bytes[k++]=77
    bytes.set(commands.subarray(i*MOVE,(i+1)*MOVE),k)
    k+=MOVE
  })
  takeUntil(Infinity)
  if(k!==bytes.length)throw Error('Incomplete timeline')
  const trace_sha256=await sha(bytes)
  // Reuse the allocation for the raw RGB digest.
  frames.forEach((rgb,i)=>bytes.set(rgb,RGB*i))
  return {trace_sha256,action_sha256:await sha(commands),rgb_sha256:await sha(bytes.subarray(0,RGB*frames.length))}
}

const protocol=`The numbered PNGs are the actual policy inputs, in order. Each is a
1040 by 768 RGB image with eight bits per channel. Image zero is the first
observation. No depth, object poses or presentation camera frames are included.

control.json lists photo times and motor commands relative to the start of
control. Each action gives its start time, arm, pad centre in world coordinates,
yaw, full finger gap, requested duration and roll. Arm 0 is the upper hand.
Arm 1 approaches from the rear. The table is at z = 0. Time is in seconds,
distances in metres and angles in radians.

actions.bin preserves the exact commands, including signed zero, without
timestamps. Each 57-byte record is a little-endian <B7d structure with one
arm byte and seven doubles in the order used by control.json.
rgb_sha256 covers the concatenated raw RGB pixels. action_sha256 covers
actions.bin. trace_sha256 covers the interleaved stream of S plus little-endian
uint32 height and width plus RGB, or M plus one command. S and M are ASCII.
The hashes check the recorded inputs and commands. They do not verify
physical success or authenticate the source of the archive.
`

const nativeNote=`Native MuJoCo development example

This trace illustrates the program. It is outside the registered draws.

`
const webNote=`Local browser run

This record contains the browser's own RGB camera images, commands and
simulation result. The control program ran in Pyodide. Rendering, image
processing and numerical libraries can differ from the native benchmark.
A native re-execution may therefore produce different command bytes and
fail the strict replay check. This run is outside the registered evaluation.
The optional challenge field records a change to the simulated environment.
"shell" matches the two speaker disks to their shells and "wide" widens
both push angles to ±60 degrees. "aim:a,b" sets the two push angles in
degrees, with zero pointing toward negative Y and positive angles toward
positive X. The policy receives none of these settings. Only accepted commands are exported.
An error before the first valid command can produce an empty actions.bin.

For a byte-for-byte check with the same Python and vision libraries as
the browser, see tools/five/WASM.md. Run the first command once if the
seven pinned dependencies are missing. The second command works offline.

node tools/five/wasm_receipt.mjs --fetch
node tools/five/wasm_receipt.mjs "episode.zip"

`

export async function downloadReceipt(meta:Meta,example:Example|undefined,frames:Uint8Array[]):Promise<void>{
  const {result,views,actions}=meta
  const id=identify(result.policy_sha256)
  const replay=meta.source_row_sha256
  const source=strToU8(controller(id)),path=replay?firstTakes:editions[id].examples
  if(await sha(source)!==result.policy_sha256)throw Error('The selected recording uses a different policy')
  if(!!example===!!meta.local||result.views!==views.length||result.moves!==actions.length||
    (example?.images.length??frames.length)!==views.length||!views.length||views.length>64||actions.length>96)
    throw Error('Incomplete recording')
  const commands=pack(actions)
  const note=replay?`First shifted trial, index 0, fresh native reconstruction.
Original row SHA-256: ${replay}
Differences from that row: ${example?.differences?.join(', ')||'none'}.
The original result remains authoritative. Check the archived record at
https://make-it-miss.togetherconsider.workers.dev/five/?v=3&results=1&cell=${result.task}-ood&trial=1

`:example?nativeNote:webNote
  const instructions=`Draw ${id} · ${editions[id].bytes} bytes

${note}To check this ZIP, use a checkout of https://github.com/Misakago/make-it-miss
(v3.0.0 or later) and the pinned environment in five/requirements.txt.
Run from the repository root, supplying the original ZIP path.

python -B tools/five/receipt.py "episode.zip"

The checker compares the bundled program with a registered source and
runs that local code on the stored RGB frames without a simulator. It checks
commands and digests, including the specific pre-motion rejection in the
4,405-byte shell experiment. It cannot verify the physical outcome.

`
  const files:Zippable={'README.txt':strToU8(instructions+protocol),
    'policy.py':source,'actions.bin':commands}
  const images=[]
  for(let i=0;i<views.length;i++){
    const name='rgb-'+String(i).padStart(2,'0')+'.png'
    let bytes:Uint8Array<ArrayBuffer>
    if(example){
      const entry=example.images[i]
      if(!/^[\w-]+\.png$/.test(entry.file))throw Error('Invalid camera filename')
      const response=await fetch(path+entry.file,{cache:'no-cache'})
      if(!response.ok)throw Error('Camera image HTTP '+response.status)
      bytes=new Uint8Array(await response.arrayBuffer())
    }else{
      bytes=png(frames[i])
    }
    const hash=await sha(bytes)
    if(example&&hash!==example.images[i].sha256)throw Error('Camera digest mismatch for '+name)
    files[name]=bytes
    images.push({file:name,sha256:hash})
  }
  const record=example?result:{...result,origin:'browser',...await webHashes(meta,frames,commands)}
  if(example&&(!('action_sha256' in result)||result.action_sha256!==await sha(commands)))
    throw Error('Motor command digest mismatch')
  const control={
    origin:replay?'native-reconstruction':example?'native-development':'browser',
    ...(replay?{source_row_sha256:replay,index:0,differences:example?.differences}:{}),
    frames_s:views,images,
    action_fields:['time_s','arm','x_m','y_m','z_m','yaw_rad','gap_m','duration_s','roll_rad'],
    actions,
  }
  files['record.json']=strToU8(traceJSON(record)+'\n')
  files['control.json']=strToU8(traceJSON(control)+'\n')
  // The PNGs are already deflated. Avoid a second compression pass.
  const archive=zipSync(files,{level:0})
  const link=document.createElement('a')
  link.download=[id===1?'five':'five-v'+id,result.task,result.shifted?'ood':'standard',...(result.challenge?[result.challenge.replace(/[:,]/g,'_')]:[]),result.seed].join('-')+'.zip'
  link.href=URL.createObjectURL(new Blob([archive],{type:'application/zip'}))
  document.body.append(link)
  try{link.click()}finally{
    link.remove()
    setTimeout(()=>URL.revokeObjectURL(link.href),60_000)
  }
}
