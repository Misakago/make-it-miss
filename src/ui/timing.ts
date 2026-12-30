import type { Frame } from '../contract'
import { t } from '../i18n'
import { time,mm } from './ui'

function release(frames:Frame[]){
  const last=frames.at(-1)
  return frames.flatMap(f=>f.events).findLast(e=>e.type==='release'&&e.step===last?.step)?.t
}

/** Both positions use the same time axis. Never show a synthetic release. */
export function timing(before:Frame[],after:Frame[]){
  const prior=release(before),next=release(after)
  if(next===undefined)return ''
  const shift=prior===undefined?0:Math.round((next-prior)*1000)
  const max=Math.max(prior??0,next)+.18
  const min=Math.max(0,Math.min(prior??next,next)-.18)
  const events=[[t('Before'),prior,before.at(-1)?.result],[t('After'),next,after.at(-1)?.result]] as const
  return `<div class="timing"><div class="space"><h3>${t('Release timing')}</h3>
    <b>${shift?t(shift<0?'{ms} ms earlier':'{ms} ms later',{ms:Math.abs(shift)}):''}</b></div>
    ${events.map(([name,at,result])=>`<div class="timing-row">
      <span>${name}</span><div class="timing-track">${at===undefined?'':`<i style="left:${100*(at-min)/(max-min)}%"></i>`}</div>
      <span class="mono">${at===undefined?t('No release'):time(at)}</span>
      <span class="mono" title="${t('Rim error')}">${mm(result?.error)}</span></div>`).join('')}
  </div>`
}

export function sensorPanel(){
  return `<div class="sensors"><div class="space"><h3>${t('Live sensors')}</h3><span class="tag">100 Hz</span></div>
  <dl><div><dt>${t('Cup velocity')}</dt><dd id="sense-cup">—</dd></div>
  <div><dt>${t('Ball height')}</dt><dd id="sense-ball">—</dd></div>
  <div><dt>${t('Clock')}</dt><dd id="sense-clock">—</dd></div></dl></div>`
}
export function sensors(f?:Frame){
  const clock=document.getElementById('sense-clock')
  if (!clock || !f)return
  const o=f.observation
  const velocity=o?Math.hypot(o.vx,o.vy):undefined
  const s=velocity===undefined?'—':velocity.toFixed(2)+' m/s'
  const h=mm(o?.ballZ)
  const set=(element:HTMLElement|null,value:string)=>{ if(element&&element.textContent!==value)element.textContent=value }
  set(clock,time(f.t))
  set(document.getElementById('sense-ball'),h)
  set(document.getElementById('sense-cup'),s)
}
