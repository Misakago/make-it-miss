import { GEOMETRY, type Observation, type Policy } from '../contract'
import { swingArc } from '../sim/swing'
import { PolicyError } from './expression'
import { compilePolicy, parsePolicy } from './program'

/** Cheap liveness and gross-error checks for *new* proposals only.
 * Deliberately accept late and imperfect attempts, even a current-position gate.
 * The actual contact simulation and paired regression trials score accuracy. */
export function parseModelPolicy(input: unknown, previous?: Policy, twin = false): Policy {
  const program = parsePolicy(input, previous)
  for (const [step, mission] of program.steps.entries()) {
    const rail = twin && mission.cup === 'white'
    const moving = mission.cup === 'blue' || rail
    const [anchorX, nominalY] = GEOMETRY[mission.cup]
    const anchorY = rail ? 0 : nominalY
    const toss = mission.motion === 'toss'
    const obs: Observation = {
      cupX: anchorX, cupY: anchorY, vx: 0, vy: 0, ax: 0, ay: 0,
      ballX: anchorX, ballY: anchorY, ballZ: program.height ?? 0.4,
      ballVx: 0, ballVy: 0, ballVz: 0, anchorX, anchorY, ready: true,
      rim: GEOMETRY.rim, clearance: GEOMETRY.clearance, g: 9.81, delay: 0.003,
      blocked: false, elapsed: 0, step, attempt: 0,
    }
    // A throw starts with the ball at the wind-up point. Its target line is
    // offset from the twin rail's center. No future path enters the proposal.
    let line = anchorY
    if (toss) {
      obs.swing = swingArc(anchorY).ticks / 200
      const choice = compilePolicy(program)({ ...obs, ready: false })
      const arc = swingArc(choice.aim[1])
      line = arc.from[1]
      obs.ballX = arc.from[0]
      obs.ballY = line
      obs.ballZ = arc.from[2]
    }
    let opens = 0
    for (const sign of moving ? [1, -1] : [0]) {
      const act = compilePolicy(program)
      obs.vx = rail ? 0 : sign * 0.025
      obs.vy = sign * (toss ? 0.14 : 0.4)
      for (let i = 0; i <= 140; i++) {
        const offset = (i - 70) / 100
        obs.elapsed = (sign < 0 ? 4 : 2.5) + i / 100
        obs.cupX = anchorX + offset * obs.vx
        obs.cupY = (rail && toss ? line : anchorY) + offset * obs.vy
        const { aim, release, vars } = act(obs)
        if (vars?.fault) throw new PolicyError('Invalid arithmetic while hovering. Guard denominators and roots.')
        if (Math.abs(aim[0] - anchorX) > (moving ? 0.075 : 0.05) ||
            Math.abs(aim[1] - line) > (toss ? 0.001 : moving ? 0.08 : 0.05)) {
          throw new PolicyError('Hover near the marker. Use anchorX, anchorY instead of chasing the cup.')
        }
        if (release) {
          if (Math.abs(obs.cupY - line) > 0.18) {
            throw new PolicyError('Opening far from the cup. Check horizontal alignment before releasing.')
          }
          opens++
          break
        }
      }
    }
    if (!opens) throw new PolicyError('Never releases at hover height. Test horizontal miss. The ball stays high until released.')
    if (moving) {
      // A parked, distant cup can never be reached from this hover.
      const act = compilePolicy(program)
      obs.cupX = anchorX
      obs.cupY = anchorY + (toss ? -0.22 : 0.22)
      obs.vx = obs.vy = 0
      for (const elapsed of [2.5, 3.2, 4.7]) {
        if (act({ ...obs, elapsed }).release) throw new PolicyError('Would release even for a distant stationary cup.')
      }
    }
  }
  return program
}
