import type { Frame } from '../../../src/contract'
import { createSim } from '../../../src/sim'
import { Run } from '../../../src/lab/experiment'
import { initialScenario } from '../../../src/lab/track'
import { predictivePolicy } from '../../../src/policy'

const sim = await createSim()
try {
  const frames: Frame[] = []
  const result = new Run(sim, { policy: predictivePolicy, scenario: initialScenario() }).finish(frames)
  const event = (kind: string) => frames.flatMap(f => f.events).find(e => e.type === kind)?.t
  const release = event('release'), detach = event('detach'), rim = event('rim')
  if (release === undefined || detach === undefined || rim === undefined) throw new Error('Missing event')
  const ballZ = frames.find(f => f.t === release)?.observation?.ballZ
  console.log(JSON.stringify({ release, detach, rim, horizon: +(rim - release).toFixed(5), ballZ, result }))
} finally {
  sim.dispose()
}
