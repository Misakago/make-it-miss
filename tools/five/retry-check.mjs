/**
 * Interrupted downloads should preserve the requested start and intervention.
 * node tools/five/retry-check.mjs http://127.0.0.1:4173 [--fresh]
 * Use --fresh for a real, opt-in browser run after a failed download.
 */
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {unzipSync,strFromU8} from 'fflate'

const root=new URL(process.argv[2]||'http://127.0.0.1:4173').origin
const browser=await chromium.launch({headless:true,channel:process.env.CHROME_CHANNEL,args:['--enable-unsafe-swiftshader']})
const ctx=await browser.newContext({locale:'en-US',acceptDownloads:true,reducedMotion:'reduce',viewport:{width:1240,height:863}})
const page=await ctx.newPage()
const jsErrors=[]
page.on('pageerror',e=>jsErrors.push(e.message))
const query=()=>new URL(page.url()).searchParams
const ready=()=>page.waitForSelector('#trial[aria-disabled=false]',{timeout:90000})
const loaded=()=>page.waitForSelector('#photoPair[aria-busy=false]:not([data-error])',{timeout:60000})
const launch=async sel=>{
  await page.click(sel)
  await page.waitForSelector('#cancel:visible')
}
const cancel=async()=>{
  await page.click('#cancel')
  await page.waitForSelector('#cancel',{state:'hidden'})
  await ready()
}
const expectQueue=async(task,v,seed,key,value)=>{
  assert.equal(query().get('task'),task)
  assert.equal(query().get('v'),v)
  assert.equal(query().get('seed'),seed)
  assert.equal(query().get(key),value)
  assert.equal(query().has(key==='hard'?'push':'hard'),false)
  assert.equal(await page.isVisible('#runSeed'),true)
  assert.match(await page.textContent('#runSeed'),new RegExp(seed+'$'))
  assert.equal(await page.isVisible('#harder'),false)
}
const summary=async()=>page.evaluate(()=>Array.from(document.querySelectorAll('.paintCrops canvas'),canvas=>({
  caption:canvas.nextElementSibling.textContent,
  label:canvas.getAttribute('aria-label'),
  visible:getComputedStyle(canvas).visibility,
  blank:!canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data.some(x=>x)
})))
try{
  let deliver
  const opened=new Promise(resolve=>{deliver=resolve})
  await page.route('**/paint/pairs.json',async r=>{await opened;await r.continue()})
  await page.route('**/paint/1-shell.png',r=>r.abort('failed'))
  await page.goto(root+'/five/dots/?lang=en',{waitUntil:'domcontentloaded'})
  await page.waitForSelector('#whichPaint')
  assert(await page.isDisabled('#whichPaint'))
  assert(await page.isDisabled('#paint-delta'))
  deliver()
  await loaded()
  assert((await summary()).every(k=>!k.blank&&k.caption&&k.label))
  await page.selectOption('#whichPaint','1')
  await page.waitForSelector('#photoPair[aria-busy=false][data-error]')
  assert.equal(query().get('layout'),'2')
  assert((await summary()).every(k=>k.blank&&!k.caption&&!k.label&&k.visible==='hidden'))
  assert.equal(await page.locator('#openRaw a').count(),0)
  assert((await page.locator('#paintOld').getAttribute('disabled'))!==null)
  assert((await page.locator('#paintNew').getAttribute('disabled'))!==null)
  await page.selectOption('#whichPaint','0')
  await loaded()
  assert((await summary()).every(k=>!k.blank&&k.caption&&k.label&&k.visible==='visible'))
  const seed='8526727609902873'
  const shell=()=>expectQueue('earbuds','2',seed,'hard','shell')
  let release
  const freeze=new Promise(resolve=>{release=resolve})
  const worker='**/five.worker*.js'
  let attempted=0
  const block=async route=>{attempted++;await freeze;await route.abort('failed').catch(()=>{})}
  await page.route(worker,block)
  await launch('#paintOld')
  await cancel()
  await shell()
  await page.reload({waitUntil:'domcontentloaded'})
  await ready()
  await shell()
  await launch('#run')
  release()
  await ready()
  assert(attempted>=1)
  await shell()
  console.log('Saved RGB crops cleared after a failed fetch. Old white-port trial survived cancel, reload and failed worker download.')
  await page.unroute(worker,block)
  if(process.argv.includes('--fresh')){
    await launch('#run')
    await page.waitForSelector('#example:visible',{timeout:170000})
    await page.click('#images')
    const [file]=await Promise.all([page.waitForEvent('download'),page.click('#receipt')])
    const archive=unzipSync(readFileSync(await file.path()))
    const data=JSON.parse(strFromU8(archive['record.json']))
    assert.equal(data.origin,'browser')
    assert.equal(data.challenge,'shell')
    assert.equal(data.task,'earbuds')
    assert.equal(String(data.seed),seed)
    assert.equal(data.ok,false)
    assert.equal(data.moves,0)
    await page.click('#closeSheet')
    console.log('The recovered trial used the requested seed and white ports. Zero valid moves recorded.')
  }
  let resume
  const hold=new Promise(r=>{resume=r})
  await page.route(worker,async r=>{await hold;await r.abort().catch(()=>{})})
  await page.goto(root+'/five/?v=3&task=shoves&mode=shifted&seed=41783&push=45%2C-60&lang=en',{waitUntil:'domcontentloaded'})
  await page.waitForSelector('#aimStart')
  await launch('#aimStart')
  await cancel()
  await expectQueue('shoves','3','41783','push','45,-60')
  await page.selectOption('#version','2')
  await ready()
  await expectQueue('shoves','2','41783','push','45,-60')
  await page.click('#aim')
  await page.waitForSelector('#degree1')
  assert.equal(await page.textContent('#degree1'),'−60°')
  await page.click('#closeSheet')
  await page.click('#pens')
  await ready()
  assert.equal(query().get('task'),'pens')
  assert(!query().has('seed')&&!query().has('push')&&!query().has('hard'))
  assert.equal(await page.isVisible('#runSeed'),false)
  await page.click('#shoves')
  await ready()
  await launch('#harder')
  await cancel()
  await expectQueue('shoves','2','1','hard','wide')
  resume()
  assert.deepEqual(jsErrors,[])
  console.log('Angle pair survived cancellation and a version change. Task switch cleared the queue. Wide push retry matched the recording seed.')
}catch(e){
  console.error(page.url(),jsErrors)
  throw e
}finally{await browser.close()}
