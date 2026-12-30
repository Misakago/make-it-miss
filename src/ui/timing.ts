import type { Frame } from '../contract'
import { comparedDrop } from '../lab/experiment'
import { t } from '../i18n'
import { time,mm } from './ui'

/** Both positions use the same time axis. Never show a synthetic release. */
export function timing(before:Frame[],after:Frame[],fixedWait=false){
  const pair=comparedDrop(before,after)
  const prior=pair.prior.at,next=pair.next.at
  if(next===undefined)return ''
  const shift=prior===undefined?0:Math.round((next-prior)*1000)
  const max=Math.max(prior??0,next)+.18
  const min=Math.max(0,Math.min(prior??next,next)-.18)
  const events=[[t(fixedWait?'Fixed +140 ms':'Before'),pair.prior],[t(fixedWait?'Fitted':'After'),pair.next]] as const
  const ball=after.at(-1)?.step ? ' · '+t(pair.next.ball==='red'?'red ball':'orange ball') : ''
  const difference=fixedWait?(shift<0?'Fitted {ms} ms earlier':'Fitted {ms} ms later'):(shift<0?'{ms} ms earlier':'{ms} ms later')
  const distance=(error?:number)=>fixedWait&&error!=null&&error<.001?(error*1000).toFixed(2)+' mm':mm(error)
  return `<div class="timing${fixedWait?' wait-timing':''}"><div class="space"><h3>${fixedWait?t('Red ball'):t('Release timing')+ball}</h3>
    <b>${shift?t(difference,{ms:Math.abs(shift)}):fixedWait&&prior!==undefined?t('Same time'):''}</b></div>
    ${fixedWait?`<div class="timing-head"><span>${t('Release')}</span><span>${t('Rim error')}</span></div>`:''}
    ${events.map(([name,{at,error}])=>`<div class="timing-row">
      <span>${name}</span><div class="timing-track">${at===undefined?'':`<i style="left:${100*(at-min)/(max-min)}%"></i>`}</div>
      <span class="mono">${at===undefined?t('No release'):time(at)}</span>
      <span class="mono" title="${t('Rim error')}">${distance(error)}</span></div>`).join('')}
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
