// Validate the illustrated pair against the closed study. Results from a
// different, four-cell experiment are opt-in and never added to the replay.
import {readFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import sharp from 'sharp'

export const root=fileURLToPath(new URL('../../../../',import.meta.url))
export const base=join(root,'.render/frontier-film')
export const get=path=>readFileSync(join(root,path))
export const sha=b=>createHash('sha256').update(b).digest('hex')
const path=process.argv.find(a=>a.startsWith('--scores='))?.slice(9)
export const out=path?join(base,'scores'):base
const revision='a649648f60dbe798e2dccffb011fae6d6759b9b7ce48a0d8210f6f3d2a2dde66'

function supplements(){
  if(!path)return null
  const python=process.argv.find(a=>a.startsWith('--python='))?.slice(9)??'python'
  const dir=resolve(root,path)
  const raw=readFileSync(join(dir,'summary.json'))
  const s=JSON.parse(raw)
  assert.equal(s.schema,'five-frontier-stress-v1')
  assert.equal(s.policy_sha256,revision)
  assert.equal(s.pilot,false)
  assert.equal(s.primary,false)
  assert.equal(s.episodes,4000)
  assert.equal(Object.keys(s.cells).length,4)
  const counts={}
  for(const task of ['earbuds','shoves'])for(const condition of ['standard','ood']){
    const key=task+'-'+condition,{n,success}=s.cells[key]
    assert.equal(n,1000)
    assert(Number.isInteger(success)&&success>=0&&success<=n)
    counts[key]=success
  }
  execFileSync(python,['-B',join(root,'tools/five/frontier/stressors.py'),'verify','--out',dir,
    '--expect-summary',sha(raw)],{windowsHide:true})
  return {summary_sha256:sha(raw),denominator:1000,counts}
}

export async function evidence(){
  const raw=readFileSync(join(base,'measurement.json')),data=JSON.parse(raw)
  const {study,row}=data
  const summary=get('five/analysis/cue/evidence/summary.json')
  assert.equal(sha(summary),'f03f2c899d634e6153f77d6eead9a18d2a898d84dd8272bd5e25a1758016b31a')
  assert.equal(sha(summary),study.summary_sha256)
  const s=JSON.parse(summary)
  assert.equal(s.policy_sha256,study.policy_sha256)
  const old=get('five/next/policy.py')
  assert.equal(old.length,4405)
  assert.equal(sha(old),study.policy_sha256)
  assert.equal(study.index,0)
  assert.equal(study.seed,row.seed)
  assert.equal(row.task,'earbuds')
  assert.equal(row.shifted,false)
  assert.equal(row.policy_sha256,revision)
  assert.equal(data.revision_sha256,revision)
  assert.equal(data.bytes,4740)
  assert(row.ok&&row.score.bothSeated&&row.score.lidContact&&row.score.ok)
  assert.deepEqual(data.shapes.map(a=>a.slot),['L','R'])
  assert.deepEqual([study.native,study.shell,study.pairs,study.no_command],[128,0,128,128])
  assert.deepEqual([s.overall.native.success,s.overall.shell.success,s.overall.n,s.overall.shell.no_command],
    [study.native,study.shell,study.pairs,study.no_command])
  assert.equal(s.max_outside,0)
  assert.deepEqual(s.opening_differences[0],{index:0,...study.diff})
  const images={},pixels=[]
  for(const name of ['native','shell']){
    const png=readFileSync(join(base,name+'.png'))
    assert.equal(sha(png),study.png[name])
    images[name]=png.toString('base64')
    const {info,data:p}=await sharp(png).removeAlpha().raw().toBuffer({resolveWithObject:true})
    assert.deepEqual([info.width,info.height,info.channels],[1040,768,3])
    if(name==='shell')assert.equal(sha(p),data.observation_sha256[0])
    pixels.push(p)
    assert.equal(sha(readFileSync(join(base,name+'.r5z'))),data[name==='native'?'native':'replay'].sha256)
  }
  const changed=[]
  assert.equal(study.pixels,1040*768)
  for(let i=0;i<study.pixels;i++){
    const k=i*3,[a,b]=pixels
    if(a[k]!==b[k]||a[k+1]!==b[k+1]||a[k+2]!==b[k+2])changed.push([i%1040,Math.floor(i/1040)])
  }
  assert.deepEqual(changed,study.changed_xy)
  const areas=study.opening.centres_px.map(([x,y])=>
    changed.filter(([i,j])=>Math.hypot(i-x,j-y)<=6).length)
  assert.deepEqual(areas,study.diff.nearby_over_one)
  assert.equal(areas[0]+areas[1],changed.length)
  return {data,images,report:{scores:supplements(),measurement_sha256:sha(raw),
    study_sha256:sha(summary),study_bytes:old.length,revision_bytes:data.bytes}}
}

