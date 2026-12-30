import * as T from 'three'
import type {MjModel,MjData} from '@mujoco/mujoco'
import type {Geom,Header} from '../replay5/format'

export const WIDTH=1040,HEIGHT=768
export type Canvas=HTMLCanvasElement|OffscreenCanvas

export function primitive({type,size:[a,b,c]}:Geom){
  switch(type){
    case 'plane':return new T.PlaneGeometry(2*(a||1),2*(b||1))
    case 'box':return new T.BoxGeometry(2*a,2*b,2*c)
    case 'sphere':return new T.SphereGeometry(a,32,20)
    case 'ellipsoid':return new T.SphereGeometry(1,32,20).scale(a,b,c)
    case 'cylinder':return new T.CylinderGeometry(a,a,2*b,48).rotateX(Math.PI/2)
    case 'capsule':return new T.CapsuleGeometry(a,2*b,10,32).rotateX(Math.PI/2)
  }
}

export function lighting(m:MjModel,d:MjData,id:number){
  const vis=m.vis,head=vis.headlight
  const ambient=new T.Vector3().fromArray(head.ambient)
  const front=new T.Vector3().fromArray(head.diffuse)
  const specular=new T.Vector3().fromArray(head.specular)
  const sunlight=new T.Vector3(),sun=new T.Vector3(),light=new T.Vector3()
  if(m.nlight){
    sunlight.fromArray(m.light_specular)
    sun.fromArray(m.light_diffuse)
    const matrix=new T.Matrix3().fromArray(d.cam_xmat,id*9)
    light.fromArray(m.light_dir).applyMatrix3(matrix).normalize().negate()
  }
  head.delete();vis.delete()
  return {ambient,front,specular,sunlight,sun,light}
}

function pose(obj:T.Object3D,p:Float64Array,r:Float64Array,i:number){
  const j=i*9,k=i*3
  obj.matrix.set(r[j],r[j+1],r[j+2],p[k],r[j+3],r[j+4],r[j+5],p[k+1],
    r[j+6],r[j+7],r[j+8],p[k+2],0,0,0,1)
  obj.matrixWorldNeedsUpdate=true
}

/** A separate sensor, independent of the presentation camera. All visible
 * MJCF geoms use their real transforms, occlusion and unmodified RGB values.
 * MuJoCo's classic renderer shades in display space, without sRGB transfer. */
export class Sensor{
  private scene=new T.Scene()
  private renderer:T.WebGLRenderer
  private camera:T.OrthographicCamera
  private target=new T.WebGLRenderTarget(WIDTH,HEIGHT,{samples:4})
  private rgba=new Uint8Array(WIDTH*HEIGHT*4)
  private meshes:T.Mesh<T.BufferGeometry,T.ShaderMaterial>[]=[]
  private own:boolean
  constructor(readonly m:MjModel,readonly d:MjData,header:Header,readonly id:number,canvas?:Canvas){
    this.own=!canvas
    const offscreen=canvas??(typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(1,1):document.createElement('canvas'))
    this.renderer=new T.WebGLRenderer({canvas:offscreen,antialias:false,alpha:false,preserveDrawingBuffer:false})
    const y=m.cam_fovy[id]/2,x=y*WIDTH/HEIGHT
    this.camera=new T.OrthographicCamera(-x,x,y,-y,.001,3)
    this.camera.matrixAutoUpdate=false
    const {ambient,front,specular,sunlight,sun,light}=lighting(m,d,id)
    for(const geom of header.geoms){
      const material=new T.ShaderMaterial({
        uniforms:{albedo:{value:new T.Vector4(...geom.rgba)},ambient:{value:ambient},front:{value:front},
          sun:{value:sun},light:{value:light},specular:{value:specular},sunlight:{value:sunlight}},
        vertexShader:`
          varying vec3 normalEye,eye;
          void main(){
            normalEye=normalMatrix*normal;
            eye=-(modelViewMatrix*vec4(position,1.)).xyz;
            gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
          }`,
        fragmentShader:`
          uniform vec4 albedo;
          uniform vec3 ambient,front,sun,light,specular,sunlight;
          varying vec3 normalEye,eye;
          float highlight(vec3 n,vec3 dir){
            if(dot(n,dir)<=0.)return 0.;
            return .5*pow(max(0.,dot(n,normalize(dir+normalize(eye)))),64.);
          }
          void main(){
            vec3 n=normalize(normalEye);
            vec3 shade=ambient+front*max(0.,n.z)+sun*max(0.,dot(n,light));
            vec3 shine=specular*highlight(n,vec3(0.,0.,1.))+sunlight*highlight(n,light);
            gl_FragColor=vec4(shade*albedo.rgb+shine,albedo.a);
          }`,
        transparent:geom.rgba[3]<1,depthWrite:geom.rgba[3]===1
      })
      const mesh=new T.Mesh(primitive(geom),material)
      mesh.matrixAutoUpdate=false
      mesh.visible=geom.rgba[3]>0
      this.meshes.push(mesh)
      this.scene.add(mesh)
    }
  }

  read():Uint8Array{
    const {renderer,camera,d,rgba}=this
    pose(camera,d.cam_xpos,d.cam_xmat,this.id)
    const p=d.geom_xpos,r=d.geom_xmat
    for(let i=0;i<this.meshes.length;i++)pose(this.meshes[i],p,r,i)
    renderer.setRenderTarget(this.target)
    renderer.render(this.scene,camera)
    renderer.setRenderTarget(null)
    renderer.readRenderTargetPixels(this.target,0,0,WIDTH,HEIGHT,rgba)
    if(renderer.getContext().isContextLost())throw Error('Lost the RGB sensor WebGL context')
    const image=new Uint8Array(WIDTH*HEIGHT*3)
    let k=0
    for(let y=HEIGHT-1;y>=0;y--){
      let j=4*y*WIDTH
      for(let x=0;x<WIDTH;x++,j+=4){
        image[k++]=rgba[j];image[k++]=rgba[j+1];image[k++]=rgba[j+2]
      }
    }
    return image
  }

  dispose(){
    this.target.dispose()
    for(const mesh of this.meshes){mesh.geometry.dispose();mesh.material.dispose()}
    this.renderer.dispose()
    if(this.own)this.renderer.forceContextLoss()
  }
}
