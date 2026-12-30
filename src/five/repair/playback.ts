import {icon} from '../../ui/icons'
import {d} from '../details'
import {t} from '../words'
import {$,button,isDark,label,listen,setText} from '../ui'
import {createPlayer,type Player} from '../replay5/player'
import {loadPair,modes,type Evidence} from './evidence'
import type {Replay} from '../replay5/format'
import {r} from './words'

type Jump='split'|'end'|'play'

export function playback(e:Evidence,signal:AbortSignal){
  return comparisonPlayer(e,signal,()=>loadPair(e,signal),r('final'))
}

type Pair={split_s:number,labels?:[string,string],overview?:boolean}&Record<'before'|'after',{result:{ok:boolean}}>

export function comparisonPlayer(e:Pair,signal:AbortSignal,load:()=>Promise<Replay[]>,note:string){
  const players:Player[]=[]
  let request:Promise<void>|undefined
  let raf=0,stamp=0,time=e.split_s,playing=false,shown=false
  let duration=0,jump:Jump='split'
  let frameAt:((seconds:number)=>number)[]=[]
  const host=$('repairPlayback')

  function pause(){
    if(!playing)return
    playing=false
    cancelAnimationFrame(raf)
    label('repairPlay','Play',t('play'))
  }
  function dispose(){
    pause()
    for(const p of players)p.dispose(true)
    players.length=0
    frameAt=[]
  }
  signal.addEventListener('abort',dispose,{once:true})

  function seek(seconds:number){
    const zoom=e.overview?duration-1.2:e.split_s
    const close=seconds>=zoom
    const switchCamera=(close!==(time>=zoom))
    time=Math.max(0,Math.min(duration,seconds))
    players.forEach((p,i)=>{
      if(switchCamera||p.state().camera==='main')p.setCamera(close?
        {eye:[0,-.27,.338],target:[0,-.078,.012],fov:34}:'top')
      if(p.frame!==frameAt[i](time))p.seek(time)
      const mode=modes[i]
      const result=e[mode].result
      const el=$('repairResult'+i)
      const done=time>=p.duration
      el.className=done?(result.ok?'rpPass':'rpFail'):''
      setText(el.id,done?t(result.ok?'pass':'fail'):Math.min(p.duration,time).toFixed(2)+' s')
    })
    const slider=$<HTMLInputElement>('repairRange')
    slider.value=String(time)
    slider.setAttribute('aria-valuetext',time.toFixed(2)+' s')
    setText('repairTime',time.toFixed(2)+' / '+duration.toFixed(2)+' s')
  }
  function advance(now:number){
    if(!playing)return
    const rate=Number($<HTMLSelectElement>('repairSpeed').value)
    seek(time+Math.max(0,now-stamp)*.001*rate)
    stamp=now
    if(time>=duration)pause()
    else raf=requestAnimationFrame(advance)
  }
  function play(){
    if(playing||document.hidden)return
    if(time>=duration)seek(e.split_s)
    playing=true
    label('repairPlay','Pause',t('pause'))
    stamp=performance.now()
    raf=requestAnimationFrame(advance)
  }

  async function setup(){
    host.innerHTML=`<p role="status">${d('loading')}</p><md-linear-progress indeterminate></md-linear-progress>`
    let verified=false
    try{
      const traces=await load()
      signal.throwIfAborted()
      verified=true
      host.innerHTML=`
        <div class="rpGrid">${modes.map((mode,i)=>{
          const caption=e.labels?.[i]??r(mode==='before'?'original':'revised')
          return `<figure>
            <figcaption>${caption}<span id="repairResult${i}"></span></figcaption>
            <canvas id="repairScreen${i}" aria-label="${caption} · ${t('shoves')}"></canvas>
          </figure>`
        }).join('')}</div>
        <div class="rpControl">
          ${button('repairPlay','Play',t('play'))}
          <input id="repairRange" type="range" min="0" step=".01" aria-label="${t('progress')}">
          <output id="repairTime" aria-live="off"></output>
          <select id="repairSpeed" aria-label="${t('speed')}"><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option></select>
        </div>
        <div class="rpJumps">
          ${button('repairStart','RotateCcw',t('play')+' · 0 s')}
          <md-text-button id="repairSplit">${r('split')}</md-text-button>
          <md-text-button id="repairEnd">${r('outcome')}</md-text-button>
        </div>
        <p class="rpNote">${note}</p>`
      frameAt=traces.map(trace=>trace.index)
      for(const [i,trace] of traces.entries()){
        const player=createPlayer($<HTMLCanvasElement>('repairScreen'+i),{dark:isDark()})
        players.push(player)
        player.live(trace,true)
      }
      duration=Math.max(...players.map(p=>p.duration))
      const slider=$<HTMLInputElement>('repairRange')
      slider.max=duration.toFixed(2)
      slider.oninput=()=>{pause();seek(slider.valueAsNumber)}
      listen('repairPlay',()=>playing?pause():play())
      listen('repairStart',()=>{pause();seek(0);play()})
      listen('repairSplit',()=>{pause();seek(e.split_s)})
      listen('repairEnd',()=>{pause();seek(duration)})
      document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()},{signal})
      window.addEventListener('appearancechange',()=>{for(const p of players)p.setDark(isDark())},{signal})
    }catch{
      if(signal.aborted)return
      dispose()
      host.innerHTML=`<p role="alert">${verified?d('noGL'):r('unavailable')}</p>`
    }
  }

  return {
    hide(){shown=false;pause()},
    async open(target:Jump){
      shown=true
      jump=target
      request??=setup()
      await request
      if(signal.aborted||!shown||!players.length)return
      pause()
      for(const player of players)player.resize()
      seek(jump==='end'?duration:e.split_s)
      if(jump==='play')play()
    },
  }
}
