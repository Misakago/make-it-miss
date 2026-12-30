import type { Frame, Vec3 } from '../../src/contract'
import { createSim } from '../../src/sim'
import { createScene, type Stage } from '../../src/scene'
import { Run } from '../../src/lab/experiment'
import { parsePolicy } from '../../src/policy'
import { pathPoints, initialScenario, type Scenario } from '../../src/lab/track'
import learning from '../../experiments/learning.json'

const hz=100, fps=50, rise=106, hold=200
const width=908, height=672, gap=24
const starter=parsePolicy(learning.request.previous)
const policies=[starter,parsePolicy(learning.repair.policy,starter)]
const ink='#12151a', blue='#1646ec', muted='#505764'
const green='#046945', rust='#a63c0e'

function isInitial(value:unknown):value is Scenario {
  return JSON.stringify(value)===JSON.stringify(initialScenario())
}

function record(run:Run){
  const frames:Frame[]=[]
  const result=run.finish(frames)
  if(!frames.every((f,i)=>Math.abs(f.t-i/hz)<1e-7)) throw Error('Expected a 100 Hz recording')
  const events=frames.flatMap(f=>f.events)
  function event(name:string) {
    const found=events.filter(e=>e.type===name)
    if(found.length!==1) throw Error('Expected exactly one '+name)
    return found[0]
  }
  const opened=event('release'), free=event('detach'), rim=event('rim')
  if(!(opened.t<free.t && free.t<rim.t && rim.value===result.error)) throw Error('Inconsistent events')
  const end=frames.length-1
  return {frames,summary:{opened:opened.t,free:free.t,rim:rim.t,offset:rim.value!,end,result}}
}

/** One camera for both views. Only the frozen poses are inspected from above. */
function lens(stage:Stage,u:number){
  const lerp=(a:number,b:number)=>a+(b-a)*u
  const a=lerp(120,105)*Math.PI/180, b=lerp(14.5,63)*Math.PI/180
  const center:Vec3=[lerp(.434,.455),lerp(-.015,.13),lerp(.267,.048)]
  const fov=27
  const d=lerp(.78,.448)/(2*Math.tan(fov*Math.PI/360))
  stage.setShot([
    center[0]+d*Math.sin(a)*Math.cos(b),
    center[1]-d*Math.cos(a)*Math.cos(b),
    center[2]+d*Math.sin(b),
  ],center,fov)
}

export async function setup(){
  const scenario:unknown=learning.scenario
  if(!isInitial(scenario))throw Error('Initial scenario has changed')
  const work=document.querySelector<HTMLCanvasElement>('#work')!
  const canvas=document.querySelector<HTMLCanvasElement>('#frame')!
  const ctx=canvas.getContext('2d',{alpha:false})!
  ctx.imageSmoothingQuality='high'
  work.style.width=width*2+'px'
  work.style.height=height*2+'px'
  const mark=new Image()
  mark.src='/favicon.svg'
  const [stage,sim]=await Promise.all([
    createScene(work),createSim(),mark.decode(),
    document.fonts.load('650 40px Inter'),document.fonts.load('500 32px Plex'),
  ])
  const runs=policies.map(policy=>record(new Run(sim,{scenario,policy})))
  sim.dispose()
  if(runs[0].summary.result.success || !runs[1].summary.result.success)throw Error('Unexpected result')
  const shortest=Math.min(...runs.map(r=>r.summary.end))
  for(let tick=0;tick<=shortest;tick++){
    const [a,b]=runs.map(r=>r.frames[tick].bodies.blue.p)
    if(a.some((x,i)=>Math.abs(x-b[i])>1e-8))throw Error('Mismatched cup positions at tick '+tick)
  }
  stage.setPath(pathPoints(scenario))
  const end=Math.max(...runs.map(r=>r.summary.end))
  const lead=Math.round((runs[0].summary.opened-runs[1].summary.opened)*1000)
  const info={hz,fps,end,rise,hold,total:end+rise+hold,seed:scenario.seed,runs:runs.map(r=>r.summary)}
  function label(copy:string,x:number,y:number,size:number,weight=500,fill=ink,align:CanvasTextAlign='left',mono=false){
    ctx.fillStyle=fill
    ctx.textAlign=align
    ctx.font=weight+' '+size+'px '+(mono?'Plex':'Inter')
    ctx.letterSpacing=size*(mono?-.045:-.033)+'px'
    ctx.fillText(copy,x,y)
  }
  const separator=(x:number,y:number,w:number,h:number)=>{
    ctx.fillStyle='#d9dce1'
    ctx.fillRect(x,y,w,h)
  }
  function draw(tick:number){
    if(!Number.isInteger(tick)||tick<0||tick>=info.total)throw Error('Frame out of range')
    const u=Math.max(0,Math.min(1,(tick-end)/rise))
    const v=u*u*u*(10+u*(-15+6*u))
    ctx.fillStyle='#fcfcfb'
    ctx.fillRect(0,0,1920,1080)
    ctx.drawImage(mark,36,29,56,56)
    label('Make It Miss',104,73,46,755)
    separator(408,34,2,46)
    const compared=tick/hz>=runs[0].summary.opened
    label(compared?'Patch opens '+lead+' ms earlier':'Same cup path',440,69,34,520,compared?blue:muted)
    label('MuJoCo    /    Seed '+info.seed+'    /    100 Hz control    /    '+(tick>=end?'Final poses':'1× speed'),1880,69,29,500,muted,'right')
    separator(40,108,1840,2)
    separator(959,132,2,44)
    runs.forEach(({frames,summary:s},i)=>{
      const x=40+i*(width+gap), y=198
      const f=frames[Math.min(tick,s.end)]
      const color=i?blue:ink
      const outcome=s.result.success?green:rust
      const phase=({
        idle:'Ready',approach:'Approach',grasp:'Grasp',lift:'Lift',carry:'Carry',
        avoid:'Avoid',hover:'Waiting',release:'Opening',flight:'Free flight',
        settle:'Settling',success:'Caught',failure:'Missed',
      })[f.phase]
      label(i?'AI patch':'Starter',x+8,167,41,685,color)
      label(i?'Predicted cup position':'Current cup position',x+193,165,29,480,muted)
      label((f.result?'Frozen at  ':'')+f.t.toFixed(2)+' s',x+width-8,165,32,500,ink,'right',true)
      stage.setFrame(f)
      lens(stage,v)
      stage.render()
      ctx.save()
      ctx.beginPath()
      ctx.roundRect(x,y,width,height,23)
      ctx.clip()
      ctx.drawImage(work,x,y,width,height)
      ctx.restore()
      const tone=f.result?outcome:color
      ctx.fillStyle='#ffffffed'
      ctx.font='600 30px Inter'
      ctx.letterSpacing='-0.99px'
      ctx.beginPath()
      ctx.roundRect(x+20,y+20,ctx.measureText(phase).width+72,56,28)
      ctx.fill()
      ctx.fillStyle=tone
      ctx.beginPath()
      ctx.arc(x+48,y+48,8,0,Math.PI*2)
      ctx.fill()
      label(phase,x+68,y+59,30,600,tone)
      const t=f.t
      const values=[
        ['Cup center Y', (f.bodies.blue.p[1]>=0?'+':'')+(f.bodies.blue.p[1]*1000).toFixed(1)+' mm'],
        ['Open command', t>=s.opened?s.opened.toFixed(3)+' s':'—'],
        ['Flight starts',t>=s.free?s.free.toFixed(3)+' s':'—'],
        ['Offset at rim',t>=s.rim?(s.offset*1000).toFixed(1)+' mm':'—'],
      ]
      values.forEach(([key,value],k)=>{
        const left=x+8+k*231
        if(k)separator(left-21,909,2,95)
        label(key,left,938,26,500,muted)
        label(value,left,996,38,500,k===3&&f.result?outcome:ink,'left',true)
      })
      ctx.fillStyle='#e2e3e7'
      ctx.fillRect(x,1034,width,6)
      ctx.fillStyle=color
      ctx.fillRect(x,1034,width*Math.min(tick,s.end)/end,6)
    })
  }
  return {info,draw}
}
