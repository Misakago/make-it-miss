import '../repair/style.css'
import {traceJSON} from '../trace-json'
import './style.css'
import {gunzipSync} from 'fflate'
import {$,outside,listen,setText,reduce} from '../ui'
import {repo,dataOf,type Result} from '../model'
import {fingerprint} from '../edition'
import {showSheet} from '../sheets'
import {readReplay} from '../replay5/format'
import {repairLabel} from '../repair/words'
import {comparisonPlayer} from '../repair/playback'
import {w} from './words'
import {t} from '../words'
import {d} from '../details'
import {icon} from '../../ui/icons'

type Row=Result&{index:number,row_sha256:string,action_sha256:string,frames:string[][],pulses:number[][],contact:{steps:number}}
type Key='old'|'new'
type Pair=Record<Key,Row>
type Run={result:Row,file:string,sha256:string,frames_sha256:string,frames:number,changed_on_replay:string[]}
type RecordPair=Record<Key,Run>&{index:number,seed:number,split_s:number,first_different_action:number,shared_views:number}
type Manifest={schema:string,summary_sha256:string,pairs:RecordPair[]}
const wanted=[6,189,272]
const names=['old','new'] as const
const base='/five/transfer/'
const manifest='0dd9bd13e3d97aabe69c1bd76a034aa0f95c5711f7c39ab4b409ac05daa67562'
const archive='4d52b9573568a72563da8c3750360361a3e82114427ff547e6d33cebd9619ddf'
const summary='889c00f6841a4ab5b3edc3ed85f6ab24eb3aadf97d0da23bedeec10d46679ac2'
const followup={summary:'92a2b289a349c518bc88141d7c621c90b77f5a55be9af73bd3a5696030754078',archive:'6b33546f790ef0b8c2545ad313be37a91e3b7ed32bc382638f9939c3f5731963',manifest:'c338e9177132181529de082563693f8274cc647ef15a1d80ee5a4634786cdd60'}
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b)
function check(ok:unknown){if(!ok)throw Error('Invalid paired record')}
async function verified(url:string,expected:string,signal:AbortSignal){
  const response=await fetch(url,{signal,redirect:'error',mode:'same-origin'})
  check(response.ok)
  const data=await response.arrayBuffer()
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',data))
  check([...digest].map(x=>x.toString(16).padStart(2,'0')).join('')===expected)
  return new Uint8Array(data)
}
async function records(signal:AbortSignal){
  const [gz,meta]=await Promise.all([
    verified('/five/next/records/transfer.bin',archive,signal),
    verified(base+'manifest.json',manifest,signal)
  ])
  const text=new TextDecoder('utf8',{fatal:true})
  const pairs=text.decode(gunzipSync(gz)).trimEnd().split('\n').map(line=>JSON.parse(line) as Pair)
  const replay=JSON.parse(text.decode(meta)) as Manifest
  check(pairs.length===320&&replay.schema==='five-transfer-replay-v1'&&replay.summary_sha256===summary)
  const groups={gains:0,losses:0,both:0,neither:0}
  const demos:number[]=[]
  const seeds=new Set<number>()
  for(const [i,pair] of pairs.entries()){
    const {old:a,new:b}=pair
    check(a.task==='shoves'&&b.task===a.task&&a.shifted===false&&b.shifted===false&&a.index===i&&b.index===i)
    check(a.policy_sha256===fingerprint(1)&&b.policy_sha256===fingerprint(2))
    check(Number.isSafeInteger(a.seed)&&a.seed===b.seed&&!seeds.has(a.seed))
    seeds.add(a.seed)
    check(typeof a.ok==='boolean'&&typeof b.ok==='boolean'&&a.frames.length&&same(a.frames[0],b.frames[0])&&same(a.pulses,b.pulses))
    if(!a.ok&&b.ok&&groups.gains===0||a.ok&&!b.ok)demos.push(i)
    groups[category(pair)]++
  }
  check(same(groups,{gains:33,losses:2,both:262,neither:23})&&same(demos,wanted))
  check(same(replay.pairs.map(p=>p.index),wanted))
  for(const pair of replay.pairs){
    for(const k of names){
      check(same(pairs[pair.index][k],pair[k].result))
      check(pair[k].file===String(pair.index).padStart(3,'0')+'-'+k+'.r5z')
    }
  }
  return {pairs,groups,replay:replay.pairs}
}

function category(p:Pair){
  return p.old.ok?(p.new.ok?'both':'losses'):(p.new.ok?'gains':'neither')
}
// The first comparison is prospective. The next comparison revisits those
// same 320 starts. Never replace a score from one study with the other.
type Revisit={before:Row,after:Row,index:number}
type Third={schema:string,summary_sha256:string,manifest_sha256:string,
  pairs:Array<Pick<RecordPair,'seed'|'index'|'split_s'|'shared_views'|'first_different_action'>&{
    before:{sha256:string},third:Run
  }>}
async function nextRecords(signal:AbortSignal,prior:Awaited<ReturnType<typeof records>>){
  const [bin,meta]=await Promise.all([
    verified('/five/frontier/clearance.bin',followup.archive,signal),
    verified(base+'third.json',followup.manifest,signal)
  ])
  const decoder=new TextDecoder('utf8',{fatal:true})
  const raw=decoder.decode(gunzipSync(bin)).trimEnd().split('\n').map(line=>JSON.parse(line) as Revisit)
  const item=JSON.parse(decoder.decode(meta)) as Third
  check(raw.length===320&&item.schema==='five-clearance-replay-v1'&&item.summary_sha256===followup.summary&&
    item.manifest_sha256===manifest&&same(item.pairs.map(p=>p.index),wanted))
  const groups={gains:0,losses:0,both:0,neither:0}
  let contact=0
  const pairs=raw.map(({before:a,after:b,index},i)=>{
    const priorRow=prior.pairs[i].new
    check(index===i&&a.index===i&&b.index===i&&a.task==='shoves'&&b.task===a.task&&a.seed===b.seed&&
      a.seed===priorRow.seed&&a.shifted===false&&b.shifted===false)
    check(a.policy_sha256===fingerprint(2)&&b.policy_sha256===fingerprint(3))
    check(same(a.frames[0],b.frames[0])&&same(a.pulses,b.pulses)&&same(a.pulses,priorRow.pulses))
    check(a.action_sha256===priorRow.action_sha256&&a.ok===priorRow.ok&&same(a.score,priorRow.score))
    check(b.ok===true&&b.contact.steps===0)
    if(a.contact.steps>0)contact++
    const pair={old:a,new:b}
    groups[category(pair)]++
    return pair
  })
  check(contact===109&&same(groups,{gains:25,losses:0,both:295,neither:0}))
  const replay=item.pairs.map(({before,third,...rec},j)=>{
    const old=prior.replay[j].new
    const row=pairs[rec.index].new
    check(old.sha256===before.sha256&&rec.seed===row.seed&&third.file==='third-'+(rec.index+1)+'.r5z')
    check(third.result.row_sha256===row.row_sha256&&same(third.result.score,row.score)&&
      third.result.action_sha256===row.action_sha256&&third.result.policy_sha256===fingerprint(3))
    return {...rec,old,new:third}
  })
  return {pairs,groups,replay}
}
async function load(pair:RecordPair,signal:AbortSignal,frontier:boolean){
  const traces=await Promise.all(names.map(async k=>{
    const rec=pair[k]
    const trace=await readReplay(base+rec.file,rec.sha256,signal)
    const {header}=trace,fields=header.meta,meta=dataOf(header)
    const third=frontier&&k==='new'
    check(fields.experiment===(third?'five-clearance-replay-v1':'five-transfer-replay-v1')&&
      fields.condition===(third?'third':frontier?'new':k)&&fields.index===pair.index)
    check(fields.source_row_sha256===rec.result.row_sha256&&header.frames_sha256===rec.frames_sha256&&header.frames===rec.frames)
    check(meta.result.ok===rec.result.ok&&same(meta.result.score,rec.result.score)&&meta.result.seed===pair.seed)
    const result=meta.result as Row
    check(result.action_sha256===rec.result.action_sha256&&result.policy_sha256===rec.result.policy_sha256)
    return trace
  }))
  const [a,b]=traces.map(trace=>dataOf(trace.header).actions)
  const i=a.findIndex((cmd,j)=>cmd.some((x,n)=>x!==b[j]?.[n]))
  check(i===pair.first_different_action&&a[i][0]===pair.split_s&&b[i][0]===pair.split_s)
  signal.throwIfAborted()
  return traces
}

function address(pair?:number,frontier=false){
  const url=new URL(location.href)
  if(frontier)url.searchParams.set('step','3')
  else url.searchParams.delete('step')
  if(pair===undefined){
    url.searchParams.delete('transfer')
    url.searchParams.delete('pair')
  }else{
    url.searchParams.set('transfer','1')
    url.searchParams.set('pair',String(pair))
  }
  history.replaceState(null,'',url)
}

async function render(signal:AbortSignal,back:()=>void,frontier:boolean,switchStage:(next:boolean)=>void){
  const first=await records(signal)
  const {pairs,groups,replay}=frontier?await nextRecords(signal,first):first
  signal.throwIfAborted()
  const list=['gains','losses','both','neither'] as const
  const original=groups.losses+groups.both,revised=groups.gains+groups.both
  const initial=Number(new URL(location.href).searchParams.get('pair'))
  const selected=Number.isInteger(initial)&&initial>0&&initial<=pairs.length?initial-1:wanted[frontier?1:0]
  $('contents').innerHTML=`
    <div class="switch compareEdits" role="group" aria-label="${d('version')}">
      <button id="tier2" aria-pressed="${!frontier}">${w('colorStage')}</button>
      <button id="tier3" aria-pressed="${frontier}">${w('orderStage')}</button>
    </div>
    <p>${w(frontier?'orderNote':'notes')}</p>
    <div class="transferLead">
      <strong><small>${w('passed')}</small> ${original} → ${revised} <small>/ 320</small></strong>
      <div class="pairStats">${list.map(k=>`<span class="${k}">${w(k)} <b>${groups[k]}</b></span>`).join('')}</div>
    </div>
    <p class="promptPair">${w(frontier?'orderPick':'pick')}</p>
    <div class="rpSwitch" role="group" aria-label="${w('pair')}">
      ${replay.map(rec=>`<button id="transfer-${rec.index+1}">#${rec.index+1} · ${w(category(pairs[rec.index]))}</button>`).join('')}
    </div>
    <section id="repairPlayback"></section>
    ${frontier?'<div class="pushTimeline" id="pushTimeline"></div>':''}
    <details id="allPairs">
      <summary>${w('raw')}</summary>
      <div id="pairMap" aria-hidden="true">${pairs.map(row=>`<i class="${category(row)}"></i>`).join('')}</div>
      <div class="ordinal">
        <label for="entry">${w('pair')}</label>
        <input id="entry" type="number" min="1" max="320" step="1" inputmode="numeric" required>
        <span>/ 320</span>
      </div>
      <div id="peekPair" aria-live="polite"></div>
      <details class="raw"><summary>${d('raw')} · JSON</summary><pre tabindex="0" id="pairJson" lang="en"></pre></details>
    </details>
    <p class="note">${w(frontier?'orderLimit':'limit')}</p>
    <div class="sheetActions">
      <md-text-button id="transferBack">${icon('ChevronRight','icon')}${repairLabel}</md-text-button>
      ${outside(repo+(frontier?'/tree/main/five/analysis/clearance':'/tree/main/five/next/evidence/transfer'),d('receipts'))}
      ${outside(base+(frontier?'third':'manifest')+'.json','JSON')}
    </div>`
  const entry=$<HTMLInputElement>('entry'),details=$<HTMLDetailsElement>('allPairs')
  let active:AbortController|undefined
  signal.addEventListener('abort',()=>active?.abort(),{once:true})
  function inspect(i:number){
    const row=pairs[i]
    entry.setAttribute('aria-invalid',String(!row))
        setText('pairJson',row?traceJSON(row):'')
    setText('peekPair',row?`${t('seed')} ${row.old.seed} · ${t(row.old.ok?'pass':'fail')} → ${t(row.new.ok?'pass':'fail')}`:'')
    const grid=$('pairMap')
    grid.querySelector('.point')?.classList.remove('point')
    if(row){
      grid.children[i].classList.add('point')
      address(i+1,frontier)
    }
  }
  function compare(index:number){
    const current=replay.findIndex(p=>p.index===index)
    const rec=replay[current]
    active?.abort()
    const child=active=new AbortController()
    const note=frontier?w('physical'):w((['one','two','three'] as const)[current])
    for(const option of replay)$('transfer-'+(option.index+1)).setAttribute('aria-pressed',String(index===option.index))
    const data={before:rec.old,after:rec.new,split_s:rec.split_s}
    const labels:[string,string]=frontier?['4,405 B','4,740 B']:['4,050 B','4,405 B']
    const player=comparisonPlayer({...data,labels,overview:frontier},child.signal,()=>load(rec,child.signal,frontier),note)
    if(frontier){
      const table=$('pushTimeline')
      table.replaceChildren()
      for(const [i,mode] of names.entries()){
        const side=document.createElement('div')
        side.textContent=labels[i]
        side.append(document.createElement('br'))
        for(const [k,s] of pairs[index][mode].score.pushes??[]){
          const el=document.createElement('span')
          el.textContent=k+' · '+s.toFixed(2)+' s'
          side.append(el)
        }
        table.append(side)
      }
    }
    void player.open(frontier?(reduce.matches?'end':'play'):'split')
    entry.value=String(index+1)
    inspect(index)
  }
  for(const record of replay)listen('transfer-'+(record.index+1),()=>compare(record.index))
  entry.oninput=()=>inspect(entry.valueAsNumber-1)
  compare(wanted.includes(selected)?selected:wanted[0])
  if(!wanted.includes(selected)){
    entry.value=String(selected+1)
    inspect(selected)
    details.open=true
  }
  listen(frontier?'tier2':'tier3',()=>switchStage(!frontier))
  listen('transferBack',()=>{
    const sheet=$<HTMLDialogElement>('sheet')
    sheet.addEventListener('close',()=>window.setTimeout(back,0),{once:true})
    sheet.close()
  })
}
export function showTransfer(back:()=>void){
  let ctrl=new AbortController()
  showSheet(w('title'),'repairSheet transferSheet',`<p role="status">${d('loading')}</p><md-linear-progress indeterminate></md-linear-progress>`,()=>{
    ctrl.abort()
    address()
  })
  function change(frontier:boolean){
    ctrl.abort()
    ctrl=new AbortController()
    const {signal}=ctrl
    setText('sheetTitle',w(frontier?'secondTitle':'title'))
    $('contents').innerHTML=`<p role="status">${d('loading')}</p><md-linear-progress indeterminate></md-linear-progress>`
    $('contents').scrollTop=0
    void render(signal,back,frontier,change).catch(e=>{
      if(signal.aborted)return
      console.warn(e)
      $('contents').innerHTML=`<p role="alert">${d('failedLog')}</p>`
    })
  }
  change(new URL(location.href).searchParams.get('step')==='3')
}
