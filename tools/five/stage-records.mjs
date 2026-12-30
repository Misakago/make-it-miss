/** Stage only complete archived experiments. No simulator, network or active run access. */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {gunzipSync} from 'node:zlib'
import {tsImport} from 'tsx/esm/api'
import {stagePaint} from './frontier/stage-paint.mjs'

const input=new URL('../../five/',import.meta.url)
const output=new URL('../../public/five/',import.meta.url)
const sha=b=>createHash('sha256').update(b).digest('hex')
const required=process.argv.includes('--require')
const pending=new Map()
await stagePaint(pending)
const knownPairs=await readFile(new URL('analysis/clearance/pairs.jsonl.gz',input))
assert.equal(sha(knownPairs),'6b33546f790ef0b8c2545ad313be37a91e3b7ed32bc382638f9939c3f5731963')
pending.set('frontier/clearance.bin',knownPairs)

// The registrations share thirteen files. Each archive belongs to a
// unique policy, draw and path.
async function stage(folder,hash){
  const assets=new Map()
  const read=file=>readFile(new URL(folder+file,input))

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
      assets.set('records/'+cell+'.bin',bytes)
    }
    assert.equal(result.observed_all_above_99,plan.cells.every(k=>result.cells[k].above_99))
    assets.set('results.json',raw)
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
    assets.set('stress.json',raw)
  }

  async function validate(){
    const primary=await summary('primary')
    if(!primary)return false
    const stress=await summary('stress')
    const raw=await read('registration.json')
    assert.equal(sha(raw),hash,'Unrecognized preregistration')
    const registration=JSON.parse(raw)
    for(const [name,expected] of Object.entries(registration.primary.files))
      assert.equal(sha(await readFile(new URL((name==='policy.py'?folder:'')+name,input))),expected,'Frozen source mismatch for '+name)
    const draw=await stagePrimary(primary,registration)
    if(stress)await stageStress(stress,registration,draw)
    return true
  }

  if(!await validate())return
  for(const [name,bytes] of assets)pending.set(folder+name,bytes)
}

await stage('','5c050bd3e6267bbe4034a46341c1dd40d6dc5ae2a5e8809895a94d81a1d8ecc9')
await stage('next/','0d25a5768b31e85f015ae0dd1043bb367e1f7cfc2a1b889134b36b941ebc8e84')
await stage('frontier/','ffd83462b491662b794f3b449ae4663b9c5974090ffae708d661a8420573eb12')
{
  const {verifyCell}=await tsImport('../../src/five/inspect.ts',import.meta.url)
  const extra=name=>readFile(new URL('frontier/evidence/extra/'+name,input))
  const plan=await extra('protocol.json')
  assert.equal(sha(plan),'c351078946a80bc6727973be482e8977e45242e8667d6e4595e6b1690b067642')
  assert.equal(sha(await extra('registration.json')),'ffd83462b491662b794f3b449ae4663b9c5974090ffae708d661a8420573eb12')
  const protocol=JSON.parse(plan)
  const summary=await extra('summary.json'),result=JSON.parse(summary)
  assert.equal(sha(summary),'545536618e28e6fbb48a5076d18aa8430b548f7bd9ef91881248e9bb3d78d962')
  const raw=await extra('seed.json'),draw=JSON.parse(raw)
  assert.equal(draw.pilot,false)
  assert.equal(draw.root,'1ac20ea1f968f29411ece240f991c39de3c8227f4958ff8ff802f1b69f7c2f38')
  assert.equal(draw.root,JSON.parse(await extra('beacon.json')).randomness)
  if(pending.has('frontier/results.json'))
    assert.equal(draw.root,JSON.parse(await readFile(new URL('frontier/evidence/primary/beacon.json',input))).randomness)
  assert.equal(draw.cue_root,'249eeb2963cf51675d82e47e556ef90f463e3ae55013e0593ce92eadfd6ca35a')
  assert.equal(draw.protocol_sha256,sha(plan))
  assert.equal(result.protocol_sha256,sha(plan))
  assert.equal(result.policy_sha256,protocol.policy_sha256)
  assert.equal(result.policy_sha256,sha(await extra('policy.py')))
  assert.equal(result.seed_sha256,sha(raw))
  assert.equal(result.captures_sha256,sha(await extra('captures.zip')))
  assert.equal(result.episodes,4000)
  assert.equal(result.primary,false)
  assert.equal(result.pilot,false)
  assert.deepEqual(Object.keys(result.cells).sort(),[...protocol.cells].sort())
  const seeds=new Set()
  for(const name of protocol.cells){
    const group=result.cells[name]
    const bytes=await extra(name+'.jsonl.gz')
    assert.equal(sha(bytes),group.gzip_sha256)
    const lines=await verifyCell(bytes,'extra-'+name,group,result.policy_sha256)
    assert.equal(lines.length,1000)
    assert.equal(group.n,1000)
    const failed=[],captures=[]
    for(const [i,r] of lines.entries()){
      assert.ok(r.index===i&&r.seed===draw.seeds[name][i]&&Number.isSafeInteger(r.seed)&&r.seed>=1_000_000&&
        !seeds.has(r.seed)&&r.policy_sha256===result.policy_sha256&&r.task===name.split('-')[0]&&
        r.shifted===name.endsWith('-ood')&&typeof r.ok==='boolean')
      seeds.add(r.seed)
      if(!r.ok)failed.push({index:i,seed:r.seed,error:r.error})
      if(!r.ok||i<2)captures.push(i)
    }
    assert.equal(group.success,1000-failed.length)
    assert.equal(group.rate,group.success/group.n)
    assert.deepEqual(group.failures,failed)
    assert.deepEqual(group.captured,captures)
    pending.set('frontier/records/extra-'+name+'.bin',bytes)
  }
  pending.set('frontier/extra.json',summary)
}
if(pending.has('next/results.json')){
  const transfer=await readFile(new URL('next/evidence/transfer/pairs.jsonl.gz',input))
  assert.equal(sha(transfer),'4d52b9573568a72563da8c3750360361a3e82114427ff547e6d33cebd9619ddf')
  pending.set('next/records/transfer.bin',transfer)
}

// Only publish after all available archives have been validated. Preserve
// the gzip bytes using .bin to prevent automatic content decoding.
for(const [name,bytes] of pending){
  const file=new URL(name,output)
  await mkdir(new URL('.',file),{recursive:true})
  await writeFile(file,bytes)
}
console.log('Verified and staged '+pending.size+' result and archive files.')
