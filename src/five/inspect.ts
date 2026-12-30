import {gunzipSync} from 'fflate'
import {editions,identify} from './edition'
import type {Result} from './model'

export interface Trial extends Omit<Result,'seconds'|'penetration_mm'|'score'> {
  index:number
  seconds:number|null
  penetration_mm:number|null
  arms_hit:boolean|null
  warnings:number|null
  score:Result['score'] & {ok:boolean,[metric:string]:unknown}
  rgb_sha256:string
  action_sha256:string
  trace_sha256:string
  row_sha256:string
  intervention?:{planned?:[number,number,number,number][],original_rgba?:string,shell_rgba?:string}
}
type Summary={n:number,success:number,rows_sha256:string,gzip_sha256:string}
const maxGzip=8*1024*1024, maxRaw=16*1024*1024
const utf8=new TextEncoder()
const digest=(v:unknown)=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v)
const count=(n:number,max:number)=>Number.isSafeInteger(n)&&n>=0&&n<=max
const check=(ok:unknown,what:string)=>{if(!ok)throw Error('Invalid trial archive: '+what)}

async function sha(bytes:Uint8Array<ArrayBuffer>){
  const hash=await crypto.subtle.digest('SHA-256',bytes)
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
}

function checkSummary(cell:string,s:Summary,policy:string){
  const id=identify(policy),plan=editions[id].plan,extra=cell.startsWith('extra-')
  check((extra?id===3&&/^extra-(shoves|earbuds)-(standard|ood)$/.test(cell):plan.cells.includes(cell))&&
    policy===plan.files['policy.py'],'cell or program')
  check(s.n===(extra?1000:plan.per_cell)&&count(s.success,s.n)&&digest(s.gzip_sha256)&&digest(s.rows_sha256),'summary')
}

// Python hashes sorted, compact JSON with its final newline. Keep the original
// number spellings (including 0.0 and -0.0) when removing the checksum field.
async function checkRow(line:string,row:Trial){
  const field=',"row_sha256":"'+row.row_sha256+'"'
  const at=line.indexOf(field)
  check(at>0&&at===line.lastIndexOf(field),'row checksum field')
  const bytes=utf8.encode(line.slice(0,at)+line.slice(at+field.length)+'\n')
  check(await sha(bytes)===row.row_sha256,'row checksum at '+row.index)
}

/** Shared with the build step. That step also reconstructs the registered
 * 50,000-seed draw and compares every seed with the expected cell and index. */
export async function verifyCell(bytes:Uint8Array<ArrayBuffer>,cell:string,summary:Summary,policy:string):Promise<Trial[]>{
  checkSummary(cell,summary,policy)
  check(bytes.length>=18&&bytes.length<=maxGzip&&await sha(bytes)===summary.gzip_sha256,'gzip digest or size')
  const size=new DataView(bytes.buffer,bytes.byteOffset,bytes.length).getUint32(bytes.length-4,true)
  check(size>0&&size<=maxRaw,'uncompressed size')
  const raw=gunzipSync(bytes)
  check(raw.length===size&&await sha(raw)===summary.rows_sha256,'uncompressed digest')
  const lines=new TextDecoder('utf-8',{fatal:true}).decode(raw).split('\n')
  check(lines.pop()===''&&lines.length===summary.n,'row count')
  const [task,mode]=cell.replace(/^extra-/,'').split('-')
  const rows:Trial[]=[],seeds=new Set<number>()
  let success=0
  for(let i=0;i<lines.length;i++){
    const row:Trial=JSON.parse(lines[i])
    const {index,seed,shifted,views,moves,seconds,ok,score,error,arms_hit,warnings,penetration_mm}=row
    check(index===i&&row.task===task&&shifted===(mode==='ood')&&row.policy_sha256===policy&&
      Number.isSafeInteger(seed)&&seed>=1_000_000&&!seeds.has(seed)&&!('mode' in row),'input at '+i)
    seeds.add(seed)
    if(cell.startsWith('extra-')){
      const plan=row.intervention?.planned
      check(task==='shoves'?plan?.length===2&&plan.every(p=>Array.isArray(p)&&p.length===4&&p.every(Number.isFinite))
        :digest(row.intervention?.shell_rgba)&&digest(row.intervention?.original_rgba)&&
          row.intervention?.shell_rgba!==row.intervention?.original_rgba,'intervention at '+i)
    }else check(!('intervention' in row),'unexpected intervention at '+i)
    check([row.action_sha256,row.rgb_sha256,row.trace_sha256,row.row_sha256].every(digest),'digests at '+i)
    check(typeof ok==='boolean'&&typeof score?.ok==='boolean'&&(error===null||typeof error==='string')&&
      count(views,64)&&count(moves,96)&&(!moves||views>0),'status at '+i)
    // A host exception can have no physical measurements. Preserve that failure.
    check(seconds===null
      ? !ok&&!!error&&penetration_mm===null&&arms_hit===null&&warnings===null
      : Number.isFinite(seconds)&&seconds>=0&&typeof arms_hit==='boolean'&&warnings!==null&&
        count(warnings,Number.MAX_SAFE_INTEGER)&&penetration_mm!==null&&Number.isFinite(penetration_mm)&&penetration_mm>=0,
      'measurements at '+i)
    if(ok){
      check(score.ok&&error===null&&views&&moves&&arms_hit===false&&warnings===0&&
        seconds!==null&&seconds<=45.001&&penetration_mm!==null&&penetration_mm<=2,'conflicting pass at '+i)
      success++
    }
    rows.push(row)
  }
  check(success===summary.success,'success count')
  // Bound pending Web Crypto operations even on small devices.
  for(let i=0;i<rows.length;i+=128){
    await Promise.all(rows.slice(i,i+128).map(row=>checkRow(lines[row.index],row)))
  }
  return rows
}

export async function readCell(cell:string,summary:Summary,policy:string):Promise<Trial[]>{
  checkSummary(cell,summary,policy)
  const response=await fetch(editions[identify(policy)].folder+'records/'+cell+'.bin',{mode:'same-origin',redirect:'error'})
  check(response.ok&&response.body&&Number(response.headers.get('content-length'))<=maxGzip,'response')
  const reader=response.body!.getReader()
  const chunks:Uint8Array<ArrayBuffer>[]=[]
  let n=0
  for(;;){
    const {value,done}=await reader.read()
    if(done)break
    n+=value.length
    if(n>maxGzip){await reader.cancel();throw Error('Trial download exceeds size limit')}
    chunks.push(value)
  }
  const bytes=new Uint8Array(await new Blob(chunks).arrayBuffer())
  return verifyCell(bytes,cell,summary,policy)
}
