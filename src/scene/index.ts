import * as T from 'three'
import type { Frame, Vec2, Vec3 } from '../contract'
import { Lens, type View } from './camera'
import { loadPanda } from './panda'
import { Ground, studio } from './studio'
import { makeCup,makeBall,makeStand,makeBarrier,basePlate } from './props'
import { guidePath,target,calibration } from './guides'

export interface Stage {
  setFrame(frame:Frame):void
  render():void
  resize():void
  dispose():void
  setPath(points:Vec2[]):void
  setCamera(name:View,durationMs?:number,cup?:Vec3):void
  setShot(eye:Vec3,target:Vec3,fov?:number):void
  screenToTable(clientX:number,clientY:number):Vec2|null
  project(world:Vec3):Vec2
  orbit(dx:number,dy:number):void
  zoom(factor:number):void
  readonly moving:boolean
}

export async function createScene(canvas:HTMLCanvasElement):Promise<Stage> {
  const [bodies,logo]=await Promise.all([loadPanda(),new T.ImageLoader().loadAsync('/mark.svg')])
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
  renderer.setClearColor(0xdfdedb)
  renderer.toneMapping=T.NeutralToneMapping
  renderer.toneMappingExposure=.86
  const lens=new Lens(canvas)
  const scene=new T.Scene()
  const disposeStudio=studio(scene,renderer,mobile)
  const ground=new Ground(scene,mobile)
  calibration(scene)
  const setPath=guidePath(scene)
  const focus=target(scene)
  Object.assign(bodies,{
    orange: makeBall(false), red:makeBall(true),
    orangeStand:makeStand(), redStand:makeStand(),
    blue:makeCup(false,mark), white:makeCup(true),
    barrier:makeBarrier()
  })
  bodies.link0.add(basePlate())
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

  const stage:Stage={
    resize,
    setPath,
    setFrame(frame) {
      for (const [id,body] of entries) {
        const pose=frame.bodies[id]
        body.visible=!!pose && (id!=='barrier'||pose.p[2]>-.12499)
        if (pose && body.visible) {
          body.position.fromArray(pose.p)
          const [w,x,y,z]=pose.q
          body.quaternion.set(x,y,z,w)
        }
      }
      focus(frame)
      lens.setDual(!!frame.bodies.white)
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
    setCamera:(view,duration,cup)=>lens.set(view,duration,cup),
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
      disposeStudio()
      ground.dispose()
      renderer.dispose()
    },
  }
  return stage
}
