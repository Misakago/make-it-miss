import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {GEOMETRY as G} from '../contract'

/** Preserve pigment contrast when moving from the white cyclorama to slate.
 * Mutating color uniforms keeps geometry, textures and shaders resident. */
export class PropPalette {
  private colors:{ink:T.Color,day:number,night:number}[]=[]
  readonly dark=new T.Uniform(false)
  alternate(ink:T.Color,night:number) {
    this.colors.push({ink,day:ink.getHex(),night})
  }
  setDark(enabled:boolean) {
    this.dark.value=enabled
    for(const {ink,day,night} of this.colors) ink.setHex(enabled?night:day)
  }
}

function paint(color:number,roughness:number,metalness=.1) {
  return new T.MeshStandardMaterial({color,roughness,metalness})
}

function part(parent:T.Group, shape:T.BufferGeometry, material:T.Material) {
  const mesh=new T.Mesh(shape,material)
  mesh.castShadow=mesh.receiveShadow=true
  parent.add(mesh)
  return mesh
}

/** Positive radii in the local XY plane, points ordered bottom-to-top. */
function lathe(parent:T.Group, material:T.Material, profile:number[][], sides=96) {
  const shape=new T.LatheGeometry(profile.map(([r,z])=>new T.Vector2(r,z)),sides)
  shape.rotateX(Math.PI/2)
  return part(parent,shape,material)
}

function contact(parent:T.Group,radius:number,dark:T.Uniform<boolean>,weight=.46) {
  const plane=new T.PlaneGeometry(radius*4,radius*4)
  const mesh=new T.Mesh(plane,new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{weight:{value:weight},dark},
    vertexShader:`
      varying vec2 p;
      void main() {
        p=4.*(uv-.5);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 p;
      uniform float weight;
      uniform bool dark;
      void main() {
        float r=max(0.,length(p)-.91);
        float falloff=.63*exp(-16.*r)+.37*exp(-4.9*r);
        gl_FragColor=dark ? vec4(.012,.018,.031,weight*1.36*falloff)
          : vec4(.16,.16,.18,weight*falloff);
      }`
  }))
  mesh.position.z=.00016
  parent.add(mesh)
  return mesh
}

export function makeCup(white:boolean,palette:PropPalette,mark?:T.Texture) {
  const cup=new T.Group()
  const wall=paint(white ? 0xe8e8e6:0x1046e9,.226,.16)
  const inside=paint(white ? 0xc4c5c6:0x143aca,.44,.14)
  if(!white) {
    palette.alternate(wall.color,0x2968ff)
    palette.alternate(inside.color,0x184dd8)
  }
  const r=G.cupRadius
  const h=G.rim
  const bore=G.clearance+G.ballRadius
  lathe(cup,wall,[
    [r-.004,.002],[r-.003,.002],[r-.001,.004],[r-.0005,.005],
    [r,.009],[r,.013],[r-.0004,.014],[r-.0004,.0146],[r,.0152],[r,.017],[r,h-.005],[r,h-.0028],[r-.0004,h-.0015],[r-.0013,h-.0005],
    [r-.0026,h],[bore+.0018,h],[bore+.0006,h-.0005],[bore,h-.0018],[bore,h-.003],
  ])
  const inner=lathe(cup,inside,[
    [bore,h-.003],[bore,h-.020],[bore,h-.058],[bore,.013],[bore-.0006,.010],[bore-.002,.0085],[bore-.004,.008],[bore-.025,.008],[0,.008],
  ])
  // Approximate blocked skylight in the bore and at the inner fillet.
  inside.vertexColors=true
  const shades=[.99,.78,.57,.36,.29,.25,.23,.35,.48]
  const colors=new Float32Array(inner.geometry.getAttribute('position').count*3)
  for(let i=0; i<colors.length; i++) colors[i]=shades[Math.floor(i/3)%shades.length]
  inner.geometry.setAttribute('color',new T.BufferAttribute(colors,3))
  lathe(cup,paint(0x242937,.4,.35),[[.073,0],[.074,.001],[.074,.002],[.073,.003]])
  if (mark) {
    const size=.039
    const angle=size/r
    const markShape=new T.CylinderGeometry(r+.0001,r+.0001,size,20,1,true,
      .09-angle/2,angle)
    markShape.rotateX(Math.PI/2)
    const ink=paint(0xf8f8f4,.385,.035)
    ink.transparent=true
    ink.depthWrite=false
    ink.map=mark
    ink.opacity=.94
    const logo=new T.Mesh(markShape,ink)
    logo.position.z=G.rim*.45
    logo.receiveShadow=true
    const reverse=logo.clone()
    reverse.rotation.z=Math.PI
    cup.add(logo,reverse)
  }
  contact(cup,r,palette.dark)
  return cup
}

export function makeStand(dark:T.Uniform<boolean>) {
  const stand = new T.Group()
  const r=G.standRadius
  lathe(stand,paint(0x6b7075,.34,.73),[[0,.0001],[r-.001,.0001],[r,.001],[r,.0055],[r-.0015,.007],[0,.007]],64)
  lathe(stand,paint(0x23252c,.54),[[.020,.007],[.020,.010],[.019,.011],[.015,.011],[.014,.010],[.014,.007]],64)
  contact(stand,r,dark)
  return stand
}

export function makeBall(red:boolean,palette:PropPalette) {
  const ball = new T.Group()
  // An ivory seam follows the actual rigid body rotation. Both the short nap
  // and its narrow channel use the same UVs so the lighting follows the join.
  const width=512,height=256
  const albedo=new Uint8Array(width*height*4)
  const relief=new Uint8Array(width*height)
  const pigment=red ? [237,17,13]:[255,103,0]
  let seed=31
  for (let j=0;j<height;j++) {
    const latitude=((j+.5)/height-.5)*Math.PI
    for (let i=0;i<width;i++) {
      const k=j*width+i
      const a=(i+.5)/width*2*Math.PI
      const wave=.81*Math.sin(2*a+.37)
      const slope=1.62*Math.cos(2*a+.37)/Math.cos(latitude)
      const distance=Math.abs(wave-latitude)/Math.sqrt(1+slope*slope)
      const seam=Math.abs(latitude)>.92 ? 0:1-T.MathUtils.smoothstep(distance,.024,.038)
      seed=Math.imul(seed,1664525)+1013904223|0
      const grain=(seed>>>0)/4294967296
      for (let c=0;c<3;c++) {
        const value=T.MathUtils.lerp(pigment[c],240,seam)*(.805+grain*.28)
        albedo[k*4+c]=Math.min(255,value)
      }
      albedo[k*4+3]=255
      relief[k]=130+100*grain-100*seam
    }
  }
  const map=new T.DataTexture(albedo,width,height)
  map.colorSpace=T.SRGBColorSpace
  const bumpMap=new T.DataTexture(relief,width,height,T.RedFormat)
  for(const texture of [map,bumpMap]) {
    texture.minFilter=T.LinearMipMapLinearFilter
    texture.magFilter=T.LinearFilter
    texture.wrapS=T.RepeatWrapping
    texture.generateMipmaps=texture.needsUpdate=true
    texture.anisotropy=4
  }
  const coating=new T.MeshPhysicalMaterial({map,bumpMap,bumpScale:.00018,
    roughness:.59,sheen:.64,sheenRoughness:.71,sheenColor:red ? 0xff625a:0xffba77})
  coating.emissive.setHex(red ? 0x2b0000:0x461700)
  palette.alternate(coating.emissive,red ? 0x440303:0x682400)
  const shape=new T.SphereGeometry(G.ballRadius,72,48)
  shape.rotateX(Math.PI/2)
  shape.rotateY(-.24)
  part(ball,shape,coating)
  return ball
}

export function makeBarrier(palette:PropPalette) {
  const barrier=new T.Group()
  const [x,y,z]=G.barrierSize
  const panel=paint(0x333743,.39,.42)
  palette.alternate(panel.color,0x424b59)
  part(barrier,new RoundedBoxGeometry(x,y,z,3,.003),panel)
  const stripe=part(barrier,new RoundedBoxGeometry(x+.0006,y+.0006,.009,2,.002),paint(0xff7d12,.33))
  stripe.position.z=z/2-.015
  return barrier
}

export function basePlate(mode:T.Uniform<boolean>) {
  const plate=new T.Group()
  const light=paint(0xa2a5aa,.44,.73)
  const dark=paint(0x313336,.43,.52)
  const inset=paint(0x5f6165,.48,.57)
  plate.position.x=-.041
  lathe(plate,dark,[[.128,0],[.130,.001],[.130,.0025],[.128,.003]])
  lathe(plate,light,[[.129,.0022],[.130,.0029],[.130,.0037],[.129,.0045],[.128,.005],[0,.005]])
  for(let i=0;i<6;i++) {
    const a=Math.PI*(1/6+i/3)
    const pos = new T.Vector3(Math.cos(a)*.117,Math.sin(a)*.117,0)
    lathe(plate,inset,[[.0055,.005],[.0055,.0052],[.0052,.00555],[0,.00555]],24).position.copy(pos)
    lathe(plate,dark,[[.0025,.00555],[.0025,.0057],[0,.0057]],6).position.copy(pos)
  }
  contact(plate,.13,mode,.55)
  return plate
}
