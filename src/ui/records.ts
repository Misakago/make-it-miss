import { registry } from '../lab/recorded'
import { t } from '../i18n'
import { dialog, modal } from './dialogs'
import { esc, icon, trackNames } from './ui'
import './records.css'

declare const __TRIAL_SUMMARY__: typeof import('../../tools/summary').report
const rules = ['before', 'after', 'hand'] as const
type Rule = typeof rules[number]

/** Context for the extra comparison only. These labels never enter the simulation. */
export function originalOutcome(n:number){
  return t(__TRIAL_SUMMARY__.film.catches.before[n-1]?
    'The original rule caught both balls in the registered trial.':
    'The original rule failed the registered trial.')
}

/** Scores are historical labels. Following a link starts a fresh simulation. */
export function records(open: (n: number, rule: Rule) => void, selection?: number): void {
  const { catches } = __TRIAL_SUMMARY__.film
  const misses = registry.filter(({ n }) => !catches.after[n - 1])
  const labels = { before: t('Before'), after: t('Fitted'), hand: t('By hand') }
  const pass = icon('CircleCheck'), miss = icon('CircleX')
  const cell = (n: number, rule: Rule) => {
    const ok = catches[rule][n - 1]
    const name = esc(t('Replay trial {n} · {rule} · {result}', {
      n, rule: labels[rule], result: t(ok ? 'Pass' : 'Miss'),
    }))
    return `<td><a class="${ok ? 'hit' : 'miss'}" data-shot="${n}" data-rule="${rule}"
      href="?shot=${n}&amp;rule=${rule}&amp;play=1" aria-label="${name}" title="${name}">${ok ? pass : miss}</a></td>`
  }
  const body = registry.map(({ n, track, speed }) =>
    `<tr${n === selection ? ' aria-current="true"' : ''}>
      <th scope="row"><b>${String(n).padStart(3, '0')}</b> ${t(trackNames[track])}
        <small title="${speed.toFixed(6)} m/s">${speed.toFixed(3)} m/s</small></th>
      ${rules.map(rule => cell(n, rule)).join('')}
    </tr>`).join('')
  const title = t('Replay the trials')
  modal(title, `<article class="records">
    <p id="record-note">${t('Select a result to run that simulation again. A check means both balls stayed in their cups. Speeds show the initial peak setting.')}</p>
    <table aria-label="${esc(title)}" aria-describedby="record-note">
      <colgroup><col class="trial"><col span="3"></colgroup>
      <thead>
        <tr><td colspan="4">
          <div class="record-controls">
            <button type="button" id="record-all" aria-pressed="true">${t('All')} <b>${registry.length}</b></button>
            <button type="button" id="record-misses" aria-pressed="false" ${misses.length ? '' : 'hidden'}>${t('Fitted misses')} <b>${misses.length}</b></button>
            <button type="button" id="record-last"></button>
          </div>
        </td></tr>
        <tr><th scope="col">${t('Trial')}</th>${rules.map(k => `<th scope="col">${labels[k]}</th>`).join('')}</tr>
      </thead>
      <tbody>${body}</tbody>
    </table>
  </article>
  <div class="dialog-footer">
    <md-text-button data-action="results">${t('Results')}</md-text-button>
    <md-filled-button id="record-film">${icon('Play', 'icon')}${t('Replay the film trial')}</md-filled-button>
  </div>`, 'reading')

  // Native anchors keep the keyboard and browser's open-in-new-tab behavior
  // without instantiating a web component for every cell.
  const table = dialog.querySelector<HTMLTableElement>('.records table')!
  table.onclick = event => {
    if (event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[data-shot]')
    if (!link) return
    event.preventDefault()
    open(Number(link.dataset.shot), link.dataset.rule as Rule)
  }
  dialog.querySelector<HTMLElement>('#record-film')!.onclick = () => open(0, 'after')
  const all = table.querySelector<HTMLButtonElement>('#record-all')!
  const failed = table.querySelector<HTMLButtonElement>('#record-misses')!
  const last = table.querySelector<HTMLButtonElement>('#record-last')!
  const rows = Array.from(table.tBodies[0].rows)
  function jump(n: number, focus = false) {
    const row = rows[n - 1]
    if (!row?.isConnected) return
    row.scrollIntoView({ block: 'center', behavior: 'instant' })
    if (focus) row.querySelector<HTMLAnchorElement>('a[data-rule="after"]')!.focus({ preventScroll: true })
  }
  function filter(onlyMisses: boolean) {
    all.setAttribute('aria-pressed', String(!onlyMisses))
    failed.setAttribute('aria-pressed', String(onlyMisses))
    rows.forEach((row, i) => { row.hidden = onlyMisses && catches.after[i] })
    const n = (onlyMisses ? misses : registry).at(-1)!.n
    last.innerHTML = `#${n} ${icon('ArrowDown')}`
    last.title = t('Jump to trial {n}', { n })
    last.setAttribute('aria-label', last.title)
    last.onclick = () => jump(n, true)
  }
  filter(false)
  all.onclick = () => { filter(false); jump(1) }
  if (misses.length) failed.onclick = () => { filter(true); jump(misses[0].n) }
  if (selection) requestAnimationFrame(() => jump(selection))
}
