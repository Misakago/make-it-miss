import type {MainModule,MjModel,MjData} from '@mujoco/mujoco'
import type {Geom,Header,XYZ} from '../replay5/format'
import {gzipSync} from 'fflate'

const xyz=(a:ArrayLike<number>,i:number):XYZ=>[a[i],a[i+1],a[i+2]]

/** MuJoCo's null mj_id2name result is not a string in C. Read the model
 * name table directly so anonymous decorative geoms always keep name "". */
export function describe(mj:MainModule,m:MjModel,dt:number):Header{
  const names:Uint8Array=m.names
  const decoder=new TextDecoder()
  const name=(i:number)=>i<0?'':decoder.decode(names.subarray(i,names.indexOf(0,i)))
  const bodies=Array.from({length:m.nbody},(_,i)=>name(m.name_bodyadr[i]))
  const types:Record<number,Geom['type']>={0:'plane',2:'sphere',3:'capsule',4:'ellipsoid',5:'cylinder',6:'box'}
  const geoms:Geom[]=Array.from({length:m.ngeom},(_,i)=>{
    const type=types[m.geom_type[i]]
    if(!type)throw Error('Unsupported MuJoCo primitive '+m.geom_type[i])
    const index=m.geom_matid[i],raw=m.geom_rgba.subarray(i*4,i*4+4)
    const rgba=Array.from(index>=0&&raw[0]===.5&&raw[1]===.5&&raw[2]===.5&&raw[3]===1
      ?m.mat_rgba.subarray(index*4,index*4+4):raw) as Geom['rgba']
    const [w,x,y,z]=m.geom_quat.subarray(i*4,i*4+4)
    const mat=[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w),
      2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w),
      2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]
    return {body:m.geom_bodyid[i],name:name(m.name_geomadr[i]),type,size:xyz(m.geom_size,3*i),
      pos:xyz(m.geom_pos,3*i),mat,rgba}
  })
  return {bodies,geoms,timestep:dt,mujoco:mj.mj_versionString(),frames:0,frames_sha256:'',meta:{}}
}

export class Track{
  readonly stride:number
  private storage:Float64Array<ArrayBuffer>
  constructor(readonly header:Header){
    this.stride=1+12*header.bodies.length
    this.storage=new Float64Array(this.stride*512)
  }

  append(d:MjData){
    const n=this.header.frames,offset=n*this.stride
    if(n&&this.storage[offset-this.stride]===d.time)return
    if(offset>=this.storage.length){
      const next=new Float64Array(2*this.storage.length)
      next.set(this.storage)
      this.storage=next
    }
    const row=this.storage,p=d.xpos,r=d.xmat
    row[offset]=d.time
    for(let i=0,k=offset+1;i<this.header.bodies.length;i++,k+=12){
      row[k]=p[i*3];row[k+1]=p[i*3+1];row[k+2]=p[i*3+2]
      for(let j=0;j<9;j++)row[k+3+j]=r[i*9+j]
    }
    this.header.frames++
  }

  snapshot(meta:Record<string,unknown>={}){
    const {stride}=this,header={...this.header,meta}
    return {header,stride,values:this.storage.subarray(0,stride*header.frames)}
  }

  async archive(meta:Record<string,unknown>={}){
    const {header,values}=this.snapshot(meta)
    const raw=new Uint8Array(values.buffer,values.byteOffset,values.byteLength)
    const digest=await crypto.subtle.digest('SHA-256',raw)
    header.frames_sha256=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')
    const text=new TextEncoder().encode(JSON.stringify(header))
    const size=Math.ceil(text.length/8)*8
    const bytes=new Uint8Array(8+size+raw.length)
    bytes.set([82,53,86,49])
    new DataView(bytes.buffer).setUint32(4,size,true)
    bytes.fill(32,8,8+size)
    bytes.set(text,8)
    bytes.set(raw,8+size)
    return gzipSync(bytes,{level:6,mtime:0})
  }
}
