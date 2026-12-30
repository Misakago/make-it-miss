import type { Controller, MissionStep, Observation, Policy } from '../contract'
import { compileExpression, PolicyError, validName } from './expression'

const sensors = [
  'cupX', 'cupY', 'vx', 'vy', 'ax', 'ay',
  'ballX', 'ballY', 'ballZ', 'ballVx', 'ballVy', 'ballVz',
  'anchorX', 'anchorY', 'rim', 'g', 'delay', 'clearance',
  'ready', 'blocked', 'elapsed', 'attempt', 'step', 'swing',
] as const satisfies readonly (keyof Observation)[]

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new PolicyError(message)
}

function record(input: unknown, label: string, allowed?: string[]): Record<string, unknown> {
  check(input && typeof input === 'object' && !Array.isArray(input), `${label} must be an object`)
  const proto = Object.getPrototypeOf(input)
  check(proto === Object.prototype || proto === null, `Invalid ${label}`)
  if (allowed) {
    check(Object.keys(input).every(k => allowed.includes(k)), `Unexpected key in ${label}`)
  }
  return input as Record<string, unknown>
}

function decode(input: unknown) {
  if (typeof input === 'string') {
    check(input.length <= 6144, 'Program exceeds size limit')
    const wrapped = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(input.trim())
    try {
      input = JSON.parse(wrapped?.[1] ?? input)
    } catch {
      throw new PolicyError('Expected one JSON object')
    }
  }
  const doc = record(input, 'program')
  check(doc.unsupported !== true, 'Unsupported task')
  return record(doc, 'program', ['steps', 'let', 'state', 'aim', 'release', 'onBlocked', 'retries', 'height'])
}

function formula(source: unknown): string {
  check(typeof source === 'string' && source.length > 0 && source.length <= 240, 'Formulas must be short strings')
  return source.trim()
}

function bindings(input: unknown, label: string, limit: number): Record<string, string> {
  const entries = Object.entries(record(input, label))
  check(entries.length <= limit, `Too many ${label} names (max ${limit})`)
  return Object.fromEntries(entries.map(([name, source]) => {
    check(validName(name), `Invalid ${label} name`)
    return [name, formula(source)]
  }))
}

/** Rebuild from known fields. The same validation runs at the API and at playback. */
function normalize(input: unknown): Policy {
  const doc = decode(input)
  check(Array.isArray(doc.steps) && [1, 2].includes(doc.steps.length), 'Use one or two transfers')
  const steps: MissionStep[] = doc.steps.map((value: unknown) => {
    const { ball, cup, motion } = record(value, 'step', ['ball', 'cup', 'motion'])
    check(ball === 'orange' || ball === 'red', 'Unknown ball')
    check(cup === 'blue' || cup === 'white', 'Unknown cup')
    if (motion!==undefined) {
      check(motion==='toss' && ball==='red' && cup==='white','A toss requires the red ball and white cup.')
      return { ball, cup, motion }
    }
    return { ball, cup }
  })
  check(new Set(steps.map(s => s.ball)).size === steps.length, 'Each ball can be used only once')
  const { height = 0.4, onBlocked = 'reroute', retries = 1 } = doc
  check(typeof height === 'number' && height >= 0.305 && height <= 0.415, 'height must be 0.305–0.415 m')
  check(onBlocked === 'wait' || onBlocked === 'retreat' || onBlocked === 'reroute', 'Unknown onBlocked action')
  check(typeof retries === 'number' && Number.isInteger(retries) && retries >= 0 && retries <= 2, 'Use 0–2 retries')
  check(Array.isArray(doc.aim) && doc.aim.length === 2, 'aim needs two expressions')
  const state = doc.state === undefined ? {} : bindings(doc.state, 'state', 4)
  return {
    steps,
    height,
    retries,
    onBlocked,
    let: bindings(doc.let, 'let', 12),
    ...(Object.keys(state).length ? { state } : {}),
    aim: [formula(doc.aim[0]), formula(doc.aim[1])],
    release: formula(doc.release),
  }
}

function compile(program: Policy): Controller {
  const budget = { tokens: 0 }
  const slots = new Map<string, number>()
  function reserve(name: string) {
    check(!slots.has(name), `Cannot redefine ${name}`)
    const index = slots.size
    slots.set(name, index)
    return index
  }
  for (const name of sensors) reserve(name)
  const states = Object.entries(program.state ?? {}).map(([name, expr]) => ({ name, expr, index: reserve(name) }))
  const locals = Object.entries(program.let).map(([name, expr]) => {
    // Each local may use only sensors, previous state and earlier locals.
    const read = compileExpression(expr, slots, budget, name)
    return { name, read, index: reserve(name) }
  })
  const updates = states.map(s => compileExpression(s.expr, slots, budget, s.name))
  const x = compileExpression(program.aim[0], slots, budget, 'aim[0]')
  const y = compileExpression(program.aim[1], slots, budget, 'aim[1]')
  const release = compileExpression(program.release, slots, budget, 'release')
  const registers = new Float64Array(slots.size)
  const pending = new Float64Array(states.length)
  let step = -1
  let attempt = -1
  let elapsed = -1

  return (obs) => {
    if (step !== obs.step || attempt !== obs.attempt || obs.elapsed < elapsed) {
      registers.fill(0)
      step = obs.step
      attempt = obs.attempt
    }
    elapsed = obs.elapsed
    const vars: Record<string, number | boolean> = {}
    try {
      for (let i = 0; i < sensors.length; i++) registers[i] = +(obs[sensors[i]]??0)
      for (const s of states) vars[s.name] = registers[s.index]
      for (const local of locals) vars[local.name] = registers[local.index] = local.read(registers)
      const aimX = x(registers), aimY = y(registers)
      const open = obs.ready && !obs.blocked && release(registers) !== 0
      // Commit state changes together. No expression sees a partially updated tick.
      for (let i = 0; i < updates.length; i++) pending[i] = updates[i](registers)
      for (let i = 0; i < states.length; i++) registers[states[i].index] = pending[i]
      return { aim: [aimX, aimY], release: open, vars }
    } catch (e) {
      if (!(e instanceof PolicyError)) throw e
      return { aim: [obs.anchorX, obs.anchorY], release: false, vars: { fault: true } }
    }
  }
}

/** Decode the whole response, including repair invariants. No partial patch application. */
export function parsePolicy(input: unknown, previous?: Policy): Policy {
  const program = normalize(input)
  compile(program)
  if (previous) {
    const old = normalize(previous)
    check(JSON.stringify(old.steps) === JSON.stringify(program.steps), 'Repair changed the mission')
    check(old.height === program.height, 'Repair changed height')
    check(JSON.stringify(old).replaceAll(' ', '') !== JSON.stringify(program).replaceAll(' ', ''), 'Unchanged repair')
  }
  return program
}

/** Instantiate per episode. Even locally loaded or shared programs must pass validation. */
export function compilePolicy(program: Policy): Controller {
  return compile(normalize(program))
}
