// Local sensor host. No episode data other than MJCF geometry, pose and light.
// The WebGL renderer is instantiated in an offline page with no application.
import {buildSync} from 'esbuild'
import {createInterface} from 'node:readline'

const web=process.argv[2]==='webgl'
const api=web?'Sensor':'CpuSensor'
const renderer=web?'sensor':'cpu'
const code=buildSync({stdin:{resolveDir:process.cwd(),contents:`
  import {${api}} from './src/five/live/${renderer}.ts'
  let sensor,state
  const canvas=${web?'new OffscreenCanvas(1,1)':'undefined'}
  globalThis.drawObservation=({m,d,geoms})=>{
    if(m){
      sensor?.dispose()
      m.vis.delete=()=>{}
      m.vis.headlight.delete=()=>{}
      state=d
      sensor=new ${api}(m,d,{geoms},0,canvas)
    }else Object.assign(state,d)
    return sensor.read()
  }
`},bundle:true,write:false,legalComments:'none',format:'iife',platform:'browser'}).outputFiles[0].text
let browser,page,version=process.version
try{
  if(web){
    const {chromium}=await import('playwright')
    browser=await chromium.launch({headless:true,channel:'chrome',args:[
      '--disable-background-networking','--disable-default-apps','--disable-sync',
      '--host-resolver-rules=MAP * ~NOTFOUND','--no-first-run','--disable-component-update',
      '--disable-domain-reliability','--no-pings','--disable-breakpad']})
    version=browser.version()
    const ctx=await browser.newContext({offline:true,serviceWorkers:'block'})
    await ctx.route('**/*',r=>r.abort())
    page=await ctx.newPage()
    await page.addScriptTag({content:code})
  }else await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))
  process.stdout.write(version+'\n')
  for await(const line of createInterface({input:process.stdin,crlfDelay:Infinity})){
    const packet=JSON.parse(line)
    const pix=web?Buffer.from(await page.evaluate(arg=>{
      const image=globalThis.drawObservation(arg)
      let str=''
      for(let k=0;k<image.length;k+=16384)str+=String.fromCharCode(...image.subarray(k,k+16384))
      return btoa(str)
    },packet),'base64'):globalThis.drawObservation(packet)
    if(pix.length!==1040*768*3)throw Error('Unexpected sensor size')
    if(!process.stdout.write(pix))await new Promise(r=>process.stdout.once('drain',r))
  }
}finally{await browser?.close()}
