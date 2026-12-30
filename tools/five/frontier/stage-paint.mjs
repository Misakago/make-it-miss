/** Extract the actual camera PNGs. No image generation or scoring here. */
import {readFile} from 'node:fs/promises'
import {gunzipSync} from 'node:zlib'
import {unzipSync} from 'fflate'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'

const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const base=new URL('../../../five/analysis/cue/',import.meta.url)
const read=name=>readFile(new URL(name,base))
const old='f03f2c899d634e6153f77d6eead9a18d2a898d84dd8272bd5e25a1758016b31a'
const now='d91ad8f00f0146db1c16aa4cc59ee7dc2ca7b5fe7866647eed3377df45c6f6b2'
const target='frontier/paint/'
const names=['native','shell']
async function load(folder,pin){
  const raw=await read(folder+'/summary.json')
  assert.equal(sha(raw),pin)
  const summary=JSON.parse(raw)
  assert.equal(summary.primary,false)
  const bytes=await read(folder+'/pairs.jsonl.gz')
  assert.equal(sha(bytes),summary.gzip_sha256)
  const data=gunzipSync(bytes)
  assert.equal(sha(data),summary.rows_sha256)
  const rows=data.toString().trimEnd().split('\n').map(line=>JSON.parse(line))
  assert.equal(rows.length,128)
  return {rows,summary}
}
export async function stagePaint(pending){
  const before=await load('evidence',old)
  const after=await load('revisit',now)
  assert.equal(after.summary.source_summary_sha256,old)
  const packed=await read('evidence/frames.zip')
  assert.equal(sha(packed),before.summary.frames_sha256)
  const pngs=unzipSync(packed,{filter:f=>f.name.endsWith('/00.png')})
  assert.equal(Object.keys(pngs).length,256)
  const rows=before.rows.map((a,i)=>{
    const b=after.rows[i]
    const {seed,shifted,opening}=a.native
    const pair={seed,shifted}
    assert.equal(shifted,i>=64)
    for(const mode of names){
      const first=a[mode],last=b[mode]
      for(const row of [first,last]){
        assert.equal(row.index,i)
        assert.equal(row.seed,seed)
        assert.equal(row.shifted,shifted)
        assert.deepEqual(row.opening,opening)
        assert.deepEqual(row.events[0],first.events[0])
        assert.equal(row.moves,row.ok?22:0)
      }
      assert.equal(first.policy_sha256,after.summary.before_sha256)
      assert.equal(last.policy_sha256,after.summary.after_sha256)
      assert.equal(first.ok,mode==='native')
      assert.equal(last.ok,true)
      assert.equal(last.action_sha256,b.native.action_sha256)
      const filename=String(i).padStart(3,'0')+'/'+mode+'/00.png'
      const image=pngs[filename]
      const name=i+'-'+mode+'.png'
      pending.set(target+name,image)
      pair[mode]={file:name,png:sha(image),rgb:first.events[0][2]}
    }
    return pair
  })
  const manifest=JSON.stringify({before:old,after:now,rows})+'\n'
  pending.set(target+'pairs.json',manifest)
  console.log('Paired opening manifest SHA-256',sha(manifest))
}
