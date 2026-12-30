import '@material/web/dialog/dialog.js'
import '@material/web/button/filled-button.js'
import '@material/web/button/text-button.js'
import '@material/web/iconbutton/icon-button.js'
import '@material/web/textfield/outlined-text-field.js'
import '@material/web/slider/slider.js'
import type { MdDialog } from '@material/web/dialog/dialog.js'
import type { MdOutlinedTextField } from '@material/web/textfield/outlined-text-field.js'
import { el, esc, icon, text, toast, diffBlock } from './ui'
import { type Provider, configure } from '../lab/provider'
import { at, type Scenario } from '../lab/track'
import { smoothSketch } from '../lab/draw'
import { policyDiff, parsePolicy } from '../policy'
import { t } from '../i18n'
import learning from '../../experiments/learning.json'
import './dialogs.css'

const repo='https://github.com/Misakago/make-it-miss'
export const dialog=el<MdDialog>('dialog')
const close=()=>dialog.close()
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
reduced.addEventListener('change',()=>{dialog.quick=reduced.matches})

// Mobile keyboards can cover the layout viewport without changing 100dvh.
// Keep actions inside the visual viewport while preserving native pinch zoom.
const viewport=window.visualViewport
function fitKeyboard(event?:Event) {
  const covered=viewport && viewport.scale===1 && window.innerHeight-viewport.height>100
  dialog.toggleAttribute('data-keyboard',!!covered)
  if (!covered) return
  dialog.style.setProperty('--d-visible-height',viewport.height+'px')
  dialog.style.setProperty('--d-visible-top',viewport.offsetTop+'px')
  if(event?.type==='resize') {
    dialog.querySelector('md-outlined-text-field:focus-within')?.scrollIntoView({block:'nearest'})
  }
}
dialog.addEventListener('open',()=>{
  if(!dialog.querySelector('md-outlined-text-field')) return
  fitKeyboard()
  viewport?.addEventListener('resize',fitKeyboard)
  viewport?.addEventListener('scroll',fitKeyboard)
})
dialog.addEventListener('closed',()=>{
  if(dialog.open) return
  viewport?.removeEventListener('resize',fitKeyboard)
  viewport?.removeEventListener('scroll',fitKeyboard)
  dialog.removeAttribute('data-keyboard')
  dialog.replaceChildren()
})

// Material owns the native dialog, focus trap, Escape key and backdrop.
// Keep the same outer dialog when following a link between two panels.
export function modal(title:string,content:string,extra='') {
  dialog.className=extra
  dialog.quick=reduced.matches
  dialog.ariaLabel=title
  dialog.innerHTML=`
    <div slot="headline" class="dialog-head" role="group" aria-label="${esc(title)}">
      <span id="dialog-title">${esc(title)}</span>
      <md-icon-button type="button" data-action="close" aria-label="${esc(t('Close'))}">${icon('X')}</md-icon-button>
    </div>
    <div slot="content" id="dialog-body" tabindex="-1" autofocus>${content}</div>`
  const footer=dialog.querySelector<HTMLElement>('.dialog-footer')
  if (footer) {
    footer.slot='actions'
    dialog.append(footer)
  }
  if (!dialog.open) {
    void dialog.show()
  } else {
    el('dialog-body').focus({preventScroll:true})
    el('dialog-body').scrollIntoView({block:'start',behavior:'instant'})
  }
}

export function providers(current:Provider|undefined,onChoice:(v?:Provider)=>void) {
  const drafts=[
    t('Drop the orange ball into the blue cup only when the cup moves in the +Y direction.'),
    t('Drop the red ball into the blue cup only if two consecutive cup speed readings differ by less than 0.02 m/s.'),
  ]
  modal(t('Use your own model'),`
    <div class="model-intro">
      <p>${t('All presets, paths and local repairs work without a key.')}</p>
      <h3 id="draft-title">${t('Try a custom release rule')}</h3>
      <div class="model-drafts" role="group" aria-labelledby="draft-title">
        ${drafts.map((draft,i)=>`<button type="button" data-advanced="${i}" aria-pressed="false">
          ${icon(i?'Clock3':'ArrowUp')}<span>${esc(draft)}</span>${icon('Check')}
        </button>`).join('')}
      </div>
      <p>${t('Choose a draft or write your own. A model can time the available moves and revise its program from a failed run. Each repair faces six local tests.')}</p>
    </div>
    <h3 id="provider-title">${t('Chat Completions provider')}</h3>
    <form id="provider-form" aria-labelledby="provider-title" autocomplete="off" novalidate>
      <p class="privacy">${icon('LockKeyhole')}<span>${t('Setup sends nothing. Generate & run sends the task and key directly to your provider. A model repair also sends the program and failure log. Use a trusted provider that allows browser requests. Fees may apply. Disconnect or reload to clear the key.')}</span></p>
      <md-outlined-text-field id="host-field" label="${t('API base URL')}" autocomplete="off" autocapitalize="off" spellcheck="false" required type="url" inputmode="url" placeholder="https://your-provider.com/v1"></md-outlined-text-field>
      <md-outlined-text-field id="model-field" label="${t('Model ID')}" autocomplete="off" autocapitalize="off" spellcheck="false" required placeholder="${t('Model name from your provider')}" maxlength="160"></md-outlined-text-field>
      <md-outlined-text-field id="key-field" label="${t('API key')}" type="password" autocomplete="new-password" autocapitalize="off" spellcheck="false" required placeholder="${t('Temporary or restricted key')}"></md-outlined-text-field>
    </form>
    <div class="dialog-footer">
      <md-text-button type="button" id="disconnect">${current?t('Disconnect'):t('Stay local')}</md-text-button>
      <md-filled-button type="submit" form="provider-form">${t('Enable for this tab')}</md-filled-button>
    </div>`,'provider-dialog')
  const form=el<HTMLFormElement>('provider-form')
  const host=el<MdOutlinedTextField>('host-field')
  const model=el<MdOutlinedTextField>('model-field')
  const key=el<MdOutlinedTextField>('key-field')
  host.value=current?.endpoint.replace(/\/chat\/completions$/,'')??''
  model.value=current?.model??''
  const submit=dialog.querySelector<HTMLElement>('[form="provider-form"]')!
  let draft:string|undefined
  let changed=false
  const reuse=()=>!!current && !changed
  const label=()=>{submit.textContent=t(reuse()?(draft?'Use this draft':'Close'):'Enable for this tab')}
  label()
  const publishDraft=()=>{
    if(draft) document.dispatchEvent(new CustomEvent('advancedtask',{detail:draft}))
  }
  const examples=dialog.querySelectorAll<HTMLButtonElement>('[data-advanced]')
  examples.forEach((item,i)=>{
    item.onclick=()=>{
      draft=draft===drafts[i]?undefined:drafts[i]
      examples.forEach((el,k)=>el.setAttribute('aria-pressed',String(draft===drafts[k])))
      label()
    }
  })
  el('disconnect').onclick=()=>{key.value='';onChoice();void close();toast(t('Local controls enabled'))}
  host.oninput=()=>{key.value=''}
  form.oninput=()=>{
    changed=true
    label()
    for (const field of [host,model,key]) field.error=false
  }
  // The text fields' native inputs live in separate shadow trees.
  form.onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing&&!e.defaultPrevented){
      e.preventDefault()
      form.requestSubmit()
    }
  }
  form.onsubmit=e=>{
    e.preventDefault()
    if(reuse()){
      publishDraft()
      void close()
      return
    }
    let setting:Provider
    try {
      setting=configure(host.value,key.value,model.value)
    } catch(err) {
      const message=err instanceof Error?err.message:'Invalid settings'
      const field=message.includes('URL')?host:!model.value.trim()?model:key
      field.errorText=t(message)
      field.error=true
      void field.updateComplete.then(()=>field.focus())
      return
    }
    key.value=''
    onChoice(setting)
    publishDraft()
    void close()
    toast(t('Ready to use {host}',{host:new URL(setting.endpoint).hostname}))
  }
}

export function guide(){
  const patch=policyDiff(parsePolicy(learning.request.previous),parsePolicy(learning.repair.policy))
  modal(t('How it learns'),`<article class="guide">
    <p class="lede">${t('The ball takes about a quarter of a second to fall. By then, the cup has moved.')}</p>
    <ol class="steps">
      <li><h3>${t('Make it miss')}</h3><p>${t('The starter opens the gripper when the cup passes underneath. Run a trial and watch the replay in slow motion. Try changing the path, reversing the cup or raising a wall.')}</p></li>
      <li><h3>${t('Turn a miss into a test')}</h3><p>${t('During development, we sent the recorded miss to Qwen3.8-27B. It wrote this patch to predict where the cup will be when the ball reaches the rim.')}</p>
        ${diffBlock(patch)}
      </li>
      <li><h3>${t('Run both controllers')}</h3><p>${t('Your browser runs both programs with identical inputs. A patch must fix the miss and keep every previous success across five more tests. Then try a new layout.')}</p></li>
      <li><h3>${t('Give it another problem')}</h3><p>${t('Local commands support five languages. Choose between two balls and two cups, set the drop height or add obstacles. Local rules can adjust timing after a miss. Connect your own model to generate new code with AI.')}</p></li>
    </ol>
    <p>${t('MuJoCo simulates positions, velocities and contacts. The controller runs at 100 Hz without calling a model. It cannot see the future path, so abrupt reversals can still cause a miss.')}</p>
    <a class="more" href="https://trinkle23897.github.io/learning-beyond-gradients/" target="_blank" rel="noopener">${t('Inspired by Jiayi Weng’s Heuristic Learning')} ${icon('ArrowUpRight')}</a>
    <div class="dialog-footer">
      <md-text-button data-action="results">${t('See results')}</md-text-button>
      <md-filled-button data-action="demo" trailing-icon>${t('Run the experiment')} ${icon('ArrowRight','icon')}</md-filled-button>
    </div>
  </article>`,'reading')
}

export function results(){
  const totals=[['Fixed time',34],['Current cup',30],['AI patch',233]] as const
  const rows=[['Straight',5,4,48],['Wave',7,5,48],['Arc',7,9,41],['Wall',9,7,48],['Reverse',6,5,48]] as const
  modal(t('240 paired trials'),`<article class="report">
    <p class="lede">${t('The starter caught 30 balls. The AI-patched controller caught 233.')}</p>
    <p>${t('We froze the code before testing 240 new scenarios. Each row covers 48 starts. All three controllers received the same motion and external inputs.')}</p>
    <div class="bars">${totals.map(([label,n])=>`<div><b>${t(label)}</b><span aria-hidden="true"><i style="width:${n/240*100}%"></i></span><strong>${n}/240</strong></div>`).join('')}</div>
    <table aria-label="${t('Successes out of 48 starts per scene')}">
      <thead><tr>${['Scene','Fixed','Current','Patched'].map(key=>`<th scope="col">${t(key)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(([scene,a,b,c])=>`<tr><th scope="row">${t(scene)}${scene==='Reverse'?'¹':''}</th><td>${a}</td><td>${b}</td><td>${c}</td></tr>`).join('')}</tbody>
    </table>
    <p class="footnote">¹ ${t('Reversals were scheduled at random and could happen after release or after the trial ended. All three programs shared the same arm, gripper and safety checks.')}</p>
    <h3>${t('Where did it fail?')}</h3>
    <p>${t('All seven misses were on the arc. A narrow release threshold can leave the arm waiting for an alignment that never comes.')}</p>
    <p>${t('These results apply to one simulated timing task. They do not establish a general advantage over learned policies. A neural network trained faster in our separate small prediction test.')}</p>
    <a class="more" href="${repo}/tree/main/experiments" target="_blank" rel="noopener">${t('Raw results & reproduction')} ${icon('ArrowUpRight')}</a>
    <div class="dialog-footer">
      <md-text-button data-action="guide">${t('How it works')}</md-text-button>
      <md-filled-button data-action="failure" trailing-icon>${t('Try a failed case')} ${icon('ArrowRight','icon')}</md-filled-button>
    </div>
  </article>`,'reading')
}

export function shareDialog(link:string){
  modal(t('Share this challenge'),`
    <p class="bodytext">${t('The link includes the controller, cup path and recorded interventions. It excludes the original instruction, keys and trial history.')}</p>
    <md-outlined-text-field id="copy-field" label="${t('Challenge URL')}" type="text" readonly></md-outlined-text-field>
    <div id="form-info" role="status"></div>
    <div class="dialog-footer">
      <md-text-button data-action="close">${t('Close')}</md-text-button>
      <md-filled-button id="copy-url">${icon('Copy','icon')} ${t('Copy link')}</md-filled-button>
    </div>`)
  const field=el<MdOutlinedTextField>('copy-field')
  field.value=link
  field.onclick=()=>field.select()
  el('copy-url').onclick=async()=>{
    try {
      await navigator.clipboard.writeText(link)
      if (field.isConnected) {void close();toast(t('Challenge link copied'))}
    } catch {
      if (!field.isConnected) return
      field.focus()
      field.select()
      text('form-info',t('Copy the selected link manually.'))
    }
  }
}

export function drawPanel(scene:Scenario, apply:(v:number[])=>void) {
  const samples=scene.sketch?.slice()??Array<number>(9).fill(0)
  modal(t('Draw a cup path'),`
    <p class="bodytext">${t('Drag from left to right. Sharp bends are smoothed. The cup travels both ways. The orange dot marks the drop point.')}</p>
    <canvas id="sketch" width="1000" height="480" role="img" aria-label="${t('Cup path preview')}"></canvas>
    <details class="adjust">
      <summary>${t('Adjust individual points')}</summary>
      ${samples.map((_,i)=>`<div>
        <span>${i+1}</span>
        <md-slider min="-44" max="44" step="1" aria-label="${t('Point {index} of 9, offset in millimetres',{index:i+1})}"></md-slider>
        <span class="offset"></span>
      </div>`).join('')}
    </details>
    <div class="dialog-footer">
      <md-text-button id="clear-path">${icon('Eraser','icon')} ${t('Clear')}</md-text-button>
      <md-filled-button id="apply-path">${t('Use this path')}</md-filled-button>
    </div>`,'drawing')
  const pad=el<HTMLCanvasElement>('sketch')
  const ctx=pad.getContext('2d')!
  const controls=dialog.querySelectorAll('md-slider')
  const colors=getComputedStyle(pad)
  const paint=()=>{
    const sketch=smoothSketch(samples)
    const point=(u:number)=>{
      const x=at({...scene,track:'draw',sketch},u)[0]
      return [500-450*u,240+(x-scene.center[0])*4150]
    }
    ctx.clearRect(0,0,1000,480)
    ctx.beginPath();ctx.lineWidth=2
    for(let i=0;i<=8;i++){ctx.moveTo(50+i*112.5,40);ctx.lineTo(50+i*112.5,440)}
    for(let i=0;i<5;i++){ctx.moveTo(50,40+i*100);ctx.lineTo(950,40+i*100)}
    ctx.strokeStyle=colors.borderColor;ctx.stroke()
    ctx.beginPath();ctx.lineWidth=8;ctx.lineCap='round';ctx.strokeStyle=colors.color
    for(let i=0;i<=160;i++){
      const [x,y]=point(1-i/80);ctx.lineTo(x,y)
    }
    ctx.stroke()
    for(const u of [-1,1,0]){
      const [x,y]=point(u)
      ctx.beginPath();ctx.arc(x,y,u?12:17,0,Math.PI*2)
      ctx.fillStyle=u?colors.color:'#fc630c';ctx.fill()
      ctx.lineWidth=5;ctx.strokeStyle=colors.backgroundColor;ctx.stroke()
    }
    controls.forEach((slider,i)=>{
      const value=Math.round(samples[8-i])
      slider.value=value
      slider.nextElementSibling!.textContent=value+' mm'
    })
  }
  // A keyboard and single-pointer alternative edits the same nine offsets.
  controls.forEach((slider,i)=>slider.oninput=()=>{
    samples[8-i]=slider.value??0
    paint()
  })
  let last:number|undefined
  const draw=(e:PointerEvent)=>{
    const b=pad.getBoundingClientRect()
    const bin=Math.max(0,Math.min(8,Math.round((.95-(e.clientX-b.left)/b.width)*8/.9)))
    const height=Math.max(-44,Math.min(44,((e.clientY-b.top)/b.height-.5)*480/4.15))
    if (last!==undefined&&last!==bin){
      for(let i=last+Math.sign(bin-last);i!==bin;i+=Math.sign(bin-last))
        samples[i]=samples[last]+(height-samples[last])*(i-last)/(bin-last)
    }
    last=bin;samples[bin]=height;paint()
  }
  pad.onpointerdown=e=>{
    if (!e.isPrimary||e.button!==0) return
    pad.setPointerCapture(e.pointerId)
    last=undefined
    draw(e)
  }
  pad.onpointermove=e=>{if(pad.hasPointerCapture(e.pointerId))draw(e)}
  el('clear-path').onclick=()=>{samples.fill(0);paint()}
  el('apply-path').onclick=()=>{apply(smoothSketch(samples));void close()}
  const theme=matchMedia('(prefers-color-scheme: dark)')
  theme.addEventListener('change',paint)
  dialog.addEventListener('closed',()=>theme.removeEventListener('change',paint),{once:true})
  paint()
}
