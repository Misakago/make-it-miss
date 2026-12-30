import type { MissionStep } from '../contract'
import { parsePolicy } from './program'
import learning from '../../experiments/learning.json'

/** A constant-acceleration extrapolator for the swing, using the planned
 * hand speed and position. Vertical drops keep the archived prediction. */
export function practicePolicy(steps:MissionStep[]=[{ball:'red',cup:'white',motion:'toss'}]){
  const drop=learning.repair.policy
  return parsePolicy({
    ...drop,steps,
    let:{
      h:drop.let.h,
      line:'swing ? max(0.20,anchorY) : anchorY',
      vz0:'1.12',
      flight:'(vz0 + sqrt(vz0 * vz0 + 2 * g * (0.36 - rim))) / g',
      t:'swing ? swing + delay + flight : '+drop.let.t,
      x:drop.let.x,
      y:drop.let.y,
      miss:'swing ? abs(line - y) : '+drop.let.miss,
    },
    aim:['anchorX','line'],
    release:'miss <= 0.01 && (!swing || abs(ay) < 1.7)',
  })
}


/** Only the published baseline can be rewritten. Leave custom guards intact. */
export function isPractice(p:ReturnType<typeof parsePolicy>){
  return JSON.stringify(parsePolicy(p))===JSON.stringify(practicePolicy(p.steps))
}
