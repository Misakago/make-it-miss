import {readReplay} from '../replay5/format'
import {dataOf,type Result} from '../model'
import registration from '../../../five/registration.json'

export const base='/five/repair/'
export const modes=['before','after'] as const
export type Mode=typeof modes[number]
export type XY=[number,number]
interface Detection {
  contours:XY[][]
  selected:number
  glyph:string
  grasp_px:XY
}
type RunResult=Result & {score:{error_mm:number[]}}
interface RecordInfo {
  sha256:string
  frames_sha256:string
  frames:number
  images:{file:string,t:number,sha256:string,rgb_sha256:string}[]
  result:RunResult
  forces:[number,string,...number[]][]
  policy_bytes:number
}
export type Evidence=Record<Mode,RecordInfo> & {
  source:RunResult & {index:number,row_sha256:string}
  cell:string
  summary_sha256:string
  first_different_action:number
  split_s:number
  diff:string
  vision:{image:number,before:Detection,after:Detection}
}

const summary='dcc1daeb9a0fe89d8f7c194956998007db8d044a434e769a9b2d7a0c9540a6ad'
const manifest='9967549f7c8a1fb80984978ceffd112c0e5b7546f81a661c49b9ec6d0d45fe79'
const check=(value:unknown)=>{if(!value)throw Error('Repair evidence mismatch')}
const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b)

async function verified(name:string,sha:string,signal:AbortSignal){
  const res=await fetch(base+name,{signal})
  if(!res.ok)throw Error('Repair data HTTP '+res.status)
  const bytes=await res.arrayBuffer()
  const hash=await crypto.subtle.digest('SHA-256',bytes)
  check(Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('')===sha)
  signal.throwIfAborted()
  return bytes
}

export async function loadEvidence(signal:AbortSignal){
  const bytes=await verified('comparison.json',manifest,signal)
  const evidence:Evidence=JSON.parse(new TextDecoder().decode(bytes))
  const {before,after,source,vision,split_s}=evidence
  check(evidence.summary_sha256===summary&&source.policy_sha256===registration.primary.files['policy.py'])
  check(!source.ok&&after.result.ok&&after.result.seed===source.seed&&source.policy_sha256!==after.result.policy_sha256)
  for(const [key,value] of Object.entries(before.result))check(equal(value,source[key as keyof Result]))
  check(equal(before.forces,after.forces)&&before.forces.length===8)
  check(equal(before.result.score.pushes,after.result.score.pushes))
  for(let i=0;i<=vision.image;i++){
    const a=before.images[i],b=after.images[i]
    check(a.t===b.t&&a.rgb_sha256===b.rgb_sha256&&a.sha256===b.sha256)
  }
  const entry=before.images[vision.image]
  check(entry.t===split_s)
  const rgb=await verified(entry.file,entry.sha256,signal)
  const url=URL.createObjectURL(new Blob([rgb],{type:'image/png'}))
  signal.addEventListener('abort',()=>URL.revokeObjectURL(url),{once:true})
  return {evidence,url}
}

export async function loadPair(e:Evidence,signal:AbortSignal){
  const pair=await Promise.all(modes.map(async mode=>{
    const entry=e[mode]
    const trace=await readReplay(base+mode+'.r5z',entry.sha256,signal)
    const {header}=trace
    const meta=dataOf(header)
    check(header.meta.experiment==='post-test-repair'&&header.meta.condition===mode)
    check(entry.frames_sha256===header.frames_sha256&&entry.frames===header.frames)
    check(equal(entry.result,meta.result)&&equal(meta.views,entry.images.map(x=>x.t)))
    return trace
  }))
  const [first,second]=pair.map(p=>dataOf(p.header).actions)
  const i=first.findIndex((row,k)=>row.some((v,j)=>!Object.is(v,second[k]?.[j])))
  check(i===e.first_different_action&&first[i][0]===e.split_s&&second[i][0]===e.split_s)
  signal.throwIfAborted()
  return pair
}
