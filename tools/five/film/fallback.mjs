// node tools/five/film/fallback.mjs
// A fixed observer camera on the last recorded frame of each paired run.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {build} from 'vite'
import {firefox} from 'playwright'
import sharp from 'sharp'

const dir=fileURLToPath(new URL('.',import.meta.url))
const out=fileURLToPath(new URL('../../../.render/five-mix/',import.meta.url))
mkdirSync(out,{recursive:true})
const data=resolve(dir,'../../../public/five/examples')
const meta=JSON.parse(readFileSync(join(data,'manifest.json')))
const archive=['once','rescan']
const origin='http://127.0.0.1:41251'
const result=await build({root:dir,configFile:false,envFile:false,publicDir:false,logLevel:'error',
  build:{write:false,lib:{entry:resolve(dir,'../../../src/five/replay5/player.ts'),name:'replay5',formats:['iife']}}})
const bundle=result[0].output[0].code
const browser=await firefox.launch({headless:true,firefoxUserPrefs:{'webgl.force-enabled':true}})
const lens=[.339,1.11,-.075,.031,16]
sharp.concurrency(1)
try{
  const page=await browser.newPage({serviceWorkers:'block'})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url())
    if(url.origin!==origin)return route.abort()
    if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8><script src="/player.js"></script>'})
    if(url.pathname==='/player.js')return route.fulfill({contentType:'application/javascript',body:bundle})
    if(archive.some(id=>url.pathname==='/'+id+'.r5z'))
      return route.fulfill({contentType:'application/octet-stream',path:join(data,url.pathname.slice(1))})
    return route.abort()
  })
  await page.goto(origin)
  await page.evaluate(size=>{
    window.p=replay5.createPlayer(document.createElement('canvas'),{dark:false,output:size})
  },[1920,1200])
  for(const id of archive){
    const info=await page.evaluate(async([name,sha])=>{
      const h=await p.load('/'+name+'.r5z',sha)
      p.seekFrame(h.frames-1)
      return {index:p.frame,t:p.currentTime,digest:h.frames_sha256}
    },[id,meta[id].sha256])
    assert.equal(info.index,meta[id].frames-1)
    assert(Math.abs(info.t-meta[id].duration)<1e-9)
    assert.equal(info.digest,meta[id].frames_sha256)
    const png=await page.evaluate(([width,elev,y,z,fov])=>{
      const distance=width/1.6*.5/Math.tan(fov*Math.PI/360)
      const eye=[0,y-distance*Math.cos(elev),z+distance*Math.sin(elev)]
      return p.capture(p.duration,{eye,target:[0,y,z],fov}).split(',')[1]
    },lens)
    const still=await sharp(Buffer.from(png,'base64')).resize(800,500)
      .jpeg({quality:92,mozjpeg:true,chromaSubsampling:'4:4:4'}).toBuffer()
    assert(still.length<90000)
    writeFileSync(join(out,'fallback-'+id+'.jpg'),still)
    console.log(id,info.index,info.t.toFixed(2)+'s',still.length+' bytes')
  }
  await page.evaluate(()=>p.dispose())
  assert.deepEqual(errors,[])
}finally{await browser.close()}
