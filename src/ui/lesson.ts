import { t } from '../i18n'
import { lesson,type Chapter } from '../lab/lesson'
import { button, el, html, icon, mm, show, text } from './ui'
import type { Player } from './player'

const viewed='make-it-miss.quick-start.v1'
export function showLesson(){
  const query=new URLSearchParams(location.search)
  if(location.hash.startsWith('#m1.') || query.has('challenge') || query.has('shot') || query.get('tour')==='0')return false
  if(query.get('tour')==='1')return true
  try { return localStorage.getItem(viewed)!=='seen' } catch {return true}
}

export class Lesson {
  active=showLesson()
  private step:Chapter=0
  private opening?:number
  private complete=false
  private waiting=false
  private get reduced(){return matchMedia('(prefers-reduced-motion: reduce)').matches}
  begin(player:Player){
    this.active=true
    this.complete=false
    this.opening=undefined
    show('lesson')
    document.body.classList.remove('expanded')
    document.body.classList.add('learning')
    this.load(player,0)
  }
  private load(player:Player,index:Chapter){
    this.step=index
    this.waiting=index!==0
    player.example(lesson(index),[0,172,114][index],index===0?1:.5,index!==0||!this.reduced)
    player.camera('main',0)
    this.render(player)
  }
  advance(player:Player){
    if(this.waiting&&player.current){player.play();return}
    if(this.step===0){
      this.opening=player.frames.flatMap(f=>f.events).find(e=>e.type==='release')?.t
      this.load(player,1)
    }else if(this.step===1)this.load(player,2)
  }
  render(player:Player){
    if(!this.active)return
    if(player.finished)this.waiting=false
    if(this.step===2 && player.finished)this.complete=true
    const first=this.step===0
    const second=this.step===1
    const paused=this.waiting&&player.current&&!player.playing
    const action=button('lesson')
    const step=this.step+1
    const prev=el('lesson-next').dataset.label
    el('lesson').setAttribute('data-chapter',String(step))
    html('chapter',`<span>${t('Quick start')}</span>0${step} / 03`)
    const opening=player.frames.flatMap(f=>f.events).find(e=>e.type==='release')?.t
    const ms=this.complete?Math.round(((opening??0)-(this.opening??0))*1000):0
    let title:string,note:string,next:string
    if(first){
      title=t('Move the target.')
      note=t('The arm aims for the white cup. Try reversing both cups while the red ball is in flight.')
      next=t('Reverse midair')
    }else if(this.waiting){
      title=t(second?'After release':'Before release')
      note=t(second?'The ball is already flying when the cups change direction.':'Watch the gripper. It can still change the timing of the throw.')
      next=t(paused?'Resume':'Playing')
    }else if(second){
      title=t('You made it miss.')
      note=t('The ball passed {mm} from the center. Reverse the cups 0.66 s earlier and watch the arm.',{mm:mm(player.result?.error)})
      next=t('Reverse earlier')
    }else{
      title=t('It threw {ms} ms later.',{ms})
      note=t('The same program saw the turn and delayed its throw. Now try two balls and a rising wall.')
      next=t('Play trick shot')
    }
    if(player.error){
      title=t('Unable to start the physics worker.')
      note=t('WebGL 2 could not start. Enable hardware acceleration and reload.')
      next=t('Reload')
    }
    text('lesson-title',title)
    text('lesson-note',note)
    if(prev!==next){
      action.dataset.label=next
      action.innerHTML=icon(first&&!player.error?'ArrowLeftRight':this.waiting?'Play':'ArrowRight','icon')+next
    }
    action.disabled=!player.error&&(!player.ready||!player.current||(this.waiting&&!paused))
    text('lesson-exit',t('Open lab'))
  }
  get finished(){return this.complete}
  leave(player:Player){
    if(!this.active)return
    this.active=false
    try {localStorage.setItem(viewed,'seen')}catch{ /* Optional preference. */ }
    const url=new URL(location.href)
    if(url.searchParams.has('tour')) {
      url.searchParams.delete('tour')
      history.replaceState(null,'',url)
    }
    show('lesson',false)
    document.body.classList.remove('learning')
    player.speed=1
    text('rate','1×')
    player.camera('main',0)
  }
}
