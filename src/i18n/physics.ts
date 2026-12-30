// English keys are the exact strings from the simulator, repair log and provider.
// Values are ordered zh-CN, zh-TW, ja, ko. Numbered slots contain numbers only.
export const physics: Record<string, [string, string, string, string]> = {
  // Playback and arm state
  'Ready': ['就绪', '就緒', '準備完了', '준비 완료'],
  'Approaching': ['靠近球', '靠近球', 'ボールに接近中', '공에 접근 중'],
  'Gripping': ['夹取中', '夾取中', '把持中', '공을 잡는 중'],
  'Lifting': ['抬起中', '抬起中', '持ち上げ中', '들어 올리는 중'],
  'Moving': ['移动中', '移動中', '移動中', '이동 중'],
  'Avoiding wall': ['避开挡板', '避開擋板', '障害物を回避中', '장애물 회피 중'],
  'Aiming': ['瞄准中', '瞄準中', '狙いを調整中', '조준 중'],
  'Releasing': ['松开夹爪', '鬆開夾爪', 'グリッパーを開放中', '그리퍼를 여는 중'],
  'In flight': ['球在下落', '球正在落下', 'ボールが落下中', '공이 떨어지는 중'],
  'Checking catch': ['确认是否接稳', '確認是否接穩', 'キャッチを確認中', '공을 받았는지 확인 중'],
  'Caught': ['接住了', '接住了', 'キャッチ成功', '받기 성공'],
  'Missed': ['没接住', '沒接住', 'キャッチ失敗', '받기 실패'],
  'Running': ['运行中', '執行中', '実行中', '실행 중'],
  'Paused': ['已暂停', '已暫停', '一時停止中', '일시 정지'],

  // Event names and details. Crossing the rim plane does not imply a catch.
  'grasp': ['夹住', '夾住', '把持', '잡기'],
  'lift': ['抬起', '抬起', '持ち上げ', '들어 올리기'],
  'blocked': ['路径受阻', '路徑受阻', '進路に障害物', '경로 막힘'],
  'clear': ['路径畅通', '路徑暢通', '進路確保', '경로 확보'],
  'release': ['发出松手指令', '發出鬆手指令', '開放指令', '놓기 명령'],
  'detach': ['球离开夹爪', '球離開夾爪', 'グリッパーから離脱', '그리퍼에서 분리'],
  'rim': ['杯口处水平偏差', '杯口處水平偏差', 'カップ上端での横ずれ', '컵 입구에서의 수평 오차'],
  'caught': ['接住', '接住', 'キャッチ成功', '받기 성공'],
  'slip': ['夹取失败', '夾取失敗', '把持失敗', '잡기 실패'],
  'retry': ['重新夹取', '重新夾取', '再把持', '다시 잡기'],
  'miss': ['失败', '失敗', '失敗', '실패'],
  'orange': ['橙球', '橘球', 'オレンジのボール', '주황색 공'],
  'red': ['红球', '紅球', '赤いボール', '빨간 공'],
  'blue': ['蓝杯', '藍杯', '青いカップ', '파란 컵'],
  'white': ['白杯', '白杯', '白いカップ', '흰 컵'],
  'wait': ['等待', '等待', '待機', '대기'],
  'retreat': ['后退', '後退', '後退', '후퇴'],
  'reroute': ['绕行', '繞行', '迂回', '우회'],

  // Trial outcomes and checks
  'Ball retained for 0.5 s': [
    '球在杯中稳住了 0.5 秒', '球在杯中穩定停留了 0.5 秒',
    'ボールがカップ内で 0.5 秒間安定しました', '공이 컵 안에서 0.5초 동안 안정적으로 머물렀습니다',
  ],
  'Ball outside pickup area': ['球超出抓取范围', '球超出抓取範圍', 'ボールが把持範囲外です', '공이 잡을 수 있는 범위를 벗어났습니다'],
  'Empty grasp': ['夹空了', '沒夾到球', 'ボールをつかめませんでした', '공을 잡지 못했습니다'],
  'Ball slipped': ['球从夹爪滑落', '球從夾爪滑落', 'ボールが滑り落ちました', '공이 그리퍼에서 미끄러졌습니다'],
  'Earlier ball escaped': ['先前接住的球掉出了杯子', '先前接住的球掉出杯外', '先に入ったボールがカップから出ました', '먼저 받은 공이 컵에서 빠져나왔습니다'],
  'Blocked path': ['挡板一直挡住去路', '擋板持續擋住去路', '障害物で先に進めませんでした', '장애물에 막혀 진행하지 못했습니다'],
  'No release window': ['没等到合适的松手时机', '沒等到合適的鬆手時機', '手放す条件が整いませんでした', '공을 놓을 조건이 충족되지 않았습니다'],
  'Ball did not cross the rim': ['球未降到杯口高度', '球未落到杯口高度', 'ボールがカップの縁の高さまで落ちませんでした', '공이 컵 입구 높이까지 내려오지 않았습니다'],
  'Missed cup': ['杯子没接住球', '杯子沒接住球', 'カップでボールを受け止められませんでした', '컵으로 공을 받지 못했습니다'],
  'Trial timed out': ['试验超时', '試驗逾時', '試行がタイムアウトしました', '실험 시간이 초과되었습니다'],
  'Same input': ['相同输入', '相同輸入', '同じ入力', '동일한 입력'],
  'Stationary': ['杯子静止', '杯子靜止', '静止したカップ', '정지한 컵'],
  'New starting point': ['新起点', '新起點', '別の開始位置', '새 출발점'],
  'Opposite direction': ['反向移动', '反向移動', '逆方向に移動', '반대 방향 이동'],
  'Curved path': ['曲线路径', '曲線路徑', '曲線軌道', '곡선 경로'],
  'Raised barrier': ['升起挡板', '升起擋板', '障害物が上昇', '올라오는 장애물'],

  // Local repairs
  'The gate stayed up. Lift the payload above the gate and continue to the target.': [
    '挡板一直没有落下。把球抬高，越过挡板后继续移向目标。',
    '擋板一直沒有降下。把球抬高，越過擋板後繼續移向目標。',
    '障害物が下がりませんでした。ボールを障害物より高く持ち上げ、目標まで運びます。',
    '장애물이 내려오지 않았습니다. 공을 장애물보다 높이 들어 목표까지 옮깁니다.',
  ],
  'The closest prediction was {v1} mm. Allow {v2} mm within the cup’s {v3} mm clearance.': [
    '预测偏差最小为 {v1} 毫米。杯口余量为 {v3} 毫米，将允许偏差放宽至 {v2} 毫米。',
    '預測偏差最小為 {v1} 公釐。杯口餘裕為 {v3} 公釐，將容許偏差放寬至 {v2} 公釐。',
    '予測した最小のずれは {v1} mm でした。カップの余裕幅 {v3} mm の範囲で、許容誤差を {v2} mm に広げます。',
    '예측한 최소 오차는 {v1} mm였습니다. 컵 입구의 여유 폭 {v3} mm 안에서 허용 오차를 {v2} mm로 늘립니다.',
  ],
  'Acceleration alone projected {v1} mm of travel. Require two steady readings before opening.': [
    '仅加速度一项就让预测位置偏移了 {v1} 毫米。连续两次读数稳定后再松手。',
    '光是加速度就讓預測位置偏移了 {v1} 公釐。連續兩次讀值穩定後再鬆手。',
    '加速度だけで予測位置が {v1} mm ずれました。測定値が 2 回続けて安定したらボールを離します。',
    '가속도만으로 예측 위치가 {v1} mm 달라졌습니다. 측정값이 두 번 연속 안정적일 때 공을 놓습니다.',
  ],

  // Model setup and network errors
  'Could not load the Panda collision model': [
    '无法加载 Panda 碰撞模型', '無法載入 Panda 碰撞模型',
    'Panda の衝突モデルを読み込めませんでした', 'Panda 충돌 모델을 불러오지 못했습니다',
  ],
  'Enter a complete HTTPS API base URL.': [
    '请输入完整的 HTTPS API 基础地址。', '請輸入完整的 HTTPS API 基底網址。',
    'HTTPS で始まる完全な API ベース URL を入力してください。', 'HTTPS로 시작하는 전체 API 기본 URL을 입력하세요.',
  ],
  'Use an HTTPS base URL without credentials, a query, or a fragment.': [
    '请使用 HTTPS 基础地址，去掉登录凭据、查询参数和网址片段。',
    '請使用 HTTPS 基底網址，移除登入資訊、查詢參數和網址片段。',
    '認証情報、クエリ、フラグメントを含まない HTTPS ベース URL を指定してください。',
    '인증 정보, 쿼리, 프래그먼트가 없는 HTTPS 기본 URL을 사용하세요.',
  ],
  'Enter the API key and model ID from your provider.': [
    '请输入服务商提供的 API 密钥和模型 ID。', '請輸入服務商提供的 API 金鑰和模型 ID。',
    '提供元の API キーとモデル ID を入力してください。', '서비스 제공업체의 API 키와 모델 ID를 입력하세요.',
  ],
  'The model request was cancelled or timed out.': [
    '模型请求已取消或超时。', '模型請求已取消或逾時。',
    'モデルへのリクエストがキャンセルされたか、タイムアウトしました。', '모델 요청이 취소되었거나 시간이 초과되었습니다.',
  ],
  'The provider could not be reached. Check that it allows browser requests (CORS).': [
    '无法连接到服务商。请确认服务商允许浏览器跨域请求（CORS）。',
    '無法連上服務商。請確認服務商允許瀏覽器跨來源請求（CORS）。',
    '提供元に接続できません。ブラウザーからのリクエスト（CORS）が許可されているか確認してください。',
    '서비스에 연결할 수 없습니다. 브라우저의 교차 출처 요청(CORS)을 허용하는지 확인하세요.',
  ],
  'Your provider returned HTTP {v1}. Check the base URL, model and key.': [
    '服务商返回 HTTP {v1}。请检查基础地址、模型和密钥。',
    '服務商傳回 HTTP {v1}。請檢查基底網址、模型和金鑰。',
    '提供元から HTTP {v1} が返されました。ベース URL、モデル、キーを確認してください。',
    '서비스의 응답 코드는 HTTP {v1}입니다. 기본 URL, 모델, 키를 확인하세요.',
  ],
  'Empty model response.': [
    '模型响应为空。', '模型回應為空白。',
    'モデルの応答が空です。', '모델 응답이 비어 있습니다.',
  ],
  'The provider closed the connection before the response was complete.': [
    '响应还未传完，服务商就断开了连接。', '回應尚未傳送完畢，服務商就已中斷連線。',
    '応答が完了する前に提供元が接続を閉じました。', '응답이 끝나기 전에 서비스에서 연결을 종료했습니다.',
  ],
  'Model response too large.': [
    '模型响应过大。', '模型回應過大。',
    'モデルの応答が大きすぎます。', '모델 응답이 너무 큽니다.',
  ],
  'Expected a Chat Completions response.': [
    '需要 Chat Completions 格式的响应。', '回應必須符合 Chat Completions 格式。',
    'Chat Completions 形式の応答が必要です。', 'Chat Completions 형식의 응답이 필요합니다.',
  ],
  'This model response failed the controller checks. Try a different task or model.': [
    '模型输出未通过控制器检查。请换个任务或模型再试。', '模型輸出未通過控制器檢查。請換個任務或模型再試。',
    'モデルの応答がコントローラーの検証に通りませんでした。別のタスクかモデルをお試しください。',
    '모델 응답이 제어기 검사를 통과하지 못했습니다. 다른 작업이나 모델로 시도하세요.',
  ],
}

// recover.ts pairs any of three observations with any of three prediction rules.
// Expand all nine complete messages so callers can use the same exact lookup.
const causes = {
  'The release window missed the target.': [
    '松手时机与杯子到达的时间不匹配。', '鬆手時機與杯子抵達的時間不符。',
    'ボールを離すタイミングが合いませんでした。', '공을 놓는 타이밍이 맞지 않았습니다.',
  ],
  'The cup had already passed the drop point.': [
    '杯子已越过落点。', '杯子已通過落點。',
    'カップは落下地点を通り過ぎていました。', '컵이 이미 낙하 지점을 지나갔습니다.',
  ],
  'The cup had yet to reach the drop point.': [
    '杯子还没到达落点。', '杯子還沒抵達落點。',
    'カップはまだ落下地点に届いていませんでした。', '컵이 아직 낙하 지점에 도달하지 않았습니다.',
  ],
} as const

const predictions = {
  'Predict its position at impact using velocity.': [
    '根据速度预测球落到杯口高度时杯子的位置。', '根據速度預測球落到杯口高度時杯子的位置。',
    '速度から、ボールがカップの高さに達したときのカップの位置を予測します。',
    '속도로 공이 컵 높이에 도달할 때의 컵 위치를 예측합니다.',
  ],
  'Predict its position at impact using velocity and acceleration.': [
    '根据速度和加速度预测球落到杯口高度时杯子的位置。', '根據速度和加速度預測球落到杯口高度時杯子的位置。',
    '速度と加速度から、ボールがカップの高さに達したときのカップの位置を予測します。',
    '속도와 가속도로 공이 컵 높이에 도달할 때의 컵 위치를 예측합니다.',
  ],
  'Predict its position at impact using velocity and a reduced acceleration term.': [
    '根据速度和权重较低的加速度项，预测球落到杯口高度时杯子的位置。',
    '根據速度和權重較低的加速度項，預測球落到杯口高度時杯子的位置。',
    '速度を使い、加速度の影響を抑えて、ボールがカップの高さに達したときのカップの位置を予測します。',
    '속도를 반영하고 가속도의 비중을 줄여 공이 컵 높이에 도달할 때의 컵 위치를 예측합니다.',
  ],
} as const

for (const [cause, a] of Object.entries(causes)) {
  for (const [prediction, b] of Object.entries(predictions)) {
    physics[cause + ' ' + prediction] = [a[0] + b[0], a[1] + b[1], a[2] + b[2], a[3] + ' ' + b[3]]
  }
}
