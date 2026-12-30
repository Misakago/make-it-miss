// Independent checks of timing and geometry at the editorial cut points.
// Contact forces are not stored in an R5V1 pose stream.
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {gunzipSync} from 'node:zlib'
import {execFileSync,spawn} from 'node:child_process'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {out,inputs,sources,id,picks,sha,dev,memory} from './source.mjs'
import {languages,marks} from './captions.mjs'

const data=await sources()
const {clips}=data
const dir=clips.some(c=>c.missing)?join(out,'incomplete'):out
const get=p=>readFileSync(join(dir,p))
const report=JSON.parse(get('report.json'))
assert.deepEqual(report.proofData,JSON.parse(JSON.stringify(data)))
for(const locale of languages){
  const path=join(dir,'captions',locale+'.vtt')
  const {packets}=JSON.parse(execFileSync('ffprobe',['-v','error','-show_packets','-of','json',path],{windowsHide:true}))
  assert.equal(packets.length,marks.length-1)
  for(const [i,p] of packets.entries())assert(p.pts===marks[i]&&p.duration===marks[i+1]-marks[i])
  if(!dev){
    const {passed,episodes,minimum}=data.ledger
    const contents=readFileSync(path,'utf8').replaceAll(',','')
    assert(contents.includes(String(minimum)))
    if(passed===episodes)assert(contents.includes(String(episodes)))
  }
}
assert.equal(sha(get('picture.mp4')),report.sha256)
assert.equal(sha(get('source-frames.csv')),report.source_frames_sha256)
assert.equal(sha(get('cameras.json')),report.cameras_sha256)
const lines=get('source-frames.csv').toString().trim().split('\n').slice(1)
const cameras=new Map(JSON.parse(get('cameras.json')).map(row=>[row.f,row]))
assert.equal(lines.length,480)
let count=0
for(const [i,line] of lines.entries()){
  const [f,ts,name,digest,n,s,shot,views,ok]=line.split(',')
  assert.equal(+f,i)
  assert(Math.abs(+ts-i/30)<1e-6)
  if(i>=414){
    assert.equal(shot,dev?'preview':'results')
    assert.equal(digest,data.ledger?.summary_sha256??'')
    continue
  }
  const clip=clips[id(i)]
  if(clip.missing){
    assert(dev&&shot==='missing'&&!cameras.has(i))
    continue
  }
  count++
  const row=cameras.get(i)
  assert.equal(shot,row.shot)
  assert.equal(+n,row.sample)
  assert.equal(+s,+n/100)
  assert.equal(clip.file,name)
  assert.equal(clip.sha256,digest)
  assert.equal(String(clip.ok),ok)
  assert.equal(clip.views.filter(t=>t<=+s+1e-7).length,+views)
  assert(row.sample>=0&&row.sample<clip.frames)
  assert.equal(sha(readFileSync(join(out,'plates',i+'.png'))),row.image_sha256)
  if(i>0&&id(i)===id(i-1))assert(+n>=cameras.get(i-1).sample,'Reversed time at frame '+i)
}
assert.equal(cameras.size,count)

const cam=f=>cameras.get(f)
function recording(clip){
  const bytes=gunzipSync(readFileSync(join(inputs,clip.file)))
  const offset=bytes.readUInt32LE(4)+8
  const {bodies}=JSON.parse(bytes.subarray(8,offset)),stride=1+12*bodies.length
  return (f,body)=>{
    const j=bodies.indexOf(body)
    assert(j>=0&&cam(f).source===clip.file)
    return new Float64Array(bytes.buffer,bytes.byteOffset+offset+8*(cam(f).sample*stride+1+12*j),12)
  }
}
for(const clip of clips){
  if(!clip.ok){
    console.log(clip.key,clip.missing?'missing rehearsal input':'failed trial kept')
    continue
  }
  const pose=recording(clip)
  const xy=(f,body,ref)=>{
    const a=pose(f,body),b=pose(f,ref)
    return Math.hypot(a[0]-b[0],a[1]-b[1])*1000
  }
  if(clip.task==='cube'){
    const yaw=p=>Math.atan2(p[6],p[3])
    const phase=f=>yaw(pose(f,'cap'))-yaw(pose(f,'cube'))
    const delta=phase(27)-phase(4),deg=Math.atan2(Math.sin(delta),Math.cos(delta))*180/Math.PI
    console.log('Top turn, frames 4–27',deg.toFixed(2),'degrees')
    assert(Math.abs(deg-90)<6)
  }else if(clip.task==='pens'){
    assert.notEqual(cam(84).name,cam(126).name)
    for(const f of [84,126]){
      const name=cam(f).name
      assert(xy(f,name,'cup')<38)
      const p=pose(f,name)
      assert(Math.abs(p[10])>.94&&p[2]<.12)
      console.log('Cup entry',f,name,'height mm',(p[2]*1000).toFixed(1))
    }
  }else if(clip.task==='earbuds'){
    for(const n of ['bud0','bud1']){
      assert(Math.abs(xy(174,n,'dock')-18)<5)
      assert(Math.abs(pose(174,n)[2]-.0275)<.004)
    }
    const angle=f=>Math.acos(Math.min(1,pose(f,'lid')[11]))*180/Math.PI
    console.log('Lid angle, frames 203, 210',angle(203).toFixed(1),angle(210).toFixed(1))
    assert(angle(203)>70&&angle(210)<4)
  }else if(clip.task==='letters'){
    const order=[225,240,255,270].map(f=>cam(f).name)
    assert.equal(order.slice().sort().join(''),'AEJP')
    console.log('Order at the four releases',order)
  }else if(clip.task==='shoves'){
    for(const [i,f] of [300,324].entries()){
      const [name,t]=clip.score.pushes[i]
      assert.equal(cam(f).name,name)
      assert.equal(cam(f).sample,Math.round(t*100))
      const a=pose(f-1,name),b=pose(f+11,name)
      const delta=Math.hypot(b[0]-a[0],b[1]-a[1])*1000
      console.log('Impulse',f,name,'travel mm',delta.toFixed(1))
      assert(delta>19)
    }
    const letter=clip.score.pushes[1][0]
    assert.equal(cam(348).name,letter)
    assert(xy(348,letter,'arm0')<20)
    assert(Math.abs(pose(348,'arm0')[2]-.010)<.005)
    assert(pose(360,letter)[2]>.045)
    console.log('Second displaced letter lifted',letter,'at frame 360')
  }
}
await memory()

const movie=join(dir,'picture.mp4')
const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json',movie],{windowsHide:true}))
const [v]=probe.streams
assert.equal(probe.streams.length,1)
assert.deepEqual([v.codec_name,v.profile,v.pix_fmt,v.avg_frame_rate,v.color_space],['h264','High','yuv420p','30/1','bt709'])
assert.deepEqual([+v.nb_frames,+v.duration,v.width,v.height],[480,16,1080,1080])
assert(+v.bit_rate<20000000)

// Decode every frame. For 90 cut and action points compare against the full
// pre-encode PNG. Reassemble the remaining references at reduced resolution
// from the observer view and title specified by the source clock.
sharp.concurrency(1)
sharp.cache(false)
const samples=report.samples
assert.deepEqual(samples,picks)
const width=180,bytes=3*width*width
const small=file=>sharp(file).resize(width,width)
const rgb=image=>image.removeAlpha().raw().toBuffer()
const cache=new Map()
async function reference(f){
  if(samples.includes(f))return rgb(small(get('samples/'+f+'.png')))
  const i=id(f),clip=clips[i],row=cameras.get(f)
  const n=clip?.views?.filter(v=>v<=row.sample/100+1e-7).length
  const key=f>=414?'end':clip.missing?'missing'+i:[i,n,f<336?0:f<378?1:2].join('-')
  if(!cache.has(key))cache.set(key,await small(get('titles/'+key+'.png')).png().toBuffer())
  const title=cache.get(key)
  if(!row)return rgb(sharp(title))
  return rgb(small(join(out,'plates',f+'.png')).composite([{input:title}]))
}
const decoder=spawn('ffmpeg',['-nostdin','-v','error','-threads','1','-i',movie,'-an','-filter_threads','1',
  '-vf','scale=180:180:in_color_matrix=bt709:flags=area,format=rgb24',
  '-fps_mode','passthrough','-f','rawvideo','-threads','1','pipe:1'],
  {windowsHide:true,stdio:['ignore','pipe','inherit']})
const done=once(decoder,'close')
let worst=0,k=0,tail=Buffer.alloc(0)
try{
  for await(const part of decoder.stdout){
    tail=Buffer.concat([tail,part])
    while(tail.length>=bytes){
      assert(k<480)
      const expected=await reference(k)
      assert.equal(expected.length,bytes)
      let error=0
      for(let p=0;p<bytes;p++)error+=Math.abs(expected[p]-tail[p])
      worst=Math.max(worst,error/bytes)
      assert(error/bytes<6,'Decoded reference differs at frame '+k)
      tail=tail.subarray(bytes)
      k++
    }
  }
  assert.equal((await done)[0],0)
  assert.equal(tail.length,0)
  assert.equal(k,480)
}finally{
  if(decoder.exitCode===null)decoder.kill()
}
console.log('Checked all 480 decoded frames,',cameras.size,'poses,',samples.length,'PNG references and five VTT tracks.')
console.log('Maximum mean color error',worst.toFixed(3),'/255. SHA-256',report.sha256)
