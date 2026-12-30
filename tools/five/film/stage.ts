import {createPlayer,type Shot} from '../../../src/five/replay5/player'
import type {XYZ} from '../../../src/five/replay5/format'

const fps=30
const mix=(a:number,b:number,t:number)=>a+(b-a)*t
const ramp=(t:number,a:number,b:number)=>{const s=Math.max(0,Math.min(1,(t-a)/(b-a)));return s*s*(3-2*s)}
const lerp=(a:XYZ,b:XYZ,t:number):XYZ=>[mix(a[0],b[0],t),mix(a[1],b[1],t),mix(a[2],b[2],t)]
const mm=(x:number,y:number,z:number):XYZ=>[x*.001,y*.001,z*.001]
function rig(target:XYZ,width:number,az:number,elev:number,fov=24):Shot{
  const d=width*.0005/Math.tan(fov*Math.PI/360)
  const h=d*Math.cos(elev)
  return {eye:[target[0]+h*Math.sin(az),target[1]-h*Math.cos(az),target[2]+d*Math.sin(elev)],target,fov}
}

const stage=document.createElement('canvas')
const edge=Number(new URL(location.href).searchParams.get('size'))
const p=createPlayer(stage,{dark:true,output:[edge,edge]})
const pos=(name:string,t:number)=>p.point(name,[0,0,0],t)
// Only the optical target is eased. Body matrices are the unaltered samples.
function follow(name:string,t:number,radius=.1):XYZ{
  const c:XYZ=[0,0,0]
  for(let i=-5;i<=5;i++){
    const q=pos(name,t+i*radius/5)
    for(let k=0;k<3;k++)c[k]+=q[k]*(6-Math.abs(i))/36
  }
  return c
}
interface Cut {
  id:string
  take:string
  start:number
  frames:number
  rate:number
  marks:number[]
  shot:(time:number,u:number)=>Shot
}
const cuts:Cut[]=[
  {id:'01-jolt',take:'once',start:1.9,frames:60,rate:1,marks:[2.09,2.39,2.71,3.02,3.09,3.34],
    shot:(t,u)=>{
      const descend=ramp(t,2.07,2.52)
      return rig(mm(-112,-73-14*descend,52-40*descend),155-31*u,-.3+.46*u,.72+.29*u,26)
    }},
  {id:'02-gap',take:'once',start:10.68,frames:42,rate:1,marks:[10.69,10.96,11.23,11.48,11.78,12.04],
    shot:(t,u)=>rig(mm(0,-91,11),360-42*u,.081-.106*u,1.013-.129*u)},
  {id:'03-regrip-a',take:'rescan',start:12.47,frames:80,rate:1,marks:[12.73,13.04,13.43,13.99,14.53,14.89],
    shot:(t,u)=>{
      const a=follow('A',t,.18)
      return rig(lerp(mm(103,-90,35),a,.59),151-17*u,.43-.63*u,.66+.13*u,25)
    }},
  {id:'04-regrip-j',take:'rescan',start:15.4,frames:82,rate:4/3,marks:[15.9,16.27,16.99,17.38,17.96,18.69],
    shot:(t,u)=>rig(mm(-10+10*u,-82+12*u,30-19*u),372-50*u,-.28+.32*u,.683+.337*u)},
  {id:'05-cube',take:'cube-standard',start:.36,frames:96,rate:1,marks:[.72,1.49,1.83,2.17,2.53,3.31],
    shot:(t,u)=>{
      const [x,y]=pos('cube',0)
      return rig([x,y,.035],152-30*u,1.15-.52*u,.449-.09*u,28)
    }},
  {id:'06-pens',take:'pens-standard',start:5.2,frames:75,rate:1,marks:[5.43,5.81,6.12,6.42,6.67,7.25],
    shot:(t,u)=>{
      const arc=ramp(t,5.45,6.13),drop=ramp(t,6.05,6.62)
      const target=lerp(lerp(mm(-86,-19,219),mm(47,43,193),arc),mm(43,50,69),drop)
      return rig(target,281-71*u,-2.23-.42*u,.45+.18*u,27)
    }},
  {id:'07-seat',take:'earbuds-standard',start:4.25,frames:78,rate:1,marks:[4.49,4.92,5.28,5.64,5.89,6.42],
    shot:(t,u)=>{
      const roll=ramp(t,4.85,5.54),settle=ramp(t,5.6,6.12)
      const b=follow('bud1',t,.085)
      const target=lerp([b[0],b[1],b[2]+.004],mm(41,68,24),settle)
      return rig(target,97+23*u,3.54-.17*u,.76+.51*roll,27)
    }},
  {id:'08-lid',take:'earbuds-standard',start:6.96,frames:63,rate:1,marks:[7.23,7.62,7.89,7.99,8.15,8.74],
    shot:(t,u)=>rig(mm(41,74-6*u,27-5*u),134-26*u,.91-.39*u,.56-.23*u,25)},
  {id:'09-lockup',take:'shoves-ood',start:19.9,frames:63,rate:1,marks:[20.03,20.32,20.56,20.88,21.3,21.9],
    shot:(t,u)=>{
      const release=ramp(t,20.27,21.62)
      return rig(mm(5-5*u,-70,19-10*u),370-48*u,.64*(1-release),.60+.71*release)
    }},
]
cuts.push({...cuts[0],id:'01-safe',marks:[2.10,2.39,3.00,3.10,3.21,3.68],
  shot:(t,u)=>{
    const descend=ramp(t,2.045,2.54)
    const recover=ramp(t,3.19,3.91)
    return rig(mm(-112,-70-24*descend-13*recover,71-60*descend),
      155-20*u-11*descend,-.29+.41*u,.76+.24*u+.064*descend,26)
  }})
const list=cuts.map(({shot,...cut})=>({...cut,end:cut.start+cut.frames*cut.rate/fps,fps}))
let selected:Cut
async function open(id:string,sha:string){
  selected=cuts.find(c=>c.id===id)!
  const h=await p.load('/'+selected.take+'.r5z',sha)
  if(selected.start+selected.frames*selected.rate/fps>p.duration+1e-5)throw Error('Clip out of range')
  return {frames_sha256:h.frames_sha256,frames:h.frames}
}
function frame(i:number,preview=false){
  const {frames,start,shot,rate}=selected
  if(i<0||i>=frames)throw Error('Frame out of range')
  const t=start+i*rate/fps
  const u=i/(frames-1)
  const camera=shot(t,mix(u,u*u*(3-2*u),.30))
  const data=p.capture(t,camera,preview?'image/jpeg':'image/png',.98)
  return {i,t,camera,sample:p.frame,data}
}
Object.assign(window,{list,openCut:open,getFrame:frame,surface:stage})
