import type { Frame, Vec3 } from '../../src/contract'
import { createScene, type Stage } from '../../src/scene'
import { createSim } from '../../src/sim'
import { preset } from '../../src/lab/challenges'
import { Run } from '../../src/lab/experiment'
import { pathPoints } from '../../src/lab/track'

const fps=30, hz=100
const width=1080, height=936
const clamp=(x:number)=>Math.max(0,Math.min(1,x))
const smooth=(x:number)=>clamp(x)**2*(3-2*clamp(x))

// Shape-preserving Hermite splines apply to the camera only.
function path(keys:number[][]) {
  const x=keys.map(k=>k[0])
  const curves=keys[0].slice(1).map((_,axis)=>{
    const y=keys.map(k=>k[axis+1])
    const widths=x.slice(1).map((v,i)=>v-x[i])
    const d=widths.map((w,i)=>(y[i+1]-y[i])/w)
    const m=x.map((_,i)=>{
      if(!i) return d[0]
      if(i===x.length-1||d[i-1]*d[i]<=0) return 0
      const a=2*widths[i]+widths[i-1], b=widths[i]+2*widths[i-1]
      return (a+b)/(a/d[i-1]+b/d[i])
    })
    return (i:number,u:number)=>{
      const k=widths[i]*u*(1-u)
      return y[i]+(y[i+1]-y[i])*smooth(u)+k*((1-u)*m[i]-u*m[i+1])
    }
  })
  return (t:number)=>{
    const i=Math.max(0,Math.min(x.length-2,x.findLastIndex(v=>v<=t)))
    const u=clamp((t-x[i])/(x[i+1]-x[i]))
    return curves.map(fn=>fn(i,u))
  }
}

// Seconds, azimuth, elevation, vertical extent, target X, Y, Z (metres).
const crane=path([
  [0,    49, 22, .515,.585,-.168,.148],
  [1.02, 53, 15, .379,.609,-.221,.113],
  [1.77, 51, 17, .44, .597,-.204,.119],
  [2.55, 46, 21, .57, .556,-.150,.151],
  [3.40, 39, 25, .70, .512,-.071,.195],
  [4.42, 30, 25, .80, .457,-.030,.213],
  [5.25, 19, 21, .737,.423,-.021,.235],
  [6.42, -6, 26, .91, .402, .004,.202],
  [7.50,-24, 22, .835,.419, .012,.191],
  [8.14,-25, 22, .855,.396, .011,.215],
  [8.56,-23, 22, .930,.332, .008,.265],
  [9.24,-15, 25,1.061,.266, .000,.344],
  [9.46,-13, 31,1.065,.266,-.007,.334],
  [10.1,-11, 64, .941,.319,-.017,.111],
  [10.6,-11, 73, .82, .343,-.019,.045],
])

function camera(stage:Stage,t:number) {
  const [az,el,extent,x,y,z]=crane(t)
  const a=az*Math.PI/180,b=el*Math.PI/180,fov=29
  const r=extent/(2*Math.tan(fov*Math.PI/360))
  stage.setShot([
    x+r*Math.sin(a)*Math.cos(b),
    y-r*Math.cos(a)*Math.cos(b),
    z+r*Math.sin(b),
  ],[x,y,z],fov)
}

function trial(sim:Awaited<ReturnType<typeof createSim>>) {
  const spec=preset('trick','en')
  const frames:Frame[]=[]
  const result=new Run(sim,spec).finish(frames)
  const end=frames.length-1
  if(!result.success||end!==1004||frames.some((f,i)=>Math.abs(f.t-i/hz)>1e-8))
    throw Error('Expected the 10.04 s, 100 Hz successful trick trial')
  const events=frames.flatMap(f=>f.events)
  function one(type:string,step:number) {
    const found=events.filter(e=>e.step===step&&e.type===type)
    if(found.length!==1)throw Error('Expected one '+type+' on step '+step)
    return found[0]
  }
  const cue=(type:string)=>one(type,0).t
  const reversal=spec.scenario.events.find(e=>e.kind==='reverse')
  if(reversal?.tick!==844)throw Error('Expected reversal command at 8.44 s')
  const grasps=events.filter(e=>e.type==='grasp'&&e.step===0)
  if(grasps.length!==2)throw Error('Expected a regrasp')
  const flights=spec.policy.steps.map(({ball},step)=>{
    const start=one('detach',step),rim=one('rim',step),caught=one('caught',step)
    if(!rim.value||!(start.t<rim.t&&rim.t<caught.t))throw Error('Missing flight data')
    return {ball,start:start.t,rim:rim.t,offset:rim.value,caught:caught.t}
  })
  const offset=(i:number)=>(1000*flights[i].offset).toFixed(1)+' mm off center at the rim'
  const captions:[number,string][]=[
    [0,'Drop into the blue cup'],
    [cue('retry'),'Grip lost. Retrying.'],
    [grasps[1].t,'Regrasp'],
    [cue('blocked'),'Rerouting over the wall'],
    [cue('clear'),'Timing the drop'],
    [flights[0].rim,offset(0)],
    [flights[0].caught+.52,'Throw into the white cup'],
    [reversal.tick/hz,'Cups reverse. Arm throws.'],
    [flights[1].rim,offset(1)],
    [end/hz,'Both balls caught'],
  ]
  return {frames,scenario:spec.scenario,captions,flights,end}
}

export async function setup(draft=false) {
  const surface=document.querySelector<HTMLCanvasElement>('#stage')!
  const canvas=document.querySelector<HTMLCanvasElement>('#output')!
  const ctx=canvas.getContext('2d',{alpha:false})!
  const scale=draft ? .75 : 1.75
  surface.style.width=width*scale+'px'
  surface.style.height=height*scale+'px'
  const [stage,sim]=await Promise.all([
    createScene(surface,true),createSim(),document.fonts.load('580 42px Inter'),
    document.fonts.load('500 38px Plex'),
  ])
  const {frames,scenario,captions,flights,end}=trial(sim)
  sim.dispose()
  stage.setPath(pathPoints(scenario),scenario.twin)
  const info={
    fps,hz,end,seed:scenario.seed,flights,interventions:scenario.events,
    lastLive:Math.ceil(end*fps/hz),lastMove:Math.round(10.6*fps),
    total:Math.round(11.4*fps),cover:Math.round(9.3*fps),
  }

  // Reproject recorded ball positions through the moving camera. No prediction,
  // fitted parabola or sampled point from later in the flight is shown.
  function history(f:Frame) {
    const {left,top}=surface.getBoundingClientRect()
    for(const {start,rim,ball} of flights) {
      if(f.t<start||f.t>rim+.26)continue
      const xy=(p:Vec3)=>{
        const [x,y]=stage.project(p)
        return [(x-left)/scale,(y-top)/scale]
      }
      const [bx,by]=xy(f.bodies[ball].p)
      ctx.save()
      ctx.fillStyle='#ffe8cd'
      for(let i=Math.ceil(start*hz);i/hz<=Math.min(f.t,rim);i+=3) {
        const [x,y]=xy(frames[i].bodies[ball].p)
        const distance=Math.hypot(bx-x,by-y)
        ctx.globalAlpha=.86*smooth((distance-34)/36)*(1-smooth((f.t-rim)/.26))
        ctx.beginPath()
        ctx.arc(x,y,3.8,0,Math.PI*2)
        ctx.fill()
      }
      ctx.restore()
    }
  }

  function label(copy:string,x:number,y:number,px:number,mono=false,right=false,color='#f8f9fc') {
    ctx.fillStyle=color
    ctx.textAlign=right?'right':'left'
    ctx.font=mono?'500 '+px+'px Plex':'580 '+px+'px Inter'
    ctx.letterSpacing=(mono?-.025:-.034)*px+'px'
    ctx.fillText(copy,x,y)
  }
  function annotation(f:Frame) {
    const title=captions.findLast(([t])=>t<=f.t)![1]
    const [whole,fraction]=f.t.toFixed(2).split('.')
    const clock='00:'+whole.padStart(2,'0')+'.'+fraction
    const l=48, r=width-l
    ctx.fillStyle='#10141b'
    ctx.fillRect(0,height,width,width-height)
    ctx.fillStyle='#637082'
    for(let i=0;i<=50;i++){
      const h=i%5===0?17:8
      ctx.fillRect(Math.round(l+(r-l)*i/50)-1,height+17-h,2,h)
    }
    ctx.fillStyle='#ff9861'
    ctx.fillRect(Math.round(l+(r-l)*f.t*hz/end)-2,height-6,5,29)
    label(title,l,1006,45)
    label(clock,r,1006,43,true,true)
    label('MuJoCo   /   100 Hz control',l,1050,29,true,false,'#b0bacc')
    label(f.result?'FINAL POSE':'1× SPEED',r,1050,29,true,true,'#b0bacc')
  }
  function draw(n:number) {
    if(!Number.isInteger(n)||n<0||n>=info.total) throw Error('Video frame out of bounds')
    const tick=Math.min(end,Math.round(n*hz/fps))
    const f=frames[tick]
    stage.setFrame(f)
    camera(stage,n/fps)
    stage.render()
    ctx.imageSmoothingQuality='high'
    ctx.drawImage(surface,0,0,width,height)
    history(f)
    annotation(f)
  }
  return {info,draw}
}
