/** Only the trial host consumes the two degrees. Keep this module UI-free. */
export type Angles=[number,number]
export type Aim=`aim:${number},${number}`

function valid(k:number){return Number.isInteger(k)&&Math.abs(k)<=60}
export function aimCode([a,b]:Angles):Aim{
  if(!valid(a)||!valid(b))throw Error('Out of range')
  return `aim:${a},${b}`
}
export function angles(s:unknown):Angles|undefined{
  if(typeof s!=='string'||s.length>11||!s.startsWith('aim:'))return
  const [a,b]=s.slice(4).split(',').map(Number)
  if(valid(a)&&valid(b)&&aimCode([a,b])===s)return [a,b]
}
export function degrees(n:number){return (n>0?'+':n<0?'−':'')+Math.abs(n)+'°'}
export function point(x:number,y:number){
  const value=Math.round(Math.atan2(x,y)*180/Math.PI)
  return Math.max(-60,Math.min(60,value))||0
}
export function aimURL(pair:Angles,seed:number,shifted:boolean,id:number,locale:string){
  const url=new URL('/five/',location.origin)
  const p=url.searchParams
  p.set('v',String(id))
  p.set('task','shoves')
  p.set('mode',shifted?'shifted':'standard')
  p.set('seed',String(seed))
  p.set('push',aimCode(pair).slice(4))
  p.set('lang',locale)
  return url.href
}
