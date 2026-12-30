import learning from '../../experiments/learning.json'
import type { BallId, BlockedAction, CupId, MissionStep, Policy } from '../contract'
import { PolicyError } from './expression'
import { parsePolicy } from './program'
import { tossPolicy } from './toss'

/** Offline task grammar + archived controllers. No inference or remote calls. */
export const localExamples = [
  'Drop the orange ball into the moving blue cup.',
  'Red to white, then orange to blue.',
  'Orange to blue. Wait if the wall rises.',
  'Drop red into blue from 35 cm.',
  '先把橙球放进白杯，再把红球投进蓝杯。',
  '橙球进蓝杯，遇到挡板就绕行。',
]

type TaskLanguage = 'en' | 'zh-CN' | 'zh-TW' | 'ja' | 'ko'
const samples: Record<TaskLanguage, string[]> = {
  en: [
    'Drop the orange ball into the moving blue cup.',
    'Put the red ball in the white cup.',
    'Drop red into blue from 35 cm.',
    'Orange to blue. Wait if the wall rises.',
    'Orange to white. Back up if blocked. Retry twice.',
    'Red to white, then orange to blue. Go around the wall.',
    'Toss the red ball into the white cup.',
  ],
  'zh-CN': [
    '把橙球投进移动的蓝杯。',
    '把红球放进白杯。',
    '从 35 厘米高处把红球投进蓝杯。',
    '橙球进蓝杯，挡板升起时先等它降下。',
    '把橙球放进白杯，遇阻后退，抓空最多重试两次。',
    '先把红球放进白杯，再把橙球投进蓝杯，遇到挡板就绕行。',
    '挥臂把红球抛进白杯。',
  ],
  'zh-TW': [
    '把橘色球放進移動中的藍色杯子。',
    '把紅球放進白色杯子。',
    '從 35 公分高的地方把紅球放進藍杯。',
    '橘球放進藍杯，碰到擋板就等它降下來。',
    '橘球放進白杯，遇到障礙先後退，沒夾到最多重試兩次。',
    '先把紅球放進白杯，再把橘球放進藍杯，遇到擋板就繞過去。',
    '揮臂將紅球拋進白杯。',
  ],
  ja: [
    'オレンジ色のボールを動いている青いカップに入れて。',
    '赤いボールを白いカップに入れて。',
    '高さ35センチから赤いボールを青いカップに落として。',
    'オレンジのボールを青いカップへ。壁が上がったら待って。',
    'オレンジのボールを白いカップへ。壁があれば後退して、つかめなければ2回までやり直して。',
    '赤いボールは白いカップに、次にオレンジのボールは青いカップに入れて。壁は迂回して。',
    '腕を振って投げ、赤いボールを白いカップに入れて。',
  ],
  ko: [
    '주황색 공을 움직이는 파란 컵에 넣어 줘.',
    '빨간 공을 흰 컵에 넣어 줘.',
    '35cm 높이에서 빨간 공을 파란 컵에 떨어뜨려 줘.',
    '주황색 공을 파란 컵에 넣어 줘. 벽이 올라오면 기다려.',
    '주황색 공을 흰 컵에 넣어 줘. 막히면 뒤로 물러나고, 놓치면 두 번까지 다시 시도해.',
    '빨간 공은 흰 컵에 먼저 넣고, 주황색 공은 파란 컵에 넣어 줘. 벽은 피해 가.',
    '팔을 휘둘러 빨간 공을 흰 컵에 던져 넣어 줘.',
  ],
}

export function localSamples(lang: TaskLanguage): string[] {
  return samples[lang].slice()
}

const moving = learning.repair.policy
// Frozen Qwen response 3 from tools/policy/results/intents.ndjson.
const stationary = {
  ...moving,
  let: { t: 'delay + sqrt(2 * max(0, ballZ - rim) / g)', x: 'cupX', y: 'cupY', miss: 'hypot(ballX - x, ballY - y)' },
}

function unsupported(): never {
  throw new PolicyError('Try “Orange to blue, then red to white.” Choose one cup per ball and use each ball once.')
}

const digit: Record<string, number> = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }

/** Normalize the short command vocabulary before reading order and constraints.
 * The same parser handles pasted commands regardless of the interface language. */
function taskWords(input: string) {
  let s = input.normalize('NFKC').trim().toLowerCase().replace(/(?:->|=>|→)/g, ' to ')
  // Traditional Chinese, including unit names used in Taiwan.
  s = s.replace(/公分/g, '厘米').replace(/公[釐厘]/g, '毫米').replace(/公尺/g, '米')
    .replace(/紅/g, '红').replace(/藍/g, '蓝').replace(/動/g, '动').replace(/靜/g, '静')
    .replace(/運/g, '运').replace(/擋/g, '挡').replace(/後/g, '后').replace(/繞/g, '绕')
    .replace(/暫/g, '暂').replace(/顆/g, '颗').replace(/兩/g, '两').replace(/個/g, '个')
    .replace(/試/g, '试').replace(/點/g, '点').replace(/別/g, '别').replace(/無/g, '无')
    .replace(/不动的/g, '静止的').replace(/移动(?:到|至|进|進)/g, '放到')
    .replace(/(?:不用|无需|不必|别|不要)(?:再试|重试)/g, '不重试')
  // Japanese cup adjectives must be resolved before matching a request to wait.
  s = s.replace(/动かない|动いていない|止まって(?:いる|る)|静止(?:した|している)|固定(?:の|された)/g, '静止')
    .replace(/动(?:いている|いてる|く)|移动(?:している|する|中の)/g, '移动')
    .replace(/(?:オレンジ|だいだい|橙)(?:色)?の?/g, '橙').replace(/(?:赤|あか)(?:い|色)?の?/g, '红')
    .replace(/(?:青|ブルー)(?:い|色)?の?/g, '蓝').replace(/(?:白|ホワイト)(?:い|色)?の?/g, '白')
    .replace(/(?:両方の|二つの|2つの)(?:ボール|玉)|ボールを(?:二つ|2つ)とも/g, '两球')
    .replace(/ボール|玉/g, '球').replace(/カップ|コップ/g, '杯')
    .replace(/ミリ(?:メートル)?/g, '毫米').replace(/センチ(?:メートル)?/g, '厘米').replace(/メートル/g, '米')
    .replace(/(?:リトライ|再试行|やり直し)(?:は)?(?:しない|せず|なし|不要)/g, '不重试')
    .replace(/やり直さない|やり直さず/g, '不重试')
    .replace(/([零一二三四五六七八九十\d]+)\s*(?:回|度)(?:まで|だけ)?\s*(?:リトライ|再试行|やり直|再挑戦)/g, '重试$1次')
    .replace(/(?:リトライ|再试行)(?:は|を)?\s*(?:最大)?\s*([零一二三四五六七八九十\d]+)\s*回/g, '重试$1次')
  // Korean spellings work with or without a space between color and noun.
  s = s.replace(/움직이지\s*않는|고정된|멈춰\s*있는|멈춘|정지(?:한|된|해\s*있는)/g, '静止')
    .replace(/움직이는|움직이고\s*있는|이동\s*중인|이동하는/g, '移动')
    .replace(/주황색?|오렌지색?/g, '橙').replace(/빨간색?|빨강|붉은|적색/g, '红')
    .replace(/파란색?|파랑|푸른|청색/g, '蓝').replace(/하얀색?|흰색?|백색/g, '白')
    .replace(/두\s*(?:개의\s*)?(?:공|볼)|(?:공|볼)\s*(?:두\s*개|을\s*둘\s*다)/g, '两球')
    .replace(/공|볼/g, '球').replace(/컵|잔/g, '杯')
    .replace(/밀리미터/g, '毫米').replace(/센(?:티|치)(?:미터)?/g, '厘米').replace(/미터/g, '米')
    .replace(/[영일이삼사오육칠팔구십점]+(?=\s*(?:厘米|毫米|米))/g, raw =>
      [...raw].map(c => '零一二三四五六七八九十点'['영일이삼사오육칠팔구십점'.indexOf(c)]).join(''))
    .replace(/(?:재시도|다시\s*시도)(?:하지\s*(?:마|않)|\s*없이|는\s*하지\s*마)/g, '不重试')
    .replace(/([한두세네])\s*번/g, (_, n: string) => String(' 한두세네'.indexOf(n)) + '번')
    .replace(/(\d+)\s*(?:번|회)(?:까지|만)?\s*(?:재시도|다시|더\s*시도)/g, '重试$1次')
    .replace(/(?:재시도|다시\s*시도)(?:는|를)?\s*(?:최대)?\s*(\d+)\s*(?:번|회)/g, '重试$1次')
  return s.replace(/([动止红橙橘蓝白])\s+(?=[红橙橘蓝白球杯]|移动|静止)/g, '$1')
    .replace(/([红橙橘蓝白])(?:色)?的(?=[球杯])/g, '$1')
}
function numberWords(s: string) {
  return s.replace(/[零一二两三四五六七八九十点]+(?=\s*(?:厘米|毫米|米|次))/g, raw => {
    const [whole, fraction] = raw.split('点')
    const [tens, units] = whole.split('十')
    const value = units === undefined ? digit[whole] : (digit[tens] ?? 1) * 10 + (digit[units] ?? 0)
    if (value === undefined || raw.split('十').length > 2 || raw.split('点').length > 2) unsupported()
    return String(value) + (fraction ? '.' + [...fraction].map(n => digit[n]).join('') : '')
  })
}

function height(text: string) {
  if (/(?:m|cm|mm)\s*\/\s*s\b|米每秒|每秒|毎秒|秒速|초당/.test(text)) {
    throw new PolicyError('Set the cup speed with the slider. Use the task field for the drop.')
  }
  const measures = [...text.matchAll(/(-?(?:\d*\.)?\d+)\s*(millimet(?:er|re)s?\b|centimet(?:er|re)s?\b|met(?:er|re)s?\b|mm\b|cm\b|m\b|毫米|厘米|米)/g)]
  const heights = measures.map(([, amount, unit]) => {
    const scale = /^(?:mm|milli|毫米)/.test(unit) ? 1000 : /^(?:c|厘米)/.test(unit) ? 100 : 1
    return Number(amount) / scale
  })
  const h = heights[0] ?? 0.4
  if (h < 0.305 || h > 0.415 || heights.some(v => v !== h) ||
      (!heights.length && /\b(?:height|inches|feet|inch|ft)\b|高度|英寸|高さ|インチ|높이|인치/.test(text))) {
    throw new PolicyError('Set one drop height between 30.5 and 41.5 cm for the whole run.')
  }
  return h
}

function retries(text: string) {
  const s = text.replace(/\b(zero|no|never|without)\s+retr(?:y|ies)\b|(?:禁止|不许|不用|不|别|无需|不要)重试|do(?:n['’]t| not) retry/g, '0 retries')
    .replace(/\b(?:once|one)\b/g, '1').replace(/\b(?:twice|two)\b/g, '2')
  const matches = [...s.matchAll(/(?:retr(?:y|ies)|try again|重试|再试)(?: up to)?\s*[=:]?\s*(\d+)|(\d+)\s*(?:次)?\s*(?:retr(?:y|ies)|重试)/g)]
  const counts = matches.map(([, after, before]) => Number(after ?? before))
  if (counts.some(v => v !== counts[0] || v > 2) || /\b(?:retry (?:three|four)|(?:three|four) retries)\b/.test(s)) {
    throw new PolicyError('Choose zero, one or two retries for the whole run.')
  }
  return counts[0] ?? 1
}

function obstruction(text: string): BlockedAction {
  const actions: BlockedAction[] = []
  if (/\b(?:retreat|back (?:up|off|away)|pull back|reverse course)\b|退回|后退|退后|回撤|引き返|下がって|下がる$|후퇴|물러|뒤로/.test(text)) actions.push('retreat')
  if (/\b(?:reroute|detour|go around|avoid|bypass)\b|绕|避障|避开|避開|改道|迂回|避け|回り込|回避|우회|피해|피하|돌아가/.test(text)) actions.push('reroute')
  if (/\b(?:wait|pause|hold still)\b|等待|等它|等挡|等到|停下|暂停|等候|就等|等一下|待って|待つ|待機|止まって|기다|대기|멈춰/.test(text)) actions.push('wait')
  if (actions.length > 1) throw new PolicyError('Choose one wall response. Try wait, retreat or reroute.')
  return actions[0] ?? 'reroute'
}

function transfers(text: string): MissionStep[] {
  // Read color mentions in order, including parallel lists and cup-first Chinese.
  const balls = [...text.matchAll(/\b(?:red|orange)\b|红|橙|橘/g)]
  const ballIds: BallId[] = balls.map(m => /^(?:red|红)$/.test(m[0]) ? 'red' : 'orange')
  if (!ballIds.length) {
    if (/\b(?:both|two) balls\b|两[个颗]?球/.test(text)) ballIds.push('orange', 'red')
    else if (/\bball\b|球/.test(text)) ballIds.push('orange')
    else unsupported()
  }
  if (ballIds.length > 2 || ballIds[0] === ballIds[1]) unsupported()
  const targets = text.replace(/\bhold still\b/g, '')
    .replace(/\b(?:moving|sliding|mobile|rolling|dynamic) blue\b|(?:移动|滑动|运动)(?:中|着)?的?蓝|蓝色?的?(?:移动|运动|滑动)/g, 'blue')
    .replace(/\b(?:still|stationary|fixed|static) white\b|(?:静止|固定)的?白|白色?的?(?:静止|固定)/g, 'white')
  const cups = [...targets.matchAll(/\b(?:blue|white|moving|sliding|mobile|rolling|dynamic|still|stationary|static|fixed)\b|蓝|白|静止|固定|移动|滑动|运动/g)]
  const cupIds: CupId[] = cups.map(m => /^(?:white|still|stationary|static|fixed|白|静止|固定)$/.test(m[0]) ? 'white' : 'blue')
  if (!cupIds.length) {
    if (!/\bcup\b|杯/.test(text)) unsupported()
    cupIds.push('blue')
  }
  if (cupIds.length > ballIds.length) unsupported()
  const steps = ballIds.map((ball, i) => ({ ball, cup: cupIds[i] ?? cupIds[0] }))
  if (balls.length === 2 && /\bafter\b|之前|[るす]前に|기\s*전에/.test(text.slice(balls[0].index, balls[1].index))) steps.reverse()
  return steps
}

export function localPolicy(task: string,twin=false): Policy {
  if (typeof task !== 'string' || task.length > 600) unsupported()
  const text = numberWords(taskWords(task))
  // Do not treat a partly understood constraint as a successful compilation.
  if (/[+−-]\s*y\b|\by\s*(?:axis|direction|轴|軸|축)|\b(?:direction|consecutive|when moving|only when|only if|at exactly)\b|正向|负向|负方|正方|方向|连续|連續|続けて測|연속|방향/.test(text)) {
    throw new PolicyError('For custom release conditions, edit the controller or use your own model.')
  }
  if (/\b(?:three|four|[3-9]) balls\b|[三四五六七八九3-9](?:[个颗]|つの)球|(?:세|네|[3-9])\s*(?:개의\s*)?球/.test(text) ||
      /\b(?:apple|pen|spin|green|yellow|black|purple|pink|cube|stack|juggle|prompt|ignore|script|code|execute)\b|苹果|转笔|绿|黄|紫|黑|方块|魔方|堆叠|代码|指令|忽略/.test(text) ||
      /蘋果|轉筆|綠|緑|黒|黃|方塊|程式碼|りんご|リンゴ|ペン|ピンク|キューブ|積み|回転|[球杯]を回して|プロンプト|사과|펜|초록|녹색|노란|노랑|보라|분홍|검은|검정|큐브|회전|쌓아|프롬프트/.test(text) ||
      /\b(?:red|orange) cups?\b|\b(?:blue|white) balls?\b|[蓝白]色?球|[红橙橘]色?杯|[{}`<>]/.test(text)) unsupported()
  const steps = transfers(text)
  if (/\btoss\b|挥臂|揮臂|抛射|拋射|振って投げ|휘둘러/.test(text)) {
    const red=steps.find(s=>s.ball==='red'&&s.cup==='white')
    if (!red) throw new PolicyError('A toss requires the red ball and white cup.')
    if (/\d\s*(?:mm\b|cm\b|m\b|centimet|millimet|metre|meter|米)|高度|height|높이|高さ/.test(text)) {
      throw new PolicyError('A toss has a fixed swing. Remove the requested height or choose a drop.')
    }
    red.motion='toss'
    return tossPolicy(steps,{height:height(text),retries:retries(text),onBlocked:obstruction(text)})
  }
  const base = twin || steps.some(s => s.cup === 'blue') ? moving : stationary
  return parsePolicy({
    ...base, steps, height: height(text), retries: retries(text), onBlocked: obstruction(text),
  })
}
