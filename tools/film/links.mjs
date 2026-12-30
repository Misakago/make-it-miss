// Rebuild the public index from the registered inputs and the complete audit.
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const base='https://make-it-miss.togetherconsider.workers.dev/'
const path='experiments/film-test/'
const {scenes}=JSON.parse(readFileSync(path+'manifest.json','utf8'))
const {revision,primary}=JSON.parse(readFileSync(path+'trial/summary.json','utf8'))
const rows=readFileSync(path+'trial/rows.jsonl','utf8').trim().split(/\r?\n/).map(line=>JSON.parse(line))
const order=['before','after','hand']
assert.deepEqual(rows.map(row=>row.id),scenes.map(scene=>scene.id))
assert.equal(rows.length,120)
for(const key of order)assert.equal(rows.filter(r=>r.scores[key].success).length,primary.stats[key].both)
const link=(n,key,r)=>{
  const score=r.scores[key]
  const label=score.success?'Caught':score.second?'Red missed':'Orange missed'
  return `[${label}](${base}?shot=${n}&rule=${key}&play=1)`
}
const names={line:'Straight',wave:'Wave',bend:'Arc',draw:'Drawing'}
const content=[
  '# Replay the film test',
  '',
  `Select any result to run that program on the registered start in your browser. The [filmed example](${base}?shot=film&play=1) is separate. Each link runs physics locally. You can pause, inspect the code or change a command. A modified run is a new experiment.`,
  '',
  `The [protocol and inputs](https://github.com/Misakago/make-it-miss/commit/${revision}) were public before scoring. All three programs faced the same pull, rising wall and reversal at ticks 95, 313 and 844. A command may arrive after the arm commits. **Caught** means both balls stayed in their cups during the final half-second. A miss includes a missed release window. The color identifies the failed step.`,
  '',
  `**Both caught** · Before ${primary.stats.before.both}/120 · Fitted ${primary.stats.after.both}/120 · Handwritten ${primary.stats.hand.both}/120`,
  '',
  'The shape column describes the blue path. White mirrors the Y motion on a straight rail. Speeds are initial peak settings, rounded here to 0.001 m/s. [Results and limitations](../tools/film-test/README.md) · [Full event log](../experiments/film-test/trial/rows.jsonl) · [Summary](../experiments/film-test/trial/summary.json)',
  '',
  '| ID | Shape | m/s | Before | Fitted | Handwritten |',
  '| ---: | --- | ---: | --- | --- | --- |',
  ...rows.map((r,i)=>{
    const {track,speed}=scenes[i].scenario
    assert.ok(names[track])
    return `| ${r.id} | ${names[track]} | ${speed.toFixed(3)} | ${order.map(k=>link(i+1,k,r)).join(' | ')} |`
  }),
  '',
  'Rebuild this page with ' + String.fromCharCode(96) + 'node tools/film/links.mjs' + String.fromCharCode(96) + '.',
  '',
].join('\n')
const target='docs/film-trials.md'
if(process.argv.includes('--check'))assert.equal(readFileSync(target,'utf8').replaceAll('\r\n','\n'),content)
else writeFileSync(target,content)
console.log(rows.length*order.length+' trial links '+(process.argv.includes('--check')?'verified':'written'))
