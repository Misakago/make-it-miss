import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import learning from '../../experiments/learning.json'
import manifest from '../../experiments/paired/manifest.json'
import archive from '../../experiments/paired/results.json'
import { challenge, rng, type Track } from '../../src/lab/track'
import { parsePolicy } from '../../src/policy/program'
import { proveDemo } from '../../tools/sim/proof'

test('real finger separation, clear air, a retained catch and a second local repair', async () => {
  const p=await proveDemo()
  const timings=(s:typeof p.starter)=>[s.open,s.detach,s.rim,s.end].map(t=>Math.round(t*1000))
  assert.deepEqual(timings(p.starter),[3230,3233,3469,3860])
  assert.deepEqual(timings(p.archived),[2980,2983,3219,3760])
  assert.deepEqual(timings(p.bump),[2820,2823,3149,3540])
  assert.deepEqual(timings(p.local),[2940,2943,3179,3720])
  const shots=[p.starter,p.archived,p.bump,p.local]
  assert.deepEqual(shots.map(s=>s.retained),[false,true,false,true])
  assert.deepEqual(shots.map(s=>Math.round(s.errorMm*10)),[1086,138,1129,155])
  assert.ok(p.archived.centerMm > 127 && p.archived.gapMm > 25)
  assert.equal(p.passed,6)
  assert.equal(p.total,6)
})

test('the paired archive has 240 distinct, reproducible inputs and correctly summed outcomes', () => {
  // This is a data-integrity check. tools/evaluate.ts performs the full 720 rollouts.
  const policies=[parsePolicy(learning.request.previous),parsePolicy(learning.repair.policy)]
  const hash=createHash('sha256').update(JSON.stringify(policies)).digest('hex')
  assert.equal(hash,manifest.version)
  assert.equal(hash,archive.version)
  assert.equal(manifest.cases.length,240)
  assert.equal(archive.records.length,240)
  assert.equal(new Set(archive.records.map(r=>r.seed)).size,240)
  for (const [i,{group,scene}] of manifest.cases.entries()) {
    const row=archive.records[i]
    assert.equal(row.group,group)
    assert.equal(row.seed,scene.seed)
    const k=Math.floor(i/48)
    assert.equal(group,manifest.groups[k])
    const seed=manifest.seedBase+1000*k+i%48
    const expected=challenge(seed,k<3 ? group as Track : 'line')
    const r=rng(seed+0x400000)
    if (group==='barrier') expected.events=[{kind:'barrier',tick:65+Math.floor(80*r()),up:true}]
    if (group==='reverse') expected.events=[{kind:'reverse',tick:220+Math.floor(180*r())}]
    assert.deepEqual(JSON.parse(JSON.stringify(expected)),scene)
    assert.equal(row.fixed.release,manifest.fixedRelease)
  }
  const totals = [...manifest.groups,'total'].map(group=>{
    const rows=archive.records.filter(r=>group==='total' || r.group===group)
    const count=(key:'fixed'|'current'|'patched')=>rows.filter(r=>r[key].caught).length
    return {group,n:rows.length,fixed:count('fixed'),current:count('current'),patched:count('patched')}
  })
  assert.deepEqual(totals,archive.summary)
  assert.deepEqual(totals.at(-1),{group:'total',n:240,fixed:34,current:30,patched:233})
})
