// node tools/five/film/cover.mjs [output.jpg]
// The card and the film share a recorded MuJoCo run and the same renderer.
// A wider observer camera leaves the left of the frame open for type.
import {readFileSync,mkdirSync,statSync,writeFileSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {build} from 'vite'
import {firefox,chromium} from 'playwright'
import sharp from 'sharp'

const root=fileURLToPath(new URL('../../../',import.meta.url))
const out=resolve(root,process.argv[2]??'.render/five-mix/cover.jpg')
const get=file=>readFileSync(join(root,file))
const take='public/five/examples/cube-standard.r5z'
const meta=JSON.parse(get('public/five/examples/manifest.json'))['cube-standard']
assert.equal(statSync(join(root,'five/policy.py')).size,4050)
const art={
  font:get('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2').toString('base64'),
  logo:Buffer.from(get('public/favicon.svg').toString().replace('<svg ','<svg width="40" height="40" ')
    .replace('#1646ec','#f4f6fb')).toString('base64'),
  sha:meta.sha256,
}
const modules=await build({root,configFile:false,envFile:false,publicDir:false,logLevel:'error',
  build:{write:false,lib:{entry:join(root,'src/five/replay5/player.ts'),name:'replay',formats:['iife']}}})
const origin='http://127.0.0.1:41252'
const channel=process.env.STAGE_BROWSER||'firefox'
const browser=channel==='firefox'
  ?await firefox.launch({headless:true,firefoxUserPrefs:{'webgl.force-enabled':true}})
  :await chromium.launch({headless:true,channel})
try{
  const page=await browser.newPage({serviceWorkers:'block'})
  // Serve the entire page from project files, with no running server.
  await page.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin!==origin)return route.abort()
    if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8><script src="/player.js"></script>'})
    if(url.pathname==='/player.js')return route.fulfill({contentType:'application/javascript',body:modules[0].output[0].code})
    if(url.pathname==='/cube.r5z')return route.fulfill({contentType:'application/octet-stream',path:join(root,take)})
    return route.abort()
  })
  await page.goto(origin)
  const png=await page.evaluate(async art=>{
    const font=new FontFace('Inter','url(data:font/woff2;base64,'+art.font+')',{weight:'100 900'})
    const logo=new Image()
    logo.src='data:image/svg+xml;base64,'+art.logo
    await Promise.all([logo.decode(),font.load()])
    document.fonts.add(font)
    const w=1200,h=630,k=2
    const stage=document.createElement('canvas')
    const p=replay.createPlayer(stage,{dark:true,output:[w*k,h*k]})
    await p.load('/cube.r5z',art.sha)
    const time=2.23,az=.94,el=.355,fov=23,span=.127
    const [x,y]=p.point('cube',[0,0,0],time)
    const d=span*.5/Math.tan(fov*Math.PI/360)
    const shift=(895-w*.5)*span/h
    const target=[x-shift*Math.cos(az),y-shift*Math.sin(az),.032]
    const eye=[target[0]+d*Math.sin(az)*Math.cos(el),target[1]-d*Math.cos(az)*Math.cos(el),target[2]+d*Math.sin(el)]
    p.setCamera({target,eye,fov})
    p.seek(time)
    if(p.frame!==223)throw Error('Unexpected cube sample')
    const canvas=document.createElement('canvas')
    canvas.width=w*k;canvas.height=h*k
    const g=canvas.getContext('2d')
    g.scale(k,k)
    g.drawImage(stage,0,0,w,h)
    p.dispose()
    const shade=g.createLinearGradient(0,0,764,0)
    for(const [t,a] of [[0,.95],[.5,.89],[.77,.7],[1,0]])shade.addColorStop(t,'rgba(8,13,23,'+a+')')
    g.fillStyle=shade;g.fillRect(0,0,w,h)
    const text=(s,x,y,size,weight,tracking,color='#f9fafc')=>{
      g.fillStyle=color
      g.font=weight+' '+size+'px Inter'
      g.letterSpacing=(tracking*size)+'px'
      if(g.measureText(s).width+x>638)throw Error('Title overlaps gripper')
      g.fillText(s,x,y)
    }
    g.drawImage(logo,66,65,43,43)
    text('Heuristic Learning',120,96,31,626,-.035)
    text('Five tasks.',65,279,94,675,-.055)
    text('4,050 bytes.',63,381,92,680,-.061,'#8ff8cf')
    text('RGB only.',66,483,94,675,-.055)
    return canvas.toDataURL('image/png').split(',')[1]
  },art)
  sharp.concurrency(1)
  const image=sharp(Buffer.from(png,'base64')).resize(1200,630)
  let jpg
  for(const quality of [93,90,87,84]){
    jpg=await image.clone().jpeg({quality,mozjpeg:true,chromaSubsampling:'4:4:4'}).toBuffer()
    if(jpg.length<150000)break
  }
  assert(jpg.length<150000)
  mkdirSync(dirname(out),{recursive:true})
  writeFileSync(out,jpg)
  console.log('Cover saved',out,jpg.length,'bytes')
}finally{await browser.close()}
