/** Check fresh-layout study, the four exact row archives, browser replay and clean switching. */
import {chromium,firefox,webkit} from 'playwright'
import {readFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {unzipSync,strFromU8} from 'fflate'
import assert from 'node:assert/strict'

const host=new URL(process.argv[2]||'http://127.0.0.1:4173').origin
const out=process.argv.find(x=>x.startsWith('--out='))?.slice(6)
if(out)mkdirSync(out,{recursive:true})
const fresh=process.argv.includes('--fresh')
const tableOnly=process.argv.includes('--table-only')
const engine=process.argv.includes('--webkit')?'webkit':process.argv.includes('--firefox')?'firefox':'chromium'
const digest=body=>createHash('sha256').update(body).digest('hex')
const archive=file=>readFileSync(new URL('../../../five/frontier/evidence/extra/'+file,import.meta.url))
const study=JSON.parse(archive('summary.json'))
const browser=await ({chromium,firefox,webkit})[engine].launch({headless:true,...(engine==='chromium'?{
  channel:process.env.CHROME_CHANNEL,args:['--enable-unsafe-swiftshader']}: {})})
const ctx=await browser.newContext({locale:'en-US',viewport:{width:1240,height:866},
  colorScheme:'dark',reducedMotion:'reduce',acceptDownloads:true})
const p=await ctx.newPage()
const bad=[]
p.on('pageerror',e=>bad.push(e.message))
p.on('response',res=>{if(res.status()>=400)bad.push([new URL(res.url()).pathname,res.status()])})
const wait=s=>p.waitForSelector(s,{timeout:65000})
const snap=async label=>{
  if(out)await p.screenshot({path:join(out,label+'.png')})
  const dx=await p.evaluate(()=>['html','dialog[open] .contents'].map(sel=>{
    const el=document.querySelector(sel)
    return el.scrollWidth-el.clientWidth
  }))
  assert(dx.every(n=>n<=1),label+' '+dx)
}
const selected=async (key,n)=>{
  await wait('#facts b')
  const lines=gunzipSync(archive(key+'.jsonl.gz')).toString().trimEnd().split('\n')
  const row=JSON.parse(lines[n-1])
  assert.equal(await p.locator('#entry').inputValue(),String(n))
  assert.equal(await p.locator('#entry').getAttribute('max'),'1000')
  assert.deepEqual(JSON.parse(await p.textContent('#trialPeek pre')),row)
  const query=new URL(p.url()).searchParams
  assert.equal(query.get('cell'),'extra-'+key)
  assert.equal(query.get('trial'),String(n))
  assert.equal(await p.locator('#trial3d').count(),0)
  assert.equal(await p.locator('.extraRate[aria-expanded=true]').count(),1)
  assert.equal(await p.locator('.cellRate[aria-expanded=true]').count(),0)
  assert.equal(await p.locator('#badTrial').isVisible(),false)
  assert.equal(await p.isVisible('#repeat'),true)
  if(key.startsWith('shoves')){
    const text=await p.textContent('#facts')
    for(const [,x,y] of row.intervention.planned)
      assert(text.includes((Math.atan2(x,-y)*180/Math.PI).toFixed(2)+'°'))
    for(const [letter,,mm] of row.score.pushes)
      assert(text.includes(letter+' '+mm.toFixed(2)+' mm'))
  }
  console.log(key,n,row.views,row.moves)
  return row
}
try{
  const entry=host+'/five/dots/?lang=en'
  await p.goto(entry,{waitUntil:'domcontentloaded'})
  await wait('#extraGroups .extraRate')
  assert.equal(await p.locator('#extraGroups .extraRate').count(),4)
  const urls={}
  for(const cell of Object.keys(study.cells)){
    const link=p.locator('#extraGroups a[href*="extra-'+cell+'"]')
    urls[cell]=new URL(await link.getAttribute('href'),host)
    assert.equal(urls[cell].searchParams.get('cell'),'extra-'+cell)
    const r=await ctx.request.get(host+'/five/frontier/records/extra-'+cell+'.bin')
    assert(r.ok())
    const bytes=await r.body()
    assert.equal(digest(bytes),study.cells[cell].gzip_sha256)
    assert.equal(digest(gunzipSync(bytes)),study.cells[cell].rows_sha256)
  }
  await p.locator('#extraGroups').scrollIntoViewIfNeeded()
  await snap('extra')
  if(!tableOnly){
    const url=urls['shoves-ood']
    url.searchParams.set('trial','38')
    await p.goto(url.href,{waitUntil:'domcontentloaded'})
    const r=await selected('shoves-ood',38)
    assert.equal(r.moves,74)
    assert.equal(r.views,10)
    await snap('ten')
    await p.locator('#entry').fill('1001')
    assert.equal(await p.locator('#entry').getAttribute('aria-invalid'),'true')
    assert.equal(await p.locator('#facts b').count(),0)
    await p.locator('#entry').fill('660')
    await selected('shoves-ood',660)
    await p.setViewportSize({width:360,height:768})
    for(const k of ['earbuds-standard','shoves-standard','earbuds-ood','shoves-ood']){
      await p.click('#cell-extra-'+k)
      await wait('#facts b')
      await p.locator('#entry').fill('1')
      await selected(k,1)
      await p.locator('#trialPeek').scrollIntoViewIfNeeded()
      await snap(k)
    }
    await p.click('#cell-shoves-ood')
    await wait('#facts b')
    assert.equal(await p.locator('.extraRate[aria-expanded=true]').count(),0)
    assert.equal(await p.locator('#entry').getAttribute('max'),'5000')
    if(fresh){
      for(const [key,n] of [['shoves-ood',38],['earbuds-standard',1]]){
        if(!await p.isVisible('#sheet'))await p.click('#report')
        await p.click('#cell-extra-'+key)
        await wait('#facts b')
        await p.locator('#entry').fill(String(n))
        const row=await selected(key,n)
        await p.click('#repeat')
        await p.waitForFunction(seed=>!document.getElementById('example').hidden&&new URL(location.href).searchParams.get('seed')===seed,String(row.seed),{timeout:170000})
        await p.click('#images')
        const [file]=await Promise.all([p.waitForEvent('download'),p.click('#receipt')])
        if(out)await file.saveAs(join(out,key+'-'+n+'.zip'))
        const run=JSON.parse(strFromU8(unzipSync(readFileSync(await file.path()))['record.json']))
        assert.equal(run.origin,'browser')
        assert.equal(run.seed,row.seed)
        assert.equal(run.shifted,row.shifted)
        assert.equal(run.task,row.task)
        assert.equal(run.challenge,row.task==='shoves'?'wide':'shell')
        assert.equal(run.policy_sha256,study.policy_sha256)
        console.log('browser',run.challenge,run.views,run.moves,run.ok)
        await p.click('#closeSheet')
      }
    }
  }
  assert.deepEqual(bad,[])
  console.log('Verified supplementary records and navigation',engine,host)
}catch(e){
  if(out)await p.screenshot({path:join(out,'failure.png')}).catch(()=>{})
  console.log(p.url(),bad)
  throw e
}finally{await browser.close()}
