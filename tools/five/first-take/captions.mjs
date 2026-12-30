import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'

export const languages=['en','zh-CN','zh-TW','ja','ko']
export const marks=[0,2400,4800,6000,7200,9600,11200,12600,13800,15999]
const tasks=[
  ['Cube','方块','方塊','キューブ','큐브'],
  ['Pens','双笔','雙筆','ペン','펜'],
  ['Earbuds','耳机','耳機','イヤホン','이어버드'],
  ['Letters','字母拼排','字母拼排','文字並べ','글자 배열'],
  ['Shoves','推力扰动','推力擾動','外力への対応','밀림 복구'],
]
const copy=[
  ['[Music] First shifted run of each task.','[音乐] 五项任务，各取偏移组首局。','[音樂] 五項任務，各取偏移組首局。',
   '[音楽] 初期位置を変えた５課題の初回。','[음악] 다섯 과제의 변형 배치 첫 시도.'],
  ['One RGB policy puts both pens in.','同一套 RGB 程序，两支笔入杯。','同一套 RGB 程式，兩支筆入杯。',
   '同じRGB制御でペンを２本入れる。','같은 RGB 프로그램으로 펜 두 개를 넣는다.'],
  ['The full program takes 4,740 bytes.','整套程序共 4,740 字节。','整套程式共 4,740 位元組。',
   '全コードで4,740バイト。','전체 프로그램은 4,740바이트.'],
  ['[Click] The case shuts.','[咔嗒声] 耳机盒合上。','[喀噠聲] 耳機盒闔上。',
   '[カチッ] ふたが閉まる。','[딸깍] 뚜껑이 닫힌다.'],
  ['It identifies the task from pixels.','只看图像识别任务，无需任务编号。','只看影像辨識任務，無須任務編號。',
   '画像だけで課題を見分ける。','과제 번호 없이 사진으로 판단한다.'],
  ['[Two impacts] The letters slide.','[两声撞击] 字母被推开。','[兩聲撞擊] 字母被推開。',
   '[衝撃音２回] 文字がずれる。','[충격음 두 번] 글자가 밀려난다.'],
  ['Check the next image.','再看一张图。','再看一張圖。',
   '次の画像を確認。','다음 사진으로 확인.'],
  ['Back in place.','放回原位。','放回原位。',
   '元の位置に戻す。','제자리로 복구.'],
]
function lines({clips,ledger,dev}){
  const min=ledger?.minimum
  const each=min?.toLocaleString('en-US'),total=ledger?.episodes.toLocaleString('en-US')
  const end=dev?
    ['Rehearsal only.','仅为开发演练。','僅為開發演練。','開発用の試行。','개발용 시연.']:
    ledger.passed===ledger.episodes?
    ['All '+total+' passed. '+each+' in each of 10 groups.',
     '十组各 '+each+' 局，'+total+' 局全部通过。',
     '十組各 '+each+' 局，'+total+' 局全數通過。',
     '10群、各'+each+'回。全'+total+'回成功。',
     '10개 그룹 각 '+each+'회, 총 '+total+'회 모두 성공.']:
    ['Lowest of 10 groups · '+min+'/5,000',
     '十组中最低通过数为 '+min+'/5,000。','十組中最低通過數為 '+min+'/5,000。',
     '10群の最低成功数は'+min+'/5,000。','10개 그룹 중 최저 성공 수 '+min+'/5,000.']
  return [...copy.map((row,n)=>{
    const i=[0,1,2,2,3,4,4,4][n],clip=clips[i]
    if(clip.ok)return row
    const suffix=clip.missing?[' replay unavailable.','缺回放。','缺回放。','の記録なし。',' 기록 없음.']:
      [' trial failed.','未通过。','未通過。','は失敗。',' 실패.']
    return tasks[i].map((name,j)=>name+suffix[j])
  }),end]
}
const stamp=n=>'00:00:'+String(Math.floor(n/1000)).padStart(2,'0')+'.'+String(n%1000).padStart(3,'0')
export function captions(out,source){
  const rows=lines(source),dir=join(out,'captions')
  mkdirSync(dir,{recursive:true})
  for(const [i,key] of languages.entries()){
    const cues=rows.map((r,n)=>{
      const text=r[i]
      const width=[...text].reduce((w,c)=>w+(c.codePointAt(0)>255?2:1),0)
      assert(width<=48&&text.trim()===text&&!text.includes('\n'),text)
      return (n+1)+'\n'+stamp(marks[n])+' --> '+stamp(marks[n+1])+
        ' line:10% size:94% align:center\n'+text
    })
    writeFileSync(join(dir,key+'.vtt'),'WEBVTT\n\n'+cues.join('\n\n')+'\n')
  }
}
