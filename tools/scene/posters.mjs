// Capture the idle frame and the measured repair in a local Vite session.
import { chromium } from 'playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const evidence=JSON.parse(await readFile('experiments/learning.json','utf8'))
const dark=process.argv.includes('--dark')
const browser=await chromium.launch({
  channel:process.env.STAGE_BROWSER ?? 'chrome',
  args:['--enable-webgl','--enable-unsafe-swiftshader'],
})
try {
  const origin=process.env.ORIGIN||'http://127.0.0.1:38905'
  const page=await browser.newPage({viewport:{width:1920,height:1080}})
  page.on('pageerror',error=>console.error(error))
  await page.goto(origin+'/tools/scene/preview.html'+(dark?'?dark&miss':''))
  await page.waitForFunction(()=>!!window.stage,null,{timeout:12000})
  const captures=await page.evaluate(async({scenario,repair,dark})=>{
    const {initialScenario,pathPoints}=await import('/src/lab/track.ts')
    const {Run}=await import('/src/lab/experiment.ts')
    const {classicPolicy}=await import('/src/policy/examples.ts')
    const {createSim}=await import('/src/sim/index.ts')
    const sim=await createSim()
    const stage=window.stage
    const c=document.querySelector('canvas')

    function draw(width,height,frame) {
      c.style.width=width+'px'
      c.style.height=height+'px'
      stage.resize()
      stage.setFrame(frame)
      stage.render()
    }
    function poster(width,height) {
      const starter=new Run(sim,{scenario:initialScenario(),policy:classicPolicy})
      stage.setCamera('main',0)
      stage.setPath(pathPoints(starter.spec.scenario))
      draw(width,height,starter.frame)
      return c.toDataURL('image/webp',.91).split(',')[1]
    }
    const desktop=poster(1920,1080)
    const square=poster(1200,1200)
    if(dark) {
      sim.dispose()
      return {desktop,square}
    }

    const frames=[]
    const result=new Run(sim,{scenario,policy:repair.policy}).finish(frames)
    sim.dispose()
    if(!result.success) throw Error('Expected the published repair to pass')
    const release=frames.findIndex(frame=>frame.events.some(e=>e.type==='release'))
    if(release<0) throw Error('No release')
    stage.setPath(pathPoints(scenario))
    function social(frame,azimuth,elevation,z,height,pan) {
      const a=azimuth*Math.PI/180,b=elevation*Math.PI/180
      const distance=height/(2*Math.tan(25*Math.PI/360))
      const target=[.28+pan*Math.cos(a),-.01+pan*Math.sin(a),z]
      stage.setShot([
        target[0]+distance*Math.sin(a)*Math.cos(b),
        target[1]-distance*Math.cos(a)*Math.cos(b),
        target[2]+distance*Math.sin(b),
      ],target,25)
      draw(2400,1260,frame)
      const out=document.createElement('canvas')
      out.width=1200
      out.height=630
      const ctx=out.getContext('2d')
      ctx.imageSmoothingQuality='high'
      ctx.drawImage(c,0,0,out.width,out.height)
      return out.toDataURL('image/png').split(',')[1]
    }
    return {
      desktop,square,
      card:social(frames[173],-31,18,.285,.92,-.325),
      flight:social(frames[release+16],-16,15,.33,1.026,-.35),
    }
  }, {...evidence,dark})
  await mkdir('tools/scene/.tmp',{recursive:true})
  const outputs=dark?{
    desktop:'public/poster-dark.webp',square:'public/poster-square-dark.webp',
  }:{
    desktop:'public/poster.webp',square:'public/poster-square.webp',
    card:'tools/scene/social.png',flight:'tools/scene/.tmp/flight.png',
  }
  for(const [key,path] of Object.entries(outputs)) {
    const bytes=Buffer.from(captures[key],'base64')
    await writeFile(path,bytes)
    console.log(path,bytes.length)
  }
} finally { await browser.close() }
