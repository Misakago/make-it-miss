// node tools/five/frontier/film/stage.mjs [--preview]
// Optional inclusive --from=<frame> --to=<frame> for local camera iteration.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {firefox} from 'playwright'
import {build} from 'vite'
import sharp from 'sharp'

const root=fileURLToPath(new URL('../../../../',import.meta.url))
const here=fileURLToPath(new URL('.',import.meta.url))
const out=join(root,'.render/frontier-film')
const meta=JSON.parse(readFileSync(join(out,'measurement.json')))
const preview=process.argv.includes('--preview')
const get=(arg,d)=>Number(process.argv.find(a=>a.startsWith('--'+arg+'='))?.split('=')[1]??d)
const from=get('from',0),to=get('to',359)
const edge=preview?456:1440
const shots=join(out,preview?'draft':'plates')
const base='http://127.0.0.1:43267'
const picks=[0,12,23,24,47,
  168,175,178,180,183,186,189,192,195,198,202,205,210,212,215,
  216,222,226,228,232,236,240,244,247,250,253,256,259,262,264,267,269,271,273,275,
  276,282,288,294,296,298,300,302,306,311,312,320,330,340,359]
const take=f=>f<24?'native':f<48||f>=168?'shell':null
const sequence=Array.from({length:360},(_,i)=>i).filter(f=>f>=from&&f<=to&&take(f)&&(!preview||picks.includes(f)))
assert(sequence.length)
mkdirSync(shots,{recursive:true})
const bundle=await build({root:here,configFile:false,envFile:false,publicDir:false,logLevel:'error',
  build:{write:false,lib:{entry:join(here,'stage.ts'),name:'cine',formats:['iife']}}})
sharp.concurrency(1)
sharp.cache(false)
const browser=await firefox.launch({headless:true,firefoxUserPrefs:{'webgl.force-enabled':true}})
const grid=[]
try{
  const page=await browser.newPage({viewport:{width:edge,height:edge},serviceWorkers:'block'})
  await page.route('**/*',route=>{
    const {origin,pathname}=new URL(route.request().url())
    if(origin!==base)return route.abort()
    if(pathname==='/')return route.fulfill({body:'<!doctype html><meta charset=utf-8><script src="/bundle.js"></script>',contentType:'text/html'})
    if(pathname==='/bundle.js')return route.fulfill({body:bundle[0].output[0].code,contentType:'text/javascript'})
    if(['/native.r5z','/shell.r5z'].includes(pathname))
      return route.fulfill({path:join(out,pathname.slice(1)),contentType:'application/octet-stream'})
    return route.abort()
  })
  const errors=[]
  page.on('pageerror',error=>{errors.push(error);console.error(error)})
  await page.goto(base+'/?size='+edge)
  let last
  const start=Date.now()
  for(const [i,f] of sequence.entries()){
    const source=take(f),clip=meta[source==='native'?'native':'replay']
    if(last!==source){
      const h=await page.evaluate(([s,sha])=>window.openRecording(s,sha),[source,clip.sha256])
      assert.equal(h.frames,clip.frames)
      assert.equal(h.sha,clip.frames_sha256)
      last=source
    }
    const {data,...frame}=await page.evaluate(f=>window.render(f),f)
    if(errors.length)throw errors[0]
    const png=Buffer.from(data.split(',')[1],'base64')
    assert.equal(png.readUInt32BE(16),edge)
    assert.equal(png.readUInt32BE(20),edge)
    const prefix=join(shots,String(f))
    writeFileSync(prefix+'.png',png)
    writeFileSync(prefix+'.json',JSON.stringify({...frame,source,sha256:clip.sha256,
      image_sha256:createHash('sha256').update(png).digest('hex')}))
    if(picks.includes(f)){
      const x=grid.length/2%5*252,y=Math.floor(grid.length/10)*278
      const input=await sharp(png).resize(250,250).png().toBuffer()
      grid.push({input,left:x,top:y},{input:Buffer.from('<svg width="250" height="27" xmlns="http://www.w3.org/2000/svg">'+
        '<text x="6" y="19" font-size="16" fill="white" font-family="Arial">f'+f+'  /  '+(f/30).toFixed(2)+'s   /  '+(frame.sample/100).toFixed(2)+'s</text></svg>'),left:x,top:y+250})
    }
    if(i%24===0||i+1===sequence.length)console.log(i+1,'/',sequence.length,'elapsed',Math.round((Date.now()-start)*.001),'s')
  }
  if(grid.length)await sharp({create:{width:1260,height:278*Math.ceil(grid.length/10),channels:3,background:'#0c121b'}})
    .composite(grid).jpeg({quality:92}).toFile(join(out,preview?'draft.jpg':from||to<359?'subset.jpg':'plates.jpg'))
}finally{await browser.close()}
