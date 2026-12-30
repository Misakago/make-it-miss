// Independent readback of the finished silent picture. No browser required.
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {base,out as dir,sha,evidence} from './evidence.mjs'
import {locales,marks} from './captions.mjs'

const get=path=>readFileSync(join(dir,path))
const report=JSON.parse(get('report.json'))
const {data:d,report:source}=await evidence()
assert.deepEqual(report.proofData,source)
const scores=source.scores
for(const locale of locales){
  const path=join(dir,'captions',locale+'.vtt')
  const {packets}=JSON.parse(execFileSync('ffprobe',['-v','error','-show_packets','-of','json',path],{windowsHide:true}))
  assert.equal(packets.length,marks.length-1)
  for(const [i,p] of packets.entries())assert(p.pts===marks[i]&&p.duration===marks[i+1]-marks[i])
  if(scores)for(const condition of ['standard','ood'])
    assert(readFileSync(path,'utf8').includes(String(scores.counts['earbuds-'+condition])))
}
assert.equal(sha(get('picture.mp4')),report.sha256)
assert.equal(sha(get('source-frames.csv')),report.source_frames_sha256)
assert.equal(sha(get('cameras.json')),report.cameras_sha256)
const lines=get('source-frames.csv').toString().trim().split('\n').slice(1)
const cameras=new Map(JSON.parse(get('cameras.json')).map(c=>[c.f,c]))
assert.equal(cameras.size,scores?192:240)
assert.equal(lines.length,360)
const refs={
  'native.r5z':d.native.sha256,'shell.r5z':d.replay.sha256,
  'native.png':d.study.png.native,'shell.png':d.study.png.shell,
  'measurement.json':source.measurement_sha256,'summary.json':scores?.summary_sha256}
const timeline=lines.map((line,i)=>{
  const [f,t,name,digest,n,s,layer]=line.split(',')
  assert.equal(+f,i)
  assert(Math.abs(+t-i/30)<1e-6)
  const expected=i<24?'native.r5z':i<48?'shell.r5z':i<84?'native.png':i<96?'shell.png':
    i<168?'measurement.json':i>=312&&scores?'summary.json':'shell.r5z'
  assert.equal(name,expected)
  assert.equal(digest,refs[name])
  if(name.endsWith('.r5z')){
    const row=cameras.get(i)
    assert.equal(+n,row.sample)
    assert.equal(+s,row.sample/100)
    assert.equal(row.sha256,digest)
    assert.equal(name,row.source+'.r5z')
    assert(row.sample>=0&&row.sample<(row.source==='shell'?d.replay:d.native).frames)
    assert.equal(sha(readFileSync(join(base,'plates',i+'.png'))),row.image_sha256)
  }else if(name.endsWith('.png'))assert.equal(+n,0)
  else{assert.equal(n,'');assert.equal(s,'')}
  return {layer,t:+s}
})
for(let i=0;i<48;i++)assert.equal(timeline[i].t,0)
for(let i=169;i<(scores?312:360);i++)assert(timeline[i].t>=timeline[i-1].t)
for(const [k,f] of [180,228].entries())assert(d.two_pad_samples_s[k].includes(timeline[f].t))
for(const [k,f] of [210,264].entries())assert(Math.abs(timeline[f].t-d.slot_pose_s[k])<.03)
assert.equal(timeline[264].t,d.seated_s)
assert.equal(timeline[294].t,d.lid_touch_s)
assert.equal(timeline[300].t,d.closed_s)
assert.equal(timeline[312].layer,scores?'tests':'replay')

const movie=join(dir,'picture.mp4')
const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json',movie],{windowsHide:true}))
const [v]=probe.streams
assert.equal(probe.streams.length,1)
assert.deepEqual([v.codec_name,v.profile,v.pix_fmt,v.avg_frame_rate,v.color_space],['h264','High','yuv420p','30/1','bt709'])
assert.deepEqual([+v.nb_frames,+v.duration,v.width,v.height],[360,12,1080,1080])
assert(+v.bit_rate<20000000)

// Check the actual decoded colors against independently saved, pre-encode
// frames. Compare small images so chroma subsampling at fine type edges is
// tolerated while a swapped color channel or an accidental shift is visible.
sharp.concurrency(1)
sharp.cache(false)
const samples=report.samples
assert.equal(samples.length,48)
const width=180,bytes=3*width*width
const select=samples.map(k=>'eq(n,'+k+')').join('+')
const raw=execFileSync('ffmpeg',['-nostdin','-v','error','-threads','1','-i',movie,'-an','-filter_threads','1',
  '-vf',"select='"+select+"',scale=180:180:in_color_matrix=bt709:flags=area,format=rgb24",
  '-fps_mode','passthrough','-f','rawvideo','-threads','1','pipe:1'],{windowsHide:true,maxBuffer:bytes*(samples.length+1)})
assert.equal(raw.length,bytes*samples.length)
let worst=0
for(const [j,k] of samples.entries()){
  const png=await sharp(get('samples/'+k+'.png')).resize(width,width).removeAlpha().raw().toBuffer()
  let error=0
  for(let p=0;p<bytes;p++)error+=Math.abs(png[p]-raw[j*bytes+p])
  worst=Math.max(worst,error/bytes)
  assert(error/bytes<6,'Decoded reference differs at frame '+k)
}
console.log('Verified all 360 frames,',cameras.size,'plates, two grasps, two slots, lid contact, closure,',
  samples.length,'decoded references and five VTT tracks. Worst mean color error',worst.toFixed(3),'/255.')
