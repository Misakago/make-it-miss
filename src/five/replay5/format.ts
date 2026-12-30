import {gunzipSync} from 'fflate'

export type XYZ=[number,number,number]
export interface Geom {
  body:number
  name:string
  type:'box'|'plane'|'cylinder'|'capsule'|'sphere'|'ellipsoid'
  size:XYZ
  pos:XYZ
  mat:number[]
  rgba:[number,number,number,number]
}
export interface Header {
  bodies:string[]
  geoms:Geom[]
  frames:number
  timestep:number
  mujoco:string
  frames_sha256:string
  meta:Record<string,unknown>
}
export type Source=string|URL|ArrayBuffer|Uint8Array
export interface Trace {header:Header; values:Float64Array; stride:number}
const check=(ok:unknown)=>{if(!ok)throw Error('Invalid MuJoCo replay')}
async function digest(bytes:Uint8Array<ArrayBuffer>){
  const sum=await crypto.subtle.digest('SHA-256',bytes)
  return Array.from(new Uint8Array(sum),x=>x.toString(16).padStart(2,'0')).join('')
}
const vector=(x:number[],n:number)=>Array.isArray(x)&&x.length===n&&x.every(Number.isFinite)

/** Check the complete file against an external digest when supplied, then
 * verify the lossless stream even if its sender supplied no file digest. */
export async function readReplay(source:Source,sha256?:string,signal?:AbortSignal){
  let bytes:Uint8Array<ArrayBuffer>
  if(source instanceof Uint8Array)bytes=source.slice()
  else if(source instanceof ArrayBuffer)bytes=new Uint8Array(source)
  else{
    const response=await fetch(source,{signal})
    if(!response.ok)throw Error('Replay HTTP '+response.status)
    bytes=new Uint8Array(await response.arrayBuffer())
  }
  if(sha256&&await digest(bytes)!==sha256)throw Error('Replay file digest mismatch')
  check(bytes.length>=18&&bytes.length<=96*1024*1024)
  check(new DataView(bytes.buffer,bytes.byteOffset,bytes.length).getUint32(bytes.length-4,true)<128*1024*1024)
  const buffer=gunzipSync(bytes)
  const view=new DataView(buffer.buffer,buffer.byteOffset,buffer.length)
  check(view.getUint32(0)===0x52355631) // R5V1
  const start=view.getUint32(4,true)+8
  check(start%8===0&&start<buffer.length&&start<2e6)
  const header:Header=JSON.parse(new TextDecoder().decode(buffer.subarray(8,start)))
  const {bodies,geoms,frames}=header
  check(Array.isArray(bodies)&&bodies.length>0&&bodies.length<2048&&bodies.every(x=>typeof x==='string'))
  check(Number.isSafeInteger(frames)&&frames>0&&frames<=1e6)
  check(Array.isArray(geoms)&&geoms.length<4096)
  for(const g of geoms)check(Number.isInteger(g.body)&&g.body>=0&&g.body<bodies.length&&
    typeof g.name==='string'&&['box','plane','sphere','capsule','cylinder','ellipsoid'].includes(g.type)&&
    vector(g.size,3)&&vector(g.pos,3)&&vector(g.mat,9)&&vector(g.rgba,4))
  const stride=1+12*bodies.length
  const data=buffer.subarray(start)
  check(data.byteLength===frames*stride*8)
  if(await digest(data)!==header.frames_sha256)throw Error('Frame digest mismatch')
  const values=new Float64Array(data.buffer,data.byteOffset,frames*stride)
  check(values.every(Number.isFinite))
  const recording=timeline({header,values,stride})
  for(let i=1;i<frames;i++)check(recording.time(i)>recording.time(i-1))
  return recording
}

/** The local simulator can append batches without rehashing or scanning
 * earlier frames. Imported archives always go through readReplay instead. */
export function timeline({header,values,stride}:Trace){
  const frames=header.frames
  check(Number.isSafeInteger(frames)&&frames>0&&stride===1+12*header.bodies.length)
  check(values.length>=frames*stride&&values instanceof Float64Array)
  const time=(i:number)=>values[i*stride]-values[0]
  check(Number.isFinite(time(frames-1))&&time(frames-1)>=0)
  function index(t:number){
    let lo=0,hi=frames
    while(lo+1<hi){
      const mid=(lo+hi)>>1
      if(time(mid)<=t+1e-10)lo=mid
      else hi=mid
    }
    return lo
  }
  return {header,values,stride,time,index,duration:time(frames-1)}
}
export type Replay=Awaited<ReturnType<typeof readReplay>>
