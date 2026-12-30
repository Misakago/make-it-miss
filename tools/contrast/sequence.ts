import {createScene} from '../../src/scene'
import {GEOMETRY as G,type Vec3} from '../../src/contract'
import {graphics,lens,mix,remap,fade,out,smooth} from '../film/graphics'
import {record} from './record'

const width=540,height=710,top=157
const fps=30,total=225,release=56,cut=96,end=174
const paper='#fafbff', muted='#b0bdd0', accent='#ff975b', black='#0e1219'

/** One playhead for both columns. Pick a real integrator sample nearest to
 * the presentation time, with the same slow-motion ramps on both sides. */
function playhead(n:number){
  const points=[[0,3640],[19,3740],[release,3880],[105,4110],[126,4190],[146,4258],[end,4350]]
  for(let i=1;i<points.length;i++){
    const [a,x]=points[i-1],[b,y]=points[i]
    if(n<=b)return Math.round(mix(x,y,remap(n,a,b)))
  }
  return points.at(-1)![1]
}

export async function setup(draft=false){
  const surface=document.querySelector<HTMLCanvasElement>('#stage')!
  const canvas=document.querySelector<HTMLCanvasElement>('#output')!
  const ctx=canvas.getContext('2d',{alpha:false})!
  const scale=draft?1:2
  surface.style.width=width*scale+'px'
  surface.style.height=height*scale+'px'
  const [stage,data]=await Promise.all([
    createScene(surface,true),record(),
    document.fonts.load('680 70px Inter'),document.fonts.load('500 34px Plex'),
  ])
  stage.setPath(data.path,true)
  const {save,rect,line,circle,alpha,label,aperture,font}=graphics(ctx)
  const info={fps,total,cover:146,release,cut,end,...data.info}
  const clearance={red:Infinity,white:Infinity}
  const xpos=(i:number)=>width*(i+.5)
  function center(s:string,x:number,y:number,size:number,color=paper,weight=670,mono=false){
    return label(s,x,y,size,color,weight,'center',mono)
  }
  function view(n:number){
    if(n<cut){
      const u=smooth(remap(n,0,102))
      lens(stage,mix(151,157,u),mix(16,18,u),
        [mix(.443,.357,u),mix(.055,.123,u),mix(.219,.233,u)],mix(.663,.614,u),27)
    }else{
      const u=smooth(remap(n,cut,end))
      lens(stage,mix(152,172,u),mix(40,61,u),
        [mix(.288,.222,u),mix(.165,.276,u),mix(.197,.100,u)],mix(.54,.425,u),24)
    }
  }
  function column(i:number,n:number,ms:number){
    const take=data.takes[i]
    const frame=take.get(ms)
    stage.setFrame(frame)
    view(n)
    stage.render()
    const {left,top:origin}=surface.getBoundingClientRect()
    const xy=(point:Vec3)=>{
      const [x,y]=stage.project(point)
      return [(x-left)/scale,(y-origin)/scale] as const
    }
    // Check both rims and the principal extents of the sphere. All headers
    // and numbers are outside this viewport.
    for(const id of ['red','white'] as const){
      const [x,y,z]=frame.bodies[id].p
      const r=id==='white'?G.cupRadius:G.ballRadius
      for(let k=0;k<24;k++){
        const a=k*Math.PI/12
        for(const dz of id==='white'?[0,G.rim]:[-r,0,r]){
          const [u,v]=xy([x+r*Math.sin(a),y+r*Math.cos(a),z+dz])
          clearance[id]=Math.min(clearance[id],u,width-u,v,height-v)
        }
      }
    }
    save(()=>{
      ctx.translate(width*i,top)
      ctx.beginPath();ctx.rect(0,0,width,height);ctx.clip()
      ctx.drawImage(surface,0,0,width,height)
      const [x,y]=xy(frame.bodies.red.p)
      const {free,rim}=take.info
      const travel=ms/1000-free
      const k=1-fade(ms/1000,rim+.016,rim+.109)
      // Past poses only. The left-hand trace includes the bounce at the lip.
      if(k>0&&travel>0){
        for(let at=Math.round(free*1000);at<Math.min(ms,rim*1000);at+=20){
          const [u,v]=xy(take.get(at).bodies.red.p)
          const distance=Math.hypot(x-u,y-v)
          alpha(k*.82*remap(distance,33,65),()=>circle(u,v,3.65,'#ffe4c7'))
        }
      }
      const p=remap(travel,0,.055)
      alpha(Math.sin(p*Math.PI)*.75,()=>aperture(x,y,38+out(p)*28,paper,p*2.8))
    })
  }
  function headers(n:number){
    for(let i=0;i<2;i++){
      const x=xpos(i)
      center(i?'Learned':'Original',x,83,76)
      if(n<release){
        const order=info.order[i]
        center(order+(order===2?'nd':'th')+'-order rule',x,132,34,muted,500,true)
      }else if(n<end){
        center('Opens at '+info.runs[i].opened.toFixed(3)+' s',x,132,32,muted,500,true)
      }
    }
    line([540,30],[540,n<end?867:782],'#364050',2)
  }
  function replay(n:number){
    const ms=playhead(n)
    for(const i of [0,1])column(i,n,ms)
    headers(n)
    if(ms<info.runs[0].rim*1000){
      if(n<release)center('One miss. Six candidate rules.',540,966,67)
      else{
        const parts=['Gripper opens ',info.gap+' ms',' later']
        const size=71
        font(size,670)
        let x=540-parts.reduce((w,s)=>w+ctx.measureText(s).width,0)/2
        parts.forEach((s,i)=>x+=label(s,x,966,size,i===1?accent:paper,670))
      }
      center('Same input  /  MuJoCo  /  '+(ms/1000).toFixed(3)+' s',540,1035,34,muted,500,true)
    }else{
      for(const [i,take] of data.takes.entries()){
        const at=take.info.rim*1000
        const value=ms>=at?take.info.offset.toFixed(1)+' mm':'–'
        center(value,xpos(i),966,87,i?paper:ms>=at?accent:muted)
      }
      center('Offset at rim height',540,1035,37,muted,500,true)
    }
  }
  function scorecard(frame:number){
    headers(frame)
    const {n,catches,hand}=info.heldout
    for(const i of [0,1]){
      const x=xpos(i)
      center(catches[i]+' / '+n,x,249,112)
      for(let j=0;j<n;j++){
        const cx=x+(j%12-5.5)*37,cy=348+Math.floor(j/12)*54
        const k=fade(frame-end,j/19-1,j/19+3)
        if(data.catches[j][i])circle(cx,cy,10*k,paper)
        else if(k>0){
          line([cx-9*k,cy-9*k],[cx+9*k,cy+9*k],accent,6)
          line([cx+9*k,cy-9*k],[cx-9*k,cy+9*k],accent,6)
        }
      }
    }
    center('Unseen simulated throws',540,906,72)
    center('Handwritten rule   '+hand+' / '+n,540,1000,38,muted,500,true)
  }
  function draw(n:number){
    if(!Number.isInteger(n)||n<0||n>=total)throw Error('Frame out of range')
    rect(0,0,1080,1080,black)
    ctx.imageSmoothingQuality='high'
    if(n<end)replay(n)
    else scorecard(n)
  }
  return {draw,info,clearance}
}
