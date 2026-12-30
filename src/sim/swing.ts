import type { Vec3 } from '../contract'

/** A simulation-only, minimum-jerk swing in the XZ plane. Choose a lane
 * with aim[1]. A quintic reaches 1.875 times its mean speed halfway through.
 * Coefficients describe the hand reference, never the free ball's trajectory.
 * The MuJoCo model limits torques, but this is not a hardware-rated motion. */
export function swingArc(line:number) {
  const ticks=38, seconds=ticks/100
  const y=Number.isFinite(line)?Math.min(.28,Math.max(.16,line)):.2
  const dx=.84*seconds/3.75, dz=1.12*seconds/3.75
  const from:Vec3=[.551+dx,y,.36-dz]
  const to:Vec3=[.551-dx,y,.36+dz]
  return {from,to,ticks}
}
