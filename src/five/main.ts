import {createPlayer,type Camera,type Player,type State} from './replay5/player'
import {tasks,hints,first,startShifted,seedFromUrl,newSeed,mmss,dataOf,extraFor,type Challenge,type Manifest,type Example,type Meta,type Task} from './model'
import {$,listen,busy,label,setText,notify,isDark,reduce,shell,editionTitle} from './ui'
import {LocalLab} from './session'
import {cameraSheet,showStudy,showCode,showFilm,playFilm,filmPath,showSeed,subtitles} from './sheets'
import {showResults} from './report'
import {editions,editionFrom,editionUrl,fingerprint,firstTakes,type Edition} from './edition'
import {t} from './words'
import {d} from './details'
import {icon} from '../ui/icons'
import {aimCode,angles,degrees} from './aim/angles'

shell()
const entry=new URL(location.href).searchParams
const firstEntry=entry.get('take')==='1'||entry.get('film')==='first'
const sharedPush=!firstEntry&&first==='shoves'?angles('aim:'+entry.get('push')):undefined
let edition:Edition=firstEntry?3:editionFrom(entry.get('v')??(entry.get('paint')==='1'?'3':null))
editionTitle(edition)
const catalogs=new Map<string,Promise<Manifest>>()
function catalog(id:Edition,dir:string=editions[id].examples){
  if(!catalogs.has(dir)){
    catalogs.set(dir,fetch(dir+'manifest.json').then(r=>{
      if(!r.ok)throw Error('Missing development examples')
      return r.json() as Promise<Manifest>
    }).catch(e=>{catalogs.delete(dir);throw e}))
  }
  return catalogs.get(dir)!
}
const lab=new LocalLab()
const liveCapable=typeof Worker!=='undefined'&&!!window.crypto?.subtle
if(!liveCapable)setText('disclosure',d('needsWorker'))
const rail=$('rail'),seek=$<HTMLInputElement>('seek'),lens=$<HTMLSelectElement>('camera')
let task=first, shifted=startShifted, desired=seedFromUrl()
let challenge:Challenge|undefined=sharedPush?aimCode(sharedPush):entry.get('hard')===extraFor(task)?extraFor(task):undefined
let meta:Meta|undefined,example:Example|undefined,frames:Uint8Array[]=[]
let p:Player|undefined,request=0,pending=false,playingBeforeScrub=false
let stopFallback:(()=>void)|undefined
let speed=2,view:Camera='main',viewIdx=-1
const mobile=matchMedia('(max-width: 850px)')

function url(){
  const u=new URL(location.href)
  if(!u.searchParams.has('results'))editionUrl(u,edition)
  u.searchParams.set('task',task)
  u.searchParams.set('mode',shifted?'shifted':'standard')
  if(meta?.source_row_sha256&&desired===null)u.searchParams.set('take','1')
  else u.searchParams.delete('take')
  u.searchParams.delete('push')
  u.searchParams.delete('hard')
  const push=angles(challenge)
  if(push)u.searchParams.set('push',push.join(','))
  else if(challenge)u.searchParams.set('hard',challenge)
  if(desired!=null)u.searchParams.set('seed',String(desired))
  else if(meta?.local)u.searchParams.set('seed',String(meta.result.seed))
  else u.searchParams.delete('seed')
  history.replaceState(null,'',u)
  return u
}
function repeatWithoutDots(){
  return desired===null&&!!meta?.local&&task==='earbuds'&&edition===2&&meta.result.challenge==='shell'&&!meta.result.ok&&!meta.result.moves
}
function badgeFor(mode?:Challenge){
  if(!mode)return ''
  const pair=angles(mode)
  if(pair)return pair.map(degrees).join(' / ')
  return d(mode==='wide'?'wideBadge':'shellBadge')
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
  function hint(id:Task){
    if(id==='earbuds'&&repeatWithoutDots())return d('missingCue')
    if(edition===3&&id==='earbuds')return d('geometryHint')
    if(edition===3&&id==='letters')return d('calibrationHint')
    return t(hints[id])
  }
  for(const id of tasks)$('item-'+id).querySelector('p')!.textContent=hint(id)
  setText('mobileHint',hint(task))
  $('shifted').setAttribute('aria-pressed',String(shifted))
  $('standard').setAttribute('aria-pressed',String(!shifted))
  const tag=badgeFor(challenge)
  const queued=challenge&&(desired!==null||!meta?.local||!meta.result.challenge)
  $('runSeed').hidden=!queued||desired===null
  setText('runSeed',desired!==null?t('seed')+' '+desired:'')
  const extra=$('harder')
  extra.hidden=!liveCapable||!extraFor(task)||!!queued||desired!==null
  extra.querySelector('span')!.textContent=d(task==='shoves'?(challenge?'restoreShort':'wideShort'):(challenge?'normalRun':'shellRun'))
  $('aim').hidden=!liveCapable||task!=='shoves'
  const name=desired==null?t('fresh'):d('seedRun')+' · '+desired
  const retry=repeatWithoutDots()
  const run=$('run')
  if(run.dataset.retry!==String(retry)){
    run.dataset.retry=String(retry)
    run.querySelector('svg')?.remove()
    run.insertAdjacentHTML('afterbegin',icon(retry?'RotateCcw':'Shuffle','icon'))
  }
  setText('runText',retry?d('retryShape')+' · 4,740 B':queued?d('launch')+' · '+tag:name)
}
function update(s:State){
  const {duration,currentTime,playing}=s
  const done=duration>0&&currentTime>=duration-.0001
  if(!duration||!meta)return
  const ratio=currentTime/duration
  seek.value=String(currentTime)
  seek.style.setProperty('--progress',ratio*100+'%')
  $('line').style.setProperty('--progress',ratio*100+'%')
  setText('time',duration<1?currentTime.toFixed(1)+' / '+duration.toFixed(1)+' s':mmss(currentTime)+' / '+mmss(duration))
  label('play',playing?'Pause':done?'RotateCcw':'Play',playing?t('pause'):done?t('restart'):t('play'))
  const ix=meta.views.findLastIndex(x=>x<=currentTime+1e-6)
  if(ix!==viewIdx){
    const str='RGB '+Math.max(ix+1,1)+' / '+meta.views.length
    $('lens').querySelector('span')!.textContent=str
    $('lens').title=t('inputs')
    $('lens').setAttribute('aria-label',t('inputs')+' '+str)
    viewIdx=ix
  }
  const log=meta.result.score.pushes??[]
  const shove=log.find(e=>currentTime>=e[1]&&currentTime<e[1]+1.7)
  const direction=shove?angles(meta.result.challenge)?.[log.indexOf(shove)]:undefined
  const moment=meta.views.find((x,i)=>i>0&&currentTime>=x&&currentTime<x+.85)
  const action=!meta.result.ok&&meta.result.moves===0?d('noMove'):done?(meta.result.ok?t('pass'):t('fail')):
    shove?`${shove[0]}  ·  ${t('push')} ${direction===undefined?'':degrees(direction)+' · '}${shove[2].toFixed(1)} mm`:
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
  for(const id of ['play','restart','run','trial','link','images','lens','speed','full','camera','seek','harder','aim'])busy(id,locked)
  if(!liveCapable){busy('trial',true);busy('run',true)}
  $('cancel').hidden=!running
  $('example').hidden=locked||!(meta?.local||meta?.source_row_sha256)
  $('disclosure').hidden=running||!!meta?.local
  if(!locked)overlay('')
}
function ready(header:Meta,play=true){
  if(header.result.policy_sha256!==fingerprint(edition))
    throw Error('The run used a different controller')
  meta=header
  const {result:r}=meta
  const badge=badgeFor(r.challenge)
  setText('origin',meta.source_row_sha256?d('takeOne'):r.task===task&&meta.local?(badge||t('local')):t('example'))
  setText('filmTime',edition===3&&!meta.source_row_sha256?'12s':'16s')
  setText('seedValue',t('seed')+' '+r.seed)
  $('trial').setAttribute('aria-label',d('seedTitle')+' · '+t('seed')+' '+r.seed)
  setText('moves',r.moves+' '+t('actions'))
  $('images').querySelector('span')!.textContent=r.views+' '+(r.views===1?d('imageOne'):t('photos'))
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
async function openDemo(next:Task=task,extra=shifted,initial=false,take=false){
  const ticket=++request
  if(!initial||take){desired=null;challenge=undefined}
  if(pending){lab.stop();pending=false}
  if(!p)return
  p.pause()
  meta=undefined;frames=[]
  task=next;shifted=take||extra
  switchUI()
  waiting(true)
  overlay(d('loading'),true)
  try{
    const id=task+(shifted?'-ood':'-standard')
    const directory=take?firstTakes:editions[edition].examples
    const files=await catalog(edition,directory)
    if(ticket!==request)return
    example=files[id]
    const data=await p.load(directory+id+'.r5z',example.sha256)
    if(ticket!==request)return
    const trace=dataOf(data)
    if(trace.result.task!==task||trace.result.shifted!==shifted)throw Error('Unexpected recording')
    if(take){
      if(edition!==3||trace.development!==false||trace.index!==0||
        !/^[0-9a-f]{64}$/.test(trace.source_row_sha256??'')||trace.source_row_sha256!==example.result_sha256||
        !example.differences?.every(k=>['rgb_sha256','trace_sha256'].includes(k)))throw Error('Unverified trial')
    }else if(trace.source_row_sha256)throw Error('Expected a development recording')
    ready(trace)
  }catch(e){
    if(ticket!==request)return
    console.error(e)
    overlay(d('empty'))
    busy('run',!liveCapable)
  }
}
async function fresh(mode?:Challenge){
  if(!p||pending||!liveCapable)return
  const ticket=++request
  pending=true
  p.pause()
  waiting(true,true)
  const seed=desired??newSeed()
  // The target of a retry is independent of the replay still on screen.
  // Keep the condition with its seed across cancel, timeout and reload.
  desired=seed
  challenge=mode
  switchUI()
  url()
  overlay(t('compute'),true)
  try{
    const fresh=await lab.run(task,shifted,seed,stage=>{if(ticket===request)overlay(t(stage),true)},edition,mode)
    if(ticket!==request)return
    if(dataOf(fresh.trace.header).result.challenge!==mode)throw Error('Different test conditions')
    const head=dataOf(fresh.trace.header)
    if(head.result.seed!==seed||head.result.task!==task||head.result.shifted!==shifted||
       head.result.policy_sha256!==fingerprint(edition))throw Error('Different simulation')
    desired=null
    example=undefined
    frames=fresh.frames
    meta=undefined
    p.live(fresh.trace,true)
    ready(head)
  }catch(e){
    if(ticket!==request)return
    console.warn('Browser simulation unavailable',e)
    desired=seed
    switchUI()
    url()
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
  pauseFor(()=>void showStudy(catalog(1),liveCapable&&!pending&&p?lab:undefined))
  const u=new URL(location.href)
  if(u.searchParams.has('learn')){u.searchParams.delete('learn');history.replaceState(null,'',u)}
}
listen('studyMobile',openStudy)
listen('learn',openStudy)
function setEdition(id:Edition){
  edition=id
  editionTitle(id)
  url()
}
$<HTMLSelectElement>('version').onchange=e=>{
  const next=editionFrom((e.target as HTMLSelectElement).value)
  if(next===edition)return
  if(meta?.local&&p&&!pending&&desired===null){
    // Changing a program after a local trial retains that exact start.
    void launch(next,task,shifted,meta.result.seed,meta.result.challenge)
    return
  }
  setEdition(next)
  if(p)void openDemo(task,shifted,desired!==null)
  else playFallback()
}
listen('program',()=>pauseFor(()=>showCode(edition)))
async function launch(version:Edition,id:Task,shift:boolean,seed?:number,mode?:Challenge){
  setEdition(version)
  const expected=request+1
  await openDemo(id,shift)
  if(request!==expected||task!==id||shifted!==shift||pending||!meta)return
  desired=seed??null
  switchUI()
  await fresh(mode)
}
let opening=false
async function repair(){
  if(opening||$<HTMLDialogElement>('sheet').open)return
  opening=true
  try{
    const {showRepair}=await import('./repair')
    if($<HTMLDialogElement>('sheet').open)return
    const run=liveCapable&&!pending&&p?(seed?:number)=>void launch(2,'shoves',false,seed):undefined
    pauseFor(()=>showRepair(run,()=>report(false,2),()=>pauseFor(()=>showFilm(2)),()=>void transfer(),()=>void paint()))
  }catch(e){console.warn(e);notify(d('empty'))}
  finally{opening=false}
}
async function paint(){
  if(opening||$<HTMLDialogElement>('sheet').open)return
  opening=true
  try{
    const {showPaint}=await import('./paint')
    if($<HTMLDialogElement>('sheet').open)return
    const run=liveCapable&&!pending&&p?(id:Edition,seed:number,kind:Challenge|undefined,shift:boolean)=>
      void launch(id,kind==='wide'?'shoves':'earbuds',shift,seed,kind):undefined
    pauseFor(()=>showPaint(run,()=>report(false,3),()=>pauseFor(()=>showFilm(3)),()=>void repair()))
  }catch(e){console.warn(e);notify(d('empty'))}
  finally{opening=false}
}
const story=()=>{if(edition===3)void paint();else void repair()}
listen('repair',story)
listen('repairMobile',story)
async function transfer(){
  if(opening||$<HTMLDialogElement>('sheet').open)return
  opening=true
  try{
    const {showTransfer}=await import('./transfer')
    if(!$<HTMLDialogElement>('sheet').open)pauseFor(()=>showTransfer(()=>void repair()))
  }catch(e){console.warn(e);notify(d('empty'))}
  finally{opening=false}
}
function report(ablation=false,id:Edition=edition){
  const draw=ablation?1:id
  pauseFor(()=>void showResults(liveCapable&&p&&!pending?(task,shift,seed,mode)=>
    void launch(draw,task,shift,seed,mode):undefined,ablation,draw,next=>report(false,next),()=>void repair(),()=>void paint()))
  $('sheet').addEventListener('close',url,{once:true})
}
listen('report',()=>report())
listen('watch',()=>pauseFor(()=>showFilm(edition,!!meta?.source_row_sha256)))
listen('run',()=>{
  if(repeatWithoutDots()&&meta)void launch(3,task,shifted,meta.result.seed,'shell')
  else void fresh(challenge)
})
listen('harder',()=>{
  if(!meta||pending||!liveCapable||!extraFor(task))return
  desired=meta.result.seed
  void fresh(challenge?undefined:extraFor(task))
})
async function aim(){
  if(!meta||pending||!liveCapable||task!=='shoves'||!p||opening)return
  opening=true
  const ticket=request
  try{
    const {showAim}=await import('./aim')
    if(ticket!==request||$<HTMLDialogElement>('sheet').open||!meta)return
    const seed=desired??meta.result.seed
    const previous=meta.local?meta.result:undefined
    pauseFor(()=>showAim(angles(challenge)??[45,-45],seed,shifted,edition,previous,code=>{
      if(ticket!==request)return
      desired=seed
      void fresh(code)
    }))
  }catch(e){console.warn(e);notify(d('empty'))}
  finally{opening=false}
}
listen('aim',()=>void aim())
listen('trial',()=>{
  if(!meta||pending||!liveCapable)return
  pauseFor(()=>showSeed(desired??meta!.result.seed,seed=>{
    desired=seed
    void fresh(challenge)
  }))
})
listen('example',()=>void openDemo())
listen('cancel',()=>{
  ++request
  lab.stop();pending=false
  waiting(false)
})
for(const k of tasks)listen(k,()=>void openDemo(k,shifted,false,edition===3&&!!meta?.source_row_sha256))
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
function initialView(){
  const params=new URL(location.href).searchParams
  if($<HTMLDialogElement>('sheet').open)return
  if(params.get('paint')==='1')void paint()
  else if(params.get('repair')==='1')void repair()
  else if(params.get('transfer')==='1')void transfer()
  else if(params.get('ablation')==='1')report(true)
  else if(params.get('learn')==='1')openStudy()
  else if(params.get('results')==='1')report()
  else if(params.get('film')==='first')pauseFor(()=>showFilm(3,true))
  else if(params.get('film')==='1')pauseFor(()=>showFilm(edition))
}
function playFallback(){
  stopFallback?.()
  overlay('')
  const prefix=filmPath(edition)
  const movie=$<HTMLVideoElement>('movie')
  movie.poster=prefix+'/cover.jpg'
  movie.innerHTML=subtitles(prefix)
  movie.hidden=false
  stopFallback=playFilm(movie,prefix+'/film.mp4',false,()=>overlay(d('noGL')))
}
try{
  p=createPlayer($<HTMLCanvasElement>('visual'),{dark:isDark(),onChange:update})
  void openDemo(task,shifted,true,firstEntry).then(()=>{
    // A shared angle pair is a preview. Running it remains an explicit action.
    if(sharedPush&&request===1)void aim()
  })
  initialView()
}catch(error){
  console.warn(error)
  switchUI()
  waiting(true)
  $('console').classList.add('fallback')
  setText('disclosure',d('noGL'))
  playFallback()
  window.addEventListener('pagehide',e=>{if(!e.persisted)stopFallback?.()})
  for(const id of [...tasks,'standard','shifted'])busy(id,true)
  initialView()
}
