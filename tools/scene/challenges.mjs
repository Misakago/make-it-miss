// npm run dev, then node tools/scene/challenges.mjs from the repository root.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const origin=process.env.ORIGIN ?? 'http://127.0.0.1:38905'
const evidence=JSON.parse(await readFile('experiments/learning.json','utf8'))
// [trial, tick, azimuth, elevation, camera target, vertical extent, lens FOV]
const shots=[
  ['clock', 337, 15, 27, [0.46, 0.064, 0.18], 0.453, 26],
  ['speed', 305, 39, 53, [0.46, -0.061, 0.068], 0.274, 36],
  ['nudge', 131, -108, 52, [0.62, -0.206, 0.078], 0.179, 28],
  ['slip', 131, 124, 18, [0.55, -0.08, 0.127], 0.386, 35],
  ['duet', 102, 20, 22, [0.51, -0.011, 0.053], 0.434, 24],
  ['bend', 218, 152, 35, [0.49, -0.095, 0.045], 0.391, 26],
]

const browser=await chromium.launch({
  channel:process.env.STAGE_BROWSER ?? 'chrome',
  args:['--enable-webgl','--enable-unsafe-swiftshader'],
})
try{
  const page=await browser.newPage({viewport:{width:1152,height:768}})
  page.on('pageerror',error=>console.error(error))
  await page.goto(origin+'/tools/scene/preview.html')
  await page.waitForFunction(()=>!!window.stage)
  const images=await page.evaluate(async({evidence,shots})=>{
    const {createSim}=await import('/src/sim/index.ts')
    const {Run}=await import('/src/lab/experiment.ts')
    const {initialScenario,challenge,pathPoints}=await import('/src/lab/track.ts')
    const {localPolicy,localSamples,parsePolicy}=await import('/src/policy/index.ts')
    const sim=await createSim()
    const stage=window.stage
    const canvas=document.querySelector('canvas')
    const out=document.createElement('canvas')
    out.width=288;out.height=192
    const ctx=out.getContext('2d',{alpha:false})
    ctx.imageSmoothingQuality='high'
    const events={
      speed:[{kind:'speed',tick:282,speed:.55}],
      nudge:[{kind:'nudge',tick:15}],
      slip:[{kind:'slip',tick:95},{kind:'barrier',tick:99,up:true}],
    }
    const starter=parsePolicy(evidence.request.previous)
    const patch=parsePolicy(evidence.repair.policy,starter)
    const duet=localPolicy(localSamples('en')[5])
    const results=[]
    for (const [name,tick,az,el,target,extent,fov] of shots) {
      const scenario=name==='bend'?challenge(2008889042,'bend'):{...initialScenario(),events:events[name]??[]}
      const policy=name==='clock'?starter:name==='duet'?duet:patch
      const run=new Run(sim,{scenario,policy})
      for (let i=0;i<tick;i++) run.next()
      const frame=run.frame
      if (Math.abs(frame.t-tick/100)>1e-6) throw Error(name+' ended before the requested frame')
      if (name==='slip'&&frame.bodies.barrier.p[2]<.124) throw Error('Barrier did not rise')
      if (name==='duet'&&!['red','orange','white','blue'].every(id=>frame.bodies[id])) throw Error('Expected both cups and balls')
      stage.setPath(pathPoints(scenario))
      // Keep every simulated pose. Hide only the optional orange aim overlay.
      stage.setFrame({...frame,decision:undefined})
      const a=az*Math.PI/180,b=el*Math.PI/180
      const d=extent/(2*Math.tan(fov*Math.PI/360))
      stage.setShot([
        target[0]+d*Math.sin(a)*Math.cos(b),
        target[1]-d*Math.cos(a)*Math.cos(b),
        target[2]+d*Math.sin(b),
      ],target,fov)
      stage.render()
      ctx.drawImage(canvas,0,0,out.width,out.height)
      results.push([name,out.toDataURL('image/webp',.96).split(',')[1]])
    }
    sim.dispose()
    return results
  },{evidence,shots})
  await mkdir('public/challenges',{recursive:true})
  for(const [name,encoded] of images){
    const data=Buffer.from(encoded,'base64')
    assert.equal(data.toString('ascii',8,12),'WEBP')
    assert.ok(data.length<20000,name+' exceeds the thumbnail budget')
    const file='public/challenges/'+name+'.webp'
    await writeFile(file,data)
    console.log(file,data.length)
  }
} finally {
  await browser.close()
}
