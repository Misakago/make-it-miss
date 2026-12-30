import type { Experiment } from './experiment'
import { initialScenario } from './track'
import { tossPolicy } from '../policy/toss'

export type Chapter = 0|1|2

/** Keep everything except the timing of the visitor's direction command fixed. */
export function lesson(index:Chapter):Experiment{
  const scene=initialScenario()
  scene.twin=true
  scene.track='wave'
  scene.phase=4.86
  scene.speed=.65
  if(index!==0)scene.events.push({kind:'reverse',tick:index===1?209:143})
  return {scenario:scene,policy:tossPolicy([{ball:'red',cup:'white',motion:'toss'}])}
}
