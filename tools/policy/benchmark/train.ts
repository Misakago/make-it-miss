import type { Policy } from '../../../src/contract'
import { development } from './data'
import { codeForecast, networkForecast, score, trainNetwork, trainRidge, type Sample } from './predict'

export type ModelCall = {
  policy: Policy
  model: string
  wallMs: number
  elapsedMs: number
  attempts: number
  source: 'model' | 'cache'
}

type Snapshot = { code: Policy } | { weights: number[] }
export const predictor = (snapshot: Snapshot) =>
  'code' in snapshot ? codeForecast(snapshot.code) : networkForecast(snapshot.weights)

interface Budget {
  maxFits: number
  ms: number
}

function trainRound(
  train: Sample[], validation: Sample[], budget: Budget, seed: number, initial?: number[],
) {
  const start = performance.now()
  let best = Infinity, bestSeed = 0, weights: number[] = []
  let maxFitMs = 0, fits = 0, epochs = 0
  while (fits < budget.maxFits) {
    const tick = performance.now()
    if (fits > 0 && tick - start + 1.5 * maxFitMs > budget.ms) break
    const current = seed + fits
    const candidate = trainNetwork(train, current, fits === 0 ? initial : undefined)
    const error = score(networkForecast(candidate.weights), validation).rmseMm
    if (error < best) {
      weights = candidate.weights
      best = error
      bestSeed = current
    }
    epochs += candidate.epochs
    fits++
    maxFitMs = Math.max(maxFitMs, performance.now() - tick)
  }
  const ms = performance.now() - start
  return { weights, bestSeed, fits, epochs, ms, overBudget: ms > budget.ms }
}

function select(before: Snapshot, candidate: Snapshot, validation: Sample[]) {
  const start = performance.now()
  const v0 = score(predictor(before), validation)
  const v1 = score(predictor(candidate), validation)
  const accepted = v1.rmseMm < v0.rmseMm
  const ms = performance.now() - start
  return { before, candidate, after: accepted ? candidate : before, accepted, v0, v1, selectionMs: ms }
}

export function freeze(first: ModelCall, patch: { policy?: Policy; wallMs: number }, fixedFits?: [number, number]) {
  const { calibration, corrections, v0, v1 } = development()
  const train = [...calibration, ...corrections], validation = [...v0, ...v1]
  const initialCheck = performance.now()
  score(codeForecast(first.policy), v0)
  const initialCheckMs = performance.now() - initialCheck
  const code = select({ code: first.policy }, { code: patch.policy ?? first.policy }, validation)
  const ridgeStart = performance.now()
  const base = trainRidge(calibration)
  score(networkForecast(base), v0)
  const ridgeMs = performance.now() - ridgeStart
  const updateStart = performance.now()
  const ridge = select({ weights: base }, { weights: trainRidge(train) }, validation)
  const updateMs = performance.now() - updateStart

  function fitPair(maxFits: [number, number], matchWall: boolean) {
    const initial = trainRound(calibration, v0, {
      maxFits: maxFits[0], ms: matchWall ? first.wallMs : Infinity,
    }, 833)
    const updated = trainRound(train, validation, {
      maxFits: maxFits[1], ms: matchWall ? patch.wallMs : Infinity,
    }, 953, initial.weights)
    const result = select({ weights: initial.weights }, { weights: updated.weights }, validation)
    const { weights: _, ...calibrationFit } = initial
    const { weights: __, ...correctionFit } = updated
    return { ...result, calibrationFit, correctionFit }
  }

  // Equal data: one fit, then warm-start on the combined data.
  // Equal upper bound on wall time: try up to 32 candidates within each call's
  // measured duration. On replay rerun exactly the historical number of fits.
  const mlp = fitPair([1, 1], false)
  const mlpBudget = fitPair(fixedFits ?? [32, 32], !fixedFits)
  return {
    code: { ...code, proposedChange: Boolean(patch.policy),
      initialMs: first.wallMs + initialCheckMs, patchMs: patch.wallMs + code.selectionMs },
    ridge: { ...ridge, initialMs: ridgeMs, patchMs: updateMs },
    mlp,
    mlpBudget,
  }
}
