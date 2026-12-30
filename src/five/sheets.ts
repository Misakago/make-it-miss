import {source} from './controllers'
import {editions,identify,firstTakes,firstHref,reelHref,type Edition} from './edition'
import repair from '../../five/history/02_rescan.py?raw'
import {createPlayer,type Player} from './replay5/player'
import {icon} from '../ui/icons'
import {d} from './details'
import {t,lang,languages} from './words'
import {$,listen,esc,outside,isDark,reduce,busy,setText} from './ui'
import type {LocalLab} from './session'
import {repo,path,newSeed,dataOf,type Example,type Meta,type Manifest} from './model'

const docs=repo+'/tree/main/five'

export function showSheet(title:string,name:string,html:string,onClose?:()=>void){
  const sheet=$<HTMLDialogElement>('sheet')
  sheet.className=name
  $('sheetTitle').textContent=title
  $('contents').innerHTML=html
  $('contents').scrollTop=0
  sheet.addEventListener('close',()=>{
    onClose?.()
    $('contents').replaceChildren()
  },{once:true})
  sheet.showModal()
}
export function showSeed(value:number,choose:(seed:number)=>void){
  showSheet(d('seedTitle'),'seedSheet',`
    <p>${d('seedHelp')}</p>
    <form id="seedForm">
      <md-outlined-text-field id="seedInput" label="${t('seed')}" type="text" inputmode="numeric" maxlength="16" value="${value}" required></md-outlined-text-field>
      <div class="sheetActions">
        <md-text-button type="button" id="shuffleSeed">${icon('Shuffle','icon')}${d('another')}</md-text-button>
        <md-filled-button type="submit">${d('launch')}</md-filled-button>
      </div>
      <p class="note">${t('transfer')}</p>
    </form>`)
  const input=$<HTMLElement&{value:string,error:boolean,errorText:string}>('seedInput')
  input.oninput=()=>{input.error=false}
  listen('shuffleSeed',()=>{input.value=String(newSeed());input.error=false})
  $('seedForm').onsubmit=e=>{
    e.preventDefault()
    const s=input.value.trim()
    if(!/^\d{1,16}$/.test(s)||!Number.isSafeInteger(Number(s))){
      input.errorText=d('seedError');input.error=true;input.focus()
      return
    }
    $<HTMLDialogElement>('sheet').close()
    choose(Number(s))
  }
}
export function showCode(id:Edition=1){
  const policy=source(id),entry=editions[id]
  const frozen=repo+'/blob/'+entry.tag+entry.project
  showSheet('policy.py · '+entry.bytes+' B','programSheet',`
    <p>${d('basics')}</p>
    <p>${d('counted').replace('4,050',entry.bytes)}</p>
    <div class="sheetActions">${outside(frozen+'/policy.py','GitHub')}<a id="download" download="policy.py">${icon('Download')}${d('download')}</a></div>
    <pre tabindex="0"><code lang="en">${esc(policy)}</code></pre>
    <p>${d('frozen')}</p>`)
  const url=URL.createObjectURL(new Blob([policy],{type:'text/plain'}))
  $<HTMLAnchorElement>('download').href=url
  $('sheet').addEventListener('close',()=>URL.revokeObjectURL(url),{once:true})
}

export function subtitles(prefix='/five'){
  return Object.entries(languages).map(([key,name])=>`<track kind="subtitles" label="${name}" src="${prefix}/captions/${key}.vtt" srclang="${key}" ${key===lang&&lang!=='en'?'default':''}>`).join('')
}
// The static host can return a complete 200 even on a range request.
// A local Blob provides a seekable source on browsers that require 206.
export function playFilm(v:HTMLVideoElement,file:string,play:boolean,onError:()=>void){
  const abort=new AbortController()
  const {signal}=abort
  let objectUrl='',failed=false
  const fail=()=>{
    if(!signal.aborted&&!failed){failed=true;v.removeAttribute('aria-busy');onError()}
  }
  v.setAttribute('aria-busy','true')
  v.addEventListener('error',fail,{signal})
  v.addEventListener('loadedmetadata',()=>v.removeAttribute('aria-busy'),{once:true,signal})
  void (async()=>{
    const response=await fetch(file,{signal,mode:'same-origin'})
    if(!response.ok)throw Error('Unavailable video')
    const data=await response.blob()
    if(signal.aborted)return
    objectUrl=URL.createObjectURL(data)
    v.src=objectUrl
    v.preload='auto'
    if(play)void v.play().catch(()=>{})
  })().catch(fail)
  return ()=>{
    abort.abort()
    v.pause()
    v.removeAttribute('src')
    v.load()
    if(objectUrl)URL.revokeObjectURL(objectUrl)
  }
}

export const filmPath=(id:Edition)=>id===3?'/five/frontier':id===2?'/five/repair':'/five'
export function showFilm(id:Edition=1,first=false){
  const prefix=first?firstTakes.slice(0,-1):filmPath(id)
  const file=prefix+'/film.mp4'
  const title=first?'first-take':id===3?'123-pixels':id===2?'one-miss-320-pairs':'five-tasks'
  showSheet((first?d('seeTakes'):'Heuristic Learning')+' · '+(id===3&&!first?12:16)+' s','filmSheet',`
    <video id="trailer" controls playsinline poster="${prefix}/cover.jpg" aria-label="${d('film')}">${subtitles(prefix)}</video>
      ${first?`<p class="note">${d('filmNote')}</p>`:''}
      <div class="sheetActions">
      ${first?`<md-filled-tonal-button id="exploreFive" href="${firstHref}&task=cube&lang=${lang}">${icon('Play','icon')}${d('firstIn3D')}</md-filled-tonal-button>`:
          id===3?`<md-filled-tonal-button id="moreTasks" href="${reelHref}&lang=${lang}">${icon('Play','icon')}${d('seeTakes')} · 16 s</md-filled-tonal-button>`:''}
      <a download="${title}.mp4" href="${file}">${icon('Download')} MP4</a>
      ${first?outside(repo+'/blob/main/five/frontier/SELECTION.md',d('ruleForTakes')):outside(docs+(id===3?'/frontier':id===2?'/next':'/history'),d('changes'))}</div>`,()=>{
        const url=new URL(location.href)
        if(url.searchParams.has('film')){
          url.searchParams.delete('film')
          history.replaceState(history.state,'',url)
        }
      })
  const v=$<HTMLVideoElement>('trailer')
  const clear=playFilm(v,file,true,()=>{
    v.hidden=true
    v.insertAdjacentHTML('afterend',`<p>${outside(file,d('retryMovie'))}</p>`)
  })
  $('sheet').addEventListener('close',clear,{once:true})
}

export function cameraSheet(meta:Meta,example:Example|undefined,frames:Uint8Array[],now:number){
  let active=0
  meta.views.forEach((v,i)=>{if(v<=now)active=i})
  showSheet(d('lens'),'frameSheet',`
    <p>${d('frameHint')}</p>
    <div id="frameView"><img alt="RGB" id="capture"><canvas id="raw" width="1040" height="768" hidden></canvas></div>
    <div class="sequence">${meta.views.map((v,i)=>`<button id="frame-${i}" aria-label="${d('frame')} ${i+1}">${i+1} <small>${v.toFixed(2)}s</small></button>`).join('')}</div>`)
  const select=(i:number)=>{
    meta.views.forEach((_,j)=>$('frame-'+j).setAttribute('aria-pressed',String(i===j)))
    const raw=$<HTMLCanvasElement>('raw')
    const pic=$<HTMLImageElement>('capture')
    if(example){
      pic.src=(meta.source_row_sha256?firstTakes:editions[identify(meta.result.policy_sha256)].examples)+example.images[i].file
      pic.alt=d('frame')+' '+(i+1)+' · RGB'
    }else{
      pic.hidden=true
      raw.hidden=false
      const ctx=raw.getContext('2d')!
      const src=frames[i]
      const image=ctx.createImageData(1040,768)
      const dst=image.data
      for(let a=0,b=0;a<src.length;a+=3,b+=4){
        dst[b]=src[a];dst[b+1]=src[a+1];dst[b+2]=src[a+2];dst[b+3]=255
      }
      ctx.putImageData(image,0,0)
    }
  }
  meta.views.forEach((_,i)=>listen('frame-'+i,()=>select(i)))
  const backend=meta.result.camera_backend==='software'?'CPU':'WebGL 2'
  const captureLabel=meta.local?d('browserLog')+' · '+backend:
    meta.source_row_sha256?d('takeLog')+(example?.differences?.length?' '+d('takeDrift'):''):d('nativeLog')
  const controls=document.createElement('div')
  controls.className='sheetActions'
  controls.innerHTML=`<md-text-button id="receipt">${icon('Download','icon')}<span>${d('receipt')}</span></md-text-button><small role="status">${captureLabel}</small>`
  $('contents').append(controls)
  const button=$<HTMLElement&{disabled:boolean}>('receipt')
  const label=button.querySelector('span')!
  const info=controls.querySelector('small')!
  listen('receipt',async()=>{
    if(button.disabled)return
    button.disabled=true
    label.textContent=d('exporting')
    try{
      const {downloadReceipt}=await import('./receipt')
      await downloadReceipt(meta,example,frames)
      info.textContent=captureLabel
    }catch(e){console.warn(e);info.textContent=d('unavailable')}
    finally{button.disabled=false;label.textContent=d('receipt')}
  })
  select(active)
}

export async function showStudy(catalog:Promise<Manifest>,lab?:LocalLab){
  let before:Player|undefined,after:Player|undefined
  let closed=false,testing=false
  const excerpt=repair.trimEnd().split('\n').slice(-3).map(line=>'+ '+line.trim()).join('\n')
  showSheet(d('story'),'caseSheet',`
    <p id="pairLead">${d('storyLead')}</p>
    <div class="duo">
      <figure><canvas id="before" aria-label="${d('once')}"></canvas><figcaption id="beforeText">${d('once')} · 0/32</figcaption></figure>
      <figure><canvas id="after" aria-label="${d('again')}"></canvas><figcaption id="afterText">${d('again')} · 31/32</figcaption></figure>
    </div>
    <div id="pairControls" class="playPair">
      <md-filled-tonal-button id="repair" disabled>${icon('Play','icon')}<span>${d('storyJump')}</span></md-filled-tonal-button>
      <md-text-button id="all" disabled>${d('storyAll')}</md-text-button>
      <md-text-button id="newPair" disabled ${lab?'':'hidden'}>${icon('Shuffle','icon')}${d('newPair')}</md-text-button>
    </div>
    <div id="pairProgress" hidden>
      <md-linear-progress indeterminate></md-linear-progress>
      <div><span role="status" id="pairStatus"></span><button id="stopPair">${d('cancel')}</button></div>
    </div>
    <p class="note" id="pairNote" aria-live="polite">${d('same')} ${lab?d('downloadSize'):''}</p>
    <h3>Heuristic Learning</h3>
    <p>${d('edit')}</p>
    <pre class="patch" lang="en"><code>${esc(excerpt)}</code></pre>
    <p>${d('retest')}</p>
    <div class="sheetActions">${outside(docs+'/history',d('changes'))} ${outside('https://trinkle23897.github.io/learning-beyond-gradients/','Jiayi Weng')}</div>`,()=>{
    closed=true
    if(testing)lab?.stop()
    before?.dispose(true)
    after?.dispose(true)
  })
  try{
    const files=await catalog
    if(closed)return
    before=createPlayer($<HTMLCanvasElement>('before'),{dark:isDark()})
    after=createPlayer($<HTMLCanvasElement>('after'),{dark:isDark()})
    await Promise.all([before.load(path+'once.r5z',files.once.sha256),after.load(path+'rescan.r5z',files.rescan.sha256)])
    if(closed)return
    const pair=[before,after]
    let start=11.25
    const run=(fromStart:boolean,still=false)=>{
      for(const player of pair){
        player.pause()
        player.setCamera(fromStart?{eye:[0,-.25,.64],target:[0,.003,.019],fov:39}:
          {eye:[.015,-.31,.53],target:[0,-.058,0],fov:36})
        player.setSpeed(fromStart?2:1.5)
        player.seek(still?player.duration:fromStart?0:start)
      }
      if(!still)for(const player of pair)player.play()
    }
    for(const id of ['repair','all','newPair'])busy(id,false)
    listen('repair',()=>run(false))
    listen('all',()=>run(true))
    listen('stopPair',()=>{testing=false;lab?.stop()})
    listen('newPair',async()=>{
      if(testing||!lab||closed)return
      testing=true
      for(const p of pair)p.pause()
      const seed=newSeed()
      $('pairControls').hidden=true
      $('pairProgress').hidden=false
      setText('pairStatus',t('runtime'))
      try{
        const test=await lab.pair(true,seed,(status,version)=>{
          if(!closed&&testing)setText('pairStatus',d(version==='once'?'once':'again')+' · '+t(status))
        })
        if(closed||!testing)return
        const a=dataOf(test.before.header),b=dataOf(test.after.header)
        const matched=test.sameOpening&&test.samePrefix&&test.samePushes
        for(const [i,recording] of [test.before,test.after].entries()){
          pair[i].live(recording,true)
          const result=i?b.result:a.result
          setText(i?'afterText':'beforeText',d(i?'again':'once')+' · '+t(result.ok?'pass':'fail'))
        }
        setText('sheetTitle',d('pairTitle'))
        setText('pairLead',d('pairStart'))
        setText('pairNote',t('seed')+' '+seed+' · '+d(matched?'paired':'split'))
        $('repair').querySelector('span')!.textContent=d('playShort')
        start=Math.max(0,Math.min(a.result.seconds-.23,b.result.seconds-.23))
        run(false,reduce.matches)
      }catch(e){
        if(!closed&&testing){console.warn(e);setText('pairNote',t('retry'))}
      }finally{
        testing=false
        if(!closed){$('pairControls').hidden=false;$('pairProgress').hidden=true}
      }
    })
    run(false,reduce.matches)
  }catch(e){
    if(!closed){
      before?.dispose(true);after?.dispose(true)
      before=after=undefined
      document.querySelector('.duo')!.innerHTML=`
        <figure><img alt="J, A" src="/five/before.jpg"><figcaption>${d('once')} · 0/32</figcaption></figure>
        <figure><img alt="JEPA" src="/five/after.jpg"><figcaption>${d('again')} · 31/32</figcaption></figure>`
      $('pairControls').hidden=true
      setText('pairNote',d('same'))
    }
  }
}
