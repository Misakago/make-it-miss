/** Recreate a development failure and verify a locally supplied proposal without contacting a model. */
import { readFileSync } from 'node:fs'
import { deepStrictEqual } from 'node:assert'
import type { Frame } from '../../src/contract'
import { evaluateRepair, Run, trace } from '../../src/lab/experiment'
import { parseModelPolicy, parsePolicy, policyDiff, policyMessages } from '../../src/policy'
import { createSim } from '../../src/sim'

const name = process.argv[2]
if (name !== 'speed-bump' && name !== 'tight-bend') throw new Error('Specify speed-bump or tight-bend')
const { scenario, request } = JSON.parse(readFileSync('tools/sim/cases/' + name + '.json', 'utf8'))
const first = JSON.parse(readFileSync('tools/policy/results/intents.ndjson', 'utf8').split('\n')[0])
deepStrictEqual(first.task, request.task)
deepStrictEqual(first.program, request.previous)

const sim = await createSim()
try {
  const spec = { scenario, policy: parsePolicy(first.program) }
  const frames: Frame[] = []
  const before = new Run(sim, spec).finish(frames)
  const payload = { task: first.task, previous: spec.policy, failure: trace(frames) }
  deepStrictEqual(payload, request)
  if (!process.argv[3]) {
    console.log(JSON.stringify(policyMessages(payload), null, 2))
  } else {
    const raw = readFileSync(process.argv[3], 'utf8')
    let reply
    try { reply = JSON.parse(raw) } catch { reply = raw }
    const record = { scenario, request: payload, before, reply }
    try {
      const policy = parseModelPolicy(reply?.policy ?? reply, spec.policy)
      const evaluated = evaluateRepair(sim, spec, policy)
      const revision: Frame[] = []
      const after = new Run(sim, { scenario, policy }).finish(revision)
      console.log(JSON.stringify({
        ...record, policy, diff: policyDiff(spec.policy, policy), evaluated, after, traceAfter: trace(revision),
      }, null, 2))
    } catch (e) {
      console.log(JSON.stringify({ ...record, error: String(e) }, null, 2))
      process.exitCode = 1
    }
  }
} finally {
  sim.dispose()
}
