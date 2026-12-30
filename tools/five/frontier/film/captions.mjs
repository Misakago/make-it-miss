import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'

export const marks=[0,1600,3200,4000,5600,7200,9200,10400,11999]
export const locales=['en','zh-CN','zh-TW','ja','ko']
const common=[
  ['[Music] Two black dots turn white.',
   '[音乐] 两个声孔由黑变白。','[音樂] 兩個聲孔由黑變白。',
   '[音楽] ２つの黒い音孔を白くする。','[음악] 검은 소리 구멍 두 개를 흰색으로.'],
  ['123 of 798,720 pixels changed.',
   '这张图只变了 123 个像素。','這張圖只變了 123 個像素。',
   'この画像で変わったのは123画素。','이 사진에서 바뀐 건 123픽셀.'],
  ['128 tries. No move.',
   '128 局，零动作。','128 局，零動作。',
   '128回とも動かず。','128번 모두 멈췄다.'],
  ['Codex used stem position instead.',
   'Codex 改用耳机柄的位置判左右。','Codex 改用耳機柄的位置判左右。',
   'Codexが軸の位置で左右を判別。','Codex가 줄기 위치로 좌우를 가리게 했다.'],
  ['[Motor whirs] Same white dots.',
   '[电机声] 原局重跑，声孔仍为白色。','[馬達聲] 同一局重跑，聲孔仍為白色。',
   '[モーター音] 白いまま同じ配置で再試行。','[모터음] 같은 배치에서 흰색 그대로.'],
  ['The code grew from 4,405 to 4,740 bytes.',
   '程序从 4,405 增至 4,740 字节。','程式從 4,405 增至 4,740 位元組。',
   'コードは4,405から4,740バイトに。','코드는 4,405에서 4,740바이트로.'],
  ['[Click] Both in. Lid shut.',
   '[咔嗒声] 两只入座，合盖。','[喀噠聲] 兩隻就位，闔蓋。',
   '[カチッ] 両方収めてふたを閉じる。','[딸깍] 양쪽을 넣고 뚜껑을 닫았다.']
]
const replay=['Replay passed. 3 images, 22 moves.',
  '重跑通过。3 张图，22 个动作。','重跑通過。3 張圖，22 個動作。',
  '再試行は成功。画像3枚、動作22回。','재시도 성공. 사진 3장, 동작 22회.']
function fresh(scores){
  const a=scores.counts['earbuds-standard'],b=scores.counts['earbuds-ood']
  assert.equal(scores.denominator,1000)
  return ['New trials · '+a+'/1,000 and '+b+'/1,000',
    '另测各千局。常规 '+a+'，扰动 '+b+'。','另測各千局。一般 '+a+'，擾動 '+b+'。',
    '各千回で通常'+a+'、位置変更'+b+'回成功。',
    '각 천 번 중 기본 '+a+'회, 변형 '+b+'회 성공.']
}
const stamp=n=>'00:00:'+String(Math.floor(n/1000)).padStart(2,'0')+'.'+String(n%1000).padStart(3,'0')
export function captions(out,scores){
  const rows=[...common,scores?fresh(scores):replay]
  const dir=join(out,'captions')
  mkdirSync(dir,{recursive:true})
  for(const [i,locale] of locales.entries()){
    const cues=rows.map((r,n)=>{
      const text=r[i]
      const width=[...text].reduce((w,c)=>w+(c.codePointAt(0)>255?2:1),0)
      assert(width<=48&&text.trim()===text&&!text.includes('\n'),text)
      return (n+1)+'\n'+stamp(marks[n])+' --> '+stamp(marks[n+1])+
        ' line:10% size:94% align:center\n'+text
    })
    writeFileSync(join(dir,locale+'.vtt'),'WEBVTT\n\n'+cues.join('\n\n')+'\n')
  }
}

