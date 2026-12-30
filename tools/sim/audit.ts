/**
 * Independent contact audit. No policy imports, network, renderer, or extra
 * forces. Observe the actual low-level simulation at every 1 ms substep.
 */
import { Episode } from '../../src/sim'
import { Plant } from '../../src/sim/plant'
import { type SimConfig, type StepInput, type Vec2 } from '../../src/contract'

const robot = await Plant.create()
const episode = new Episode(robot)
const byId = Object.fromEntries(Object.entries(robot.ids).map(([k,v])=>[v,k]))
const ball = (id:string) => id === 'red' || id === 'orange'
const finger = (id:string) => id.endsWith('_finger')
const arm = (id:string) => finger(id) || id === 'hand' || id.startsWith('link')
const contacts = new Map<string,number>()
const speeds = Array(7).fill(0)
const torques = Array(7).fill(0)
const rangeExcess = Array(7).fill(0)
let samples = 0
let label = ''
const touches = new Map<string,number>()

function inspect() {
  const { m,d } = robot
  samples++
  for (let i=0; i<7; i++) {
    speeds[i] = Math.max(speeds[i],Math.abs(d.qvel[i]))
    torques[i] = Math.max(torques[i],Math.abs(d.actuator_force[i]))
    rangeExcess[i] = Math.max(rangeExcess[i],m.jnt_range[2*i]-d.qpos[i], d.qpos[i]-m.jnt_range[2*i+1])
  }
  if (!d.ncon) return
  const list = d.contact
  for (let i=0; i<d.ncon; i++) {
    const hit = list.get(i)!
    const a = byId[m.geom_bodyid[hit.geom1]] ?? 'table'
    const b = byId[m.geom_bodyid[hit.geom2]] ?? 'table'
    const k = [a,b].sort().join('/')
    if ((a==='barrier'||b==='barrier') && !touches.has(label)) {
      touches.set(label,Number(d.time.toFixed(3)))
    }
    contacts.set(k,Math.max(contacts.get(k)??0,-1000*hit.dist))
    hit.delete()
  }
  list.delete()
}

// Attach an observer without changing the simulation, input stream or scoring.
const tick = robot.tick.bind(robot)
robot.tick = (p, closed, cup, raise, sample) => tick(p,closed,cup,raise,t => {
  sample?.(t)
  inspect()
})

const orange = {ball:'orange',cup:'blue'} as const
const red = {ball:'red',cup:'white'} as const
const lane = (v:number, barrier:(t:number)=>boolean, x=.46) => (t:number): StepInput => {
  const w = v/.31
  const y = .31*Math.sin(w*t)
  return {cup:[x,y],velocity:[0,v*Math.cos(w*t)],acceleration:[0,-w*w*y],barrier:barrier(t)}
}

const counts: Record<string,number> = {}
const failures: string[] = []
function trial(group:string, drive:(t:number)=>StepInput, options:Partial<SimConfig>={}) {
  label = group+' #'+((counts[group] || 0)+1)
  const config:SimConfig = {
    steps:[orange], seed:0, anchor:[.46,0], height:.4, onBlocked:'reroute',
    retries:0, start:drive(0).cup, ...options,
  }
  let frame=episode.reset(config,o=>{
    const t=o.delay+Math.sqrt(2*Math.max(0,o.ballZ-o.rim)/o.g)
    const dx=o.ballX-o.cupX-o.vx*t-.5*o.ax*t*t
    const dy=o.ballY-o.cupY-o.vy*t-.5*o.ay*t*t
    return {aim:[o.anchorX,o.anchorY], release:Math.hypot(dx,dy) < .008}
  })
  for (let k=1; k<=2200 && !frame.result; k++) frame=episode.step(drive(k/100))
  counts[group] = (counts[group] || 0) + 1
  if (!frame.result?.success) failures.push(group+' #'+counts[group]+' '+frame.result?.reason)
}

try {
  for (const mode of ['reroute','wait','retreat'] as const) {
    for(let i=0; i<=22; i++) {
      const raise=(100+i*5)/100
      trial('gate-'+mode,lane(.5,t=>t>=raise && (mode==='reroute'||t<2.3)),{onBlocked:mode})
    }
  }
  for (const height of [.305,.415]) for (const x of [.405,.515]) {
    for (const y of [-.34,-.12,0,.12,.34]) for (const up of [false,true]) {
      const anchor:Vec2 = [x,y]
      trial('reach',()=>({cup:anchor,velocity:[0,0],acceleration:[0,0],barrier:up}),{anchor,height})
    }
  }
  for (const v of [.2,.5,.65]) for (const first of ['blue','white'] as const) {
    for (const second of ['blue','white'] as const) for (const reverse of [false,true]) {
      const steps = reverse ? [{...red,cup:first},{...orange,cup:second}] :
        [{...orange,cup:first},{...red,cup:second}]
      trial('double',lane(v,t=>t>.85),{steps})
    }
  }
  const unexpected = [...contacts.keys()].filter(k=>{
    const [a,b] = k.split('/')
    if ((finger(a) && ball(b)) || (finger(b) && ball(a))) return false
    return arm(a) || arm(b)
  })
  const round = (x:number) => Number(x.toFixed(5))
  console.log(JSON.stringify({
    counts, failures, samples, gateContactTimes:Object.fromEntries(touches), unexpectedRobotContacts:unexpected,
    peakSpeedRadPerSec:speeds.map(round),peakTorqueNm:torques.map(round),jointExcessRad:rangeExcess.map(round),
    peakSoftContactDepthMm:Object.fromEntries([...contacts].sort().map(([k,v])=>[k,round(v)])),
  },null,2))
  if (failures.length || unexpected.length) process.exitCode=1
} finally {
  episode.dispose()
}
