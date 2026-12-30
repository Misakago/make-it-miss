import * as T from 'three'
import { GEOMETRY, type Frame, type Vec2 } from '../contract'

function decal(parent:T.Scene,size:number,ratio:number) {
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=ratio
  const context=canvas.getContext('2d')!
  const texture=new T.CanvasTexture(canvas)
  texture.colorSpace=T.SRGBColorSpace
  texture.anisotropy=4
  const sheet=new T.Mesh(new T.PlaneGeometry(size,size),new T.MeshBasicMaterial({
    map:texture,transparent:true,toneMapped:false,depthWrite:false
  }))
  sheet.visible=false
  parent.add(sheet)
  return {context,texture,sheet}
}

export function guidePath(parent:T.Scene) {
  const {context:c,texture,sheet}=decal(parent,1.024,1024)
  sheet.position.set(GEOMETRY.blue[0],0,.00035)
  c.setTransform(1000,0,0,-1000,512-1000*GEOMETRY.blue[0],512)
  c.lineCap=c.lineJoin='round'
  let current:Vec2[]=[]
  let paired=false
  let dark=false
  function trace(points:Vec2[],secondary=false) {
    if (points.length>1) {
      c.beginPath()
      points.forEach(([x,y],i)=>i ? c.lineTo(x,y) : c.moveTo(x,y))
      c.lineWidth=secondary ? .005 : .0045
      c.setLineDash(secondary ? [.005,.011] : [.013,.011])
      c.stroke()
      c.setLineDash([])
    }
    c.lineWidth=.0035
    for (const [x,y] of [points[0],points[points.length-1]]) {
      c.beginPath()
      c.arc(x,y,.011,0,Math.PI*2)
      c.stroke()
      c.beginPath()
      c.arc(x,y,.0035,0,Math.PI*2)
      c.fill()
    }
  }
  function setPath(points:Vec2[],twin=false) {
    current=points
    paired=twin
    sheet.visible=!!points.length
    if (!points.length) return
    c.clearRect(-.1,-.54,1.1,1.08)
    c.strokeStyle=c.fillStyle=dark?'#89baff':'#174eda'
    trace(points)
    if(twin) {
      // The white shuttle reverses Y and stays on its own straight rail.
      // A shorter dash distinguishes it even without color.
      c.strokeStyle=c.fillStyle=dark?'#e4e9f1':'#58616c'
      trace(points.map(([,y])=>[GEOMETRY.white[0],-y]),true)
    }
    texture.needsUpdate=true
  }
  return {
    setPath,
    get twin() {return paired},
    setDark(enabled:boolean) {
      dark=enabled
      setPath(current,paired)
    },
  }
}

export function target(parent:T.Scene) {
  const {context:c,texture,sheet}=decal(parent,.21,512)
  c.translate(256,256)
  c.strokeStyle='#ff6300'
  c.lineWidth=7
  c.beginPath()
  c.arc(0,0,171,0,Math.PI*2)
  c.stroke()
  c.lineWidth=5
  for(let i=0;i<4;i++) {
    c.rotate(Math.PI*.5)
    c.beginPath()
    c.moveTo(154,0)
    c.lineTo(201,0)
    c.moveTo(0,0)
    c.lineTo(18,0)
    c.stroke()
  }
  texture.needsUpdate=true
  sheet.material.opacity=.94
  return {
    setDark(dark:boolean) {
      sheet.material.color.setRGB(1,dark ? 1.73 : 1,1)
      sheet.material.opacity=dark ? 1 : .94
    },
    setFrame(frame:Frame) {
      const xy=frame.decision?.aim
      if (xy && Number.isFinite(xy[0]) && Number.isFinite(xy[1])) {
        sheet.position.set(xy[0],xy[1],GEOMETRY.rim+.0008)
      }
      sheet.visible=!!xy && ['hover','release','flight'].includes(frame.phase)
    }
  }
}

/** A metric ruler screen-printed on the tabletop. The center aligns with Y=0. */
export function calibration(parent:T.Scene) {
  const canvas=document.createElement('canvas')
  canvas.width=2048
  canvas.height=128
  const c=canvas.getContext('2d')!
  c.translate(1024,64)
  c.scale(2400,2400)
  c.fillStyle='#5d605e'
  c.textAlign='center'
  c.textBaseline='middle'
  // Set text in pixel space so the tiny labels stay crisp after mip filtering.
  for (let i=-38;i<=38;i++) {
    const major=i%10===0
    const tall=i%5===0
    const w=major ? .0018:.00115
    c.fillRect(i*.01-w/2,-.010,w,major ? .016 : tall ? .010:.005)
    if (major) {
      c.save()
      c.scale(1/2400,1/2400)
      c.font='600 26px monospace'
      c.fillText(String(-i*10),i*24,35)
      c.restore()
    }
  }
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  const material = new T.MeshBasicMaterial({map,transparent:true,opacity:.49,toneMapped:false,depthWrite:false})
  const ruler=new T.Mesh(new T.PlaneGeometry(canvas.width/2400,canvas.height/2400),material)
  ruler.rotation.z=-Math.PI/2
  ruler.position.set(.308,0,.00014)
  parent.add(ruler)
  return (dark:boolean)=>{
    // Keep one baked decal for both inks.
    if(dark) material.color.setRGB(3.15,3.66,4.75)
    else material.color.setRGB(1,1,1)
    material.opacity=dark ? .42 : .49
  }
}
