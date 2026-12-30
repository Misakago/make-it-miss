import { GEOMETRY, type Observation, type Policy, type Vec2 } from '../../../src/contract'
import { challenge, Drive, type Track } from '../../../src/lab/track'
import type { PolicyRequest } from '../../../src/policy'
import { checkSplits, codeForecast, random, type Sample } from './predict'

// One release at 3.000 s crossed the rim at 3.23934 s in the nominal .4 m simulation.
// Below we replay independent cup kinematics over this fixed interval. These are
// position labels, not outcomes of additional MuJoCo episodes.
export const horizon = 0.23934
const fixed: Observation = {
  cupX: 0.46, cupY: 0, vx: 0, vy: 0, ax: 0, ay: 0,
  ballX: 0.46, ballY: 0, ballZ: 0.40055, ballVx: 0, ballVy: 0, ballVz: 0,
  anchorX: 0.46, anchorY: 0, g: 9.81, rim: GEOMETRY.rim, clearance: GEOMETRY.clearance,
  delay: 0.003, ready: true, blocked: false, elapsed: 3, attempt: 0, step: 0,
}
export const nominal = () => ({ ...fixed })
const round = (x: number) => +x.toFixed(6)
type Motion = [vx: number, vy: number, ax: number, ay: number, jx?: number, jy?: number]

function sample(id: string, [vx, vy, ax, ay, jx = 0, jy = 0]: Motion): Sample {
  const displacement = (v: number, a: number, j: number) =>
    round(v * horizon + a * horizon ** 2 / 2 + j * horizon ** 3 / 6)
  const obs = { ...fixed, vx, vy, ax, ay }
  const x = fixed.cupX + displacement(vx, ax, jx)
  const y = fixed.cupY + displacement(vy, ay, jy)
  if (x < GEOMETRY.xMin || x > GEOMETRY.xMax || y < GEOMETRY.yMin || y > GEOMETRY.yMax) {
    throw new Error('Cup outside lane')
  }
  return { id, obs, target: [x, y] }
}

function group(label: string, rows: Motion[]) {
  return rows.map((row, i) => sample(label + '/' + i, row))
}

export type Regime = 'linear' | 'accelerated' | 'changing'
function draw(label: string, regime: Regime, seed: number, n: number) {
  const rand = random(seed)
  const signed = (max: number) => round((2 * rand() - 1) * max)
  const rows: Motion[] = []
  for (let i = 0; i < n; i++) {
    const vx = signed(0.085)
    const vy = round((rand() < 0.5 ? 1 : -1) * (0.24 + rand() * 0.33))
    const ax = regime === 'linear' ? 0 : signed(0.65)
    const ay = regime === 'linear' ? 0 : signed(1.9)
    const jx = regime === 'changing' ? signed(2) : 0
    const jy = regime === 'changing' ? signed(6) : 0
    rows.push([vx, vy, ax, ay, jx, jy])
  }
  return group(label + '/' + regime, rows)
}

export function development() {
  const calibration = group('calibration', [
    [0.03, 0.50, 0, 0], [-0.07, 0.35, 0, 0],
    [0.06, -0.45, 0, 0], [-0.04, -0.55, 0, 0],
  ])
  const corrections = group('correction', [
    [0.06, 0.38, -0.4, 1.6], [-0.07, -0.48, 0.6, 1.7],
    [-0.03, 0.31, -0.5, -1.9], [0.04, -0.43, 0.3, -1.8],
  ])
  const v0 = draw('validation', 'linear', 84495, 32)
  const v1 = draw('validation', 'accelerated', 91263, 32)
  checkSplits(calibration, corrections, v0, v1)
  return { calibration, corrections, v0, v1 }
}

/** Blind transfer to the app's actual cup drive, including its discrete backward
 * differences. Interpolation is confined to the label generator. */
function driveSamples(track: Track, first: number): Sample[] {
  return Array.from({ length: 128 }, (_, i) => {
    const seed = first + i
    const drive = new Drive(challenge(seed, track))
    let at = drive.next()
    for (let j = 1; j < 300; j++) at = drive.next()
    const [cupX, cupY] = at.cup, [vx, vy] = at.velocity, [ax, ay] = at.acceleration
    const obs = { ...fixed, cupX, cupY, vx, vy, ax, ay }
    const ticks = horizon * 100
    for (let j = 0; j < Math.floor(ticks); j++) at = drive.next()
    const end = drive.next().cup
    const target = at.cup.map((p, k) => p + (end[k] - p) * (ticks % 1)) as Vec2
    return { id: 'drive/' + track + '/' + seed, obs, target }
  })
}

/** Called by the runner only after selecting and freezing every candidate. */
export function evaluation() {
  return {
    linear: draw('evaluation', 'linear', 3176539, 256),
    accelerated: draw('evaluation', 'accelerated', 966313, 256),
    changing: draw('evaluation', 'changing', 2233165, 256),
    driveLine: driveSamples('line', 248131),
    driveBend: driveSamples('bend', 638112),
    driveWave: driveSamples('wave', 706912),
  }
}

function observations(samples: Sample[]) {
  return samples.map(({ obs: o, target }) => [
    o.vx, o.vy, o.ax, o.ay, round(target[0] - o.cupX), round(target[1] - o.cupY),
  ])
}

/** The same four numeric rows as the MLP, including target rounding. */
export function modelRequest(previous?: Policy, residuals = false): PolicyRequest {
  const { calibration, corrections } = development()
  const task = 'Drop orange into moving blue from 0.4 m. Use no state. Estimate the cup center at rim crossing in let.x and let.y. ' +
    'At this fixed height, calibrate displacement using current velocity and acceleration only. Each row in SI units is ' +
    '[vx,vy,ax,ay,actual cup dx,actual cup dy] since the open command. Calibration: ' + JSON.stringify(observations(calibration))
  if (!previous) return { task }
  if (residuals) {
    // One follow-up if the first correction was rejected. No new labels.
    const predict = codeForecast(previous)
    return { task, previous, failure: {
      reason: 'The previous proposal did not change. Reduce systematic displacement error in the four accelerated rows below. Fit a revised time horizon from measured displacement. Keep both velocity and acceleration terms.',
      rows: observations(corrections),
      predictionMinusTargetMetres: corrections.map(s =>
        predict(s.obs).map((value, axis) => round(value - s.target[axis]))),
    } }
  }
  return { task, previous, failure: {
    reason: 'Check prediction errors on four new accelerated paths. Improve x,y without losing constant-speed accuracy.',
    rows: observations(corrections),
  } }
}
