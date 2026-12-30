import {root,inputs,out,size,schedule,frames,fps,sha} from './cuts.mjs'
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs'
import {spawn,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import sharp from 'sharp'
import {titles} from './titles.mjs'
sharp.concurrency(1)
const proof=process.argv.includes('--proof')
const offline=process.argv.includes('--draft')
const story=schedule()
const get=(...names)=>readFileSync(join(root,...names))
const history=JSON.parse(get('five/history/index.json'))
assert.equal(history[0].bytes,1374)
assert.equal(history[1].bytes,1587)
assert.equal(sha(join(root,'five/history/02_rescan.py')),history[1].sha256)
const patch=get('five/history/02_rescan.py').toString().trim().split('\n').slice(-2).map(line=>line.trim())
assert.deepEqual(patch,['m=color(see())','F=parts(m)'])
const before=get('five/history/01_once.py').toString()
const after=get('five/history/02_rescan.py').toString()
for(const line of patch)assert.equal(after.split(line).length,before.split(line).length+1)
assert.equal(get('five/policy.py').length,4050)
for(const [i,count] of [[0,0],[1,31]]){
  const d=history[i].passed_total, [a,b]=d['shoves-ood'],[c,e]=d['shoves-standard']
  assert.equal(a+c,count)
  assert.equal(b+e,32)
}
let conclusion='5 tasks, 2 conditions each'
const result=join(root,'five/evidence/primary/summary.json')
if(existsSync(result)&&!offline){
  const r=JSON.parse(readFileSync(result))
  assert.equal(r.episodes,50000)
  assert.equal(r.policy_sha256,sha(join(root,'five/policy.py')))
  const cells=Object.values(r.cells)
  assert.equal(cells.length,10)
  assert(cells.every(c=>c.n===5000))
  const least=Math.min(...cells.map(c=>c.success))
  conclusion=least===5000?'100% in each of 10 groups':(least/50).toFixed(2)+'% or better in all 10 groups'
}else if(!(proof||offline))throw Error('Refusing final picture before completion')
const resources={
  inter:get('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2').toString('base64'),
  plex:get('node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2').toString('base64'),
  mark:Buffer.from(get('public/favicon.svg').toString().replace('#1646ec','#e3e9f8')).toString('base64'),
  camera:readFileSync(join(inputs,'rescan-1.png')).toString('base64'),
  patch,conclusion,
}
const browser=await chromium.launch({channel:process.env.STAGE_BROWSER||'chrome',headless:true})
const picks=[0,20,33,61,81,109,128,155,189,226,269,296,317,343,365,388,414,425,441,477]
const images=[]
const mix=join(out,offline?'picture-draft.mp4':'picture.mp4')
const sampleDir=join(out,'samples')
mkdirSync(sampleDir,{recursive:true})
try{
 const page=await browser.newPage({viewport:{width:size,height:size}})
 await page.route('**/*',r=>r.abort())
 await page.evaluate(titles,resources)
 let encoder
 if(!proof)encoder=spawn('ffmpeg',[
   '-nostdin','-hide_banner','-loglevel','error','-y',
   '-f','rawvideo','-pix_fmt','rgb24','-s:v',size+'x'+size,'-r',String(fps),'-i','pipe:0',
   '-an','-filter_threads','1','-vf','scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p',
   '-c:v','libx264','-preset','medium','-threads:v','2','-crf','15','-profile:v','high',
   '-color_range','tv','-color_primaries','bt709','-colorspace','bt709','-color_trc','bt709',
   '-g','30','-maxrate','12M','-bufsize','18M','-force_key_frames','1.4,2.4,4,6,8,10.13333,11.8,13.06667,14.2',
   '-movflags','+faststart',mix],{stdio:['pipe','ignore','inherit'],windowsHide:true})
 let cacheId,overlay,held
 const rebuild=f=>{
   if(f<25||f>=42&&f<72)return 'first'
   if(f>=126&&f<146)return 'look'
   if(f>=146&&f<180)return 'fix'
   if(f>=186&&f<240)return 'after'
   if(f>=240&&f<283)return 'edit'
   if(f>=283&&f<304)return 'fixes'
   if(f>=304&&f<354)return 'code'
   if(f>=354&&f<380)return 'five'
   if(f>=380&&f<426)return 'rgb'
   if(f>=432)return 'final'
   return f
 }
 for(const shot of story){
   const f=shot.frame
   if(proof&&!picks.includes(f))continue
   const key=rebuild(f)
   if(key!==cacheId){
     overlay=Buffer.from(await page.evaluate(n=>window.getTitle(n),f),'base64');cacheId=key
   }
   const focus=f>=72&&f<120
   if(focus&&!held)held=await sharp(shot.rgb).blur(8).png().toBuffer()
   const matte=sharp(focus?held:shot.rgb)
   const pixels=await matte.composite([{input:overlay}]).removeAlpha().raw().toBuffer({resolveWithObject:true})
   const {data,info}=pixels
   assert.equal(data.length,size*size*3)
   if(picks.includes(f)){
     const image=sharp(data,{raw:info})
     await image.clone().png().toFile(join(sampleDir,f+'.png'))
     const n=images.length
     images.push({input:await image.clone().resize(360,360).png().toBuffer(),left:n%4*361,top:Math.floor(n/4)*361})
   }
   if(encoder&&!encoder.stdin.write(data))await once(encoder.stdin,'drain')
   if(encoder&&f%120===0)console.log('Frames',f,'/',frames)
 }
 if(encoder){
   encoder.stdin.end()
   const [code]=await once(encoder,'exit')
   assert.equal(code,0)
   const file=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json',mix],{windowsHide:true}))
   const [v]=file.streams
   assert.equal(Number(v.nb_frames),frames)
   assert.equal(Number(v.duration),16)
   assert.equal(v.pix_fmt,'yuv420p')
   console.log('Video SHA-256',sha(mix))
 }
 const contact=join(out,'contact.jpg')
 await sharp({create:{width:361*4,height:361*5,channels:3,background:'#e6e7eb'}}).composite(images).jpeg({quality:95,chromaSubsampling:'4:4:4'}).toFile(contact)
 console.log('Contact sheet ready.',conclusion)
}finally{await browser.close()}
