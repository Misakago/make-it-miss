/** Orthographic software camera for workers without WebGL2. Uses the same
 * triangles, world transforms and eye-space lighting as the WebGL sensor.
 * Only the resulting RGB buffer crosses the policy boundary. */
import {Matrix4,Vector3} from 'three'
import type {MjModel,MjData} from '@mujoco/mujoco'
import type {Geom,Header} from '../replay5/format'
import {WIDTH,HEIGHT,lighting,primitive,type Canvas} from './sensor'

// Four rotated-grid coverage/depth samples. Render horizontal strips to
// bound scratch space, including on devices with a small worker heap.
const STRIP=32,SAMPLES=4
const sx=[-.125,.375,-.375,.125],sy=[-.375,-.125,.125,.375]

function surface(geom:Geom,index:number){
  const mesh=primitive(geom)
  const n=mesh.attributes.position.count
  return {mesh,index,rgba:geom.rgba,p:new Float64Array(n*3),normal:new Float64Array(n*3),
    top:0,bottom:0,z:0}
}
type Surface=ReturnType<typeof surface>
type Lights=ReturnType<typeof lighting>

function pose(p:Float64Array,r:Float64Array,i:number){
  const j=9*i,k=3*i
  return new Matrix4().set(r[j],r[j+1],r[j+2],p[k],r[j+3],r[j+4],r[j+5],p[k+1],
    r[j+6],r[j+7],r[j+8],p[k+2],0,0,0,1)
}

function project(s:Surface,view:Matrix4,d:MjData,scale:number){
  const modelView=pose(d.geom_xpos,d.geom_xmat,s.index).premultiply(view)
  const {position,normal}=s.mesh.attributes,v=new Vector3()
  s.z=-modelView.elements[14]
  s.top=Infinity;s.bottom=-Infinity
  for(let i=0,k=0;i<position.count;i++,k+=3){
    v.fromBufferAttribute(position,i).applyMatrix4(modelView)
    s.p[k]=WIDTH/2+v.x/scale
    s.p[k+1]=HEIGHT/2-v.y/scale
    s.p[k+2]=-v.z
    s.top=Math.min(s.top,s.p[k+1]);s.bottom=Math.max(s.bottom,s.p[k+1])
    // Rigid poses. Any nonuniform shape scaling is baked into the primitive.
    v.fromBufferAttribute(normal,i).transformDirection(modelView).toArray(s.normal,k)
  }
}

// Blinn half-vector, written in terms of dot products of unit vectors.
function highlight(nd:number,ne:number,de:number){
  if(nd<=0||nd+ne<=0||de<=-1)return 0
  let h=(nd+ne)**2/(2+2*de)
  h*=h;h*=h;h*=h;h*=h;h*=h
  return .5*h
}
const byte=(v:number)=>Math.min(255,Math.max(0,Math.round(v)))

function shade(l:Lights,rgba:Geom['rgba'],nx:number,ny:number,nz:number,x:number,y:number,z:number){
  const {ambient,front,sun,specular,sunlight,light}=l
  const inv=1/Math.sqrt(nx*nx+ny*ny+nz*nz),eye=1/Math.sqrt(x*x+y*y+z*z)
  nx*=inv;ny*=inv;nz*=inv
  const nd=nx*light.x+ny*light.y+nz*light.z,ne=(nx*x+ny*y+nz*z)*eye
  const hf=highlight(nz,ne,z*eye),hs=highlight(nd,ne,(light.x*x+light.y*y+light.z*z)*eye)
  const f=Math.max(0,nz),s=Math.max(0,nd)
  const r=(ambient.x+front.x*f+sun.x*s)*rgba[0]+specular.x*hf+sunlight.x*hs
  const g=(ambient.y+front.y*f+sun.y*s)*rgba[1]+specular.y*hf+sunlight.y*hs
  const b=(ambient.z+front.z*f+sun.z*s)*rgba[2]+specular.z*hf+sunlight.z*hs
  // Ten-bit lanes allow adding four 8-bit samples without channel carry.
  return byte(255*r)|(byte(255*g)<<10)|(byte(255*b)<<20)
}

function blend(src:number,dst:number,a:number){
  const b=1-a
  return byte((src&255)*a+(dst&255)*b)|
    (byte(((src>>>10)&255)*a+((dst>>>10)&255)*b)<<10)|
    (byte((src>>>20)*a+(dst>>>20)*b)<<20)
}

export class CpuSensor{
  private surfaces:Surface[]
  private scale:number
  private lights:Lights
  private depth=new Float64Array(STRIP*WIDTH*SAMPLES)
  private color=new Uint32Array(STRIP*WIDTH*SAMPLES)
  private offsets=new Float64Array(SAMPLES*4)

  constructor(readonly m:MjModel,readonly d:MjData,header:Header,readonly id:number,_canvas?:Canvas){
    this.surfaces=[]
    header.geoms.forEach((g,i)=>{if(g.rgba[3]>0)this.surfaces.push(surface(g,i))})
    this.scale=m.cam_fovy[id]/HEIGHT
    this.lights=lighting(m,d,id)
  }

  private triangle(s:Surface,a:number,b:number,c:number,strip:number){
    const {p,normal:n,rgba}=s,{depth,color,offsets,scale}=this
    const ax=p[a],ay=p[a+1],bx=p[b],by=p[b+1],cx=p[c],cy=p[c+1]
    // Signed edge gradients in top-down image coordinates. Cull back faces.
    const ux=cy-by,uy=bx-cx,vx=ay-cy,vy=cx-ax,wx=by-ay,wy=ax-bx
    const area=ux*(ax-bx)+uy*(ay-by)
    if(area<=0)return
    const x0=Math.max(0,Math.floor(Math.min(ax,bx,cx)))
    const x1=Math.min(WIDTH,Math.ceil(Math.max(ax,bx,cx)))
    const y0=Math.max(strip,Math.floor(Math.min(ay,by,cy)))
    const y1=Math.min(HEIGHT,strip+STRIP,Math.ceil(Math.max(ay,by,cy)))
    if(x0>=x1||y0>=y1)return
    const za=p[a+2],zb=p[b+2],zc=p[c+2]
    const dzx=(za*ux+zb*vx+zc*wx)/area,dzy=(za*uy+zb*vy+zc*wy)/area
    const alpha=rgba[3]
    for(let j=0;j<SAMPLES;j++){
      offsets[j]=ux*sx[j]+uy*sy[j]
      offsets[j+4]=vx*sx[j]+vy*sy[j]
      offsets[j+8]=wx*sx[j]+wy*sy[j]
      offsets[j+12]=dzx*sx[j]+dzy*sy[j]
    }
    // Sample pairs lie opposite each other about the pixel centre. Cull a
    // pixel or cover it entirely before evaluating individual edge tests.
    const du=Math.max(Math.abs(offsets[0]),Math.abs(offsets[1]))
    const dv=Math.max(Math.abs(offsets[4]),Math.abs(offsets[5]))
    const dw=Math.max(Math.abs(offsets[8]),Math.abs(offsets[9]))
    const flat=za===zb&&za===zc
    if(flat&&(za<.001||za>3))return
    const edgeU=ux>0||ux===0&&uy>0,edgeV=vx>0||vx===0&&vy>0,edgeW=wx>0||wx===0&&wy>0
    for(let y=y0;y<y1;y++){
      let u=ux*(x0+.5-bx)+uy*(y+.5-by),v=vx*(x0+.5-cx)+vy*(y+.5-cy)
      let w=wx*(x0+.5-ax)+wy*(y+.5-ay),k=((y-strip)*WIDTH+x0)*SAMPLES
      for(let x=x0;x<x1;x++,k+=SAMPLES,u+=ux,v+=vx,w+=wx){
        if(u < -du||v < -dv||w < -dw)continue
        const z=flat?za:(za*u+zb*v+zc*w)/area
        let mask=0
        if(flat&&alpha===1&&u>du&&v>dv&&w>dw&&
          z<=depth[k]&&z<=depth[k+1]&&z<=depth[k+2]&&z<=depth[k+3]){
          depth[k]=depth[k+1]=depth[k+2]=depth[k+3]=z
          mask=15
        }else for(let j=0;j<SAMPLES;j++){
          const U=u+offsets[j],V=v+offsets[j+4],W=w+offsets[j+8]
          if(U<0||V<0||W<0||U===0&&!edgeU||V===0&&!edgeV||W===0&&!edgeW)continue
          const distance=flat?z:z+offsets[j+12]
          if(distance<.001||distance>3||distance>depth[k+j])continue
          if(alpha===1)depth[k+j]=distance
          mask|=1<<j
        }
        if(!mask)continue
        const rgb=shade(this.lights,rgba,u*n[a]+v*n[b]+w*n[c],u*n[a+1]+v*n[b+1]+w*n[c+1],
          u*n[a+2]+v*n[b+2]+w*n[c+2],(WIDTH/2-x-.5)*scale,(y+.5-HEIGHT/2)*scale,z)
        if(mask===15&&alpha===1)color[k]=color[k+1]=color[k+2]=color[k+3]=rgb
        else for(let j=0;j<SAMPLES;j++)if(mask&(1<<j))
          color[k+j]=alpha===1?rgb:blend(rgb,color[k+j],alpha)
      }
    }
  }

  read():Uint8Array{
    if(!this.depth.length)throw Error('Disposed CPU sensor')
    const {d,id,surfaces,depth,color}=this
    const view=pose(d.cam_xpos,d.cam_xmat,id).invert()
    for(const s of surfaces)project(s,view,d,this.scale)
    // Opaque shapes first, then translucent shapes back to front.
    surfaces.sort((a,b)=>Number(b.rgba[3]===1)-Number(a.rgba[3]===1)||
      (a.rgba[3]===1?a.index-b.index:b.z-a.z))
    const pixels=new Uint8Array(WIDTH*HEIGHT*3)
    let dst=0
    for(let y=0;y<HEIGHT;y+=STRIP){
      depth.fill(Infinity);color.fill(0)
      for(const s of surfaces){
        if(s.bottom<=y||s.top>=y+STRIP)continue
        const indices=s.mesh.index!.array
        for(let i=0;i<indices.length;i+=3)
          this.triangle(s,3*indices[i],3*indices[i+1],3*indices[i+2],y)
      }
      const stop=WIDTH*Math.min(STRIP,HEIGHT-y)*SAMPLES
      for(let k=0;k<stop;k+=SAMPLES){
        const total=color[k]+color[k+1]+color[k+2]+color[k+3]+(2|(2<<10)|(2<<20))
        pixels[dst++]=total>>>2;pixels[dst++]=total>>>12;pixels[dst++]=total>>>22
      }
    }
    return pixels
  }

  dispose(){
    for(const s of this.surfaces)s.mesh.dispose()
    this.surfaces=[]
    this.color=new Uint32Array(0);this.depth=new Float64Array(0)
  }
}
