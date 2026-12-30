import { GEOMETRY as G, type Observation, type Policy } from '../contract'
import { languages, translate, type Locale } from '../i18n'
import { compilePolicy, localPolicy, localSamples, type PolicyRequest } from '../policy'
import { swingArc } from '../sim/swing'

const positive = 'Drop the orange ball into the blue cup only when the cup moves in the +Y direction.'
const consecutive = 'Drop the red ball into the blue cup only if two consecutive cup speed readings differ by less than 0.02 m/s.'
type Gate = 'positive' | 'consecutive' | undefined
const key = (text: string) => text.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ').replace(/[.。]$/, '')
function reject(): never { throw Error('Controller does not satisfy the task') }

/** Only bind the complete, published examples. Never infer a partial mission
 * from a custom instruction or copy a local controller into the response. */
function example(task: string, policy: Policy): Gate {
  const input = key(task)
  for (const lang of Object.keys(languages) as Locale[]) {
    const sample = localSamples(lang).find(text => key(text) === input)
    if (sample) {
      const expected = localPolicy(sample)
      if (JSON.stringify(expected.steps) !== JSON.stringify(policy.steps)) reject()
      if (expected.height !== 0.4 && expected.height !== policy.height) reject()
      if (expected.retries !== 1 && expected.retries !== policy.retries) reject()
      // The two-ball sample explicitly requests the default detour.
      if ((expected.onBlocked !== 'reroute' || expected.steps.length === 2) &&
          expected.onBlocked !== policy.onBlocked) reject()
      return
    }
    const direction = key(translate(lang, positive)) === input
    if (direction || key(translate(lang, consecutive)) === input) {
      const [step] = policy.steps
      if (policy.steps.length !== 1 || step.cup !== 'blue' || step.ball !== (direction ? 'orange' : 'red')) reject()
      return direction ? 'positive' : 'consecutive'
    }
  }
}

/** Replay the hover sweeps used by parseModelPolicy at the same times. A
 * clock-only release survives both swapping the last reading and parking
 * the cup throughout. The second check permits a filter with a one-tick lag. */
function sweep(p: Policy, step: number, sign: number, gate: Gate, alternate?: 'x' | 'y') {
  const mission = p.steps[step]
  const [anchorX] = G[mission.cup]
  const sensor: Observation = {
    anchorX, anchorY: 0, cupX: anchorX, cupY: 0, vx: 0, vy: 0, ax: 0, ay: 0,
    ballX: anchorX, ballY: 0, ballZ: p.height ?? 0.4, ballVx: 0, ballVy: 0, ballVz: 0,
    rim: G.rim, clearance: G.clearance, g: 9.81, delay: 0.003, step, attempt: 0,
    elapsed: 0, blocked: false, ready: true,
  }
  const toss = mission.motion === 'toss'
  if (toss) {
    sensor.swing = swingArc(0).ticks / 200
    const aim = compilePolicy(p)({ ...sensor, ready: false }).aim
    ;[sensor.ballX, sensor.ballY, sensor.ballZ] = swingArc(aim[1]).from
  }
  const act = compilePolicy(p)
  const history: Observation[] = []
  const mirror = gate === 'positive' && sign > 0 ? compilePolicy(p) : undefined
  for (let i = 0; i <= (alternate === 'x' ? 70 : 140); i++) {
    const offset = (i - 70) / 100
    const elapsed = (sign < 0 ? 4 : 2.5) + i / 100
    // Alternate scalar speed by 0.026 m/s each tick. Derivatives and positions
    // agree, so a program may use stored readings or reconstruct the last
    // velocity from acceleration. Test each axis independently.
    const delta = i % 2 ? 0.013 : -0.013
    let vx = mission.cup === 'white' ? 0 : sign * 0.025
    let vy = sign * (toss ? 0.14 : 0.4)
    if (alternate === 'x') { vx = 0.14 + delta; vy = 0 }
    if (alternate === 'y') vy = sign * (0.4 + delta)
    const last = history.at(-1)
    const o = { ...sensor, elapsed, vx, vy, ready: !alternate || !!last,
      ax: last ? (vx - last.vx) * 100 : 0, ay: last ? (vy - last.vy) * 100 : 0,
      cupX: alternate === 'x' ? (last ? last.cupX + vx / 100 : anchorX - 0.05) : anchorX + offset * vx,
      cupY: last && alternate ? last.cupY + vy / 100 : sensor.ballY + offset * vy,
    }
    // Reverse Y alone. With correlated X and Y a check on vx could pass.
    if (mirror?.({ ...o, cupY: -o.cupY, vy: -vy }).release) reject()
    if (!act(o).release) { history.push(o); continue }
    if (gate === 'positive' && vy <= 0) reject()
    if (gate === 'consecutive' && (!last || Math.abs(Math.hypot(vx,vy) - Math.hypot(last.vx,last.vy)) >= 0.02)) reject()
    const park = (sample: Observation) => ({ ...sample, cupX: anchorX, cupY: toss ? -0.24 : 0.24,
      vx: 0, vy: 0, ax: 0, ay: 0 })
    const replay = (parkHistory: boolean) => {
      const control = compilePolicy(p)
      for (const sample of history) control(parkHistory ? park(sample) : sample)
      return control(park(o)).release
    }
    if (replay(false) && replay(true)) reject()
    break
  }
}

/** Provider-only counterexamples. Physical success is still measured in MuJoCo. */
export function checkIntent(policy: Policy, request: PolicyRequest) {
  const gate = example(request.task, policy)
  for (const [i, step] of policy.steps.entries()) {
    if (step.cup === 'white' && !request.twin) continue
    for (const sign of [1, -1]) sweep(policy, i, sign, gate)
    if (gate === 'positive') sweep(policy, i, 0, gate)
    if (gate === 'consecutive') {
      sweep(policy, i, 1, gate, 'x')
      sweep(policy, i, 1, gate, 'y')
      sweep(policy, i, -1, gate, 'y')
    }
  }
}
