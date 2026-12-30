import type {Policy} from '../contract'
import {parsePolicy} from '../policy/program'
import {preset} from './challenges'
import type {Experiment} from './experiment'

/** Only the new task list and environment come from the gallery. Keep the
 * caller's exact bindings, release conditions and control settings. */
export function dualTransfer(program:Policy):Experiment{
  const next=preset('trick','en')
  const policy=parsePolicy({...program,steps:next.policy.steps})
  return {scenario:next.scenario,policy}
}
