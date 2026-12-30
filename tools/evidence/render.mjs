// Run Vite first. Chrome draws each frame offline. Encoder throughput never
// determines the clock, and the two trials are independently simulated.
import { chromium } from 'playwright'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const origin=process.env.ORIGIN ?? 'http://127.0.0.1:38905'
const dest='out/evidence.mp4'
const browser=await chromium.launch({
  channel:process.env.STAGE_BROWSER ?? 'chrome',
  args:['--enable-webgl','--enable-unsafe-swiftshader'],
})
try {
  const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1})
  page.on('pageerror',error=>console.error(error))
  // Prevent Vite hot reloads from interrupting an in-progress export.
  await page.routeWebSocket('**',()=>{})
  await page.goto(origin+'/tools/evidence/index.html')
  await page.waitForFunction(()=>!!window.evidence,null,{timeout:30000})
  const info=await page.evaluate(()=>window.evidence.info)
  console.log(JSON.stringify(info,null,2))
  const stride=info.hz/info.fps
  assert.equal(stride,2)
  assert.ok(info.runs.every(r=>r.end%stride===0),'Both terminal poses must land on video frames')
  assert.ok(info.hold/info.hz>=1.5)
  const coverTick=Math.round((info.runs[1].opened+.16)*info.hz/stride)*stride
  await mkdir('out',{recursive:true})
  const encoder=spawn('ffmpeg',[
    '-hide_banner','-loglevel','error','-y',
    '-f','image2pipe','-framerate',String(info.fps),'-c:v','png','-i','pipe:0',
    '-an','-c:v','libx264','-threads','4','-preset','medium','-crf','15',
    '-profile:v','high','-level:v','4.2','-g',String(info.fps),
    '-vf','scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p',
    '-pix_fmt','yuv420p','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709',
    '-metadata','title=Make It Miss | Paired MuJoCo trial, seed '+info.seed,
    '-movflags','+faststart',dest,
  ],{windowsHide:true,stdio:['pipe','ignore','inherit']})
  const finished=once(encoder,'close')
  let png
  try {
    for(let tick=0;tick<info.total;tick+=stride){
      if(tick<=info.end+info.rise){
        const frame=await page.evaluate(([tick,cover])=>{
          window.evidence.draw(tick)
          const canvas=document.querySelector('#frame')
          return {
            png:canvas.toDataURL('image/png').split(',')[1],
            cover:cover?canvas.toDataURL('image/jpeg',.97).split(',')[1]:null,
          }
        },[tick,tick===coverTick])
        png=Buffer.from(frame.png,'base64')
        if(frame.cover)await writeFile('out/evidence-cover.jpg',Buffer.from(frame.cover,'base64'))
      }
      if(!encoder.stdin.write(png))await once(encoder.stdin,'drain')
      if(tick%info.hz===0)console.log('Rendered tick',tick,'of',info.total)
    }
  } finally {
    encoder.stdin.end()
  }
  const [exitCode]=await finished
  assert.equal(exitCode,0,'ffmpeg failed')
  const {streams}=JSON.parse(execFileSync('ffprobe',[
    '-v','error','-show_entries','stream=codec_name,width,height,pix_fmt,avg_frame_rate,nb_frames,duration',
    '-of','json',dest,
  ],{encoding:'utf8',windowsHide:true}))
  assert.equal(streams.length,1)
  const [video]=streams
  assert.deepEqual([video.codec_name,video.width,video.height,video.pix_fmt],['h264',1920,1080,'yuv420p'])
  assert.equal(video.avg_frame_rate,info.fps+'/1')
  assert.equal(+video.nb_frames,info.total/stride)
  assert.equal(+video.duration,info.total/info.hz)
  console.log('Verified',video)
} finally {
  await browser.close()
}
