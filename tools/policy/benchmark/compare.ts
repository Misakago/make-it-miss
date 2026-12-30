/** Offline comparison. Supply a directory with previously captured responses. */
import { readFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { join } from 'node:path'
import { parsePolicy } from '../../../src/policy'
import { development, evaluation, horizon, modelRequest } from './data'
import { checkSplits, score } from './predict'
import { freeze, predictor, type ModelCall } from './train'

function load(name: string, prior?: ModelCall) {
  const record = JSON.parse(readFileSync(join(process.argv[2], name + '.json'), 'utf8'))
  if (JSON.stringify(record.payload) !== JSON.stringify(modelRequest(prior?.policy, name === 'retry'))) {
    throw new Error('Model examples differ from training examples')
  }
  if (prior && record.status === 422 && record.error?.includes('Unchanged repair') && record.wallMs > 0) {
    return record
  }
  if (record.source !== 'model' || !(record.wallMs > 0)) {
    throw new Error('Use an uncached response with a measured duration')
  }
  record.policy = parsePolicy(record.policy, prior?.policy)
  return record
}

const first: ModelCall = load('calibration')
const attempts = [load('correction', first)]
if (!attempts[0].policy) attempts.push(load('retry', first))
const patch = { policy: attempts.at(-1).policy, wallMs: attempts.reduce((sum, r) => sum + r.wallMs, 0) }
const replay = process.argv[3] ? JSON.parse(readFileSync(process.argv[3], 'utf8')).frozen.mlpBudget : null
const frozen = freeze(first, patch, replay ? [replay.calibrationFit.fits, replay.correctionFit.fits] : undefined)
const test = evaluation()
checkSplits(...Object.values(development()), ...Object.values(test))
const started = performance.now()
const metrics = Object.fromEntries(Object.entries(frozen).map(([name, fit]) => [
  name, Object.fromEntries(Object.entries(test).map(([group, rows]) => [
    group, { before: score(predictor(fit.before), rows), after: score(predictor(fit.after), rows) },
  ])),
]))
console.log(JSON.stringify({
  node: process.version, cpu: cpus()[0]?.model, platform: process.platform,
  horizon, replayedFitCounts: Boolean(replay), updateStatuses: attempts.map(r => r.status),
  frozen, metrics, scoringMs: performance.now() - started,
}, null, 2))
