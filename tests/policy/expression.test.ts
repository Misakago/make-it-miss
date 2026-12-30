import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compileExpression, PolicyError, validName } from '../../src/policy/expression'

const slots = new Map([['x', 0], ['y', 1], ['ready', 2]])
const input = new Float64Array([3, 4, 1])
const calc = (expr: string) => compileExpression(expr, slots, { tokens: 0 }, 'test')(input)

test('operator precedence, short-circuit and arithmetic have predictable semantics', () => {
  assert.equal(calc('1 - 2 - 3'), -4)
  assert.equal(calc('x + .5 * y'), 5)
  assert.equal(calc('hypot(-x, y) - sqrt(4)'), 3)
  assert.equal(calc('min(3, 4) + max(-7, -3)'), 0)
  assert.equal(calc('clamp(-1e-2, 0, .2)'), 0)
  assert.equal(calc('ready && !false && abs(x-y) < 2'), 1)
  assert.equal(calc('x != y && y % 3 == 1'), 1)
  assert.equal(calc('x <= 3 ? y >= 6 ? 4 : 8 : 0'), 8)
  assert.equal(calc('0 ? 1 : 1 ? -4 : +7'), -4)
  assert.equal(calc('x == 3 || sqrt(-1)'), 1)
  assert.equal(calc('!ready && 1/0'), 0)
  assert.equal(calc('ready ? 1 : x/0'), 1)
})

test('expressions cannot access other APIs, skip arithmetic safety or exhaust the compiler', () => {
  for (const code of [
    '', ' ', 'y=3', 'x.y', 'x[y]', 'x()', 'new x', 'x.constructor', 'prototype',
    '__proto__', 'this', 'true; alert(1)', 'globalThis', '1/0', 'sqrt(-1) == 0',
    'Infinity', '1e999', '1e8*2/2', '1..5', '0x10', '0x1p0', '1 2', '1/* */',
    'unknown', 'x ? 1', 'min(x)', 'sqrt(1,2)', 'abs()', 'abs(x', '2**3',
    'x'.repeat(241), '!'.repeat(25) + 'x', 'x+'.repeat(50) + 'x',
  ]) {
    assert.throws(() => calc(code), PolicyError, code)
  }
  const budget = { tokens: 510 }
  assert.throws(() => compileExpression('x+y', slots, budget, 'test'), PolicyError)
  for (const name of ['true', 'false', 'sqrt', 'constructor', '__proto__', 'x[y]', '9x']) {
    assert.equal(validName(name), false)
  }
})
