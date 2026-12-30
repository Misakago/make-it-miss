/** Offline check of the captured bilingual responses, including real contact simulation. */
import { readFileSync } from 'node:fs'
import { Run } from '../../src/lab/experiment'
import { initialScenario } from '../../src/lab/track'
import { localPolicy, parseModelPolicy, policyCases } from '../../src/policy'
import { createSim } from '../../src/sim'
import { mismatches, timingProbes } from './probe'

const local = process.argv[2] === '--local'
const replies = local
  ? policyCases.map(({ task }, i) => ({ id: i + 1, task, source: 'local', program: localPolicy(task) }))
  : readFileSync(process.argv[2], 'utf8').trim().split(/\r?\n/).map(line => JSON.parse(line))
if (replies.length !== policyCases.length) throw new Error('Need exactly one result per task')
const sim = await createSim()
try {
  const rows = policyCases.map((example, index) => {
    const row = replies[index]
    if (row.task !== example.task || row.id !== index + 1) throw new Error('Incorrect task order')
    const { id, status, source, wallMs, elapsedMs, attempts } = row
    const record = { id, status, source, wallMs, elapsedMs, attempts }
    if (!row.program) return { ...record, error: row.error }
    const controller = parseModelPolicy(row.program)
    const wrong = mismatches(example, controller)
    const probes = timingProbes(controller)
    const scenario = initialScenario()
    if (example.expected?.onBlocked) {
      scenario.events = [{ tick: 99, kind: 'barrier', up: true }, { tick: 198, kind: 'barrier', up: false }]
    }
    const run = new Run(sim, { scenario, policy: controller })
    const events: string[] = []
    while (!run.frame.result) events.push(...run.next().events.map(e => e.type))
    return { ...record, wrong, timingPasses: probes.filter(p => p.success).length,
      timingTotal: probes.length, events, result: run.frame.result }
  })
  const sorted = rows.map(r => r.elapsedMs).filter(Number.isFinite).sort((a,b) => a - b)
  console.log(JSON.stringify({
    total: rows.length,
    intents: rows.filter(r => 'wrong' in r && r.wrong.length === 0).length,
    successfulEpisodes: rows.filter(r => 'result' in r && r.result.success).length,
    ...(!local && {
      servedFresh: rows.filter(r => r.source === 'model').length,
      firstTry: rows.filter(r => r.attempts === 1).length,
      workerMedianMs: (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2,
      workerP95Ms: sorted[Math.ceil(sorted.length * 0.95) - 1],
    }),
    rows,
  }, null, 2))
} finally {
  sim.dispose()
}
