import './style.css'
import {icon} from '../../ui/icons'
import {d} from '../details'
import {repo} from '../model'
import {showSheet} from '../sheets'
import {$,esc,listen,outside} from '../ui'
import {t} from '../words'
import {base,loadEvidence,modes,type Evidence,type Mode} from './evidence'
import {playback} from './playback'
import {r} from './words'
import {transferLabel} from '../transfer/words'

const panels=['sensor','contours','playback'] as const
type Panel=typeof panels[number]
type Actions={
  paint?:()=>void
  transfer?:()=>void
  run?:(seed?:number)=>void
  results?:()=>void
  film?:()=>void
}

function crop(e:Evidence,url:string,mode:Mode){
  const first=mode==='before'
  const {contours,grasp_px:[u,v]}=e.vision[mode]
  const subtitle=r(first?'merged':'apart')
  // Work in the sensor's own pixel coordinates. J and A fall outside the crop.
  const polygons=contours.map((points,i)=>
    `<polygon points="${points.join(' ')}" class="${first?'rpJoined':i===e.vision[mode].selected?'rpGreen':'rpGold'}"/>`).join('')
  return `<figure>
    <figcaption>${r(first?'original':'revised')}<span>${e[mode].policy_bytes} B</span></figcaption>
    <svg class="rpCrop" role="img" aria-label="${subtitle}" viewBox="389 531 264 165">
      <image href="${url}" width="1040" height="768"/>
      <g transform="translate(.5 .5)">${polygons}
        <g transform="translate(${u} ${v})" class="rpTarget">
          <circle r="9"/><path d="M-14 0H14M0 -14V14"/>
          <circle r="9"/><path d="M-14 0H14M0 -14V14"/>
        </g>
      </g>
    </svg>
    <div class="rpCaption">${subtitle}</div>
  </figure>`
}

function evidenceDetails(e:Evidence,transfer?:()=>void){
  const delta=e.after.policy_bytes-e.before.policy_bytes
  const diff=e.diff.trimEnd().split('\n').map(line=>{
    const kind=line.startsWith('+')?'rpAdd':line.startsWith('-')?'rpRemove':''
    return `<span class="${kind}">${esc(line)}</span>`
  }).join('\n')
  const trial=e.source.index+1
  const source=`/five/?results=1&cell=${e.cell}&trial=${trial}`
  return `<aside class="rpScore">
      <div>${r('score')} <strong>49,999 / 50,000</strong></div>
      <p>${r('scope')}</p>
      ${transfer?`<button id="rpTransfer">${transferLabel} ${icon('ChevronRight')}</button>`:''}
    </aside>
    <details>
      <summary>${r('patch')} <span>+${delta} B</span></summary>
      <p>${r('logic')}</p>
      <pre tabindex="0" aria-label="${r('patch')}"><code>${diff}</code></pre>
      <div class="sheetActions">${outside(repo+'/blob/main/five/policy.py',r('original'))}
        ${outside(repo+'/blob/main/five/next/policy.py',r('revised'))}</div>
    </details>
    <details>
      <summary>${r('evidence')}</summary>
      <p>${r('matched')}</p>
      <table>
        <thead><tr><th scope="col">${r('scoreError')} (mm)</th><th scope="col">${r('original')}</th><th scope="col">${r('revised')}</th></tr></thead>
        <tbody>${[...'JEPA'].map((letter,i)=>`<tr><th scope="row">${letter}</th>
          ${modes.map(mode=>`<td>${e[mode].result.score.error_mm[i].toFixed(3)}</td>`).join('')}</tr>`).join('')}</tbody>
      </table>
      <p>${t('shoves')} · ${t('standard')} · ${t('seed')} ${e.source.seed}</p>
      <div class="sheetActions">
        ${outside(source,r('source')+' #'+trial)}
        ${outside(base+'comparison.json','JSON')}
        ${outside(repo+'/blob/main/tools/five/repair/record.py',r('verify'))}
      </div>
    </details>`
}

function nextSteps({run,results,film,paint}:Actions){
  if(!run&&!results&&!film)return ''
  return `<div class="rpNext">
    ${run?`<p>${r('browser')}</p>
      <div class="rpChoices">
        <md-filled-tonal-button id="rpFresh">${icon('Shuffle','icon')}${r('fresh')}</md-filled-tonal-button>
        <md-outlined-button id="rpRetry">${r('retry')}</md-outlined-button>
      </div>`:''}
    ${results||film?`<div class="rpChoices">
      ${results?`<md-text-button id="rpResults">${icon('ChartNoAxesCombined','icon')}${r('nextTest')}</md-text-button>`:''}
      ${film?`<md-text-button id="rpFilm">${icon('Play','icon')}${d('film')}</md-text-button>`:''}
      ${paint?`<md-text-button id="rpPaint">${d('paintLink')}${icon('ChevronRight','icon')} </md-text-button>`:''}
    </div>`:''}
  </div>`
}

function leave(callback:()=>void){
  const sheet=$<HTMLDialogElement>('sheet')
  // Let the current sheet release its contexts and the host resume its player
  // before a callback may open another modal on this same dialog element.
  sheet.addEventListener('close',()=>window.setTimeout(callback,0),{once:true})
  sheet.close()
}

async function render(signal:AbortSignal,actions:Actions){
  const {evidence:e,url}=await loadEvidence(signal)
  signal.throwIfAborted()
  const photo=`${r('fifth')} · ${e.split_s.toFixed(2)} s`
  $('contents').innerHTML=`
    <p class="rpIntro">${r('intro')}</p>
    <div class="rpSwitch" role="group" aria-label="${r('title')}">
      ${panels.map(key=>`<button id="rp-${key}" type="button" aria-controls="rpPanel-${key}" aria-pressed="${key==='contours'}">${r(key)}</button>`).join('')}
    </div>
    <section id="rpPanel-sensor" hidden>
      <img class="rpRaw" src="${url}" alt="${r('rawAlt')}" width="1040" height="768">
      <div class="rpLegend">${photo} ${outside(base+e.before.images[e.vision.image].file,'PNG · 1040 × 768')}</div>
    </section>
    <section id="rpPanel-contours">
      <div class="rpGrid">${modes.map(mode=>crop(e,url,mode)).join('')}</div>
      <div class="rpLegend"><span>${photo}</span><span>${icon('Crosshair')} ${r('target')}</span></div>
    </section>
    <section id="rpPanel-playback" hidden><div id="repairPlayback"></div></section>
    <div class="rpActions" id="rpActions">
      <md-filled-button id="rpCompare">${icon('Play','icon')}${r('compare')}</md-filled-button>
      <md-text-button id="rpOutcome">${r('outcome')}</md-text-button>
    </div>
    ${evidenceDetails(e,actions.transfer)}
    ${nextSteps(actions)}`
  const pair=playback(e,signal)
  function choose(key:Panel,target:'end'|'split'|'play'='split'){
    for(const id of panels){
      $('rp-'+id).setAttribute('aria-pressed',String(key===id))
      $('rpPanel-'+id).hidden=key!==id
    }
    $('rpActions').hidden=key==='playback'
    if(key==='playback'){
      $('rp-playback').focus({preventScroll:true})
      void pair.open(target)
    }else pair.hide()
  }
  for(const key of panels)listen('rp-'+key,()=>choose(key))
  listen('rpCompare',()=>choose('playback','play'))
  listen('rpOutcome',()=>choose('playback','end'))
  const {run,results,film}=actions
  if(run){
    listen('rpFresh',()=>leave(()=>run()))
    listen('rpRetry',()=>leave(()=>run(e.source.seed)))
  }
  if(results)listen('rpResults',()=>leave(results))
  if(film)listen('rpFilm',()=>leave(film))
  if(actions.transfer)listen('rpTransfer',()=>leave(actions.transfer!))
  if(actions.paint)listen('rpPaint',()=>leave(actions.paint!))
}

function address(open:boolean){
  const url=new URL(location.href)
  if(open)url.searchParams.set('repair','1')
  else url.searchParams.delete('repair')
  history.replaceState(history.state,'',url)
}

export function showRepair(onRun?:Actions['run'],onResults?:Actions['results'],onFilm?:Actions['film'],transfer?:Actions['transfer'],paint?:Actions['paint']){
  const ctrl=new AbortController()
  showSheet(r('title'),'repairSheet',`<p role="status">${d('loading')}</p><md-linear-progress indeterminate></md-linear-progress>`,()=>{
    ctrl.abort()
    address(false)
  })
  address(true)
  void render(ctrl.signal,{run:onRun,results:onResults,film:onFilm,transfer,paint}).catch(()=>{
    if(!ctrl.signal.aborted)$('contents').innerHTML=`<p role="alert">${r('unavailable')}</p>`
  })
}
