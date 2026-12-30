// With the Vite server running, use node tools/scene/shots.mjs [view names].
import {chromium} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'

const browser=await chromium.launch({
  channel:process.env.STAGE_BROWSER ?? 'chrome',
  args:['--enable-webgl','--enable-unsafe-swiftshader']
})
try {
  await mkdir('tools/scene/.tmp',{recursive:true})
  const page=await browser.newPage()
  page.on('pageerror',error=>console.error(error))
  page.on('console',e=> e.type()==='error' && console.error(e.text()))
  const cases={
    main:['',1400,850],
    top:['?view=top&wave',1180,800],
    mobile:['',390,530],
    close:['?view=close&drop&ticks=4',1080,1080],
    side:['?drop&view=side',1180,800],
    release:['?drop',1180,800],
    both:['?all&red',1180,800],
    all:['?all',1180,800],
    hit:['?view=close&drop&ticks=24',1080,1080],
    barrier:['?block&ticks=160',1180,800],
  }
  const origin=process.env.ORIGIN||'http://127.0.0.1:38905'
  for (const [key,[query,width,height]] of Object.entries(cases)) {
    if(process.argv.length>2&&!process.argv.slice(2).includes(key)) continue
    await page.setViewportSize({width,height})
    await page.goto(origin+'/tools/scene/preview.html'+query)
    await page.waitForFunction(()=>!!window.stage,null,{timeout:12000})
    const shot=await page.evaluate(()=>{
      window.stage.render()
      const png=document.querySelector('canvas').toDataURL('image/png').split(',')[1]
      return {png,phase:window.frame.phase,t:window.frame.t}
    })
    console.log(key,shot.phase,shot.t)
    await writeFile('tools/scene/.tmp/'+key+'.png',Buffer.from(shot.png,'base64'))
  }
} finally {await browser.close()}
