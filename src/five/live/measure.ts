/** Privileged judge adapter. Never pass the returned object to the policy. */
import type {Live} from './index'

export function meter(s:Live){
  const {m,d}=s
  const names:Uint8Array=m.names
  const decoder=new TextDecoder()
  const labels=(addresses:Int32Array)=>Array.from(addresses,i=>i<0?'':decoder.decode(names.subarray(i,names.indexOf(0,i))))
  const bodies=labels(m.name_bodyadr),geoms=labels(m.name_geomadr),joints=labels(m.name_jntadr)
  const meta=JSON.stringify({bodies,geoms,joints,geom_bodyid:Array.from(m.geom_bodyid),
    geom_size:Array.from(m.geom_size),body_mass:Array.from(m.body_mass),jnt_qposadr:Array.from(m.jnt_qposadr),
    jnt_dofadr:Array.from(m.jnt_dofadr),qpos0:Array.from(m.qpos0),nv:m.nv})
  const group=Uint8Array.from(geoms,n=>n==='table'?3:n.startsWith('arm0')?1:n.startsWith('arm1')?2:0)
  let depth=0,arms_hit=false

  // Called after every physics step, including the passive rest. A contact
  // between arms or with the table is a violation even at zero penetration.
  function guard(){
    if(!d.ncon)return
    s.contacts(c=>{
      const a=group[c.geom1],b=group[c.geom2]
      if(a&&b&&a!==b)arms_hit=true
      const dist=c.dist
      if(-dist>depth)depth=-dist
    })
  }

  const prefix=1+m.nq+m.nv+12*m.nbody
  function state(){
    const out=new Float64Array(prefix+4*d.ncon)
    let k=0
    out[k++]=d.time
    for(const part of [d.qpos,d.qvel,d.xpos,d.xmat]){
      out.set(part,k)
      k+=part.length
    }
    const force=d.efc_force
    s.contacts(c=>{
      const addr=c.efc_address
      out[k++]=c.geom1
      out[k++]=c.geom2
      out[k++]=c.dist
      out[k++]=addr<0?0:force[addr]
    })
    return out
  }

  function apply(forces:string){
    const target:Float64Array=d.xfrc_applied
    target.fill(0)
    if(!forces)return
    const list=JSON.parse(forces)
    if(!Array.isArray(list))throw Error('Expected an array of external forces')
    for(const row of list){
      if(!Array.isArray(row)||row.length!==7||!row.every(Number.isFinite)
        ||!Number.isInteger(row[0])||row[0]<0||row[0]>=m.nbody)
        throw Error('Expected a body ID and six finite force/torque values')
    }
    for(const row of list)target.set(row.slice(1),6*row[0])
  }

  // d.warning is an embedded vector owned by MjData. Deleting it separately
  // would free model-owned storage and corrupt the next warning read.
  const stats=d.warning
  function status(){
    let warnings=0
    for(let i=0,n=stats.size();i<n;i++){
      const w=stats.get(i)!
      warnings+=w.number
      w.delete()
    }
    // Check the unrounded value against 2 mm. Round only for presentation.
    return {penetration_mm:1000*depth,arms_hit,warnings}
  }
  return {meta,state,apply,guard,status}
}
