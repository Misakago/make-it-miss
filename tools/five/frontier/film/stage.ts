import {createPlayer,type Shot} from '../../../../src/five/replay5/player'
import type {XYZ} from '../../../../src/five/replay5/format'

const edge=Number(new URL(location.href).searchParams.get('size'))
const screen=document.createElement('canvas')
const player=createPlayer(screen,{dark:true,output:[edge,edge]})
const mix=(a:number,b:number,u:number)=>a+(b-a)*u
const smooth=(a:number,b:number,k:number)=>{
  const u=Math.max(0,Math.min(1,(k-a)/(b-a)))
  return u*u*(3-2*u)
}
function rig(x:number,y:number,z:number,span:number,az:number,el:number,fov=25):Shot{
  const d=span*.0005/Math.tan(fov*Math.PI/360)
  const h=d*Math.cos(el)
  const target:XYZ=[x*.001,y*.001,z*.001]
  return {target,eye:[target[0]+h*Math.sin(az),target[1]-h*Math.cos(az),target[2]+d*Math.sin(el)],fov}
}

// Only the optical target is smoothed. The player samples the recorded
// rigid-body matrices directly without blending or changing object positions.
function target(name:string,t:number){
  const out=[0,0,0]
  for(let i=-7;i<=7;i++){
    const p=player.point(name,[0,0,0],t+i*.026)
    for(let j=0;j<3;j++)out[j]+=1000*(8-Math.abs(i))*p[j]/64
  }
  return out
}

function track(f:number,keys:number[][]){
  for(let i=1;i<keys.length;i++){
    const [a,x]=keys[i-1],[b,y]=keys[i]
    if(f<=b)return mix(x,y,(f-a)/(b-a))
  }
  return keys[keys.length-1][1]
}

function view(f:number){
  if(f<48){
    const [x,y,z]=target('bud0',0)
    const u=f/48,q=smooth(2,46,f)
    return {s:0,camera:rig(x+1,y+1,z+2,39-10*q,1.12+.36*u,.86+.11*q,25)}
  }
  if(f<168)throw Error('RGB and mask shots are composited directly from the measurements')
  if(f<216){
    const s=track(f,[[168,.55],[180,1.02],[192,1.73],[210,2.47],[215,2.75]])
    const [x,y,z]=target('bud0',s)
    if(f<192){
      const u=(f-168)/24
      return {s,camera:rig(x,y,z+4-4.7*smooth(178,191,f),79-14*u,1.36+.61*u,.54-.18*u,26)}
    }
    const u=(f-192)/24
    return {s,camera:rig(x+4*u,y-3*u,z-6+2*u,69+20*u,3.57-1.20*u,.36+.81*smooth(194,214,f),26)}
  }
  if(f<276){
    const s=track(f,[[216,3.97],[228,4.49],[240,5.03],[252,5.46],[264,5.93],[275,6.32]])
    const [x,y,z]=target('bud1',s)
    const u=(f-216)/60,roll=smooth(242,259,f),release=smooth(257,274,f)
    return {s,camera:rig(x-17*release,y+2*release,z+4-10*release,76+17*u+15*release,
                       5.03+.29*u-2.06*smooth(232,273,f),.76-.37*smooth(220,241,f)+.94*roll,26)}
  }
  const s=track(f,[[276,7.47],[294,7.89],[300,8.05],[312,8.5],[342,9.1]])
  const [x,y]=target('dock',s)
  const u=smooth(276,325,f),v=(f-276)/84
  return {s,camera:rig(x,y+4-4*u,27-6*u,122-14*u+5*v,.98-.57*u-.36*v,.56-.19*u+.10*v,25)}
}

function render(f:number){
  const {s,camera}=view(f)
  const sample=Math.round(s*100)
  const src=sample/100
  if(src<0||src>player.duration+1e-7)throw Error('Out of range')
  const data=player.capture(src,camera)
  if(player.frame!==sample)throw Error('Unexpected source sample')
  const dot=player.project(player.point('bud0',[.003,.0004,.007605],src))
  return {f,sample,camera,data,port:dot.map(a=>a/edge)}
}

async function open(name:string,sha:string){
  const header=await player.load('/'+name+'.r5z',sha)
  return {frames:header.frames,sha:header.frames_sha256}
}
Object.assign(window,{render,openRecording:open})
