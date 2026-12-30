import type { MissionStep,Policy } from '../contract'
import { parsePolicy } from './program'
import learning from '../../experiments/learning.json'

/**
 * Compose the saved drop policy with a local throw. The initial speed and
 * height are estimates calibrated by watching the simulated arm throw at
 * a stationary target. The only input from the moving cup is current state.
 * For the shuttle, v² - a(y-y0) = A² w². Estimate w² from the measurements,
 * then use the first four derivatives to forecast a longer time horizon.
 */
export function tossPolicy(steps:MissionStep[],options:Partial<Pick<Policy,'height'|'onBlocked'|'retries'>>={}):Policy {
  const drop=learning.repair.policy
  return parsePolicy({
    ...drop,...options,steps,
    let:{
      h:drop.let.h,
      line:'swing ? max(0.20,anchorY) : anchorY',
      vz0:'1.21',
      flight:'(vz0 + sqrt(vz0 * vz0 + 2 * g * (0.353 - rim))) / g',
      t:'swing ? swing + delay + flight : '+drop.let.t,
      w2:'(vy * vy - ay * (cupY - anchorY)) / (0.295 * 0.295)',
      drift:'w2 * t * t * t * (vy / 6 + ay * t / 24)',
      x:drop.let.x,
      y:drop.let.y+' - (swing ? drift : 0)',
      miss:'swing ? abs(line - y) : '+drop.let.miss,
    },
    aim:['anchorX','line'],
    release:'miss <= 0.01 && (!swing || abs(ay) < 1.7)',
  })
}
