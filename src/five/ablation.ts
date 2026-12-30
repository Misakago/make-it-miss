import './ablation.css'
import {createPlayer,type Player} from './replay5/player'
import {readReplay} from './replay5/format'
import {dataOf,mmss} from './model'
import {isDark} from './ui'
import {t} from './words'
import {d} from './details'
import {icon} from '../ui/icons'
import registration from '../../five/registration.json'

const path='/five/camera/'
const manifestHash='fc34a4e8c5bb8cda45f933a101ade57009a2dfd24ff64559a95ab0c90082efb5'
const modes=['native','frozen'] as const

async function recordings(signal:AbortSignal){
  const response=await fetch(path+'comparison.json',{signal})
  if(!response.ok)throw Error('Missing camera comparison')
  const bytes=await response.arrayBuffer()
  const digest=await crypto.subtle.digest('SHA-256',bytes)
  if(Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')!==manifestHash)
    throw Error('Camera comparison digest mismatch')
  const file=JSON.parse(new TextDecoder().decode(bytes))
  const tracks=await Promise.all(modes.map(async mode=>{
    const entry=file[mode]
    const trace=await readReplay(path+mode+'.r5z',entry.sha256,signal)
    const {header}=trace,meta=dataOf(header)
    if(header.meta.condition!==mode||header.meta.experiment!=='camera-follow-up'||
       entry.source_index!==0||entry.changed_on_replay.length||meta.result.seed!==file.native.seed||
       meta.result.policy_sha256!==registration.primary.files['policy.py']||
       meta.result.task!=='shoves'||!meta.result.shifted||entry.frames_sha256!==header.frames_sha256||
       JSON.stringify(meta.result)!==JSON.stringify(entry.result))
      throw Error('Unexpected camera trial')
    return trace
  }))
  const first=tracks[0].header.meta.opening_sha256
  if(typeof first!=='string'||!/^[0-9a-f]{64}$/.test(first)||first!==tracks[1].header.meta.opening_sha256)
    throw Error('Opening photographs differ')
  return tracks
}

export async function mountComparison(root:HTMLElement,signal:AbortSignal){
  const tracks=await recordings(signal)
  signal.throwIfAborted()
  const meta=tracks.map(r=>dataOf(r.header))
  const duration=Math.max(...tracks.map(r=>r.duration))
  const split=meta[0].actions.find((row,i)=>row.some((n,j)=>!Object.is(n,meta[1].actions[i]?.[j])))
  if(!split)throw Error('Missing camera comparison point')
  root.innerHTML=`
    <p>${d('cameraLead')}</p>
    <div class="duo">${meta.map(({result},i)=>`
      <figure>
        <figcaption id="condition-${i}">${d(i?'staticView':'freshViews')}</figcaption>
        <canvas role="img" aria-labelledby="condition-${i}" aria-describedby="outcome-${i}"></canvas>
        <div id="outcome-${i}" class="outcome">
          <b class="${result.ok?'solved':'missed'}">${icon(result.ok?'CircleCheck':'CircleX')}${t(result.ok?'pass':'fail')}</b>
          <small hidden></small>
          <span>${result.views} ${d('reads')} · ${result.moves} ${t('actions')}</span>
        </div>
      </figure>`).join('')}</div>
    <div class="pairTransport">
      <button id="cameraToggle"></button>
      <input type="range" min="0" max="${duration.toFixed(2)}" step=".01" aria-label="${t('progress')}">
      <span class="pairTime"></span>
      <button id="cameraSpeed"></button>
    </div>
    <p class="cameraDetail"><button id="cameraSplit">${icon('Play')}${split[0].toFixed(2)} s · ${d('cameraSplit')}</button> ${d('cameraDiverge')}</p>
    <p class="note">${d('cameraRun')} · ${t('seed')} ${meta[0].result.seed}</p>`
  const players:Player[]=[]
  const transport=root.querySelector<HTMLElement>('.pairTransport')!
  const jump=root.querySelector<HTMLButtonElement>('#cameraSplit')!
  const canvases=root.querySelectorAll('canvas')
  let raf=0
  const dispose=()=>{
    cancelAnimationFrame(raf)
    for(const p of players)p.dispose(true)
    players.length=0
  }
  signal.addEventListener('abort',dispose,{once:true})
  try{
    for(const [i,canvas] of canvases.entries()){
      const p=createPlayer(canvas,{dark:isDark()})
      players.push(p)
      // live() installs an already verified trace at the final sampled pose.
      p.live(tracks[i],true)
      p.setCamera('top')
    }
  }catch(e){
    console.warn(e)
    dispose()
    for(const canvas of canvases)canvas.hidden=true
    jump.hidden=true
    transport.textContent=d('noGL')
    transport.setAttribute('role','status')
    return
  }

  const toggle=root.querySelector<HTMLButtonElement>('#cameraToggle')!
  const speed=root.querySelector<HTMLButtonElement>('#cameraSpeed')!
  const scrub=root.querySelector<HTMLInputElement>('input')!
  const clock=root.querySelector<HTMLElement>('.pairTime')!
  const captions=Array.from(root.querySelectorAll('.outcome'),el=>({
    status:el.querySelector('b')!,time:el.querySelector('small')!,counts:el.querySelector('span')!
  }))
  let now=duration,stamp=0,rate=2
  function controls(){
    const name=raf?t('pause'):now===duration?d('compareReplay'):t('play')
    if(toggle.title!==name){
      toggle.title=name
      toggle.innerHTML=icon(raf?'Pause':'Play')+'<span>'+name+'</span>'
    }
    speed.textContent=rate+'×'
    speed.setAttribute('aria-label',t('speed')+' '+rate+'×')
  }
  function show(time:number){
    now=Math.min(time,duration)
    for(const [i,p] of players.entries()){
      // One clock in simulated seconds. The shorter trace holds its final pose.
      if(p.frame!==tracks[i].index(now))p.seek(now)
      const {status,time:elapsed,counts}=captions[i]
      const running=now<p.duration
      if(status.hidden!==running){status.hidden=running;elapsed.hidden=!running}
      if(running){
        const text=mmss(now)+' / '+mmss(Math.round(p.duration))
        if(elapsed.textContent!==text)elapsed.textContent=text
      }
      const reads=meta[i].views.findLastIndex(t=>t<=now)+1
      const moves=meta[i].actions.findLastIndex(([t])=>t<=now)+1
      const text=reads+' '+d('reads')+' · '+moves+' '+t('actions')
      if(counts.textContent!==text)counts.textContent=text
    }
    scrub.value=now.toFixed(2)
    clock.textContent=mmss(now)+' / '+mmss(duration)
    scrub.setAttribute('aria-valuetext',clock.textContent)
  }
  function pause(){
    cancelAnimationFrame(raf)
    raf=0
    controls()
  }
  function frame(time:number){
    show(now+Math.max(0,time-stamp)*rate/1000)
    stamp=time
    if(now===duration)pause()
    else raf=requestAnimationFrame(frame)
  }
  function play(from:number){
    cancelAnimationFrame(raf)
    show(from)
    stamp=performance.now()
    raf=requestAnimationFrame(frame)
    controls()
  }
  toggle.onclick=()=>raf?pause():play(now===duration?0:now)
  jump.onclick=()=>play(split[0])
  speed.onclick=()=>{rate=rate===4?1:rate*2;controls()}
  scrub.oninput=()=>{show(scrub.valueAsNumber);pause()}
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()},{signal})
  window.addEventListener('appearancechange',()=>players.forEach(p=>p.setDark(isDark())),{signal})
  show(duration)
  controls()
}
