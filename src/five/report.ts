import {t,lang} from './words'
import {traceJSON} from './trace-json'
import {d} from './details'
import {$,esc,listen,reduce,outside,button} from './ui'
import {tasks,repo,newSeed,extraFor,type Task,type Challenge} from './model'
import {showSheet} from './sheets'
import {icon} from '../ui/icons'
import type {Trial} from './inspect'
import {editions,versions,editionUrl,fingerprint,firstHref,reelHref,type Edition} from './edition'
import {repairLabel} from './repair/words'

interface Cell{
  success:number,n:number,rate:number,wilson95?:number[]
  rows_sha256:string,gzip_sha256:string
}
interface Summary{cells:Record<string,Cell&{wilson95:number[]}>,episodes:number,policy_sha256:string}
type Choose=(task:Task,shifted:boolean,seed:number,challenge?:Challenge)=>void
const docs=repo+'/tree/main/five'
const methodUrl=lang.startsWith('zh')?repo+'/blob/main/five/README.zh-CN.md':docs
const key=(task:Task,shifted:boolean)=>task+(shifted?'-ood':'-standard')
const percent=(rate:number)=>(rate*100).toFixed(2)+'%'
const interventions={native:'native',blank:'blank',previous:'previous',frozen:'staticView',dim:'dim',stickers:'stickers',calibration:'skew'} as const
async function controls(el:HTMLElement,id:Edition){
  const draw=editions[id]
  try{
    const res=await fetch(draw.folder+'stress.json')
    if(!res.ok)throw Error()
    const study=await res.json()
    if(study.primary!==false||study.pilot!==false||study.episodes!==2240||
      study.policy_sha256!==fingerprint(id))throw Error()
    const rows=(group:readonly Task[])=>Object.entries(interventions).map(([mode,label])=>{
      const sum=group.reduce((n,k)=>{
        const row=study.tasks[k].counts[mode]
        if(row.n!==64||!Number.isInteger(row.success)||row.success<0||row.success>64)throw Error()
        return n+row.success
      },0)
      return `<tr><th scope="row">${d(label)}</th><td>${sum} / ${64*group.length}</td></tr>`
    }).join('')
    el.innerHTML=`<p>${d(id!==1?'secondCapture':'captureNote')}</p>
      <label class="whichTask">${d('task')}
        <select id="studyTask"><option value="all">${d('allTasks')}</option>
          ${tasks.map(k=>`<option value="${k}">${t(k)}</option>`).join('')}</select>
      </label>
      <table><thead><tr><th>${d('interventions')}</th><th>${d('captures')}</th></tr></thead>
      <tbody aria-live="polite">${rows(tasks)}</tbody></table><p>${d('cameraNote')}</p>
      <div class="sheetActions">${outside(repo+'/blob/main'+draw.project+'/evidence/REPLICATION.md',d('noteSource'))}
      ${outside(repo+'/tree/main'+draw.project+'/evidence/stress',d('stress'))}</div>`
    const pick=el.querySelector('select')!
    pick.onchange=()=>{
      const only=tasks.find(k=>k===pick.value)
      el.querySelector('tbody')!.innerHTML=rows(only?[only]:tasks)
    }
  }catch{el.textContent=d('none')}
}

// Choose a trial without favouring any ordinal or conditioning on its result.
function sample(n:number){
  const end=Math.floor(2**32/n)*n
  let x=newSeed()
  while(x>=end)x=newSeed()
  return x%n
}

type Select=number|'firstMiss'|undefined
const titleOf=(task:Task,shift:boolean)=>t(task)+' · '+t(shift?'shifted':'standard')

function trialURL(url:URL,name?:string,number?:number){
  url.searchParams.set('results','1')
  if(name)url.searchParams.set('cell',name)
  else url.searchParams.delete('cell')
  if(number)url.searchParams.set('trial',String(number))
  else url.searchParams.delete('trial')
  return url
}

function inspect(id:Edition,box:HTMLElement,task:Task,shift:boolean,rows:Trial[],cell:Cell,select:Select,choose?:Choose,supplement=false){
  const name=(supplement?'extra-':'')+key(task,shift)
  const heading=titleOf(task,shift)+(supplement?' · '+d(task==='earbuds'?'shellBadge':'wideBadge'):'')
  const missed=rows.filter(row=>!row.ok).map(row=>row.index+1)
  box.innerHTML=`<h3>${heading}</h3>
    <p class="note">${supplement?d('separateTest'):d('lower')+' '+cell.wilson95!.map(percent).join(' – ')}</p>
    ${missed.length?`<div class="missedRows" role="group" aria-label="${d('misses')}">
      <b>${d('misses')} · ${missed.length}</b><div id="missList"></div>
    </div>`:''}
    <div class="ordinal">
      <label for="entry">${d('ordinal')}</label>
      <input id="entry" type="number" min="1" max="${cell.n}" step="1" inputmode="numeric" required>
      <span>/ ${cell.n}</span>
      ${button('roll','Shuffle',d('random'))}
    </div>
    <div id="facts" aria-live="polite"></div>
    <details class="raw"><summary>${d('raw')} · JSON <small lang="en"></small></summary><pre tabindex="0" lang="en"></pre></details>
    <div class="sheetActions">
      <md-text-button id="trialCopy">${icon('Link2','icon')}${d('trialLink')}</md-text-button>
      ${choose?`<md-filled-tonal-button id="repeat">${d('rerun')}</md-filled-tonal-button>`:''}
    </div>
    <span id="copiedTrial" role="status"></span>
    <input id="trialURL" readonly aria-label="${t('link')}" hidden>
    ${choose?`<p class="note">${d('canDiffer')} ${d('downloadSize')}</p>`:''}`
  const entry=$<HTMLInputElement>('entry')
  const facts=$('facts')
  const json=box.querySelector('pre')!
  const index=box.querySelector('summary small')!
  const go=box.querySelector<HTMLElement&{disabled:boolean}>('#repeat')
  const copy=$<HTMLElement&{disabled:boolean}>('trialCopy')
  const fallback=$<HTMLInputElement>('trialURL')
  const copied=$('copiedTrial')
  const list=box.querySelector<HTMLElement>('#missList')
  function show(){
    const n=entry.valueAsNumber,row=rows[n-1]
    if(go)go.disabled=!row
    copy.disabled=!row
    fallback.hidden=true
    copied.textContent=''
    list?.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false')
    list?.querySelector(`[data-trial="${n}"]`)?.setAttribute('aria-pressed','true')
    entry.setAttribute('aria-invalid',String(!row))
    index.textContent=row?'· index '+row.index:''
    if(!row){
      facts.textContent=''
      json.textContent=''
      return
    }
    history.replaceState(null,'',trialURL(new URL(location.href),name,n))
    json.textContent=traceJSON(row)
    facts.innerHTML=`<b class="${row.ok?'':'missed'}">${icon(row.ok?'CircleCheck':'CircleX')}${d('recorded')} · ${row.ok?t('pass'):t('fail')}</b>
      <span>${t('seed')} ${row.seed}</span>
      <span>${row.views} ${row.views===1?d('imageOne'):t('photos')} · ${row.moves} ${t('actions')}${row.seconds==null?'':' · '+row.seconds.toFixed(2)+'s'}</span>`
    if(supplement&&row.intervention?.planned){
      const targets=row.intervention.planned.map(([,x,y])=>Math.atan2(x,-y)*180/Math.PI)
      for(const line of [d('forcePlan')+' · '+targets.map(a=>(a>0?'+':'')+a.toFixed(2)+'°').join(' / '),
        d('displacement')+' · '+row.score.pushes?.map(([letter,,mm])=>letter+' '+mm.toFixed(2)+' mm').join(' / ')]){
        const field=document.createElement('span')
        field.textContent=line
        facts.append(field)
      }
    }
    if(!supplement&&id===3&&shift&&row.index===0)
      facts.insertAdjacentHTML('beforeend',`<a id="trial3d" href="${firstHref}&task=${task}&lang=${lang}">${icon('Play')}${d('firstIn3D')}</a>`)
    if(id===2&&!row.ok&&name==='pens-ood'&&row.index===4278)
      facts.insertAdjacentHTML('beforeend',outside(repo+'/tree/main/five/analysis/pen',d('penCase')))
  }
  const set=(n:number)=>{entry.value=String(n);show()}
  if(list){
    list.innerHTML=missed.map(n=>`<button data-trial="${n}" aria-label="${d('ordinal')} ${n}" aria-pressed="false">#${n}</button>`).join('')
    list.onclick=e=>{
      const number=(e.target as HTMLElement).closest('button')?.dataset.trial
      if(number)set(Number(number))
    }
  }
  entry.oninput=show
  listen('roll',()=>set(sample(rows.length)+1))
  listen('trialCopy',async()=>{
    const n=entry.valueAsNumber
    if(!rows[n-1])return
    const link=trialURL(editionUrl(new URL('/five/',location.origin),id),name,n).href
    try{
      await navigator.clipboard.writeText(link)
      if(n===entry.valueAsNumber)copied.textContent=t('copied')
    }catch{
      if(n!==entry.valueAsNumber||!fallback.isConnected)return
      fallback.value=link
      fallback.hidden=false
      fallback.select()
    }
  })
  go?.addEventListener('click',()=>{
    const row=rows[entry.valueAsNumber-1]
    if(!row||!choose)return
    $<HTMLDialogElement>('sheet').close()
    choose(task,shift,row.seed,supplement?extraFor(task):undefined)
  })
  set(select==='firstMiss'?missed[0]:select??sample(rows.length)+1)
  const current=list?.querySelector<HTMLElement>('[aria-pressed=true]')
  if(current&&list)list.scrollTop=current.offsetTop
}

export async function showResults(choose:Choose|undefined,ablation:boolean,id:Edition,
    change:(edition:Edition)=>void,repair:()=>void,paint:()=>void){
  const draw=editions[id]
  const active=editionUrl(new URL(location.href),id)
  active.searchParams.set('results','1')
  history.replaceState(null,'',active)
  const requested=new URL(location.href).searchParams
  let controller:AbortController|undefined,scroll=0
  function closeCamera(){
    if(!controller)return
    controller.abort()
    controller=undefined
    const url=new URL(location.href)
    url.searchParams.delete('ablation')
    history.replaceState(null,'',url)
  }
  showSheet(d('goal'),'resultSheet',`
    <div id="primaryReport">
    <div class="switch chooseDraw" role="group" aria-label="${d('version')}">
      ${versions.map(n=>`<button id="draw${n}" aria-pressed="${id===n}"><span>${d(n===1?'originalVersion':n===2?'secondDraw':'thirdDraw')}</span><span>${editions[n].bytes} B</span></button>`).join('')}
    </div>
    ${id!==1?`<p>${d(id===2?'secondNote':'thirdNote')}</p>`:''}
    <p>${d('protocol')}</p>
    <section id="failedGroups" hidden aria-label="${d('misses')}"></section>
    <p role="alert" id="badTrial" hidden>${d('badTrial')}</p>
    <p class="note">${d('sampleHint')}</p>
    <section id="counts"><md-linear-progress indeterminate></md-linear-progress></section>
    ${id===3?`<div class="sheetActions"><md-filled-tonal-button id="firstFilm" href="${reelHref}&lang=${lang}">${icon('Play','icon')}${d('seeTakes')} · 16 s</md-filled-tonal-button>
      ${outside(repo+'/blob/main/five/frontier/SELECTION.md',d('ruleForTakes'))}</div>`:''}
    <section id="trialPeek" tabindex="-1" hidden></section>
    ${id===3?'<section id="expandedStudy"><md-linear-progress indeterminate></md-linear-progress></section>':''}
    <div class="linkCase">
      <md-filled-tonal-button id="resultRepair">${icon('SplitSquareHorizontal','icon')}${id===3?d('paintLink'):repairLabel}</md-filled-tonal-button>
      <md-text-button id="openCameraPair" ${id!==1?'hidden':''}>${icon('Camera','icon')}${d('compareCamera')}</md-text-button>
    </div>
    <p>${d('limited')}</p>
    <p>${d('variance')}</p>
    <details id="controls"><summary>${d('cameraTest')}</summary>
      <div id="controlRows"><md-linear-progress indeterminate></md-linear-progress></div>
    </details>
    <div class="sheetActions">${outside(repo+'/releases/tag/'+draw.tag,d('registration'))}
      ${outside(repo+'/tree/main'+draw.project+'/evidence/primary',d('receipts'))} ${outside(methodUrl,d('reference'))}
    </div></div>
    <div id="compareReport" hidden>
      <div id="cameraPair"></div>
      <div class="sheetActions">
        <md-text-button id="toResults">${icon('ChartNoAxesCombined','icon')}${t('results')}</md-text-button>
        ${outside('/five/camera/comparison.json','JSON')} ${outside(repo+'/blob/main/five/evidence/REPLICATION.md',d('noteSource'))}
      </div>
    </div>`,()=>{
      closeCamera()
      const url=new URL(location.href)
      for(const key of ['results','cell','trial'])url.searchParams.delete(key)
      history.replaceState(null,'',url)
    })
  const depart=(action:()=>void)=>{
    const sheet=$<HTMLDialogElement>('sheet')
    sheet.addEventListener('close',()=>window.setTimeout(action,0),{once:true})
    sheet.close()
  }
  for(const other of versions)if(other!==id)listen('draw'+other,()=>depart(()=>change(other)))
  listen('resultRepair',()=>depart(id===3?paint:repair))
  const harder=id===3?$('expandedStudy'):undefined
  const supplement=harder?import('./paint/extra').then(module=>module.extra(harder,true))
    .catch(()=>{harder.textContent=d('none');return undefined}):undefined
  const contents=$('contents'),main=$('primaryReport'),compare=$('compareReport'),pair=$('cameraPair')
  const sheet=$('sheet'),title=$('sheetTitle')
  function openCamera(){
    scroll=contents.scrollTop
    const url=new URL(location.href)
    url.searchParams.set('ablation','1')
    history.replaceState(null,'',url)
    main.hidden=true;compare.hidden=false
    sheet.classList.add('ablationSheet')
    title.textContent=d('cameraTest')
    contents.scrollTop=0
    $('closeSheet').focus({preventScroll:true})
    controller=new AbortController()
    const {signal}=controller
    pair.innerHTML=`<p role="status">${d('loading')}</p><md-linear-progress indeterminate></md-linear-progress>`
    void import('./ablation').then(module=>{
      if(!signal.aborted)return module.mountComparison(pair,signal)
    }).catch(e=>{
      if(signal.aborted)return
      console.warn(e)
      pair.innerHTML=`<p role="alert">${d('empty')}</p>`
    })
  }
  listen('openCameraPair',openCamera)
  listen('toResults',()=>{
    closeCamera()
    pair.replaceChildren()
    compare.hidden=true;main.hidden=false
    sheet.classList.remove('ablationSheet')
    title.textContent=d('goal')
    contents.scrollTop=scroll
    $('openCameraPair').focus()
  })
  if(ablation)openCamera()
  const box=$('counts'),peek=$('trialPeek')
  const extra=$<HTMLDetailsElement>('controls')
  const target=$('controlRows')
  extra.addEventListener('toggle',()=>{if(extra.open)void controls(target,id)},{once:true})
  let version=0
  try{
    const res=await fetch(draw.folder+'results.json')
    if(!res.ok)throw Error('No records')
    const {cells,episodes,policy_sha256}=await res.json() as Summary
    const more=await supplement??{}
    if(!box.isConnected)return
    if(episodes!==50000||policy_sha256!==fingerprint(id)||
       Object.keys(cells).length!==10)throw Error('Different experiment')
    const fmt=(k:Task,shift:boolean)=>{
      const name=key(k,shift),c=cells[name]
      if(c.n!==5000||!Number.isInteger(c.success)||c.success<0||c.success>c.n||
        c.rate!==c.success/c.n||!c.wilson95.every(n=>Number.isFinite(n)&&n>=0&&n<=1))throw Error()
      return `<td><button class="cellRate" id="cell-${name}" aria-expanded="false" aria-controls="trialPeek"
        aria-label="${titleOf(k,shift)} · ${percent(c.rate)} · ${c.success} / ${c.n}">
        <b>${percent(c.rate)}</b><span>${c.success} / ${c.n}</span></button></td>`
    }
    box.innerHTML=`<table><thead><tr><th>${d('task')}</th><th>${t('standard')}</th><th>${t('shifted')}</th></tr></thead><tbody>
      ${tasks.map(k=>`<tr><th scope="row">${t(k)}</th>${fmt(k,false)}${fmt(k,true)}</tr>`).join('')}
      </tbody></table>`
    const groups=$('failedGroups')
    const bad=$('badTrial')
    const selected=!ablation&&requested.get('results')==='1'?requested.get('cell'):null
    const number=requested.get('trial')
    if(!ablation&&(selected!==null||number!==null)){
      const valid=selected!==null&&(draw.plan.cells.includes(selected)||Object.hasOwn(more,selected))&&
        (number===null||(/^[1-9]\d{0,3}$/.test(number)&&Number(number)<=(cells[selected]??more[selected]).n))
      bad.hidden=valid
    }

    async function open(task:Task,shift:boolean,select?:Select,additional=false){
      const name=(additional?'extra-':'')+key(task,shift)
      const cell=additional?more[name]:cells[name]
      const toggle=$('cell-'+name)
      const request=++version
      const collapse=select===undefined&&toggle.getAttribute('aria-expanded')==='true'
      for(const b of main.querySelectorAll('button[aria-controls=trialPeek]'))b.setAttribute('aria-expanded','false')
      if(harder){
        if(additional)harder.after(peek)
        else harder.before(peek)
      }
      peek.hidden=collapse
      peek.replaceChildren()
      bad.hidden=true
      history.replaceState(null,'',trialURL(new URL(location.href),collapse?undefined:name,
        typeof select==='number'?select:undefined))
      if(collapse)return
      toggle.setAttribute('aria-expanded','true')
      peek.setAttribute('aria-label',titleOf(task,shift))
      peek.innerHTML=`<p role="status">${esc(d(additional?'checkExtra':'checkLog'))}</p><md-linear-progress indeterminate></md-linear-progress>`
      try{
        const {readCell}=await import('./inspect')
        if(request!==version||!box.isConnected)return
        const rows=await readCell(name,cell,policy_sha256)
        if(request!==version||!box.isConnected)return
        inspect(id,peek,task,shift,rows,cell,select,choose,additional)
      }catch(e){
        if(request!==version||!box.isConnected)return
        console.warn(e)
        peek.textContent=d('failedLog')
      }
      if(!main.hidden){
        peek.focus({preventScroll:true})
        peek.scrollIntoView({behavior:reduce.matches?'instant':'smooth',block:'start'})
      }
    }

    const total=Object.values(cells).reduce((n,c)=>n+c.n-c.success,0)
    if(total){
      groups.hidden=false
      groups.innerHTML=`<b>${icon('CircleX')}${d('misses')} · ${total} / ${episodes.toLocaleString(lang)}</b>`
    }
    for(const task of tasks)for(const shift of [false,true]){
      const name=key(task,shift)
      const missing=cells[name].n-cells[name].success
      $('cell-'+name).onclick=()=>void open(task,shift)
      if(missing){
        const button=document.createElement('button')
        button.innerHTML=`<span>${titleOf(task,shift)} · ${missing}</span>${icon('ChevronRight')}`
        button.setAttribute('aria-label',d('seeMisses')+' · '+button.textContent)
        button.setAttribute('aria-controls','trialPeek')
        button.onclick=()=>void open(task,shift,'firstMiss')
        groups.append(button)
      }
      if(bad.hidden&&selected===name)void open(task,shift,number===null?undefined:Number(number))
      if(Object.hasOwn(more,'extra-'+name)){
        const inspectExtra=$<HTMLButtonElement>('cell-extra-'+name)
        inspectExtra.disabled=false
        inspectExtra.onclick=()=>void open(task,shift,undefined,true)
        if(bad.hidden&&selected==='extra-'+name)void open(task,shift,number===null?undefined:Number(number),true)
      }
    }
  }catch{box.textContent=d('none')}
}
