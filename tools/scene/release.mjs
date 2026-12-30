// Photograph a new throw in the same workflow used for the launch film.
import { readFile, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'

const origin=process.env.ORIGIN??'http://127.0.0.1:38905'
const font=await readFile(new URL('../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',import.meta.url),'base64')
const browser=await chromium.launch({channel:process.env.STAGE_BROWSER??'chrome'})
try{
  const page=await browser.newPage({viewport:{width:1200,height:630},deviceScaleFactor:2})
  await page.routeWebSocket('**',()=>{})
  await page.goto(origin+'/tools/scene/preview.html?dark')
  await page.waitForFunction(()=>!!window.stage)
  const jpeg=await page.evaluate(async font=>{
    const {recordFilm}=await import('/tools/film/record.ts')
    const {lens}=await import('/tools/film/graphics.ts')
    const inter=new FontFace('Inter','url(data:font/woff2;base64,'+font+')',{weight:'100 900'})
    const [take]=await Promise.all([recordFilm(),inter.load()])
    document.fonts.add(inter)
    const {stage}=window
    const t=take.event('detach',1).t+.296
    stage.setPath(take.path,true)
    stage.setFrame(take.get(t))
    lens(stage,-9,20,[.298,-.05,.352],1.12,26,-.431)
    stage.render()
    const canvas=document.createElement('canvas')
    canvas.width=2400;canvas.height=1260
    const g=canvas.getContext('2d',{alpha:false})
    g.scale(2,2)
    g.drawImage(document.querySelector('canvas'),0,0,1200,630)
    const dot=(x,y,r,color)=>{
      g.fillStyle=color;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill()
    }
    for(let s=take.event('detach',1).t;s<t-.025;s+=.024){
      const [x,y]=stage.project(take.get(s).bodies.red.p)
      dot(x,y,4.2,'rgba(255,226,208,'+(1-2.6*(t-s))+')')
    }
    const line=(text,y,size,weight,track,color)=>{
      g.font=weight+' '+size+'px Inter'
      g.letterSpacing=track+'px'
      g.fillStyle=color
      const box=g.measureText(text)
      const x=72+box.actualBoundingBoxLeft
      g.fillText(text,x,y)
      return x+box.actualBoundingBoxRight
    }
    line('Make It',224,146,715,-7.6,'#fbfcff')
    const end=line('Miss',360,146,715,-7.6,'#9abbff')
    dot(end+31,347,13,'#ff701d')
    line('Teach a robot to throw.',451,39,485,-1.35,'#ebedf2')
    line('Then try to fool it.',499,39,485,-1.35,'#ebedf2')
    const out=document.createElement('canvas')
    out.width=1200;out.height=630
    const ctx=out.getContext('2d')
    ctx.imageSmoothingQuality='high'
    ctx.drawImage(canvas,0,0,1200,630)
    return out.toDataURL('image/jpeg',.966).split(',')[1]
  },font)
  await writeFile(new URL('../../public/throw.jpg',import.meta.url),Buffer.from(jpeg,'base64'))
}finally{await browser.close()}
