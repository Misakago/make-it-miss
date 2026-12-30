// Run with node tools/rewrite/captions.mjs. Times are edit milliseconds,
// not the MuJoCo clock. Each row contains en, zh-CN, zh-TW, ja and ko.
import assert from 'node:assert/strict'
import {mkdirSync, writeFileSync} from 'node:fs'

const locales=['en','zh-CN','zh-TW','ja','ko']
const folder=new URL('../../out/v2/captions/',import.meta.url)

// Take 2. Lead the opening word by 160 ms and hold each phrase through
// its short trailing pause. Brackets distinguish cues from spoken words.
const voice=[
  [0,
    '[Music] One miss, and my browser\nrewrote the robot’s code.',
    '［音乐］只失手了一次，\n我的浏览器就改写了机械臂的代码。',
    '［音樂］只失手了一次，\n我的瀏覽器就改寫了機械手臂的程式。',
    '［音楽］一度外したら、ブラウザが\nロボットのコードを書き換えた。',
    '[음악] 한 번 빗나갔더니\n브라우저가 로봇 코드를 다시 썼어요.'],
  [3530,
    'It got better at predicting\nthe cup’s motion.',
    '它把杯子的运动预测得更准了。\n［晚了 140 毫秒松手］',
    '它更能準確預測杯子的移動。\n［晚了 140 毫秒鬆手］',
    'カップの動きの予測が正確になった。\n［140ミリ秒遅く放す］',
    '컵의 움직임을 더 정확히 예측했어요.\n[140밀리초 늦게 놓음]'],
  [5740,
    'I copied the delay. Same catch.\n[Both 140 ms later.]',
    '我试着固定延迟 140 毫秒。\n一样接住了。',
    '我試著固定延遲 140 毫秒。\n一樣接住了。',
    '同じだけ待たせてみた。\nやっぱり入った。',
    '똑같이 140밀리초 기다려 봤어요.\n이번에도 들어갔죠.'],
  [7910,
    'Then I added a second ball\nand reversed both cups.',
    '接着我又加了一颗球，\n让两只杯子都反向移动。',
    '接著我又加了一顆球，\n讓兩個杯子都反向移動。',
    '次はボールをもう一つ加えて、\n両方のカップの動きを逆にした。',
    '이번엔 공을 하나 더 넣고\n두 컵의 이동 방향을 뒤집었어요.'],
  [10500,
    '[Two clicks. New rule first.]',
    '［两声轻响，新规则先松手］',
    '［兩聲輕響，新規則先鬆手］',
    '［カチッと2回。新ルールが先に放す］',
    '[딸깍 두 번. 새 규칙이 먼저 놓음]'],
  [12240,
    'The delay missed.\n[130.3 mm off.]',
    '固定延迟，没进。\n［偏了 130.3 毫米］',
    '固定延遲，沒進。\n［偏了 130.3 毫米］',
    '待たせたら外れた。\n［誤差130.3 mm］',
    '기다리니 빗나갔죠.\n[오차 130.3 mm]'],
  [13640,
    'The new rule?\nLess than a millimeter off. [0.95 mm]',
    '新规则呢？\n偏差不到一毫米。［0.95 毫米］',
    '新規則呢？\n誤差不到一毫米。［0.95 毫米］',
    '新ルールは？\nずれは1ミリ未満。［0.95 mm］',
    '새 규칙은요?\n오차가 1 mm도 안 돼요. [0.95 mm]'],
]

// The instrumental cut keeps the same pictures. Describe the code change,
// matched practice throws and the later comparison on two-ball start 012.
const music=[
  [0,
    '[Music] A simulated throw misses.',
    '［音乐］仿真中，红球没进杯。',
    '［音樂］模擬中，紅球沒進杯。',
    '［音楽］シミュレーションで球が外れる。',
    '[음악] 모의 실험에서 공이 빗나간다.'],
  [1500,
    'The browser tests six forecasts\nand edits the code.',
    '浏览器测试了六种预测方法，\n改写了抛球代码。',
    '瀏覽器測試六種預測方法，\n改寫了拋球程式。',
    'ブラウザが6通りの予測を試し、\nコードを書き換える。',
    '브라우저가 예측법 6가지를 시험해\n코드를 고친다.'],
  [3500,
    'The new rule lets go 140 ms later.\n[Thud]',
    '新规则晚了 140 毫秒松手。\n［咚，球进了］',
    '新規則晚了 140 毫秒鬆手。\n［咚，球進了］',
    '新ルールでは140ミリ秒遅く放す。\n［コトンと入る］',
    '새 규칙은 140밀리초 늦게 놓는다.\n[툭, 공이 들어간다]'],
  [5500,
    'A fixed delay works too.\nBoth land 5.6 mm off center.',
    '固定延迟也接住了。\n两球都偏离杯口中心 5.6 毫米。',
    '固定延遲也接住了。\n兩球都偏離杯口中心 5.6 毫米。',
    '同じだけ待たせても入る。\nどちらも中心から5.6 mmのずれ。',
    '그만큼 기다려도 들어간다.\n두 경우 모두 오차 5.6 mm.'],
  [7650,
    'Trial 012. The orange ball\nlands in the blue cup.',
    '第 012 场，橙球落入蓝杯。',
    '第 012 場，橘球落入藍杯。',
    '試行012。オレンジの球が\n青いカップに入る。',
    '실험 012. 주황색 공이\n파란 컵에 들어간다.'],
  [9370,
    'Both cups reverse.',
    '两只杯子同时反向。',
    '兩個杯子同時反向。',
    '両方のカップが反転。',
    '두 컵이 방향을 바꾼다.'],
  [10500,
    'Shift vs. original\nFixed +140 ms · New −10 ms',
    '相对原规则的松手时间\n固定 +140 ms · 新规则 −10 ms',
    '相較原規則的鬆手時間\n固定 +140 ms · 新規則 −10 ms',
    '元の放球時刻との差\n固定 ＋140 ms・新ルール −10 ms',
    '기존 규칙과 시차\n고정 +140 ms · 새 규칙 −10 ms'],
  [12240,
    'Fixed delay misses. 130.3 mm off.\nNew rule, 0.95 mm off.',
    '固定延迟投偏了 130.3 毫米。\n新规则只偏了 0.95 毫米。',
    '固定延遲投偏了 130.3 毫米。\n新規則只偏了 0.95 毫米。',
    '固定では130.3 mmずれて外れた。\n新ルールは0.95 mm差。',
    '고정하면 130.3 mm 빗나간다.\n새 규칙은 오차 0.95 mm.'],
  [14250,
    'Same new rule. Both balls caught.',
    '沿用新规则，两颗球都进了。',
    '沿用新規則，兩顆球都進了。',
    '同じ新ルールで両方とも入った。',
    '같은 새 규칙으로 두 공 모두 성공.'],
]

// Trial 002 cuts away while the original is still waiting. Both eventually
// score. The chart compares only the 111 paired releases, not all 120 runs.
const transfer=[
  [0,
    '[Music] Did it just learn\nto wait 140 ms?',
    '［音乐］它只学会了等 140 毫秒吗？',
    '［音樂］它只學會了等 140 毫秒嗎？',
    '［音楽］覚えたのは\n140ミリ秒待つことだけ？',
    '[음악] 고작 140밀리초\n기다리는 법만 배웠을까?'],
  [2000,
    'Trial 011. The new rule\nreleases 150 ms later.',
    '第 011 场，新规则比原规则\n晚了 150 毫秒松手。',
    '第 011 場，新規則比原規則\n晚了 150 毫秒鬆手。',
    '試行011。新ルールのほうが\n150ミリ秒遅く放す。',
    '실험 011. 새 규칙이\n150밀리초 늦게 놓는다.'],
  [4000,
    'Original misses.\n[Thud] New rule scores.',
    '原规则投偏了。\n［咚］新规则接住了。',
    '原規則投偏了。\n［咚］新規則接住了。',
    '元のルールは失敗。\n［コトン］新ルールは成功。',
    '원래 규칙은 실패.\n[툭] 새 규칙은 성공.'],
  [5500,
    'Trial 002. The new rule\nreleases 4.40 s earlier.',
    '第 002 场，新规则反而\n早了 4.40 秒松手。',
    '第 002 場，新規則反而\n早了 4.40 秒鬆手。',
    '試行002。今度は新ルールのほうが\n4.40秒早く放す。',
    '실험 002. 이번엔 새 규칙이\n4.40초 먼저 놓는다.'],
  [7500,
    'Both eventually score.',
    '这场最后两边都接住了。',
    '這場最後兩邊都接住了。',
    '最終的にはどちらも成功。',
    '결국 양쪽 모두 성공한다.'],
  [9000,
    '111 of 120 runs reach the red throw.\n20 earlier · 16 same · 75 later',
    '120 场中有 111 场抛出了红球。\n20 场提前，16 场不变，75 场推迟。',
    '120 場中有 111 場拋出了紅球。\n20 場提前，16 場不變，75 場延後。',
    '120回中111回で赤い球を投げた。\n早い20回・同じ16回・遅い75回',
    '120회 중 111회에서 빨간 공을 던졌다.\n일찍 20회 · 동일 16회 · 늦게 75회'],
]

function stamp(ms){
  return new Date(ms).toISOString().slice(11,23).replace('.',',')
}

function width(line){
  return [...line].reduce((sum,c)=>sum+(/[\u2e80-\u9fff\uac00-\ud7af\uff00-\uffef]/u.test(c)?2:1),0)
}

function subtitles(name,rows,duration){
  assert.equal(rows[0][0],0)
  return locales.map((locale,i)=>{
    const file=name+'.'+locale+'.srt'
    let longest=0
    const cues=rows.map((row,j)=>{
      assert.equal(row.length,locales.length+1)
      const from=row[0],to=(rows[j+1]?.[0]??duration)-1
      assert.ok(Number.isInteger(from)&&to-from>=999)
      const body=row[i+1],lines=body.split('\n')
      assert.ok(lines.length<=2&&lines.every(s=>s&&s===s.trim()),file)
      for(const line of lines){
        longest=Math.max(longest,width(line))
        assert.ok(width(line)<=38,file+' ('+width(line)+') '+line)
      }
      return [j+1,stamp(from)+' --> '+stamp(to),body].join('\n')
    })
    return {file,longest,text:cues.join('\n\n')+'\n'}
  })
}

const files=[
  ...subtitles('one-miss',voice,16000),
  ...subtitles('one-miss-music',music,16000),
  ...subtitles('same-rule',transfer,12000),
]
mkdirSync(folder,{recursive:true})
for(const {file,longest,text} of files){
  writeFileSync(new URL(file,folder),text,'utf8')
  console.log(file,longest+' columns max')
}
