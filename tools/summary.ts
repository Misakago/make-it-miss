// Vite consumes the archives at build time. Only aggregate measurements
// enter the UI. No trial inputs or future observations enter the controller.
import singleArchive from '../experiments/transfer/trial/summary.json' with {type:'json'}
import pairArchive from '../experiments/holdout/summary.json' with {type:'json'}
import dropArchive from '../experiments/paired/results.json' with {type:'json'}
import replayArchive from '../experiments/replay-transfer/summary.json' with {type:'json'}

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
  throws:[timing('Original rule','before'),timing('Fitted rule','after'),timing('Handwritten','hand')],
  both:[pair('Fixed time','clock'),pair('Constant velocity','velocity'),pair('Constant acceleration','quadratic'),pair('Trick shot','trick')],
  repeat:{before:replay.stats.before.both,after:replay.stats.after.both,n:replay.n,
    stress:repeat.stress.stats.after.both,m:repeat.stress.n},
  totals:[['Fixed time',total.fixed],['Current cup',total.current],['AI patch',total.patched]] as const,
  rows:summary.filter(r=>r.group!=='total').map(r=>[labels[r.group],r.fixed,r.current,r.patched] as const),
}
