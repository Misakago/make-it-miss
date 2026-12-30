import '../ui/material'
import {icon, type Glyph} from '../ui/icons'
import {t,lang,languages, pick,type Lang} from './words'
import {d} from './details'
import {tasks,hints,repo,type Task} from './model'
import {repairLabel} from './repair/words'
import {editions,type Edition} from './edition'
import './version.css'
import Ear from '@material-symbols/svg-400/rounded/earbuds.svg?raw'
import Pen from '@material-symbols/svg-400/rounded/ink_marker.svg?raw'
import Blocks from '@material-symbols/svg-400/rounded/text_fields.svg?raw'
import Shove from '@material-symbols/svg-400/rounded/swipe_left.svg?raw'

export const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T
export const esc=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export const isDark=()=>document.documentElement.dataset.theme==='dark'
export const reduce=matchMedia('(prefers-reduced-motion: reduce)')
const symbol=(raw:string)=>raw.replace('<svg','<svg aria-hidden="true" fill="currentColor" class="symbol"')
export const glyph:Record<Task,string>={shoves:symbol(Shove),cube:icon('Box'),pens:symbol(Pen),earbuds:symbol(Ear),letters:symbol(Blocks)}
export const button=(id:string,g:Glyph,name:string)=>`<md-icon-button id="${id}" title="${name}" aria-label="${name}">${icon(g)}</md-icon-button>`
export const outside=(url:string,label:string)=>`<a href="${url}" target="_blank" rel="noopener noreferrer">${label} ${icon('ArrowUpRight')}</a>`
export function label(id:string,g:Glyph,name:string){
  const el=$(id)
  if(el.title===name)return
  el.title=name
  el.setAttribute('aria-label',name)
  el.innerHTML=icon(g)
}
export type Control=HTMLElement&{disabled:boolean}
export function busy(id:string,on:boolean){
  const b=$<Control>(id)
  b.disabled=on
  b.setAttribute('aria-disabled',String(on))
}
export function listen(id:string,f:()=>void){$(id).addEventListener('click',f)}
export function setText(id:string,str:string){
  const el=$(id)
  if(el.textContent!==str)el.textContent=str
}
let clear=0
export function notify(text:string){
  clearTimeout(clear)
  setText('notice',text)
  $('notice').hidden=false
  clear=window.setTimeout(()=>$('notice').hidden=true,3200)
}
export function editionTitle(id:Edition){
  const name=t('headline').replace('4,050',editions[id].bytes)
  setText('heading',name)
  setText('filmTime',id===3?'12s':'16s')
  for(const el of document.querySelectorAll('.storyLink'))el.textContent=id===3?d('paintLink'):repairLabel
  document.title=name+' · Make It Miss'
  $<HTMLSelectElement>('version').value=String(id)
}
export function shell(){
  document.documentElement.lang=lang
  document.title=t('headline')+' · Make It Miss'
  $('lab').innerHTML=`
    <header class="topbar">
      <a class="brand" href="/" title="${t('original')}"><img width="32" height="32" alt="" src="/favicon.svg">Make It Miss</a>
      <nav>
        <md-text-button id="program" aria-label="${t('policy')}">${icon('CodeXml','icon')}<span>${t('policy')}</span></md-text-button>
        <md-text-button id="report" aria-label="${t('results')}">${icon('ChartNoAxesCombined','icon')}<span>${t('results')}</span></md-text-button>
        <span class="divider"></span>
        <label class="selectIcon" title="${t('language')}">${icon('Globe')}
          <select id="locale" aria-label="${t('language')}">${Object.entries(languages).map(([k,v])=>`<option lang="${k}" value="${k}" ${lang===k?'selected':''}>${v}</option>`).join('')}</select>
        </label>
        ${button('theme',isDark()?'Light':'Dark',t('theme'))}
      </nav>
    </header>
    <main>
      <div class="titlebar">
        <div><div class="editionTitle">
          <h1 id="heading">${t('headline')}</h1>
          <label title="${d('version')}">${icon('ChevronDown')}<select id="version" aria-label="${d('version')}">
            <option value="1">${d('originalVersion')} · 4,050 B</option>
            <option value="2">${d('secondVersion')} · 4,405 B</option>
            <option value="3">${d('thirdVersion')} · 4,740 B</option>
          </select></label>
        </div><div class="subhead"><p>${t('intro')}</p><button id="repairMobile"><span class="storyLink">${repairLabel}</span>${icon('ChevronRight')}</button></div></div>
        <div class="lessonLinks">
          <md-text-button id="learn">${t('method')}</md-text-button>
          <md-filled-tonal-button id="repair">${icon('SplitSquareHorizontal','icon')}<span class="storyLink">${repairLabel}</span></md-filled-tonal-button>
        </div>
      </div>
      <section id="console" aria-label="${t('simulation')}">
        <section class="stage">
          <div class="viewport" id="viewport">
            <canvas id="visual" aria-label="${t('simulation')}"></canvas>
            <video controls playsinline preload="none" hidden id="movie" aria-label="${t('method')}"></video>
            <div class="corner">
              <div class="left">
                <span class="labelset" id="origin"></span>
              </div>
              <div class="right">
                <button class="lens" id="lens">${icon('Camera')}<span>RGB</span></button>
                <label class="viewSel">${icon('Orbit')}<span id="viewName">${t('main')}</span>${icon('ChevronDown')}
                  <select id="camera" aria-label="${t('view')}">
                    <option value="custom" disabled hidden>${t('custom')}</option>
                    ${(['main','top','close','orbit'] as const).map(x=>`<option value="${x}">${t(x)}</option>`).join('')}
                  </select>
                </label>
              </div>
            </div>
            <div id="overlay" role="status" hidden></div>
            <div class="bottom"><span id="action"></span><span class="drag">${icon('MousePointer2')} ${t('drag')}</span></div>
          </div>
          <div class="transport">
            ${button('play','Play',t('play'))}
            ${button('restart','RotateCcw',t('restart'))}
            <label class="seek">
              <span id="line"></span><span id="ticks"></span>
              <input type="range" min="0" max="1" step=".01" value="0" id="seek" aria-label="${t('progress')}">
            </label>
            <span class="time" id="time"></span>
            <button id="speed" title="${t('speed')}" aria-label="${t('speed')} 2×">2×</button>
            ${button('full','Maximize',t('simulation'))}
          </div>
          <div class="metadata">
            <button id="trial" title="${d('seedTitle')}"><span id="seedValue"></span>${icon('ChevronDown')}</button>
            <span id="moves"></span>
            <button id="images">${icon('Camera')} <span></span></button>
            <span class="flex"></span>
            ${button('link','Link2',t('link'))}
          </div>
        </section>
        <div id="rail" aria-label="${d('task')}" role="group">
          ${tasks.map(task=>`<div class="item" id="item-${task}">
            <button class="choice" id="${task}" aria-pressed="false"><md-ripple></md-ripple>${glyph[task]}<span>${t(task)}</span>${icon('Check')}</button>
            <p>${t(hints[task])}</p>
          </div>`).join('')}
        </div>
        <aside class="run">
          <p id="mobileHint"></p>
          <div class="switch" role="group" aria-label="${t('layout')}">
            <button id="standard">${icon('Check')}${t('standard')}</button>
            <button id="shifted">${icon('Check')}${t('shifted')}</button>
          </div>
          <md-filled-button id="run">${icon('Shuffle','icon')}<span id="runText">${t('fresh')}</span></md-filled-button>
          <div id="runSeed" hidden></div>
            <div class="challengeActions">
              <button id="harder" type="button" hidden>${icon('RotateCcw')}<span></span></button>
              <button id="aim" type="button" hidden>${icon('SlidersHorizontal')}<span>${d('setAngles')}</span></button>
            </div>
          <div class="download"><span id="disclosure">${t('transfer')}</span>
            <button id="example" hidden>${t('exampleBack')}</button>
            <button id="cancel" hidden>${d('cancel')}</button>
          </div>
        </aside>
      </section>
    </main>
    <footer>
      <button id="studyMobile">${icon('SplitSquareHorizontal')}${t('method')}</button>
      <a href="/">${t('original')} ${icon('ArrowUpRight')}</a>
      <button id="watch">${icon('Play')}${d('film')} · <span id="filmTime">16s</span></button>
      <span>${t('simulation')}</span>
      <div class="flex"></div>
      ${outside(repo+'/tree/main/five','GitHub')}
      <a href="/five/THIRD-PARTY-NOTICES.txt" target="_blank" rel="noopener">${t('notices')}</a>
    </footer>
    <div id="notice" hidden role="status"></div>
    <dialog id="sheet" aria-labelledby="sheetTitle">
      <header><h2 id="sheetTitle"></h2>${button('closeSheet','X',t('dismiss'))}</header>
      <div class="contents" id="contents"></div>
    </dialog>`
  $<HTMLSelectElement>('locale').onchange=ev=>pick((ev.target as HTMLSelectElement).value as Lang)
  listen('theme',()=>{
    window.dispatchEvent(new CustomEvent('setappearance',{detail:isDark()?'light':'dark'}))
  })
  window.addEventListener('appearancechange',()=>{$('theme').innerHTML=icon(isDark()?'Light':'Dark')})
  listen('closeSheet',()=>$<HTMLDialogElement>('sheet').close())
  const sheet=$<HTMLDialogElement>('sheet')
  sheet.onpointerdown=e=>{
    if(e.target!==sheet)return
    const b=sheet.getBoundingClientRect()
    if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)sheet.close()
  }
}
