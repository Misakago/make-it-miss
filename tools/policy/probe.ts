import { GEOMETRY, type Observation, type Policy } from '../../src/contract'
import { compilePolicy, type PolicyCase } from '../../src/policy'

export function mismatches(example: PolicyCase, program: Policy): string[] {
  const expected = example.expected
  if (!expected) return ['expected unsupported']
  const wrong: string[] = []
  if (JSON.stringify(program.steps) !== JSON.stringify(expected.steps)) wrong.push('steps')
  for (const key of ['height', 'onBlocked', 'retries'] as const) {
    if (expected[key] !== undefined && program[key] !== expected[key]) wrong.push(key)
  }
  return wrong
}

/** Synthetic constant-velocity model for testing timing logic. No simulated robot or contact. */
export function hoverProbe(program: Policy, step: number, direction: -1 | 0 | 1) {
  const act = compilePolicy(program)
  const blue = program.steps[step].cup === 'blue'
  const [anchorX, anchorY] = blue ? GEOMETRY.blue : GEOMETRY.white
  const vx = 0.061 * direction, vy = 0.41 * direction
  const ballZ = program.height ?? 0.4, delay = 0.003, rim = 0.12, g = 9.81
  const horizon = delay + Math.sqrt(2 * (ballZ - rim) / g)
  for (let i = 0; i <= 160; i++) {
    const t = i * 0.01 - 0.8
    const obs: Observation = {
      cupX: anchorX + t * vx, cupY: anchorY + t * vy, vx, vy, ax: 0, ay: 0,
      anchorX, anchorY, ballX: anchorX, ballY: anchorY, ballZ,
      ballVx: 0, ballVy: 0, ballVz: 0, g, delay, rim, clearance: 0.045,
      elapsed: 2 + i * 0.01, ready: true, blocked: false, attempt: 0, step,
    }
    const decision = act(obs)
    if (decision.vars?.fault) return { success: false, reason: 'arithmetic' }
    if (!decision.release) continue
    const miss = Math.hypot(vx * (t + horizon), vy * (t + horizon))
    return { success: miss < obs.clearance, miss, t, reason: 'release' }
  }
  return { success: false, reason: 'timeout' }
}

export function timingProbes(program: Policy) {
  return program.steps.flatMap((s, i) => s.cup === 'blue'
    ? [hoverProbe(program, i, -1), hoverProbe(program, i, 1)]
    : [hoverProbe(program, i, 0)])
}
