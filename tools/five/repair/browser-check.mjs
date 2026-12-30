/** Exercise the two real UI paths. Pass the site origin, --fresh for a live
 * run, and --results once the second archive has been published. */
import {chromium} from 'playwright'
import {mkdirSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {strFromU8,unzipSync} from 'fflate'

const host=new URL(process.argv[2]||'http://127.0.0.1:38908').origin
const capture=process.argv.find(x=>x.startsWith('--screens='))?.slice(10)
if(capture)mkdirSync(capture,{recursive:true})
const fresh=process.argv.includes('--fresh'),results=process.argv.includes('--results')
const hash=b=>createHash('sha256').update(b).digest('hex')
const program=id=>readFileSync(new URL('../../../five/'+(id===2?'next/':'')+'policy.py',import.meta.url))
const first=program(1),second=program(2)
assert.equal(first.length,4050)
assert.equal(second.length,4405)
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL,headless:true,args:['--enable-unsafe-swiftshader']})
try{
 const ctx=await browser.newContext({viewport:{width:1320,height:820},colorScheme:'light',locale:'en-US',
   reducedMotion:'reduce',acceptDownloads:true,permissions:['clipboard-read','clipboard-write']})
 const page=await ctx.newPage()
 const errors=[],external=new Set()
 page.on('pageerror',e=>errors.push(e.message))
 page.on('request',r=>{
   const u=new URL(r.url())
   if(u.protocol.startsWith('http')&&u.origin!==host)external.add(u.href)
 })
 page.on('response',r=>{if(r.status()>=400)errors.push([r.status(),new URL(r.url()).pathname])})
 const url=()=>new URL(page.url()).searchParams
 const ready=()=>page.waitForSelector('#trial[aria-disabled=false]')
 const close=async()=>{
   await page.click('#closeSheet')
   await page.waitForSelector('#sheet:not([open])',{state:'attached'})
   await page.waitForFunction(()=>!document.getElementById('contents').childElementCount)
 }
 const shot=async name=>{
   await page.evaluate(()=>document.fonts.ready)
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true,name+' overflow')
   if(capture)await page.screenshot({path:join(capture,name+'.png'),fullPage:true})
 }
 const download=async id=>{
   const [dl]=await Promise.all([page.waitForEvent('download'),page.click('#'+id)])
   return readFileSync(await dl.path())
 }
 const receipt=async source=>{
   await page.click('#images')
   await page.waitForSelector('#raw:not([hidden]), #capture:not([hidden])')
   const data=unzipSync(await download('receipt'))
   assert.equal(hash(data['policy.py']),hash(source))
   const row=JSON.parse(strFromU8(data['record.json']))
   assert.equal(row.policy_sha256,hash(source))
   assert.equal(hash(data['actions.bin']),row.action_sha256)
   const {images}=JSON.parse(strFromU8(data['control.json']))
   assert.equal(images.length,row.views)
   for(const {file,sha256} of images)assert.equal(hash(data[file]),sha256)
   await close()
   console.log(row.task,row.seed,source.length,row.views,row.moves,row.ok?'passed':'missed')
   return row
 }
 const film=async file=>{
   await page.waitForFunction(()=>document.getElementById('trailer')?.readyState>=2)
   const media=page.locator('#trailer')
   const [duration,languages]=await media.evaluate(v=>[v.duration,[...v.textTracks].map(t=>t.language)])
   assert.equal(duration,16)
   assert.deepEqual(languages,['en','zh-CN','zh-TW','ja','ko'])
   assert.equal(await page.locator('.filmSheet a[download]').getAttribute('href'),file)
   await media.evaluate(v=>{v.pause();v.currentTime=12.17;v.textTracks[1].mode='showing'})
   await page.waitForFunction(()=>{const v=document.getElementById('trailer')
     return !v.seeking&&Math.abs(v.currentTime-12.17)<.01&&v.textTracks[1].activeCues.length>0})
   await shot(file.includes('/repair/')?'repair-film':'original-film')
   await close()
 }
 await page.goto(host+'/five/?repair=1&lang=en',{waitUntil:'domcontentloaded'})
 await page.waitForSelector('#rpCompare')
 await ready()
 assert.equal(url().get('repair'),'1')
 await shot('failure')
 await page.click('#rp-sensor')
 await page.waitForSelector('img.rpRaw')
 await page.click('#rp-contours')
 await page.click('#rpOutcome')
 await page.waitForSelector('#repairResult1:not(:empty)')
 assert.equal(await page.textContent('#repairResult1'),'Passed')
 assert.equal(await page.textContent('#repairResult0'),'Missed')
 await shot('outcome')
 await page.click('#rpFilm')
 await film('/five/repair/film.mp4')
 assert(!url().has('repair'))
 await shot('home')
 await page.click('#watch')
 await film('/five/film.mp4')
 for(const id of [1,2,1]){
   await page.selectOption('#version',String(id))
   await ready()
   assert.equal(url().get('v'),id===2?'2':null)
   assert.match(await page.textContent('#heading'),id===2?/4,405/:/4,050/)
   await page.click('#program')
   assert.equal(hash(await download('download')),hash(program(id)))
   await close()
   const row=await receipt(program(id))
   assert.equal(row.seed,1)
 }
 assert.equal(external.size,0)
 if(results){
   await page.click('#repair')
   await page.click('#rpResults')
   await page.waitForSelector('#draw2[aria-pressed=true]')
   await page.click('#cell-earbuds-ood')
   await page.waitForSelector('#facts b')
   const raw=async()=>JSON.parse(await page.textContent('#trialPeek pre'))
   assert.equal((await raw()).policy_sha256,hash(second))
   await page.click('#trialCopy')
   const share=new URL(await page.evaluate(()=>navigator.clipboard.readText()))
   assert.equal(share.searchParams.get('v'),'2')
   assert.equal(share.searchParams.get('trial'),String((await raw()).index+1))
   await page.click('#draw1')
   await page.waitForSelector('#draw1[aria-pressed=true]')
   await page.click('#failedGroups button')
   await page.waitForSelector('#facts b')
   assert.equal((await raw()).policy_sha256,hash(first))
   assert.equal((await raw()).index,1371)
   await page.click('#resultRepair')
   await page.waitForSelector('#rpCompare')
   await close()
   await page.goto(share.href)
   await page.waitForSelector('#facts b')
   assert.equal((await raw()).policy_sha256,hash(second))
   assert.equal(share.searchParams.get('trial'),String((await raw()).index+1))
   await close()
   await ready()
   assert.equal(url().get('v'),'2')
   console.log('Both trial indexes, shared URL and repair link verified')
 }
 if(fresh){
   await page.click('#repair')
   await page.click('#rpRetry')
   await page.waitForFunction(()=>document.getElementById('origin').textContent==='Browser run',null,{timeout:180000})
   await ready()
   const retry=await receipt(second)
   assert.equal(retry.seed,5765513359403292)
   assert.equal(retry.task,'shoves')
   assert.equal(retry.shifted,false)
   assert.equal(retry.error,null)
   assert.equal(url().get('v'),'2')
   assert.equal(url().get('seed'),String(retry.seed))
   await page.click('#repair')
   await page.click('#rpFresh')
   await page.waitForFunction(()=>document.getElementById('origin').textContent==='Browser run'&&
     new URL(location.href).searchParams.get('seed')!=='5765513359403292',null,{timeout:180000})
   await ready()
   const other=await receipt(second)
   assert.equal(other.task,'shoves')
   assert.equal(other.error,null)
   assert.notEqual(other.seed,retry.seed)
 }
 for(const u of external)assert.match(u,/^https:\/\/cdn\.jsdelivr\.net\/pyodide\/v314\.0\.8\/full\/opencv_python-[\w.-]+\.whl$/)
 for(const [lang,width] of [['en',390],['zh-CN',360],['zh-TW',320],['ja',375],['ko',412]]){
   await page.setViewportSize({width,height:844})
   await page.goto(host+'/five/?lang='+lang+'&v=2')
   await ready()
   assert.equal(await page.getAttribute('html','lang'),lang)
   await page.click('#theme')
   await shot('mobile-'+lang)
   await page.click('#repairMobile')
   await page.waitForSelector('#rpCompare')
   await shot('mobile-fix-'+lang)
   await close()
   await page.click('#studyMobile')
   await page.waitForSelector('.caseSheet[open]')
   await close()
 }
 assert.deepEqual(errors,[])
 console.log('Validated versions, receipts, replay, films and all languages on',host)
}finally{await browser.close()}
