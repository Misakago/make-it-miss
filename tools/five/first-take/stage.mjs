// node tools/five/first-take/stage.mjs (--dev | --evidence=PATH) [--preview]
// Optional inclusive --from=<frame> --to=<frame> for local camera iteration.
import {writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {here,out,inputs,option,flag,sources,id,picks,sha,memory,low,dev} from './source.mjs'
import assert from 'node:assert/strict'
import {firefox} from 'playwright'
import {build} from 'vite'
import sharp from 'sharp'

const {clips}=await sources()
const preview=flag('preview')
const from=+(option('from')??0),to=+(option('to')??413)
const edge=preview?432:dev?864:1296
const shots=join(out,preview?'draft':'plates')
const base='http://127.0.0.1:43108'
const sequence=Array.from({length:414},(_,i)=>i)
  .filter(f=>f>=from&&f<=to&&!clips[id(f)].missing&&(!preview||picks.includes(f)))
assert(sequence.length)
mkdirSync(shots,{recursive:true})
const bundle=await build({root:here,configFile:false,envFile:false,publicDir:false,logLevel:'error',
  build:{write:false,lib:{entry:join(here,'stage.ts'),name:'cine',formats:['iife']}}})
const grid=[]
const start=Date.now()
let i=0
async function batch(){
  const first=i
  const browser=await firefox.launch({headless:true,firefoxUserPrefs:{
    'webgl.force-enabled':true,'dom.ipc.processCount':1}})
  try{
    const page=await browser.newPage({viewport:{width:edge,height:edge},serviceWorkers:'block'})
    await page.route('**/*',route=>{
      const {origin,pathname}=new URL(route.request().url())
      if(origin!==base)return route.abort()
      if(pathname==='/')return route.fulfill({body:'<!doctype html><meta charset=utf-8><script src="/bundle.js"></script>',contentType:'text/html'})
      if(pathname==='/bundle.js')return route.fulfill({body:bundle[0].output[0].code,contentType:'text/javascript'})
      if(clips.some(c=>!c.missing&&pathname==='/'+c.file))
        return route.fulfill({path:join(inputs,pathname.slice(1)),contentType:'application/octet-stream'})
      return route.abort()
    })
    const errors=[]
    page.on('pageerror',error=>{errors.push(error);console.error(error)})
    await page.goto(base+'/?size='+edge)
    let last
    for(;i<sequence.length;i++){
      if(i>first&&i%12===0&&low(1.14))return
      const f=sequence[i],clip=clips[id(f)],source=clip.file
      if(last!==source){
        const h=await page.evaluate(([s,sha])=>window.openRecording(s,sha),[source,clip.sha256])
        assert.equal(h.frames,clip.frames)
        assert.equal(h.hash,clip.frames_sha256)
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
        image_sha256:sha(png)}))
      if(picks.includes(f)){
        const x=grid.length/2%5*252,y=Math.floor(grid.length/10)*278
        const input=await sharp(png).resize(250,250).png().toBuffer()
        grid.push({input,left:x,top:y},{input:Buffer.from('<svg width="250" height="27" xmlns="http://www.w3.org/2000/svg">'+
          '<text x="6" y="19" font-size="16" fill="white" font-family="Arial">f'+f+'  /  '+(f/30).toFixed(2)+'s   /  '+(frame.sample/100).toFixed(2)+'s</text></svg>'),left:x,top:y+250})
      }
      if(i%24===0||i+1===sequence.length)console.log(i+1,'/',sequence.length,'elapsed',Math.round((Date.now()-start)*.001),'s')
    }
  }finally{await browser.close()}
}
while(i<sequence.length){
  await memory()
  await batch()
}
if(grid.length)await sharp({create:{width:1260,height:278*Math.ceil(grid.length/10),channels:3,background:'#0c121b'}})
    .composite(grid).jpeg({quality:92}).toFile(join(out,preview?'draft.jpg':from||to<413?'subset.jpg':'plates.jpg'))
