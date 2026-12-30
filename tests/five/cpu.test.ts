import assert from 'node:assert/strict'
import {test} from 'node:test'
import loadMujoco from '@mujoco/mujoco'
import {CpuSensor} from '../../src/five/live/cpu'
import {describe} from '../../src/five/live/trace'

const mj=await loadMujoco()
const rgb=(frame:Uint8Array,x:number,y:number)=>{
  const i=(y*1040+x)*3
  return Array.from(frame.subarray(i,i+3))
}

// Orthographic camera covering 520 × 384 mm, two pixels per millimetre.
function scene(shapes:string,check:(camera:CpuSensor)=>void,diffuse=0){
  const m=mj.MjModel.from_xml_string(`<mujoco>
    <visual><headlight ambient="${[1-diffuse,1-diffuse,1-diffuse].join(' ')}"
      diffuse="0 0 0" specular="0 0 0"/></visual>
    <worldbody>
      <camera projection="orthographic" pos="0 0 .78" fovy=".384"/>
      ${diffuse?`<light type="directional" dir="0 0 -1" diffuse="${[diffuse,diffuse,diffuse].join(' ')}" specular="0 0 0"/>`:''}
      ${shapes}
    </worldbody></mujoco>`)
  const d=new mj.MjData(m)
  try{
    mj.mj_forward(m,d)
    const header=describe(mj,m,.002)
    const deny={get(){throw Error('The camera must not inspect labels')}}
    for(const g of header.geoms)Object.defineProperty(g,'name',deny)
    for(const key of ['meta','bodies'])Object.defineProperty(header,key,deny)
    const camera=new CpuSensor(m,d,header,0)
    try{check(camera)}finally{camera.dispose()}
    assert.throws(()=>camera.read(),/disposed/i)
  }finally{d.delete();m.delete()}
}

test('CPU RGB uses depth even for reversed draw order and blends visible translucent geometry',()=>{
  scene(`
    <geom type="box" pos="0 0 .07" size=".02 .01 .004" rgba="1 0 0 1"/>
    <geom type="box" pos="0 0 .03" size=".032 .032 .004" rgba="0 1 0 1"/>
    <geom type="plane" size=".27 .2 .01" rgba="0 0 1 1"/>
    <geom type="box" pos="0 0 .15" size=".02 .02 .005" rgba="1 1 1 0"/>
    <geom type="box" pos=".05 0 .12" size=".01 .01 .005" rgba="1 0 0 .5"/>`,camera=>{
    const frame=camera.read()
    assert.equal(frame.length,1040*768*3)
    assert.deepEqual(rgb(frame,520,384),[255,0,0])
    assert.deepEqual(rgb(frame,570,384),[0,255,0])
    assert.deepEqual(rgb(frame,620,384),[128,0,128])
    assert.deepEqual(rgb(frame,1039,767),[0,0,255])
  })
})

test('CPU depth varies across each triangle when two surfaces intersect',()=>{
  scene(`
    <geom type="box" pos="0 0 .06" size=".05 .02 .002" euler="0 30 0" rgba="1 0 0 1"/>
    <geom type="box" pos="0 0 .06" size=".05 .02 .002" euler="0 -30 0" rgba="0 1 0 1"/>`,camera=>{
    const frame=camera.read()
    assert.deepEqual(rgb(frame,480,384),[255,0,0])
    assert.deepEqual(rgb(frame,560,384),[0,255,0])
  })
})

test('CPU projection follows MuJoCo translation, yaw and camera pose at calibrated scale',()=>{
  scene(`<body pos=".025 .015 .10"><freejoint/>
    <geom type="box" size=".020 .010 .005" rgba=".2 .4 .6 1"/></body>`,camera=>{
    const {d,m}=camera
    const first=camera.read()
    const paint=[51,102,153],black=[0,0,0]
    assert.deepEqual(rgb(first,530,334),paint)
    assert.deepEqual(rgb(first,609,373),paint)
    assert.deepEqual(rgb(first,529,354),black)
    assert.deepEqual(rgb(first,570,374),black)
    d.qpos.set([.07,-.04,.10,Math.SQRT1_2,0,0,Math.SQRT1_2])
    mj.mj_forward(m,d)
    const second=camera.read()
    assert.deepEqual(rgb(first,570,354),paint)
    assert.deepEqual(rgb(second,570,354),black)
    assert.deepEqual(rgb(second,660,425),paint)
    assert.deepEqual(rgb(second,680,464),black)
    m.cam_pos[0]=.01
    m.cam_quat.set([Math.SQRT1_2,0,0,Math.SQRT1_2])
    mj.mj_forward(m,d)
    const third=camera.read()
    assert.deepEqual(rgb(third,440,504),paint)
    assert.deepEqual(rgb(third,660,464),black)
  })
})

test('CPU curved surfaces respond to lighting and four-sample coverage',()=>{
  scene(`
    <geom type="sphere" size=".04" rgba="1 1 1 1"/>
    <geom type="ellipsoid" pos="-.09 0 .01" size=".03 .02 .01" rgba="0 1 0 1"/>
    <geom type="cylinder" pos=".09 0 .01" size=".03 .02" rgba="0 0 1 1"/>
    <geom type="capsule" pos="0 .09 .01" size=".025 .03" rgba="1 0 0 1"/>
    <geom type="box" pos=".16025 0 .01" size=".01 .01 .01" rgba="1 1 1 1"/>`,camera=>{
    const frame=camera.read()
    assert.deepEqual(rgb(frame,520,384),[255,255,255])
    const edge=rgb(frame,590,384)[0]
    assert.ok(edge>120&&edge<185)
    assert.deepEqual(rgb(frame,340,384),[0,255,0])
    assert.deepEqual(rgb(frame,700,384),[0,0,255])
    assert.deepEqual(rgb(frame,520,204),[255,0,0])
    assert.deepEqual(rgb(frame,820,384),[128,128,128])
  },.8)
})
