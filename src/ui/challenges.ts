import {challenges,type Challenge} from '../lab/challenges'
import {modal} from './dialogs'
import {t} from '../i18n'
import {icon} from './icons'

export function gallery() {
  const cards=(Object.keys(challenges) as Challenge[]).map(id=>{
    const [name,description]=challenges[id]
    return `<button class="challenge" data-preset="${id}">
      <md-ripple></md-ripple><md-focus-ring></md-focus-ring>
      <img src="/challenges/${id}.webp" alt="" width="96" height="64">
      <span><b>${t(name)}</b><small>${t(description)}</small></span>
      ${icon('Play')}
    </button>`
  })
  modal(t('Challenges'),`<div class="challenge-list">${cards.join('')}</div>
    <div class="dialog-footer"><md-text-button data-action="close">${t('Cancel')}</md-text-button>
      <md-filled-button data-action="random-layout">${icon('Shuffle','icon')}${t('Random layout')}</md-filled-button></div>`,'challenges')
}
