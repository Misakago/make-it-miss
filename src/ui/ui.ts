import './material'
import type { Track } from '../lab/track'
import { t, lang, languages } from '../i18n'
import { icon, type Glyph } from './icons'
import { localSamples } from '../policy'
export {icon}
export type ActionButton=HTMLElement&{disabled:boolean;click():void}
export const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T
export const button=(action:string)=>document.querySelector<ActionButton>('[data-action="'+action+'"]')!
export function esc(value:unknown):string{
  return String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;')
}
export const html=(id:string,value:string)=>{el(id).innerHTML=value}
export const text=(id:string,value:string)=>{if(el(id).textContent!==value)el(id).textContent=value}
export const show=(id:string,visible=true)=>{el(id).hidden=!visible}
export const mm=(value?:number)=>value==null?'—':(value*1000).toFixed(1)+' mm'
export const time=(v:number)=>v.toFixed(2)+' s'
export function diffBlock(code:string) {
  return '<pre lang="en">'+code.split('\n').map(line=>`<span class="${line.startsWith('+')?'ins':line.startsWith('-')?'del':''}">${esc(line)}</span>`).join('\n')+'</pre>'
}
let noticeTimeout:number|undefined
export function toast(message:string) {
  clearTimeout(noticeTimeout)
  text('toast',t(message));show('toast')
  noticeTimeout=window.setTimeout(()=>show('toast',false),3600)
}
export const trackNames:Record<Track,string>={line:'Straight',bend:'Arc',wave:'Wave',draw:'Draw',still:'Still'}
export const views={main:'Perspective',top:'Overhead',side:'Side view',close:'Close-up',rim:'Cup view'}
export type ViewName=keyof typeof views
export const tabIds=['setup','program','history'] as const
export type Tab=typeof tabIds[number]
export function tab(name:Tab) {
  const tabs=el<HTMLElementTagNameMap['md-tabs']>('tabs')
  const index=tabIds.indexOf(name)
  if(tabs.activeTabIndex!==index)tabs.activeTabIndex=index
  for(const key of tabIds)show(key,key===name)
  document.querySelector('.panel-scroll')!.scrollTop=0
}

function tracks() {
  const shapes={line:'M5 12 H39',bend:'M5 17 Q22 -6 39 17',wave:'M4 12 C11 -12 29 36 40 12'}
  return (['line','bend','wave','draw'] as const).map(k=>{
    const d=k==='draw'?null:shapes[k]
    const shape=d?`<svg viewBox="0 0 44 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="${d}"/><circle cx="${k==='wave'?4:5}" cy="${k==='bend'?17:12}" r="2.4" fill="var(--tile)"/><circle cx="${k==='wave'?40:39}" cy="${k==='bend'?17:12}" r="2.4" fill="currentColor"/></svg>`:icon('Pencil')
    return `<button class="track" data-track="${k}" aria-pressed="${k==='line'}"><md-ripple></md-ripple><md-focus-ring></md-focus-ring>${shape}<span>${t(trackNames[k])}</span></button>`
  }).join('')
}

export const taskEl=el<HTMLElementTagNameMap['md-outlined-text-field']>('task')
export const menuItem=(label:string,attr:string,selected=false)=>
  `<md-menu-item ${attr}><span slot="headline">${esc(label)}</span>${selected?icon('Check','end'):''}</md-menu-item>`

export const dark=()=>document.documentElement.dataset.theme==='dark'
export function appearanceUI(){
  const selected=document.documentElement.dataset.appearance||'system'
  const items=[['system','System','Auto'],['light','Light','Light'],['dark','Dark','Dark']] as const
  const chosen=items.find(item=>item[0]===selected)??items[0]
  const label=t('Appearance')+' · '+t(chosen[1])
  const toggle=el('appearance')
  toggle.setAttribute('aria-label',label)
  toggle.title=label
  toggle.innerHTML=icon(dark()?'Dark':'Light')
  html('theme-menu',items.map(([key,title,glyph])=>
    `<md-menu-item data-theme-choice="${key}" aria-current="${selected===key}">${icon(glyph,'start')}<span slot="headline">${t(title)}</span>${selected===key?icon('Check','end'):''}</md-menu-item>`).join(''))
}

export function initUI(){
  document.title='Make It Miss — '+t('A robot that learns in code')
  for(const node of document.querySelectorAll<HTMLElement>('[data-label],[data-tip],[data-glyph],[data-i]')){
    const {i,glyph,tip,label}=node.dataset
    if(tip)node.title=t(tip)
    if(label||tip)node.setAttribute('aria-label',t((label||tip)!))
    if(i||glyph)node.innerHTML=(glyph?icon(glyph as Glyph,i?'icon':undefined):'')+(i?esc(t(i)):'')
  }
  taskEl.placeholder=t('Describe a pick and drop task…')
  appearanceUI()
  html('camera','<span id="camera-label">'+t('Perspective')+'</span>'+icon('ChevronDown','icon'))
  html('tracks',tracks())
  html('more-menu',[
    menuItem(t('Challenges'),'data-action="gallery"'),
    menuItem(t('Quick start'),'data-action="tour"'),
    menuItem(t('How it learns'),'data-action="guide"'),
    menuItem(t('Results'),'data-action="results"'),
    menuItem('GitHub','href="https://github.com/Misakago/make-it-miss" target="_blank"'),
  ].join(''))
  html('locale-menu',Object.entries(languages).map(([key,label])=>
    menuItem(label,`data-language="${key}" lang="${key}"`,key===lang())).join(''))
  html('examples',localSamples(lang()).map((example,index)=>menuItem(example,`data-example="${index}"`)).join(''))
  for(const menu of document.querySelectorAll('md-menu')){
    menu.quick=matchMedia('(prefers-reduced-motion: reduce)').matches
    if(menu.dataset.bound)continue
    menu.dataset.bound='true'
    menu.addEventListener('opened',()=>el(menu.anchor).setAttribute('aria-expanded','true'))
    menu.addEventListener('closed',()=>el(menu.anchor).setAttribute('aria-expanded','false'))
  }
}
