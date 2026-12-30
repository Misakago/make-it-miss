import {createPlayer,type Shot} from '../../../src/five/replay5/player'
import type {XYZ} from '../../../src/five/replay5/format'

// Locations and lens spans in millimeters. A camera target can be
// smoothed, but no body is ever interpolated, rescaled or repositioned.
const edge=Number(new URL(location.href).searchParams.get('size'))
const player=createPlayer(document.createElement('canvas'),{dark:true,output:[edge,edge]})
const mix=(a:number,b:number,t:number)=>a+(b-a)*t
const smooth=(s:number,e:number,f:number)=>{
  const q=Math.min(1,Math.max(0,(f-s)/(e-s)))
  return q*q*(3-2*q)
}
const lerp=(a:XYZ,b:XYZ,t:number):XYZ=>[mix(a[0],b[0],t),mix(a[1],b[1],t),mix(a[2],b[2],t)]
const offset=(p:XYZ,x:number,y:number,z:number):XYZ=>[p[0]+x,p[1]+y,p[2]+z]
const point=(name:string,t:number,local:XYZ=[0,0,0])=>player.point(name,local,t).map(v=>1000*v) as XYZ
const follow=(name:string,t:number,width=.09):XYZ=>{
  const c:XYZ=[0,0,0]
  for(let i=-6;i<=6;i++){
    const p=point(name,t+width*i/6)
    for(let j=0;j<3;j++)c[j]+=(7-Math.abs(i))*p[j]/49
  }
  return c
}
function rig(center:XYZ,span:number,a:number,e:number,fov=25):Shot{
  const target=center.map(v=>v/1000) as XYZ
  const d=span*.0005/Math.tan(fov*Math.PI/360),h=d*Math.cos(e)
  return {target,eye:offset(target,h*Math.sin(a),-h*Math.cos(a),d*Math.sin(e)),fov}
}
function key(f:number,marks:number[][]){
  for(let j=1;j<marks.length;j++){
    const [a,x]=marks[j-1],[b,y]=marks[j]
    if(f<=b)return mix(x,y,(f-a)/(b-a))
  }
  return marks[marks.length-1][1]
}
type Push=[string,number,number,number,number]
interface Data {
  task:string
  views:number[]
  actions:number[][]
  result:{ok:boolean,score:{pushes?:Push[]}}
}
let meta:Data
const order=['cube','pens','earbuds','letters','shoves']
const bounds=[0,72,144,216,288,414]
function nearest(names:string[],move:number[]){
  const distance=(name:string)=>{
    const p=point(name,move[0])
    return Math.hypot(p[0]-1000*move[2],p[1]-1000*move[3])
  }
  return names.slice().sort((a,b)=>distance(a)-distance(b))[0]
}
function fallback(f:number){
  const i=order.indexOf(meta.task)
  const u=(f-bounds[i])/(bounds[i+1]-bounds[i]-1)
  const width=[220,525,410,505,505][i]
  return {shot:'overview',t:player.duration*u,camera:rig([0,0,18],width*(1-.12*u),.29-.44*u,1.15+.26*u)}
}

function cube(f:number){
  const twist=meta.actions[6],base=meta.actions[1]
  if(!twist)return fallback(f)
  const a=twist[0],end=a+twist[7],yaw=base[5]
  const target=point('cube',0)
  target[2]=22
  if(f<36){
    const t=key(f,[[0,a-.09],[4,a],[27,end],[35,end+.19]])
    const u=f/35
    return {shot:'turn',t,camera:rig(target,135+18*u,yaw+1.11-.64*u,.35+.18*u,28)}
  }
  const t=key(f,[[36,end+.2],[64,player.duration-.35],[71,player.duration]])
  const u=(f-36)/35
  return {shot:'square',t,camera:rig(target,164-25*u,yaw-.93+.64*u,.32+.34*u,26)}
}
function pens(f:number){
  const i=f<96?0:1,base=i*11
  const grip=meta.actions[base],roll=meta.actions[base+4],release=meta.actions[base+7]
  if(!release)return fallback(f)
  const name=nearest(['blue','red'],grip)
  if(i===0){
    const t=key(f,[[72,release[0]-.42],[84,release[0]+.1],[95,release[0]+.63]])
    const u=(f-72)/23
    const target=lerp(point(name,t),point('cup',t),.36)
    target[2]=111-66*smooth(72,86,f)
    return {shot:'first-pen',name,t,camera:rig(target,273-43*u,2.64+.71*u,.34+.22*u)}
  }
  const t=key(f,[[96,roll[0]-.16],[114,roll[0]+roll[7]],[126,release[0]+.11],[143,player.duration-.35]])
  const u=(f-96)/47,v=smooth(111,132,f)
  const target=lerp(follow(name,t),offset(point('cup',t),0,0,43),v)
  target[2]-=28*(1-v)
  return {shot:'second-pen',name,t,camera:rig(target,289-87*u,-2.30-.78*u,.42+.16*u,27)}
}

let touch=0,closed=0
function findLid(){
  const z=(s:number)=>point('lid',s,[0,-.032,0])[2]
  let start=meta.views[2]??0
  touch=closed=0
  const a=z(start)
  for(let n=Math.round(start*100);n<=Math.round(player.duration*100);n++){
    const h=z(n/100)
    if(!touch&&Math.abs(h-a)>.06)touch=n/100
    if(touch&&Math.abs(h-21)<1.8){closed=n/100;break}
  }
}
function earbuds(f:number){
  const grip=meta.actions[9],roll=meta.actions[13],release=meta.actions[15]
  if(!release)return fallback(f)
  const yaw=roll[5]
  const name=nearest(['bud0','bud1'],grip)
  if(f<180){
    const t=key(f,[[144,roll[0]-.07],[162,roll[0]+roll[7]],[174,release[0]+.10],[179,release[0]+.35]])
    const u=(f-144)/35,s=smooth(160,178,f),v=smooth(147,165,f)
    const start=grip[5]+Math.PI-Math.sign(grip[5]-yaw)*.78
    const target=lerp(offset(follow(name,t,.08),0,0,-3),offset(point('dock',t),0,0,22),s)
    return {shot:'seat',t,name,camera:rig(target,80+21*u+11*s,mix(start,yaw+3.18,v),.76+.53*v,26)}
  }
  if(!touch||!closed)return fallback(f)
  const u=(f-180)/35
  const t=key(f,[[180,meta.views[2]+.19],[203,touch],[210,closed],[215,Math.min(player.duration,closed+.43)]])
  return {shot:'lid',t,camera:rig(offset(point('dock',t),0,4-5*u,27-6*u),126-23*u,yaw+1.06-.63*u,.54-.18*u)}
}

// A single placement spans a grasp, transit, opening and return to park.
// Read the logged commands, then identify the body closest to that grasp.
function placements(){
  const list=[]
  for(let j=1;j+8<meta.actions.length;j+=9){
    const move=meta.actions[j]
    const name=nearest([...'JEPA'],move)
    list.push({name,start:move[0],grip:meta.actions[j+3][0],drop:meta.actions[j+6][0],end:meta.actions[j+8][0]})
  }
  return list
}
let places:ReturnType<typeof placements>
function letters(f:number){
  if(places.length<4)return fallback(f)
  const i=Math.min(3,Math.floor((f-216)/15)),a=216+15*i,{name,drop}=places[i]
  const t=key(f,[[a,drop-.45],[a+9,drop+.09],[a+14,drop+.39],[287,player.duration]])
  const u=(f-216)/71
  const v=i===3?smooth(268,283,f):0
  const target=lerp(offset(follow(name,t),0,0,-8),[0,-70,-11],.12+v*.88)
  return {shot:'place-'+i,name,t,camera:rig(target,137+21*u+181*v,mix(.88-.18*u,0,v),.47+.19*u+.65*v,26)}
}
function shoves(f:number){
  const pushes=meta.result.score.pushes
  if(!pushes||pushes.length<2||!places.length)return fallback(f)
  if(f<336){
    const n=f<312?0:1
    const [name,s]=pushes[n],local=f-288-24*n,u=local/23
    const t=key(local,[[0,s-.29],[12,s],[23,s+.34]])
    const focus=lerp(point(name,s-.01),point(name,s+.34),.74)
    return {shot:'shove-'+n,t,name,camera:rig(offset(focus,0,0,-13),173-14*u,(n?-1:1)*(.38-.37*u),.60+.46*u,25)}
  }
  const [name,s]=pushes[1]
  const pick=places.find(p=>p.start>s&&p.name===name)
  const last=places.at(-1)!
  if(f<378&&pick){
    const t=key(f,[[336,pick.grip-.61],[348,pick.grip],[363,pick.drop-.42],[375,pick.drop+.12],[377,pick.drop+.23]])
    const u=(f-336)/41
    const target=lerp(follow(name,t,.13),point(name,pick.end),.12)
    return {shot:'correct',name,t,camera:rig(offset(target,0,0,-7),143+19*u,1.02-.32*u,.54+.08*u,28)}
  }
  const a=pick?378:336
  const start=pick===last?last.drop+.24:Math.max(s,last.drop-.51)
  const t=key(f,[[a,start],[399,Math.max(start,Math.min(player.duration,last.end+.25))],[413,player.duration]])
  const u=(f-a)/(413-a)
  const turn=smooth(385,412,f)
  return {shot:'final',name:last.name,t,camera:rig([0,-70,-9],367-28*u,-.83+.83*turn,.65+.65*u,26)}
}

const shots=[cube,pens,earbuds,letters,shoves]
function render(f:number){
  const i=order.indexOf(meta.task)
  if(f<bounds[i]||f>=bounds[i+1])throw Error('Wrong task for frame '+f)
  const {t,camera,...row}=meta.result.ok?shots[i](f):fallback(f)
  const sample=Math.round(100*t)
  if(!(sample>=0&&sample<=Math.round(100*player.duration)))throw Error('Sample out of range')
  const data=player.capture(sample/100,camera)
  if(player.frame!==sample)throw Error('Wrong source frame')
  return {f,...row,sample,camera,data}
}
async function open(file:string,sha:string){
  const h=await player.load('/'+file,sha)
  meta=h.meta as unknown as Data
  if(meta.task==='earbuds')findLid()
  if(['letters','shoves'].includes(meta.task))places=placements()
  return {frames:h.frames,hash:h.frames_sha256}
}
Object.assign(window,{openRecording:open,render})

