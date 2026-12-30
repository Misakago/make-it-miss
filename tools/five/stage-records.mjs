/** Stage only complete archived experiments. No simulator, network or active run access. */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {gunzipSync} from 'node:zlib'
import {tsImport} from 'tsx/esm/api'

const input=new URL('../../five/',import.meta.url)
const output=new URL('../../public/five/',import.meta.url)
const read=file=>readFile(new URL(file,input))
const sha=b=>createHash('sha256').update(b).digest('hex')
const required=process.argv.includes('--require')
const pending=new Map()

async function summary(folder){
  try{return await read('evidence/'+folder+'/summary.json')}
  catch(error){
    if(error.code!=='ENOENT'||required)throw error
    console.log('No archived '+folder+' summary yet. Skipping '+folder+'.')
  }
}

// Mirror freeze.derive. The secondary schedule excludes every primary seed.
function schedule(root,domain,groups,n,seen=new Set()){
  const prefix=Buffer.concat([Buffer.from(domain+'/'),Buffer.from(root,'hex')])
  const suffix=Buffer.alloc(8)
  const ids={}
  let counter=0n
  for(const group of groups){
    const values=ids[group]=[]
    while(values.length<n){
      suffix.writeBigUInt64BE(counter++)
      const hash=createHash('sha256').update(prefix).update(suffix).digest()
      const seed=Number(hash.readBigUInt64BE()>>11n)
      if(seed<1_000_000||seen.has(seed))continue
      seen.add(seed)
      values.push(seed)
    }
  }
  return ids
}

async function receipt(folder,result,expected){
  const protocol=await read('evidence/'+folder+'/protocol.json')
  const seed=await read('evidence/'+folder+'/seed.json')
  const draw=JSON.parse(seed)
  assert.equal(sha(protocol),expected)
  assert.equal(draw.protocol_sha256,expected)
  assert.equal(result.protocol_sha256,expected)
  assert.equal(result.seed_sha256,sha(seed))
  assert.match(draw.root,/^[0-9a-f]{64}$/)
  return draw
}

function checkSchedule(draw,ids){
  // These are the only keys. Python freeze.encode sorts them and appends LF.
  assert.equal(draw.seeds_sha256,sha(JSON.stringify(ids,Object.keys(ids).sort())+'\n'))
}

async function stagePrimary(raw,registration){
  const {verifyCell}=await tsImport('../../src/five/inspect.ts',import.meta.url)
  const result=JSON.parse(raw),plan=registration.primary
  const draw=await receipt('primary',result,registration.primary_sha256)
  const beacon=JSON.parse(await read('evidence/primary/beacon.json'))
  assert.equal(draw.source,'drand')
  assert.equal(result.mode,draw.source)
  assert.equal(draw.round,registration.round)
  assert.equal(beacon.round,draw.round)
  assert.equal(beacon.randomness,draw.root)
  assert.equal(result.policy_sha256,plan.files['policy.py'])
  assert.equal(result.episodes,plan.per_cell*plan.cells.length)
  assert.deepEqual(Object.keys(result.cells).sort(),[...plan.cells].sort())
  const ids=schedule(draw.root,'five-v1',plan.cells,plan.per_cell)
  checkSchedule(draw,ids)
  for(const cell of plan.cells){
    const entry=result.cells[cell]
    const bytes=await read('evidence/primary/'+cell+'.jsonl.gz')
    const rows=await verifyCell(bytes,cell,entry,result.policy_sha256)
    assert.deepEqual(rows.map(row=>row.seed),ids[cell],cell+' seed order')
    const failures=rows.filter(r=>!r.ok).map(({index,seed,error})=>({index,seed,error}))
    assert.deepEqual(entry.failures,failures,cell+' failure list')
    assert.equal(entry.rate,entry.success/entry.n)
    assert.equal(entry.above_99,100*entry.success>99*entry.n)
    pending.set('records/'+cell+'.bin',bytes)
  }
  assert.equal(result.observed_all_above_99,plan.cells.every(k=>result.cells[k].above_99))
  pending.set('results.json',raw)
  return {root:draw.root,used:new Set(Object.values(ids).flat())}
}

async function stageStress(raw,registration,primary){
  const result=JSON.parse(raw),plan=registration.paired
  const draw=await receipt('stress',result,registration.paired_sha256)
  assert.equal(draw.root,primary.root)
  assert.equal(result.primary,false)
  assert.equal(result.pilot,false)
  assert.equal(result.policy_sha256,registration.primary.files['policy.py'])
  assert.equal(result.per_task,plan.per_task)
  assert.equal(result.episodes,plan.tasks.length*plan.order.length*plan.per_task)
  assert.deepEqual(Object.keys(result.tasks).sort(),[...plan.tasks].sort())
  const ids=schedule(draw.root,'five-stress-v1',plan.tasks,plan.per_task,primary.used)
  checkSchedule(draw,ids)
  for(const task of plan.tasks){
    const entry=result.tasks[task]
    const bytes=await read('evidence/stress/'+task+'.jsonl.gz')
    assert.equal(sha(bytes),entry.gzip_sha256)
    const data=gunzipSync(bytes,{maxOutputLength:4*1024*1024})
    assert.equal(sha(data),entry.rows_sha256)
    const lines=data.toString().split('\n')
    assert.equal(lines.pop(),'')
    assert.equal(lines.length,plan.order.length*plan.per_task)
    const rows=lines.map(line=>JSON.parse(line))
    for(const [j,mode] of plan.order.entries()){
      const group=ids[task].map((seed,i)=>{
        const row=rows[i*plan.order.length+j]
        assert.ok(row.seed===seed&&row.index===i&&row.mode===mode&&row.task===task&&row.shifted===true&&
          row.policy_sha256===result.policy_sha256&&typeof row.ok==='boolean')
        return row
      })
      const count=entry.counts[mode]
      assert.equal(count.n,group.length)
      assert.equal(count.success,group.filter(r=>r.ok).length)
      assert.equal(count.rate,count.success/count.n)
    }
  }
  pending.set('stress.json',raw)
}

async function main(){
  const primary=await summary('primary')
  if(!primary)return
  const stress=await summary('stress')
  const raw=await read('registration.json')
  assert.equal(sha(raw),'5c050bd3e6267bbe4034a46341c1dd40d6dc5ae2a5e8809895a94d81a1d8ecc9')
  const registration=JSON.parse(raw)
  for(const [name,expected] of Object.entries(registration.primary.files))
    assert.equal(sha(await read(name)),expected,'Frozen source mismatch for '+name)
  const draw=await stagePrimary(primary,registration)
  if(stress)await stageStress(stress,registration,draw)
  // Publish no assets until all available archives pass. Retain original bytes,
  // using .bin to keep static hosts from applying gzip content decoding.
  await mkdir(new URL('records/',output),{recursive:true})
  for(const [name,bytes] of pending)await writeFile(new URL(name,output),bytes)
  console.log('Verified and staged 10 primary archives and '+(stress?'both summaries.':'the primary summary.'))
}

await main()
