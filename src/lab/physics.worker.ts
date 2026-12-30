import { createSim } from '../sim'
import { Run, evaluateRepair } from './experiment'
import { addEvent } from './track'
import type { Frame } from '../contract'
import type { ToLab, FromLab } from './protocol'

const send=(value:FromLab)=>self.postMessage(value)
let ready:ReturnType<typeof createSim> | undefined
let live:Run|undefined
let session = -1
self.onmessage=async (e:MessageEvent<ToLab>)=>{
  const msg=e.data
  const id=msg.id
  try {
    const sim=await (ready??=createSim())
    if (msg.kind==='validate') {
      const frames:Frame[]=[]
      const evaluation=evaluateRepair(sim,msg.spec,msg.candidate,pair=>send({id,kind:'pair',pair}),frames)
      live=undefined
      send({id,kind:'evaluated',evaluation,frames})
    } else if (msg.kind==='load' || msg.kind==='record') {
      live=new Run(sim,msg.spec)
      session=id
      const frames: Frame[]=[]
      if (msg.kind==='record') live.finish(frames)
      else frames.push(live.frame)
      send({id,kind:'frames',frames})
    } else if (id===session && live) {
      for (const event of msg.changes) addEvent(live.spec.scenario,event)
      const frames:Frame[]=[]
      for (let i=0;i<msg.ticks && !live.frame.result;i++) frames.push(live.next())
      send({id,kind:'frames',frames})
    }
  } catch(error) {
    send({id,kind:'error',error:error instanceof Error?error.message:'Simulator failed'})
  }
}
