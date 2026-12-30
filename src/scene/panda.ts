import * as T from 'three'

// Keep the CPU-side bytes for the second camera even after a loss of network.
// Each renderer owns its materials, transforms and disposable GPU objects.
let source:Promise<ArrayBuffer>|undefined
export async function loadPanda() {
  source??=fetchGeometry().catch(error=>{source=undefined;throw error})
  return decodePanda(await source)
}

/** Load rigid link-local geometry. Metadata and packing live in tools/scene/build.mjs. */
async function fetchGeometry(){
  const response = await fetch('/models/panda.bin')
  if (!response.ok || !response.body) throw Error('Panda model unavailable')
  const packed = response.body.pipeThrough(new DecompressionStream('gzip'))
  return new Response(packed).arrayBuffer()
}

export function decodePanda(bytes:ArrayBuffer) {
  const size = new DataView(bytes).getUint16(0,true)
  const header: {ao?:boolean, parts:[string,number,number][]} =
    JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,2,size)))
  let offset = 2 + size + size % 2

  const finishes:Record<string,T.MeshStandardMaterial> = {
    white: new T.MeshStandardMaterial({color:0xe4e6e8,roughness:0.29,metalness:0.16}),
    off_white: new T.MeshStandardMaterial({color:0xb6b8b9,roughness:0.34,metalness:0.58}),
    black: new T.MeshStandardMaterial({color:0x252528,roughness:0.39,metalness:0.36}),
    green: new T.MeshStandardMaterial({color:0x62e6d4,roughness:0.28,emissive:0x17748d}),
    light_blue: new T.MeshStandardMaterial({color:0x224cdf,roughness:0.24,metalness:0.24}),
  }
  const bodies:Record<string,T.Group> = {}
  for (const [key,count,indexCount] of header.parts) {
    const [name,finish] = key.split(':')
    const body = bodies[name] ??= new T.Group()
    const geometry = new T.BufferGeometry()
    const pos = Float32Array.from(new Int16Array(bytes,offset,count*3),v=>v / 65536)
    offset += count*3*2
    geometry.setAttribute('position', new T.BufferAttribute(pos,3))
    geometry.setAttribute('normal',new T.BufferAttribute(new Int16Array(bytes,offset,count*3),3,true))
    offset += count*3*2
    geometry.setIndex(new T.BufferAttribute(new Uint16Array(bytes,offset,indexCount),1))
    offset += indexCount*2
    if (header.ao) {
      const occlusion=new Uint8Array(bytes,offset,count)
      const colors=new Uint8Array(count*3)
      for (let i=0;i<count;i++) colors.fill(occlusion[i],i*3,i*3+3)
      geometry.setAttribute('color',new T.BufferAttribute(colors,3,true))
      finishes[finish].vertexColors=true
      offset += count+count%2
    }
    const part=new T.Mesh(geometry,finishes[finish])
    part.name=key
    part.castShadow=part.receiveShadow=true
    body.add(part)
  }
  bodies.left_finger=bodies.finger
  bodies.right_finger=bodies.finger.clone()
  delete bodies.finger
  return bodies
}
