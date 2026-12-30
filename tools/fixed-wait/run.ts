/** Post hoc control. Read-only, including when rerunning all 651 episodes. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { Frame, Policy, SimEvent, Simulation } from '../../src/contract'
import { Run } from '../../src/lab/experiment'
import { Drive, type Scenario } from '../../src/lab/track'
import { waitAfterTrigger } from './index'

const arms = ['before', 'wait', 'after'] as const
type Arm = typeof arms[number]
type Score = { success: boolean, swing: number | null, open: number | null, rimMm: number | null, end: number, reason?: string }
type Row = Record<Arm, Score> & { suite: 'transfer' | 'film-test', id: string }
type Scene = { id: string, scenario: Scenario }
type Manifest = {
  node: string, sha256: Record<string, string>, runtime: Record<string, string>, scenes: Scene[],
  training?: { scenario: Scenario }, policies?: Record<'before' | 'after', Policy>
}
type Archive = { success: boolean, reason: string } & (
  { events: SimEvent[], endTick: number } | { log: [number, number, string, number?][], end: number }
)
type Trial = { id: string, orange?: string, scores: Record<'before' | 'after', Archive> }

const sha = (s: string | Buffer) => createHash('sha256').update(s).digest('hex')
const read = (path: string) => readFileSync(path, 'utf8').replaceAll('\r\n', '\n')
const lines = <T>(s: string): T[] => s.trimEnd().split('\n').map(line => JSON.parse(line))
const mm = (metres: number) => +(metres * 1000).toFixed(3)
const [mode = 'verify', only] = process.argv.slice(2)
assert.ok((mode === 'verify' && (!only || arms.includes(only as Arm))) || (mode === 'summary' && !only),
  'Use verify [before|wait|after] or summary')

function archived(record: Archive): Score {
  const { success, reason } = record
  const status = success ? { success } : { success, reason }
  if ('log' in record) {
    const event = (kind: string) => record.log.find(([, step, type]) => step === 1 && type === kind)
    return { ...status, swing: event('swing')?.[0] ?? null, open: event('release')?.[0] ?? null,
      rimMm: event('rim')?.[3] ?? null, end: record.end }
  }
  const event = (kind: string) => record.events.find(e => e.type === kind)!
  return { ...status, swing: Math.round(event('swing').t * 100), open: Math.round(event('release').t * 100),
    rimMm: mm(event('rim').value!), end: record.endTick }
}

function replay(sim: Simulation, scenario: Scenario, policy: Policy, orange?: string): Score {
  const frames: Frame[] = []
  const { success, reason } = new Run(sim, { scenario: structuredClone(scenario), policy }).finish(frames)
  const red = policy.steps.length - 1
  const drive = new Drive(scenario)
  const prefix = createHash('sha256')
  let swing: number | null = null, open: number | null = null, rimMm: number | null = null, caught = false
  for (const [i, { t, step, phase, bodies, events, decision, observation }] of frames.entries()) {
    const [x, y] = bodies.blue.p, [a, b] = i ? drive.next().cup : drive.start()
    assert.equal(t, i / 100)
    assert.ok(Math.hypot(x - a, y - b, bodies.white.p[1] + b) < 1e-10)
    // Match the registered first-stage digest, including the transition frame.
    if (orange && (step === 0 || frames[i - 1]?.step === 0))
      prefix.update(JSON.stringify([t, step, phase, bodies, events, decision?.aim, decision?.release, observation]) + '\n')
    for (const e of events) {
      if (e.step !== red) continue
      if (e.type === 'swing') swing = i
      if (e.type === 'release') open = i
      if (e.type === 'rim') rimMm = mm(e.value!)
      if (e.type === 'caught') caught = true
    }
  }
  if (orange) assert.equal(prefix.digest('hex'), orange, 'First stage changed')
  assert.equal(caught, success)
  assert.equal(open, swing === null ? null : swing + 19)
  if (policy.state?.waitTicks) {
    const first = frames.findIndex(f => f.step === red && f.decision?.vars?.waitTicks === 1)
    assert.equal(first === -1 ? null : first - 1, swing === null ? null : swing - 14)
    if (swing !== null) assert.equal(frames[swing].decision?.vars?.waitTicks, 14)
  }
  return { success, swing, open, rimMm, end: frames.length - 1, ...success ? {} : { reason } }
}

function summarize(rows: Row[]) {
  const onlyIn = (a: Arm, b: Arm) => rows.filter(r => r[a].success && !r[b].success).map(r => r.id)
  const shifts = rows.flatMap(({ before, after }) =>
    before.swing === null || after.swing === null ? [] : [after.swing - before.swing])
  const fitTiming = {
    swings: shifts.length, earlier: shifts.filter(t => t < 0).length, same: shifts.filter(t => t === 0).length,
    later: shifts.filter(t => t > 0).length, plus140ms: shifts.filter(t => t === 14).length,
  }
  const scores = arms.map(arm => {
    const offsets = rows.map(r => r[arm].rimMm).filter(x => x !== null)
    return { arm, successes: rows.filter(r => r[arm].success).length, total: rows.length, crossings: offsets.length,
      meanRimMm: +(offsets.reduce((a, b) => a + b, 0) / offsets.length).toFixed(3) }
  })
  console.log(rows[0].suite, { scores, fitTiming, recovered: onlyIn('wait', 'before'), lost: onlyIn('before', 'wait'),
    fitOverWait: onlyIn('after', 'wait'), waitOverFit: onlyIn('wait', 'after'),
    fitOverBoth: rows.filter(r => r.after.success && !r.wait.success && !r.before.success).map(r => r.id) })
}

const raw = read('tools/fixed-wait/rows.jsonl')
const rows = lines<Row>(raw)
assert.equal(sha(raw), 'c2874187d926391d1d8aef5dd6569e36a7cb734c71c7be7338de18d4a43ae1c4')
assert.equal(rows.length, 216)
const frozenPath = 'experiments/transfer/trial/frozen.json'
const frozen: { policies: Record<'before' | 'after', Policy>, score: Archive } = JSON.parse(read(frozenPath))
const sim = mode === 'verify' ? await (await import('../../src/sim')).createSim() : undefined
try {
  for (const suite of ['transfer', 'film-test'] as const) {
    const file = (name: string) => read('experiments/' + suite + '/' + name)
    const manifest: Manifest = JSON.parse(file('manifest.json'))
    const report = JSON.parse(file('trial/summary.json'))
    assert.equal(sha(file('manifest.json')), report.manifest)
    assert.equal(sha(file('trial/rows.jsonl')), report.rows)
    if (suite === 'transfer') assert.equal(sha(read(frozenPath)), report.frozen)
    if (sim) {
      assert.equal(process.version, manifest.node)
      for (const [p, hash] of Object.entries(manifest.sha256)) assert.equal(sha(read(p)), hash, p)
      for (const [p, hash] of Object.entries(manifest.runtime)) assert.equal(sha(readFileSync(p)), hash, p)
    }
    const prior = lines<Trial>(file('trial/rows.jsonl'))
    const group = rows.filter(r => r.suite === suite)
    assert.equal(group.length, suite === 'transfer' ? 96 : 120)
    assert.deepEqual(group.map(r => r.id), manifest.scenes.map(s => s.id))
    assert.deepEqual(group.map(r => r.id), prior.map(r => r.id))
    const { before, after } = suite === 'transfer' ? frozen.policies : manifest.policies!
    const policies = { before, wait: waitAfterTrigger(before), after }
    assert.deepEqual(before.steps, after.steps)
    for (const arm of ['before', 'after'] as const)
      assert.deepEqual(policies[arm], { ...frozen.policies[arm], steps: before.steps })
    if (sim && suite === 'transfer') {
      const practice = (arm: Arm) => replay(sim, manifest.training!.scenario, policies[arm])
      const original = practice('before'), fitted = practice('after'), delayed = practice('wait')
      assert.deepEqual(original, archived(frozen.score))
      assert.equal(fitted.swing! - original.swing!, 14)
      assert.deepEqual(delayed, fitted)
      console.log('Practice', { original, delayed, fitted })
    }
    for (const [i, row] of group.entries()) {
      const { id, scenario } = manifest.scenes[i]
      const { orange, scores } = prior[i]
      if (suite === 'film-test') assert.ok(orange)
      assert.deepEqual(row.before, archived(scores.before), id)
      assert.deepEqual(row.after, archived(scores.after), id)
      for (const command of ['swing', 'open'] as const) {
        const tick = row.before[command]
        assert.equal(row.wait[command], tick === null ? null : tick + 14, id)
      }
      if (!sim) continue
      for (const arm of arms) {
        if (only && arm !== only) continue
        assert.deepEqual(replay(sim, scenario, policies[arm], orange), row[arm], [suite, id, arm].join(' '))
      }
      if ((i + 1) % 24 === 0) console.log('Replayed', suite, only ?? 'all', i + 1)
    }
    summarize(group)
  }
} finally { sim?.dispose() }
console.log('Rows SHA-256', sha(raw))
