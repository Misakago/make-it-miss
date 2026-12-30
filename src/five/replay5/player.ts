import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {readReplay,timeline,type Trace,type Header,type Replay,type Source,type XYZ} from './format'
import {lighting} from './lighting'
import {parts} from './parts'

export type Camera='main'|'top'|'close'|'orbit'
export interface State {
  currentTime:number
  duration:number
  frame:number
  playing:boolean
  speed:number
  camera:Camera|'custom'
}
export interface Options {
  dark?:boolean
  onChange?:(state:State)=>void
  output?:[number,number]
  transparent?:boolean
}
export interface Shot {eye:XYZ;target:XYZ;fov?:number}
const clamp=T.MathUtils.clamp

/** The host owns the canvas dimensions and transport UI. The player never
 * modifies a sampled pose or fills in an intermediate body transform. */
export function createPlayer(canvas:HTMLCanvasElement,options:Options={}){
  const renderer=new T.WebGLRenderer({canvas,alpha:!!options.transparent,antialias:true,powerPreference:'high-performance'})
  const scene=new T.Scene()
  const lens=new T.PerspectiveCamera(28,1,.016,6)
  lens.up.set(0,0,1)
  lens.position.set(.2,-.64,.7)
  const controls=new OrbitControls(lens,canvas)
  controls.maxPolarAngle=Math.PI*.49
  controls.minDistance=.115
  controls.maxDistance=3
  controls.zoomToCursor=true
  controls.rotateSpeed=.77
  controls.screenSpacePanning=true
  const mobile=matchMedia('(pointer:coarse)').matches
  const light=lighting(scene,renderer,mobile&&!options.output,!!options.transparent)
  let dark=!!options.dark
  light.dark(dark)
  let recording:Replay|undefined
  let model:ReturnType<typeof parts>|undefined
  let loading:AbortController|undefined
  let streaming=false
  let time=0,frame=-1,speed=1,playing=false,stamp=0,raf=0
  let mode:Camera|'custom'='main'
  let dirty=true,disposed=false,placing=false
  const state=():State=>({currentTime:time,duration:recording?.duration??0,frame,playing,speed,camera:mode})
  const report=()=>options.onChange?.(state())

  function camera(){
    if(!recording||mode==='custom')return
    if(lens.fov!==28){lens.fov=28;lens.updateProjectionMatrix()}
    const {header,values:v,stride}=recording
    const {bodies}=header
    const cube=bodies.indexOf('cube'),cup=bodies.indexOf('cup')
    const dock=bodies.indexOf('dock'),wrist=bodies.indexOf('arm0')
    const close=mode==='close',over=mode==='top'
    const u=recording.duration>0?time/recording.duration:0
    const at=(id:number)=>Math.max(0,frame)*stride+1+id*12
    const smooth=(t:number)=>{const k=clamp(t,0,1);return k*k*(3-2*k)}
    const mix=T.MathUtils.lerp
    // Choose the unobstructed side of the grasp. The overhead crossbar
    // occludes a held letter from above. Once rolled, the wrist points
    // toward -Y, so view a vertical pen from the opposite side.
    let azimuth=.62,elevation=.615,span=.555
    const target=controls.target
    target.set(0,.009,.041)
    if(cube>=0){
      const p=1+cube*12
      azimuth=Math.atan2(v[p+6],v[p+3])+.7
      elevation=close?.38:.48
      span=close?.181:.32
      target.set(v[p],v[p+1],close?.042:.065)
    }else if(cup>=0){
      azimuth=-2.53
      elevation=.79
      target.set(0,0,.098)
    }else if(dock>=0){
      azimuth=-2.17
      elevation=.84
      span=.50
      target.set(.008,-.016,.041)
    }
    if(close&&wrist>=0&&cube<0){
      const p=at(wrist),x=v[p],y=v[p+1],z=v[p+2]
      const roll=smooth(1.-v[p+11])
      const park=smooth((Math.hypot(x,y)-.215)/.063)
      if(dock>=0){
        const d=at(dock),home=Math.max(park,smooth((z-.082)/.026))
        // View from the uncovered +Y side of the wrist while it rolls.
        azimuth=Math.PI+mix(.78*Math.atan2(v[p+6],v[p+3])-.21,.34,Math.max(home,roll))
        elevation=.71+.63*roll
        span=.15
        target.set(mix(x,v[d],home),mix(y,v[d+1],home),mix(z+.005,.026,home))
      }else if(cup>=0){
        const c=at(cup)
        azimuth=-2.61
        elevation=.52+.23*roll
        span=.245
        target.set(mix(x,v[c],park),mix(y,v[c+1],park),mix(z+.009-.032*roll,.07,park))
      }else{
        const home=Math.max(park,smooth((z-.082)/.028))
        // The local X axis spans the two pads. Turn part of the way
        // with it, avoiding end-on views and discontinuities at ±pi.
        azimuth=mix(.88*v[p+6],0,home)
        elevation=mix(.465,1.17,home)
        span=mix(.206,.38,home)
        const center=bodies.indexOf('J')>=0?-.07:0
        target.set(mix(x,0,home),mix(y,center,home),mix(z+.014,.009,home))
      }
    }
    if(over){azimuth=0;elevation=1.569;span=.51;target.set(0,0,0)}
    if(mode==='orbit')azimuth+=-.36+.72*u
    const extent=span*Math.max(cube>=0?.83:.81,1.03/lens.aspect)
    const r=extent/(2*Math.tan(lens.fov*Math.PI/360))
    placing=true
    lens.position.set(Math.sin(azimuth)*Math.cos(elevation),
      -Math.cos(azimuth)*Math.cos(elevation),Math.sin(elevation)).multiplyScalar(r).add(target)
    controls.update()
    placing=false
  }
  function place(view:Camera|Shot){
    if(typeof view==='string'){
      mode=view
      camera()
      return
    }
    mode='custom'
    lens.position.set(...view.eye)
    lens.fov=view.fov??28
    controls.target.set(...view.target)
    lens.lookAt(controls.target)
    lens.updateProjectionMatrix()
    lens.updateMatrixWorld()
  }
  function render(){
    if(disposed||!recording||!model)return
    const index=recording.index(time)
    if(frame!==index){
      frame=index
      model.sample(frame,recording.values)
      dirty=true
      if(mode==='close'||mode==='orbit')camera()
    }
    if(dirty){light.update();dirty=false}
    renderer.render(scene,lens)
  }
  function resize(){
    const [width,height]=options.output??[Math.max(1,canvas.clientWidth),Math.max(1,canvas.clientHeight)]
    const dpr=options.output?1:Math.min(Math.max(1.375,devicePixelRatio||1),2,Math.sqrt((mobile?1.8e6:4e6)/(width*height)))
    renderer.setDrawingBufferSize(width,height,dpr)
    lens.aspect=width/height
    lens.updateProjectionMatrix()
    camera();render()
  }
  const observer=new ResizeObserver(resize)
  if(!options.output)observer.observe(canvas)
  controls.addEventListener('start',()=>{mode='custom';report()})
  controls.addEventListener('change',()=>{if(!placing)render()})
  function animate(now:number){
    if(!playing||!recording)return
    time=Math.min(recording.duration,time+Math.max(0,now-stamp)*.001*speed)
    stamp=now
    if(time>=recording.duration)playing=false
    if(frame!==recording.index(time))render()
    report()
    if(playing)raf=requestAnimationFrame(animate)
  }
  function pause(){
    if(!playing)return
    playing=false
    cancelAnimationFrame(raf)
    report()
  }
  function seek(seconds:number){
    if(!recording||!Number.isFinite(seconds))return
    time=clamp(seconds,0,recording.duration)
    stamp=performance.now()
    render();report()
  }
  function play(){
    if(playing||disposed||!recording?.duration)return
    if(time>=recording.duration)seek(0)
    playing=true
    stamp=performance.now()
    raf=requestAnimationFrame(animate)
    report()
  }
  function visibility(){if(document.hidden)pause()}
  function install(next:Replay,live:boolean,reset:boolean){
    pause()
    if(!streaming||!live||reset){
      const meshes=parts(scene,next)
      model?.dispose()
      model=meshes
      light.table(next.header.geoms.find(g=>g.type==='plane'&&g.name==='table')?.rgba)
      mode='main'
    }
    streaming=live
    recording=next
    frame=-1;time=live?next.duration:0
    if(mode==='top'||mode==='main')camera()
    render();report()
  }
  document.addEventListener('visibilitychange',visibility)
  resize()
  return {
    get currentTime(){return time}, get duration(){return recording?.duration??0},
    get playing(){return playing}, get speed(){return speed}, get frame(){return frame},
    get header():Header|undefined{return recording?.header},
    async load(source:Source,sha256?:string){
      if(disposed)throw Error('Disposed player')
      loading?.abort()
      loading=new AbortController()
      const signal=loading.signal
      pause()
      const next=await readReplay(source,sha256,signal)
      signal.throwIfAborted()
      install(next,false,true)
      return next.header
    },
    live(trace:Trace,reset=false){
      if(disposed)throw Error('Disposed player')
      loading?.abort()
      loading=undefined
      install(timeline(trace),true,reset)
    },
    play,pause,seek,render,resize,state,
    seekFrame(index:number){
      if(recording&&Number.isInteger(index))seek(recording.time(clamp(index,0,recording.header.frames-1)))
    },
    setCamera(next:Camera|Shot){
      place(next);render();report()
    },
    point(body:string,local:XYZ=[0,0,0],seconds=time):XYZ{
      if(!recording)throw Error('No recording')
      const index=recording.header.bodies.indexOf(body)
      if(index<0)throw Error('Unknown body '+body)
      const p=recording.stride*recording.index(seconds)+1+index*12
      const v=recording.values,[x,y,z]=local
      return [
        v[p]+v[p+3]*x+v[p+4]*y+v[p+5]*z,
        v[p+1]+v[p+6]*x+v[p+7]*y+v[p+8]*z,
        v[p+2]+v[p+9]*x+v[p+10]*y+v[p+11]*z,
      ]
    },
    project(world:XYZ):[number,number]{
      const p=new T.Vector3(...world).project(lens)
      return [(1+p.x)*canvas.width*.5,(1-p.y)*canvas.height*.5]
    },
    capture(seconds:number,shot?:Shot,type='image/png',quality=.98){
      if(!recording)throw Error('No recording')
      pause()
      if(shot)place(shot)
      seek(seconds)
      return canvas.toDataURL(type,quality)
    },
    setDark(enabled:boolean){
      dark=enabled
      light.dark(dark)
      render()
    },
    setSpeed(value:number){
      if(Number.isFinite(value)&&value>0){speed=value;stamp=performance.now();report()}
    },
    dispose(releaseContext=false){
      if(disposed)return
      disposed=true
      pause()
      loading?.abort()
      document.removeEventListener('visibilitychange',visibility)
      observer.disconnect()
      controls.dispose()
      model?.dispose();light.dispose();renderer.dispose()
      if(releaseContext)renderer.forceContextLoss()
      model=undefined;recording=undefined
    },
  }
}
export type Player=ReturnType<typeof createPlayer>
