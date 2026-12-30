import {chromium} from 'playwright'
import {mkdir,writeFile,readFile} from 'node:fs/promises'

const evidence=JSON.parse(await readFile('experiments/learning.json','utf8'))
const browser=await chromium.launch({channel:process.env.STAGE_BROWSER ?? 'chrome',args:['--enable-webgl','--enable-unsafe-swiftshader']})
try {
  await mkdir('tools/scene/.tmp',{recursive:true})
  const page=await browser.newPage({viewport:{width:1080,height:1080}})
  page.on('pageerror',error=>console.error(error))
  page.on('console',e=>e.type()==='error'&&console.error(e.text()))
  const origin=process.env.ORIGIN||'http://127.0.0.1:38905'
  await page.goto(origin+'/tools/scene/preview.html')
  await page.waitForFunction(()=>!!window.stage,null,{timeout:12000})
  const sheet=await page.evaluate(async({scenario,repair})=>{
    const {camera}=await import('/tools/scene/cinema.ts')
    const {pathPoints}=await import('/src/lab/track.ts')
    const {Run}=await import('/src/lab/experiment.ts')

    const {createSim}=await import('/src/sim/index.ts')
    const sim=await createSim()

    const frames=[]
    const result=new Run(sim,{scenario,policy:repair.policy}).finish(frames)
    if (!result.success) throw Error('Expected the published repair to pass')
    sim.dispose()
    const r=frames.findIndex(f=>f.events.some(e=>e.type==='release'))
    const shots={
      open:[r-10,r,r+6],
      grip:[41,65,93],
      sweep:[109,168,247],
      chase:[r-30,r-8,r+15],
      impact:[r+18,r+23,r+34],
      wide:[0,140,r],
      top:[0,137,r],
    }
    const stage=window.stage
    stage.setPath(pathPoints(scenario))
    const stills={}
    const c=document.querySelector('canvas')
    const sheet=document.createElement('canvas')
    const side=380,margin=10
    sheet.width=3*side+4*margin
    sheet.height=(side+34)*Object.keys(shots).length
    const ctx=sheet.getContext('2d')
    ctx.fillStyle='#17191d'
    ctx.fillRect(0,0,sheet.width,sheet.height)
    ctx.fillStyle='#fafafa'
    ctx.font='13px monospace'
    ctx.imageSmoothingQuality='high'
    let y=margin
    for(const [shot,indices] of Object.entries(shots)){
      for(let i=0;i<indices.length;i++){
        const frame=frames[indices[i]]
        const t=i/(indices.length-1)
        stage.setFrame(frame)
        camera(stage,shot,t,frame)
        stage.render()
        if(i===1) stills[shot]=c.toDataURL('image/png').split(',')[1]
        const x=margin+(margin+side)*i
        ctx.drawImage(c,x,y,side,side)
        ctx.fillText(shot+'   '+t.toFixed(1)+'    /   '+frame.t.toFixed(2)+'s    '+frame.phase,x+3,y+side+16)
      }
      y+=side+34
    }
    return {...stills, cinema:sheet.toDataURL('image/png').split(',')[1]}
  },evidence)
  for(const [name,png] of Object.entries(sheet)) await writeFile('tools/scene/.tmp/'+name+'.png',Buffer.from(png,'base64'))
} finally {await browser.close()}
