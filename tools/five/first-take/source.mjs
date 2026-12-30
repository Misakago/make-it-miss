// Validate all five designated inputs before creating any titles or plates.
// Development and study editions never share their output directories.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync,readFileSync} from 'node:fs'
import {freemem} from 'node:os'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {setTimeout as wait} from 'node:timers/promises'
import {gunzipSync} from 'node:zlib'
import sharp from 'sharp'

export const root=fileURLToPath(new URL('../../../',import.meta.url))
export const here=fileURLToPath(new URL('.',import.meta.url))
export const flag=s=>process.argv.includes('--'+s)
export const option=s=>process.argv.find(a=>a.startsWith('--'+s+'='))?.slice(s.length+3)
export const dev=flag('dev')
const base=join(root,'.render/first-take')
export const out=dev?join(base,'dev'):base
export const inputs=dev?join(root,'public/five/frontier'):join(base,'inputs')
const policy='a649648f60dbe798e2dccffb011fae6d6759b9b7ce48a0d8210f6f3d2a2dde66'
export const tasks=['cube','pens','earbuds','letters','shoves']
export const starts=[0,72,144,216,288,414,480]
export const picks=[
  0,4,9,14,18,22,27,32,35,36,43,50,57,65,71,
  72,78,84,89,95,96,100,104,108,112,116,120,126,132,143,
  144,148,152,156,160,164,168,174,179,180,190,203,206,210,215,
  216,224,230,231,239,245,246,254,260,261,269,273,277,282,287,
  288,294,300,305,311,312,318,324,328,335,336,342,348,354,360,
  366,370,375,377,378,383,390,398,406,413,414,420,438,465,479]
export const id=f=>starts.findIndex(s=>s>f)-1
export const sha=b=>createHash('sha256').update(b).digest('hex')
export const read=(...p)=>readFileSync(join(...p))
export const json=(...p)=>JSON.parse(read(...p))
// Keep a little hysteresis. A browser started at 1.4 GiB can keep its own
// WebGL context below that threshold instead of tearing it down repeatedly.
export const low=(minimum=1.4)=>freemem()<minimum*1024**3
export async function memory(){
  if(low())console.log('Waiting for 1.4 GiB of available memory')
  while(low())await wait(10000)
}
sharp.concurrency(1)
sharp.cache(false)

function study(){
  assert(!dev&&option('evidence'),'Provide a completed archive with --evidence or use --dev')
  const dir=resolve(root,option('evidence'))
  const raw=read(dir,'summary.json'),summary=JSON.parse(raw)
  const {cells,episodes,mode,policy_sha256}=summary
  assert.equal(policy_sha256,policy)
  assert.equal(episodes,50000)
  assert.equal(mode,'drand')
  assert.equal(Object.keys(cells).length,10)
  const first={},scores={}
  for(const task of tasks)for(const suffix of ['standard','ood']){
    const key=task+'-'+suffix
    const c=cells[key]
    assert.equal(c.n,5000)
    const zip=read(dir,key+'.jsonl.gz')
    assert.equal(sha(zip),c.gzip_sha256)
    const lines=gunzipSync(zip)
    assert.equal(sha(lines),c.rows_sha256)
    let count=0,success=0
    for(const line of lines.toString().trimEnd().split('\n')){
      const r=JSON.parse(line)
      assert.equal(r.policy_sha256,policy)
      assert.equal(r.index,count++)
      assert.equal(r.task,task)
      assert.equal(r.shifted,suffix==='ood')
      assert.equal(typeof r.ok,'boolean')
      if(r.ok)success++
      if(r.index===0&&r.shifted)first[task]=r
    }
    assert.deepEqual([count,success],[c.n,c.success])
    scores[key]=success
  }
  const passed=Object.values(scores).reduce((n,s)=>n+s,0)
  return {first,scores,episodes,passed,minimum:Math.min(...Object.values(scores)),summary_sha256:sha(raw)}
}

async function transcript(key,meta,item){
  const {actions,views,result:r}=meta
  assert.equal(actions.length,r.moves)
  assert.equal(views.length,r.views)
  assert.equal(views.length,item.images.length)
  const rgb=createHash('sha256'),moves=createHash('sha256'),trace=createHash('sha256')
  const events=views.map((t,i)=>[t,'S',i]).concat(actions.map((a,i)=>[a[0],'M',i])).sort((a,b)=>a[0]-b[0])
  for(const [,type,i] of events){
    trace.update(type)
    if(type==='S'){
      const image=item.images[i]
      assert.equal(image.file,key+'-'+i+'.png')
      const png=read(inputs,image.file)
      assert.equal(sha(png),image.sha256)
      const {data,info}=await sharp(png).removeAlpha().raw().toBuffer({resolveWithObject:true})
      assert.deepEqual([info.width,info.height,info.channels],[1040,768,3])
      const size=Buffer.alloc(8)
      size.writeUInt32LE(info.height);size.writeUInt32LE(info.width,4)
      rgb.update(data);trace.update(size);trace.update(data)
    }else{
      const [,arm,...params]=actions[i],packet=Buffer.alloc(57)
      assert.equal(params.length,7)
      packet[0]=arm
      params.forEach((v,k)=>packet.writeDoubleLE(v,1+k*8))
      moves.update(packet);trace.update(packet)
    }
  }
  assert.equal(moves.digest('hex'),r.action_sha256,key+' commands')
  assert.equal(rgb.digest('hex'),r.rgb_sha256,key+' RGB')
  assert.equal(trace.digest('hex'),r.trace_sha256,key+' transcript')
}

export async function sources(){
  await memory()
  assert(!(dev&&option('evidence')),'Cannot combine rehearsal and evidence')
  assert(!(option('missing')&&!dev),'Missing-input layout checks are rehearsal only')
  const code=read(root,'five/frontier/policy.py')
  assert.equal(code.length,4740);assert.equal(sha(code),policy)
  const ledger=dev?null:study()
  const raw=read(inputs,'manifest.json'),manifest=JSON.parse(raw),clips=[]
  for(const task of tasks){
    const key=task+'-ood',file=key+'.r5z',item=manifest[key]
    const source=ledger?.first[task]
    if(dev&&(!item||!existsSync(join(inputs,file))||option('missing')===task)){
      clips.push({task,key,missing:true,ok:null})
      continue
    }
    assert(item,'Missing declared input '+key)
    const packed=read(inputs,file)
    assert.equal(sha(packed),item.sha256);assert.equal(packed.length,item.bytes)
    const blob=gunzipSync(packed)
    assert.equal(blob.toString('ascii',0,4),'R5V1')
    const offset=blob.readUInt32LE(4)+8,header=JSON.parse(blob.subarray(8,offset))
    const frames=blob.subarray(offset)
    assert.equal(sha(frames),item.frames_sha256)
    assert.equal(header.frames_sha256,item.frames_sha256)
    assert.equal(header.frames,item.frames)
    assert(Math.abs(item.duration-(header.frames-1)/100)<1e-7)
    const stride=8*(1+12*header.bodies.length)
    assert.equal(frames.length,header.frames*stride)
    for(let n=0;n<header.frames;n++)assert(Math.abs(frames.readDoubleLE(n*stride)-frames.readDoubleLE()-n/100)<1e-7)
    const m=header.meta,r=m.result
    assert.equal(m.task,task);assert.equal(r.task,task);assert.equal(r.shifted,true)
    assert.equal(m.development,dev);assert.equal(r.policy_sha256,policy)
    assert.equal(typeof r.ok,'boolean')
    let differences=[]
    if(!dev){
      assert.equal(m.index,0)
      assert.equal(m.source_row_sha256,source.row_sha256)
      assert.equal(item.result_sha256,source.row_sha256)
      for(const [k,v] of Object.entries(source)){
        if(k==='row_sha256'||k==='index')continue
        if(k==='rgb_sha256'||k==='trace_sha256'){
          if(r[k]!==v)differences.push(k)
        }else assert.deepEqual(r[k],v,key+' '+k)
      }
      assert.deepEqual(item.differences,differences.slice().sort(),key+' reconstruction differences')
    }
    await transcript(key,m,item)
    clips.push({task,key,file,sha256:item.sha256,frames_sha256:item.frames_sha256,
      frames:item.frames,duration:item.duration,seed:r.seed,ok:r.ok,views:m.views,moves:r.moves,
      score:r.score,action_sha256:r.action_sha256,rgb_sha256:r.rgb_sha256,
      source_row_sha256:source?.row_sha256,differences})
  }
  return {dev,policy,bytes:code.length,manifest_sha256:sha(raw),ledger,clips}
}

