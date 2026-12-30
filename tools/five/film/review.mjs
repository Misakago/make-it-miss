// Decode the finished H.264 files, verify their frame indices against
// actual R5V1 timestamps, and make an editor's contact sheet from those files.
import {readFileSync as read,writeFileSync as write} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {gunzipSync} from 'node:zlib'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import sharp from 'sharp'
sharp.concurrency(1)
const dir=fileURLToPath(new URL('.',import.meta.url))
const out=fileURLToPath(new URL('../../../.render/five-mix/',import.meta.url))
const files=join(out,'rushes')
const examples=join(dir,'../../../public/five/examples')
const manifest=JSON.parse(read(join(examples,'manifest.json')))
const picks={
  '01-jolt':[6,15,24,33,36,39,52],
  '01-safe':[6,15,24,33,36,39,52],
  '02-gap':[6,10,15,18,24,31,35],
  '03-regrip-a':[6,20,29,42,54,62,73],
  '04-regrip-j':[6,13,22,36,45,62,75],
  '05-cube':[12,28,45,55,65,77,89],
  '06-pens':[6,17,27,34,39,46,68],
  '07-seat':[7,15,28,40,49,52,71],
  '08-lid':[6,24,28,31,33,39,56],
  '09-lockup':[6,12,16,24,33,44,56],
}
const checksum=b=>createHash('sha256').update(b).digest('hex')
const entries=Object.entries(picks)
const markers=['clip,frame,clip_time,source_frame,source_time,handle']
const width=8*252,height=entries.length*306
const panels=[],labels=[]
function label(x,y,s,c,size=14){
  labels.push('<text x="'+x+'" y="'+y+'" fill="'+c+'" font-size="'+size+'">'+s+'</text>')
}
let total=0
for(const [row,[id,frames]] of entries.entries()){
  const meta=JSON.parse(read(join(files,id+'.json')))
  const src=read(join(examples,meta.take+'.r5z'))
  assert.equal(checksum(src),meta.source)
  assert.equal(meta.source,manifest[meta.take].sha256)
  const raw=gunzipSync(src),offset=8+raw.readUInt32LE(4)
  const h=JSON.parse(raw.subarray(8,offset))
  const dt=i=>raw.readDoubleLE(offset+i*(1+12*h.bodies.length)*8)-raw.readDoubleLE(offset)
  assert.equal(checksum(raw.subarray(offset)),meta.rawFrames)
  const path=join(files,id+'.mp4')
  assert.equal(checksum(read(path)),meta.encodedSha256)
  assert.equal(meta.samples.length,meta.frames)
  total+=meta.frames
  for(let i=0;i<meta.frames;i++){
    const {i:j,sample,t}=meta.samples[i]
    assert.equal(i,j)
    assert(Math.abs(t-(meta.start+i/30*meta.rate))<1e-9)
    assert(dt(sample)<=t+1e-10&&dt(sample+1)>t+1e-10)
    markers.push([id,i,(i/30).toFixed(6),sample,dt(sample).toFixed(3),i<6||i>=meta.frames-6?1:0].join(','))
  }
  frames.push(meta.frames-1)
  const rawWidth=248
  const selected=frames.map(i=>'eq(n\\,'+i+')').join('+')
  const pixels=execFileSync('ffmpeg',['-v','error','-threads','1','-i',path,'-an','-filter_threads','1',
    '-vf','select='+selected+',scale='+rawWidth+':'+rawWidth+':flags=lanczos:in_color_matrix=bt709:out_range=full,format=rgb24',
    '-fps_mode','passthrough','-threads:v','1','-f','rawvideo','-'],{windowsHide:true,maxBuffer:8*1024*1024})
  const stride=rawWidth*rawWidth*3
  assert.equal(pixels.length,frames.length*stride)
  const y=row*306
  label(5,y+19,id+'    /    '+meta.take+'    /    '+meta.start.toFixed(3)+' to '+meta.end.toFixed(3)+' s    /    '+
    (meta.rate===1?'1x':'4/3x')+'    /    30 fps    /    Keep f06 to f'+(meta.frames-7)+' plus six extra frames at both ends','#fafafa',16)
  for(const [k,i] of frames.entries()){
    const x=k*252
    panels.push({left:x+2,top:y+27,input:pixels.subarray(k*stride,(k+1)*stride),raw:{width:rawWidth,height:rawWidth,channels:3}})
    label(x+6,y+296,'f'+String(i).padStart(2,'0')+'  '+(i/30).toFixed(2)+' s  /  source '+dt(meta.samples[i].sample).toFixed(2)+' s',
      i>=meta.frames-6?'#bcb3a5':'#bbd6fc')
  }
}
panels.push({left:0,top:0,input:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'"><g font-family="Arial" font-weight="600">'+labels.join('')+'</g></svg>')})
await sharp({create:{width,height,channels:3,background:'#0a0c11'}}).composite(panels).jpeg({quality:95,chromaSubsampling:'4:4:4'}).toFile(join(out,'decoded.jpg'))
write(join(out,'frames.csv'),markers.join('\n')+'\n')
console.log('Verified',total,'samples. Wrote decoded.jpg and frames.csv.')
