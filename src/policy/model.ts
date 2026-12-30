import { GEOMETRY, type Observation, type Policy } from '../contract'
import { PolicyError } from './expression'
import { compilePolicy, parsePolicy } from './program'

/** Cheap liveness and gross-error checks for *new* proposals only.
 * Deliberately accept late and imperfect attempts, even a current-position gate.
 * The actual contact simulation and paired regression trials score accuracy. */
export function parseModelPolicy(input: unknown, previous?: Policy): Policy {
  const program = parsePolicy(input, previous)
  for (const [step, mission] of program.steps.entries()) {
    const moving = mission.cup === 'blue'
    const [anchorX, anchorY] = GEOMETRY[mission.cup]
    const obs: Observation = {
      cupX: anchorX, cupY: anchorY, vx: 0, vy: 0, ax: 0, ay: 0,
      ballX: anchorX, ballY: anchorY, ballZ: program.height ?? 0.4,
      ballVx: 0, ballVy: 0, ballVz: 0, anchorX, anchorY, ready: true,
      rim: GEOMETRY.rim, clearance: GEOMETRY.clearance, g: 9.81, delay: 0.003,
      blocked: false, elapsed: 0, step, attempt: 0,
    }
    let opens = 0
    for (const sign of moving ? [1, -1] : [0]) {
      const act = compilePolicy(program)
      obs.vx = sign * 0.025
      obs.vy = sign * 0.4
      for (let i = 0; i <= 140; i++) {
        const offset = (i - 70) / 100
        obs.elapsed = (sign < 0 ? 4 : 2.5) + i / 100
        obs.cupX = anchorX + offset * obs.vx
        obs.cupY = anchorY + offset * obs.vy
        const { aim, release, vars } = act(obs)
        if (vars?.fault) throw new PolicyError('Invalid arithmetic while hovering. Guard denominators and roots.')
        if (Math.abs(aim[0] - anchorX) > (moving ? 0.075 : 0.05) ||
            Math.abs(aim[1] - anchorY) > (moving ? 0.08 : 0.05)) {
          throw new PolicyError('Hover near the marker. Use anchorX, anchorY instead of chasing the cup.')
        }
        if (release) {
          if (Math.abs(obs.cupY - anchorY) > 0.18) {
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
      obs.cupY = anchorY + 0.22
      obs.vx = obs.vy = 0
      for (const elapsed of [2.5, 3.2, 4.7]) {
        if (act({ ...obs, elapsed }).release) throw new PolicyError('Would release even for a distant stationary cup.')
      }
    }
  }
  return program
}
