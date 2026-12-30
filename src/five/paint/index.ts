import './style.css'
import {showSheet} from '../sheets'
import {$,listen,outside} from '../ui'
import {icon} from '../../ui/icons'
import {t} from '../words'
import {d} from '../details'
import {w} from './words'
import {newSeed,repo,type Challenge} from '../model'
import type {Edition} from '../edition'
import {extra} from './extra'
import {compare,load,folder,type Mode} from './pixels'

type Run=(id:Edition,seed:number,kind:Challenge|undefined,shift:boolean)=>void

function address(index?:number,mode?:Mode){
  const url=new URL(location.href)
  for(const k of ['paint','layout','contrast'])url.searchParams.delete(k)
  if(index!==undefined){
    url.searchParams.set('paint','1')
    if(index)url.searchParams.set('layout',String(index+1))
    if(mode!=='shell')url.searchParams.set('contrast',mode!)
  }
  history.replaceState(history.state,'',url)
}
function leave(action:()=>void){
  const el=$<HTMLDialogElement>('sheet')
  el.addEventListener('close',()=>window.setTimeout(action,0),{once:true})
  el.close()
}
const modes=['native','shell','delta'] as const
export function showPaint(run:Run|undefined,results:()=>void,film:()=>void,repair:()=>void){
  const params=new URL(location.href).searchParams
  const raw=Number(params.get('layout'))
  let index=Number.isInteger(raw)&&raw>=1&&raw<=128?raw-1:0
  let mode:Mode=modes.find(x=>params.get('contrast')===x)??'shell'
  const ctrl=new AbortController(),{signal}=ctrl
  let controller:AbortController|undefined
  showSheet(w('title'),'paintSheet',`
    <p class="paintIntro">${w('intro')}</p>
    <div class="paintSelectors">
      <div class="switch" role="group" aria-label="RGB">
        ${modes.map(key=>`<button type="button" id="paint-${key}" disabled aria-pressed="${mode===key}">${w(key)}</button>`).join('')}
      </div>
      <label class="pickLayout">
        <span id="layoutNum">#${index+1} / 128</span>${icon('ChevronDown')}
        <select id="whichPaint" disabled aria-label="${w('select')}">
          ${Array.from({length:128},(_,j)=>`<option value="${j}" ${j===index?'selected':''}>#${j+1} · ${t(j<64?'standard':'shifted')}</option>`).join('')}
        </select>
      </label>
    </div>
    <div id="photoPair" aria-busy="true">
      <div class="duo paintCrops">${[0,1].map(k=>`<figure><canvas id="port${k}" width="544" height="416" role="img" aria-label="RGB ${k+1} · ${w('crop')}"></canvas><figcaption></figcaption></figure>`).join('')}</div>
      <div class="paintDetails"><output id="impact" aria-live="polite">${d('loading')}</output><div id="openRaw"></div></div>
    </div>
    <table class="paintTable">
      <thead><tr><th scope="col">${w('trials')}</th><th scope="col">${w('native')}</th><th scope="col">${w('shell')}</th></tr></thead>
      <tbody>
        <tr><th scope="row">4,405 B · ${w('before')}</th><td>128 / 128</td><td class="paintMiss">0 / 128</td></tr>
        <tr><th scope="row">4,740 B · ${w('after')}</th><td>128 / 128</td><td>128 / 128</td></tr>
      </tbody>
    </table>
    <p class="note">${w('repeat')}</p>
    <div class="sheetActions paintActions">
      <md-filled-tonal-button id="paintFilm">${icon('Play','icon')}${d('film')} · 12 s</md-filled-tonal-button>
      <md-text-button id="paintReport">${icon('ChartNoAxesCombined','icon')}${w('report')}</md-text-button>
    </div>
    <p>${w('why')}</p>
    <details class="shapeRule" id="paintRule">
      <summary>${w('read')}</summary>
      <div id="ruleDetail"><md-linear-progress indeterminate></md-linear-progress></div>
    </details>
    ${run?`<section class="paintLocal">
      <h3>${w('try')}</h3>
      <p class="note" id="paintSeed"></p>
      <div class="paintButtons">
        <md-outlined-button id="paintOld" disabled>${d('launch')} · 4,405 B</md-outlined-button>
        <md-filled-button id="paintNew" disabled>${d('launch')} · 4,740 B</md-filled-button>
      </div>
      <p class="note">${t('transfer')} ${w('local')}</p>
    </section>`:''}
    <p class="note">${w('known')}</p>
    <div class="sheetActions">
      ${outside(repo+'/tree/main/five/analysis/cue',w('source'))}
      ${outside(repo+'/blob/main/tools/five/frontier/REVISIT.md',d('reference'))}
      ${outside(repo+'/blob/five-prereg-3/five/frontier/policy.py','policy.py')}
    </div>
    <section id="extraGroups"><md-linear-progress indeterminate></md-linear-progress></section>
    ${run?`<div class="sheetActions">
      <md-outlined-button id="paintDisks">${w('randomShell')}</md-outlined-button>
      <md-outlined-button id="paintPush">${w('randomWide')}</md-outlined-button>
    </div>`:''}
    <div class="sheetActions"><md-text-button id="paintFirst">${icon('History','icon')}${w('first')}</md-text-button></div>`,
    ()=>{ctrl.abort();controller?.abort();address()})
  listen('paintFilm',()=>leave(film))
  listen('paintReport',()=>leave(results))
  listen('paintFirst',()=>leave(repair))
  const rule=$<HTMLDetailsElement>('paintRule')
  let showRule:((index:number)=>string)|undefined
  rule.addEventListener('toggle',async()=>{
    if(!rule.open||signal.aborted)return
    try{
      const {measurements}=await import('./shapes')
      showRule=await measurements(signal)
      if(!signal.aborted)$('ruleDetail').innerHTML=showRule(index)
    }catch{
      if(!signal.aborted)$('ruleDetail').textContent=d('empty')
    }
  },{once:true})
  void extra($('extraGroups'))
  address(index,mode)
  if(run){
    listen('paintDisks',()=>leave(()=>run(3,newSeed(),'shell',true)))
    listen('paintPush',()=>leave(()=>run(3,newSeed(),'wide',true)))
  }

  const fail=()=>{
    if(signal.aborted)return
    $('photoPair').setAttribute('data-error','')
    $('impact').textContent=d('empty')
    $('photoPair').setAttribute('aria-busy','false')
  }
  void load(signal).then(pairs=>{
    signal.throwIfAborted()
    let picture:Awaited<ReturnType<typeof compare>>|undefined
    const pick=$<HTMLSelectElement>('whichPaint')
    const buttons=run?['paintOld','paintNew']: []
    function redraw(){
      address(index,mode)
      for(const key of modes)$('paint-'+key).setAttribute('aria-pressed',String(key===mode))
      const info=picture
      if(!info)return
      const row=pairs[index]
      for(const [j,group] of info.groups.entries()){
        const el=$<HTMLCanvasElement>('port'+j)
        info.draw(el,j,mode)
        el.nextElementSibling!.textContent=group.n+' px'
        el.setAttribute('aria-label',w('crop')+' '+w(mode)+' · '+group.n+' px')
      }
      $('impact').textContent=info.count+' / 798,720 '+w('pixel')
      $('openRaw').innerHTML=outside(folder+row.native.file,w('native'))+outside(folder+row.shell.file,w('shell'))
      if(run)$('paintSeed').textContent=[t(row.shifted?'shifted':'standard'),w(mode==='native'?'native':'shell'),t('seed')+' '+row.seed].join(' · ')
      $('photoPair').setAttribute('aria-busy','false')
      for(const name of buttons)$(name).removeAttribute('disabled')
    }
    async function select(){
      controller?.abort()
      const token=controller=new AbortController()
      const pair=pairs[index]
      picture=undefined
      if(showRule)$('ruleDetail').innerHTML=showRule(index)
      address(index,mode)
      $('layoutNum').textContent='#'+(index+1)+' / 128'
      $('photoPair').setAttribute('aria-busy','true')
      $('photoPair').removeAttribute('data-error')
      for(const n of [0,1]){
        const el=$<HTMLCanvasElement>('port'+n)
        el.getContext('2d')?.clearRect(0,0,el.width,el.height)
        el.nextElementSibling!.textContent=''
        el.removeAttribute('aria-label')
      }
      $('openRaw').replaceChildren()
      $('impact').textContent=d('loading')
      if(run)$('paintSeed').textContent=''
      for(const name of buttons)$(name).setAttribute('disabled','')
      try{
        const pic=await compare(pair,token.signal)
        if(signal.aborted||token.signal.aborted)return
        picture=pic
        redraw()
      }catch(e){if(!token.signal.aborted){console.warn(e);fail()}}
    }
    pick.onchange=()=>{index=Number(pick.value);void select()}
    pick.disabled=false
    for(const name of modes){
      listen('paint-'+name,()=>{mode=name;redraw()})
      $('paint-'+name).removeAttribute('disabled')
    }
    if(run)for(const [j,name] of buttons.entries())listen(name,()=>{
      if(!picture)return
      const row=pairs[index]
      leave(()=>run(j===0?2:3,row.seed,mode==='native'?undefined:'shell',row.shifted))
    })
    return select()
  }).catch(e=>{if(!signal.aborted){console.warn(e);fail()}})
}
