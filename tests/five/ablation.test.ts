import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import {gunzipSync} from 'node:zlib'
import {readReplay} from '../../src/five/replay5/format'
import type {Meta} from '../../src/five/model'
import registration from '../../five/registration.json'

const file=(path:string)=>readFileSync(new URL('../../'+path,import.meta.url))
const sha=(input:string|Buffer)=>createHash('sha256').update(input).digest('hex')

test('the camera pair reproduces both original follow-up rows and diverges at the second photo',async()=>{
  const source=gunzipSync(file('five/evidence/stress/shoves.jsonl.gz')).toString().trimEnd().split('\n')
  const manifest=file('public/five/camera/comparison.json')
  assert.equal(sha(manifest),'fc34a4e8c5bb8cda45f933a101ade57009a2dfd24ff64559a95ab0c90082efb5')
  const files=JSON.parse(manifest.toString())
  async function compare(mode:'native'|'frozen'){
    const entry=files[mode]
    assert.equal(entry.source_index,0)
    assert.deepEqual(entry.changed_on_replay,[])
    const line=source.find(s=>JSON.parse(s).row_sha256===entry.source_row_sha256)!
    const row=JSON.parse(line)
    assert.equal(sha(line.replace(',"row_sha256":"'+row.row_sha256+'"','')+'\n'),row.row_sha256)
    assert.equal(row.index,entry.source_index)
    assert.equal(row.mode,mode)
    assert.equal(row.policy_sha256,registration.primary.files['policy.py'])
    assert.equal(row.task,'shoves')
    assert.equal(row.seed,entry.seed)
    assert.equal(row.shifted,true)
    const trace=await readReplay(file('public/five/camera/'+mode+'.r5z'),entry.sha256)
    assert.equal(trace.header.frames_sha256,entry.frames_sha256)
    assert.equal(trace.header.frames,entry.frames)
    assert.equal(trace.duration,entry.duration)
    assert.equal(trace.header.meta.experiment,'camera-follow-up')
    assert.equal(trace.header.meta.condition,mode)
    assert.equal(trace.header.meta.opening_sha256,row.shown_sha256)
    assert.equal(row.shown_sha256,row.opening_sha256)
    const meta=trace.header.meta as Meta
    assert.deepEqual(meta.result,entry.result)
    for(const [field,value] of Object.entries(entry.result))assert.deepEqual(row[field],value,field)
    assert.equal(meta.actions.length,row.moves)
    assert.equal(meta.views.length,row.views)
    return {trace,meta}
  }
  const a=await compare('native'),b=await compare('frozen')
  assert.equal(a.meta.result.seed,b.meta.result.seed)
  assert.equal(a.trace.header.meta.opening_sha256,b.trace.header.meta.opening_sha256)
  assert.deepEqual([a.meta.result.ok,b.meta.result.ok],[true,false])
  assert.deepEqual(a.meta.result.score.pushes?.map(p=>p[0]),['A','P'])
  assert.deepEqual(b.meta.result.score.pushes,a.meta.result.score.pushes?.slice(0,1))
  assert.deepEqual([a.meta.views[1],b.meta.views[1]],[3.8,3.8])
  assert.deepEqual(a.meta.actions.slice(0,10),b.meta.actions.slice(0,10))
  assert.notDeepEqual(a.meta.actions[10],b.meta.actions[10])
  assert.deepEqual([a.meta.actions[10][0],b.meta.actions[10][0]],[3.8,3.8])
  const first=a.trace.values.findIndex((v,i)=>v!==b.trace.values[i])
  assert.equal(Math.floor(first/a.trace.stride),381)
})
