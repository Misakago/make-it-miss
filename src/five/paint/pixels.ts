export type Photo={file:string,png:string,rgb:string}
export type Pair={seed:number,shifted:boolean,native:Photo,shell:Photo}
export type Mode='native'|'shell'|'delta'
export const folder='/five/frontier/paint/'
const manifest='d54b0c1ea3c33243706660e171d9d64042cdc8a480903f813bcb96732dc9e18f'
const width=1040,height=768
export async function verify(raw:Uint8Array<ArrayBuffer>,hash:string){
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',raw))
  const h=Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('')
  if(h!==hash)throw Error('Different RGB evidence')
}
async function get(name:string,digest:string,signal:AbortSignal){
  const response=await fetch(folder+name,{mode:'same-origin',redirect:'error',signal})
  if(!response.ok)throw Error('Opening image unavailable')
  const raw=new Uint8Array(await response.arrayBuffer())
  await verify(raw,digest)
  return raw
}
export async function load(signal:AbortSignal):Promise<Pair[]>{
  const spec=JSON.parse(new TextDecoder().decode(await get('pairs.json',manifest,signal)))
  if(spec.rows.length!==128)throw Error('Incomplete pairs')
  return spec.rows
}
function canvas(w:number,h:number){
  const c=document.createElement('canvas')
  c.width=w;c.height=h
  const ctx=c.getContext('2d',{willReadFrequently:true})
  if(!ctx)throw Error('No pixel reader')
  return ctx
}
async function frame(file:Photo,signal:AbortSignal){
  const png=await get(file.file,file.png,signal)
  const image=await createImageBitmap(new Blob([png],{type:'image/png'}),{colorSpaceConversion:'none'})
  const c=canvas(width,height)
  try{
    if(image.width!==width||image.height!==height)throw Error('Different camera')
    c.drawImage(image,0,0)
  }finally{image.close()}
  const rgba=c.getImageData(0,0,width,height)
  const raw=new Uint8Array(width*height*3)
  for(let i=0,j=0;i<rgba.data.length;i+=4){
    raw[j++]=rgba.data[i];raw[j++]=rgba.data[i+1];raw[j++]=rgba.data[i+2]
  }
  await verify(raw,file.rgb)
  return {canvas:c.canvas,rgba}
}
type Point=[number,number]
export async function compare(pair:Pair,signal:AbortSignal){
  const [a,b]=await Promise.all([frame(pair.native,signal),frame(pair.shell,signal)])
  signal.throwIfAborted()
  const diffs:Point[]=[]
  const diff=canvas(width,height)
  // Locate the two magnifiers using pixel differences alone.
  const l=a.rgba.data,r=b.rgba.data
  for(let i=0,k=0;i<l.length;i+=4,k++){
    const changed=l[i]!==r[i]||l[i+1]!==r[i+1]||l[i+2]!==r[i+2]
    if(changed)diffs.push([k%width,Math.floor(k/width)])
    const gray=Math.round(r[i]*.32)
    r[i]=changed?255:gray
    r[i+1]=changed?104:gray
    r[i+2]=changed?64:gray
  }
  if(diffs.length<114||diffs.length>126)throw Error('Pair mismatched')
  diff.putImageData(b.rgba,0,0)
  const spread=(i:number)=>Math.max(...diffs.map(p=>p[i]))-Math.min(...diffs.map(p=>p[i]))
  const axis=spread(0)>spread(1)?0:1
  diffs.sort((x,y)=>x[axis]-y[axis])
  let cut=0,gap=0
  for(let i=1;i<diffs.length;i++){
    const distance=diffs[i][axis]-diffs[i-1][axis]
    if(distance>gap){gap=distance;cut=i}
  }
  if(gap<8)throw Error('Expected two separate disks')
  const groups=[diffs.slice(0,cut),diffs.slice(cut)].map(g=>({
    n:g.length,
    u:Math.round(g.reduce((sum,p)=>sum+p[0],0)/g.length),
    v:Math.round(g.reduce((sum,p)=>sum+p[1],0)/g.length)
  })).sort((a,b)=>a.u-b.u)
  const sources={native:a.canvas,shell:b.canvas,delta:diff.canvas}
  const draw=(target:HTMLCanvasElement,side:number,mode:Mode)=>{
    const {u,v}=groups[side],ctx=target.getContext('2d')!,src=sources[mode]
    // Two unfiltered enlargements of the same input. Keep integer pixel edges.
    ctx.imageSmoothingEnabled=false
    ctx.fillStyle='#7e8287'
    ctx.fillRect(0,0,target.width,target.height)
    ctx.drawImage(src,u-68,v-52,136,104,0,0,544,416)
    ctx.save()
    ctx.beginPath();ctx.arc(436,310,92,0,2*Math.PI)
    ctx.clip()
    ctx.drawImage(src,u-11,v-11,23,23,344,218,184,184)
    ctx.restore()
    ctx.lineWidth=5;ctx.strokeStyle='#18202c';ctx.stroke()
    if(mode!=='delta'){
      ctx.beginPath();ctx.arc(274,210,31,0,2*Math.PI)
      ctx.lineWidth=4;ctx.strokeStyle='#cc4419';ctx.stroke()
    }
  }
  return {draw,groups,count:diffs.length}
}
