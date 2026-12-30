import type { Policy } from '../contract'
import { parsePolicy } from '../policy/program'

/** Latch the first eligible toss request. A register written at T becomes
 * visible at T+1. The normal ready / blocked guard still applies at T+ticks. */
export function waitAfterTrigger(policy: Policy, ticks = 14): Policy {
  if (!Number.isSafeInteger(ticks) || ticks < 0) throw new RangeError('Expected a nonnegative integer tick count')
  const p = parsePolicy(policy)
  if (!ticks || !p.steps.some(step => step.motion === 'toss')) return p
  if (Object.hasOwn(p.state ?? {}, 'waitTicks') || Object.hasOwn(p.let, 'waitTicks')) {
    throw new Error('waitTicks is already in use')
  }
  return parsePolicy({
    ...p,
    state: {
      ...p.state,
      waitTicks: `waitTicks ? min(${ticks}, waitTicks + 1) : (swing && ready && !blocked && (${p.release}) ? 1 : 0)`,
    },
    release: `swing ? waitTicks >= ${ticks} : (${p.release})`,
  })
}
