// node tools/five/first-take/picture.mjs (--dev | --evidence=PATH) [--proof]
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {spawn,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {firefox} from 'playwright'
import {setup} from './graphics.mjs'
import {root,out,read,json,flag,sources,sha,id,picks,memory,dev} from './source.mjs'
import {captions} from './captions.mjs'

const proof=flag('proof')
const get=path=>read(root,path)
const proofData=await sources()
const {clips}=proofData
const assets={
  inter:get('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2').toString('base64'),
  plex:get('node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2').toString('base64'),
  mark:Buffer.from(get('public/favicon.svg').toString().replace('<svg ','<svg width="48" height="48" ')
    .replace('#1646ec','#edf4fc')).toString('base64'),
  ...proofData,
}
const target=clips.some(c=>c.missing)?join(out,'incomplete'):out
const movie=join(target,'picture.mp4')
const grid=[]
const samples=join(target,'samples')
mkdirSync(samples,{recursive:true})
const frames=480
const csv=['output_frame,output_s,source,sha256,source_frame,source_s,shot,observations,ok']
const cameras=[]
function layers(f){
  const index=id(f)
  if(f>=414)return {index:5,key:'end'}
  const clip=clips[index]
  if(clip.missing)return {index,key:'missing'+index}
  const filename=join(out,'plates',String(f))
  const plate=json(filename+'.json')
  assert.equal(plate.f,f)
  assert.equal(plate.source,clip.file)
  assert.equal(plate.sha256,clip.sha256)
  assert(plate.sample>=0&&plate.sample<clip.frames)
  const count=clip.views.filter(t=>t<=plate.sample/100+1e-7).length
  return {index,plate,filename,count,key:[index,count,f<336?0:f<378?1:2].join('-')}
}
// Separate passes bound memory. Firefox exits before FFmpeg starts and no
// simulations or 3D scenes are running in the compositor.
const titles=join(target,'titles')
mkdirSync(titles,{recursive:true})
const sequence=proof?picks:Array.from({length:frames},(_,f)=>f)
const series=sequence.map(f=>({f,...layers(f)}))
const art=new Map(series.map(a=>[a.key,[a.f,a.index,a.count]]))
const browser=await firefox.launch({headless:true,firefoxUserPrefs:{'webgl.disabled':true,'dom.ipc.processCount':1}})
try{
  const page=await browser.newPage({viewport:{width:1080,height:1080},serviceWorkers:'block'})
  await page.route('**/*',r=>r.abort())
  await page.evaluate(setup,assets)
  for(const [key,params] of art){
    const data=await page.evaluate(i=>window.title(i),params)
    writeFileSync(join(titles,key+'.png'),Buffer.from(data,'base64'))
  }
}finally{await browser.close()}
await memory()

let ffmpeg
try{
  if(!proof){
    const child=spawn('ffmpeg',['-nostdin','-hide_banner','-loglevel','error','-y',
      '-threads','1','-f','rawvideo','-pix_fmt','rgb24','-s:v','1080x1080','-r','30','-i','pipe:0',
      '-an','-filter_threads','1','-vf','scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p',
      '-c:v','libx264','-preset','medium','-threads:v','2','-x264-params','rc-lookahead=12:lookahead-threads=1',
      '-profile:v','high','-crf','14',
      '-color_range','tv','-color_primaries','bt709','-colorspace','bt709','-color_trc','bt709',
      '-g','30','-maxrate','14M','-bufsize','18M','-force_key_frames','1.2,2.4,3.2,4.8,6,7.2,7.7,8.2,8.7,9.6,10.4,11.2,12.6,13.8',
      '-movflags','+faststart',movie],{stdio:['pipe','ignore','inherit'],windowsHide:true})
    ffmpeg={child,done:once(child,'close')}
  }
  for(const {f,plate:row,filename,key,index,count} of series){
    if(f%24===0)await memory()
    const pick=picks.includes(f)
    const overlay=readFileSync(join(titles,key+'.png'))
    let plate,sample
    if(row){
      const input=readFileSync(filename+'.png')
      assert.equal(row.image_sha256,sha(input))
      cameras.push(row)
      sample=[row.source,row.sha256,row.sample,(row.sample/100).toFixed(2),row.shot,count,clips[index].ok]
      const rgb=await sharp(input).resize(1080,1080).removeAlpha().raw().toBuffer()
      plate=sharp(rgb,{raw:{width:1080,height:1080,channels:3}}).composite([{input:overlay}])
    }else{
      sample=f<414?[clips[index].key,'','','','missing','','']:
        ['summary.json',proofData.ledger?.summary_sha256??'','','',dev?'preview':'results','','']
      plate=sharp(overlay)
    }
    csv.push([f,(f/30).toFixed(6),...sample].join(','))
    const {data,info}=await plate.removeAlpha().raw().toBuffer({resolveWithObject:true})
    assert.equal(data.length,1080*1080*3)
    if(pick){
      const image=sharp(data,{raw:info})
      await image.clone().png().toFile(join(samples,f+'.png'))
      if(f===14)await image.clone().jpeg({quality:95,chromaSubsampling:'4:4:4'}).toFile(join(target,'poster.jpg'))
      const position=grid.length
      grid.push({input:await image.clone().resize(238,238).png().toBuffer(),
        left:position%5*240,top:Math.floor(position/5)*240})
    }
    if(ffmpeg&&!ffmpeg.child.stdin.write(data))await once(ffmpeg.child.stdin,'drain')
    if(!proof&&f%60===0)console.log(f,'/',frames)
  }
  if(ffmpeg){
    ffmpeg.child.stdin.end()
    const [status]=await ffmpeg.done
    assert.equal(status,0)
    const {streams}=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json',movie],{windowsHide:true}))
    const v=streams[0]
    assert.equal(streams.length,1)
    assert.equal(v.codec_name,'h264')
    assert.equal(v.profile,'High')
    assert.equal(v.width,1080);assert.equal(v.height,1080)
    assert.equal(v.avg_frame_rate,'30/1')
    assert.equal(v.pix_fmt,'yuv420p')
    assert.equal(+v.nb_frames,frames)
    assert.equal(+v.duration,16)
    const clip=readFileSync(movie)
    assert(clip.indexOf('moov')<clip.indexOf('mdat'))
    const timeline=csv.join('\n')+'\n'
    const report={sha256:sha(clip),bytes:clip.length,frames,duration:+v.duration,pixels:v.pix_fmt,
      source_frames_sha256:sha(timeline),cameras_sha256:sha(JSON.stringify(cameras)),
      proofData,samples:picks}
    writeFileSync(join(target,'report.json'),JSON.stringify(report,null,2))
    writeFileSync(join(target,'source-frames.csv'),timeline)
    writeFileSync(join(target,'cameras.json'),JSON.stringify(cameras))
    captions(target,proofData)
    console.log('Verified',report.sha256)
  }
  await sharp({create:{width:1200,height:Math.ceil(grid.length/5)*240,channels:3,background:'#88919e'}})
    .composite(grid).jpeg({quality:94,chromaSubsampling:'4:4:4'}).toFile(join(target,'contact.jpg'))
  console.log('Contact sheet ready')
}finally{
  if(ffmpeg&&!ffmpeg.child.stdin.writableEnded)ffmpeg.child.stdin.end()
}
