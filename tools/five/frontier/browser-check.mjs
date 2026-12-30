/** UI audit for the 4,740 byte controller. --fresh opts in to the simulation
 * download. --archive requires the sealed third draw. --all checks 256 PNGs. */
import {chromium,firefox,webkit} from 'playwright'
import {createHash} from 'node:crypto'
import {mkdirSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {unzipSync,strFromU8} from 'fflate'
const origin=new URL(process.argv[2]||'http://127.0.0.1:38908').origin
const engine=process.argv.includes('--firefox')?'firefox':process.argv.includes('--webkit')?'webkit':'chromium'
const archive=process.argv.includes('--archive'),fresh=process.argv.includes('--fresh'),all=process.argv.includes('--all')
const shots=process.argv.find(x=>x.startsWith('--screens='))?.slice(10)
if(shots)mkdirSync(shots,{recursive:true})
const sha=b=>createHash('sha256').update(b).digest('hex')
const policy=id=>readFileSync(new URL('../../../five/'+(id===3?'frontier/':id===2?'next/':'')+'policy.py',import.meta.url))
const browser=await ({chromium,firefox,webkit})[engine].launch({headless:true,...(engine==='chromium'?{channel:process.env.CHROME_CHANNEL,args:['--enable-unsafe-swiftshader']}: {})})
try{
  const p=await browser.newPage({viewport:{width:1372,height:864},locale:'en-US',reducedMotion:'reduce',colorScheme:'light',acceptDownloads:true})
  const missed=[],warnings=[],external=new Set()
  p.on('pageerror',e=>missed.push(e.message))
  p.on('console',m=>{if(m.type()==='warning')warnings.push(m.text().slice(0,220))})
  p.on('request',req=>{
    const u=new URL(req.url())
    if(u.protocol.startsWith('http')&&u.origin!==origin)external.add(u.href)
  })
  p.on('response',r=>{
    const path=new URL(r.url()).pathname
    if(r.status()>=400&&(archive||path!=='/five/frontier/extra.json'))missed.push(r.status()+' '+path)
  })
  const screen=async name=>{
    await p.evaluate(()=>document.fonts.ready)
    if(shots)await p.screenshot({path:join(shots,name+'.png'),fullPage:true})
    assert.deepEqual(await p.evaluate(()=>[document.documentElement.scrollWidth-innerWidth,...[...document.querySelectorAll('#sheet[open] .contents')].map(e=>e.scrollWidth-e.clientWidth)].filter(k=>k>1)),[],name+' has horizontal overflow')
  }
  const close=async()=>{
    await p.click('#closeSheet')
    await p.waitForSelector('#sheet:not([open])',{state:'attached'})
    await p.waitForFunction(()=>!document.getElementById('contents').childElementCount)
  }
  const ready=()=>p.waitForSelector('#trial[aria-disabled=false]',{timeout:45000})
  const state=()=>new URL(p.url()).searchParams
  const url=origin+'/five/?v=3&task=earbuds&mode=standard&lang=en'
  const paint=async()=>{
    await p.waitForSelector('#photoPair[aria-busy=false]')
    if(!/798,720/.test(await p.textContent('#impact')))throw Error('No pixels '+warnings.at(-1))
    const counts=(await p.locator('#photoPair figcaption').allTextContents()).map(x=>parseInt(x))
    const number=counts.reduce((a,b)=>a+b,0)
    assert.ok(number>=114&&number<=126)
    assert.ok((await p.textContent('#impact')).startsWith(number+' / '))
    return number
  }
  const receipt=async id=>{
    await p.click('#images')
    const [download]=await Promise.all([p.waitForEvent('download',{timeout:30000}),p.click('#receipt')])
    if(shots)await download.saveAs(join(shots,download.suggestedFilename()))
    const data=unzipSync(readFileSync(await download.path()))
    assert.equal(sha(data['policy.py']),sha(policy(id)))
    const row=JSON.parse(strFromU8(data['record.json']))
    assert.equal(row.policy_sha256,sha(policy(id)))
    assert.match(strFromU8(data['README.txt']),/tools\/five\/receipt\.py/)
    assert.ok(!/https?:|file:\/|blob:/.test(row.error||''))
    assert.equal(data['actions.bin'].length,57*row.moves)
    assert.equal(sha(data['actions.bin']),row.action_sha256)
    const control=JSON.parse(strFromU8(data['control.json']))
    assert.equal(control.images.length,row.views)
    for(const {file,sha256} of control.images)assert.equal(sha(data[file]),sha256)
    await close()
    console.log(id,row.task,row.seed,row.challenge??'plain',row.moves,row.ok?'pass':'miss')
    return row
  }
  const local=async(id,condition)=>{
    await p.waitForFunction(([c,v])=>{
      const u=new URL(location.href)
      return !document.getElementById('sheet').open&&!document.getElementById('trial').disabled&&
        document.getElementById('example').hidden===false&&u.searchParams.get('hard')===c&&u.searchParams.get('v')===String(v)
    },[condition??null,id],{timeout:185000})
    const record=await receipt(id)
    assert.equal(record.challenge,condition)
    assert.equal(String(record.seed),state().get('seed'))
    return record
  }
  try{
    await p.goto(url+'&paint=1',{waitUntil:'domcontentloaded'})
    await ready()
    assert.equal(await p.inputValue('#version'),'3')
    assert.equal(await paint(),123)
    await screen('open')
    await p.click('#paint-delta')
    assert.equal(state().get('contrast'),'delta')
    await screen('delta')
    await p.click('#paint-native')
    assert.equal(await paint(),123)
    const layouts=all?Array.from({length:127},(_,i)=>i+1):[63,64,87,127]
    await p.click('#paintRule>summary')
    await p.waitForSelector('.shapePanels strong')
    await p.click('#ruleDetail summary')
    assert.match(await p.textContent('#ruleDetail code'),/d\.imag\.mean\(\)/)
    await screen('outlines')
    for(const i of layouts){
      await p.selectOption('#whichPaint',String(i))
      await paint()
      assert.equal(state().get('layout'),String(i+1))
      assert.deepEqual((await p.locator('.shapePanels strong').allTextContents()).sort(),['Left well','Right well'])
    }
    console.log(engine,layouts.length+1,'opening pairs validated')
    if(archive){
      await p.waitForSelector('#extraGroups tbody')
      assert.equal(await p.locator('#extraGroups td').count(),4)
    }
    await close()
    await screen('home')
    assert.equal(await p.textContent('#filmTime'),'12s')
    assert.equal((await receipt(3)).seed,1)
    assert.equal(external.size,0)
    await p.click('#watch')
    if(engine==='chromium'){
      await p.waitForFunction(()=>document.getElementById('trailer')?.readyState>=2)
      const meta=await p.locator('#trailer').evaluate(v=>{
        v.pause();v.currentTime=10.6;v.textTracks[1].mode='showing'
        return [v.duration,v.textTracks.length]
      })
      assert.deepEqual(meta,[12,5])
      await p.waitForFunction(()=>{const v=document.getElementById('trailer');return !v.seeking&&v.currentTime>10.5&&v.textTracks[1].activeCues?.length===1})
      await screen('film')
    }
    await close()
    if(archive){
      await p.click('#report')
      for(const id of [3,1,2,3]){
        if(await p.getAttribute('#draw'+id,'aria-pressed')==='false')await p.click('#draw'+id)
        await p.waitForSelector('#draw'+id+'[aria-pressed=true]')
        await p.waitForSelector('#cell-shoves-ood')
        assert.equal(await p.locator('.cellRate').count(),10)
        await p.click('#cell-shoves-ood')
        await p.waitForSelector('#facts b')
        if(id===3)await p.waitForSelector('#expandedStudy tbody')
      }
      await close()
    }
    if(fresh){
      await p.click('#repair')
      await paint()
      await p.click('#paintOld')
      const old=await local(2,'shell')
      assert.equal(old.seed,8526727609902873)
      assert.equal(old.moves,0)
      assert.equal(old.ok,false)
      assert.equal(await p.textContent('#images span'),'1 image')
      assert.match(await p.textContent('#time'),/0\.6 s$/)
      assert.match(await p.textContent('#runText'),/Retry with the outline rule/)
      await screen('before')
      if(process.argv.includes('--use-menu'))await p.selectOption('#version','3')
      else await p.click('#run')
      const next=await local(3,'shell')
      assert.equal(next.seed,old.seed)
      assert.equal(next.ok,true)
      assert.equal(next.moves,22)
      await screen('after')
      await p.click('#harder')
      const original=await local(3)
      assert.equal(original.seed,next.seed)
      assert.equal(original.ok,true)
      console.log('Same action bytes across colors in browser',original.action_sha256===next.action_sha256)
      await p.click('#shoves')
      await ready()
      await p.click('#harder')
      const wider=await local(3,'wide')
      assert.equal(wider.seed,1)
      assert.equal(wider.score.pushes?.length,2)
      await p.click('#example')
      await ready()
      assert.equal(state().has('hard'),false)
      for(const u of external)assert.match(u,/^https:\/\/cdn\.jsdelivr\.net\/pyodide\/v314\.0\.8\/full\/opencv_python-[\w.-]+\.whl$/)
    }
    await p.setViewportSize({width:375,height:780})
    const titles=new Set()
    for(const lang of ['en','zh-CN','zh-TW','ja','ko']){
      await p.goto(origin+'/five/?lang='+lang+'&v=3&paint=1&layout=88',{waitUntil:'domcontentloaded'})
      await paint()
      if(lang==='zh-CN'||lang==='ko'){
        await close();await p.click('#theme');await p.click('#repairMobile');await paint()
      }
      await screen(lang)
      titles.add(await p.textContent('#sheetTitle'))
    }
    assert.equal(titles.size,5)
    assert.deepEqual(missed,[])
    console.log('Verified third controller, PNGs, receipts, film, mobile translations and theme',origin)
  }catch(e){
    console.error(engine,'at',p.url(),missed,warnings.slice(-4))
    await screen('problem').catch(()=>{})
    throw e
  }
}finally{await browser.close()}
