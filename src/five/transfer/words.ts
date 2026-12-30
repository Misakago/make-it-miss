import {lang,languages} from '../words'
const index=Object.keys(languages).indexOf(lang)
export const transferLabel=['320 harder starts · 33 gains, 2 losses','320 个更难的开局 · 救回 33 局，退步 2 局','320 個更難的開局 · 挽回 33 局，退步 2 局','難しい初期配置320件で33件改善、2件悪化','더 어려운 배치 320개에서 33개 개선, 2개 퇴보'][index]
const copy={
  colorStage:['Split touching letters','拆开相连的字母','分開相連的字母','接した文字を分ける','맞닿은 글자 분리'],
  orderStage:['Change the pick order','改变抓取顺序','改變抓取順序','つかむ順を変える','집는 순서 변경'],
  secondTitle:['What happened to the two regressions?','上次退步的两局后来怎样了？','上次退步的兩局後來如何？','悪化した2件はどうなった？','이전보다 나빠진 두 사례는?'],
  orderNote:['Codex changed the program to prefer clear destinations and measure camera drift. We revisited all 320 known layouts. Letter contact dropped from 109 cases to zero.','Codex 改写了程序，优先选周围空旷的落点，并估计相机偏移。复测全部 320 个已知开局，字母相碰从 109 局降到 0 局。','Codex 改寫了程式，優先選周圍空曠的落點，並估計相機偏移。複測全部 320 個已知開局，字母相碰從 109 局降到 0 局。','Codex は空いた置き場所を優先し、カメラのずれを推定するように修正。既知の320件を再試行し、文字同士の接触は109件から0件に減りました。','Codex가 빈 공간을 우선하고 카메라 오차를 추정하도록 코드를 바꿨습니다. 같은 배치 320개를 다시 시험하니 글자 간 접촉이 109건에서 0건으로 줄었습니다.'],
  orderPick:['Compare the same three starts with the next program.','同样的三个开局，换新版程序再看。','同樣的三個開局，改用新版程式。','同じ3件で次のプログラムを比較。','같은 세 배치에서 다음 프로그램과 비교합니다.'],
  physical:['Same layout and push plan. Picking a different letter changes which piece gets pushed and when.','开局和推力计划相同。换了抓取顺序，受推的字母和时刻都可能改变。','開局和推力計畫相同。換了抓取順序，受推的字母和時間都可能改變。','初期配置と外力の計画は同じ。順番を変えると、押される文字や時刻が変わります。','배치와 외력 계획은 같습니다. 집는 순서에 따라 밀리는 글자와 시점이 바뀔 수 있습니다.'],
  orderLimit:['Known cases only. Across the 320 new pairs, none matched on both push targets and times. The two programs differed in several ways. On replay, minor camera differences left all earlier commands and scores unchanged.','这是已知案例复测。320 对中，没有一对的两次受推对象和时刻全部相同。两版程序改动不止一处。重渲染有少量像素差异，旧版指令和判分都没有变。','這是已知案例複測。320 對中，沒有一對的兩次受推對象和時間完全相同。兩版程式改動不只一處。重新算繪有些微像素差異，舊版指令與判分皆相同。','既知の事例の再検証です。押された文字と時刻が2回とも一致した組はありません。複数の変更が含まれます。再描画時に画像差が出ましたが旧版の指令と得点は全て一致しました。','이미 본 사례를 다시 시험했습니다. 320쌍 모두 두 번의 대상과 시점이 동시에 일치하지는 않았습니다. 프로그램은 여러 부분이 바뀌었습니다. 새 렌더링에 약간 차이가 있어도 기존 명령과 점수는 모두 일치했습니다.'],
  title:['Did the fix transfer?','换个场景也管用吗？','換個情境也有效嗎？','別の配置でも有効か','다른 배치에서도 효과가 있을까?'],
  notes:['In a separate test, both programs faced the same 320 new layouts. We widened the push angles from ±15.5° to ±60°.','独立测试中，两个程序使用相同的 320 个新开局。推力角度从约 ±15.5° 扩大到 ±60°。','獨立測試中，兩個程式使用相同的 320 個新開局。推力角度從約 ±15.5° 擴大到 ±60°。','別の試験で、両プログラムを同じ320通りの新しい配置で評価。押す方向を約±15.5°から±60°に広げました。','별도 시험에서 두 프로그램에 같은 새 배치 320개를 사용했습니다. 미는 각도를 약 ±15.5°에서 ±60°로 넓혔습니다.'],
  passed:['Passes','通过局数','通過局數','成功数','성공 횟수'],
  gains:['Gained','救回','挽回','改善','개선'],
  losses:['Lost','退步','退步','悪化','퇴보'],
  both:['Both passed','都通过','都通過','両方成功','모두 성공'],
  neither:['Both failed','都失败','都失敗','両方失敗','모두 실패'],
  pick:['Replay the first gain or either regression.','回放首个救回的案例，或两次退步。','重播第一個挽回的案例或兩次退步。','最初の改善例と悪化した2例を再生できます。','처음 개선된 사례와 퇴보한 두 사례를 재생할 수 있습니다.'],
  one:['The first program left E and P over 46 mm from their targets. The revision finished with all four upright and within 2 mm.','原版的 E 和 P 距目标均超过 46 毫米。修订版让四个字母全部正立，误差不到 2 毫米。','原版的 E 和 P 距目標都超過 46 毫米。修訂版讓四個字母全部正立，誤差不到 2 毫米。','元のEとPは目標から46 mm以上ずれました。修正版は4文字が正しい面を上にして2 mm以内に収まりました。','원본의 E와 P는 모두 46 mm 이상 빗나갔습니다. 수정판은 네 글자가 모두 올바른 면을 위로 하고 2 mm 안에 들어왔습니다.'],
  two:['The revision left P on its side. The last RGB frame of each rerun differed slightly. Commands and physical outcomes matched the archive.','修订版让 P 侧立。两次重放各自的最后一张 RGB 图与存档略有差异，动作和物理结果一致。','修訂版讓 P 側立。兩次重播各自的最後一張 RGB 圖與存檔略有差異，動作與物理結果一致。','修正版ではPが横向きに立ちました。両方とも再実行時の最後の画像が記録と異なりました。指令と物理結果は一致しています。','수정판에서 P가 옆으로 섰습니다. 두 재실행 모두 마지막 RGB가 기록과 약간 달랐지만 명령과 물리 결과는 일치했습니다.'],
  three:['Every letter was within 0.8 mm in the top view, but the revised controller had flipped E upside down. The judge caught the 180° tilt.','俯视时四个字母的误差都不到 0.8 毫米，修订版却让 E 翻了面。判分时测到了 180° 的倾斜。','俯視時四個字母的誤差都不到 0.8 毫米，修訂版卻讓 E 翻了面。評分時測到了 180° 的傾斜。','真上からの誤差は全て0.8 mm未満。しかし修正版ではEが裏返っていました。判定器は180°の傾きを検出しました。','위에서 본 오차는 모두 0.8 mm 미만이었지만 수정판에서 E가 뒤집혔습니다. 판정기가 180° 기울기를 감지했습니다.'],
  raw:['Inspect all 320 pairs','查阅全部 320 对原始记录','查閱全部 320 對原始紀錄','320組の記録を調べる','320쌍의 기록 보기'],
  pair:['Pair','配对编号','配對編號','組番号','쌍 번호'],
  limit:['These trials do not count toward either five-task result. Both versions received identical opening pixels and push plans.','这组测试不计入两轮五项成绩。每对开局的首张照片和推力计划完全相同。','這組測試不計入兩輪五項成績。每對開局的第一張照片和推力計畫完全相同。','この試験は2回の本評価とは別です。各組の最初の画像と外力の計画は同一です。','이 시험은 두 차례의 본 평가에 포함되지 않습니다. 첫 이미지와 밀기 계획은 각 쌍에서 동일합니다.']
} as const
export const w=(key:keyof typeof copy)=>copy[key][index]
