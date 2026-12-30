// Check the public links in the release, including one gain and a failure.
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {chromium} from 'playwright'

const origin = new URL(process.env.PAGE_URL || 'http://127.0.0.1:38905/')
assert(['https:','http:'].includes(origin.protocol)&&!origin.username&&!origin.password)
const screenshots=process.argv.includes('--screenshots')
if(screenshots)await mkdir('.tmp/film-qa',{recursive:true})
const browser=await chromium.launch({channel:'chrome',args:['--no-proxy-server']})
async function run(mobile){
  const width=mobile?390:1440, height=mobile?844:900
  const locale=mobile?'zh-CN':'en'
  const page=await browser.newPage({
    viewport:{width,height},isMobile:mobile,hasTouch:mobile,
    locale,colorScheme:mobile?'dark':'light',reducedMotion:'no-preference',
    serviceWorkers:'block'
  })
  const issues=[]
  await page.routeWebSocket('**',()=>{})
  await page.route('**/*',route=>{
    const request=route.request()
    if(new URL(request.url()).origin===origin.origin&&['GET','HEAD'].includes(request.method())&&!request.headers().authorization)return route.continue()
    issues.push('Unexpected request')
    return route.abort()
  })
  page.setDefaultTimeout(57000)
  page.on('pageerror',e=>issues.push(e.message))
  const f=selector=>page.locator(selector)
  const shot=async name=>{
    if(screenshots)await page.screenshot({path:'.tmp/film-qa/'+name+'-'+width+'.png'})
  }
  const wait=async (selector,match)=>f(selector).filter({hasText:match}).waitFor()
  const button=async selector=>mobile?f(selector).tap():f(selector).click()
  async function visit(s){
    const url=new URL('?lang='+locale+'&play=1&'+s,origin)
    await page.goto(url.href,{waitUntil:'domcontentloaded'})
    await f('#arena:not(.loading) #stage').waitFor()
    assert(await f('#lesson').isHidden())
    assert.deepEqual(issues,[])
  }
  try{
    await visit('shot=11&compare=1')
    await f('#arena.split #before-label.fail').waitFor()
    await f('#arena.split #after-label.pass').waitFor()
    await wait('#elapsed','10.70 s')
    const timing=await f('#program .timing').innerText()
    for(const expected of ['150','131.4 mm','7.8 mm'])assert.ok(timing.includes(expected),timing)
    assert.equal(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),true)
    await page.waitForTimeout(950) // Allow the cup camera to settle.
    const chart=await f('#program .timing').boundingBox()
    assert.ok(chart&&chart.y+chart.height<height-60,'Timing must be in the initial viewport')
    await shot('gain')
    await button('header [data-action="share"]')
    const url=new URL(await f('#copy-field input').inputValue())
    assert.equal(url.href,new URL('?shot=11&compare=1&play=1',origin).href)
    await button('#dialog .dialog-footer [data-action="close"]')
    await button('#outcome [data-action="single"]')
    await wait('#outcome .win','7.8 mm')
    assert.equal(new URL(page.url()).searchParams.get('compare'),null)
    console.log(locale,'trial 11 matched both throws and round-tripped its comparison URL')
    if(mobile)return
    await visit('shot=13')
    await wait('#outcome strong.loss','130.2 mm')
    await wait('#insight','100 ms after the swing began')
    await shot('late')
    await button('#primary')
    await f('#before-label.fail').waitFor()
    await f('#after-label.fail').waitFor()
    console.log('trial 13 failed on both sides')
    await visit('shot=film')
    await wait('#outcome strong.win','8.5 mm')
    await wait('#elapsed','10.04 s')
    await wait('#primary','Teach the throw')
    await shot('retained')
    await button('#history-tab')
    const rows=await f('#history .logrow').allTextContents()
    assert.ok(rows.some(s=>s.includes('5.980 s')&&s.includes('caught blue')))
    assert.ok(rows.some(s=>s.includes('10.040 s')&&s.includes('caught white')))
    await button('#primary')
    await wait('#outcome strong.loss','122.4 mm')
    await wait('#primary','Learn from this miss')
    console.log('film trial matched, then started the original teaching miss')
    await visit('shot=71&compare=1')
    await f('#before-label.fail').waitFor()
    await f('#after-label.fail').waitFor()
    await wait('#insight','first ball stayed')
    assert.equal(await f('#insight .timing').count(),0)
    console.log('no opening on either side of trial 71')
    assert.deepEqual(issues,[])
  }finally{
    assert.deepEqual(issues,[])
    await page.close()
  }
}
try{
  await run(false)
  await run(true)
}finally{await browser.close()}
