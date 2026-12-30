import type {Frame, Policy} from '../contract'
import {isPractice} from '../policy/practice'
import type {Fit} from '../sim/learn'
import type {Experiment, Evaluation} from '../lab/experiment'
import type {RuleName,Shot} from '../lab/recorded'
import { t } from '../i18n'
import { policyDiff, policySource } from '../policy'
import { diffBlock,esc,html,icon,mm,time,trackNames,show } from './ui'
import type { Player } from './player'
import type { Glyph } from './icons'
import {timing,sensorPanel,sensors} from './timing'
import {originalOutcome} from './records'

export type Origin=RuleName|'Starter'|'AI patch'|'On device'|'Local patch'|'Your model'|'Edited'|'Shared'
export interface Trial { spec:Experiment; frames:Frame[]; title:string; origin:Origin; no:number }
export interface Patch { previous:Trial; candidate:Policy; explanation:string; eval:Evaluation; origin:Origin; fit?:Fit }

const action=(name:string,label:string,symbol?:Glyph)=>
  `<md-text-button data-action="${name}">${symbol?icon(symbol,'icon'):''}${t(label)}</md-text-button>`

const explanation:Record<Origin,string>={
  'Original rule':'This is the program before fitting. It estimates the cup position using constant acceleration.',
  'Fitted rule':'The browser is running the saved program from the film. Use Teach the throw to learn the rule again from one miss.',
  Handwritten:'The handwritten throw rule uses the known travel amplitude and a separate launch calibration.',
  Starter:'The gripper opens when the cup passes directly under the ball.',
  'AI patch':'Qwen3.8-27B wrote this saved patch from a failed trial during development.',
  'On device':'Local rules combine your task with a saved controller.',
  'Local patch':'A local rule changed the program using the failed trial. Your browser tested the change.',
  'Your model':'Your provider wrote this program. The browser checked it before running.',
  Shared:'This link contains a validated program. Inspect the code before running it.',
  Edited:'You changed this controller in the JSON editor.',
}

function waitComparison(player:Player,n:number){
  const chart=timing(player.reference!,player.frames,true)
  return `<section class="wait-comparison">
    ${chart||`<p class="support">${t('The first ball stayed in the gripper. Both rules require a predicted offset of 10 mm or less.')}</p>`}
    <p class="support"><strong>${t('Extra test · not preregistered')}</strong><br>${originalOutcome(n)}</p>
    <p class="support">${t('The fixed rule waits 140 ms after the original trigger to start the red throw. The fitted rule predicts cup motion using one practice miss.')}</p>
    <div class="wait-actions">${action('compare-original','Compare with original','SplitSquareHorizontal')}${action('records','Replay the trials','History')}</div>
  </section>`
}

function fitDetail(f:Fit){
  const winner=f.forecasts[f.chosen]
  const errors=t('Forecast error fell from {a} to {b} mm on {n} windows of the same run.',{
    a:f.forecasts[0].rmseMm.toFixed(1),b:winner.rmseMm.toFixed(1),n:f.windows})
  return `<p>${esc(errors)}</p>
    <details class="fit-report"><summary>${t('How the rule was chosen')}</summary>
      <p>${esc(t('The first {n} readings used for the fit gave a travel amplitude of {a} mm. Vertical launch speed was {v} m/s.',
        {n:f.observations,a:(f.amplitude*1000).toFixed(1),v:f.launchVz.toFixed(3)}))}</p>
      <p>${t('Later measurements test each forecast. An extra term must improve RMS error by more than 1 mm.')}</p>
      <table><thead><tr><th>${t('Forecast')}</th><th>${t('RMS error')}</th></tr></thead>
        <tbody>${f.forecasts.map((r,i)=>`<tr${i===f.chosen?' data-chosen':''}><td>${i===0?t('Before'):t('Order {n}',{n:r.order})}${i===f.chosen?' · '+t('Selected'):''}</td><td>${r.rmseMm.toFixed(2)} mm</td></tr>`).join('')}</tbody>
      </table></details>`
}

export function drawCode(p:Policy,origin:Origin,patch:Patch|undefined,useDiff:boolean,player:Player,shot?:Shot) {
  const previous=patch?.previous.spec.policy??player.referencePolicy
  const diff=useDiff&&previous
  const candidate=patch?.candidate??p
  const display=diff?policyDiff(previous,candidate):policySource(p)
  const bytes=new TextEncoder().encode(JSON.stringify(diff?candidate:p)).length
  const active=diff&&patch?patch.origin:origin
  const replay=shot&&player.referencePolicy&&player.reference
  const cue=replay?(shot!.n?t('Trial {n}',{n:shot!.n}):t('Film trial'))+' · ':''
  const recorded=active==='Original rule'||active==='Fitted rule'||active==='Handwritten'
  html('program',`<div class="space"><h2>${esc(cue)}${t(active)}</h2><span class="tag">100 Hz</span></div>
    ${shot&&player.fixedWait?waitComparison(player,shot.n):`${replay?timing(replay,player.frames):''}
    <p class="support">${t(replay?'Same start. The two programs use different estimates of when the ball will reach the rim.':!recorded&&p.steps.some(s=>s.motion==='toss')?'A local program times the throw using the cup’s motion. The arm opens its fingers halfway through the swing.':explanation[active])}</p>`}
    ${patch?.eval.accepted?timing(patch.previous.frames,player.frames):replay?'':sensorPanel()}
    ${patch?`<div class="patch-summary ${patch.eval.accepted?'ok':'bad'}">
      <h3>${icon(patch.eval.accepted?'CircleCheck':'CircleX')} ${t(patch.eval.accepted?'Repaired this miss':'Patch rejected')}</h3>
      ${patch.eval.accepted?`<p>${esc(t('Caught in {n} of 6 tests. No earlier catch was lost.',{n:patch.eval.pairs.filter(p=>p.after.success).length}))}</p>`:''}
      <p>${esc(t(patch.explanation))}</p>
      ${patch.fit?fitDetail(patch.fit):''}
    </div>`:''}
    <div class="space code-head">
      <span class="mono">${t(diff?'Changes':'Program')} · ${bytes} B</span>
      <div class="row">${previous?action('toggle-diff',diff?'Full program':'View changes'):''}
      <md-icon-button data-action="edit-code" title="${t('Edit')}" aria-label="${t('Edit')}">${icon('Pencil')}</md-icon-button></div>
    </div>${diffBlock(display)}
    <div class="space">${action('download','Save JSON','Download')}${action('copy-code','Copy','Copy')}</div>
    ${patch?`<table><thead><tr><th>${t('Replay test')}</th><th>${t('Before')}</th><th>${t('After')}</th></tr></thead>
      <tbody>${patch.eval.pairs.map(q=>`<tr><td>${esc(t(q.name))}</td><td>${t(q.before.success?'Pass':'Miss')}</td><td>${t(q.after.success?'Pass':'Miss')}</td></tr>`).join('')}</tbody></table>`:''}
    <div class="block"><h3>${t('What can the code see?')}</h3>
      <p class="support">${t('The program reads simulated motion, timing and readiness. It cannot see the future path. Size counts only the JSON controller.')}</p></div>`)
  sensors(player.current)
}

export function drawHistory(history:Trial[],no:number,player:Player) {
  html('history',`<div class="space"><h2>${t('This session')}</h2><span class="tag">${no}</span></div>
    <p class="support">${t(no?'Tap a trial to replay it. The last 12 stay in this tab until reload.':'Run a trial to see its events and replay it here.')}</p>
    ${history.map((h,i)=>{
      const last=h.frames.at(-1)!
      return `<button data-archive="${i}" class="list-btn"><md-ripple></md-ripple><md-focus-ring></md-focus-ring>
      <span><b>${String(h.no).padStart(2,'0')} · ${t(h.origin)}</b>
      <small>${t(trackNames[h.spec.scenario.track])} · ${h.spec.scenario.speed.toFixed(2)} m/s · ${time(last.t)}</small></span>
      <span class="tag ${last.result?.success?'ok':'bad'}">${t(last.result?.success?'Caught':'Missed')}</span>${icon('ChevronRight')}</button>`
    }).join('')}
    ${player.frames.length>1?`<div class="block"><h3>${t('Contact log')}</h3>${player.frames.flatMap(f=>f.events).map(e=>
      `<div class="logrow"><span class="mono">${e.t.toFixed(3)} s</span><span>${esc(t(e.type))} ${e.type==='rim'?mm(e.value):esc(t(e.detail||''))}</span></div>`).join('')}</div>`:''}`)
}

interface Summary {
  player:Player
  origin:Origin
  progress:number
  busy:string
  model?:string
  editing:boolean
  shot?:Shot
  patch?:Patch
}
export function drawInsight({player,origin,busy,model,editing,patch,progress,shot}:Summary) {
  const {result,spec}=player
  const tip=(title:string,body:string,footer='')=>html('insight',
    `<h3>${t(title)}</h3><p>${esc(t(body))}</p>${footer}`)
  if(busy==='Running both rules')return tip(busy,
    'Both versions run in this browser with the same inputs.','<md-linear-progress indeterminate></md-linear-progress>')
  if(busy) {
    return tip(model?t('Waiting for your model'):t('Checking {n} of 6',{n:Math.min(6,progress+1)}),
      model?'Only the provider you selected receives the request.':'Both versions run in this browser with the same inputs.',
      `<md-linear-progress ${model?'indeterminate':'value="'+progress+'" max="6"'}></md-linear-progress>`)
  }
  if(editing){
    return tip(model?'Write a controller':'Run a custom task',model?
      t('Generate with {host}. Motion control stays in this browser.',{host:model}):
      'Try one or two balls, choose a cup and a height, or tell the arm what to do at a wall.')
  }
  const cue=shot?(shot.n?t('Trial {n}',{n:shot.n}):t('Film trial')):''
  if(shot&&player.reference){
    if(player.fixedWait){
      html('insight',`<h3>${esc(cue)}</h3>${waitComparison(player,shot.n)}${action('share','Share','Link2')}`)
      return
    }
    const chart=timing(player.reference,player.frames)
    html('insight',`<h3>${esc(cue)}</h3>
      <p>${t(chart?'Same start. The two programs use different estimates of when the ball will reach the rim.':
        'The first ball stayed in the gripper. Both rules require a predicted offset of 10 mm or less.')}</p>
      ${chart}${action('share','Share','Link2')}`)
    return
  }
  if(result&&player.finished) {
    const caught=result.success
    const line=result.error!=null?
      t(caught?'Held for 0.5 s. The ball crossed the rim {mm} from center.':'The ball crossed the rim {mm} from center.',{mm:mm(result.error)}):
      t(caught?'Held in the cup for 0.5 s.':result.reason)
    const swing=shot&&player.frames.find(f=>f.events.some(e=>e.type==='swing'&&e.step===1))
    const reverse=shot&&spec.scenario.events.find(e=>e.kind==='reverse')
    const lag=reverse&&swing?Math.round(10*reverse.tick-1000*swing.t):0
    const detail=shot&&!caught&&!model?
      (result.reason==='No release window'?t('The first ball stayed in the gripper. Both rules require a predicted offset of 10 mm or less.'):
      lag>0?t('The reversal command came {ms} ms after the swing began. The arm could no longer adjust the throw.',{ms:lag}):''):
      caught?(patch?.fit&&patch.eval.accepted?t('Keep the new rule and try it with both balls.'):''):t(model?'Ask your model to repair the miss.':
      isPractice(spec.policy)&&result.reason==='Missed cup'?'Use this flight to predict when the cup will arrive.':
      origin==='Starter'&&result.reason==='Missed cup'?'Test the saved AI patch on this miss and five more scenes.':
      'Try a local rule change against six scenarios.')
    html('insight',`<div class="space"><h3 class="result-title ${caught?'win':'loss'}">${icon(caught?'CircleCheck':'CircleX')} ${t(caught?'Caught':'Missed')}</h3><span class="mono">${time(player.frames.at(-1)!.t)}</span></div>
      <p>${cue?esc(cue)+' · ':''}${esc(line)} ${esc(detail)}</p>
      ${shot&&shot.rule!=='hand'&&swing?action('records','Replay the trials','History'):''}
      <div class="row">${action('watch','Replay','RefreshCw')}${patch?action('diff','View changes','CodeXml'):action('show-log','Trial details','History')}</div>`)
    return
  }
  if (player.comparing) return tip('Same path, new rule','Both runs share a clock. Watch when the fingers open.',action('diff','View changes','CodeXml'))
  if (origin==='AI patch' && spec.scenario.events.some(e=>e.kind==='speed'&&e.tick===282)) {
    return tip('Can it handle a speed change?','At 2.82 s the cup speeds up from 0.50 to 0.55 m/s. Watch when the fingers open.')
  }
  if(result)return tip('Replay','Scrub the timeline to inspect the release.',action('code','View controller','CodeXml'))
  if(shot)return tip(cue+' · '+t(origin),
    'The pull, rising wall and reversal are scheduled at the same times as in the film. Try changing the timing.',
    action('records','Replay the trials','History'))
  if(isPractice(spec.policy))return tip('Teach the throw',
    'Start with an estimate. If the ball misses, use the flight to revise the program.',action('code','View controller','CodeXml'))
  if(origin==='Local patch'&&spec.policy.steps.length===2&&spec.policy.steps.some(s=>s.motion==='toss'))return tip('Same rule, two balls',
    'The program from the last throw now has to handle a slip, a wall and a reversal.',action('code','View controller','CodeXml'))
  if(spec.policy.steps.some(s=>s.motion==='toss'))return tip('Trick shot',
    'The arm swings the red ball toward the white cup. Reverse the cups after release to make it miss.',action('code','View controller','CodeXml'))
  if(player.hasStarted)return tip(player.playing?'Try to throw it off':'Trial paused',
    'Reverse the cup or raise the wall. The controller reacts without calling a model.',action('code','View controller','CodeXml'))
  if(origin==='Starter')return tip('Can you make it miss?',
    'The arm lets go when the cup is underneath. Run a trial, then test an AI-written fix.',action('load-patch','Try the saved patch','ArrowRight'))
  return tip(origin==='AI patch'?'Predict the catch':origin==='Shared'?'Someone sent you a challenge':'Controller ready',
    origin==='AI patch'?'The patch predicts where the cup will be as the ball falls. Try a new path.':
    'The program runs locally at 100 Hz. Try changing the speed or raising a wall.',action('code','View controller','CodeXml'))
}

export function drawOutcome(player:Player,busy:string,progress:number,waiting:boolean){
  show('intervene',!player.comparing&&!player.result)
  show('outcome',!!busy||!!player.result)
  if(busy){
    html('outcome',`<md-circular-progress indeterminate></md-circular-progress>
      <span>${busy==='Running both rules'?t(busy):waiting?t('Waiting for your model'):t('Checking {n} of 6',{n:Math.min(6,progress+1)})}</span>`)
    return
  }
  if(!player.result)return
  const r=player.result
  const label=r.success?'Caught':'Missed'
  const note=r.error!=null?' · '+mm(r.error):''
  const verdict=`<strong class="${r.success?'win':'loss'}">${icon(r.success?'CircleCheck':'CircleX')}${t(label)}${note}</strong>`
  html('outcome', player.comparing?
    action('drop','Slow replay','Slow')+action('single','Single view','Box'):
    (player.finished?verdict:`<span>${t('Replay')}</span>`)+action('drop','Slow replay','Slow'))
}
