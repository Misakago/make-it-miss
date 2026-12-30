import type { Policy } from '../contract'

/** Handwritten teaching examples, kept separate from measured model outputs. */
export const classicPolicy: Policy = {
  steps: [{ ball: 'orange', cup: 'blue' }],
  height: 0.4, retries: 1, onBlocked: 'reroute',
  let: {
    x: 'cupX',
    y: 'cupY',
    miss: 'hypot(ballX - x, ballY - y)',
  },
  aim: ['anchorX', 'anchorY'],
  release: 'miss <= 0.01',
}

export const predictivePolicy: Policy = {
  ...classicPolicy,
  steps: [{ ball: 'orange', cup: 'blue' }],
  aim: ['anchorX', 'anchorY'],
  let: {
    flight: 'sqrt(2 * max(0, ballZ - rim) / g)',
    t: 'delay + flight',
    x: 'cupX + vx * t',
    y: 'cupY + vy * t',
    miss: 'hypot(ballX - x, ballY - y)',
  },
  release: 'miss <= 0.01',
}
