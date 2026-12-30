// Caption sidecars for the square launch edit and its paired replay.
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'

const languages=['en','zh-CN','zh-TW','ja','ko']
const films=[
  ['make-it-miss',12_000,[
    [0,'Which cup?','进哪个杯子？','會進哪個杯子？','どっちのカップ？','어느 컵에 들어갈까요?'],
    [1000,'8.5 mm off center at the rim.','过杯沿时，离杯心 8.5 毫米。','通過杯緣時，距杯心 8.5 毫米。','縁を通過したとき、中心から 8.5 mm。','컵 입구에서 중심과의 거리 8.5 mm.'],
    [2000,'Earlier, the ball slips.','几秒前，橙球脱手了。','幾秒前，橘球滑落了。','その数秒前、ボールが滑り落ちる。','몇 초 전, 공이 미끄러집니다.'],
    [3000,'It regrips.','重新夹住。','重新夾住。','つかみ直す。','다시 잡습니다.'],
    [4000,'A wall goes up.','挡板升起。','擋板升起。','壁が上がる。','벽이 올라옵니다.'],
    [5500,'The arm clears it.','机械臂越过挡板。','機械臂越過擋板。','アームが壁を越える。','로봇 팔이 벽을 넘습니다.'],
    [6667,'One down.','第一球进了。','第一球進了。','1 個目が入った。','첫 번째 공이 들어갑니다.'],
    [7500,'Red is next.','轮到红球。','換紅球了。','次は赤。','다음은 빨간 공.'],
    [8500,'Both cups reverse.','两个杯子同时反向。','兩個杯子同時反向。','両方のカップが反転。','두 컵이 동시에 방향을 바꿉니다.'],
    [10000,'Make It Miss','Make It Miss','Make It Miss','Make It Miss','Make It Miss'],
    [11267,'[Gripper whirs]','[机械臂电机声]','[機械臂馬達聲]','[モーター音]','[모터 소리]'],
  ]],
  ['learned-throw',7500,[
    [0,'One miss. Six candidate rules.','一次失手，六条候选规则。','一次失手，六條候選規則。','1 回の失敗と 6 通りの候補。','한 번의 실패와 여섯 가지 후보 규칙.'],
    [1867,'The new rule opens the gripper\\n140 ms later.','新规则让夹爪晚 140 毫秒打开。','新規則讓夾爪晚 140 毫秒打開。','新しいルールで\\n放すのが 140 ミリ秒遅くなる。','새 규칙은 140 ms 늦게 공을 놓습니다.'],
    [3500,'The first throw clips the rim.','第一球擦到杯沿。','第一球擦到杯緣。','左のボールが縁に当たる。','왼쪽 공이 컵 가장자리에 부딪칩니다.'],
    [4200,'Offset at rim height\\n122.4 mm → 5.6 mm','过杯沿时的偏差\\n122.4 毫米 → 5.6 毫米','通過杯緣時的偏差\\n122.4 毫米 → 5.6 毫米','縁の高さでのずれ\\n122.4 mm → 5.6 mm','컵 입구 높이에서의 오차\\n122.4 mm → 5.6 mm'],
    [5800,'New throws, 86/96 → 96/96\\nHandwritten rule, 96/96','新场景 86/96 → 96/96\\n手写规则 96/96','新情境 86/96 → 96/96\\n手寫規則 96/96','新しい条件で 86/96 → 96/96\\n手書きのルールも 96/96','새 조건에서 86/96 → 96/96\\n직접 작성한 규칙도 96/96'],
  ]],
]
const stamp=ms=>new Date(ms).toISOString().slice(11,23).replace('.',',')
await mkdir('out/captions',{recursive:true})
for(const [film,duration,cues]of films){
  for(const [i,lang]of languages.entries()){
    const data=cues.map(([start,...words],index)=>{
      const end=cues[index+1]?.[0]??duration
      assert(words.length===languages.length && start<end)
      return [index+1,stamp(start)+' --> '+stamp(end-1),words[i].replaceAll('\\n','\n')].join('\n')+'\n'
    }).join('\n')
    await writeFile(`out/captions/${film}.${lang}.srt`,data)
  }
}
