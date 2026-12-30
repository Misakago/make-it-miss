import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import registration from '../../five/registration.json'
import history from '../../five/history/index.json'
import type { Example, Meta } from '../../src/five/model'
import { readReplay } from '../../src/five/replay5/format'

const folder=new URL('../../public/five/examples/',import.meta.url)
const read=(file:string)=>readFileSync(new URL(file,folder))
const source=(file:string)=>readFileSync(new URL('../../five/'+file,import.meta.url))
const sha=(buf:Uint8Array)=>createHash('sha256').update(buf).digest('hex')
const manifest:Record<string,Example & {frames_sha256:string,bytes:number}>=JSON.parse(read('manifest.json').toString())
const frozen='f7a556eab5938ae54f502327ff82d0b56128ac714bdcae4a92761691d9ca0b32'
const cells=['letters','cube','pens','earbuds','shoves'].flatMap(task=>[task+'-standard',task+'-ood'])
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-9,`${a} differs from ${b}`)

test('the registered 4,050-byte program is shared by both evaluation protocols',()=>{
  const policy=source('policy.py')
  assert.equal(policy.length,4050)
  assert.equal(sha(policy),frozen)
  for(const plan of [registration.primary,registration.paired.main]){
    assert.equal(plan.policy_bytes,policy.length)
    assert.equal(plan.files['policy.py'],frozen)
    assert.deepEqual(plan.cells,cells)
    // The registered draw in freeze.py reserves all IDs below one million for development.
    assert.equal(sha(source('freeze.py')),plan.files['freeze.py'])
  }
})

test('the example manifest covers ten development cases and two historical controls',()=>{
  assert.equal(sha(read('manifest.json')),'9a8f3e6fc8ce9208413de7e1d977478372620a8331fa25781dbcbccb76bd29cc')
  const keys=[...cells,'once','rescan']
  assert.deepEqual(Object.keys(manifest).sort(),keys.sort())
  const names=keys.flatMap(key=>[key+'.r5z',...manifest[key].images.map(x=>x.file)])
  assert.deepEqual(readdirSync(folder).filter(f=>/\.(png|r5z)$/.test(f)).sort(),names.sort())
})

// Match isolated.py's <B7d encoding, including negative zero. Timestamps are separate.
function commandHash(actions:number[][]){
  const hash=createHash('sha256')
  const record=Buffer.alloc(57)
  for(const action of actions){
    assert.equal(action.length,9)
    assert.ok(action.every(Number.isFinite))
    assert.ok(action[1]===0||action[1]===1)
    record.writeUInt8(action[1])
    for(let i=0;i<7;i++)record.writeDoubleLE(action[i+2],1+8*i)
    hash.update(record)
  }
  return hash.digest('hex')
}

async function audit(key:string,policy:string){
  const entry=manifest[key], bytes=read(key+'.r5z')
  assert.equal(bytes.length,entry.bytes)
  // The production reader checks the archive digest, R5V1 magic, raw frame digest
  // and finite, strictly increasing float64 rows. No simulator or network is used.
  const replay=await readReplay(bytes,entry.sha256)
  const {header,duration,time}=replay
  const {result,task,views,actions,development}=header.meta as Meta & {task:string,result:{action_sha256:string}}
  assert.equal(header.frames_sha256,entry.frames_sha256)
  assert.equal(header.frames,entry.frames)
  assert.equal(header.timestep,.002)
  assert.equal(duration,entry.duration)
  for(let i=0;i<header.frames;i++)near(time(i),i/100)
  near(duration,result.seconds+registration.primary.settle_s)
  assert.equal(development,true)
  assert.equal(result.seed,1)
  assert.equal(result.policy_sha256,policy)
  assert.equal(task,result.task)
  assert.equal(task+(result.shifted?'-ood':'-standard'),policy===frozen?key:'shoves-ood')
  assert.equal(result.error,null)
  assert.equal(result.ok,key!=='once')
  assert.equal(actions.length,result.moves)
  assert.equal(commandHash(actions),result.action_sha256)
  let clock=0
  for(const action of actions){
    near(action[0],clock)
    assert.ok(action[7]>0)
    clock+=action[7]
  }
  near(clock,result.seconds)
  assert.equal(views[0],0)
  assert.equal(views.length,result.views)
  assert.equal(views.length,entry.images.length)
  for(const [i,img] of entry.images.entries()){
    if(i)assert.ok(views[i]>views[i-1])
    assert.ok(views[i]===result.seconds||actions.some(a=>a[0]===views[i]))
    assert.equal(img.file,key+'-'+i+'.png')
    const png=read(img.file)
    assert.equal(sha(png),img.sha256,img.file)
    assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
    assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20),png[24],png[25]],[1040,768,8,2])
  }
  return {result,views,actions,replay}
}

for(const key of cells)test(key+' ships the seed 1 development recording',async()=>{await audit(key,frozen)})

test('one image and rescan share the opening pixels, both pushes and all 32 initial moves',async()=>{
  const [old,updated]=history
  assert.deepEqual([old.source,updated.source],['01_once.py','02_rescan.py'])
  for(const version of [old,updated]){
    assert.equal(sha(source('history/'+version.source)),version.sha256)
    assert.notEqual(version.sha256,frozen)
  }
  const a=await audit('once',old.sha256), b=await audit('rescan',updated.sha256)
  assert.deepEqual(a.views,[0])
  assert.deepEqual(b.views,[0,12.1,18.46])
  assert.equal(manifest.once.images[0].sha256,manifest.rescan.images[0].sha256)
  assert.deepEqual(a.result.score.pushes,[['J',3.02,39.09,-3.24,.04],['A',5.79,44.95,-1.25,.04]])
  assert.deepEqual(a.result.score.pushes,b.result.score.pushes)
  assert.equal(a.actions.length,32)
  assert.equal(b.actions.length,50)
  assert.deepEqual(a.actions,b.actions.slice(0,32))
  assert.deepEqual([a.result.ok,b.result.ok],[false,true])
  // The full recorded poses also match until the first program stops moving.
  assert.deepEqual(a.replay.header.bodies,b.replay.header.bodies)
  const end=(1+Math.round(100*a.result.seconds))*a.replay.stride
  const prefix=(values:Float64Array)=>sha(new Uint8Array(values.buffer,values.byteOffset,end*8))
  assert.equal(prefix(a.replay.values),prefix(b.replay.values))
})
