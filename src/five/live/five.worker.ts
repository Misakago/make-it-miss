/**
 * Offline control after the optional runtime download. Only the bundled
 * programs can run. No source code is accepted from messages.
 */
import {createLive, HEIGHT, WIDTH, type Live} from './index'
import {meter} from './measure'
import adapter from './adapter.py?raw'
import robot from '../../../five/robot.py?raw'
import cube from '../../../five/cube.py?raw'
import earbuds from '../../../five/earbuds.py?raw'
import letters from '../../../five/letters.py?raw'
import pens from '../../../five/pens.py?raw'
import {source} from '../controllers'
import {fingerprint,versions,type Edition} from '../edition'
import initial from '../../../five/history/01_once.py?raw'
import rescan from '../../../five/history/02_rescan.py?raw'
import dev from '../../../five/history/index.json'
import type {Variant} from '../session'
import type {Push,Challenge} from '../model'
import {angles} from '../aim/angles'

const fileRoot = new URL('/py-314.0.8/',self.location.href).href
const cvHash = '469a8ba6758ec4e0bce12436da977a1db3a953e320927c3f55ca6233a5d20acf'
const cdn = 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/'
const sources={robot,cube,earbuds,letters,pens,adapter}
const announce=(stage:string,variant?:Variant)=>postMessage({type:'stage',stage,variant})

interface Python {
  FS: {writeFile:(file:string,data:string)=>void}
  globals:{set(name:string,value:unknown):void, get(name:string):any}
  runPython(source:string):any
  loadPackage(id:string,o:{checkIntegrity:boolean}):Promise<void>
}

async function verify(source:string,expected:string){
  const bytes=new TextEncoder().encode(source)
  const hash=await crypto.subtle.digest('SHA-256',bytes)
  if(Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('')!==expected)
    throw Error('Source fingerprint mismatch')
}

async function prepare():Promise<Python>{
  announce('runtime')
  await Promise.all([...versions.map(id=>verify(source(id),fingerprint(id))),
    verify(initial,dev[0].sha256),verify(rescan,dev[1].sha256)])
  const [{loadPyodide},lock]=await Promise.all([
    import(/* @vite-ignore */ fileRoot+'pyodide.mjs'),
    fetch(fileRoot+'pyodide-lock.json').then(r=>r.json())
  ])
  const cv=lock.packages['opencv-python']
  if(cv.sha256!==cvHash||!/^opencv_python-[\w.-]+\.whl$/.test(cv.file_name))throw Error('OpenCV lock mismatch')
  cv.file_name = cdn+cv.file_name
  const py:Python=await loadPyodide({indexURL:fileRoot,packageBaseUrl:fileRoot,lockFileContents:lock})
  announce('vision')
  await py.loadPackage('opencv-python',{checkIntegrity:true})
  for(const [name,data] of Object.entries(sources))py.FS.writeFile(name+'.py',data)
  py.runPython(`
import adapter, numpy as np
def execute(policy, sensor, motors):
    # The same byte-for-byte control program as the native experiment.
    scope={}
    exec(compile(policy,'<controller>','exec'),scope)
    def see():
        return np.frombuffer(sensor().to_py(),np.uint8).reshape(768,1040,3).copy()
    def move(arm,x,y,z,yaw,gap,seconds,roll=0.):
        motors(int(arm),*map(float,(x,y,z,yaw,gap,seconds,roll)))
    scope['play'](see,move)
`)
  return py
}

type Request={task:string,shifted:boolean,seed:number,legacy?:boolean,pair?:boolean,edition?:Edition,challenge?:Challenge}
let ready:Promise<Python>|undefined
let busy=false

async function simulate(py:Python,{task,shifted,seed,legacy,edition=1,challenge}:Request,variant?:Variant){
  announce('compute',variant)
  const program=variant==='rescan'?rescan:variant||legacy?initial:source(edition)
  const policy_sha256=variant==='rescan'?dev[1].sha256:variant||legacy?dev[0].sha256:fingerprint(edition)
  const api=py.globals.get('adapter')
  const run=py.globals.get('execute')
  const tick=api.observe
  let sim:Live|undefined
  try{
    // Intervention belongs to the host. The controller still gets just pixels.
    const {xml,options}=JSON.parse(challenge===undefined
      ?api.setup(task,!!shifted,seed):api.setup(task,!!shifted,seed,challenge))
    let audit:ReturnType<typeof meter>
    const pulses:[number,string][]=[]
    sim=await createLive(xml,{...options,guard(){audit.guard()},observe(s){
      const force:string=tick(audit.state())
      audit.apply(force)
      if(variant&&force)pulses.push([s.elapsed,force])
    }})
    audit=meter(sim)
    api.bind(audit.meta,audit.state())
    const frames:Uint8Array[]=[]
    const views:number[]=[]
    const actions:number[][]=[]
    let sensorError:unknown
    const sense=()=>{
      if(views.length>=64)throw Error('Observation limit')
      let rgb:Uint8Array
      try{rgb=sim!.see()}catch(e){sensorError=e;throw e}
      // A paired run only needs its opening RGB for the comparison.
      if(!variant||!views.length)frames.push(rgb.slice())
      views.push(sim!.elapsed)
      return rgb
    }
    const motors=(...args:Parameters<Live['move']>)=>{
      if(!frames.length||actions.length>=96)throw Error('Motion limit')
      const start=sim!.elapsed
      sim!.move(...args)
      actions.push([start,...args] as number[])
    }
    let error:string|null=null
    try{run(program,sense,motors)}
    catch(e){
      if(sensorError||!frames.length)throw sensorError||e
      // Keep the failed policy's line numbers and reason. Worker script
      // addresses and page-specific stack frames don't belong in a receipt.
      const lines=String(e).trim().split(/\r?\n/)
      error=[...lines.filter(s=>s.includes('File "<controller>"')),lines.at(-1)||'Control failed']
        .join('\n').replace(/(?:https?|file|blob):\S+/g,'[source]').slice(-400)
    }
    const seconds=sim.elapsed
    sim.settle()
    const score=JSON.parse(api.score())
    const stats=audit.status()
    const ok=!!score.ok&&!error&&!stats.arms_hit&&!stats.warnings&&stats.penetration_mm<=2&&
      sim.d.qpos.every(Number.isFinite)&&sim.d.qvel.every(Number.isFinite)
    const result={task,shifted,seed,...(challenge?{challenge}:{}),score,seconds,views:views.length,moves:actions.length,ok,error,...stats,policy_sha256,camera_backend:sim.cameraBackend}
    const trace=sim.trace({task,result,views,actions,local:true,legacy:!!legacy||!!variant,...(variant?{variant}:{})})
    return {trace,frames,actions,seconds,pulses,pushes:score.pushes as Push[]|undefined}
  }finally{
    tick.destroy();api.destroy();run.destroy();sim?.dispose()
  }
}

async function compute(request:Request){
  const {task,shifted,seed,legacy,pair,challenge}=request
  if(!['letters','shoves','pens','earbuds','cube'].includes(task)||!Number.isSafeInteger(seed)||seed<0||
      typeof shifted!=='boolean'||(pair&&task!=='shoves')||
      (request.edition!==undefined&&(!versions.includes(request.edition)||legacy||pair))||
      (challenge!==undefined&&(pair||legacy||!((challenge==='wide'||angles(challenge))&&task==='shoves'||challenge==='shell'&&task==='earbuds')))||
      (legacy&&task!=='shoves'&&task!=='letters'))throw Error('Invalid layout')
  const py=await (ready??=prepare())
  if(!pair){
    const {trace,frames}=await simulate(py,request)
    const transfer=[trace.values.buffer,...frames.map(f=>f.buffer)] as ArrayBuffer[]
    postMessage({type:'episode',trace,frames},{transfer})
    return
  }
  // setup() resets the scene, judge and all three RNGs for each run.
  const a=await simulate(py,request,'once')
  const b=await simulate(py,request,'rescan')
  const first=a.frames[0],second=b.frames[0]
  const sameOpening=first.length===WIDTH*HEIGHT*3&&second.length===first.length&&first.every((x,i)=>x===second[i])
  a.frames.length=b.frames.length=0
  // Four letters take eight commands each. An aborted or empty prefix cannot match.
  const last=a.actions.at(-1)
  const samePrefix=a.actions.length>=32&&b.actions.length>=a.actions.length&&!!last&&
    Math.min(a.seconds,b.seconds)+1e-8>=last[0]+last[7]&&
    a.actions.every((row,i)=>row.length===b.actions[i].length&&row.every((v,j)=>Object.is(v,b.actions[i][j])))
  // Compare every applied wrench and its tick as well as both observed effects.
  // Each completed pulse contains four 10 ms intervals.
  const samePushes=a.pushes?.length===2&&a.pushes.every(p=>p[4]===.04)&&
    JSON.stringify(a.pushes)===JSON.stringify(b.pushes)&&a.pulses.length===8&&
    JSON.stringify(a.pulses)===JSON.stringify(b.pulses)
  const before=a.trace,after=b.trace
  postMessage({type:'pair',before,after,sameOpening,samePrefix,samePushes},
    {transfer:[before.values.buffer,after.values.buffer]})
}

self.onmessage=async ({data})=>{
  if(busy)return
  busy=true
  try{await compute(data)}
  catch(e){
    console.error(e)
    ready=undefined
    postMessage({type:'error',error:String(e).slice(0,600)})
  }finally{busy=false}
}
