/** Paired MuJoCo trials. Takes the report from compare.ts, never trains a model. */
import { readFileSync } from 'node:fs'
import { challenge, Drive, type Scenario } from '../../../src/lab/track'
import { createSim } from '../../../src/sim'
import { predictorController, type Forecast } from './predict'
import { predictor, type freeze } from './train'

const frozen: ReturnType<typeof freeze> = JSON.parse(readFileSync(process.argv[2], 'utf8')).frozen
const sim = await createSim()
const scenarios: Scenario[] = []
for (const [k, track] of (['line', 'bend', 'wave'] as const).entries()) {
  for (let i = 0; i < 20; i++) {
    const scene = challenge(961702 + k * 100 + i, track)
    scene.stands = [[0, 0], [0, 0]]
    scenarios.push(scene)
  }
}

function episode(s: Scenario, predict: Forecast) {
  const drive = new Drive(s)
  let frame = sim.reset({
    seed: s.seed, start: drive.start(), steps: [{ ball: 'orange', cup: 'blue' }],
    height: 0.4, onBlocked: 'reroute', retries: 1, anchor: s.center,
  }, predictorController(predict))
  let release: number | undefined
  for (let i = 0; i < 1400 && !frame.result; i++) {
    frame = sim.step(drive.next())
    for (const event of frame.events) if (event.type === 'release') release = event.t
  }
  if (!frame.result) throw new Error('Missing terminal event at ' + s.seed)
  return { seed: s.seed, track: s.track, release, ...frame.result }
}

try {
  for (const [name, pair] of Object.entries(frozen)) {
    for (const stage of ['before', 'after'] as const) {
      const start = performance.now()
      const forecast = predictor(pair[stage])
      const rows = scenarios.map(s => episode(s, forecast))
      console.log(JSON.stringify({ name, stage, n: rows.length, caught: rows.filter(r => r.success).length,
        elapsedMs: Math.round(performance.now() - start), rows }))
    }
  }
} finally {
  sim.dispose()
}
