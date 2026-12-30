import { readFileSync,writeFileSync,mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { join,resolve } from 'node:path'
import { spawn,execFileSync } from 'node:child_process'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { build } from 'vite'
import { firefox, chromium } from 'playwright'

const dir=fileURLToPath(new URL('.',import.meta.url))
const out=fileURLToPath(new URL('../../../.render/five-mix/',import.meta.url))
const examples=resolve(dir,'../../../public/five/examples')
const manifest=JSON.parse(readFileSync(join(examples,'manifest.json')))
const switches=new Set(process.argv.slice(2))
const sheet=switches.has('--sheet')
const size=sheet?406:1440
const output=join(out,'rushes')
mkdirSync(output,{recursive:true})
const result=await build({root:dir,configFile:false,envFile:false,publicDir:false,logLevel:'error',
  build:{write:false,lib:{entry:join(dir,'stage.ts'),name:'cine',formats:['iife']}}})
const code=result[0].output[0].code
const base='http://127.0.0.1:42249'
const browser=switches.has('--edge')?
  await chromium.launch({channel:'msedge',headless:true,args:['--enable-unsafe-swiftshader','--no-proxy-server','--disable-background-networking','--disable-sync']}):
  await firefox.launch({headless:true,firefoxUserPrefs:{'webgl.force-enabled':true}})
try{
  const page=await browser.newPage({viewport:{width:size,height:size},serviceWorkers:'block'})
  const errors=[]
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url())
    if(url.origin!==base)return route.abort()
    if(url.pathname==='/')return route.fulfill({body:'<!doctype html><meta charset=utf-8><script src="/render.js"></script>',contentType:'text/html'})
    if(url.pathname==='/render.js')return route.fulfill({body:code,contentType:'application/javascript'})
    const key=url.pathname.slice(1,-4)
    if(url.pathname==='/'+key+'.r5z'&&Object.hasOwn(manifest,key)){
      return route.fulfill({path:join(examples,key+'.r5z'),contentType:'application/octet-stream'})
    }
    return route.abort()
  })
  page.on('pageerror',e=>{console.log('pageerror',e.message.slice(0,600));errors.push(e.message)})
  page.on('console',m=>{if(m.type()==='error'){console.log('error',m.text().slice(0,600));errors.push(m.text())}})
  await page.goto(base+'/?size='+size)
  if(errors.length)throw Error(errors[0])
  const list=await page.evaluate(()=>window.list)
  const requested=Array.from(switches).filter(x=>!x.startsWith('--'))
  const cuts=list.filter(cut=>!requested.length||requested.includes(cut.id))
  if(!cuts.length||requested.length>cuts.length)throw Error('Specify valid IDs')
  async function open(cut){
    const m=manifest[cut.take]
    const h=await page.evaluate(([id,sha])=>window.openCut(id,sha),[cut.id,m.sha256])
    if(h.frames_sha256!==m.frames_sha256||h.frames!==m.frames)throw Error('Manifest differs from source')
  }
  if(sheet){
    await page.evaluate(n=>{
      const grid=window.grid=document.createElement('canvas')
      grid.width=6*272;grid.height=n*322
      const g=grid.getContext('2d')
      g.fillStyle='#0b0e13';g.fillRect(0,0,grid.width,grid.height)
      g.font='600 15px Arial'
      window.draw=(i,j,f,cut)=>{
        const {i:k,t,sample}=window.getFrame(f,true)
        const x=272*j,y=322*i
        if(j===0){
          g.fillStyle='#e5e7eb'
          g.fillText(cut.id+'    /    '+cut.take+'    /    '+cut.start.toFixed(2)+' – '+cut.end.toFixed(2)+'s    /    '+cut.rate.toFixed(3)+'×    /    '+cut.frames+' frames',6,y+19)
        }
        g.fillStyle='#a3c2df'
        g.fillText('f'+k.toString().padStart(2,'0')+'    '+(k/cut.fps).toFixed(2)+'s    /    source '+(sample/100).toFixed(2)+'s',x+6,y+314)
        g.drawImage(window.surface,x+2,y+26,268,268)
      }
    },cuts.length)
    for(const [i,cut] of cuts.entries()){
      await open(cut)
      await page.evaluate(([i,c])=>{
        for(const [j,t] of c.marks.entries()){
          const k=Math.min(c.frames-1,Math.max(0,Math.round((t-c.start)*c.fps/c.rate)))
          window.draw(i,j,k,c)
        }
      },[i,cut])
      console.log(cut.id)
    }
    const url=await page.evaluate(()=>window.grid.toDataURL('image/jpeg',.95))
    writeFileSync(join(out,requested.length?'detail.jpg':'sheet.jpg'),Buffer.from(url.split(',')[1],'base64'))
  }else if(switches.has('--render')){
    for(const cut of cuts){
      await open(cut)
      const started=Date.now()
      const dest=join(output,cut.id+'.mp4')
      const enc=spawn('ffmpeg',[
        '-nostdin','-hide_banner','-loglevel','error','-y',
        '-threads','1','-f','image2pipe','-framerate','30','-c:v','png','-i','pipe:0',
        '-an','-filter_threads','1','-vf','scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p',
        '-c:v','libx264','-preset','fast','-threads:v','2','-crf','12','-profile:v','high',
        '-color_range','tv','-color_primaries','bt709','-colorspace','bt709','-color_trc','bt709',
        '-g','15','-force_key_frames','0.2,'+(cut.frames-6)/30,'-movflags','+faststart',dest,
      ],{stdio:['pipe','ignore','inherit'],windowsHide:true})
      const done=once(enc,'close')
      const samples=[]
      console.log('Rendering',cut.id)
      try{
        for(let i=0;i<cut.frames;i++){
          const {data,...row}=await page.evaluate(i=>window.getFrame(i),i)
          if(errors.length)throw Error(errors[0])
          const raw=Buffer.from(data.split(',')[1],'base64')
          assert.equal(raw.readUInt32BE(16),1440)
          assert.equal(raw.readUInt32BE(20),1440)
          if(!enc.stdin.write(raw))await once(enc.stdin,'drain')
          samples.push({...row,frameSha256:createHash('sha256').update(raw).digest('hex')})
          if(i===0||(i+1)%30===0)console.log(cut.id,i+1,(Date.now()-started)/1000)
        }
      }finally{enc.stdin.end()}
      const [status]=await done
      assert.equal(status,0)
      const stream=JSON.parse(execFileSync('ffprobe',['-loglevel','error','-show_streams','-of','json',dest],{windowsHide:true})).streams
      assert.equal(stream.length,1)
      const [s]=stream
      assert.equal(s.codec_name,'h264')
      assert.equal(s.profile,'High')
      assert.equal(s.width,1440)
      assert.equal(s.height,1440)
      assert.equal(s.pix_fmt,'yuv420p')
      assert.equal(s.avg_frame_rate,'30/1')
      assert.equal(+s.nb_frames,cut.frames)
      const file=readFileSync(dest)
      assert(file.indexOf('moov')<file.indexOf('mdat'))
      const metadata={...cut,handles:6,source:manifest[cut.take].sha256,rawFrames:manifest[cut.take].frames_sha256,
        encodedSha256:createHash('sha256').update(file).digest('hex'),samples}
      writeFileSync(join(output,cut.id+'.json'),JSON.stringify(metadata,null,2))
      console.log('Verified',cut.id,file.length,'bytes',s.duration+'s',(Date.now()-started)/1000+' wall seconds')
    }
  }else{
    throw Error('Specify --sheet or --render')
  }
  if(errors.length)throw Error(errors[0])
}finally{await browser.close()}
