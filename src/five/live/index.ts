import loadMujoco,{type MainModule,type MjModel,type MjData,type MjContact} from '@mujoco/mujoco'
import {Sensor,type Canvas} from './sensor'
import {CpuSensor} from './cpu'
import {describe,Track} from './trace'

export {WIDTH,HEIGHT} from './sensor'
export const HOME=[[.245,.16,.17,0,.106,0],[0,.196,.020,0,.106,0]] as const
const channels=[[0,1,2,3,5,4,4],[0,1,2,3,4,4]] as const
export type LiveOptions={
  observe?:(s:Live)=>void
  /** Audit each integration step during actions and passive settling. */
  guard?:(s:Live)=>void
  canvas?:Canvas
  /** Multipliers for the MJCF headlight ambient and first light diffuse. */
  ambient?:number
  light?:number
  /** World-space displacement of the overhead camera, in metres. */
  cameraXY?:[number,number]
  /** Additional camera yaw around the world Z axis, in radians. */
  cameraYaw?:number
}

let library:Promise<MainModule>|undefined
async function wasm(){
  if(typeof location==='undefined')return loadMujoco()
  const {default:url}=await import('@mujoco/mujoco/mujoco.wasm?url')
  return loadMujoco({locateFile:()=>new URL(url,location.origin).href})
}

// Python's round ties to even. The servo uses tick counts, never wall time.
function round(x:number){
  const n=Math.floor(x)
  return x-n===.5?n+n%2:Math.round(x)
}

export async function createLive(xml:string,options:LiveOptions={}){
  const mj=await (library??=wasm())
  const m=mj.MjModel.from_xml_string(xml)
  try{
    const d=new mj.MjData(m)
    try{return new Live(mj,m,d,options)}
    catch(e){d.delete();throw e}
  }catch(e){m.delete();throw e}
}

/** Host-side state. Give the policy access only to see and move.
 * No object coordinates are set during initialization or control. */
export class Live{
  readonly dt:number
  readonly start:number
  readonly camera:number
  private sensor?:Sensor|CpuSensor
  get cameraBackend(){return this.sensor instanceof CpuSensor?'software':'webgl2'}
  private track:Track
  private observed=-1
  private targets:number[][]=HOME.map(row=>[...row])
  private stride:number
  private disposed=false
  constructor(readonly mj:MainModule,readonly m:MjModel,readonly d:MjData,private options:LiveOptions){
    const opt=m.opt
    this.dt=opt.timestep
    opt.delete()
    this.stride=round(.01/this.dt)
    this.camera=mj.mj_name2id(m,mj.mjtObj.mjOBJ_CAMERA.value,'overhead')
    if(this.camera<0||m.nu!==13||this.stride<1)throw Error('Expected the five-task arm model and overhead camera')
    const i=this.camera*3,[dx,dy]=options.cameraXY??[0,0]
    m.cam_pos[i]+=dx;m.cam_pos[i+1]+=dy
    if(options.cameraYaw){
      const q=this.camera*4,a=options.cameraYaw/2,c=Math.cos(a),s=Math.sin(a)
      const [w,x,y,z]=m.cam_quat.subarray(q,q+4)
      m.cam_quat.set([c*w-s*z,c*x-s*y,c*y+s*x,c*z+s*w],q)
    }
    const vis=m.vis,head=vis.headlight
    for(let i=0;i<3;i++){
      head.ambient[i]*=options.ambient??1
      m.light_diffuse[i]*=options.light??1
    }
    head.delete();vis.delete()
    for(let i=0,n=round(.12/this.dt);i<n;i++)mj.mj_step(m,d)
    mj.mj_forward(m,d)
    this.start=d.time
    this.track=new Track(describe(mj,m,this.dt))
    this.track.append(d)
  }

  get elapsed(){return this.d.time-this.start}

  /** Embind contact handles are valid only for this callback. */
  contacts(visit:(c:MjContact,index:number)=>void){
    const {d}=this
    if(!d.ncon)return
    const list=d.contact
    try{
      for(let i=0;i<d.ncon;i++){
        const c=list.get(i)!
        try{visit(c,i)}finally{c.delete()}
      }
    }finally{list.delete()}
  }

  private notify(){
    if(this.observed===this.d.time)return
    this.observed=this.d.time
    // Keep the same pre-integration body transforms that Python exposes
    // after mj_step. Extra mj_forward calls would change the next solve.
    this.track.append(this.d)
    this.options.observe?.(this)
  }

  see=():Uint8Array=>{
    if(this.disposed)throw Error('Disposed simulation')
    if(!this.sensor){
      // Decide once, before any pixels or actions exist. Never retry a miss
      // or replace a camera during an episode.
      const {m,d,camera,track:{header},options:{canvas}}=this
      if(canvas||typeof OffscreenCanvas!=='undefined'){
        try{this.sensor=new Sensor(m,d,header,camera,canvas)}
        catch(error){
          if(canvas||!(error instanceof Error)||!/webgl|context/i.test(error.message))throw error
        }
      }
      this.sensor??=new CpuSensor(m,d,header,camera)
    }
    return this.sensor.read()
  }

  move=(arm:number,x:number,y:number,z:number,yaw:number,gap:number,seconds:number,roll=0)=>{
    if(this.disposed)throw Error('Disposed simulation')
    if((arm!==0&&arm!==1)||![x,y,z,yaw,gap,seconds,roll].every(Number.isFinite))
      throw RangeError('Invalid arm or non-finite target')
    if(x<-.36||x>.36||y<-.29||y>.33||z<0||z>.36)throw RangeError('Outside workspace')
    if(gap<0||gap>.124||seconds<=0||Math.abs(yaw)>2*Math.PI||Math.abs(roll)>Math.PI/2+1e-8||arm&&roll!==0)
      throw RangeError('Target outside actuator limits')
    if(this.elapsed+seconds>45+1e-7)throw RangeError('Virtual time budget exceeded')
    const {m,d,mj}=this
    const n=Math.max(1,round(seconds/this.dt)),home=HOME[arm],from=this.targets[arm]
    const end=[x,y,z,yaw,gap,roll],order=channels[arm],offset=arm?7:0
    this.notify()
    for(let i=1;i<=n;i++){
      const t=i/n,w=t*t*t*(10+t*(-15+6*t)),ctrl=d.ctrl
      for(let j=0;j<order.length;j++){
        const k=order[j]
        ctrl[offset+j]=((from[k]-home[k])+(end[k]-from[k])*w)*(k===4?.5:1)
      }
      mj.mj_step(m,d)
      this.options.guard?.(this)
      if(i%this.stride===0)this.notify()
    }
    this.notify()
    this.targets[arm]=end
  }

  settle(seconds=.6){
    if(this.disposed||!Number.isFinite(seconds)||seconds<0||seconds>45)throw RangeError('Invalid settling interval')
    const {mj,m,d}=this
    for(let i=0,n=round(seconds/.01);i<n;i++){
      for(let j=0;j<this.stride;j++){
        mj.mj_step(m,d)
        this.options.guard?.(this)
      }
      this.notify()
    }
  }

  trace(meta?:Record<string,unknown>){return this.track.snapshot(meta)}
  archive(meta?:Record<string,unknown>){return this.track.archive(meta)}
  dispose(){
    if(this.disposed)return
    this.disposed=true
    this.sensor?.dispose()
    this.d.delete();this.m.delete()
  }
}
