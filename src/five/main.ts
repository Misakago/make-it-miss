import {createPlayer,type Camera,type Player,type State} from './replay5/player'
import {tasks,hints,first,startShifted,path,seedFromUrl,newSeed,mmss,dataOf,type Manifest,type Example,type Meta,type Task} from './model'
import {$,listen,busy,label,setText,notify,isDark,reduce,shell} from './ui'
import {LocalLab} from './session'
import {cameraSheet,showStudy,showCode,showFilm,showSeed,subtitles} from './sheets'
import {showResults} from './report'
import {t} from './words'
import {d} from './details'
import {icon} from '../ui/icons'

shell()
const catalog=fetch(path+'manifest.json').then(r=>r.json()) as Promise<Manifest>
const lab=new LocalLab()
const liveCapable=typeof Worker!=='undefined'&&!!window.crypto?.subtle
if(!liveCapable)setText('disclosure',d('needsWorker'))
const rail=$('rail'),seek=$<HTMLInputElement>('seek'),lens=$<HTMLSelectElement>('camera')
let task=first, shifted=startShifted, desired=seedFromUrl()
let meta:Meta|undefined,example:Example|undefined,frames:Uint8Array[]=[]
let p:Player|undefined,request=0,pending=false,playingBeforeScrub=false
let speed=2,view:Camera='main',viewIdx=-1
const mobile=matchMedia('(max-width: 850px)')

function url(){
  const u=new URL(location.href)
  u.searchParams.set('task',task)
  u.searchParams.set('mode',shifted?'shifted':'standard')
  if(meta?.local)u.searchParams.set('seed',String(meta.result.seed))
  else if(desired!=null)u.searchParams.set('seed',String(desired))
  else u.searchParams.delete('seed')
  history.replaceState(null,'',u)
  return u
}
function switchUI(){
  for(const id of tasks){
    $(id).setAttribute('aria-pressed',String(task===id))
    $('item-'+id).classList.toggle('selected',task===id)
  }
  if(mobile.matches){
    const b=$(task)
    rail.scrollLeft=Math.max(0,b.offsetLeft-(rail.clientWidth-b.clientWidth)/2)
  }
  setText('mobileHint',t(hints[task]))
  $('shifted').setAttribute('aria-pressed',String(shifted))
  $('standard').setAttribute('aria-pressed',String(!shifted))
  setText('runText',desired==null?t('fresh'):d('seedRun')+' · '+desired)
}
function update(s:State){
  const {duration,currentTime,playing}=s
  const done=duration>0&&currentTime>=duration-.0001
  if(!duration||!meta)return
  const ratio=currentTime/duration
  seek.value=String(currentTime)
  seek.style.setProperty('--progress',ratio*100+'%')
  $('line').style.setProperty('--progress',ratio*100+'%')
  setText('time',mmss(currentTime)+' / '+mmss(duration))
  label('play',playing?'Pause':done?'RotateCcw':'Play',playing?t('pause'):done?t('restart'):t('play'))
  const ix=meta.views.findLastIndex(x=>x<=currentTime+1e-6)
  if(ix!==viewIdx){
    const str='RGB '+Math.max(ix+1,1)+' / '+meta.views.length
    $('lens').querySelector('span')!.textContent=str
    $('lens').title=t('inputs')
    $('lens').setAttribute('aria-label',t('inputs')+' '+str)
    viewIdx=ix
  }
  const shove=meta.result.score.pushes?.find(e=>currentTime>=e[1]&&currentTime<e[1]+1.7)
  const moment=meta.views.find((x,i)=>i>0&&currentTime>=x&&currentTime<x+.85)
  const action=done?(meta.result.ok?t('pass'):t('fail')):
    shove?`${shove[0]}  ·  ${t('push')}  ${shove[2].toFixed(1)} mm`:
    moment?t('check')+'  ·  '+(ix+1):''
  setText('action',action)
  $('action').classList.toggle('visible',!!action)
  if(s.camera==='custom'){
    lens.value='custom'
    setText('viewName',t('custom'))
  }
  else if(s.camera!==view||lens.value!==s.camera){
    view=s.camera
    lens.value=view
    setText('viewName',t(view))
  }
}
function overlay(text:string,spinner=false){
  $('overlay').hidden=!text
  $('overlay').innerHTML=(spinner?'<md-circular-progress indeterminate></md-circular-progress>':'')+'<span></span>'
  $('overlay').querySelector('span')!.textContent=text
}
function waiting(locked:boolean,running=false){
  for(const id of ['play','restart','run','trial','link','images','lens','speed','full','camera','seek'])busy(id,locked)
  if(!liveCapable){busy('trial',true);busy('run',true)}
  $('cancel').hidden=!running
  $('example').hidden=locked||!meta?.local
  $('disclosure').hidden=running||!!meta?.local
  if(!locked)overlay('')
}
function ready(header:Meta,play=true){
  meta=header
  const {result:r}=meta
  setText('origin',r.task===task&&meta.local?t('local'):t('example'))
  setText('seedValue',t('seed')+' '+r.seed)
  $('trial').setAttribute('aria-label',d('seedTitle')+' · '+t('seed')+' '+r.seed)
  setText('moves',r.moves+' '+t('actions'))
  $('images').querySelector('span')!.textContent=r.views+' '+t('photos')
  $('images').title=t('inputs')
  // The recordings end on a 100 Hz sample. Let the native range control
  // expose that last sample even after small floating-point time drift.
  seek.max=p!.duration.toFixed(2)
  $('ticks').innerHTML=(r.score.pushes??[]).map(e=>`<i style="left:${e[1]*100/p!.duration}%"></i>`).join('')
  viewIdx=-1
  waiting(false)
  switchUI()
  url()
  p!.setSpeed(speed)
  view='main';lens.value='main'
  setText('viewName',t('main'))
  p!.setCamera('main')
  p!.seek(0)
  update(p!.state())
  if(play&&!reduce.matches&&!document.hidden&&!$<HTMLDialogElement>('sheet').open)p!.play()
}
async function openDemo(next:Task=task,extra=shifted,initial=false){
  const ticket=++request
  if(!initial)desired=null
  if(pending){lab.stop();pending=false}
  if(!p)return
  p.pause()
  meta=undefined;frames=[]
  task=next;shifted=extra
  switchUI()
  waiting(true)
  overlay(d('loading'),true)
  try{
    const id=task+(shifted?'-ood':'-standard')
    const files=await catalog
    if(ticket!==request)return
    example=files[id]
    const data=await p.load(path+id+'.r5z',example.sha256)
    if(ticket!==request)return
    ready(dataOf(data))
  }catch(e){
    if(ticket!==request)return
    console.error(e)
    overlay(d('empty'))
    busy('run',!liveCapable)
  }
}
async function fresh(){
  if(!p||pending||!liveCapable)return
  const ticket=++request
  pending=true
  p.pause()
  waiting(true,true)
  const seed=desired??newSeed()
  overlay(t('compute'),true)
  try{
    const fresh=await lab.run(task,shifted,seed,stage=>{if(ticket===request)overlay(t(stage),true)})
    if(ticket!==request)return
    desired=null
    example=undefined
    frames=fresh.frames
    meta=undefined
    p.live(fresh.trace,true)
    ready(dataOf(fresh.trace.header))
  }catch(e){
    if(ticket!==request)return
    console.warn('Browser simulation unavailable',e)
    waiting(false)
    notify(t('retry'))
  }finally{
    if(ticket===request)pending=false
  }
}
function pauseFor(run:()=>void){
  const resume=p?.playing, ticket=request
  p?.pause()
  run()
  $('sheet').addEventListener('close',()=>{if(resume&&ticket===request&&!document.hidden&&!pending)p?.play()},{once:true})
}
function showCamera(){
  if(meta&&p)pauseFor(()=>cameraSheet(meta!,example,frames,p!.currentTime))
}
function toggle(){if(p?.playing)p.pause();else p?.play()}

function openStudy(){
  pauseFor(()=>void showStudy(catalog,liveCapable&&!pending&&p?lab:undefined))
  const u=new URL(location.href)
  if(u.searchParams.has('learn')){u.searchParams.delete('learn');history.replaceState(null,'',u)}
}
listen('studyMobile',openStudy)
listen('learn',openStudy)
listen('program',()=>pauseFor(showCode))
function report(ablation=false){
  pauseFor(()=>void showResults(liveCapable&&p?async(id,shift,seed)=>{
    await openDemo(id,shift)
    if(task!==id||shifted!==shift||pending||!meta)return
    desired=seed
    switchUI()
    await fresh()
  }:undefined,ablation))
}
listen('report',()=>report())
listen('watch',()=>pauseFor(showFilm))
listen('run',()=>void fresh())
listen('trial',()=>{
  if(!meta||pending||!liveCapable)return
  pauseFor(()=>showSeed(desired??meta!.result.seed,seed=>{
    desired=seed
    void fresh()
  }))
})
listen('example',()=>void openDemo())
listen('cancel',()=>{
  ++request
  lab.stop();pending=false
  waiting(false)
})
for(const k of tasks)listen(k,()=>void openDemo(k))
listen('standard',()=>{if(shifted)void openDemo(task,false)})
listen('shifted',()=>{if(!shifted)void openDemo(task,true)})
listen('play',toggle)
listen('restart',()=>{p?.seek(0);p?.play()})
listen('speed',()=>{
  const list=[.5,1,1.5,2,3,4]
  speed=list[(list.indexOf(speed)+1)%list.length]
  p?.setSpeed(speed)
  setText('speed',speed+'×')
  $('speed').setAttribute('aria-label',t('speed')+' '+speed+'×')
})
seek.onpointerdown=()=>{playingBeforeScrub=!!p?.playing;p?.pause()}
seek.oninput=()=>{
  if(p)p.seek(seek.valueAsNumber>=Number(seek.max)-.0001?p.duration:seek.valueAsNumber)
}
function afterScrub(){
  if(playingBeforeScrub&&p&&p.currentTime<p.duration)p.play()
  playingBeforeScrub=false
}
seek.onchange=afterScrub
seek.onpointerup=afterScrub
seek.onpointercancel=afterScrub
listen('images',showCamera)
listen('lens',showCamera)
listen('link',async()=>{
  const u=url().href
  try{await navigator.clipboard.writeText(u);notify(t('copied'))}
  catch{notify(u)}
})
lens.onchange=()=>{
  view=lens.value as Camera
  p?.setCamera(view)
  setText('viewName',t(view))
}
listen('full',async()=>{
  const el=$('console')
  try{
    if(document.fullscreenElement)await document.exitFullscreen()
    else if(el.requestFullscreen)await el.requestFullscreen()
    else el.classList.toggle('expand')
  }catch{el.classList.toggle('expand')}
  $('full').innerHTML=icon(document.fullscreenElement||el.classList.contains('expand')?'Minimize':'Maximize')
  p?.resize()
})
document.addEventListener('fullscreenchange',()=>{$('full').innerHTML=icon(document.fullscreenElement?'Minimize':'Maximize');p?.resize()})
document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||$<HTMLDialogElement>('sheet').open)return
  if(e.key==='Escape')$('console').classList.remove('expand')
  if(e.target!==document.body||!p||pending||!meta)return
  if(e.key===' '){e.preventDefault();toggle()}
  if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();p.seek(p.currentTime+(e.key==='ArrowRight'?1:-1))}
})
window.addEventListener('appearancechange',()=>p?.setDark(isDark()))
window.addEventListener('pagehide',e=>{if(!e.persisted){lab.stop();p?.dispose()}})
mobile.addEventListener('change',switchUI)
try{
  p=createPlayer($<HTMLCanvasElement>('visual'),{dark:isDark(),onChange:update})
  void openDemo(task,shifted,true).then(()=>{
    const url=new URL(location.href)
    if(url.searchParams.get('ablation')==='1')report(true)
    else if(url.searchParams.get('learn')==='1')openStudy()
    else if(url.searchParams.get('results')==='1')report()
  })
}catch(error){
  console.warn(error)
  switchUI()
  waiting(true)
  $('console').classList.add('fallback')
  setText('disclosure',d('noGL'))
  const movie=$<HTMLVideoElement>('movie')
  movie.poster='/five/cover.jpg'
  movie.innerHTML=subtitles()
  movie.src='/five/film.mp4'
  movie.hidden=false
  movie.addEventListener('error',()=>overlay(d('noGL')))
  for(const id of [...tasks,'standard','shifted'])busy(id,true)
  const params=new URL(location.href).searchParams
  if(params.get('ablation')==='1')report(true)
  else if(params.get('results')==='1')report()
}
