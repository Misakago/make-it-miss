/** Verify the two manual push controls in a normal browser.
 * node tools/five/aim-check.mjs http://127.0.0.1:4173 --fresh --out=.tmp/aim
 * --fresh consents to fetching the optional simulation runtime.
 */
import {chromium,firefox,webkit} from 'playwright'
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {unzipSync,strFromU8} from 'fflate'
const root=new URL(process.argv[2]||'http://127.0.0.1:4173').origin
const engine=process.argv.includes('--webkit')?'webkit':process.argv.includes('--firefox')?'firefox':'chromium'
const fresh=process.argv.includes('--fresh')
const output=process.argv.find(k=>k.startsWith('--out='))?.slice(6)
if(output)mkdirSync(output,{recursive:true})
const hash=x=>createHash('sha256').update(x).digest('hex')
const browser=await ({chromium,firefox,webkit})[engine].launch({headless:true,...(engine==='chromium'?{channel:process.env.CHROME_CHANNEL,args:['--enable-unsafe-swiftshader']}: {})})
const context=await browser.newContext({locale:'en-US',viewport:{width:1372,height:860},colorScheme:'light',reducedMotion:'reduce',acceptDownloads:true})
if(engine==='chromium')await context.grantPermissions(['clipboard-read','clipboard-write'],{origin:root})
const p=await context.newPage()
const base=root+'/five/?v=3&task=shoves&mode=shifted&seed=41783&push='
const bad=[],hosted=new Set()
p.on('pageerror',e=>bad.push(e.message))
p.on('response',r=>{if(r.status()>=400)bad.push(r.status()+' '+new URL(r.url()).pathname)})
p.on('request',r=>{
  const u=new URL(r.url())
  if(u.protocol.startsWith('http')&&u.origin!==root)hosted.add(u.href)
})
const goto=url=>p.goto(url,{waitUntil:'domcontentloaded'})
const snap=async name=>{
  await p.evaluate(()=>document.fonts.ready)
  if(output)await p.screenshot({path:join(output,name+'.png'),fullPage:true})
  const overflow=await p.evaluate(()=>[document.documentElement.scrollWidth-innerWidth,...Array.from(
    document.querySelectorAll('dialog[open] .contents'),node=>node.scrollWidth-node.clientWidth)])
  assert(overflow.every(n=>n<=1),name+' overflow '+overflow)
}
const ready=()=>p.waitForSelector('#trial[aria-disabled=false]',{timeout:50000})
const dialog=()=>p.waitForSelector('#aimStart',{timeout:45000})
const close=async()=>{
  await p.click('#closeSheet')
  await p.waitForFunction(()=>!document.querySelector('#sheet').open&&!document.getElementById('contents').childElementCount)
}
const run=async(id,code,title)=>{
  await p.waitForFunction(([v,expected])=>{
    const q=new URL(location.href).searchParams
    return document.getElementById('sheet').open===false&&
      !document.getElementById('trial').disabled&&document.getElementById('example').hidden===false&&
      q.get('push')===expected&&Number(q.get('v')||1)===v
  },[id,code],{timeout:180000})
  assert.equal(new URL(p.url()).searchParams.get('seed'),'41783')
  await snap(title)
  await p.click('#images')
  const [file]=await Promise.all([p.waitForEvent('download'),p.click('#receipt')])
  if(output)await file.saveAs(join(output,title+'.zip'))
  const files=unzipSync(readFileSync(await file.path()))
  const row=JSON.parse(strFromU8(files['record.json']))
  const control=JSON.parse(strFromU8(files['control.json']))
  const policy=readFileSync(new URL('../../five/'+(id===3?'frontier/':id===2?'next/':'')+'policy.py',import.meta.url))
  assert.equal(row.seed,41783)
  assert.equal(row.shifted,true)
  assert.equal(row.origin,'browser')
  assert.equal(row.task,'shoves')
  assert.equal(row.policy_sha256,hash(policy))
  assert.equal(row.challenge,code?'aim:'+code:undefined)
  assert.equal(row.moves*57,files['actions.bin'].length)
  assert.equal(hash(files['actions.bin']),row.action_sha256)
  assert.equal(row.views,control.images.length)
  assert.equal(typeof row.ok,'boolean')
  assert.equal(row.score.pushes.length,2)
  for(const e of row.score.pushes)assert.equal(e[4],.04)
  await close()
  console.log(title,row.ok,row.moves,row.views,row.score.pushes)
  return hash(files['rgb-00.png'])
}
try{
  await goto(base+'0,60&lang=en')
  await dialog()
  assert.equal(await p.textContent('#degree0'),'0°')
  assert.equal(await p.textContent('#degree1'),'+60°')
  await snap('initial')
  const sliders=p.locator('.aimGrid').getByRole('slider')
  assert.equal(await sliders.count(),2)
  await sliders.first().press('End')
  await sliders.nth(1).press('Home')
  assert.equal(await p.textContent('#degree0'),'+60°')
  assert.equal(await p.textContent('#degree1'),'−60°')
  const check=await p.locator('#fan0').boundingBox()
  await p.mouse.move(check.x+check.width*.52,check.y+check.height*.74)
  await p.mouse.down()
  await p.mouse.move(check.x+check.width*.8,check.y+check.height*.595,{steps:6})
  await p.mouse.up()
  assert.equal(await p.textContent('#degree0'),'+45°')
  await snap('aimed')
  if(engine==='chromium'){
    await p.click('#aimCopy')
    const shared=new URL(await p.evaluate(()=>navigator.clipboard.readText()))
    assert.equal(shared.origin,root);assert.equal(shared.searchParams.get('push'),'45,-60')
    assert.equal(shared.searchParams.get('seed'),'41783')
    await goto(shared.href)
    await dialog()
    assert.equal(await p.textContent('#degree0'),'+45°')
  }
  assert.equal(hosted.size,0)
  if(fresh){
    await p.click('#aimStart')
    const rgb=await run(3,'45,-60','chosen')
    await p.click('#aim')
    await p.waitForSelector('#aimCopy')
    assert.match(await p.textContent('.aimDetails'),/Last run.*mm/)
    await snap('history')
    await close()
    await p.selectOption('#version','2')
    const old=await run(2,'45,-60','older')
    assert.equal(rgb,old,'new and old starting photo')
    await p.click('#harder')
    const original=await run(2,null,'normal')
    assert.equal(rgb,original,'normal starting photo')
    for(const u of hosted)assert.match(u,/^https:\/\/cdn\.jsdelivr\.net\/pyodide\/v314\.0\.8\/full\/opencv_python-[\w.-]+\.whl$/)
  }else await close()
  await p.setViewportSize({width:360,height:768})
  const headlines=new Set()
  for(const lang of ['en','zh-CN','zh-TW','ko','ja']){
    await goto(base+'-60,60&lang='+lang)
    await dialog()
    if(lang==='zh-CN'||lang==='ko'){await close();await p.click('#theme');await p.click('#aim');await dialog()}
    headlines.add(await p.textContent('#sheetTitle'))
    await snap(lang)
    await close()
    await p.click('#pens')
    await ready()
    assert.equal(await p.isVisible('#aim'),false)
    assert.equal(new URL(p.url()).searchParams.has('push'),false)
  }
  assert.equal(headlines.size,5)
  for(const invalid of ['-61,5','0,61','0,-0','6,4,9','10.1,20','01,9']){
    await goto(base+invalid)
    await ready()
    assert.equal(new URL(p.url()).searchParams.has('push'),false)
    assert.equal(await p.isVisible('#aimStart'),false)
  }
  assert.deepEqual(bad,[])
  console.log(engine,root,'verified shared manual pushes, slider, pointer, translations, clamping and task reset')
}catch(e){
  console.error(p.url(),bad)
  await snap('problem').catch(()=>{})
  throw e
}finally{await browser.close()}
