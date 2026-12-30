import times from '../fixed-wait/rows.jsonl?raw'
import {createScene} from '../../src/scene'
import type {Frame,Vec2,Vec3} from '../../src/contract'
import {graphics,sat,mix,fade,smooth,out,remap,lens} from '../film/graphics'
import {recordRewrite,type RewriteTake as Run} from './record'

const surface=document.querySelector<HTMLCanvasElement>('#camera')!
const plate=document.querySelector<HTMLCanvasElement>('#plate')!
const params=new URLSearchParams(location.search)
const size=Number(params.get('size')||1080)
const transfer=params.has('transfer')
const duration=transfer?12:16
plate.width=plate.height=size
const c=plate.getContext('2d',{alpha:false})!
c.scale(size/1080,size/1080)
c.imageSmoothingQuality='high'
const {save,alpha,rect,line,circle,label,font,aperture}=graphics(c)
const [stage,r]=await Promise.all([createScene(surface,true),recordRewrite(),
 document.fonts.load('720 96px Inter'),document.fonts.load('500 40px Plex')])
const {before,after,hardBefore,hardAfter,earlyBefore,earlyAfter,fixed12,fitted12}=r
const dark='#0d1017',paper='#fcfcf8',muted='#b2bdcf',acid='#daff5f',peach='#ff9a66'
const excerpt=after.policy.let.y.slice(before.policy.let.y.length).trim()
if(excerpt!=='- (swing ? drift : 0)'||!r.accepted)throw Error('Check policy change')
const offset=(run:Run,step=0,dp=1)=>(run.event('rim',step).value!*1000).toFixed(dp)+' mm'
const difference=(run:Run,other:Run,i=0)=>Math.round((run.event('release',i).t-other.event('release',i).t)*1000)
const delay=difference(after,before)
const info={duration,delay,fit:r.fit,change:excerpt,events:Object.fromEntries(Object.entries({
  before,after,fixed12,fitted12,hardBefore,hardAfter,earlyBefore,earlyAfter
}).map(([k,v])=>[k,v.events.map(({t,type,detail,value})=>[t,type,detail,value])]))}
const progress=(t:number,a:number,b:number)=>smooth(remap(t,a,b))
function ramp(t:number,keys:[number,number][]){
  for(let i=1;i<keys.length;i++){
    const [a,x]=keys[i-1],[b,y]=keys[i]
    if(t<=b)return mix(x,y,remap(t,a,b))
  }
  return keys.at(-1)![1]
}
let path:Run['path']|undefined
let sourceWidth=1080
function view(run:Run,s:number,camera:(f:Frame)=>void,dx=0,dy=0,width=1080,height=1080){
  if(sourceWidth!==width){
    surface.style.width=width+'px';surface.style.height=height+'px';stage.resize()
    sourceWidth=width
  }
  if(run.path!==path){path=run.path;stage.setPath(path,true)}
  const f=run.get(s)
  stage.setFrame(f)
  camera(f)
  stage.render()
  c.drawImage(surface,dx,dy,width,height)
  return f
}
function shade(bottom=true,opacity=.78,start=620){
  save(()=>{
    const y=(v:number)=>bottom?v:1080-v
    const g=c.createLinearGradient(0,y(start),0,y(1080))
    g.addColorStop(0,'rgba(9,11,17,0)')
    g.addColorStop(1,'rgba(9,11,17,'+opacity+')')
    c.fillStyle=g
    c.fillRect(0,bottom?start:0,1080,1080-start)
  })
}
function center(str:string,x:number,y:number,sz:number,color=paper,w=685,mono=false){
  return label(str,x,y,sz,color,w,'center',mono)
}
function width(str:string,sz:number,w=685,mono=false){
  font(sz,w,mono);return c.measureText(str).width
}
function small(str:string,x:number,y:number,size=31,col=paper,align:CanvasTextAlign='left'){
  return label(str,x,y,size,col,500,align,true)
}
function trail(run:Run,s:number,id:'orange'|'red',dt=.017){
  const step=run.policy.steps.length===2&&id==='red'?1:0
  const start=run.event('detach',step).t,end=run.event('rim',step).t
  const k=1-progress(s,end+.015,end+.175)
  if(s<start||!k)return
  const [u,v]=stage.project(run.get(s).bodies[id].p)
  for(let t=start;t<Math.min(s,end);t+=dt){
    const [x,y]=stage.project(run.get(t).bodies[id].p)
    const decay=sat((s-t)/.52)
    const visible=remap(Math.hypot(x-u,y-v),sourceWidth===540?36:63,sourceWidth===540?68:111)
    alpha(k*visible*(1-.7*decay),()=>circle(x,y,(sourceWidth===540?4.4:6.6)-2*decay,'#fff9dd'))
  }
}
function flash(x:number,y:number,t:number,t0:number,r:number,col=paper){
  const k=remap(t,t0,t0+.34)
  alpha(.94*(1-k),()=>aperture(x,y,r*(1+.56*out(k)),col,k*3.5))
}
function header(tag:string='Heuristic Learning'){
  save(()=>{
    c.shadowColor='rgba(0,0,0,.76)';c.shadowBlur=13
    label(tag,58,77,37,paper,590)
    label('MuJoCo sim',1022,76,32,'#dfe5ee',535,'right')
  })
}
function stamp(x:number,y:number,scale=1){
  save(()=>{
    c.translate(x,y);c.scale(scale,scale)
    const s='y = … '+excerpt
    const w=width(s,40,500,true)
    rect(0,0,w+41,72,acid,8)
    small(s,20,49,40,dark)
  })
}
function arrow(p:Vec2,q:Vec2,color:string,k:number){
  const a=Math.atan2(q[1]-p[1],q[0]-p[0])
  const e:Vec2=[mix(p[0],q[0],k),mix(p[1],q[1],k)]
  line(p,e,color,9)
  for(const side of [-1,1]){
    const b=a+Math.PI+.68*side
    line(e,[e[0]+Math.cos(b)*32*k,e[1]+Math.sin(b)*32*k],color,9)
  }
}
function reversals(run:Run,f:Frame,s:number){
  for(const id of ['blue','white'] as const){
    const [x,y]=f.bodies[id].p
    const v=(y-run.get(s-.01).bodies[id].p[1])/.01
    const n=Math.sign(v)
    const k=sat(Math.abs(v)/.32)
    const p=(d:number)=>stage.project([x,y+d*n,.105])
    if(k>.075)alpha(k,()=>arrow(p(.103),p(.207),id==='white'?paper:'#8bcbff',k))
  }
}

// The end of the first throw is held while the edit is exposed. Only the
// lens and the typesetting keep moving during that hold.
function miss(t:number){
  const s=ramp(t,[[0,3.826],[.43,4.032],[.78,4.11],[1.04,4.19]])
  if(t<.47){
    const u=progress(t,-.3,.63)
    view(before,s,()=>lens(stage,36+19*u,25+7*u,[.39-.052*u,.10+.04*u,.185],.792-.104*u,31))
  }else{
    const u=progress(t,.25,1.65),k=progress(t,1.22,3.58)
    view(before,s,()=>lens(stage,62+13*u+10*k,32+9*u+2*k,[.24-.006*u,.174+.053*u,.044-.032*k],.499-.087*u+.027*k,27))
  }
  alpha(1-progress(t,.98,1.37),()=>trail(before,s,'red'))
  if(t>.47){
    const [x,y]=stage.project(before.get(s).bodies.red.p)
    flash(x,y,t,.75,89,peach)
  }
  shade(false,.64,856);shade(true,.93,502)
  header()
  const a=progress(t,1.31,1.65)
  alpha(1-progress(t,1.30,1.47),()=>{
    label('One miss rewrites',54,861+45*a,108,paper,710)
    const w=label('the robot’s ',54,976+45*a,108,paper,710)
    label('code.',54+w,976+45*a,108,acid,710)
  })
  if(a>0){
    alpha(progress(t,1.434,1.61),()=>{
      const y=645+65*(1-a)
      rect(0,y,1080,1080-y,dark)
      line([0,y],[1080,y],'#454951',2)
      label('Rewriting the throw rule',54,y+100,76,paper,660)
      const vz=before.policy.let.vz0,nz=after.policy.let.vz0
      small('vz0 =',63,y+195,50,muted)
      small(vz,255,y+195,50,peach)
      const z=fade(t,1.81,2.12)
      alpha(z,()=>{
        line([247,y+180],[247+138*z,y+180],peach,4)
        arrow([421,y+179],[491,y+179],muted,z)
        small(nz,525,y+195,50,acid)
      })
      const k=remap(t,1.99,2.52)
      const x=63
      small('y = …',x,y+296,50,muted)
      const code=excerpt.slice(0,Math.floor(k*excerpt.length+.5))
      const focus=fade(t,2.57,2.85)
      alpha(focus,()=>rect(223,y+239,width(excerpt,50,500,true)+30,78,acid,7))
      const w=small(code,238,y+296,50,focus>.44?dark:acid)
      if(k<1)rect(241+w,y+250,4,55,acid)
      const b=fade(t,1.58,1.96)
      alpha(b,()=>label(r.fit.forecasts.length+' cup forecasts tested on one miss',63,y+359,41,muted,520))
      const d=1-fade(t,3.18,3.5)
      alpha(d,()=>{
        const [px,py]=stage.project(before.get(s).bodies.red.p)
        const [qx,qy]=stage.project([.245,before.get(s).bodies.white.p[1],.12])
        const h=Math.min(py,qy)-112
        for(const [x,end] of [[px,py],[qx,qy]]){
          line([x,h-11],[x,h+12],peach,4)
          line([x,h+16],[x,end-5],peach,2,[7,8])
        }
        line([px,h],[qx,h],peach,4)
        center(offset(before),.5*(px+qx),h-25,56,peach,700)
      })
    })
  }
}
function retry(t:number){
  const s=ramp(t,[[3.5,3.685],[3.98,3.88],[4.58,4.085],[4.99,4.2575],[5.28,4.367],[5.76,4.806],[6,4.89]])
  if(t<4.786){
    const u=progress(t,3.28,4.68)
    view(after,s,()=>lens(stage,25+25*u,22+10*u,[.416-.048*u,.102+.049*u,.19],.828-.086*u,29))
  }else{
    const u=progress(t,4.785,5.94)
    view(after,s,f=>{
      const p=f.bodies.white.p
      lens(stage,66+63*u,36+30*u,[p[0]+.029*(1-u),p[1]+.026*(1-u),.069+.041*(1-u)],.485-.124*u,27)
    })
  }
  trail(after,s,'red')
  const [px,py]=stage.project(after.get(s).bodies.red.p)
  flash(px,py,t,3.98,55)
  flash(px,py,t,5.03,106,acid)
  shade(false,.72,809);shade(true,.9,581)
  header('Same throw, new rule')
  const k=fade(t,3.52,3.74)
  alpha(k,()=>stamp(58,116-11*(1-k),.86))
  label('It lets go',54,846,96,paper,695)
  const w=label(delay+' ms',54,968,113,acid,710)
  label(' later.',54+w,968,113,paper,710)
}
// Both repairs are replayed from the same initial state. The recorder checks
// that all 4,891 full sets of rigid body poses match exactly.
function practicePair(t:number){
  const s=ramp(t,[[5.5,3.816],[5.72,3.88],[6.35,4.14],[6.8,4.258],[7.18,4.43],[7.65,4.89]])
  const u=progress(t,5.5,6.53),k=progress(t,6.33,7.65)
  const shot=()=>{
    if(t<6.36)lens(stage,159-8*u,21+6*u,[.445-.074*u,.107+.014*u,.219],.751-.117*u,26)
    else{
      const p=after.get(s).bodies.white.p
      lens(stage,160-36*k,39+28*k,[p[0]+.049*(1-k),p[1]+.021*(1-k),.11+.047*(1-k)],.479-.084*k,27)
    }
  }
  for(const [i,run] of [r.fixedPractice,after].entries()){
    const x=270+540*i
    column(i,run,s,shot)
    center(i?'Learned rule':'Fixed delay',x,88,69,i?acid:paper)
    center('+'+difference(run,before)+' ms',x,145,39,muted,500,true)
  }
  line([540,41],[540,843],'#454952',2)
  if(t<6.8){
    center('Copy the delay?',540,950,88,paper)
    center('Same practice throw',540,1013,43,muted,530)
  }else{
    center('Same catch.',540,950,88,acid)
    center('Both '+offset(after)+' off center',540,1013,43,muted,530)
  }
}
function challenge(t:number){
  const take=fitted12
  if(t<8.32){
    const u=progress(t,7.38,8.59)
    const s=ramp(t,[[7.65,3.05],[7.79,3.161],[8.32,4.939]])
    view(take,s,()=>lens(stage,126-23*u,12+8*u,[.349,-.006,.246],1.175-.16*u,28))
  }else if(t<8.87){
    const u=remap(t,8.32,8.87)
    const s=mix(4.939,5.207,u)
    view(take,s,()=>lens(stage,148+11*u,23,[.45,-.032,.193],.627-.067*u,27))
    trail(take,s,'orange')
  }else if(t<9.37){
    const s=mix(5.207,5.83,remap(t,8.87,9.37))
    const f=view(take,s,f=>{
      const [x,y]=f.bodies.blue.p
      lens(stage,118-18*(t-8.87),54+29*(t-8.87),[x,y,.073],.384+.26*(t-8.87),23)
    })
    const [x,y]=stage.project(f.bodies.orange.p)
    flash(x,y,t,8.88,105,acid)
  }else{
    const u=progress(t,9.37,10.5)
    const s=ramp(t,[[9.37,8.16],[9.72,8.445],[9.97,8.613],[10.29,8.841],[10.5,9.23]])
    const f=view(take,s,()=>lens(stage,91-12*u,83-3*u,[.38,0,.092],.983-.031*u,82))
    reversals(take,f,s)
  }
  shade(false,.75,840);shade(true,.92,587)
  header('Two-ball test    /    012')
  if(t<9.37){
    label('Same rule.',53,854,100,acid,700)
    label('Two balls.',53,964,100,paper,700)
  }else{
    label('Reverse both cups.',52,971,97,paper,705)
  }
}

// Both sides share the same simulation time, camera and edit. Display the
// measured offsets only once the ball centers have crossed the rim plane.
const sw=540,sh=666,sy=177
function column(i:number,run:Run,s:number,shot:()=>void){
  save(()=>{
    const dx=i*sw
    c.translate(dx,sy)
    c.beginPath();c.rect(0,0,sw,sh);c.clip()
    view(run,s,shot,0,0,sw,sh)
    trail(run,s,'red',.019)
  })
}
function versus(t:number){
  const s=ramp(t,[[10.5,9.65],[10.93,9.84],[11.37,9.99],[11.88,10.218],[12.24,10.374],[12.63,10.465],[13.11,10.605],[14.02,10.86]])
  const u=progress(t,10.22,11.65),k=progress(t,11.74,13.31)
  const shot=()=>{
    if(t<11.71)lens(stage,27-12*u,18+5*u,[.436-.029*u,.246,.224],.736-.049*u,27)
    else if(t<13.24)lens(stage,9+6*k,32+39*out(k),[.317-.159*k,.239-.183*k,.193-.139*k],.604-.161*k,29)
    else lens(stage,-13-10*progress(t,13.24,16),72+5*progress(t,13.24,16),[.298+.016*progress(t,13.24,14.2),.02-.04*progress(t,13.24,14.2),.052],.687-.083*progress(t,13.24,16),28)
  }
  const a=[fixed12,fitted12]
  const x=[270,810]
  for(const i of [0,1]){
    const run=a[i]
    column(i,run,s,shot)
    const col=i?acid:paper
    center(i?'Learned rule':'Fixed delay',x[i],88,69,col)
    const shift=Math.round(1000*run.event('release',1).t-rows[11].before.open!*10)
    center((shift<0?'−':'+')+Math.abs(shift)+' ms',x[i],145,43,i?acid:muted,500,true)
    const hit=s>=run.event('rim',1).t
    if(hit){
      center(offset(run,1,i===0?1:2),x[i],955,84,i===0?peach:acid,695)
    }else{
      const opened=run.event('release',1).t
      center(s>=opened?'Released':'Holding',x[i],953,74,muted,620)
    }
  }
  const crossed=s>=fitted12.event('rim',1).t
  center(crossed?'Off center at the rim':'Release shift vs. the original rule',540,1014,42,muted,520)
  line([540,41],[540,961],'#454952',2)
}
function finalShot(t:number){
  const u=progress(t,13.65,16.42)
  view(fitted12,fitted12.duration,()=>lens(stage,53+10*u,75+6*u,[.411,-.044,.057],.737-.061*u,29))
  shade(false,.78,803);shade(true,.93,603)
  header()
  stamp(58,116,.91)
  label('One rewrite.',54,854,105,paper,700)
  label('Both caught.',54,969,105,acid,700)
}
// Compare the frozen input program with the new program, on the same
// simulator clock. The end of the original run in 002 is deliberately
// absent. The opening times come from the two complete episodes.
type ShiftRow={suite:string;before:{open:number|null};after:{open:number|null}}
const rows=(times.trim().split('\n').map(line=>JSON.parse(line)) as ShiftRow[]).filter(x=>x.suite==='film-test')
const shifts=rows.flatMap(({before:a,after:b})=>a.open===null||b.open===null?[]:[10*(b.open-a.open)])
const groupCounts=[shifts.filter(x=>x<0).length,shifts.filter(x=>x===0).length,shifts.filter(x=>x>0).length]
if(rows.length!==120||groupCounts.join(',')!=='20,16,75'||shifts.includes(delay))throw Error('Recheck timing comparison')
function timingIntro(t:number){
  const s=ramp(t,[[0,3.911],[.56,4.143],[.94,4.258],[1.42,4.45],[2,4.89]])
  if(t<.68){
    const u=progress(t,-.32,.90)
    view(after,s,()=>lens(stage,36+13*u,22+8*u,[.407-.088*u,.1+.079*u,.188],.809-.103*u,27))
  }else{
    const u=progress(t,.55,1.99)
    view(after,s,f=>{
      const p=f.bodies.white.p
      lens(stage,114+19*u,38+34*u,[p[0]+.03*(1-u),p[1],.08+.031*(1-u)],.49-.103*u,27)
    })
  }
  trail(after,s,'red')
  shade(false,.82,838);shade(true,.91,540)
  header()
  label('Did it just learn',54,856,105,paper,705)
  const w=label('to wait ',54,972,105,paper,705)
  label(delay+' ms?',54+w,972,105,acid,705)
}
function timingPair(t:number,early:boolean){
  const start=early?5.5:2,dt=t-start
  const s=early?ramp(dt,[[0,7.873],[.61,8.07],[1.68,8.448],[2.19,8.62],[3.08,9.09]]):
    ramp(dt,[[0,9.33],[.44,9.52],[1,9.67],[1.8,9.983],[2.13,10.048],[2.5,10.137],[3.46,10.369]])
  const shots=early?[earlyBefore,earlyAfter]:[hardBefore,hardAfter]
  const delta=difference(shots[1],shots[0],1)
  const u=progress(dt,-.3,1.9),k=progress(dt,1.33,3.34)
  const photo=()=>{
    if(early)lens(stage,8+8*u,22+9*u+18*k,[.446-.026*u,.127+.054*u,.215-.051*k],.747+.048*k,26)
    else if(dt<1.45)lens(stage,163-12*u,19+6*u,[.452-.073*u,.092+.044*u,.234],.749-.11*u,26)
    else lens(stage,153+22*k,38+25*k,[.298-.096*k,.155+.128*k,.194-.126*k],.564-.063*k,26)
  }
  for(const i of [0,1]){
    const shot=shots[i],x=270+540*i,open=shot.event('release',1).t
    column(i,shot,s,photo)
    center(i?'Learned rule':'Original',x,85,68,i?acid:paper,680)
    center('Opens at '+open.toFixed(2)+' s',x,143,34,muted,500,true)
    if(dt>2.36){
      const a=fade(dt,2.36,2.6)
      const caption=i?'Caught':early?'Still waiting':'Missed'
      const w=width(caption,44,660)
      alpha(a,()=>{
        rect(x-w/2-21,738,w+42,71,dark,7)
        center(caption,x,789,44,i?acid:early?paper:peach,660)
      })
    }
  }
  line([540,36],[540,843],'#454952',2)
  const diff=early?(-delta/1000).toFixed(2)+' s earlier':delta+' ms later'
  center(diff,540,953,96,acid,700)
  const note=early&&dt>2.34?'002   /   Both eventually score':'Two-ball run '+(early?'002':'011')+'   /   '+s.toFixed(2)+' s'
  center(note,540,1021,36,muted,500,true)
}
function timingChart(t:number){
  header()
  label('One rule.',54,230,110,paper,700)
  label(shifts.length+' red throws.',54,344,110,acid,700)
  label('Release time vs. the original program',60,427,48,muted,510)
  for(const [i,num] of groupCounts.entries()){
    const y=557+140*i
    const color=[acid,paper,'#89baff'][i]
    label(['Earlier','Same','Later'][i],60,y,67,paper,645)
    label(String(num),1014,y,80,color,695,'right')
    const a=progress(t,9+.1*i,9.46+.12*i)
    for(let j=0;j<num;j++){
      const x=325+(j%25)*21
      const row=y-(num>25?44:22)+23*Math.floor(j/25)
      const scale=fade(a*num,j-.25,j+1)
      circle(x,row,8*scale,color)
    }
  }
  line([59,911],[1020,911],'#454952',2)
  label((rows.length-shifts.length)+' of '+rows.length+' runs ended before the red throw.',60,995,44,muted,510)
}
function timing(t:number){
  if(t<2)timingIntro(t)
  else if(t<9)timingPair(t,t>=5.5)
  else timingChart(t)
}

function paint(t:number){
  save(()=>{
    rect(0,0,1080,1080,dark)
    if(transfer)timing(t)
    else if(t<3.5)miss(t)
    else if(t<5.5)retry(t)
    else if(t<7.65)practicePair(t)
    else if(t<10.5)challenge(t)
    else if(t<14.25)versus(t)
    else finalShot(t)
  })
}
paint(Number(params.get('t')||0))
Object.assign(window,{film:{duration,info,paint,card:{stage,surface,take:fitted12},
  render:(t:number,type='image/png')=>{paint(t);return plate.toDataURL(type,.98).split(',')[1]}}})
