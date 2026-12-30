import type { Controller, Observation, Policy, Vec2 } from '../../../src/contract'
import { compilePolicy } from '../../../src/policy'

/** Labels are deliberately outside the argument to Forecast. All quantities in SI. */
export type Forecast = (now: Observation) => Vec2
export type Sample = { id: string; obs: Observation; target: Vec2 }

/** Extract only the estimated cup center. Ignore the model's own gate and aim in this comparison. */
export function codeForecast(program: Policy): Forecast {
  if (program.state && Object.keys(program.state).length) {
    throw new Error('The prediction comparison requires a one-observation controller')
  }
  const decide = compilePolicy(program)
  return obs => {
    const { x, y } = decide(obs).vars ?? {}
    if (typeof x !== 'number' || typeof y !== 'number') throw new Error('Missing numeric x,y estimates')
    return [x, y]
  }
}

/** Common downstream control, also usable in the MuJoCo evaluator. */
export function predictorController(forecast: Forecast, tolerance = 0.01): Controller {
  return obs => {
    if (!obs.ready || obs.blocked) return { aim: [obs.anchorX, obs.anchorY], release: false }
    const [x, y] = forecast(obs)
    const miss = Math.hypot(x - obs.ballX, y - obs.ballY)
    return {
      aim: [obs.anchorX, obs.anchorY],
      release: miss <= tolerance,
      vars: { x, y, miss },
    }
  }
}

export function checkSplits(...groups: Sample[][]) {
  const ids = new Set<string>()
  const examples = new Set<string>()
  for (const group of groups) {
    if (!group.length) throw new Error('Empty sample split')
    for (const { id, obs, target } of group) {
      const key = JSON.stringify([obs.vx, obs.vy, obs.ax, obs.ay])
      if (ids.has(id) || examples.has(key)) throw new Error('Duplicate example ' + id)
      if (![obs.vx, obs.vy, obs.ax, obs.ay, ...target].every(Number.isFinite)) throw new Error('Invalid sample')
      ids.add(id)
      examples.add(key)
    }
  }
}

export function score(predict: Forecast, samples: Sample[]) {
  if (!samples.length) throw new Error('Empty scoring split')
  const errors = samples.map(({ obs, target }) => {
    const [x, y] = predict(obs)
    const error = 1000 * Math.hypot(x - target[0], y - target[1])
    if (!Number.isFinite(error)) throw new Error('Invalid prediction')
    return error
  }).sort((a,b) => a - b)
  const n = errors.length
  return {
    n,
    meanMm: errors.reduce((s,e) => s + e, 0) / n,
    rmseMm: Math.sqrt(errors.reduce((s,e) => s + e * e, 0) / n),
    p95Mm: errors[Math.ceil(0.95 * n) - 1],
    within10mm: errors.filter(e => e <= 10).length,
  }
}

export function random(seed: number) {
  let s = seed >>> 0
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296)
}

// Train on relative displacement. Translation equivariance is shared with the
// analytic baseline. These normalizers are fixed in advance, never fit on test.
export const outputScale = 0.1
const features = (o: Observation) => [o.vx / 0.12, o.vy / 0.6, o.ax / 0.8, o.ay / 2]
const labels = ({ obs, target }: Sample) => [
  (target[0] - obs.cupX) / outputScale, (target[1] - obs.cupY) / outputScale,
]

const inputs = 4, hidden = 8, outputs = 2
const hBase = inputs * outputs
const oBase = hBase + inputs * hidden
export const parameterCount = oBase + hidden * outputs
type Vector = Float64Array

/** Four-input, eight-tanh, two-output MLP with a linear skip. No bias so a sign
 * reversal of all four inputs reverses displacement and a stopped cup stays put. */
function forward(w: Vector, x: number[], h: Vector, y: Vector) {
  for (let j = 0; j < hidden; j++) {
    let z = 0
    for (let i = 0; i < inputs; i++) z += w[hBase + j * inputs + i] * x[i]
    h[j] = Math.tanh(z)
  }
  for (let k = 0; k < outputs; k++) {
    let z = 0
    for (let i = 0; i < inputs; i++) z += w[k * inputs + i] * x[i]
    for (let j = 0; j < hidden; j++) z += w[oBase + k * hidden + j] * h[j]
    y[k] = z
  }
}

export function networkForecast(weights: readonly number[]): Forecast {
  if (weights.length !== parameterCount || !weights.every(Number.isFinite)) throw new Error('Invalid weights')
  const w = Float64Array.from(weights)
  const h = new Float64Array(hidden), y = new Float64Array(outputs)
  return obs => {
    forward(w, features(obs), h, y)
    return [obs.cupX + outputScale * y[0], obs.cupY + outputScale * y[1]]
  }
}

export function trainNetwork(samples: Sample[], seed: number, initial?: readonly number[]) {
  if (!samples.length) throw new Error('No training examples')
  const rows = samples.map(s => ({ x: features(s.obs), target: labels(s) }))
  const rand = random(seed)
  const w = new Float64Array(parameterCount)
  if (initial) {
    if (initial.length !== parameterCount || !initial.every(Number.isFinite)) throw new Error('Invalid weights')
    w.set(initial)
  } else {
    // No response to a previously unobserved feature until it receives a gradient.
    for (let j = 0; j < hidden; j++) {
      for (let i = 0; i < inputs; i++) {
        if (rows.some(r => r.x[i] !== 0)) w[hBase + j * inputs + i] = (rand() - 0.5) * 0.5
      }
    }
  }
  const grad = new Float64Array(w.length), m = new Float64Array(w.length), v = new Float64Array(w.length)
  const h = new Float64Array(hidden), y = new Float64Array(outputs)
  let epochs = 0
  for (let epoch = 1; epoch <= 1500; epoch++) {
    let loss = 0
    grad.fill(0)
    for (const { x, target } of rows) {
      forward(w, x, h, y)
      for (let k = 0; k < outputs; k++) {
        const error = y[k] - target[k]
        loss += error * error
        const dy = error / rows.length
        for (let i = 0; i < inputs; i++) grad[k * inputs + i] += dy * x[i]
        for (let j = 0; j < hidden; j++) {
          const index = oBase + k * hidden + j
          grad[index] += dy * h[j]
          const dz = dy * w[index] * (1 - h[j] * h[j])
          for (let i = 0; i < inputs; i++) grad[hBase + j * inputs + i] += dz * x[i]
        }
      }
    }
    // Fixed 0.05 mm training RMSE target, independent of validation and test scores.
    if (outputScale * Math.sqrt(loss / rows.length) < 0.00005) break
    const alpha = 0.015 * Math.sqrt(1 - 0.999 ** epoch) / (1 - 0.9 ** epoch)
    for (let i = 0; i < w.length; i++) {
      const g = grad[i]
      m[i] = 0.9 * m[i] + 0.1 * g
      v[i] = 0.999 * v[i] + 0.001 * g * g
      w[i] -= alpha * m[i] / (Math.sqrt(v[i]) + 1e-8)
    }
    epochs++
  }
  return { weights: Array.from(w), epochs }
}

/** Strong low-data reference. Fit the same skip layer by ridge regression. */
export function trainRidge(samples: Sample[]) {
  if (!samples.length) throw new Error('No training examples')
  const a = Array.from({ length: inputs }, () => new Float64Array(inputs + outputs))
  for (let i = 0; i < inputs; i++) a[i][i] = 1e-6
  for (const sample of samples) {
    const x = features(sample.obs), row = [...x, ...labels(sample)]
    for (let i = 0; i < inputs; i++) {
      for (let j = 0; j < row.length; j++) a[i][j] += x[i] * row[j]
    }
  }
  // Four-variable positive definite normal equations with two right-hand sides.
  for (let i = 0; i < inputs; i++) {
    const pivot = a[i][i]
    for (let c = i; c < inputs + outputs; c++) a[i][c] /= pivot
    for (let j = 0; j < inputs; j++) {
      if (j === i) continue
      const ratio = a[j][i]
      for (let c = i; c < inputs + outputs; c++) a[j][c] -= ratio * a[i][c]
    }
  }
  const w = new Float64Array(parameterCount)
  for (let k = 0; k < outputs; k++) {
    for (let i = 0; i < inputs; i++) w[k * inputs + i] = a[i][inputs + k]
  }
  return Array.from(w)
}
