// Run from the repository root with Vite already serving the project.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'

const origin=process.env.ORIGIN ?? 'http://127.0.0.1:38905'
const scratch='.render/contrast'
const video=scratch+'/learned-throw.mp4'
const cover=scratch+'/learned-throw.jpg'
const browser=await chromium.launch({
  channel:process.env.STAGE_BROWSER ?? 'chrome',
  args:['--enable-webgl','--enable-unsafe-swiftshader'],
})
try {
  await mkdir(scratch,{recursive:true})
  const page=await browser.newPage({viewport:{width:1080,height:1080},deviceScaleFactor:1})
  page.on('pageerror',e=>console.error(e))
  await page.routeWebSocket('**',()=>{}) // Keep Vite HMR from interrupting a take.
  await page.goto(origin+'/tools/contrast/index.html')
  await page.waitForFunction(()=>!!window.contrast)
  const info=await page.evaluate(()=>window.contrast.info)
  assert.equal(info.fps,30)
  assert.equal(info.total,225)
  assert.equal(info.gap,140)
  assert.deepEqual(info.order,[2,4])
  assert.deepEqual(info.runs.map(r=>r.offset),[122.4,5.6])
  await writeFile(scratch+'/timing.json',JSON.stringify(info,null,2)+'\n')
  console.log('Trial',info)

  const encoder=spawn('ffmpeg',[
    '-hide_banner','-loglevel','error','-y',
    '-f','image2pipe','-framerate',String(info.fps),'-c:v','png','-i','pipe:0','-an',
    '-vf','scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p',
    '-c:v','libx264','-threads','4','-preset','medium','-profile:v','high','-level:v','4.1',
    '-crf','14','-maxrate','13M','-bufsize','6M','-g','30','-pix_fmt','yuv420p',
    '-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709',
    '-metadata','title=Make It Miss | One miss, six candidate rules | MuJoCo | Seed '+info.seed,
    '-movflags','+faststart',video,
  ],{windowsHide:true,stdio:['pipe','ignore','inherit']})
  const finished=once(encoder,'close')
  let png
  try {
    for(let n=0;n<info.total;n++) {
      if(n<=info.end+10) {
        const frame=await page.evaluate(n=>{
          const {draw,info}=window.contrast
          draw(n)
          const canvas=document.querySelector('#output')
          return {
            png:canvas.toDataURL('image/png').split(',')[1],
            jpg:n===info.cover?canvas.toDataURL('image/jpeg',.97).split(',')[1]:null,
          }
        },n)
        png=Buffer.from(frame.png,'base64')
        if(frame.jpg)await writeFile(cover,Buffer.from(frame.jpg,'base64'))
      }
      if(!encoder.stdin.write(png))await once(encoder.stdin,'drain')
      if(n%30===0)console.log('Frame',n,'of',info.total)
    }
  } finally {
    encoder.stdin.end()
  }
  const [code]=await finished
  assert.equal(code,0,'FFmpeg failed')

  const {streams,packets}=JSON.parse(execFileSync('ffprobe',[
    '-v','error','-show_entries',
    'stream=codec_name,profile,width,height,pix_fmt,avg_frame_rate,nb_frames,duration,bit_rate,color_space:packet=pts_time,size',
    '-of','json',video,
  ],{encoding:'utf8',windowsHide:true}))
  assert.equal(streams.length,1)
  const [v]=streams
  assert.deepEqual([v.codec_name,v.profile,v.width,v.height,v.pix_fmt,v.color_space],
    ['h264','High',1080,1080,'yuv420p','bt709'])
  assert.equal(v.avg_frame_rate,'30/1')
  assert.equal(+v.duration,info.total/info.fps)
  assert.equal(+v.nb_frames,info.total)
  assert.equal(packets.length,info.total)
  assert.ok(+v.bit_rate<20e6)
  packets.sort((a,b)=>+a.pts_time-Number(b.pts_time))
  let bits=0,peak=0
  packets.forEach((p,i)=>{
    assert.ok(Math.abs(+p.pts_time-i/info.fps)<1e-6)
    bits+=8*p.size
    if(i>=info.fps) bits-=8*packets[i-info.fps].size
    peak=Math.max(peak,bits)
  })
  assert.ok(peak<20e6)
  const mp4=await readFile(video)
  assert.ok(mp4.indexOf('moov')>0&&mp4.indexOf('moov')<mp4.indexOf('mdat'))
  console.log('Verified',v,'peak bits over 30 frames',peak)
  const margins=await page.evaluate(()=>window.contrast.clearance)
  console.log('Minimum white cup and red ball margins in output pixels',margins)
  assert.ok(margins.red>0&&margins.white>0,'Action fell outside the viewport')
  const frames=[0,19,36,55,56,74,95,96,105,113,126,139,146,159,173,193]
  const select=frames.map(n=>'eq(n,'+n+')').join('+')
  execFileSync('ffmpeg',[
    '-hide_banner','-loglevel','error','-xerror','-i',video,'-an',
    '-vf',"select='"+select+"',scale=360:360:flags=lanczos,tile=4x4:padding=5:color=0x505a69",
    '-frames:v','1','-q:v','2','-y',scratch+'/sheet.jpg',
  ],{windowsHide:true})
  await mkdir('out',{recursive:true})
  await copyFile(video,'out/learned-throw.mp4')
  await copyFile(cover,'out/learned-throw.jpg')
} finally {
  await browser.close()
}
