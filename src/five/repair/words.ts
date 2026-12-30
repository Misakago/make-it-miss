import {lang,languages} from '../words'

const index=Object.keys(languages).indexOf(lang)
export const repairLabel=['Why one trial failed','复盘唯一失手','回顧唯一失敗案例','唯一の失敗を検証','유일한 실패 분석'][index]
const copy={
  title:['How E and P became a J','为什么 E 和 P 被看成了 J？','為什麼把 E 和 P 看成 J？','EとPがJに見えた理由','E와 P가 J로 보인 이유'],
  intro:['After two pushes, E and P touched in the image. The original code read their combined outline as another J. The revision separates colors before reading the strokes.','两次推移后，画面里的 E 和 P 连在了一起。原程序把合并的轮廓认成了另一个 J。修订版先分色，再读笔画。','兩次推移後，畫面裡的 E 和 P 連在一起。原程式把合併的輪廓認成了另一個 J。修訂版先分色，再讀筆畫。','2回押された後、画像上でEとPがつながりました。元のコードはその輪郭をもう一つのJと判定。修正版は色で分けてから字形を読みます。','두 번 밀린 뒤 이미지에서 E와 P가 맞닿았습니다. 원래 코드는 붙은 윤곽을 또 하나의 J로 읽었습니다. 수정판은 색으로 나눈 다음 획을 읽습니다.'],
  sensor:['Camera','相机原图','相機原圖','入力画像','카메라'],
  contours:['Outlines','轮廓对照','輪廓對照','輪郭比較','윤곽 비교'],
  playback:['Replay','动作回放','動作重播','動作再生','동작 재생'],
  original:['Original','原程序','原程式','元のコード','원본'],
  revised:['Revised','修订版','修訂版','修正版','수정판'],
  merged:['One outline · read as J','一个轮廓 · 误读为 J','一個輪廓 · 誤讀為 J','一つの輪郭 · Jと誤認','윤곽 한 개 · J로 오인'],
  apart:['Two outlines · E first','两个轮廓 · 先夹 E','兩個輪廓 · 先夾 E','二つの輪郭 · 先にE','윤곽 두 개 · E 먼저'],
  rawAlt:['The same fifth RGB photo. Green E and yellow P touch below J and A.','两版共用的第五张 RGB 图像。绿色 E 和黄色 P 在 J、A 下方相接。','兩版共用的第五張 RGB 影像。綠色 E 和黃色 P 在 J、A 下方相接。','共通の5枚目の画像。JとAの下で緑のEと黄色のPが接触しています。','공통으로 받은 다섯 번째 사진. J와 A 아래에서 초록색 E와 노란색 P가 맞닿아 있습니다.'],
  fifth:['Same RGB frame · #5','同一张 RGB 图 · 第 5 张','同一張 RGB 影像 · 第 5 張','同じ RGB 画像 · 5 枚目','동일한 RGB 이미지 · 5번째'],
  target:['Grip target','夹取中心','夾取中心','把持位置','집는 지점'],
  compare:['Play both moves','同步看动作','同步看動作','両方の動きを再生','두 동작 비교 재생'],
  outcome:['See the ending','查看结局','查看結果','結果を見る','결과 보기'],
  split:['First different move','首次动作分歧','首次動作分歧','動きが分かれる瞬間','처음 달라진 동작'],
  final:['The original fingers pressed different letters on six attempts. The revision gripped E, then P.','原程序连续六次让两指分别碰到不同字母。修订版先夹回 E，再夹回 P。','原程式連續六次讓兩指分別碰到不同字母。修訂版先夾回 E，再夾回 P。','元のコードでは6回とも指が別々の文字に触れました。修正版はE、次にPをつかんで戻しました。','원본에서는 여섯 번 모두 두 손가락이 서로 다른 글자에 닿았습니다. 수정판은 E부터 집고 P도 제자리에 놓았습니다.'],
  score:['Original score unchanged','原测成绩不变','原測成績不變','元の成績は変更なし','기존 점수 유지'],
  scope:['The change came after testing. This retry on a known failure is excluded from the score.','测试后才改动代码。重跑的是已知失败案例，不计入成绩。','測試後才修改程式。重跑的是已知失敗案例，不列入成績。','修正は評価後です。既知の失敗例の再試行は成績に含めません。','평가 후 코드를 수정했습니다. 이미 확인한 실패 사례의 재시도는 점수에 포함하지 않습니다.'],
  patch:['Code change','代码改动','程式碼變更','コードの変更','코드 변경'],
  logic:['If fewer than four outlines remain, group visible pixels by hue and find the outlines again. Colors are shuffled, so the same stroke checks still identify the letters.','轮廓少于四个时，按色相把可见像素分组，再提取轮廓。每局颜色随机分配，识别字母仍靠原来的笔画检查。','輪廓少於四個時，依色相將可見像素分組，再取出輪廓。每局顏色隨機分配，仍用原本的筆畫檢查辨識字母。','輪郭が4個未満なら、色相ごとに画素を分けて輪郭を取り直します。色の割り当ては毎回変わるので、文字は元と同じ字形検査で判別します。','윤곽이 네 개보다 적으면 색상별로 픽셀을 나눈 뒤 윤곽을 다시 찾습니다. 색은 매번 무작위로 정해지므로 기존의 획 검사로 글자를 식별합니다.'],
  evidence:['Inputs and measurements','输入与实测数据','輸入與實測資料','入力と測定値','입력 및 측정값'],
  matched:['The revision reused the first five RGB images after a pose check at each shot. The two 40 ms pushes and the first 37 commands were identical. Move 38 was the first difference.','逐次确认物体和相机姿态一致后，修订版复用了前五张 RGB 图像。两次 40 毫秒推力和前 37 条指令完全相同。第 38 条指令首次不同。','逐次確認物體和相機姿態一致後，修訂版沿用前五張 RGB 影像。兩次 40 毫秒的外力和前 37 條指令完全相同。第 38 條指令首次不同。','撮影ごとに姿勢の一致を確認し、修正版でも最初の5枚のRGB画像を使いました。40ミリ秒の外力2回と最初の37指令は同じです。38番目の指令で初めて違いが出ます。','촬영마다 자세가 일치하는지 확인한 후 처음 다섯 장의 RGB 이미지를 수정판에도 사용했습니다. 두 번의 40밀리초 외력과 처음 37개 명령은 같습니다. 38번째 명령부터 달라졌습니다.'],
  scoreError:['Final error','终点偏差','終點誤差','最終誤差','최종 오차'],
  source:['Original record','原始记录','原始紀錄','元の記録','원본 기록'],
  verify:['Verification script','核验脚本','核對程式','検証スクリプト','검증 스크립트'],
  fresh:['Try a new layout','新开局','換個新布局','別の配置で試す','새 배치로 실행'],
  retry:['Run revision · #1372','用修订版重跑 #1372','用修訂版重跑 #1372','修正版で #1372 を実行','수정판으로 #1372 실행'],
  browser:['After running the revision, switch to 4,050 B to try the original on the same layout. Local rendering can change the result.','运行修订版后，切到 4,050 字节即可用原版重跑同一开局。本机渲染可能影响结果。','執行修訂版後，切到 4,050 位元組即可用原版重試同一配置。本機算繪可能影響結果。','修正版を実行した後に 4,050 B に切り替えると、同じ配置で初版を試せます。描画の違いで結果が変わる場合があります。','수정판 실행 후 4,050 B로 전환하면 같은 배치에서 원본을 실행합니다. 기기별 렌더링 차이로 결과가 달라질 수 있습니다.'],
  nextTest:['Revision test results','修订版测试结果','修訂版測試結果','修正版の評価結果','수정판 평가 결과'],
  unavailable:['Could not verify this recording.','此回放未能通过校验。','無法核對這份紀錄。','記録を検証できませんでした。','기록을 검증할 수 없습니다.'],
} as const
export const r=(key:keyof typeof copy):string=>copy[key][index]
