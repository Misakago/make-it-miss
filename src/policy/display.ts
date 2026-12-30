import type { Policy } from '../contract'

/** Display the exact expressions sent to the interpreter and its non-overridable guard. */
export function policySource(program: Policy): string {
  return [
    ...program.steps.map(({ ball, cup, motion }) => `${motion??'move'} ${ball} -> ${cup}`),
    `height ${program.height ?? 0.4} m`,
    `on block ${program.onBlocked ?? 'reroute'}`,
    `retries ${program.retries ?? 1}`,
    ...Object.entries(program.let).map(([name, expr]) => `${name} = ${expr}`),
    `aim (${program.aim.join(', ')})`,
    `${program.steps.some(s=>s.motion==='toss')?'drop or start swing':'release'} if ready && !blocked && (${program.release})`,
    ...Object.entries(program.state ?? {}).map(([name, expr]) => `next ${name} = ${expr}`),
  ].join('\n')
}

/** Longest common subsequence for the bounded, line-oriented policy display. */
export function policyDiff(before: Policy, after: Policy): string {
  const a = policySource(before).split('\n')
  const b = policySource(after).split('\n')
  const matches = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      matches[i][j] = a[i] === b[j]
        ? 1 + matches[i + 1][j + 1]
        : Math.max(matches[i + 1][j], matches[i][j + 1])
    }
  }
  const lines: string[] = []
  let i = 0, j = 0
  while (i < a.length || j < b.length) {
    if (a[i] === b[j]) {
      lines.push('  ' + a[i++])
      j++
    } else if (j === b.length || (i < a.length && matches[i + 1][j] >= matches[i][j + 1])) {
      lines.push('- ' + a[i++])
    } else {
      lines.push('+ ' + b[j++])
    }
  }
  return lines.join('\n')
}
