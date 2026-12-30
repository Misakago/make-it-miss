// Independent readback of the finished silent picture. No browser required.
import {readFileSync,readdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {transferCard} from './transfer-card.mjs'

const root=fileURLToPath(new URL('../../../../',import.meta.url))
const base=join(root,'.render/repair')
const transfer=process.argv.includes('--transfer')
const dir=transfer?join(base,'transfer'):base
const get=path=>readFileSync(join(dir,path))
const sha=b=>createHash('sha256').update(b).digest('hex')
const read=path=>JSON.parse(get(path))
const report=read('report.json')
if(transfer){
  const python=process.argv.find(a=>a.startsWith('--python='))?.slice(9)??'python'
  const evidence=process.argv.find(a=>a.startsWith('--evidence='))?.slice(11)??join(root,'five/next/evidence/transfer')
  assert.deepEqual(report.proofData.transfer,transferCard(root,evidence,python))
  for(const locale of ['en','zh-CN','zh-TW','ja','ko']){
    const path=join(dir,'captions',locale+'.vtt')
    const {packets}=JSON.parse(execFileSync('ffprobe',['-v','error','-show_packets','-of','json',path],{windowsHide:true}))
    const marks=[0,2000,4000,5600,7200,9200,10400,12000,14000,15999]
    assert.equal(packets.length,9)
    for(const [i,p] of packets.entries())assert(p.pts===marks[i]&&p.duration===marks[i+1]-marks[i])
  }
}
const sources=join(root,'public/five/repair')
const comparison=readFileSync(join(sources,'comparison.json'))
const pair=JSON.parse(comparison)
assert.equal(sha(comparison),report.comparison_sha256)
assert.equal(sha(readFileSync(join(root,'five/evidence/primary/summary.json'))),report.summary_sha256)
assert.equal(sha(get('picture.mp4')),report.sha256)
assert.equal(sha(get('source-frames.csv')),report.source_frames_sha256)
assert.equal(sha(get('cameras.json')),report.cameras_sha256)
const lines=get('source-frames.csv').toString().trim().split('\n').slice(1)
const cameras=new Map(read('cameras.json').map(c=>[c.f,c]))
assert.equal(cameras.size,288)
assert.equal(lines.length,480)
const sourcesByName=Object.fromEntries(['before.r5z','after.r5z','before-4.png']
  .map(file=>[file,sha(readFileSync(join(sources,file)))]))
const timeline=lines.map((line,i)=>{
  const [f,t,name,digest,n,s,layer]=line.split(',')
  assert.equal(+f,i)
  assert(Math.abs(+t-i/30)<1e-6)
  assert.equal(name,i<120?'before.r5z':i>=312?'after.r5z':'before-4.png')
  if(i>=420)assert.equal(layer,transfer?'transfer':'score')
  assert.equal(digest,sourcesByName[name])
  if(name.endsWith('.png')){
    assert.equal(+n,4)
    assert.equal(+s,pair.split_s)
  }else{
    const row=cameras.get(i)
    assert.equal(+n,row.sample)
    assert.equal(+s,row.sample/100)
    assert.equal(row.sha256,digest)
    assert.equal(name,row.source+'.r5z')
    assert(row.sample>=0&&row.sample<pair[row.source].frames)
    assert.equal(sha(readFileSync(join(base,'plates',i+'.png'))),row.image_sha256)
  }
  return {layer,t:+s}
})

// Six distinct failed grips, then the two successful grasps. An E/P contact
// with one pad on each object is not a successful two-pad pickup.
for(const [j,i] of [36,66,78,90,102,114].entries()){
  const s=timeline[i].t
  for(const key of ['E arm0_0pad','P arm0_1pad']){
    const [start,end]=pair.before.contacts[key][j+1]
    assert(s>=start&&s<=end)
  }
}
for(const [name,i] of [['E',330],['P',378]]){
  for(const pad of [0,1]){
    const [start,end]=pair.after.contacts[name+' arm0_'+pad+'pad'][1]
    assert(timeline[i].t>=start&&timeline[i].t<=end)
  }
}
for(let i=1;i<timeline.length;i++)if(i!==120)assert(timeline[i].t>=timeline[i-1].t)

const movie=join(dir,'picture.mp4')
const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json',movie],{windowsHide:true}))
const [v]=probe.streams
assert.equal(probe.streams.length,1)
assert.deepEqual([v.codec_name,v.profile,v.pix_fmt,v.avg_frame_rate,v.color_space],['h264','High','yuv420p','30/1','bt709'])
assert.deepEqual([+v.nb_frames,+v.duration,v.width,v.height],[480,16,1080,1080])
assert(+v.bit_rate<20000000)

// Check the actual decoded colors against independently saved, pre-encode
// frames. Compare small images so chroma subsampling at fine type edges is
// tolerated while a swapped color channel or an accidental shift is visible.
sharp.concurrency(1)
sharp.cache(false)
const samples=readdirSync(join(dir,'samples')).filter(s=>/^\d+\.png$/.test(s)).map(s=>parseInt(s,10)).sort((a,b)=>a-b)
assert(samples.length>=36)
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
console.log('Verified all 480 source references, 288 plates, six misses, two lifts and',samples.length,
  'decoded frames. Maximum mean channel error',worst.toFixed(3),'/255.')
