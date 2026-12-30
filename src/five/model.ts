import type {Key} from './words'
import type {Header} from './replay5/format'
export const tasks=['shoves','cube','pens','earbuds','letters'] as const
export type Task=typeof tasks[number]
export const hints:Record<Task,Key>={shoves:'shovesHint',cube:'cubeHint',pens:'pensHint',earbuds:'earbudsHint',letters:'lettersHint'}
export const repo='https://github.com/Misakago/make-it-miss'
export const frozen=repo+'/tree/five-prereg-1/five'
export const defaultTask:Task='shoves'
export const path='/five/examples/'
export const request=new URLSearchParams(location.search)
export const first=tasks.find(x=>x===request.get('task'))??defaultTask
export const startShifted=request.get('mode')!=='standard'
export const seedFromUrl=()=>{
  const s=request.get('seed')
  return s&&/^\d{1,16}$/.test(s)&&Number.isSafeInteger(Number(s))?Number(s):null
}
export const newSeed=()=>crypto.getRandomValues(new Uint32Array(1))[0]
export type Push=[string,number,number,number,number]
export interface Result {
  task:Task
  shifted:boolean
  seed:number
  error:string|null
  seconds:number
  views:number
  moves:number
  ok:boolean
  score:{pushes?:Push[],face_deg?:number,seatMm?:number,error_mm?:number[],lifted?:string}
  penetration_mm:number
  policy_sha256:string
  camera_backend?:'webgl2'|'software'
}
export type Meta={result:Result,actions:number[][],views:number[],local?:boolean,development?:boolean}
export const dataOf=(header:Header)=>header.meta as Meta
export type Example={sha256:string,frames:number,duration:number,images:{file:string,sha256:string}[]}
export type Manifest=Record<string,Example>
export const mmss=(time:number)=>Math.floor(time/60)+':'+String(Math.floor(time%60)).padStart(2,'0')
export const rounded=(n:number,k=1)=>String(Number(n.toFixed(k)))
