// node tools/five/film/ablation.mjs
// Check the published follow-up summary, its sealed rows and two replays.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {build} from 'vite'
import {firefox,chromium} from 'playwright'
import sharp from 'sharp'

const root=fileURLToPath(new URL('../../../',import.meta.url))
const output=join(root,'.render/five-mix/camera-study.png')
const read=name=>readFileSync(join(root,name))
const sha=data=>createHash('sha256').update(data).digest('hex')
const archive=name=>read('five/evidence/stress/'+name)
const study=JSON.parse(archive('summary.json'))
const protocol=JSON.parse(archive('protocol.json'))
const tasks=[
  ['letters','Arrange JEPA'],
  ['shoves','Restore displaced letters'],
  ['cube','Turn a cube face'],
  ['pens','Stand two pens in a cup'],
  ['earbuds','Dock earbuds and close lid'],
]
const modes=['native','frozen','calibration']
const n=study.per_task
assert.equal(n,64)
assert.equal(study.primary,false)
assert.equal(study.pilot,false)
assert.equal(study.protocol_sha256,sha(archive('protocol.json')))
assert.equal(study.policy_sha256,protocol.main.files['policy.py'])
assert.equal(protocol.main.policy_bytes,4050)
assert.equal(protocol.conditions.calibration,'Rotate the image by +/-0.6 degrees and translate it by 3 mm in a random direction.')
assert.deepEqual(Object.keys(study.tasks).sort(),tasks.map(t=>t[0]).sort())
const pair={}
const rows=tasks.map(([key,title])=>{
  const task=study.tasks[key]
  const raw=gunzipSync(archive(key+'.jsonl.gz'))
  assert.equal(sha(raw),task.rows_sha256)
  const records=raw.toString().trim().split('\n').map(line=>JSON.parse(line))
  const passes=modes.map(mode=>{
    const group=records.filter(r=>r.mode===mode)
    assert.equal(group.length,n)
    if(mode==='native'||mode==='frozen'){
      assert(group.every(r=>key==='cube'?r.views===1:r.views>1))
    }
    const count=task.counts[mode]
    assert.equal(count.n,n)
    assert.equal(count.success,group.filter(r=>r.ok).length)
    if(key==='shoves')pair[mode]=group.find(r=>r.index===0)
    return count.success
  })
  return {key,title,passes}
})
const cubeOnly=rows.every(r=>r.passes[1]===(r.key==='cube'?n:0))
const title=cubeOnly?'Only the cube still works.':'Which tasks still work?'
const traces=modes.slice(0,2).map(mode=>{
  const bytes=read('.render/five-mix/pair/'+mode+'.r5z')
  const raw=gunzipSync(bytes),start=8+raw.readUInt32LE(4)
  assert.equal(raw.subarray(0,4).toString(),'R5V1')
  const header=JSON.parse(raw.subarray(8,start))
  const {result:r,condition,opening_sha256}=header.meta
  assert.equal(sha(raw.subarray(start)),header.frames_sha256)
  assert.equal(condition,mode)
  assert.equal(r.task,'shoves')
  assert.equal(r.policy_sha256,study.policy_sha256)
  for(const [k,value] of Object.entries(r))assert.deepEqual(value,pair[mode][k])
  assert.equal(opening_sha256,pair[mode].opening_sha256)
  assert.equal(opening_sha256,pair[mode].shown_sha256)
  assert(Array.isArray(r.score.pushes))
  const stride=8*(1+12*header.bodies.length)
  const first=raw.subarray(start,start+stride)
  return {bytes,r,first,header}
})
const [a,b]=traces
assert.deepEqual(a.header.bodies,b.header.bodies)
assert.deepEqual(a.first,b.first)
assert.equal(a.r.seed,b.r.seed)
assert.equal(a.header.meta.opening_sha256,b.header.meta.opening_sha256)
const art={
  title,rows,n,
  pair:traces.map(({bytes,r})=>({sha:sha(bytes),pushes:r.score.pushes.map(p=>p[0])})),
  font:read('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2').toString('base64'),
  plex:read('node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2').toString('base64'),
  logo:Buffer.from(read('public/favicon.svg').toString().replace('<svg ','<svg width="40" height="40" ')
    .replace('#1646ec','#f4f6fb')).toString('base64'),
}
const modules=await build({root,configFile:false,envFile:false,publicDir:false,logLevel:'error',
  build:{write:false,lib:{entry:join(root,'src/five/replay5/player.ts'),name:'replay',formats:['iife']}}})
const origin='http://127.0.0.1:41254'
const channel=process.env.STAGE_BROWSER||'firefox'
const browser=channel==='firefox'
  ?await firefox.launch({headless:true,firefoxUserPrefs:{'webgl.force-enabled':true}})
  :await chromium.launch({headless:true,channel})
try{
  const page=await browser.newPage({serviceWorkers:'block'})
  await page.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin!==origin)return route.abort()
    if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8><script src="/player.js"></script>'})
    if(url.pathname==='/player.js')return route.fulfill({contentType:'application/javascript',body:modules[0].output[0].code})
    if(['/0.r5z','/1.r5z'].includes(url.pathname))return route.fulfill({contentType:'application/octet-stream',body:traces[+url.pathname[1]].bytes})
    return route.abort()
  })
  await page.goto(origin)
  const png=await page.evaluate(async art=>{
    async function font(name,data,weight){
      const face=new FontFace(name,'url(data:font/woff2;base64,'+data+')',{weight})
      await face.load()
      document.fonts.add(face)
    }
    const logo=new Image()
    logo.src='data:image/svg+xml;base64,'+art.logo
    await Promise.all([logo.decode(),font('Inter',art.font,'100 900'),font('Plex',art.plex,'500')])
    const canvas=document.createElement('canvas')
    const width=1440,height=1560,k=2
    canvas.width=width*k;canvas.height=height*k
    const g=canvas.getContext('2d')
    g.scale(k,k)
    const white='#f8f9fc',mint='#8df6cd',muted='#c4cddd',coral='#ffab91',dim='#9caabd',blue='#bdd3ff'
    const left=66,right=width-left
    g.fillStyle='#0b101a';g.fillRect(0,0,width,height)
    const text=(s,x,y,size,weight=580,ink=white,tracking=-.034,align='left',face='Inter')=>{
      g.font=weight+' '+size+'px '+face
      g.textAlign=align
      g.fillStyle=ink
      g.letterSpacing=size*tracking+'px'
      const w=g.measureText(s).width
      const start=x-(align==='right'?w:align==='center'?w/2:0)
      if(start<left-10||start+w>right+10)throw Error('Line overflow '+s)
      g.fillText(s,x,y)
      return w
    }
    const mono=(s,x,y,size,ink,align='left')=>text(s,x,y,size,500,ink,-.015,align,'Plex')
    const rule=(y,color='#323b4a')=>{g.fillStyle=color;g.fillRect(left,y,right-left,1.5)}
    g.drawImage(logo,left-4,40,47,47)
    text('Heuristic Learning',left+56,75,35,640)
    mono('MuJoCo  /  Camera study',right,74,28,muted,'right')
    text('Freeze the camera.',left-5,178,87,680,white,-.058)
    text(art.title,left-5,271,87,685,mint,-.058)
    text('For the cube, the controller requested just one image per trial.',left,333,36,470,muted,-.025)
    const pw=642,ph=390,top=425
    const stage=document.createElement('canvas')
    const p=replay.createPlayer(stage,{dark:true,output:[pw*k,ph*k]})
    // Both frames use exactly the same world-space camera and scale.
    const az=-.32,el=.555,fov=23,span=.619
    const target=[-.025,.045,.048],d=span*ph/pw*.5/Math.tan(fov*Math.PI/360)
    const eye=[target[0]+d*Math.sin(az)*Math.cos(el),target[1]-d*Math.cos(az)*Math.cos(el),target[2]+d*Math.sin(el)]
    for(const [i,meta] of art.pair.entries()){
      const h=await p.load('/'+i+'.r5z',meta.sha)
      p.setCamera({target,eye,fov})
      p.seekFrame(h.frames-1)
      if(p.frame!==h.frames-1)throw Error('Missing terminal pose')
      const x=i?right-pw:left
      text(i?'First frame repeated':'Fresh RGB each time',x,401,37,615,i?coral:mint)
      const labels=meta.pushes.join(', ')
      mono(meta.pushes.length+(meta.pushes.length===1?' push':' pushes')+' · '+labels,x+pw,399,26,muted,'right')
      g.save()
      g.beginPath();g.roundRect(x,top,pw,ph,16);g.clip()
      g.drawImage(stage,x,top,pw,ph)
      g.restore()
    }
    p.dispose()
    text('Final observer views of letter recovery. Same starting layout and first RGB image.',left,858,31,463,muted,-.02)
    const columns=[695,973,1249]
    text('Successful trials',left,933,34,588,muted)
    for(const [i,label] of ['Fresh RGB','Frozen RGB','Shifted RGB'].entries())
      text(label,columns[i],933,32,602,[mint,coral,blue][i],-.035,'center')
    rule(955,'#596474')
    for(const [i,r] of art.rows.entries()){
      const cy=1000+66*i
      text(r.title,left,cy,36,560)
      for(const [j,score] of r.passes.entries()){
        const x=columns[j]
        const label=String(score)
        mono(label,x-5,cy,42,score===0?coral:score===art.n&&j===1?mint:white,'right')
        mono('/'+art.n,x+3,cy,32,dim)
      }
      rule(cy+20)
    }
    const note=(s,y)=>text(s,left,y,31,463,muted,-.019)
    note('Frozen RGB repeats the first image. Each push requires a placement.',1342)
    note('Shifted RGB translates the image by 3 mm and rotates it by ±0.6°.',1386)
    note('MuJoCo follow-up  ·  Same 4,050-byte controller  ·  '+art.n*art.rows.length+' matched layouts',1462)
    note('One saved first frame per layout. Separate from the 50,000 main trials.',1506)
    return canvas.toDataURL('image/png').split(',')[1]
  },art)
  sharp.concurrency(1)
  const image=await sharp(Buffer.from(png,'base64')).resize(1440,1560).removeAlpha().png({compressionLevel:8}).toBuffer()
  mkdirSync(dirname(output),{recursive:true})
  writeFileSync(output,image)
  console.log('Camera study',image.length,'bytes')
}finally{await browser.close()}
