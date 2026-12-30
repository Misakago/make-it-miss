import {readFileSync,existsSync,mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
export const root=fileURLToPath(new URL('../../../',import.meta.url))
export const out=resolve(root,'.render/five-mix')
export const inputs=resolve(root,'public/five/examples')
export const fps=30
export const size=1080
export const frames=480
export const sha=file=>createHash('sha256').update(readFileSync(file)).digest('hex')

// Output in-point, end-exclusive out-point, actual clip, first and last frames.
// The on-screen diff is a held frame from the failed run. Only the camera and
// editing clock change. Every body transform comes from a physics sample.
const shots=[
  [0,42,'01-safe',9,50],
  [42,72,'02-gap',10,39],
  [72,120,'02-gap',40,40],
  [120,180,'03-regrip-a',14,73],
  [180,240,'04-regrip-j',9,80],
  [240,304,'05-cube',22,85],
  [304,354,'06-pens',13,62],
  [354,392,'07-seat',31,68],
  [392,426,'08-lid',9,42],
  [426,480,'09-lockup',9,62],
]

export function schedule({decode=false}={}){
  const examples=JSON.parse(readFileSync(join(inputs,'manifest.json')))
  const plans=new Map()
  const edit=[]
  const csv=['output_frame,clip,clip_frame,archive,sample_100hz,seconds_simulated,archive_sha256']
  for(const [first,end,id,a,b] of shots){
    assert.equal(edit.length,first)
    const prefix=join(out,'rushes',id)
    const dir=join(out,'stills',id)
    if(!plans.has(id)){
      const plan=JSON.parse(readFileSync(prefix+'.json'))
      assert.equal(sha(prefix+'.mp4'),plan.encodedSha256)
      assert.equal(plan.source,examples[plan.take].sha256)
      assert.equal(plan.source,sha(join(inputs,plan.take+'.r5z')))
      assert.equal(plan.rawFrames,examples[plan.take].frames_sha256)
      plans.set(id,plan)
      if(decode){
        mkdirSync(dir,{recursive:true})
        const stamp=join(dir,'source.sha256')
        if(!existsSync(stamp)||readFileSync(stamp,'utf8')!==plan.encodedSha256){
          execFileSync('ffmpeg',['-nostdin','-v','error','-y','-threads','2','-i',prefix+'.mp4',
            '-vf',`scale=${size}:${size}:flags=lanczos:in_color_matrix=bt709:out_range=full,format=rgb24`,
            '-start_number','0','-threads','2','-compression_level','1',join(dir,'%03d.png')],
            {windowsHide:true})
          writeFileSync(stamp,plan.encodedSha256)
        }
      }
    }
    const plan=plans.get(id)
    for(let i=first;i<end;i++){
      const frame=a+Math.round((b-a)*(i-first)/(end-first-1))
      const pose=plan.samples[frame]
      assert.equal(frame,pose.i)
      assert(pose.sample>=0&&pose.sample<examples[plan.take].frames)
      edit.push({frame:i,id,cameraFrame:frame,rgb:join(dir,String(frame).padStart(3,'0')+'.png')})
      csv.push([i,id,frame,plan.take,pose.sample,(pose.sample/100).toFixed(2),plan.source].join(','))
    }
  }
  assert.equal(edit.length,frames)
  writeFileSync(join(out,'source-frames.csv'),csv.join('\n')+'\n')
  return edit
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  console.log('Selected frames',schedule({decode:true}).length)
}
