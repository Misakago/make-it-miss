export const languages={en:'English','zh-CN':'简体中文','zh-TW':'繁體中文',ja:'日本語',ko:'한국어'} as const
export type Lang=keyof typeof languages
const order=Object.keys(languages) as Lang[]
const key='make-it-miss.language'
function detect():Lang {
  let saved=''
  try{saved=localStorage.getItem(key)??''}catch{}
  for(const l of [new URLSearchParams(location.search).get('lang'),saved,...navigator.languages]){
    if(!l)continue
    if(/^zh/i.test(l))return /tw|hk|mo|hant/i.test(l)?'zh-TW':'zh-CN'
    const country=l.slice(0,2).toLowerCase() as Lang
    if(order.includes(country))return country
  }
  return 'en'
}
export const lang=detect()
export function pick(next:Lang){
  if(!order.includes(next)||next===lang)return
  try{localStorage.setItem(key,next)}catch{}
  const url=new URL(location.href)
  url.searchParams.set('lang',next)
  location.replace(url)
}
const copy={
  headline:['Five tasks. 4,050 bytes.','五项任务，4,050 字节','五項任務，4,050 位元組','5つのタスク、4,050バイト','다섯 과제, 4,050바이트'],
  intro:['One controller. All it sees is RGB.','同一个控制程序，只看 RGB 画面。','同一個控制程式，只看 RGB 畫面。','1つの制御プログラム。入力はRGB画像だけ。','제어 프로그램 하나가 RGB 영상만 보고 움직입니다.'],
  shoves:['Recover after a push','推乱后复位','推亂後復位','押された文字を戻す','흐트러진 글자 복구'],
  cube:['Turn the cube','双手转魔方','雙手轉魔方','キューブを回す','큐브 회전'],
  pens:['Stand up two markers','双笔竖插','雙筆直立入筒','ペンを2本立てる','펜 두 자루 꽂기'],
  earbuds:['Put the earbuds away','耳机入盒','耳機入盒','イヤホンをしまう','이어폰 넣기'],
  letters:['Arrange JEPA','拼出 JEPA','排出 JEPA','JEPAを並べる','JEPA 배열'],
  shovesHint:['Watch the first two letters slide away. The gripper looks again after each placement and returns for the displaced pieces.','留意先摆好的两个字母。它们会被推开。夹爪每放好一块就重新拍照，再回来纠正偏移。','留意先排好的兩個字母。它們會被推開。夾爪每放好一塊就重新拍照，再回來歸位。','最初の2文字が押し出されます。置くたびに撮影し、ずれた文字をつかみ直します。','먼저 놓은 글자 두 개가 밀려납니다. 집게는 한 글자를 놓을 때마다 다시 보고 밀려난 글자를 제자리로 옮깁니다.'],
  cubeHint:['One hand braces the lower layers. The other turns the top face 90°. Watch the side colors line up.','一只手固定下两层，另一只手把顶面转过 90°。留意侧面色块对齐的瞬间。','一隻手固定下兩層，另一隻手將頂面轉動 90°。留意側面色塊對齊的瞬間。','片手で下の2段を支え、もう片方で上面を90°回します。側面の色に注目してください。','한 손은 아래 두 층을 잡고 다른 손은 윗면을 90° 돌립니다. 옆면의 색이 맞춰지는 순간을 보세요.'],
  pensHint:['Both markers start flat. The wrist lifts the second one high enough to turn it without knocking the first one over.','两支笔平放开局。第二支要先举高再翻转，才能避开已插好的第一支。','兩支筆平放開局。第二支要先舉高再翻轉，才能避開已插好的第一支。','横向きのペンを2本、同じ筒に立てます。2本目は1本目に当たらない高さまで上げてから回します。','누운 펜 두 자루를 같은 통에 꽂습니다. 두 번째 펜은 첫 번째 펜을 건드리지 않도록 높이 들어 돌립니다.'],
  earbudsHint:['The speaker openings and stems tell left from right. Both earbuds have to sit in their own wells before the lid closes.','通过声孔和耳机柄的相对位置区分左右。两只都要插对槽，才能合盖。','透過聲孔和耳機柄的相對位置分辨左右。兩隻都要放對槽，才能闔蓋。','音孔と軸の位置から左右を判別します。両方を正しい穴に入れてからふたを閉じます。','소리 구멍과 줄기의 위치로 좌우를 구분합니다. 양쪽을 제자리에 넣은 뒤 뚜껑을 닫습니다.'],
  lettersHint:['The paint changes every run. The controller reads the strokes, then grips along the long axis to keep nearby pieces clear.','字母每局随机换色。程序从笔画认字，沿长边夹取，避开相邻字母。','字母每局隨機換色。程式從筆畫辨識字母，沿長邊夾取，避開相鄰字母。','色は毎回変わります。文字の形を読み取り、隣に触れないよう長い方向から挟みます。','색은 매번 바뀝니다. 글자 모양을 읽고 이웃한 글자를 건드리지 않게 긴 축을 따라 집습니다.'],
  standard:['Standard','常规','一般','通常','기본'],
  shifted:['Shifted start','起点扰动','起點擾動','初期位置を変更','시작 위치 변형'],
  fresh:['Run a new layout','随机新开局','隨機新開局','別の配置で実行','새 배치 실행'],
  transfer:['First run downloads about 27 MB, including OpenCV from jsDelivr. Runs on this device.','首次运行下载约 27 MB，含来自 jsDelivr 的 OpenCV。仿真在本机运行。','首次執行下載約 27 MB，含來自 jsDelivr 的 OpenCV。模擬在本機執行。','初回はjsDelivrのOpenCVを含む約27 MBを取得します。実行は端末内です。','처음에는 jsDelivr의 OpenCV를 포함해 약 27 MB를 다운로드합니다. 이 기기에서 실행됩니다.'],
  simulation:['MuJoCo simulation','MuJoCo 仿真','MuJoCo 模擬','MuJoCo シミュレーション','MuJoCo 시뮬레이션'],
  study:['See what changed','看看改了哪里','看看改了哪裡','変更点を見る','수정 내용 보기'],
  method:['How it learned','学习过程','學習過程','学習の過程','학습 과정'],
  results:['Results','评测结果','評測結果','評価結果','평가 결과'],
  policy:['Controller','控制程序','控制程式','制御コード','제어 코드'],
  code:['Read the code','查看代码','檢視程式碼','コードを見る','코드 보기'],
  original:['Original throw demo','原版投掷实验','原版投擲實驗','投てきデモへ','기존 던지기 실험'],
  inputs:['Camera input','相机输入','相機輸入','カメラ入力','카메라 입력'],
  main:['Perspective','全景','全景','全体','전체'],
  top:['Overhead','俯视','俯視','真上','위에서'],
  close:['Close-up','特写','特寫','接写','확대'],
  orbit:['Orbit','环绕','環繞','周回','회전'],
  custom:['Free view','自由视角','自由視角','自由視点','자유 시점'],
  play:['Play','播放','播放','再生','재생'],
  pause:['Pause','暂停','暫停','一時停止','일시 정지'],
  restart:['Restart','从头播放','從頭播放','最初から再生','처음부터 재생'],
  progress:['Playback position','播放进度','播放進度','再生位置','재생 위치'],
  speed:['Playback speed','播放速度','播放速度','再生速度','재생 속도'],
  view:['View','视角','視角','視点','시점'],
  drag:['Drag to rotate','拖动旋转视角','拖曳旋轉視角','ドラッグで回転','드래그하여 회전'],
  dismiss:['Close','关闭','關閉','閉じる','닫기'],
  theme:['Change theme','切换明暗模式','切換明暗模式','テーマ切り替え','테마 전환'],
  language:['Language','语言','語言','言語','언어'],
  actions:['moves','次动作','次動作','動作','동작'],
  photos:['images','张图','張圖','画像','이미지'],
  example:['Recorded example','示例回放','範例回放','記録済みの例','기록된 예시'],
  local:['Browser run','本机仿真','本機模擬','ブラウザ実行','브라우저 실행'],
  runtime:['Loading Python…','正在加载 Python…','正在載入 Python…','Python を読み込み中…','Python 불러오는 중…'],
  vision:['Loading OpenCV…','正在加载 OpenCV…','正在載入 OpenCV…','OpenCV を読み込み中…','OpenCV 불러오는 중…'],
  compute:['Running the controller…','正在运行控制程序…','正在執行控制程式…','制御コードを実行中…','제어 코드 실행 중…'],
  retry:['The new run could not start. Check your connection and WebGL support. The recording is still available.','未能启动新开局，请检查网络和 WebGL 支持。仍可观看示例。','無法啟動新開局，請檢查網路和 WebGL 支援。仍可觀看範例。','実行できませんでした。通信とWebGL対応をご確認ください。記録は引き続き再生できます。','새 실행에 실패했습니다. 네트워크와 WebGL 지원을 확인하세요. 기록된 예시는 계속 볼 수 있습니다.'],
  pass:['Passed','通过','通過','成功','통과'],
  fail:['Missed','未通过','未通過','未達','실패'],
  seed:['Seed','种子','種子','シード','시드'],
  link:['Copy link','复制链接','複製連結','リンクをコピー','링크 복사'],
  copied:['Link copied','已复制链接','已複製連結','リンクをコピーしました','링크 복사됨'],
  exampleBack:['Back to example','回到示例','回到範例','例に戻る','예시로 돌아가기'],
  layout:['Layout','布局','配置','配置','배치'],
  push:['Push','推移','推移','押し出し','밀기'],
  check:['New image','重新观察','重新觀察','再撮影','새 이미지'],
  next:['Next task','下一项','下一項','次のタスク','다음 과제'],
  github:['Source','源码','原始碼','ソース','소스 코드'],
  notices:['Notices','第三方声明','第三方聲明','ライセンス','라이선스'],
} as const
export type Key=keyof typeof copy
export const t=(name:Key):string=>copy[name][order.indexOf(lang)]
