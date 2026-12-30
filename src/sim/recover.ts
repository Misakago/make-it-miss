import type { Frame, Observation, Policy } from '../contract'
import { compilePolicy, parsePolicy } from '../policy/program'

import { learnThrow, type Fit } from './learn'

type Repair = { policy:Policy; explanation:string; fit?:Fit }
const fall = (o:Observation) => Math.sqrt(2 * Math.max(0,o.ballZ-o.rim) / o.g)
const mm = (d:number) => (1000*d).toFixed(1) + ' mm'
const compact=(s:string)=>s.replace(/\s+/g,'')

/** Only the built-in distance gate is eligible for a rewrite. User-defined
 * guards, state variables, motion types and aiming rules must survive a miss. */
function simpleDrop(p:Policy){
  if(p.state||p.steps.some(s=>s.motion)||p.aim[0]!=='anchorX'||p.aim[1]!=='anchorY')return false
  if(!['miss<=0.01','ready&&!blocked&&miss<=0.01'].includes(compact(p.release)))return false
  const l=Object.fromEntries(Object.entries(p.let).map(([k,v])=>[k,compact(v)]))
  if(l.miss!=='hypot(ballX-x,ballY-y)')return false
  if(Object.keys(l).some(k=>!['flight','h','t','x','y','miss'].includes(k)))return false
  if(l.x==='cupX'&&l.y==='cupY')return true
  if(l.h&&!['max(0.0,ballZ-rim)','max(ballZ-rim,0)','max(0,ballZ-rim)'].includes(l.h))return false
  if(l.flight&&l.flight!=='sqrt(2*max(0,ballZ-rim)/g)')return false
  if(!/^delay\+(?:(?:[0-9.]+\*)?flight|sqrt\(2(?:\.0)?\*h\/g\))$/.test(l.t))return false
  return /^cupX\+vx\*t(?:\+0\.5\*ax\*t\*t)?$/.test(l.x)&&
    /^cupY\+vy\*t(?:\+0\.5\*ay\*t\*t)?$/.test(l.y)
}

/** Cheap offline rejection test, not the score. Use measurements already in
 * the failure log to estimate a different release. The proposed program
 * itself receives only current observations. MuJoCo must still rerun it. */
function plausible(policy:Policy, log:Frame[], held:Frame) {
  const act = compilePolicy(policy)
  const ball = held.observation!
  for (const frame of log) {
    const o = frame.observation
    if (!o) continue
    // After the recorded opening, approximate continued hovering. Keep
    // measuring the cup, but never feed the falling ball to a holding policy.
    const sample = frame.t <= held.t ? o : {
      ...o,ready:true,ballX:ball.ballX,ballY:ball.ballY,ballZ:ball.ballZ,
      ballVx:0,ballVy:0,ballVz:0,
    }
    if (!act(sample).release) continue
    const flight = fall(sample)
    const impact = frame.t + flight
    const cup = log.find(f=>f.t>=impact && f.observation)
    if (!cup?.observation || cup.t-impact>.04) return false
    const dx = cup.observation.cupX - sample.ballX - sample.ballVx*flight
    const dy = cup.observation.cupY - sample.ballY - sample.ballVy*flight
    return Math.hypot(dx,dy) < sample.clearance*.72
  }
  return false
}

/** Propose a local policy edit for one failed transfer. The caller decides
 * whether to keep it by running the original trial and the regression suite. */
export function proposeRepair(previous:Policy, frames:Frame[]): Repair | null {
  const last = frames.at(-1)
  if (!last?.result || last.result.success) return null
  const log = frames.filter(f=>f.step===last.step)
  const old = parsePolicy(previous)
  const reason = last.result.reason
  if (reason==='Blocked path' && old.onBlocked!=='reroute' && log.some(f=>f.observation?.blocked)) {
    return {
      policy:parsePolicy({...old,onBlocked:'reroute'},old),
      explanation:'The gate stayed up. Lift the payload above the gate and continue to the target.',
    }
  }
  if (reason!=='Missed cup' && reason!=='No release window') return null
  if(old.steps[last.step]?.motion==='toss'){
    const edit=learnThrow(old,log)
    if(edit)return {...edit,explanation:'The browser estimated launch speed and cup travel from the miss, then compared six forecasts.'}
    return null
  }
  if(!simpleDrop(old))return null
  const held = log.findLast(f=>f.observation?.ready)
  if (!held) return null
  const o = held.observation!
  const candidates:Repair[] = []
  const propose = (changes:Partial<Policy>, explanation:string) => {
    try {
      const policy = parsePolicy({...old,...changes},old)
      candidates.push({policy,explanation})
    } catch {
      // Skip unchanged patches and formulas that exceed the interpreter budget.
    }
  }

  if (reason==='No release window') {
    let best = Infinity
    for (const f of log) {
      const miss = f.decision?.vars?.miss
      if (f.observation?.ready && typeof miss==='number') best = Math.min(best,miss)
    }
    if (old.let.miss && best>0 && best<o.clearance*.55) {
      const ratio = best<o.clearance*.4 ? .4 : .55
      propose({release:'miss <= clearance * '+ratio},
        `The closest prediction was ${mm(best)}. Allow ${mm(o.clearance*ratio)} within the cup’s ${mm(o.clearance)} clearance.`)
    }
  } else {
    // The acceleration term 0.5*a*t² can dominate the entire opening when
    // a visitor changes speed. Gate it by the physical room available.
    const shift = Math.hypot(o.ax,o.ay)*fall(o)**2/2
    if (shift>o.clearance && !old.state?.lastAccel) {
      propose({
        state:{...old.state,lastAccel:'hypot(ax, ay)'},
        release:`(${old.release}) && max(lastAccel, hypot(ax, ay)) * max(0, ballZ - rim) / g <= clearance`,
      },`Acceleration alone projected ${mm(shift)} of travel. Require two steady readings before opening.`)
    }
  }

  const crossing = log.find(f=>f.events.some(e=>e.type==='rim'))?.observation
  const along = crossing && (crossing.cupX-o.ballX)*o.vx + (crossing.cupY-o.ballY)*o.vy
  const cause = along===undefined || Math.abs(along)<.001 ? 'The release window missed the target.'
    : along>0 ? 'The cup had already passed the drop point.' : 'The cup had yet to reach the drop point.'
  for (const weight of [.5,.25,0]) {
    const term = (a:string) => weight ? ` + ${weight} * ${a} * t * t` : ''
    propose({
      state:undefined,aim:['anchorX','anchorY'],
      let:{
        t:'delay + sqrt(2 * max(0, ballZ - rim) / g)',
        x:'cupX + vx * t'+term('ax'), y:'cupY + vy * t'+term('ay'),
        miss:'hypot(ballX - x, ballY - y)',
      },
      release:'miss <= clearance * 0.35',
    }, `${cause} Predict its position at impact using velocity${weight===.5?' and acceleration':weight?' and a reduced acceleration term':''}.`)
  }
  return candidates.find(c=>plausible(c.policy,log,held)) ?? null
}
