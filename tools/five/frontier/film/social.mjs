// Derive the two Open Graph cards from the silent films' unlabelled plates.
// Run node tools/five/frontier/film/social.mjs after rendering both stages.
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {firefox} from 'playwright'

const root=fileURLToPath(new URL('../../../../',import.meta.url))
const read=path=>readFileSync(join(root,path))
const json=path=>JSON.parse(read(path))
const sha=data=>createHash('sha256').update(data).digest('hex')
sharp.concurrency(1)
sharp.cache(false)
const dots=json('.render/frontier-film/measurement.json')
const study=read('five/analysis/cue/evidence/summary.json')
assert.equal(sha(study),dots.study.summary_sha256)
const {overall}=JSON.parse(study)
assert.deepEqual([overall.n,overall.native.success,overall.shell.success],[128,128,0])
assert(dots.row.ok&&dots.shapes.length===2)
assert.equal(dots.study.native,overall.native.success)
assert.equal(dots.study.shell,overall.shell.success)
const comparison=json('public/five/repair/comparison.json')
const primary=read('five/evidence/primary/summary.json')
assert.equal(sha(primary),comparison.summary_sha256)
const {cells,episodes}=JSON.parse(primary)
assert.equal(episodes,50000)
assert.equal(Object.values(cells).reduce((t,c)=>t+c.success,0),episodes-1)
assert.equal(comparison.vision.before.glyph,'J')
assert(!comparison.before.result.ok&&comparison.after.result.ok)

const assets={
  inter:read('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2').toString('base64'),
  plex:read('node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2').toString('base64'),
  mark:Buffer.from(read('public/favicon.svg').toString().replace('<svg ','<svg width="48" height="48" ')
    .replace('#1646ec','#edf4fc')).toString('base64'),
}

function plate(kind,f){
  const key=kind==='frontier'?'frontier-film':'repair'
  const stem='.render/'+key+'/plates/'+f
  const meta=json(stem+'.json')
  const data=read(stem+'.png')
  assert.equal(meta.f,f)
  assert.equal(sha(data),meta.image_sha256)
  if(kind==='frontier'){
    assert.equal(meta.sha256,dots.native.sha256)
    assert.equal(meta.sample,0)
  }else{
    assert.equal(meta.sha256,comparison.before.sha256)
    for(const pad of ['E arm0_0pad','P arm0_1pad'])
      assert(comparison.before.contacts[pad].some(([a,b])=>a<=meta.sample/100&&b>=meta.sample/100))
  }
  return {port:meta.port,image:data.toString('base64')}
}

async function draw({kind,image,port,inter,plex,mark}){
  const font=async(name,data,weight)=>{
    const f=new FontFace(name,'url(data:font/woff2;base64,'+data+')',{weight})
    await f.load()
    document.fonts.add(f)
  }
  const rgb=async(data,type)=>{
    const img=new Image()
    img.src='data:image/'+type+';base64,'+data
    await img.decode()
    return img
  }
  const [scene,logo]=await Promise.all([rgb(image,'png'),rgb(mark,'svg+xml'),
    font('Inter',inter,'100 900'),font('Plex',plex,'500')])
  const canvas=document.createElement('canvas')
  const g=canvas.getContext('2d')
  canvas.width=2400;canvas.height=1260
  g.scale(2,2)
  const white='#f8fafd',mint='#8df9cf',coral='#ff9878',muted='#c5cfdd'
  const buds=kind==='frontier'
  const [x,y,w]=buds?[519,-58,775]:[541,-3,685]
  g.fillStyle='#090f19'
  g.fillRect(0,0,1200,630)
  g.drawImage(scene,x,y,w,w)
  function shade(x0,y0,x1,y1,stops){
    const a=g.createLinearGradient(x0,y0,x1,y1)
    for(const [t,v] of stops)a.addColorStop(t,'rgba(9,15,25,'+v+')')
    g.fillStyle=a;g.fillRect(0,0,1200,630)
  }
  shade(x,0,x+220,0,[[0,1],[.18,.89],[.55,.43],[1,0]])
  shade(0,630,0,426,[[0,.56],[1,0]])
  const text=(str,x,y,px,weight,color=white,tracking=-.047,family='Inter')=>{
    g.fillStyle=color
    g.font=weight+' '+px+'px '+family
    g.letterSpacing=(tracking*px)+'px'
    const w=g.measureText(str).width
    if(x+w>665)throw Error('Caption intersects image: '+str+' at '+(x+w))
    g.fillText(str,x,y)
    return w
  }
  g.drawImage(logo,59,52,47,47)
  text('Heuristic Learning',116,88,33,645,white,-.035)
  if(buds){
    const cx=x+w*port[0],cy=y+w*port[1]
    for(let j=0;j<4;j++){
      const a=j*Math.PI/2+.13
      g.strokeStyle='#eb4e29';g.lineWidth=5
      g.beginPath();g.arc(cx,cy,69,a-.36,a+.36);g.stroke()
    }
    const number=(n,x,t)=>{
      const end=x+text(n,x,288,125,690,t,-.061)
      return end+text('/128',end+10,285,49,549,muted,-.062)+10
    }
    const u=number('128',58,mint)+20
    g.strokeStyle=white;g.lineWidth=7;g.lineJoin='round'
    g.beginPath();g.moveTo(u,246);g.lineTo(u+65,246)
    g.moveTo(u+41,222);g.lineTo(u+65,246);g.lineTo(u+41,270);g.stroke()
    number('0',u+91,coral)
    text('Two dots turned white.',62,387,53,642)
    text('Codex switched to outlines.',63,452,44,535,muted,-.036)
  }else{
    const u=57+text('E + P =',57,289,124,692,white,-.052)
    text('J?',u+20,289,124,692,coral,-.064)
    text('One miss in 50,000.',62,387,54,642)
    text('Codex rewrote the rule.',63,452,44,535,muted,-.036)
  }
  text('MuJoCo simulation',65,561,27,500,muted,0,'Plex')
  return canvas.toDataURL().split(',')[1]
}

const browser=await firefox.launch({headless:true,firefoxUserPrefs:{'webgl.disabled':true,'dom.ipc.processCount':1}})
try{
  const page=await browser.newPage({viewport:{width:1200,height:630},serviceWorkers:'block'})
  await page.route('**/*',route=>route.abort())
  for(const [kind,f] of [['frontier',3],['repair',35]]){
    const data=await page.evaluate(draw,{...assets,...plate(kind,f),kind})
    const jpg=await sharp(Buffer.from(data,'base64')).resize(1200,630)
      .jpeg({quality:93,chromaSubsampling:'4:4:4',mozjpeg:true}).toBuffer()
    const {width,height}=await sharp(jpg).metadata()
    assert(width===1200&&height===630&&jpg.length<150000)
    const file='public/five/'+kind+'/social.jpg'
    writeFileSync(join(root,file),jpg)
    console.log(file,jpg.length,sha(jpg))
  }
}finally{await browser.close()}
