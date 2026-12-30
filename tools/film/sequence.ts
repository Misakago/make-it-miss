import { createScene } from '../../src/scene'
import type { Frame,Vec2,Vec3 } from '../../src/contract'
import { graphics,sat,mix,fade,smooth,out,remap,lens } from './graphics'
import { recordFilm } from './record'

const scene=document.querySelector<HTMLCanvasElement>('#camera')!
const plate=document.querySelector<HTMLCanvasElement>('#plate')!
const params=new URLSearchParams(location.search)
const size=Number(params.get('size')??1080)
plate.width=plate.height=size
const ctx=plate.getContext('2d',{alpha:false})!
ctx.scale(size/1080,size/1080)
ctx.imageSmoothingQuality='high'
const {alpha,circle,line,label,type,aperture,mark,save}=graphics(ctx)
const [stage,take]=await Promise.all([
  createScene(scene,true),recordFilm(),document.fonts.load('700 90px Inter'),document.fonts.load('500 30px Plex'),
])
stage.setPath(take.path,true)
const white='#fff'
const crossing=take.event('rim',1)
const offset=(crossing.value!*1000).toFixed(1)+' mm'
if(Math.abs(crossing.t-9.398)>.002)throw Error('The result must appear at the rim crossing')
const duration=12
const project=(point:Vec3)=>stage.project(point)
const shotClock=take.events.map(({t,type,detail})=>[t,type,detail])
const ramp=(t:number,keys:[number,number][])=>{
  for(let i=1;i<keys.length;i++){
    if(t<=keys[i][0])return mix(keys[i-1][1],keys[i][1],remap(t,keys[i-1][0],keys[i][0]))
  }
  return keys.at(-1)![1]
}

function shoot(s:number,shot:(frame:Frame)=>void,dark=true){
  const frame=take.get(s)
  stage.setDark(dark)
  stage.setFrame(frame)
  shot(frame)
  stage.render()
  ctx.drawImage(scene,0,0,1080,1080)
  return frame
}
function shade(bottom=true,amount=.72,start=685){
  save(()=>{
    const y=(v:number)=>bottom?v:1080-v
    const g=ctx.createLinearGradient(0,y(start),0,y(1080))
    g.addColorStop(0,'rgba(9,12,20,0)')
    g.addColorStop(1,'rgba(9,12,20,'+amount+')')
    ctx.fillStyle=g
    ctx.fillRect(0,bottom?start:0,1080,1080-start)
  })
}
function trace(ball:'orange'|'red',s:number,dt=.021){
  const step=ball==='orange'?0:1
  const first=take.event('detach',step).t,last=take.event('rim',step).t
  const fraction=sat(1-(s-last)*6)
  if(s<first||!fraction)return
  for(let i=first;i<Math.min(s,last);i+=dt){
    const [x,y]=project(take.get(i).bodies[ball].p)
    const decay=sat((s-i)/.5)
    const opacity=fade(s-i,.018,.056)*fraction*(1-.78*decay)
    alpha(opacity,()=>circle(x,y,6-3*decay,ball==='red'?'#ffd9c1':'#fff6d4'))
  }
}
function pulse(x:number,y:number,start:number,t:number,r:number){
  const k=remap(t,start,start+.39)
  alpha((1-k)*.75,()=>aperture(x,y,r*(1+.66*out(k)),white,k*4))
}

// The cut is circular. The last wind-up ends exactly where the first frame
// begins, including the velocity of both the camera and the red ball.
function opening(t:number) {
  const s=ramp(t,[[-.75,8.823],[-.47,8.92],[.35,9.11],[.71,9.247],[1,crossing.t]])
  const k=smooth(remap(t,-.75,1.05))
  const f=shoot(s,()=>{
    lens(stage,mix(-25,3,k),mix(19,15,k),[mix(.433,.354,k),mix(.06,.12,k),mix(.192,.223,k)],mix(.789,.583,k),27)
  })
  trace('red',s)
  const [x,y]=project(f.bodies.red.p)
  const a=fade(t,-.1,.08)*(1-fade(t,.64,.88))
  alpha(a,()=>{
    shade(false,.5)
    label('Which',58,165,119,white,690)
    label('cup?',58,282,119,white,690)
  })
  if(t>0) pulse(x,y,0,t,57)
}
function payOff(t:number){
  const k=remap(t,1,2),u=out(k)
  const s=ramp(t,[[1,crossing.t],[1.28,9.406],[1.48,9.463],[1.82,9.783],[2,10.04]])
  const f=shoot(s,frame=>{
    const p=frame.bodies.white.p
    lens(stage,-16+15*k,52+17*u,[p[0],p[1],.075],mix(.422,.332,u),32)
  })
  const [x,y]=project(f.bodies.red.p)
  pulse(x,y,1.1,t,110)
  alpha(fade(t,.97,1.1),()=>{
    shade(true,.62,785)
    const width=label(offset,58,961,103,white,680)
    label('off center at the rim',58+width+33,955,54,white,550)
  })
}
function slip(t:number) {
  const k=remap(t,2,3)
  const s=ramp(t,[[2,.844],[2.26,.942],[2.55,.986],[2.9,1.125],[3,1.246]])
  const f=shoot(s,frame=>{
    const [x,y]=frame.bodies.orange.p
    lens(stage,59+13*k,14-4*k,[x,y,.059+.017*k],.196+.076*k,22)
  })
  const [x,y]=project(f.bodies.orange.p)
  pulse(x,y,2.34,t,126)
  shade()
  alpha(fade(t,2,2.12),()=>label('Earlier',59,837,48,white,530))
  type('The ball slips.',53,968,113,white,remap(t,2,2.16))
}
function retry(t:number) {
  const k=remap(t,3,4)
  const s=ramp(t,[[3,1.78],[3.30,2.202],[3.5,2.48],[3.88,2.875],[4,3.019]])
  shoot(s,f=>{
    const [x,y,z]=f.bodies.orange.p
    lens(stage,48+26*k,18-5*k,[x,y,z+.044],.249+.102*k,25)
  })
  shade()
  type('It regrips.',53,968,116,white,remap(t,3,3.16))
}
function obstacle(t:number) {
  const u=remap(t,4,5.5)
  const s=ramp(t,[[4,3.019],[4.15,3.12],[4.66,3.46],[4.94,3.715],[5.5,4.22]])
  shoot(s,()=>{
    lens(stage,126-19*smooth(u),13+5*u,[.55,-.099+.066*u,.226+.015*u],.58+.162*u,27)
  })
  shade()
  type('A wall goes up.',53,968,105,white,remap(t,4,4.12))
}
function approach(t:number) {
  const k=remap(t,5.5,6)
  shoot(mix(4.22,5.1,k),()=>{
    lens(stage,116+23*k,24-6*k,[.35,0,.29],1.103,27)
  })
}
function orangeShot(t:number) {
  const k=remap(t,6,6.65)
  const s=ramp(t,[[6,5.10],[6.30,5.231],[6.65,5.3395]])
  shoot(s,()=>{
    lens(stage,138+11*k,16+10*k,[.46,-.01,.226],.604-.039*k,23)
  })
  trace('orange',s,.016)
}
function firstCatch(t:number){
  const k=remap(t,6.65,7.5)
  const s=ramp(t,[[6.65,5.3395],[6.78,5.384],[7.5,5.98]])
  const f=shoot(s,frame=>{
    const [x,y]=frame.bodies.blue.p
    lens(stage,110-24*k,46+24*out(k),[x,y,.105],.326+.123*k,25)
  })
  const [x,y]=project(f.bodies.orange.p)
  pulse(x,y,6.76,t,90)
  shade(false,.77,708)
  type('One down.',53,158,99,white,remap(t,6.7,6.89))
}
function redPick(t:number) {
  const k=remap(t,7.5,8.5)
  const s=ramp(t,[[7.5,6.51],[7.77,7.16],[8,7.44],[8.5,8.3]])
  shoot(s,f=>{
    const [x,y,z]=f.bodies.red.p
    lens(stage,111-36*k,19+6*k,[x,y,z+.056],.283+.108*k,27)
  })
}
function arrow(p:Vec2,q:Vec2,color:string,k:number){
  const a=Math.atan2(q[1]-p[1],q[0]-p[0])
  const l=Math.hypot(q[0]-p[0],q[1]-p[1])
  const end:Vec2=[p[0]+Math.cos(a)*l*k,p[1]+Math.sin(a)*l*k]
  line(p,end,color,9)
  for(const side of [-1,1]){
    const b=a+Math.PI+.68*side
    line(end,[end[0]+Math.cos(b)*34*k,end[1]+Math.sin(b)*34*k],color,9)
  }
}
function reverse(t:number) {
  const u=remap(t,8.5,10)
  const s=ramp(t,[[8.5,8.30],[8.81,8.44],[9.25,8.628],[10,8.754]])
  const f=shoot(s,()=>{
    lens(stage,92-8*u,83-2*u,[.37,0,.087],.884-.041*u,86)
  })
  for(const id of ['blue','white'] as const){
    const [x,y]=f.bodies[id].p
    const speed=(y-take.get(s-.01).bodies[id].p[1])/.01
    const sign=Math.sign(speed)
    const k=sat(Math.abs(speed)/.27)
    if(k<=.06)continue
    const point=(d:number)=>project([x,y+d*sign,.085])
    alpha(k,()=>arrow(point(.099),point(.199),id==='white'?white:'#8fbaff',k))
  }
  shade()
  type('Both cups reverse.',51,951,100,white,remap(t,8.5,8.68))
}
function returnShot(t:number) {
  const u=remap(t,10,11.25)
  const s=mix(8.754,8.823,u)
  shoot(s,()=>lens(stage,-38+20*u,22+5*u,[.296,-.012,.279],1.267-.119*u,26,0,-.084))
  shade()
  const k=fade(t,10,10.16)*(1-fade(t,11.11,11.25))
  alpha(k,()=>{
    mark(110,921,101,remap(t,10,10.48))
    label('Make It Miss',188,963,115,white,710)
  })
}
function paint(time:number){
  const t=(time+duration)%duration
  ctx.save()
  if(t<1)opening(t)
  else if(t<2)payOff(t)
  else if(t<3)slip(t)
  else if(t<4)retry(t)
  else if(t<5.5)obstacle(t)
  else if(t<6)approach(t)
  else if(t<6.65)orangeShot(t)
  else if(t<7.5)firstCatch(t)
  else if(t<8.5)redPick(t)
  else if(t<10)reverse(t)
  else if(t<11.25)returnShot(t)
  else opening(t-duration)
  // Label the imagery as simulation even when the clip is reposted alone.
  save(()=>{
    const vignette=ctx.createRadialGradient(925,0,50,925,0,315)
    vignette.addColorStop(0,'rgba(4,10,18,.43)')
    vignette.addColorStop(1,'rgba(4,10,18,0)')
    ctx.fillStyle=vignette
    ctx.fillRect(594,0,486,316)
    ctx.shadowBlur=12
    ctx.shadowColor='#05070b'
    label('MuJoCo sim',1021,67,33,'rgba(255,255,255,.91)',560,'right')
  })
  ctx.restore()
}
const ready={
  paint,shotClock,duration,fit:take.fit,policy:take.policy,
  test:(s:number,a:number,e:number,target:Vec3,height:number,fov=26,dark=true)=>{
    shoot(s,()=>lens(stage,a,e,target,height,fov),dark)
  },
  render:(t:number,type='image/png')=>{paint(t);return plate.toDataURL(type,.981).split(',')[1]},
}
paint(Number(params.get('t')??0))
Object.assign(window,{film:ready})
