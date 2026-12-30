/** Resample the gesture as a single-valued lateral offset along the track.
 * Limit first and second differences to keep the drawn rail mechanically smooth. */
export function smoothSketch(values:number[]) {
  let a=values.slice(0,9).map(v=>Math.max(-44,Math.min(44,v)))
  for(let i=0;i<9;i++){
    if(a.every((v,j)=>Math.abs(v-(a[j-1]??v))<=20 && Math.abs(2*v-(a[j-1]??v)-(a[j+1]??v))<=20)) break
    a=a.map((v,j)=>(2*v+(a[j-1]??v)+(a[j+1]??v))*.25)
  }
  return a.map(Math.round)
}
