/** Exercise the optional first-trial viewer against the real sealed records.
 * node tools/five/first-take/browser-check.mjs http://127.0.0.1:4173 --out=.tmp/first-qa
 * Use --firefox or --webkit for an alternate browser. No synthetic inputs.
 */
import {chromium,firefox,webkit} from 'playwright'
import {createHash} from 'node:crypto'
import {mkdirSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {gunzipSync} from 'node:zlib'
import {unzipSync,strFromU8} from 'fflate'
import assert from 'node:assert/strict'
const host=new URL(process.argv[2]||'http://127.0.0.1:4173').origin
const engine=process.argv.includes('--webkit')?'webkit':process.argv.includes('--firefox')?'firefox':'chromium'
const out=process.argv.find(x=>x.startsWith('--out='))?.slice(6)
if(out)mkdirSync(out,{recursive:true})
const sha=b=>createHash('sha256').update(b).digest('hex')
const bytes=name=>readFileSync(new URL('../../../'+name,import.meta.url))
const base='five/frontier/evidence/primary/'
const summary=JSON.parse(bytes(base+'summary.json'))
const program=bytes('five/frontier/policy.py')
assert.equal(sha(program),summary.policy_sha256)
assert.equal(program.length,4740)
assert.equal(summary.episodes,50000)
const mode={headless:true,...(engine==='chromium'?{channel:process.env.CHROME_CHANNEL,args:['--enable-unsafe-swiftshader']}: {})}
const browser=await ({chromium,firefox,webkit})[engine].launch(mode)
const p=await browser.newPage({acceptDownloads:true,locale:'en-US',viewport:{width:1342,height:850},reducedMotion:'reduce',colorScheme:'dark'})
const errors=[],external=[]
p.on('pageerror',e=>errors.push(e.message))
p.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+new URL(r.url()).pathname)})
p.on('request',r=>{const url=new URL(r.url());if(url.protocol.startsWith('http')&&url.origin!==host)external.push(url.origin)})
const query=()=>new URL(p.url()).searchParams
const snap=async key=>{
  await p.evaluate(()=>document.fonts.ready)
  if(out)await p.screenshot({fullPage:true,path:join(out,key+'.png')})
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&
    Array.from(document.querySelectorAll('dialog[open] .contents')).every(a=>a.scrollWidth<=a.clientWidth+1)),key+' overflow')
}
const ready=async task=>{
  await p.waitForFunction(task=>{
    const button=document.querySelector('#trial')
    const params=new URL(location.href).searchParams
    return button&&button.getAttribute('aria-disabled')==='false'&&params.get('task')===task&&params.get('take')==='1'
  },task,{timeout:60000})
  assert.equal(query().get('mode'),'shifted')
  assert.equal(await p.inputValue('#version'),'3')
}
const close=async()=>{
  await p.click('#closeSheet')
  await p.waitForFunction(()=>!document.querySelector('#sheet').open&&!document.querySelector('#contents').childElementCount)
}
try{
  await p.goto(host+'/five/?v=3&results=1&cell=cube-ood&trial=1&lang=en',{waitUntil:'domcontentloaded'})
  await p.waitForSelector('#trial3d',{timeout:60000})
  assert.match(await p.getAttribute('#trial3d','href'),/take=1.*task=cube/)
  await p.click('#firstFilm')
  await p.waitForSelector('#exploreFive')
  await p.waitForFunction(()=>document.querySelector('#trailer')?.readyState>=2,undefined,{timeout:90000})
  const play=await p.locator('#trailer').evaluate(v=>{
    v.pause()
    v.currentTime=13.1
    return [v.duration,v.videoWidth,v.videoHeight,v.textTracks.length]
  })
  assert(Math.abs(play[0]-16)<.06)
  assert.deepEqual(play.slice(1),[1080,1080,5])
  await p.waitForFunction(()=>{const v=document.getElementById('trailer');return !v.seeking&&v.currentTime>13})
  await snap('first-film')
  await p.click('#exploreFive')
  await p.waitForURL(u=>u.searchParams.get('take')==='1'&&!u.searchParams.get('film'))
  for(const task of ['cube','pens','earbuds','letters','shoves']){
    const k=task+'-ood',c=summary.cells[k],raw=bytes(base+k+'.jsonl.gz')
    assert.equal(sha(raw),c.gzip_sha256)
    const original=JSON.parse(gunzipSync(raw).toString().split('\n',1)[0])
    if(task!=='cube')await p.click('#'+task)
    await ready(task)
    assert.equal(await p.textContent('#origin'),'Trial 1 · Replay')
    assert.ok((await p.textContent('#seedValue')).includes(String(original.seed)))
    await snap(k)
    await p.click('#images')
    await p.waitForFunction(()=>document.querySelector('#capture').naturalWidth===1040)
    assert.equal(await p.locator('.sequence button').count(),original.views)
    const [file]=await Promise.all([p.waitForEvent('download',{timeout:45000}),p.click('#receipt')])
    if(out)await file.saveAs(join(out,k+'.zip'))
    const zip=unzipSync(readFileSync(await file.path()))
    const row=JSON.parse(strFromU8(zip['record.json'])),ctl=JSON.parse(strFromU8(zip['control.json']))
    assert.equal(ctl.origin,'native-reconstruction')
    assert.equal(ctl.index,0)
    assert.equal(ctl.source_row_sha256,original.row_sha256)
    assert.equal(sha(zip['policy.py']),summary.policy_sha256)
    assert.equal(sha(zip['actions.bin']),original.action_sha256)
    assert.equal(row.ok,original.ok)
    assert.deepEqual(row.score,original.score)
    assert.equal(row.seed,original.seed)
    const delta=['rgb_sha256','trace_sha256'].filter(key=>row[key]!==original[key])
    assert.deepEqual(ctl.differences,delta)
    for(const entry of ctl.images)assert.equal(sha(zip[entry.file]),entry.sha256)
    await close()
    console.log(k,original.seed,row.ok,original.views,'images',original.moves,'moves','differences',delta)
  }
  await p.click('#standard')
  await p.waitForFunction(()=>!new URL(location.href).searchParams.has('take')&&document.getElementById('trial').getAttribute('aria-disabled')==='false')
  assert.equal(query().get('mode'),'standard')
  assert.equal(await p.textContent('#filmTime'),'12s')
  await p.setViewportSize({width:375,height:810})
  for(const lang of ['zh-CN','zh-TW','ja','ko','en']){
    await p.goto(host+'/five/?take=1&task=cube&lang='+lang,{waitUntil:'domcontentloaded'})
    await ready('cube')
    await snap(lang+'-take')
    await p.click('#watch')
    await p.waitForSelector('#exploreFive')
    await snap(lang+'-film')
    await close()
  }
  assert.deepEqual(errors,[])
  assert.deepEqual(external,[])
  console.log(engine,'five selected reruns, film, ZIPs, mobile translations and standard reset verified',host)
}catch(e){
  console.error(p.url(),errors)
  await snap('problem').catch(()=>{})
  throw e
}finally{await browser.close()}
