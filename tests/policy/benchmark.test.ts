import assert from 'node:assert/strict'
import { test } from 'node:test'
import { classicPolicy, policyMessages, predictivePolicy } from '../../src/policy'
import { development, modelRequest, nominal } from '../../tools/policy/benchmark/data'
import {
  checkSplits, codeForecast, networkForecast, parameterCount, predictorController, score, trainNetwork, trainRidge,
} from '../../tools/policy/benchmark/predict'
import { freeze } from '../../tools/policy/benchmark/train'

test('both methods get the same displacement examples, separated from validation', () => {
  const { calibration, corrections, v0, v1 } = development()
  checkSplits(calibration, corrections, v0, v1)
  assert.throws(() => checkSplits(calibration, calibration), /Duplicate/)
  const initial = modelRequest()
  const patch = modelRequest(classicPolicy)
  assert.equal(initial.task, patch.task)
  assert.doesNotThrow(() => policyMessages(patch))
  const values = JSON.parse(initial.task.slice(initial.task.lastIndexOf('[[')))
  for (const [i, row] of calibration.entries()) {
    const { obs, target } = row
    assert.deepEqual(values[i], [obs.vx, obs.vy, obs.ax, obs.ay,
      +(target[0] - obs.cupX).toFixed(6), +(target[1] - obs.cupY).toFixed(6)])
  }
})

test('deterministic MLP learns acceleration from corrections and transfers under translation', () => {
  const { calibration, corrections, v0, v1 } = development()
  const first = trainNetwork(calibration, 833)
  assert.equal(first.weights.length, parameterCount)
  assert.deepEqual(first, trainNetwork(calibration, 833))
  const patch = trainNetwork([...calibration, ...corrections], 953, first.weights)
  const initial = networkForecast(first.weights)
  const updated = networkForecast(patch.weights)
  assert.ok(score(initial, v0).rmseMm < 5)
  assert.ok(score(updated, v1).rmseMm < score(initial, v1).rmseMm)
  const at = { ...nominal(), vy: 0.4 }
  const from = updated(at), to = updated({ ...at, cupY: 0.1 })
  assert.ok(Math.abs(from[1] + 0.1 - to[1]) < 1e-10)
  const linear = networkForecast(trainRidge([...calibration, ...corrections]))
  assert.ok(score(linear, v1).rmseMm < 0.01)
})

test('one release gate and validation criterion for code and learned weights', () => {
  const common = { model: 'fixture', wallMs: 100, elapsedMs: 90, attempts: 1, source: 'model' as const }
  const frozen = freeze({ ...common, policy: classicPolicy }, { ...common, policy: predictivePolicy }, [2, 2])
  assert.equal(frozen.code.accepted, true)
  assert.equal(frozen.mlpBudget.correctionFit.fits, 2)
  const gate = predictorController(codeForecast(predictivePolicy))
  assert.equal(gate(nominal()).release, true)
  assert.equal(gate({ ...nominal(), blocked: true }).release, false)
  assert.equal(gate({ ...nominal(), cupX: 0.5 }).release, false)
})
