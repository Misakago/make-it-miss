import type {Task,Challenge} from './model'
import type {Edition} from './edition'
import type {Trace} from './replay5/format'

export type Stage='runtime'|'vision'|'compute'
export type Variant='once'|'rescan'
export type Episode={trace:Trace,frames:Uint8Array[]}
export type Pair={before:Trace,after:Trace,sameOpening:boolean,samePrefix:boolean,samePushes:boolean}

export class LocalLab {
  private worker?:Worker
  private active=false
  private fail?:(error:Error)=>void

  run(task:Task,shifted:boolean,seed:number,progress:(stage:Stage)=>void,edition:Edition=1,challenge?:Challenge):Promise<Episode>{
    return this.request('episode',task,shifted,seed,stage=>progress(stage),edition,challenge)
  }

  async pair(shifted:boolean,seed:number,progress:(stage:Stage,variant:Variant)=>void):Promise<Pair>{
    return this.request('pair','shoves',shifted,seed,progress)
  }

  private request<K extends 'episode'|'pair'>(kind:K,task:Task,shifted:boolean,seed:number,
      progress:(stage:Stage,variant:Variant)=>void,edition?:Edition,challenge?:Challenge):Promise<{episode:Episode,pair:Pair}[K]>{
    if(this.active)throw Error('A run is in progress')
    const worker=this.worker??=new Worker(new URL('./live/five.worker.ts',import.meta.url),{type:'module'})
    this.active=true
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>this.stop(Error('Worker timeout')),kind==='pair'?300_000:150_000)
      this.fail=(error)=>{clearTimeout(timer);reject(error)}
      worker.onerror=e=>this.stop(Error(e.message))
      worker.onmessageerror=()=>this.stop(Error('Unreadable message'))
      worker.onmessage=({data})=>{
        if(data.type==='stage')progress(data.stage,data.variant??'once')
        else if(data.type===kind){
          this.active=false;this.fail=undefined
          clearTimeout(timer)
          worker.onmessage=null
          const {type,...payload}=data
          resolve(payload)
        }else if(data.type==='error')this.stop(Error(data.error))
      }
      try{worker.postMessage({task,shifted,seed,...(kind==='pair'?{pair:true}:{edition,challenge})})}
      catch(e){this.stop(e instanceof Error?e:Error(String(e)))}
    })
  }
  stop(error=new Error('Cancelled')){
    this.active=false
    if(this.worker){
      this.worker.onmessage=this.worker.onerror=this.worker.onmessageerror=null
      this.worker.terminate()
    }
    this.worker=undefined
    this.fail?.(error)
    this.fail=undefined
  }
}
