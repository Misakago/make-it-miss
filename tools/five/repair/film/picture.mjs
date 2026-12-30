// node tools/five/repair/film/picture.mjs [--proof] [--python=path/to/python] [--transfer] [--evidence=DIR]
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {spawn,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {firefox} from 'playwright'
import {setup} from './graphics.mjs'
import {transferCard,transferCaptions} from './transfer-card.mjs'

const root=fileURLToPath(new URL('../../../../',import.meta.url))
const dir=fileURLToPath(new URL('.',import.meta.url))
const base=join(root,'.render/repair')
const transfer=process.argv.includes('--transfer')
const out=transfer?join(base,'transfer'):base
const proof=process.argv.includes('--proof')
const python=process.argv.find(a=>a.startsWith('--python='))?.slice(9)??'python'
const evidence=process.argv.find(a=>a.startsWith('--evidence='))?.slice(11)
if(evidence&&!transfer)throw Error('--evidence requires --transfer')
const get=name=>readFileSync(join(root,name))
const digest=raw=>createHash('sha256').update(raw).digest('hex')
const pair=JSON.parse(get('public/five/repair/comparison.json'))
const summary=get('five/evidence/primary/summary.json')
assert.equal(digest(summary),pair.summary_sha256)
const {episodes,cells,policy_sha256}=JSON.parse(summary)
const hits=Object.values(cells).reduce((n,c)=>n+c.success,0)
assert.equal(hits,49999)
assert.equal(episodes,50000)
assert.equal(Object.keys(cells).length,10)
assert.equal(new Set(Object.keys(cells).map(k=>k.split('-')[0])).size,5)
assert.deepEqual(cells[pair.cell].failures,[{index:pair.source.index,seed:pair.source.seed,error:null}])
assert.equal(pair.source.index,1371)
assert.equal(pair.source.policy_sha256,policy_sha256)
assert.deepEqual(pair.before.changed_on_replay,[])
assert.equal(pair.before.result.ok,false)
assert.equal(pair.after.result.ok,true)
assert.equal(pair.before.result.seed,pair.after.result.seed)
assert.equal(pair.source.trace_sha256,pair.before.result.trace_sha256)
const old=get('five/policy.py'),next=get('five/next/policy.py')
assert.equal(digest(old),policy_sha256)
assert.equal(digest(next),pair.after.result.policy_sha256)
assert.equal(old.length,4050)
assert.equal(next.length,4405)
const code=next.toString().trim().split('\n').slice(-3,-1).map(s=>s.trim())
assert.deepEqual(code,['band=abs((h-peak+90)%180-90)<8','F+=parts(v*band,2400)'])
for(const line of code)assert(pair.diff.includes('+        '+line))
const measurements=JSON.parse(execFileSync(python,['-B',join(dir,'evidence.py')],{windowsHide:true}))
const {mask,...proofData}=measurements
if(transfer)proofData.transfer=transferCard(root,resolve(root,evidence??'five/next/evidence/transfer'),python)
const number=n=>n.toLocaleString('en-US')
const assets={
  inter:get('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2').toString('base64'),
  plex:get('node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2').toString('base64'),
  mark:Buffer.from(get('public/favicon.svg').toString().replace('<svg ','<svg width="48" height="48" ')
    .replace('#1646ec','#edf4fc')).toString('base64'),
  image:get('public/five/repair/before-4.png').toString('base64'),mask,vision:pair.vision,code,
  hits:number(hits),count:number(episodes),oldBytes:number(old.length),newBytes:number(next.length),
  transfer:proofData.transfer,
}
const movie=join(out,'picture.mp4')
const picks=[0,24,42,52,60,66,90,114,120,130,143,166,168,181,198,215,216,228,246,273,
  276,285,303,312,330,338,354,363,378,387,407,419,420,432,460,479]
const grid=[]
const samples=join(out,'samples')
mkdirSync(samples,{recursive:true})
if(transfer)transferCaptions(root,out,proofData.transfer)
sharp.concurrency(1)
sharp.cache(false)
const frames=480
const csv=['output_frame,output_s,source,sha256,source_frame,source_s,layer']
const cameras=[]
const artKey=f=>f<60?0:f>=420?420:f>=365?365:f>=312&&f<360?312:f>=292&&f<312?292:
  f>=240&&f<276?240:f>=187&&f<216?187:f>=139&&f<168?139:f
const layer=f=>f<60?'miss':f<120?'retries':f<168?'rgb':f<216?'mask':f<276?'patch':f<312?'split':
  f<360?'E':f<420?'P':transfer?'transfer':'score'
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
    const sample=f>=60&&f<120?JSON.parse(readFileSync(join(base,'plates',f+'.json'))).sample:0
    const data=await page.evaluate(i=>window.title(i),[f,sample])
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
      '-g','30','-maxrate','14M','-bufsize','18M','-force_key_frames','2,4,5.6,7.2,9.2,10.4,12,14',
      '-movflags','+faststart',movie],{stdio:['pipe','ignore','inherit'],windowsHide:true})
    ffmpeg={child,done:once(child,'close')}
  }
  for(const f of sequence){
    const pick=picks.includes(f)
    const overlay=readFileSync(join(titles,artKey(f)+'.png'))
    let plate,sample
    if(f<120||f>=312){
      const stem=join(base,'plates',String(f))
      const row=JSON.parse(readFileSync(stem+'.json'))
      const source=f<120?'before':'after'
      const input=readFileSync(stem+'.png')
      assert.equal(row.f,f)
      assert.equal(row.source,source)
      assert.equal(row.sha256,pair[source].sha256)
      assert.equal(row.image_sha256,digest(input))
      assert(row.sample>=0&&row.sample<pair[source].frames)
      cameras.push(row)
      sample=[source+'.r5z',row.sha256,row.sample,(row.sample/100).toFixed(2)]
      // Downsample the opaque WebGL plate before compositing RGBA titles.
      const rgb=await sharp(input).resize(1080,1080).removeAlpha().raw().toBuffer()
      plate=sharp(rgb,{raw:{width:1080,height:1080,channels:3}}).composite([{input:overlay}])
    }else{
      const source=pair.before.images[4]
      sample=[source.file,source.sha256,4,source.t]
      plate=sharp(overlay)
    }
    csv.push([f,(f/30).toFixed(6),...sample,layer(f)].join(','))
    const {data,info}=await plate.removeAlpha().raw().toBuffer({resolveWithObject:true})
    assert.equal(data.length,1080*1080*3)
    if(pick){
      const image=sharp(data,{raw:info})
      await image.clone().png().toFile(join(samples,f+'.png'))
      if(f===24)await image.clone().jpeg({quality:95,chromaSubsampling:'4:4:4'}).toFile(join(out,'poster.jpg'))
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
    assert.equal(+v.duration,16)
    const clip=readFileSync(movie)
    assert(clip.indexOf('moov')<clip.indexOf('mdat'))
    const timeline=csv.join('\n')+'\n'
    const report={sha256:digest(clip),bytes:clip.length,frames,duration:+v.duration,pixels:v.pix_fmt,
      source_frames_sha256:digest(timeline),cameras_sha256:digest(JSON.stringify(cameras)),
      summary_sha256:pair.summary_sha256,comparison_sha256:digest(get('public/five/repair/comparison.json')),
      proofData,code}
    writeFileSync(join(out,'report.json'),JSON.stringify(report,null,2))
    writeFileSync(join(out,'source-frames.csv'),timeline)
    writeFileSync(join(out,'cameras.json'),JSON.stringify(cameras))
    console.log('Verified',report.sha256)
  }
  await sharp({create:{width:1280,height:Math.ceil(grid.length/4)*320,channels:3,background:'#88919e'}})
    .composite(grid).jpeg({quality:94,chromaSubsampling:'4:4:4'}).toFile(join(out,'contact.jpg'))
  console.log('Contact sheet ready')
}finally{
  if(ffmpeg&&!ffmpeg.child.stdin.writableEnded)ffmpeg.child.stdin.end()
}
