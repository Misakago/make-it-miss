import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import type {Geom,Replay} from './format'

type Pt=[number,number]
const round=(v:number)=>Math.round(v*1e9)/1e9
const delta=(a:Pt,b:Pt)=>new T.Vector2(b[0]-a[0],b[1]-a[1]).normalize()

// Find the union of same-colour coplanar rectangular strokes. Cancel opposite
// edges on a shared coordinate grid so the extruded face has no internal seams.
// Both silhouette and holes come from the exported primitive dimensions.
function contours(strokes:Geom[]){
  const coordinates=(i:0|1)=>[...new Set(strokes.flatMap(g=>
    [round(g.pos[i]-g.size[i]),round(g.pos[i]+g.size[i])]))].sort((a,b)=>a-b)
  const xs=coordinates(0),ys=coordinates(1)
  const edges=new Map<number,Set<number>>()
  const edge=(a:number,b:number)=>{
    if(edges.get(b)?.delete(a)){
      if(!edges.get(b)?.size)edges.delete(b)
      return
    }
    if(!edges.has(a))edges.set(a,new Set())
    edges.get(a)!.add(b)
  }
  const n=xs.length
  for(let j=1;j<ys.length;j++)for(let i=1;i<n;i++){
    const x=(xs[i]+xs[i-1])/2,y=(ys[j]+ys[j-1])/2
    if(!strokes.some(g=>Math.abs(x-g.pos[0])<g.size[0]&&Math.abs(y-g.pos[1])<g.size[1]))continue
    const a=(j-1)*n+i-1
    edge(a,a+1);edge(a+1,a+n+1);edge(a+n+1,a+n);edge(a+n,a)
  }
  const paths:Pt[][]=[]
  while(edges.size){
    const start=edges.keys().next().value!
    let at=start
    const path:Pt[]=[]
    do{
      const next=edges.get(at)
      if(next?.size!==1)return []
      path.push([xs[at%n],ys[Math.floor(at/n)]])
      edges.delete(at)
      at=next.values().next().value!
    }while(at!==start)
    paths.push(path.filter((p,i)=>{
      const a=path[(i+path.length-1)%path.length],b=path[(i+1)%path.length]
      return (a[0]===p[0])!==(b[0]===p[0])
    }))
  }
  return paths
}

function rounded(path:T.Path,points:Pt[],radius:number,inset:number){
  points.forEach((p,i)=>{
    const u=delta(points[(i+points.length-1)%points.length],p)
    const v=delta(p,points[(i+1)%points.length])
    const x=p[0]-inset*(u.y+v.y),y=p[1]+inset*(u.x+v.x)
    if(i===0)path.moveTo(x-u.x*radius,y-u.y*radius)
    else path.lineTo(x-u.x*radius,y-u.y*radius)
    path.quadraticCurveTo(x,y,x+v.x*radius,y+v.y*radius)
  })
  path.closePath()
}

function solid(strokes:Geom[]){
  const first=strokes[0]
  if(strokes.length<2||strokes.length>24||strokes.some(g=>g.type!=='box'||
    g.pos[2]!==first.pos[2]||g.size[2]!==first.size[2]||
    g.rgba.some((x,i)=>x!==first.rgba[i])||g.mat.some((x,i)=>x!==(i%4===0?1:0))))return
  const paths=contours(strokes)
  const clockwise=(p:Pt[])=>T.ShapeUtils.isClockWise(p.map(([x,y])=>new T.Vector2(x,y)))
  const outside=paths.filter(p=>!clockwise(p))
  if(outside.length!==1)return
  const shape=new T.Shape(),z=first.size[2],bevel=Math.min(z*.12,.00068)
  for(const points of paths){
    const path=points===outside[0]?shape:new T.Path()
    rounded(path,points,.00122,bevel)
    if(path!==shape)shape.holes.push(path)
  }
  const geometry=new T.ExtrudeGeometry(shape,{
    depth:2*z-2*bevel,bevelSegments:5,bevelThickness:bevel,bevelSize:bevel,curveSegments:5,
  })
  geometry.translate(0,0,first.pos[2]-z+bevel)
  const xyz=geometry.getAttribute('position'),uv=geometry.getAttribute('uv')
  for(let i=0;i<xyz.count;i++)uv.setXY(i,
    xyz.getX(i)*8+xyz.getY(i)*2+xyz.getZ(i)*14,xyz.getY(i)*38+xyz.getZ(i)*17)
  return geometry
}

function tile(s:number[]){
  // Thin stickers are too shallow for a uniform XYZ fillet.
  const i=s.indexOf(Math.min(...s))
  const w=i===0?s[2]:s[0],h=i===1?s[2]:s[1]
  const sh=new T.Shape()
  rounded(sh,[[-w,-h],[w,-h],[w,h],[-w,h]],Math.min(w,h)*.21,0)
  const geo=new T.ExtrudeGeometry(sh,{bevelEnabled:false,depth:2*s[i],curveSegments:5})
  geo.translate(0,0,-s[i])
  if(i===0)geo.rotateY(Math.PI/2)
  if(i===1)geo.rotateX(Math.PI/2)
  return geo
}

function geometry(g:Geom):T.BufferGeometry{
  const [x,y,z]=g.size
  switch(g.type){
    case 'plane':return new T.PlaneGeometry(6,6)
    case 'sphere':return new T.SphereGeometry(x,48,32)
    case 'ellipsoid':return new T.SphereGeometry(1,48,32).scale(x,y,z)
    case 'cylinder':return new T.CylinderGeometry(x,x,2*y,64).rotateX(Math.PI/2)
    case 'capsule':return new T.CapsuleGeometry(x,2*y,12,48).rotateX(Math.PI/2)
    case 'box':{
      if(Math.min(...g.size)<.0004){
        if(Math.max(...g.size)<.025)return tile(g.size)
        return new T.BoxGeometry(2*x,2*y,2*z)
      }
      const bevel=Math.min(Math.min(x,y,z)*.19,.00125)
      return new RoundedBoxGeometry(2*x,2*y,2*z,3,bevel)
    }
  }
}

function micrograin(){
  const data=new Uint8Array(256*256)
  let s=84
  for(let i=0;i<data.length;i++){
    s=(Math.imul(1664525,s)+1013904223)>>>0
    data[i]=s>>>24
  }
  const map=new T.DataTexture(data,256,256,T.RedFormat)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipMapLinearFilter
  map.generateMipmaps=true;map.needsUpdate=true
  return map
}

// Etched surfaces, drawn in local millimetres. These are material effects,
// with no extra moving parts or invented joints in the recorded mechanism.
function carriage(mat:T.MeshPhysicalMaterial,g:Geom){
  const palm=g.name.endsWith('palm'),pad=g.name.endsWith('pad')
  const wrist=g.name.endsWith('wrist')
  const upper=g.name.startsWith('arm0')
  const key=g.name
  mat.customProgramCacheKey=()=>key
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 machined, faceAxis;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nmachined=position*1000.;faceAxis=abs(normal);')
    const detail=palm?`
      float x=abs(p.x);
      float d=n.z>n.y?p.y:p.z;
      float slot=1.-smoothstep(.4-aa,.4+aa,abs(abs(d)-7.75));
      float seam=1.-smoothstep(.23-aa,.23+aa,abs(x-61.));
      float end=smoothstep(60.8-aa,61.+aa,x);
      float inset=length(vec2(x-69.,abs(d)-6.7));
      float screw=1.-smoothstep(2.2-aa,2.4+aa,inset);
      float head=smoothstep(1.15-aa,1.15+aa,inset)*(1.-smoothstep(1.8-aa,1.9+aa,inset));
      float ridge=1.-smoothstep(1.2-aa,1.3+aa,abs(d));
      pigment*=1.-end*.46;
      pigment*=1.-.74*max(seam,slot*(1.-end));
      if(n.x<.25){
        pigment*=1.-.72*screw;
        pigment+=.34*head;
        pigment*=1.-.33*ridge*(1.-end);
      }`:wrist?`
      float d=${upper?'p.z+54.':'p.y+60.'};
      float edge=1.-smoothstep(6.-aa,6.+aa,d);
      float band=smoothstep(9.-aa,9.+aa,d)-smoothstep(10.2-aa,10.2+aa,d);
      pigment*=1.-.75*edge-.46*band;
      float rail=smoothstep(11.-aa,11.+aa,abs(p.x));
      pigment*=1.-.34*rail;
    `:pad?`
      float d=${upper?'p.z':'p.y'};
      float knurl=(.5+.5*cos(d*4.35))*max(0.,1.-fwidth(d)*.55);
      pigment*=.65+.45*knurl;
    `:`
      pigment*=1.-.5*smoothstep(2.1-aa,2.1+aa,abs(p.x));
    `
    shader.fragmentShader='varying vec3 machined, faceAxis;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',`#include <color_fragment>
      {
        vec3 p=machined,n=faceAxis;
        float aa=clamp(length(fwidth(p))*.29,.05,1.4);
        float pigment=1.;
        ${detail}
        diffuseColor.rgb*=pigment;
      }`)
  }
}

export function parts(scene:T.Scene,replay:Replay){
  const {header,stride}=replay
  const groups=header.bodies.map(name=>{
    const g=new T.Group()
    g.name=name;g.matrixAutoUpdate=false;scene.add(g)
    return g
  })
  const grain=micrograin()
  const meshes:T.Mesh<T.BufferGeometry,T.MeshPhysicalMaterial>[]=[]
  const color=(g:Geom)=>new T.Color().setRGB(g.rgba[0],g.rgba[1],g.rgba[2],T.SRGBColorSpace)
  const add=(g:Geom,union?:T.BufferGeometry)=>{
    if(g.rgba[3]<=0||g.type==='plane'&&g.name==='table')return
    const table=g.type==='plane',arm=g.name.startsWith('arm'),rubber=g.name.endsWith('pad')
    const metal=arm&&!rubber
    const shell=g.name.startsWith('lid')||g.name.startsWith('dock')
    const mat=new T.MeshPhysicalMaterial({
      color:metal?new T.Color(g.rgba[0],g.rgba[1],g.rgba[2]):shell?color(g).multiplyScalar(1.45):color(g),
      roughness:metal?.27:rubber?.76:table?.88:shell?.31:.36,
      metalness:metal?.54:.01,clearcoat:metal?.15:table||rubber?0:.28,
      clearcoatRoughness:metal?.32:.25,opacity:g.rgba[3],transparent:g.rgba[3]<1,
      bumpMap:union||metal?grain:null,bumpScale:metal?.000012:.00007,
    })
    if(arm)carriage(mat,g)
    const mesh=new T.Mesh(union??geometry(g),mat)
    mesh.name=g.name
    mesh.matrixAutoUpdate=false
    if(!union){
      const a=g.mat,[x,y,z]=g.pos
      mesh.matrix.set(a[0],a[1],a[2],x,a[3],a[4],a[5],y,a[6],a[7],a[8],z,0,0,0,1)
    }
    mesh.castShadow=!table&&Math.min(...g.size.slice(0,g.type==='box'?3:1))>.00004
    mesh.receiveShadow=true
    if(mesh.castShadow)mesh.layers.enable(1)
    groups[g.body].add(mesh)
    meshes.push(mesh)
  }
  groups.forEach((_,id)=>{
    const geoms=header.geoms.filter(g=>g.body===id)
    if(!geoms.length)return
    const shape=solid(geoms)
    if(shape)add(geoms[0],shape)
    else for(const g of geoms)add(g)
  })
  return {
    sample(index:number,values:Float64Array){
      let offset=index*stride+1
      for(const group of groups){
        const a=offset+3,v=values
        group.matrix.set(v[a],v[a+1],v[a+2],v[offset],
          v[a+3],v[a+4],v[a+5],v[offset+1],
          v[a+6],v[a+7],v[a+8],v[offset+2],0,0,0,1)
        group.matrixWorldNeedsUpdate=true
        offset+=12
      }
    },
    dispose(){
      for(const g of groups)scene.remove(g)
      for(const mesh of meshes){mesh.geometry.dispose();mesh.material.dispose()}
      grain.dispose()
    },
  }
}
