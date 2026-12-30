import {strFromU8, strToU8, deflateSync, inflateSync} from 'fflate'
import {parsePolicy} from '../policy'
import type {Vec2} from '../contract'
import type {Experiment} from './experiment'
import {isDisturbance,type Intervention,type Scenario} from './track'

const int=(n:number,low:number,high:number)=>Number.isInteger(n) && n>=low && n<=high
const only=(obj:object, fields:string[])=>Object.keys(obj).every(key=>fields.includes(key))
function point(v:Vec2, xmin:number,xmax:number,ymin:number,ymax:number) {
  return Array.isArray(v) && v.length===2 && v.every(Number.isFinite) && v[0]>=xmin && v[0]<=xmax && v[1]>=ymin && v[1]<=ymax
}
function checkEvent(e:Intervention){
  if (!e || !int(e.tick,1,3200)) return false
  return ((e.kind==='reverse'||isDisturbance(e)) && only(e,['tick','kind'])) ||
    (e.kind==='barrier'&&only(e,['tick','kind','up'])&&typeof e.up==='boolean') ||
    (e.kind==='speed'&&only(e,['tick','kind','speed'])&&Number.isFinite(e.speed)&&e.speed>=0&&e.speed<=.65)
}

export function validScene(s:Scenario) {
  if (!s || !int(s.seed,0,4294967295) || !['line','wave','bend','draw','still'].includes(s.track)) return false
  if (!only(s,['seed','track','speed','phase','direction','sketch','center','stands','events','twin'])) return false
  if (s.twin!==undefined && typeof s.twin!=='boolean') return false
  if (!Number.isFinite(s.speed)||s.speed<0||s.speed>.65||Math.abs(s.phase)>7||!Number.isFinite(s.phase)||![1,-1].includes(s.direction)) return false
  if (!point(s.center,.45,.47,-.03,.03)|| !Array.isArray(s.stands)||s.stands.length!==2||!s.stands.every(v=>point(v,-.001,.012,-.015,.015))) return false
  if (s.track==='draw'&&!s.sketch) return false
  if (s.sketch!==undefined) {
    const k=s.sketch
    if (!Array.isArray(k)||k.length!==9||!k.every(n=>int(n,-44,44))) return false
    if (k.some((n,i)=>Math.abs(n-(k[i-1]??n))>22 || Math.abs(n*2-(k[i-1]??n)-(k[i+1]??n))>23)) return false
  }
  return Array.isArray(s.events)&&s.events.length<=160&&
    s.events.every((e,i)=>checkEvent(e)&& (!i||s.events[i-1].tick<=e.tick))&&
    s.events.filter(isDisturbance).length<=1
}

export function pack(spec:Experiment):string {
  if (!validScene(spec.scenario)) throw Error('This trial has too many changes to share. Try a shorter run.')
  // An explicit allowlist keeps raw task text, transient UI state and credentials out.
  const {seed,track,speed,phase,direction,sketch,center,stands,events,twin}=spec.scenario
  const data=JSON.stringify([1,{seed,track,speed,phase,direction,sketch,center,stands,events,twin},parsePolicy(spec.policy)])
  if (data.length>14000) throw Error('Trial too large to share.')
  return '#m1.'+btoa(String.fromCharCode(...deflateSync(strToU8(data)))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
}

export function unpack(fragment:string):Experiment {
  if (!/^#m1\.[\w-]{4,12000}$/.test(fragment)) throw Error('Invalid challenge link')
  const bytes=Uint8Array.from(atob(fragment.slice(4).replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
  const text=strFromU8(inflateSync(bytes,{out:new Uint8Array(15_000)}))
  if(text.length>14000) throw Error('Trial too large to share.')
  const parsed=JSON.parse(text)
  if(!Array.isArray(parsed)||parsed.length!==3) throw Error('Invalid trial format')
  const [version,scenario,data]=parsed
  if (version!==1||!validScene(scenario)) throw Error('Invalid trial inputs')
  return {scenario,policy:parsePolicy(data)}
}
