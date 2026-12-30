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

function view(f:number){
  if(f<60){
    const u=f/60
    const s=f<36?mix(15.058,15.335,f/36):mix(15.335,15.83,(f-36)/24)
    const drop=smooth(4,25,f)
    const rise=smooth(43,57,f)
    return {s,camera:rig(1,-126,10-3*drop+3*rise,136-23*u+19*rise,-.045+.22*u,.61+.24*u,24)}
  }
  if(f<120){
    const cycle=Math.floor((f-60)/12),u=(f-60)/60
    const s=18.86+cycle*3.52+(f%12-6)*.056
    return {s,camera:rig(1,-128,13,136-18*u,.18-.30*u,.75+.20*u)}
  }
  if(f<312)throw Error('The middle section is drawn directly from the RGB evidence')
  if(f<360){
    const k=f-312
    const s=k<18?mix(14.63,15.35,k/18):mix(15.35,17.35,(k-18)/30)
    const [x,y,z]=target('E',s)
    const u=k/48
    return {s,camera:rig(x*.92+5,y*.84-27,z*.85+8,149+26*u,.63+.29*u,.68-.17*u)}
  }
  const k=f-360
  const s=k<18?mix(18.04,18.87,k/18):k<47?mix(18.87,20.37,(k-18)/29):
          Math.min(22,mix(20.37,22,(k-47)/38))
  const [x,y,z]=target('P',s)
  const u=smooth(10,75,k),swing=smooth(28,112,k)
  return {s,camera:rig(x*.87*(1-u),mix(y*.83-24,-70,u),mix(z*.69+18,11,u),
                       155+212*u-52*swing,1.19-1.21*smooth(0,90,k),.55+.79*swing)}
}

function render(f:number){
  const {s,camera}=view(f)
  const sample=Math.round(s*100)
  const src=sample/100
  if(src<0||src>player.duration+1e-7)throw Error('Out of range')
  const data=player.capture(src,camera)
  if(player.frame!==sample)throw Error('Unexpected source sample')
  return {f,sample,camera,data}
}

async function open(name:string,sha:string){
  const header=await player.load('/'+name+'.r5z',sha)
  return {frames:header.frames,sha:header.frames_sha256}
}
Object.assign(window,{render,openRecording:open})
