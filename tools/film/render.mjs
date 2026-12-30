import {chromium} from 'playwright'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdir,writeFile} from 'node:fs/promises'

const dest='.render/film'
await mkdir(dest,{recursive:true})
const origin=process.env.ORIGIN||'http://127.0.0.1:38905'
const preview=process.argv.includes('--sheet')
const fps=Number(process.env.FPS||30)
const size=Number(process.env.SIZE||1080)
const browser=await chromium.launch({channel:process.env.STAGE_BROWSER||'chrome',headless:true})
try {
 const page=await browser.newPage({viewport:{width:1080,height:1080},deviceScaleFactor:preview?1:1.5})
 page.on('pageerror',e=>console.error('page',e.message.slice(0,200)))
 page.on('console',e=>{if(e.type()==='error')console.error(e.text().slice(0,210))})
 await page.routeWebSocket('**',()=>{})
 await page.goto(origin+'/tools/film/index.html?size='+size)
 await page.waitForFunction(()=>!!window.film,undefined,{timeout:24000})
 const duration=await page.evaluate(()=>window.film.duration)
 const trace=await page.evaluate(()=>({policy:window.film.policy,fit:window.film.fit,events:window.film.shotClock}))
 await writeFile(dest+'/take.json',JSON.stringify(trace,null,2)+'\n')
 console.log('Measured events',await page.evaluate(()=>window.film.shotClock))
 if(preview){
   const times=process.env.TIMES?JSON.parse(process.env.TIMES):[0,.29,.60,.866,1,1.39,1.92,2.25,2.54,2.89,3.21,3.61,4.16,4.55,5.05,5.39,5.76,6.05,6.46,6.9,7.18,7.51,8.23,8.65,8.95,9.28,9.48,9.9,10.33,11.11,11.38,11.90]
   const columns=Number(process.env.COLS||4)
   const side=Number(process.env.THUMB||300)
   for(let batch=0;batch<times.length;batch+=columns*4){
     const png=await page.evaluate(({list,columns,side})=>{
       const sheet=document.createElement('canvas')
       sheet.width=columns*(side+6)
       sheet.height=(side+29)*Math.ceil(list.length/columns)
       const ctx=sheet.getContext('2d')
       ctx.fillStyle='#11151b';ctx.fillRect(0,0,sheet.width,sheet.height)
       ctx.font='500 14px Plex';ctx.fillStyle='#fff';ctx.imageSmoothingQuality='high'
       for(const [i,t] of list.entries()){
         const x=3+i%columns*(side+6),y=3+Math.floor(i/columns)*(side+29)
         window.film.paint(t)
         ctx.drawImage(document.querySelector('#plate'),x,y,side,side)
         ctx.fillText(t.toFixed(3),x+4,y+side+18)
       }
       return sheet.toDataURL('image/jpeg',.94).split(',')[1]
     },{list:times.slice(batch,batch+columns*4),columns,side})
     const path=dest+'/sheet'+(batch/(columns*4))+'.jpg'
     await writeFile(path,Buffer.from(png,'base64'))
     console.log(path)
   }
 }else{
   const output=process.env.OUTPUT||dest+'/picture.mp4'
   const encoder=spawn('ffmpeg',[
     '-y','-v','error','-f','image2pipe','-framerate',String(fps),'-c:v','png','-i','pipe:0',
     '-an','-vf','scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p',
     '-color_primaries','bt709','-colorspace','bt709','-color_trc','bt709',
     '-c:v','libx264','-profile:v','high','-level','4.2','-threads','6','-preset','slow','-crf','15',
     '-maxrate','18M','-bufsize','24M','-g',String(fps*2),'-movflags','+faststart',output
   ],{stdio:['pipe','ignore','inherit'],windowsHide:true})
   const done=once(encoder,'close')
   const start=Date.now()
   try{
     for(let i=0;i<fps*duration;i++){
       const frame=Buffer.from(await page.evaluate(t=>window.film.render(t),i/fps),'base64')
       if(i===Math.round(.586*fps))await writeFile(dest+'/cover.png',frame)
       if(!encoder.stdin.write(frame))await once(encoder.stdin,'drain')
       if(i%fps===0)console.log('Second',i/fps,Math.round((Date.now()-start)/1000)+' s elapsed')
     }
   }finally{encoder.stdin.end()}
   const [code]=await done
   if(code)throw Error('FFmpeg failed')
   console.log(output)
 }
}finally{await browser.close()}
