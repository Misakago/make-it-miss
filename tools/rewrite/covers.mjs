// Run from the repository root with the Vite dev server active. Reuse the
// shot selection in the film. The public card comes from the same trial 012.
import {mkdir,writeFile} from 'node:fs/promises'
import {chromium} from 'playwright'

const origin=process.env.ORIGIN||'http://127.0.0.1:38905'
const browser=await chromium.launch({channel:process.env.STAGE_BROWSER||'chrome'})
try{
  const dir='.render/rewrite'
  await mkdir(dir,{recursive:true})
  await mkdir('out/v2',{recursive:true})
  const page=await browser.newPage({viewport:{width:1200,height:1080},deviceScaleFactor:2})
  await page.routeWebSocket('**',()=>{})
  const save=async (name,data)=>writeFile(name,Buffer.from(data,'base64'))
  for(const second of [false,true]){
    await page.goto(origin+'/tools/rewrite/index.html?size=2160'+(second?'&transfer':''))
    await page.waitForFunction(()=>!!window.film,null,{timeout:70000})
    const images=await page.evaluate(async second=>{
      const {graphics,lens}=await import('/tools/film/graphics.ts')
      const {stage,surface,take}=window.film.card
      const color='#daff5f',white='#fbfcff'
      const sheet=(w,h)=>{
        const big=document.createElement('canvas')
        big.width=w*2;big.height=h*2
        const g=big.getContext('2d',{alpha:false})
        g.scale(2,2);g.imageSmoothingQuality='high'
        const finish=()=>{
          const out=document.createElement('canvas')
          out.width=w;out.height=h
          const dest=out.getContext('2d')
          dest.imageSmoothingQuality='high'
          dest.drawImage(big,0,0,w,h)
          return out.toDataURL('image/jpeg',.971).split(',')[1]
        }
        return {g,finish,...graphics(g)}
      }
      const frame=t=>{
        window.film.paint(t)
        const s=sheet(1080,1080)
        s.g.drawImage(document.querySelector('#plate'),0,0,1080,1080)
        return s.finish()
      }
      if(second)return {timing:frame(4.7)}
      const stills={code:frame(3.067),split:frame(12.9),hero:frame(1.12)}
      const w=1200,h=630
      surface.style.width=w+'px';surface.style.height=h+'px'
      stage.resize()
      stage.setPath(take.path,true)
      const {g,label,mark,circle,finish}=sheet(w,h)
      const t=take.event('detach',1).t+.262
      stage.setFrame(take.get(t))
      lens(stage,-12,18,[.302,-.022,.344],1.046,26,-.443)
      stage.render()
      g.drawImage(surface,0,0,w,h)
      for(let s=take.event('detach',1).t;s<t-.024;s+=.021){
        const [x,y]=stage.project(take.get(s).bodies.red.p)
        circle(x,y,4.2,'rgba(255,237,214,'+(1-2.52*(t-s))+')')
      }
      const grad=g.createLinearGradient(0,0,w*.59,0)
      grad.addColorStop(0,'#0e1118')
      grad.addColorStop(.45,'rgba(14,17,24,.9)')
      grad.addColorStop(1,'rgba(14,17,24,0)')
      g.fillStyle=grad;g.fillRect(0,0,w,h)
      label('Heuristic Learning',64,113,42,white,565)
      label('One miss.',57,269,112,white,710)
      label('New code.',57,383,112,color,710)
      mark(89,517,65,1)
      label('Make It Miss',140,539,51,white,680)
      return {...stills,wide:finish()}
    },second)
    const dest={code:'out/v2/one-miss.jpg',split:'out/v2/one-miss-music.jpg',
      timing:'out/v2/same-rule.jpg',wide:dir+'/social.jpg',hero:dir+'/action.jpg'}
    for(const [key,jpg] of Object.entries(images))await save(dest[key],jpg)
  }
}finally{await browser.close()}
