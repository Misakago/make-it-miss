import * as T from 'three'
import type { Frame, Vec2, Vec3 } from '../contract'
import { Lens, type View } from './camera'
import { loadPanda } from './panda'
import { Ground, studio } from './studio'
import { makeCup,makeBall,makeStand,makeBarrier,basePlate,PropPalette } from './props'
import { guidePath,target,calibration } from './guides'

export interface Stage {
  setFrame(frame:Frame):void
  render():void
  resize():void
  dispose():void
  setPath(points:Vec2[],twin?:boolean):void
  setDark(enabled:boolean):void
  setCamera(name:View,durationMs?:number,cup?:Vec3,thrown?:Vec3):void
  lesson(time:number,cup:Vec3,ball:Vec3):void
  setShot(eye:Vec3,target:Vec3,fov?:number):void
  screenToTable(clientX:number,clientY:number):Vec2|null
  project(world:Vec3):Vec2
  orbit(dx:number,dy:number):void
  zoom(factor:number):void
  readonly moving:boolean
}

let markImage:Promise<HTMLImageElement>|undefined

export async function createScene(canvas:HTMLCanvasElement,dark=false):Promise<Stage> {
  markImage??=new T.ImageLoader().loadAsync('/mark.svg').catch(error=>{markImage=undefined;throw error})
  const [bodies,logo]=await Promise.all([loadPanda(),markImage])
  // SVGs with only a viewBox have no fixed WebGL upload size.
  const stamp=document.createElement('canvas')
  stamp.width=stamp.height=256
  stamp.getContext('2d')!.drawImage(logo,0,0,256,256)
  const mark=new T.CanvasTexture(stamp)
  mark.colorSpace=T.SRGBColorSpace
  mark.anisotropy=4
  const mobile=matchMedia('(pointer: coarse)').matches
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  renderer.toneMapping=T.NeutralToneMapping
  const lens=new Lens(canvas)
  const scene=new T.Scene()
  const palette=new PropPalette()
  const lighting=studio(scene,renderer,mobile)
  const ground=new Ground(scene,mobile,palette.dark)
  const ruler=calibration(scene)
  const path=guidePath(scene)
  const focus=target(scene)
  Object.assign(bodies,{
    orange:makeBall(false,palette),red:makeBall(true,palette),
    orangeStand:makeStand(palette.dark),redStand:makeStand(palette.dark),
    blue:makeCup(false,palette,mark),white:makeCup(true,palette),
    barrier:makeBarrier(palette)
  })
  bodies.link0.add(basePlate(palette.dark))
  const entries=Object.entries(bodies)
  for (const [id,body] of entries) {
    body.name=id
    body.visible=false
    body.traverse(mesh=>{ if (mesh.castShadow) mesh.layers.enable(1) })
    scene.add(body)
  }

  function resize() {
    const width=Math.max(1,canvas.clientWidth),height=Math.max(1,canvas.clientHeight)
    const dpr=Math.min(window.devicePixelRatio||1,2,Math.sqrt((mobile ? 1.8e6:4.2e6)/(width*height)))
    renderer.setDrawingBufferSize(width,height,dpr)
    lens.resize(width,height)
  }
  resize()
  let dirty=true
  let active=false
  function appearance(enabled:boolean) {
    palette.setDark(enabled)
    lighting.setDark(enabled)
    ruler(enabled)
    path.setDark(enabled)
    focus.setDark(enabled)
  }
  appearance(dark)

  const stage:Stage={
    resize,
    setPath(points,twin=false) {
      path.setPath(points,twin)
      lens.setDual(bodies.white.visible,twin)
    },
    setDark(enabled) {
      if(palette.dark.value===enabled) return
      appearance(enabled)
      if(active) stage.render()
    },
    setFrame(frame) {
      active=true
      for (const [id,body] of entries) {
        const pose=frame.bodies[id]
        body.visible=!!pose && (id!=='barrier'||pose.p[2]>-.12499)
        if (pose && body.visible) {
          body.position.fromArray(pose.p)
          const [w,x,y,z]=pose.q
          body.quaternion.set(x,y,z,w)
        }
      }
      focus.setFrame(frame)
      lens.setDual(bodies.white.visible,path.twin)
      dirty=true
    },
    render() {
      lens.tick()
      if (dirty) {
        ground.update(scene,renderer)
        dirty=false
      }
      renderer.render(scene,lens.camera)
    },
    setCamera:(view,duration,cup,thrown)=>lens.set(view,duration,cup,thrown),
    lesson:(time,cup,ball)=>lens.lesson(time,cup,ball),
    setShot:(eye,point,fov)=>lens.shot(eye,point,fov),
    orbit:(dx,dy)=>lens.orbit(dx,dy),
    zoom:factor=>lens.zoom(factor),
    get moving() {return lens.moving},
    screenToTable:(x,y)=>lens.screenToTable(x,y),
    project:world=>lens.project(world),
    dispose() {
      scene.traverse(obj=>{
        if (obj instanceof T.Mesh) {
          obj.geometry.dispose()
          obj.material.map?.dispose()
          obj.material.bumpMap?.dispose()
          obj.material.dispose()
        }
      })
      lighting.dispose()
      ground.dispose()
      renderer.dispose()
    },
  }
  return stage
}
