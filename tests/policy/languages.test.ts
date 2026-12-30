import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Run } from '../../src/lab/experiment'
import { initialScenario } from '../../src/lab/track'
import { localPolicy, localSamples, PolicyError } from '../../src/policy'
import { createSim } from '../../src/sim'

const languages = ['en', 'zh-CN', 'zh-TW', 'ja', 'ko'] as const
const expected = [
  ['orange-blue', 0.4, 'reroute', 1],
  ['red-white', 0.4, 'reroute', 1],
  ['red-blue', 0.35, 'reroute', 1],
  ['orange-blue', 0.4, 'wait', 1],
  ['orange-white', 0.4, 'retreat', 2],
  ['red-white,orange-blue', 0.4, 'reroute', 1],
  ['red-white', 0.4, 'reroute', 1],
]
function describe(task: string) {
  const p = localPolicy(task)
  return [p.steps.map(s => s.ball + '-' + s.cup).join(','), p.height, p.onBlocked, p.retries]
}

test('all five menus express the same seven tasks and callers cannot edit the samples in place', () => {
  for (const language of languages) {
    const examples = localSamples(language)
    assert.deepEqual(examples.map(describe), expected, language)
    assert.equal(localPolicy(examples[6]).steps[0].motion,'toss')
    examples.length = 0
    assert.equal(localSamples(language).length, 7)
  }
})

test('regional units, ball order, omitted colors, obstacles and retry limits', () => {
  for (const task of [
    '先把橘球放進靜止的杯子，再把紅球放入移動中的杯子。高度三十五公分，遇到障礙物就等一下，別重試。',
    'オレンジのボールを止まっているコップに、次に赤いボールを動くカップに。高さ３５ｃｍ、壁が上がったら待機。リトライなし。',
    '주황 공은 고정된 컵에, 빨간 공은 움직이는 컵에 넣어 줘. 삼십오 센티미터 높이에서 놓고 막히면 기다려. 재시도 없이.',
  ]) assert.deepEqual(describe(task), ['orange-white,red-blue', 0.35, 'wait', 0], task)
  for (const task of [
    '從零點三八公尺高處把兩顆球依序放進白杯，最多再試兩次。',
    '高さ380ミリから両方のボールを白いカップへ。二回まで再試行。',
    '38센티 높이에서 두 개의 공을 흰색 컵에 넣어 줘. 두 번까지 재시도해.',
  ]) assert.deepEqual(describe(task), ['orange-white,red-white', 0.38, 'reroute', 2], task)
  assert.deepEqual(describe('把紅球放進藍杯，遇到擋板就退後。'), ['red-blue', 0.4, 'retreat', 1])
  assert.deepEqual(describe('赤い玉を青いコップに。壁が出たら下がって。'), ['red-blue', 0.4, 'retreat', 1])
  assert.deepEqual(describe('빨간색 공은 파란색 컵으로. 막히면 후퇴해.'), ['red-blue', 0.4, 'retreat', 1])
  for (const task of [
    '把紅球放進白杯之前，先把橘球放進藍杯。',
    '赤いボールを白いカップに入れる前に、オレンジのボールを青いカップに入れて。',
    '빨간 공을 흰 컵에 넣기 전에 주황 공을 파란 컵에 먼저 넣어 줘.',
  ]) assert.deepEqual(describe(task), ['orange-blue,red-white', 0.4, 'reroute', 1], task)
})

test('localized commands reject unavailable equipment, reversed object roles and unsupported constraints', () => {
  for (const task of [
    '三顆球都放進藍杯。', '三つのボールを青いカップに入れて。', '세 개의 공을 흰 컵에 넣어 줘.',
    '轉筆給我看。', '綠球進藍杯', '藍色的球放進橘色的杯子', '橘球進白杯，高度五十公分。', '紅球進白杯，最多重試三次。',
    'ペンを回して。', '緑のボールを青いカップへ。', '青いボールを赤いカップに入れて。', '高さ８０センチから赤いボールを白いカップへ。',
    '빨간 사과를 흰 컵에 넣어 줘.', '노란 공을 파란 컵에 넣어.', '파란 공은 빨간 컵에.', '빨간 공을 흰 컵에 넣고 세 번 재시도해.',
  ]) assert.throws(() => localPolicy(task), PolicyError, task)
})

test('all 35 localized examples complete the default MuJoCo trial, including a throw and two wall actions', async () => {
  const sim = await createSim()
  try {
    for (const lang of languages) {
      for (const [index, task] of localSamples(lang).entries()) {
        const scenario = initialScenario()
        const gate = index === 3 || index === 4
        if (gate) {
          scenario.events = [{ tick: 99, kind: 'barrier', up: true }, { tick: 198, kind: 'barrier', up: false }]
        }
        const policy = localPolicy(task)
        const run = new Run(sim, { scenario, policy })
        const events: string[] = []
        while (!run.frame.result) events.push(...run.next().events.map(e => e.type))
        assert.equal(run.frame.result.success, true, task + ' ' + run.frame.result.reason)
        assert.equal(events.filter(e => e === 'caught').length, policy.steps.length)
        if(index===6)assert.ok(events.includes('swing'))
        if (gate) assert.ok(events.includes('blocked') && events.includes('clear'), task)
      }
    }
  } finally {
    sim.dispose()
  }
})
