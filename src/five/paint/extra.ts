import {repo} from '../model'
import {fingerprint} from '../edition'
import {outside} from '../ui'
import {d} from '../details'
import {t,lang} from '../words'
import {w} from './words'
import {verify} from './pixels'
const plan='c351078946a80bc6727973be482e8977e45242e8667d6e4595e6b1690b067642'
type ExtraCell={n:number,success:number,rate:number,rows_sha256:string,gzip_sha256:string}
export async function extra(target:HTMLElement,interactive=false):Promise<Record<string,ExtraCell>|undefined>{
  try{
    const res=await fetch('/five/frontier/extra.json',{mode:'same-origin',redirect:'error'})
    if(!res.ok)throw Error('Incomplete archive')
    const raw=new Uint8Array(await res.arrayBuffer())
    await verify(raw,'545536618e28e6fbb48a5076d18aa8430b548f7bd9ef91881248e9bb3d78d962')
    const data=JSON.parse(new TextDecoder().decode(raw))
    if(!target.isConnected)return
    if(data.primary!==false||data.pilot!==false||data.episodes!==4000||data.policy_sha256!==fingerprint(3)||
      data.protocol_sha256!==plan||Object.keys(data.cells).length!==4)throw Error('Wrong experiment')
    const cells:Record<string,ExtraCell>={}
    const fmt=(task:'earbuds'|'shoves',group:'standard'|'ood')=>{
      const key=task+'-'+group,name='extra-'+key
      const r=data.cells[key]
      if(r.n!==1000||!Number.isInteger(r.success)||r.success<0||r.success>1000||r.rate!==r.success/1000||
        r.failures.length!==1000-r.success)throw Error('Different counts')
      cells[name]=r
      const label=t(task)+' · '+t(group==='ood'?'shifted':'standard')+' · '+d(task==='shoves'?'wideBadge':'shellBadge')
      const count=r.success.toLocaleString('en-US')+' / 1,000'
      const attrs=`class="extraRate" aria-label="${label} · ${count}"`
      return interactive
        ?`<td><button type="button" ${attrs} id="cell-${name}" aria-expanded="false" aria-controls="trialPeek" disabled>${count}</button></td>`
        :`<td><a ${attrs} href="/five/?v=3&results=1&cell=${name}&lang=${lang}">${count}</a></td>`
    }
    target.innerHTML=`<h3>${w('harder')}</h3>
      <p>${w('separate')} ${w('inspect')}</p>
      <table><thead><tr><th scope="col">${d('task')}</th><th scope="col">${t('standard')}</th><th scope="col">${t('shifted')}</th></tr></thead>
      <tbody>${(['earbuds','shoves'] as const).map(task=>`<tr><th scope="row">${task==='earbuds'?w('shell'):d('wideBadge')}</th>${fmt(task,'standard')}${fmt(task,'ood')}</tr>`).join('')}</tbody></table>
      <div class="sheetActions">${outside(repo+'/blob/main/tools/five/frontier/OOD.md',d('reference'))}
      ${outside(repo+'/tree/main/five/frontier/evidence/extra',w('source'))}</div>`
    return cells
  }catch{
    if(target.isConnected)target.textContent=d('none')
  }
}
