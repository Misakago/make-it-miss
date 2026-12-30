// node tools/five/film/captions.mjs
// Spoken subtitles for the 16 s narrated cut. Times include short reading
// holds around the measured speech. Each row is one mobile-width thought.
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {root,frames,fps} from './cuts.mjs'

const locales=['en','ja','ko','zh-CN','zh-TW']
// Start and end in ms, WebVTT placement, then the five languages.
// Leave the camera inset at upper right and the byte count at upper left clear.
const center='size:94%'
const left='position:35% size:58%'
const right='position:74.5% size:49%'
const cues=[
  [100,2280,center,
    'Two shoves. Thirty-two failures.',
    '2回ずつ押すと、32回すべて失敗。',
    '두 번씩 밀자 32번 모두 실패.',
    '每轮推两下，32 轮全失败。',
    '每輪推兩下，32 輪全失敗。'],
  [2420,3980,center,
    'Codex rewrote the loop.',
    'Codex が制御ループを書き換えた。',
    'Codex가 제어 루프를 바꿨다.',
    'Codex 改写了控制循环。',
    'Codex 改寫了控制迴圈。'],
  [4050,4867,left,
    'Look again.',
    'もう一度見る。',
    '다시 보고',
    '再看一眼。',
    '再看一次。'],
  [4867,5940,left,
    'Fix what moved.',
    'ずれた文字を戻す。',
    '밀린 글자를 제자리로.',
    '把移位的字母放回去。',
    '把移位的字母放回去。'],
  [6050,7810,center,
    'Thirty-one recoveries.',
    '31回、元の位置に戻せた。',
    '31번은 제자리로 돌려놨다.',
    '31 轮成功复位。',
    '31 輪成功歸位。'],
  [8020,9400,center,
    'A few edits later,',
    '何度か手を加えて、',
    '몇 차례 더 고친 뒤',
    '又修改了几次，',
    '又修改了幾次，'],
  [9450,10690,right,
    'we froze the code.',
    'コードを固定した。',
    '코드를 확정했다.',
    '我们冻结了代码。',
    '我們凍結了程式碼。'],
  [10840,12020,right,
    'Four kilobytes.',
    '約4キロバイト。',
    '약 4킬로바이트.',
    '约 4 KB。',
    '約 4 KB。'],
  [12070,13880,center,
    'Five tasks. RGB only.',
    '課題は5つ。RGB画像だけ。',
    '과제는 5개. 입력은 RGB뿐.',
    '五项任务，只看 RGB 图像。',
    '五項任務，只看 RGB 影像。'],
  [14070,15800,center,
    'Fifty thousand trials.',
    '試行回数は5万回。',
    '총 5만 회 실험.',
    '共 5 万次试验。',
    '共 5 萬次試驗。'],
]

const duration=1000*frames/fps
assert.equal(duration,16000)
for(const [i,[a,b,placement,...translations]] of cues.entries()){
  assert(a>=(i?cues[i-1][1]:0)&&b<=duration&&b-a>=800)
  assert.equal(translations.length,locales.length)
  for(const phrase of translations){
    assert(phrase.trim()&&!/[\n\r<>&]/.test(phrase))
    // A conservative limit for single-line subtitles in the square frame.
    const units=Array.from(phrase).reduce((n,ch)=>n+(ch.codePointAt(0)<128?1:2),0)
    assert(units<=(placement===center?36:placement===left?22:18),'Caption too wide: '+phrase)
  }
}
const stamp=(ms,srt)=>new Date(ms).toISOString().slice(11,23).replace('.',srt?',':'.')
for(const srt of [false,true]){
  const dest=join(root,srt?'out':'public','five','captions')
  mkdirSync(dest,{recursive:true})
  for(const [i,locale] of locales.entries()){
    const body=cues.map(([a,b,placement,...words],index)=>{
      const pos=srt?'':' line:10% '+placement+' align:center'
      return (index+1)+'\n'+stamp(a,srt)+' --> '+stamp(b,srt)+pos+'\n'+words[i]
    }).join('\n\n')
    const source=srt?body+'\n':'WEBVTT\n\n'+body+'\n'
    writeFileSync(join(dest,locale+(srt?'.srt':'.vtt')),source,'utf8')
  }
}
