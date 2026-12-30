import type { Policy } from './contract'
import type { Experiment } from './lab/experiment'
import { trace } from './lab/experiment'
import { challenge, initialScenario, type Scenario, type Track } from './lab/track'
import { requestPolicy, type Provider } from './lab/provider'
import { pack,unpack } from './lab/share'
import { proposeRepair } from './sim/recover'
import { isPractice } from './policy/practice'
import { dualTransfer } from './lab/transfer'
import { localPolicy, localSamples, parsePolicy } from './policy'
import { Player } from './ui/player'
import { el,button,esc,html,text,icon,toast,show,tab,tabIds,views,initUI,taskEl,menuItem,type ViewName,type Tab } from './ui/ui'
import { dialog, drawPanel, guide, modal, providers, results, shareDialog } from './ui/dialogs'
import learning from '../experiments/learning.json'

import { t, lang, setLanguage, type Locale } from './i18n'
import { drawCode,drawHistory,drawInsight,drawOutcome,type Trial,type Patch,type Origin } from './ui/panels'
import { challenges, preset, isChallenge, type Challenge } from './lab/challenges'
import {gallery} from './ui/challenges'
import {appearanceUI,dark} from './ui/ui'
import {Lesson} from './ui/lesson'
import {records} from './ui/records'
import {names,recorded,requestedShot,type Shot,type Rule} from './lab/recorded'
import {waitAfterTrigger} from './lab/fixedWait'

type Command='run'|'compile'|'repair'|'pause'|'resume'|'reset'|'busy'|'cancel'|'replay'|'again'|'trap'|'learn'|'transfer'|'records'|'compare'
const starter=parsePolicy(learning.request.previous)
const saved=parsePolicy(learning.repair.policy)
const task=taskEl
const speed=el<HTMLElementTagNameMap['md-slider']>('speed')
const mainButton=button('primary')
const defaultTitle=()=>localSamples(lang())[0]
let title=task.value=defaultTitle()
let origin:Origin='Starter'
let current:Experiment={scenario:initialScenario(),policy:starter}
let own:Provider|undefined
let selectedShot:Shot|undefined
let abort:AbortController|undefined
let patch:Patch|undefined
let notice=''
let busy=''
let progress=0
let action:Command='run'
let useDiff=false
let no=0
const history:Trial[]=[]
const lesson=new Lesson()
let targetTab:Tab='setup'
const edited=()=>task.value.trim()!==title.trim()
function describe(policy:Policy) {
  const balls={orange:t('orange ball'),red:t('red ball')}
  const cups={white:t('white cup'),blue:t('blue cup')}
  return policy.steps.map(s=>s.motion==='toss'?t('Toss the red ball into the white cup.'):
    t('Drop the {ball} into the {cup}.',{ball:balls[s.ball],cup:cups[s.cup]})).join(' ')
}
function localize(next:Locale){
  const oldExamples=localSamples(lang())
  const wasTitle=oldExamples.indexOf(title)
  const draft=task.value
  const existing=edited()
  const draftIndex=oldExamples.indexOf(draft)
  const generatedName=title===describe(current.policy)
  setLanguage(next)
  const examples=localSamples(next)
  if(wasTitle>=0)title=examples[wasTitle]
  else if(generatedName)title=describe(current.policy)
  task.value=draftIndex>=0?examples[draftIndex]:generatedName&&!existing?title:draft
  notice=''
  initUI()
  player.relabel()
  renderUI()
}
function initial() {
  if (!location.hash.startsWith('#m1.')) {
    const params=new URLSearchParams(location.search)
    selectedShot=requestedShot(params)
    if(selectedShot){
      current=recorded(selectedShot)
      origin=names[selectedShot.rule]
      title=task.value=describe(current.policy)
      return
    }
    const id=params.get('challenge')
    if(isChallenge(id)){
      current=preset(id,lang())
      origin=presetOrigin(id)
      title=task.value=presetName(id)
    }
    return
  }
  try {
    current=unpack(location.hash)
    origin='Shared'
    title=task.value=describe(current.policy)
  } catch { toast('This challenge link is invalid. Loaded the starter trial.') }
}
function remember(){
  history.unshift({ spec:structuredClone(player.spec), frames:player.frames, title, origin, no:++no })
  if(history.length>12) history.pop()
}
initUI()
initial()
const player=new Player({
  boot(){
    el('arena').classList.remove('loading')
    show('loader',false)
    renderUI()
    const q=new URLSearchParams(location.search)
    const autoplay=!document.hidden&&q.get('play')==='1'&&!matchMedia('(prefers-reduced-motion: reduce)').matches
    if(lesson.active||location.hash)return
    if(selectedShot?.n&&selectedShot.rule!=='hand'&&q.get('compare')==='wait'){
      void compareShots(true,autoplay).catch(report)
    }else if(autoplay&&(selectedShot || isChallenge(q.get('challenge')))){
      if(selectedShot&&selectedShot.rule!=='hand'&&q.get('compare')==='1')void compareShots().catch(report)
      else player.play()
    }
  },
  state(){ renderUI() },
  feedback(message){
    announce(message,1240)
  },
  inputs(){ updateInputs() },
  done(){
    remember()
    notice=''
    renderUI()
    if (targetTab==='setup') document.querySelector('.panel-scroll')!.scrollTo({top:9999,behavior:'smooth'})
  },
  fault(message){
    busy='';notice=t(message)
    text('loader',t(message));show('loader')
    renderUI()
  },
})
const announce=(msg:string,duration=1700)=>{text('announcement',t(msg));window.clearTimeout(announceTimer);announceTimer=window.setTimeout(()=>text('announcement',''),duration)}
let announceTimer=0

function setTab(name:Tab){targetTab=name;tab(name);updatePanel()}
function setLocation(id?:Challenge){
  const url=new URL(location.href)
  url.hash=''
  url.searchParams.delete('play')
  url.searchParams.delete('shot')
  url.searchParams.delete('compare')
  url.searchParams.delete('rule')
  if(selectedShot){
    url.searchParams.set('shot',selectedShot.n?String(selectedShot.n):'film')
    url.searchParams.set('rule',selectedShot.rule)
  }
  if(id)url.searchParams.set('challenge',id)
  else url.searchParams.delete('challenge')
  if(url.href!==location.href) window.history.replaceState(null,'',url)
}
function select(spec:Experiment, selected:Origin, name:string, run=false,id?:Challenge,shot?:Shot){
  lesson.leave(player)
  patch=undefined
  useDiff=false
  selectedShot=shot
  setLocation(id)
  current=structuredClone(spec)
  origin=selected
  title=task.value=name
  notice=''
  text('announcement','')
  player.load(current,run)
  renderUI()
}
function restore(){
  select({scenario:initialScenario(),policy:starter},'Starter',defaultTitle())
  player.camera('main')
  player.speed=1
  text('rate','1×')
  setTab('setup')
}
function resetScene(scenario:Scenario) {
  const draft=task.value
  select({scenario,policy:current.policy},origin,title)
  task.value=draft
  renderUI()
}
function changeTrack(track:Track,sketch?:number[]) {
  const s={...current.scenario,track,sketch,events:[],speed:current.scenario.speed||.5}
  resetScene(s)
}
function randomize(){
  const seed=crypto.getRandomValues(new Uint32Array(1))[0]
  const scene=challenge(seed)
  if(current.scenario.twin)scene.twin=true
  resetScene(scene)
  announce('New positions and motion')
}
function presetOrigin(id:Challenge):Origin{
  return id==='clock'?'Starter':['duet','trick','gauntlet','learn'].includes(id)?'On device':'AI patch'
}
function presetName(id:Challenge){
  if(id==='gauntlet'||id==='trick'||id==='learn')return describe(preset(id,lang()).policy)
  return localSamples(lang())[id==='duet'?5:0]
}
function startPreset(id:Challenge){
  if(dialog.open) dialog.close()
  player.speed=1
  text('rate','1×')
  select(preset(id,lang()),presetOrigin(id),presetName(id),true,id)
  player.camera('main',0)
  setTab('setup')
  mobileFocus()
  announce(id==='speed'?'Cup speeds up at 2.82 s':challenges[id][0])
}
/** Take the actual learned expressions into a different mission. The preset
 * supplies the scene and task list only. Do not substitute its controller. */
function transfer(){
  if(!patch?.fit||!patch.eval.accepted)return
  const trial=dualTransfer(current.policy)
  player.speed=1
  text('rate','1×')
  select(trial,'Local patch',describe(trial.policy),true)
  player.camera('main',0)
  setTab('setup')
  mobileFocus()
  announce('Same rule, two balls')
}
function startRecorded(n:number,rule:Rule){
  const shot={n,rule}
  const spec=recorded(shot)
  if(dialog.open)dialog.close()
  player.speed=1
  text('rate','1×')
  select(spec,names[rule],describe(spec.policy),true,undefined,shot)
  player.camera('main',0)
  setTab('setup')
  mobileFocus()
  announce((n?t('Trial {n}',{n}):t('Film trial'))+' · '+t(names[rule]))
}
// Recompute both sides, including failures. No stored outcome, prerecorded
// movement or acceptance gate is used to create this comparison.
async function compareShots(fixedWait=false,autoplay=true){
  if(!selectedShot||busy||!player.ready)return
  const {n}=selectedShot
  const prior=recorded({n,rule:'before'})
  if(fixedWait)prior.policy=waitAfterTrigger(prior.policy)
  const fitted=recorded({n,rule:'after'})
  busy='Running both rules'
  notice=''
  renderUI()
  try{
    const before=await player.record(prior)
    const after=await player.record(fitted)
    if(!before.at(-1)?.result||!after.at(-1)?.result)throw Error('Simulator failed')
    selectedShot={n,rule:'after'}
    origin=names.after
    current=fitted
    title=task.value=describe(fitted.policy)
    useDiff=false
    patch=undefined
    setLocation()
    try{await player.compare(before,prior.policy,fixedWait)}
    catch{player.single()}
    player.playArchive(fitted,after,false,true)
    remember()
    if(player.comparing){
      window.history.replaceState(null,'',compareLink(n,true))
    }
    useDiff=player.comparing
    setTab(player.comparing&&(player.fixedWait||after.at(-1)?.step===1)?'program':'setup')
    if(player.fixedWait||!document.hidden)player.drop(autoplay&&!document.hidden)
    mobileFocus()
  }finally{
    busy=''
    renderUI()
  }
}
function compareLink(n:number,keepView=false){
  const url=new URL(keepView?location.href:location.origin+location.pathname)
  url.hash=''
  url.searchParams.delete('rule')
  url.searchParams.set('shot',n?String(n):'film')
  url.searchParams.set('compare',player.fixedWait?'wait':'1')
  url.searchParams.set('play','1')
  return url.href
}
function leaveRecord(){
  if(!selectedShot)return
  selectedShot=undefined
  setLocation()
}
function wallRaised(){
  const event=current.scenario.events.findLast(e=>e.kind==='barrier'&&e.tick<=player.index)
  return event?.kind==='barrier'&&event.up
}
function run(){
  if(player.result || player.comparing || player.hasStarted){
    player.load(current,true)
    renderUI()
  } else player.play()
}
function mobileFocus(){
  if(matchMedia('(max-width: 800px)').matches && window.scrollY>15) {
    el('arena').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'})
  }
}
function updatePanel(){
  const model=own?new URL(own.endpoint).hostname:undefined
  drawOutcome(player,busy,progress,!!abort)
  if(targetTab==='setup')drawInsight({player,origin,shot:selectedShot,patch,progress,busy,model:busy&&!abort?undefined:model,
    editing:edited()||!!own&&!player.result&&origin!=='Your model'&&!player.hasStarted})
  if(targetTab==='program')drawCode(current.policy,origin,patch,useDiff,player,selectedShot)
  if(targetTab==='history')drawHistory(history,no,player)
}
function updateInputs(){
  const s=current.scenario
  if(document.activeElement!==speed) {
    const change=s.events.findLast(e=>e.kind==='speed'&&e.tick<=player.index)
    speed.value=Math.round(100*(change?.kind==='speed'?change.speed:s.speed))
  }
  speed.valueLabel=((speed.value??0)/100).toFixed(2)+' m/s'
  text('speed-val',((speed.value??0)/100).toFixed(2)+' m/s')
  button('barrier').setAttribute('aria-pressed',String(wallRaised()))
  button('barrier').innerHTML=icon('BrickWall','icon')+t(wallRaised()?'Lower wall':'Raise wall')
}
function renderUI() {
  if(lesson.active){lesson.render(player);return}
  const s=current.scenario
  const active=player.hasStarted&&(!player.result||player.playing)
  const locked=!!busy||!player.ready
  el('rate').setAttribute('aria-label',t('Playback speed')+' '+el('rate').textContent)
  task.disabled=locked||active
  speed.disabled=locked||player.comparing||active&&s.track==='still'||!!player.result&&player.playing||(!s.twin&&!current.policy.steps.some(v=>v.cup==='blue'))
  updateInputs()
  text('source-text',t(own?'Key · this tab':edited()?'Local commands':origin==='AI patch'?'Saved AI patch':origin==='Starter'||origin==='On device'?'On device · No key needed':origin))
  button('reverse').innerHTML=icon('ArrowLeftRight','icon')+t(s.twin?'Reverse cups':'Reverse cup')
  button('provider').disabled=locked||active
  button('provider').innerHTML=icon('KeyRound','icon')+t(own?'Model settings':'Use my model')
  for(const b of document.querySelectorAll<HTMLButtonElement>('[data-track]')) {
    b.disabled=locked||active
    b.setAttribute('aria-pressed',String((s.track==='still'?'line':s.track)===b.dataset.track))
  }
  for(const name of ['examples','shuffle']) button(name).disabled=locked||active
  for(const name of ['reverse','barrier']) button(name).disabled=locked||player.comparing||!!player.result||(name==='reverse'&&(speed.disabled||s.track==='still'))
  for(const name of ['rewind','transport','share']) button(name).disabled=locked
  button('reset').disabled=locked
  html('history-tab', icon('History','icon')+t('Trials')+(no?' <span class="count">'+no+'</span>':''))
  updatePanel()
  const next=selectedShot?(selectedShot.n===0||player.fixedWait?'learn':
    !player.comparing&&selectedShot.rule!=='hand'&&player.frames.at(-1)?.step===1?'compare':'records'):origin==='AI patch'&&patch?.eval.accepted?'trap':patch?.fit&&patch.eval.accepted?'transfer':
    origin==='On device'&&current.policy.steps.some(v=>v.motion==='toss')&&s.twin&&!own?'learn':'again'
  action=abort?'cancel':busy?'busy':player.playing?'pause':active?'resume':edited()?'compile':
    player.result?(player.result.success||(selectedShot&&!own)?next:'repair'):own&&origin!=='Your model'?'compile':'run'
  if (player.result && !player.finished && !player.playing && !busy && !edited()) action='replay'
  if (player.error) action='reset'
  const titles:Record<Command,string>={
    run:'Run trial',compile:own?'Generate & run':'Build & run',pause:'Pause',resume:'Resume',reset:'Reload',
    repair:own?'Repair with my model':isPractice(current.policy)&&player.result?.reason==='Missed cup'?'Learn from this miss':player.result?.reason==='Blocked path'?'Test a detour':origin==='Starter'&&player.result?.reason==='Missed cup'?'Test AI patch':'Test local repair',
    compare:'Compare throws',records:'Replay the trials',trap:'Try the speed change',learn:'Teach the throw',transfer:'Try with two balls',
    busy:busy==='Running both rules'?busy:'Testing patch',cancel:'Cancel request',again:'New challenge',replay:'Resume replay'
  }
  const symbols={compare:'SplitSquareHorizontal',records:'History',run:'Play',compile:own?'CodeXml':'Play',repair:'ChartNoAxesCombined',learn:'ArrowRight',transfer:'ArrowRight',pause:'Pause',resume:'Play',replay:'Play',again:'Shuffle',trap:'ArrowRight',busy:'LoaderCircle',cancel:'X',reset:'RefreshCw'} as const
  mainButton.disabled=(!player.ready&&!player.error)||action==='busy'
  mainButton.innerHTML=icon(symbols[action],'icon')+t(titles[action])
  text('notice',t(notice))
}

async function generate(input:{task:string;previous?:Policy;failure?:unknown}) {
  if (!own) throw Error('Connect your own model first.')
  abort=new AbortController()
  const timer=window.setTimeout(()=>abort?.abort(),90_000)
  busy='Waiting for your model'
  notice=''
  renderUI()
  try {return await requestPolicy(own,{...input,twin:current.scenario.twin},abort.signal)}
  finally {
    window.clearTimeout(timer)
    busy='';abort=undefined
  }
}
async function compile() {
  const name=task.value.trim()
  if(!name) throw Error('Describe a task first, or choose an example.')
  const policy=own?await generate({task:name}):localPolicy(name,current.scenario.twin)
  const changed={...current.scenario,events:[]}
  select({scenario:changed,policy},own?'Your model':'On device',name,true)
  mobileFocus()
}

async function repair() {
  const previous:Trial={spec:structuredClone(current),origin,title,frames:player.frames,no}
  if(!player.result||player.result.success||previous.frames.length<2) return
  let candidate:Policy, explanation:string, candidateOrigin:Origin, fit:Patch['fit']
  player.pause()
  notice=''
  if(own){
    candidate=await generate({task:title,previous:current.policy,failure:trace(previous.frames)})
    candidateOrigin='Your model';explanation='Your model proposed a change from the recorded failure.'
  }else if(origin==='Starter' && player.result.reason==='Missed cup'){
    candidate=saved
    candidateOrigin='AI patch'
    explanation='The saved model patch adds fall time, velocity and acceleration to the predicted cup position.'
  }else{
    const local=proposeRepair(current.policy,player.frames)
    if(!local) {
      notice='No supported repair for that miss. Try a slower path or use your own model.'
      renderUI()
      return
    }
    candidate=local.policy;explanation=local.explanation;fit=local.fit;candidateOrigin='Local patch'
  }
  progress=0
  busy='Checking 1 of 6'
  renderUI()
  const {evaluation,frames}=await player.validate(current,candidate,()=>{
    progress++
    updatePanel()
  })
  patch={previous,candidate,origin:candidateOrigin,explanation,fit,eval:evaluation}
  useDiff=true
  if (!evaluation.accepted) {
    busy=''
    notice='Patch rejected. It missed the replay or broke a previously successful trial.'
    setTab('program')
    renderUI()
    return
  }
  const newProgram={policy:candidate,scenario:structuredClone(previous.spec.scenario)}
  leaveRecord()
  origin=candidateOrigin;current=newProgram
  try {await player.compare(previous.frames)}
  catch {player.single()}
  busy=''
  player.playArchive(current,frames,false,true)
  remember()
  player.drop()
  announce('Same inputs · slow motion')
  setTab('program');renderUI()
  mobileFocus()
}

function setModel(next?:Provider) {
  own=next
  renderUI()
}
function editPolicy(){
  if (busy||player.playing) return
  modal(t('Edit controller'),`<p class="bodytext">${t('Edit the bounded expressions below. Physics and success checks stay fixed.')}</p>
    <md-outlined-text-field type="textarea" rows="10" id="source-field" class="editor-code" spellcheck="false" aria-label="${t('Controller JSON')}"></md-outlined-text-field>
    <div id="form-info" role="alert"></div>
    <div class="dialog-footer"><md-text-button data-action="close">${t('Cancel')}</md-text-button><md-filled-button id="apply-code">${t('Load controller')}</md-filled-button></div>`)
  const field=el<HTMLElementTagNameMap['md-outlined-text-field']>('source-field')
  field.value=JSON.stringify(current.policy,null,2)
  el('apply-code').onclick=()=>{
    try{
      const policy=parsePolicy(field.value)
      select({scenario:current.scenario,policy},'Edited',describe(policy))
      dialog.close()
    }catch(e){text('form-info',t('Invalid program')+(e instanceof Error?' · '+e.message:''))}
  }
}

async function primary(){
  switch(action){
    case 'run':mobileFocus();run();break
    case 'compile':await compile();break
    case 'pause':player.pause();break
    case 'resume':case 'replay':player.play();break
    case 'repair':await repair();break
    case 'again':gallery();break
    case 'compare':await compareShots();break
    case 'records':records(startRecorded,selectedShot?.n);break
    case 'trap':startPreset('speed');break
    case 'learn':startPreset('learn');break
    case 'transfer':transfer();break
    case 'reset':location.reload();break
    case 'cancel':abort?.abort();break
  }
}
function trigger(name:string) {
  if(busy || player.error || !player.ready) return
  if(name==='barrier'){
    const up=!wallRaised()
    if (player.change({kind:'barrier',tick:1,up})) {
      leaveRecord()
      announce(up?'Wall rising':'Wall lowering')
      button('barrier').setAttribute('aria-pressed',String(up))
      button('barrier').innerHTML=icon('BrickWall','icon')+t(up?'Lower wall':'Raise wall')
    }
  }
  if(name==='reverse'){
    if (player.change({kind:'reverse',tick:1})) {leaveRecord();announce('Direction reversed')}
  }
  if(!player.hasStarted)player.play()
}
function menu(name:string) {
  const pane=name==='camera'?'camera-menu':name==='examples'?'examples':name==='language'?'locale-menu':name==='theme'?'theme-menu':'more-menu'
  const menu=el<HTMLElementTagNameMap['md-menu']>(pane)
  if(menu.open) {menu.close();return}
  if(name==='camera'){
    html(pane,Object.entries(views).map(([key,value])=>menuItem(t(value),'data-camera="'+key+'"',key===player.view)).join(''))
  }
  menu.show()
}

function copyCode(){
  navigator.clipboard.writeText(JSON.stringify(current.policy,null,2)).then(()=>toast('Controller copied'),()=>toast('Use Save JSON to export your code.'))
}
function save(){
  const a=document.createElement('a')
  const url=URL.createObjectURL(new Blob([JSON.stringify(current.policy,null,2)],{type:'application/json'}))
  a.href=url;a.download='controller.json';a.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
function expand() {
  const big=document.body.classList.toggle('expanded')
  button('expand').innerHTML=icon(big?'Minimize':'Maximize')
  button('expand').setAttribute('aria-label',t(big?'Exit expanded view':'Expand view'))
  button('expand').title=t(big?'Exit expanded view':'Expand view')
}

async function doAction(name:string){
  if(name==='tour'&&!busy&&!lesson.active){
    if(dialog.open)dialog.close()
    if(selectedShot&&player.comparing)setLocation()
    lesson.begin(player)
    mobileFocus()
    el('lesson-next').focus()
    return
  }
  if(lesson.active){
    if(name==='lesson'&&player.error){location.reload();return}
    if(name==='lesson'&&lesson.finished){startPreset('trick');return}
    if(name==='lesson'){lesson.advance(player);return}
    if(name==='leave'){
      lesson.leave(player)
      player.load(current)
      setTab('setup')
      renderUI()
      mainButton.focus({preventScroll:true})
      return
    }
    if(name==='rewind'){player.seek(0);return}
    if(name==='transport'){if(player.playing)player.pause();else player.play();return}
    if(name==='rate'){player.rate();return}
    if(['gallery','guide','results'].includes(name))player.pause()
  }
  if (busy && !['primary','close','expand','camera','zoom-in','zoom-out','recenter','theme','language'].includes(name)) return
  if (name==='primary') { await primary();return }
  switch(name){
    case 'close':dialog.close();break
    case 'gallery':gallery();break
    case 'random-layout':dialog.close();randomize();setTab('setup');break
    case 'guide':guide();break
    case 'results':results();break
    case 'records':records(startRecorded,selectedShot?.n);break
    case 'show-pair':startRecorded(11,'after');await compareShots();break
    case 'compare-original':await compareShots();break
    case 'demo':dialog.close();restore();player.play();mobileFocus();break
    case 'failure':startPreset('bend');break
    case 'share':
      if(selectedShot&&player.comparing)shareDialog(compareLink(selectedShot.n),player.fixedWait?'wait':true)
      else shareDialog(location.origin+location.pathname+pack(current))
      break
    case 'theme':case 'language':case 'menu':case 'camera':case 'examples':menu(name);break
    case 'expand':expand();break
    case 'zoom-in':player.zoom(1.14);break
    case 'zoom-out':player.zoom(1/1.14);break
    case 'recenter':player.camera('main');break
    case 'barrier':case 'reverse':trigger(name);break
    case 'transport':
      if(player.playing)player.pause()
      else if(edited() && !player.hasStarted){
        if(own)toast('Choose Generate & run to send your task.')
        else await compile()
      }
      else player.play()
      break
    case 'rewind':if(player.result)player.seek(0);else resetScene({...current.scenario,events:[]});break
    case 'watch':player.seek(0);player.play();break
    case 'drop':player.drop();break
    case 'rate':player.rate();break
    case 'provider':providers(own,setModel);break
    case 'reset':restore();break
    case 'shuffle':randomize();break
    case 'diff':useDiff=true;setTab('program');break
    case 'show-log':setTab('history');break
    case 'single':player.single();if(selectedShot)setLocation();renderUI();break
    case 'code':setTab('program');break
    case 'load-patch':select({scenario:current.scenario,policy:saved},'AI patch',defaultTitle());break
    case 'use-starter':select({scenario:current.scenario,policy:starter},'Starter',defaultTitle());break
    case 'toggle-diff':useDiff=!useDiff;updatePanel();break
    case 'copy-code':copyCode();break
    case 'download':save();break
    case 'edit-code':editPolicy();break
    case 'generate':await compile();break
  }
}
function report(error:unknown){
  notice=error instanceof Error?error.message:'The action could not be completed.'
  busy='';abort=undefined
  renderUI()
}
document.addEventListener('click',e=>{
  const target=(e.target as Element).closest<HTMLElement&{disabled?:boolean}>('[data-action],[data-camera],[data-example],[data-track],[data-language],[data-archive],[data-preset],[data-theme-choice]')
  if (!target || target.disabled) return
  const data=target.dataset
  if(data.action) {doAction(data.action).catch(report);return}
  if(data.themeChoice){window.dispatchEvent(new CustomEvent('setappearance',{detail:data.themeChoice}));return}
  if(data.language){localize(data.language as Locale);return}
  if(busy)return
  if(isChallenge(data.preset)){startPreset(data.preset);return}
  if(data.camera){player.camera(data.camera as ViewName);return}
  if(data.example!=null){
    task.value=localSamples(lang())[+data.example]
    if(task.value===title&&!own){
      try{ select({scenario:current.scenario,policy:localPolicy(title,current.scenario.twin)},'On device',title) }
      catch(err){report(err)}
    }
    renderUI()
    return
  }
  if(data.track){
    if(data.track==='draw') drawPanel(current.scenario,values=>changeTrack('draw',values))
    else changeTrack(data.track as Track)
    return
  }
  if(data.archive){
    const record=history[+data.archive]
    leaveRecord()
    patch=undefined;useDiff=false
    current=structuredClone(record.spec)
    origin=record.origin
    title=task.value=record.title
    notice=''
    player.playArchive(current,record.frames)
    renderUI()
  }
})
task.addEventListener('input',()=>{notice='';renderUI()})
document.addEventListener('advancedtask',event=>{
  const draft=(event as CustomEvent<string>).detail
  if(typeof draft!=='string'||!own||busy)return
  task.value=draft
  setTab('setup')
  notice=''
  renderUI()
})
speed.addEventListener('input',()=>{
  text('speed-val',((speed.value??0)/100).toFixed(2)+' m/s')
  speed.valueLabel=((speed.value??0)/100).toFixed(2)+' m/s'
})
speed.addEventListener('change',()=>{
  const v=(speed.value??0)/100
  if(player.hasStarted&&!player.result){
    if(player.change({kind:'speed',tick:1,speed:v})){leaveRecord();announce('Speed changed')}
  } else {
    resetScene({...current.scenario,speed:v,track:v===0?'still':current.scenario.track==='still'?'line':current.scenario.track,events:[]})
  }
})
document.addEventListener('keydown',e=>{
  if (dialog.open) return
  if(e.key==='Escape') {
    if(document.querySelector("md-menu[open]"))return
    if(document.body.classList.contains('expanded'))expand()
    return
  }
  if (!own && e.target===task && !e.shiftKey && e.key==='Enter' && !e.isComposing){
    e.preventDefault()
    if(!mainButton.disabled) mainButton.click()
    return
  }
  if(![document.body,el('stage'),el('arena')].includes(e.target as HTMLElement))return
  if(e.key===' '&&!e.repeat){e.preventDefault();button('transport').click()}
})
const tabs=el<HTMLElementTagNameMap['md-tabs']>('tabs')
tabs.addEventListener('change',()=>setTab(tabIds[tabs.activeTabIndex]??'setup'))
window.addEventListener('pagehide',()=>{
  own=undefined;abort?.abort()
  if(dialog.open)dialog.close()
  const key=document.getElementById('key-field') as HTMLElementTagNameMap['md-outlined-text-field']|null
  if(key)key.value=''
})
window.addEventListener('pageshow',e=>{if(e.persisted)renderUI()})
window.addEventListener('appearancechange',()=>{appearanceUI();player.theme(dark())})
if(lesson.active)lesson.begin(player)
else player.load(current)
renderUI()
