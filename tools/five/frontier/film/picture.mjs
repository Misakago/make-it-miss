// node tools/five/frontier/film/picture.mjs [--proof] [--scores=verified-folder] [--python=path]
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {spawn,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {firefox} from 'playwright'
import {setup} from './graphics.mjs'
import {base,out,get,sha,evidence} from './evidence.mjs'
import {captions} from './captions.mjs'

sharp.concurrency(1)
sharp.cache(false)
const proof=process.argv.includes('--proof')
const {data:measurement,images,report:proofData}=await evidence()
const {study,shapes,replay,native}=measurement
const clips={native,shell:replay}
const scores=proofData.scores
const assets={
  inter:get('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2').toString('base64'),
  plex:get('node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2').toString('base64'),
  mark:Buffer.from(get('public/favicon.svg').toString().replace('<svg ','<svg width="48" height="48" ')
    .replace('#1646ec','#edf4fc')).toString('base64'),
  ...images,study,shapes,...proofData,views:measurement.row.views,moves:measurement.row.moves,
}
const movie=join(out,'picture.mp4')
const picks=[0,17,23,24,32,47,48,54,60,65,72,80,84,95,96,117,120,126,137,143,149,166,168,180,
  187,191,192,196,202,205,210,215,216,228,236,243,250,258,264,275,276,294,298,300,310,312,332,359]
const grid=[]
const samples=join(out,'samples')
mkdirSync(samples,{recursive:true})
const frames=360
const csv=['output_frame,output_s,source,sha256,source_frame,source_s,layer']
const cameras=[]
const artKey=f=>f>=312?312:f>=276?276:f>=216?216:f>=168?168:f>=150?150:f>=96&&f<120?96:f
const layer=f=>f<24?'original':f<48?'shell':f<84?'native RGB':f<96?'shell RGB':f<120?'changed pixels':
  f<168?'silhouettes':f<216?'left':f<276?'right':f<312?'lid':scores?'tests':'replay'
const physical=f=>f<48||f>=168&&(!scores||f<312)
// Separate passes bound memory. Firefox exits before FFmpeg starts and no
// simulations or 3D scenes are running in the compositor.
const titles=join(out,'titles')
mkdirSync(titles,{recursive:true})
const sequence=proof?picks:Array.from({length:frames},(_,f)=>f)
const browser=await firefox.launch({headless:true,firefoxUserPrefs:{'webgl.disabled':true,'dom.ipc.processCount':1}})
try{
  const page=await browser.newPage({viewport:{width:1080,height:1080},serviceWorkers:'block'})
  await page.route('**/*',r=>r.abort())
  await page.evaluate(setup,assets)
  for(const f of new Set(sequence.map(artKey))){
    const port=f<48?JSON.parse(readFileSync(join(base,'plates',f+'.json'))).port:null
    const data=await page.evaluate(i=>window.title(i),[f,port])
    writeFileSync(join(titles,f+'.png'),Buffer.from(data,'base64'))
  }
}finally{await browser.close()}

let ffmpeg
try{
  if(!proof){
    const child=spawn('ffmpeg',['-nostdin','-hide_banner','-loglevel','error','-y',
      '-threads','1','-f','rawvideo','-pix_fmt','rgb24','-s:v','1080x1080','-r','30','-i','pipe:0',
      '-an','-filter_threads','1','-vf','scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p',
      '-c:v','libx264','-preset','medium','-threads:v','2','-x264-params','rc-lookahead=12:lookahead-threads=1',
      '-profile:v','high','-crf','14',
      '-color_range','tv','-color_primaries','bt709','-colorspace','bt709','-color_trc','bt709',
      '-g','30','-maxrate','14M','-bufsize','18M','-force_key_frames','0.8,1.6,2.8,3.2,4,5.6,6.4,7.2,9.2,10.4',
      '-movflags','+faststart',movie],{stdio:['pipe','ignore','inherit'],windowsHide:true})
    ffmpeg={child,done:once(child,'close')}
  }
  for(const f of sequence){
    const pick=picks.includes(f)
    const overlay=readFileSync(join(titles,artKey(f)+'.png'))
    let plate,sample
    if(physical(f)){
      const stem=join(base,'plates',String(f))
      const row=JSON.parse(readFileSync(stem+'.json'))
      const source=f<24?'native':'shell'
      const input=readFileSync(stem+'.png')
      assert.equal(row.f,f)
      assert.equal(row.source,source)
      assert.equal(row.sha256,clips[source].sha256)
      assert.equal(row.image_sha256,sha(input))
      assert(row.sample>=0&&row.sample<clips[source].frames)
      cameras.push(row)
      sample=[source+'.r5z',row.sha256,row.sample,(row.sample/100).toFixed(2)]
      // Downsample the opaque WebGL plate before compositing RGBA titles.
      const rgb=await sharp(input).resize(1080,1080).removeAlpha().raw().toBuffer()
      plate=sharp(rgb,{raw:{width:1080,height:1080,channels:3}}).composite([{input:overlay}])
    }else{
      if(f>=312)sample=['summary.json',scores.summary_sha256,'','']
      else if(f>=96)sample=['measurement.json',proofData.measurement_sha256,'','']
      else{
        const key=f<84?'native':'shell'
        sample=[key+'.png',study.png[key],0,'0.00']
      }
      plate=sharp(overlay)
    }
    csv.push([f,(f/30).toFixed(6),...sample,layer(f)].join(','))
    const {data,info}=await plate.removeAlpha().raw().toBuffer({resolveWithObject:true})
    assert.equal(data.length,1080*1080*3)
    if(pick){
      const image=sharp(data,{raw:info})
      await image.clone().png().toFile(join(samples,f+'.png'))
      if(f===17)await image.clone().jpeg({quality:95,chromaSubsampling:'4:4:4'}).toFile(join(out,'poster.jpg'))
      const index=grid.length
      grid.push({input:await image.clone().resize(318,318).png().toBuffer(),
        left:index%4*320,top:Math.floor(index/4)*320})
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
    assert.equal(+v.duration,12)
    const clip=readFileSync(movie)
    assert(clip.indexOf('moov')<clip.indexOf('mdat'))
    const timeline=csv.join('\n')+'\n'
    const report={sha256:sha(clip),bytes:clip.length,frames,duration:+v.duration,pixels:v.pix_fmt,
      source_frames_sha256:sha(timeline),cameras_sha256:sha(JSON.stringify(cameras)),
      proofData,samples:picks}
    writeFileSync(join(out,'report.json'),JSON.stringify(report,null,2))
    writeFileSync(join(out,'source-frames.csv'),timeline)
    writeFileSync(join(out,'cameras.json'),JSON.stringify(cameras))
    captions(out,scores)
    console.log('Verified',report.sha256)
  }
  await sharp({create:{width:1280,height:Math.ceil(grid.length/4)*320,channels:3,background:'#88919e'}})
    .composite(grid).jpeg({quality:94,chromaSubsampling:'4:4:4'}).toFile(join(out,'contact.jpg'))
  console.log('Contact sheet ready')
}finally{
  if(ffmpeg&&!ffmpeg.child.stdin.writableEnded)ffmpeg.child.stdin.end()
}
