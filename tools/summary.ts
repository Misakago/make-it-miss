// Vite reads the archives at build time. The UI gets historical counts and
// pass/fail labels. The worker never receives the report or future observations.
import singleArchive from '../experiments/transfer/trial/summary.json' with {type:'json'}
import pairArchive from '../experiments/holdout/summary.json' with {type:'json'}
import dropArchive from '../experiments/paired/results.json' with {type:'json'}
import replayArchive from '../experiments/replay-transfer/summary.json' with {type:'json'}

import {readFileSync} from 'node:fs'
import start from '../experiments/film-test/manifest.json' with {type:'json'}
import results from '../experiments/film-test/trial/summary.json' with {type:'json'}

type Rule='before'|'after'|'hand'
interface Row{id:string;scores:Record<Rule,{success:boolean}>}
const tested:Row[]=readFileSync(new URL('../experiments/film-test/trial/rows.jsonl',import.meta.url),'utf8').trim().split(/\r?\n/).map(line=>JSON.parse(line))
const n=start.scenes.length
if(n!==120||tested.length!==n||tested.some((row,i)=>row.id!==start.scenes[i].id))throw Error('Invalid trial order')
const casesFor=(rule:Rule)=>{
  const flags=tested.map(row=>row.scores[rule].success)
  if(!flags.every(v=>typeof v==='boolean')||flags.filter(Boolean).length!==results.primary.stats[rule].both)throw Error('Invalid trial count')
  return flags
}
const catches={before:casesFor('before'),after:casesFor('after'),hand:casesFor('hand')}
const film={
  n,catches,
  before:catches.before.filter(Boolean).length,
  after:catches.after.filter(Boolean).length,
  hand:catches.hand.filter(Boolean).length,
  gains:catches.after.filter((v,i)=>v&&!catches.before[i]).length,
  losses:catches.before.filter((v,i)=>v&&!catches.after[i]).length,
}

const {primary:single}=singleArchive
const {primary,groups}=pairArchive
const {summary}=dropArchive
const {primary:replay,groups:repeat}=replayArchive

function timing(label:string,key:keyof typeof single.stats){
  const row=single.stats[key]
  return [label,row.caught,row.meanRimMm] as const
}
function pair(label:string,key:keyof typeof primary){
  return [label,primary[key].both,groups.stress[key].both] as const
}
const labels:Record<string,string>={line:'Straight',wave:'Wave',bend:'Arc',barrier:'Wall',reverse:'Reverse'}
const total=summary.find(r=>r.group==='total')!
export const report={
  film,
  throws:[timing('Original rule','before'),timing('Fitted rule','after'),timing('Handwritten','hand')],
  both:[pair('Fixed time','clock'),pair('Constant velocity','velocity'),pair('Constant acceleration','quadratic'),pair('Trick shot','trick')],
  repeat:{before:replay.stats.before.both,after:replay.stats.after.both,n:replay.n,
    stress:repeat.stress.stats.after.both,m:repeat.stress.n},
  totals:[['Fixed time',total.fixed],['Current cup',total.current],['AI patch',total.patched]] as const,
  rows:summary.filter(r=>r.group!=='total').map(r=>[labels[r.group],r.fixed,r.current,r.patched] as const),
}
