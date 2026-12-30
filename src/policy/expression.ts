/** Arithmetic for untrusted policies. Compile to pure register readers, never JS source. */
export class PolicyError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PolicyError'
  }
}

type Read = (registers: Float64Array) => number
type Op = (a: number, b: number, c: number) => number

const functions = new Map<string, [number, Op]>([
  ['abs', [1, Math.abs]],
  ['sqrt', [1, Math.sqrt]],
  ['sign', [1, Math.sign]],
  ['min', [2, (a, b) => Math.min(a, b)]],
  ['max', [2, (a, b) => Math.max(a, b)]],
  ['hypot', [2, (a, b) => Math.hypot(a, b)]],
  ['clamp', [3, (x, lower, upper) => Math.max(lower, Math.min(x, upper))]],
])

const operators = new Map<string, [number, (a: number, b: number) => number]>([
  ['||', [1, (a, b) => +(a !== 0 || b !== 0)]],
  ['&&', [2, (a, b) => +(a !== 0 && b !== 0)]],
  ['==', [3, (a, b) => +(a === b)]],
  ['!=', [3, (a, b) => +(a !== b)]],
  ['<', [4, (a, b) => +(a < b)]],
  ['<=', [4, (a, b) => +(a <= b)]],
  ['>', [4, (a, b) => +(a > b)]],
  ['>=', [4, (a, b) => +(a >= b)]],
  ['+', [5, (a, b) => a + b]],
  ['-', [5, (a, b) => a - b]],
  ['*', [6, (a, b) => a * b]],
  ['/', [6, (a, b) => a / b]],
  ['%', [6, (a, b) => a % b]],
])

const reserved = new Set(['true', 'false', 'constructor', 'prototype', 'fault', ...functions.keys()])
export function validName(name: string) {
  return /^[A-Za-z][A-Za-z0-9_]{0,23}$/.test(name) && !reserved.has(name)
}

/** Shared across all expressions in a program. No loops, recursion or reassignment. */
export interface Budget {
  tokens: number
}

function checked(n: number): number {
  // Reject at every operation. A NaN in a comparison must never become a release.
  if (!Number.isFinite(n) || Math.abs(n) > 1e8) throw new PolicyError('Arithmetic out of range')
  return n
}

export function compileExpression(
  source: string,
  slots: ReadonlyMap<string, number>,
  budget: Budget,
  field: string,
): Read {
  if (typeof source !== 'string' || !source.length || source.length > 240) {
    throw new PolicyError(`${field} needs a formula of 1–240 characters`)
  }
  const tokens: string[] = []
  const pattern = / +|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z][A-Za-z0-9_]*|&&|\|\||[!<>=]=|[()+*/%<>,!?:-]/y
  while (pattern.lastIndex < source.length) {
    const match = pattern.exec(source)
    if (!match) throw new PolicyError(`${field} contains an invalid symbol`)
    if (match[0][0] !== ' ') tokens.push(match[0])
  }
  budget.tokens += tokens.length
  if (tokens.length > 96 || budget.tokens > 512) throw new PolicyError('Formula budget exceeded')
  let cursor = 0
  const take = (expected: string) => {
    if (tokens[cursor++] !== expected) throw new PolicyError(`${field} expected ${expected}`)
  }

  function atom(depth: number): Read {
    const term = tokens[cursor++]
    if (!term) throw new PolicyError(`${field} is missing an operand`)
    if (term === '(') {
      const inner = parse(0, depth + 1)
      take(')')
      return inner
    }
    if (term === '-' || term === '+' || term === '!') {
      const rhs = parse(7, depth + 1)
      if (term === '-') return r => -rhs(r)
      if (term === '!') return r => +(rhs(r) === 0)
      return rhs
    }
    if (term === 'true' || term === 'false') return () => +(term === 'true')
    if (/^[.0-9]/.test(term)) {
      const value = checked(Number(term))
      return () => value
    }
    const slot = slots.get(term)
    if (slot !== undefined) return r => checked(r[slot])
    const fn = functions.get(term)
    if (!fn) throw new PolicyError(`${field} has unknown name or operand '${term.slice(0, 24)}'`)
    take('(')
    const [arity, call] = fn
    const a = parse(0, depth + 1)
    if (arity === 1) {
      take(')')
      return r => checked(call(a(r), 0, 0))
    }
    take(',')
    const b = parse(0, depth + 1)
    if (arity === 2) {
      take(')')
      return r => checked(call(a(r), b(r), 0))
    }
    take(',')
    const c = parse(0, depth + 1)
    take(')')
    return r => checked(call(a(r), b(r), c(r)))
  }

  function parse(precedence: number, depth: number): Read {
    if (depth > 20) throw new PolicyError('Formula nesting exceeds 20 levels')
    let lhs = atom(depth)
    for (;;) {
      const symbol = tokens[cursor]
      const entry = operators.get(symbol)
      if (!entry || entry[0] < precedence) break
      ++cursor
      const [level, op] = entry
      const left = lhs
      const right = parse(level + 1, depth + 1)
      if (symbol === '&&') lhs = r => +(left(r) !== 0 && right(r) !== 0)
      else if (symbol === '||') lhs = r => +(left(r) !== 0 || right(r) !== 0)
      else lhs = r => checked(op(left(r), right(r)))
    }
    if (!precedence && tokens[cursor] === '?') {
      cursor++
      const yes = parse(0, depth + 1)
      take(':')
      const no = parse(0, depth + 1)
      return r => (lhs(r) !== 0 ? yes(r) : no(r))
    }
    return lhs
  }

  const result = parse(0, 0)
  if (cursor !== tokens.length) throw new PolicyError(`${field} has extra tokens`)
  return result
}
