/** Offline, local-space ambient occlusion for the fixed recesses in each link.
 * A compact spatial hierarchy keeps baking practical without native addons. */
import { Box3, Ray, Vector3 } from 'three'

function split(triangles) {
  const box=new Box3()
  for (const tri of triangles) for (const v of tri) box.expandByPoint(v)
  if (triangles.length<=10) return {box,triangles}
  const {x,y,z}=box.getSize(new Vector3())
  const axis=x>y && x>z ? 'x' : y>z ? 'y' : 'z'
  triangles.sort((a,b)=>a[0][axis]-b[0][axis])
  const half=triangles.length>>1
  return {box,a:split(triangles.slice(0,half)),b:split(triangles.slice(half))}
}

const ray=new Ray(), hit=new Vector3()

function trace(tree, limit) {
  if (!ray.intersectBox(tree.box,hit)) return limit
  if (tree.triangles) {
    for (const [a,b,c] of tree.triangles) {
      if (ray.intersectTriangle(a,b,c,false,hit))
        limit=Math.min(limit,ray.origin.distanceToSquared(hit))
    }
    return limit
  }
  return trace(tree.b,trace(tree.a,limit))
}

const directions=Array.from({length:128},(_,i)=>{
  const z=(i+.5)/64-1, r=Math.sqrt(1-z*z), a=i*2.3999632297
  return new Vector3(Math.cos(a)*r,Math.sin(a)*r,z)
})

export function bake(parts) {
  const triangles=new Map()
  for (const [key,{p,i}] of parts) {
    const link=key.split(':')[0]
    if (!triangles.has(link)) triangles.set(link,[])
    const batch=triangles.get(link)
    for(let j=0;j<i.length;j+=3) batch.push([p[i[j]],p[i[j+1]],p[i[j+2]]])
  }
  const trees=new Map([...triangles].map(([name,tris])=>[name,split(tris)]))
  const radius=.044
  for (const [key,part] of parts) {
    const tree=trees.get(key.split(':')[0])
    part.ao=part.p.map((p,i)=>{
      const n=part.n[i].normalize()
      ray.origin.copy(p).addScaledVector(n,.00023)
      let occlusion=0
      for (const direction of directions) {
        const weight=direction.dot(n)
        if (weight<=0) continue
        ray.direction.copy(direction)
        const distance=Math.sqrt(trace(tree,radius*radius))
        occlusion+=(1-distance/radius)*weight/32
      }
      return Math.round(255*Math.max(.14,1-1.17*occlusion))
    })
  }
}
