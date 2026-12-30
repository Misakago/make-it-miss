import {verify} from './pixels'
import {w} from './words'
import {source} from '../controllers'
import {outside,esc} from '../ui'
import {repo} from '../model'

const sha='4fdd900e8999d8da9f17ee02c2dbcb8e7df8f3a987fecd5d74efd6d9e97a8dcb'
type XY=[number,number]
type Shape={time:number,view:number,slot:'L'|'R',outline:XY[],centroid:XY,tail:XY}
const pair=(v:XY)=>v[0]+','+(-v[1])
function figure(g:Shape){
  const left=g.slot==='L',side=w(left?'left':'right')
  const [x,y]=g.tail,[cx,cy]=g.centroid
  const dx=left?-1:1,tip=x+dx*6
  return `<figure>
    <svg viewBox="-25 -22 50 44" role="img" aria-label="RGB ${g.view+1} · ${side}">
      <polygon points="${g.outline.map(pair).join(' ')}"/>
      <path class="midline" d="M0 -20v40"/>
      <path d="M${cx-1.75} ${-cy}h3.5M${cx} ${-cy-1.75}v3.5"/>
      <path d="M0 ${-y}H${tip}l${-dx*2} -2M${tip} ${-y}l${-dx*2} 2"/>
      <circle cx="${x}" cy="${-y}" r="1"/>
    </svg><figcaption>RGB ${g.view+1} · ${g.time.toFixed(2)} s <strong>${side}</strong></figcaption></figure>`
}
export async function measurements(signal:AbortSignal){
  const res=await fetch('/five/frontier/shapes.json',{signal,mode:'same-origin',redirect:'error'})
  if(!res.ok)throw Error('Missing outlines')
  const bytes=new Uint8Array(await res.arrayBuffer())
  await verify(bytes,sha)
  const {rows}=JSON.parse(new TextDecoder().decode(bytes)) as {rows:[Shape,Shape][]}
  const text=source(3)
  const snippet=text.slice(text.indexOf('      p,a=box(loose[0])'),text.indexOf('      for z,w,t in')).trimEnd()
  if(!snippet.includes('d.imag.mean()')||rows.length!==128)throw Error('Incomplete source')
  return (index:number)=>`<p>${w('geometry')}</p>
    <div class="shapePanels">${rows[index].map(figure).join('')}</div>
    <p class="note">${w('picture')}</p>
    <details><summary>${w('code')}</summary>
      <pre tabindex="0"><code lang="en">${esc(snippet.split('\n').map(s=>s.slice(6)).join('\n'))}</code></pre>
      <div class="sheetActions">${outside(repo+'/blob/five-prereg-3/five/frontier/policy.py#L28-L57','policy.py')}
        ${outside(repo+'/blob/main/tools/five/frontier/shape_examples.py','shape_examples.py')}</div>
    </details>`
}
