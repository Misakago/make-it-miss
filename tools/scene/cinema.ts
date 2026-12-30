import type { Stage } from '../../src/scene'
import type { Frame, Vec3 } from '../../src/contract'

export type Shot = 'open'|'grip'|'sweep'|'chase'|'impact'|'wide'|'top'

/**
 * Shot time is normalized, independent of simulation time. Positive pan angles
 * put the camera on the robot's +X side. A lateral offset is in camera space.
 * No history-dependent easing, so isolated frames and reversed shots match.
 */
export function camera(stage:Stage, shot:Shot, t:number, frame:Frame) {
  const u=Math.max(0, Math.min(1,t))
  const v=.48*u+.52*u*u*(3-2*u)
  const {orange,red,blue}=frame.bodies
  const [cx,cy]=blue.p
  const [bx,by,bz]=(orange??red).p
  const [ax,ay]=frame.decision?.aim ?? [.46,0]
  const mix=(a:number,b:number)=>a+(b-a)*v

  function lens(az:number, el:number, center:Vec3, height:number, fov:number, pan=0) {
    const a=az*Math.PI/180, b=el*Math.PI/180
    const d=height/(2*Math.tan(fov*Math.PI/360))
    const target:Vec3=[center[0]+pan*Math.cos(a),center[1]+pan*Math.sin(a),center[2]]
    stage.setShot([
      target[0]+d*Math.sin(a)*Math.cos(b),
      target[1]-d*Math.cos(a)*Math.cos(b),
      target[2]+d*Math.sin(b),
    ],target,fov)
  }
  switch(shot) {
    case 'open':
      lens(mix(131,122),mix(13,15),[ax,ay,.249],mix(.577,.558),25,-.104)
      break
    case 'grip':
      lens(mix(63,94),mix(17,11),[bx,by,bz+.020],mix(.211,.145),23)
      break
    case 'sweep':
      lens(mix(-44,-16),mix(12,31),[.297,-.028,.289],mix(1.02,1.03),32)
      break
    case 'chase':
      lens(mix(45,65),mix(19,14),[cx*.78+ax*.22,cy*.78+ay*.22,mix(.223,.19)],mix(.555,.457),29)
      break
    case 'impact':
      lens(mix(56,90),mix(49,69),[cx,cy,.116],mix(.357,.249),27)
      break
    case 'wide':
      lens(mix(-32,-22),mix(22,27),[.277,-.045,.29],mix(1.22,1.16),27)
      break
    case 'top':
      lens(mix(99,86),mix(56,68),[.36,0,.129],mix(1.02,.95),28)
      break
  }
}
