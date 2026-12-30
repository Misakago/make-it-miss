/** Run against a built preview or the public site. One fresh browser run per
 * cell, with the same user-selected seed. The output is a compatibility
 * check. A simulated miss is reported and never retried or included in the
 * native results. No fixture, request interception or special page API. */
import {chromium,firefox,webkit} from 'playwright'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {unzipSync,strFromU8} from 'fflate'
import {readFileSync} from 'node:fs'

const args=process.argv.slice(2)
const engine=args[0]||'chromium'
const host=new URL(args[1]||'http://127.0.0.1:4173').origin
const seed=Number(args[2]??41783)
const revision=args.includes('--revision')
const frontier=args.includes('--frontier')
assert.ok(!revision||!frontier,'Select one controller')
const v=frontier?'3':revision?'2':null
assert(Number.isSafeInteger(seed)&&seed>=0)
const options={
  chromium:{args:['--enable-unsafe-swiftshader'],channel:process.env.CHROME_CHANNEL},
  firefox:{firefoxUserPrefs:{'webgl.force-enabled':true}}, webkit:{}
}
const hash=b=>createHash('sha256').update(b).digest('hex')
const expected=hash(readFileSync(new URL('../../five/'+(frontier?'frontier/':revision?'next/':'')+'policy.py',import.meta.url)))
assert(Object.hasOwn(options,engine))
const browser=await ({chromium,firefox,webkit}[engine]).launch({headless:true,...options[engine]})
try{
 const ctx=await browser.newContext({viewport:{width:390,height:844},locale:'en-US',reducedMotion:'reduce',colorScheme:'dark',acceptDownloads:true})
 const p=await ctx.newPage()
 const errors=[],offsite=new Set()
 p.on('pageerror',e=>errors.push(e.message))
 ctx.on('request',req=>{
   const u=new URL(req.url())
   if(['http:','https:'].includes(u.protocol)&&u.origin!==host)offsite.add(u.href)
 })
 const ready=()=>p.waitForSelector('#trial[aria-disabled="false"]',{timeout:30000})
 await p.goto(host+'/five/?lang=en'+(v?'&v='+v:''),{waitUntil:'domcontentloaded'})
 await ready()
 assert.equal(await p.inputValue('#version'),v??'1')
 console.log('Controller',expected)
 assert.equal(offsite.size,0)
 const counts=[]
 for(const mode of ['standard','shifted']){
  await p.click('#'+mode)
  await ready()
  for(const task of ['cube','letters','pens','earbuds','shoves']){
   await p.click('#'+task)
   await ready()
   await p.click('#trial')
   await p.locator('#seedInput input').fill(String(seed))
   await p.click('#seedForm md-filled-button')
   await p.waitForFunction(()=>document.getElementById('cancel').hidden,null,{timeout:165000})
   assert.equal(await p.textContent('#origin'),'Browser run',await p.textContent('#notice'))
   assert.equal(new URL(p.url()).searchParams.get('seed'),String(seed))
   assert.equal(new URL(p.url()).searchParams.get('v'),v)
   await p.click('#images')
   await p.waitForSelector('#raw:not([hidden])')
   const [dl]=await Promise.all([p.waitForEvent('download',{timeout:30000}),p.click('#receipt')])
   const bytes=readFileSync(await dl.path())
   const receipt=unzipSync(bytes)
   const r=JSON.parse(strFromU8(receipt['record.json']))
   const c=JSON.parse(strFromU8(receipt['control.json']))
   assert.equal(r.origin,'browser')
   assert.equal(r.policy_sha256,expected)
   assert.equal(hash(receipt['policy.py']),expected)
   assert.equal(r.task,task)
   assert.equal(r.seed,seed)
   assert.equal(r.shifted,mode==='shifted')
   assert.ok(['webgl2','software'].includes(r.camera_backend))
   assert.ok(r.views>=1&&r.views===c.images.length)
   assert.equal(c.actions.length,r.moves)
   for(const {file,sha256} of c.images){
     const png=receipt[file]
     assert.equal(hash(png),sha256)
     const view=new DataView(png.buffer,png.byteOffset,png.byteLength)
     assert.equal(view.getUint32(16),1040)
     assert.equal(view.getUint32(20),768)
   }
   console.log(engine,mode,task,seed,r.camera_backend,r.views,r.moves,r.ok?'pass':'miss',r.error||'')
   counts.push(r.ok)
   assert.equal(r.error,null)
   await p.click('#closeSheet')
   await ready()
  }
 }
 for(const u of offsite)assert.match(u,/^https:\/\/cdn\.jsdelivr\.net\/pyodide\/v314\.0\.8\/full\/opencv_python-[\w.-]+\.whl$/)
 assert.deepEqual(errors,[])
 console.log(engine,counts.filter(Boolean).length+'/'+counts.length,'browser runs passed the simulated tasks. All receipts validated.')
}finally{await browser.close()}
