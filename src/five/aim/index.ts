import './style.css'
import {aimCode,aimURL,angles,degrees,point,type Angles,type Aim} from './angles'
import {d} from '../details'
import {t,lang,languages} from '../words'
import {showSheet} from '../sheets'
import {$,listen,setText,notify} from '../ui'
import {icon} from '../../ui/icons'
import type {Edition} from '../edition'
import type {Result} from '../model'

const phrases={
  title:['Can you knock it off course?','你能把它难住吗？','你能難倒它嗎？','うまく立て直せる？','로봇이 다시 놓을 수 있을까요?'],
  intro:['Aim two 40 ms pushes. The robot gets no warning. It can only look again.','给两次 40 毫秒的推力选方向。程序收不到提醒，只能再看一眼。','為兩次 40 毫秒的推力選方向。程式收不到提醒，只能再看一眼。','40ミリ秒の外力を2回。方向はあなたが決めます。ロボットに予告はなく、手がかりは次の画像だけです。','40밀리초씩 두 번 밀 방향을 정하세요. 로봇은 예고 없이 다음 사진만 보고 대응합니다.'],
  guide:['Drag the arrows or use the sliders. Zero points toward the near edge in the overhead view.','拖动箭头或滑块。以俯视图为准，0° 指向桌子下沿。','拖動箭頭或滑桿。以俯視圖為準，0° 指向桌面下緣。','矢印かスライダーを動かします。真上から見たときの下方向が 0° です。','화살표나 슬라이더를 움직이세요. 위에서 본 화면에서 0°는 아래쪽입니다.'],
  first:['First push','第一次','第一次','1回目','첫 번째'],
  second:['Second push','第二次','第二次','2回目','두 번째'],
  body:['Only direction changes. The first two different letters placed near their goals receive the pushes. This run is outside the study.','只改方向。前后两个放到目标附近的不同字母会被推开。这一局单独体验，不计分。','只改方向。先後放到目標附近的兩個不同字母會被推開。此局不列入評測。','変わるのは方向だけです。目標付近に置かれた異なる2文字が順に押されます。集計には入りません。','방향만 달라집니다. 목표 지점 근처에 놓이는 서로 다른 두 글자를 차례로 밉니다. 평가에는 포함되지 않습니다.'],
  again:['Same layout','保持开局','保留配置','同じ配置','같은 배치'],
  share:['Copy challenge link','复制挑战链接','複製挑戰連結','挑戦用リンクをコピー','도전 링크 복사'],
  start:['Try these pushes','按这个方向推','依此方向推','この方向で試す','이 방향으로 밀기'],
  prior:['Last run','上一次','上一次','前回','이전 실행']
}
const word=(name:keyof typeof phrases)=>phrases[name][Object.keys(languages).indexOf(lang)]

type Bar=HTMLElement&{value:number;valueLabel:string}
const ticks=Array.from({length:9},(_,i)=>`<path transform="rotate(${i*15-60} 120 22)" d="M120 125v${i%2===0?9:5}"/>`).join('')
function dial(i:number){
  const label=word(i===0?'first':'second')
  return `<section>
    <div class="aimRead"><h3>${label}</h3><output id="degree${i}" for="power${i}"></output></div>
    <svg id="fan${i}" viewBox="0 0 240 158" aria-hidden="true">
      <path class="arcFill" d="M120 22L26.47 76A108 108 0 0 0 213.53 76Z"/>
      <path class="sweep" d="M26.47 76A108 108 0 0 0 213.53 76"/>
      <g class="ticks">${ticks}<path class="axis" d="M120 22v103"/></g>
      <g class="ends">
        <text x="28" y="45">−60°</text><text x="212" y="45">+60°</text>
        <text x="120" y="153">0°</text>
      </g>
      <g class="needle" id="needle${i}">
        <path d="M120 22V111M108 100L120 112L132 100"/>
        <circle cx="120" cy="22" r="6"/>
      </g>
    </svg>
    <md-slider id="power${i}" min="-60" max="60" step="1" aria-label="${label}"></md-slider>
    </section>`
}
export function showAim(pair:Angles,seed:number,shifted:boolean,edition:Edition,
                        last:Result|undefined,submit:(request:Aim)=>void){
  const previous=angles(last?.challenge)
  const summary=previous&&last?.seed===seed&&last?.score.pushes?.length?
    last.score.pushes.map(([k,,mm],i)=>`${k} ${degrees(previous[i])} · ${mm.toFixed(1)} mm`).join('　'):''
  showSheet(word('title'),'aimSheet',`
    <p class="aimIntro">${word('intro')}</p>
    <div class="aimGrid">${dial(0)}${dial(1)}</div>
    <p class="note">${word('guide')}</p>
    <div class="aimDetails">
      <div>${word('again')} · ${t(shifted?'shifted':'standard')} · ${t('seed')} ${seed}</div>
      ${summary?`<div>${word('prior')} · ${summary}</div>`:''}
    </div>
    <p class="note">${word('body')}</p>
    <div class="aimActions">
      <md-filled-button id="aimStart">${icon('Play','icon')}${word('start')}</md-filled-button>
      <md-text-button id="aimCopy">${icon('Link2','icon')}${word('share')}</md-text-button>
    </div>
    <input id="aimLink" readonly hidden aria-label="${word('share')}">
    <p class="note">${d('downloadSize')}</p>`)
  const chosen:Angles=[...pair]
  const link=$<HTMLInputElement>('aimLink')
  for(const k of [0,1] as const){
    const slider=$<Bar>('power'+k)
    const graphic=document.getElementById('fan'+k) as unknown as SVGSVGElement
    function change(x:number){
      const value=Math.max(-60,Math.min(60,Math.round(x)))||0
      const label=degrees(value)
      chosen[k]=value
      link.hidden=true
      setText('degree'+k,label)
      $('needle'+k).setAttribute('transform','rotate('+(-value)+' 120 22)')
      slider.valueLabel=label
      slider.value=value
    }
    change(chosen[k])
    slider.addEventListener('input',()=>change(slider.value))
    const drag=(e:PointerEvent)=>{
      if(!graphic.hasPointerCapture(e.pointerId))return
      const matrix=graphic.getScreenCTM()
      if(!matrix)return
      const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse())
      if(Math.hypot(p.x-120,p.y-22)>11)change(point(p.x-120,p.y-22))
    }
    graphic.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0)return
      graphic.setPointerCapture(e.pointerId)
      drag(e)
    }
    graphic.onpointermove=drag
  }
  listen('aimStart',()=>{
    $<HTMLDialogElement>('sheet').close()
    submit(aimCode(chosen))
  })
  listen('aimCopy',async()=>{
    const url=aimURL(chosen,seed,shifted,edition,lang)
    try{await navigator.clipboard.writeText(url);notify(t('copied'))}
    catch{link.value=url;link.hidden=false;link.select()}
  })
}
