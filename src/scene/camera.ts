import * as T from 'three'
import type { Vec2, Vec3 } from '../contract'

export type View = 'main' | 'close' | 'top' | 'side' | 'rim'
type Angle = { az:number; el:number; target:Vec3; extent:number }

const views:Record<View,Angle> = {
  main:{ az:-34, el:27, target:[.294,-.028,.255], extent:1.096 },
  top:{ az:90, el:62, target:[.262,0,.08], extent:1.16 },
  side:{ az:43, el:13, target:[.315,0,.29], extent:1.10 },
  close:{ az:49, el:17, target:[.472,0,.207], extent:.654 },
  rim:{ az:65, el:65, target:[.46,0,.09], extent:.52 },
}
// The moving white cup draws the elbow farther left. Keep both lanes
// and that extra reach in frame, including on square mobile canvases.
const dualViews:Record<'stationary'|'moving',Angle> = {
  stationary:{...views.main,az:-18,el:30},
  moving:{az:-13,el:29,target:[.203,-.03,.256],extent:1.23},
}
const rad = Math.PI / 180
const mix = T.MathUtils.lerp
const clamp = T.MathUtils.clamp

export class Lens {
  camera = new T.PerspectiveCamera(29,1,.02,26)
  private dual:keyof typeof dualViews|null = null
  private view:View|null = 'main'
  private state = views.main
  private initial = this.state
  private final = this.state
  private start = 0
  private duration = 0
  private fixed = false
  private plane = new T.Plane(new T.Vector3(0,0,1))
  private ray = new T.Raycaster()
  private canvas:HTMLCanvasElement

  constructor(canvas:HTMLCanvasElement) {
    this.canvas=canvas
    this.camera.up.set(0,0,1)
    this.update()
  }
  get moving() {return this.duration > 0}
  private update() {
    const {target,az,el,extent}=this.state
    const {camera}=this
    const distance = extent*.5 / Math.tan(camera.fov * rad * .5) * Math.max(1,1.01/camera.aspect)
    this.place(new T.Vector3(
      Math.sin(az*rad)*Math.cos(el*rad),
      -Math.cos(az*rad)*Math.cos(el*rad),
      Math.sin(el*rad)
    ).multiplyScalar(distance).add(new T.Vector3(...target)),target)
  }
  private place(eye:T.Vector3,target:Vec3) {
    this.camera.position.copy(eye)
    this.camera.lookAt(...target)
    this.camera.updateProjectionMatrix()
    this.camera.updateMatrixWorld()
  }
  resize(width:number,height:number) {
    this.camera.aspect = width/height
    if (this.fixed) this.camera.updateProjectionMatrix()
    else this.update()
  }
  shot(eye:Vec3,target:Vec3,fov=30) {
    this.view=null
    this.duration=0
    this.fixed=true
    this.camera.fov=fov
    this.place(new T.Vector3(...eye),target)
  }
  /** Frame the actual release and cup in the guide. Scrubbing is deterministic,
   * and any manual orbit can take over directly from the displayed angle. */
  lesson(time:number,cup:Vec3,ball:Vec3) {
    const ease=(x:number)=>{const p=clamp(x,0,1);return p*p*(3-2*p)}
    const shot=ease((time+1.35)/1.35)
    const land=ease((time-.12)/.66)
    const start=dualViews.moving
    const span=clamp(Math.hypot(cup[0]-ball[0],cup[1]-ball[1])-.06,0,.48)
    this.fixed=false;this.view=null;this.duration=0
    this.state={
      az:mix(mix(start.az,6,shot),-5+11*ease(span/.35),land),
      el:mix(mix(start.el,19,shot),68,land),
      extent:mix(mix(start.extent,.744,shot),.365+span*1.08,land),
      target:[
        mix(mix(start.target[0],.422,shot),(ball[0]+cup[0])*.5,land),
        mix(mix(start.target[1],.08,shot),(ball[1]+cup[1])*.5,land),
        mix(mix(start.target[2],.26,shot),.093,land),
      ],
    }
    this.update()
  }
  /** A second cup sits behind the shoulder in the normal three-quarter view. */
  setDual(enabled:boolean,twin=false) {
    const next=enabled ? (twin ? 'moving':'stationary') : null
    if (this.dual===next) return
    this.dual=next
    if(this.view==='main') this.set('main',0)
  }
  set(view:View,duration=560,cup?:Vec3,thrown?:Vec3) {
    this.view=view
    this.fixed=false
    this.camera.fov=29
    this.initial=this.state
    this.final=view==='main' && this.dual ? dualViews[this.dual] : views[view]
    if(view==='top' && this.dual==='moving')this.final={az:77,el:73,target:[.446,0,.115],extent:.99}
    if(view==='rim' && cup) this.final={...views.rim,target:[cup[0],cup[1]*.83,.09]}
    // After follow-through the wrist sits over the white cup from the default
    // angle. Look down the lane instead. For a miss, show the resting ball too.
    if(thrown&&cup){
      if(view==='top')this.final={az:-5,el:68,target:[.343,-.049,.085],extent:.95}
      if(view==='rim'){
        const dx=thrown[0]-cup[0],dy=thrown[1]-cup[1]
        const gap=Math.hypot(dx,dy)
        const weight=Math.min(.5,.24/Math.max(.01,gap))
        this.final={az:4,el:gap>.24?82:57,target:[cup[0]+dx*weight,cup[1]+dy*weight-.018,.08],
          extent:clamp(.4+gap*.72,.44,.91)}
      }
    }
    this.duration=duration
    this.start=performance.now()
    this.tick()
    if (duration<=0) {
      this.state=this.final
      this.update()
    }
  }
  orbit(dx:number,dy:number) {
    this.view=null
    this.fixed=false
    this.duration=0
    const scale=140/Math.max(300,this.canvas.clientWidth)
    this.state={
      ...this.state,
      el:clamp(this.state.el+dy*scale,11,86),
      az:this.state.az-dx*scale,
    }
    this.update()
  }
  zoom(factor:number) {
    this.view=null
    this.duration=0
    this.fixed=false
    this.state={...this.state,extent:clamp(this.state.extent/factor,.46,1.95)}
    this.update()
  }
  tick() {
    if (!this.moving) return
    const t=clamp((performance.now()-this.start)/this.duration,0,1)
    const u=t*t*(3-2*t)
    const a=this.initial,b=this.final
    const azimuth = ((b.az-a.az)%360 + 540)%360 - 180
    this.state={
      target: a.target.map((v,i)=>mix(v,b.target[i],u)) as Vec3,
      az:a.az+azimuth*u,el:mix(a.el,b.el,u),extent:mix(a.extent,b.extent,u)
    }
    if (t>=1) this.duration=0
    this.update()
  }
  project(world:Vec3):Vec2 {
    const {width,height,left,top}=this.canvas.getBoundingClientRect()
    const p=new T.Vector3(...world).project(this.camera)
    return [left+(1+p.x)*width/2,top+(1-p.y)*height/2]
  }
  screenToTable(x:number,y:number):Vec2|null {
    const {width,height,left,top}=this.canvas.getBoundingClientRect()
    const coords = new T.Vector2(2*(x-left)/width-1,1-2*(y-top)/height)
    this.ray.setFromCamera(coords,this.camera)
    const p=this.ray.ray.intersectPlane(this.plane,new T.Vector3())
    return p ? [p.x,p.y] : null
  }
}
