// Preserve licenses for libraries embedded in the static site.
import {readFileSync,writeFileSync} from 'node:fs'
const apache=readFileSync('LICENSE','utf8')
const intro=readFileSync('NOTICE','utf8')
const catalog=new Map()
const entries=['three','fflate','@material/web','@material-symbols/svg-400','@mujoco/mujoco','lit','lit-html','lit-element','@lit/context','@lit/reactive-element','tslib','@fontsource-variable/inter','@fontsource/ibm-plex-mono']
for(const entry of entries) {
  const dir='node_modules/'+entry+'/'
  const pkg=JSON.parse(readFileSync(dir+'package.json','utf8'))
  const license=pkg.license==='Apache-2.0'?apache:readFileSync(dir+(entry==='tslib'?'LICENSE.txt':'LICENSE'),'utf8')
  const head=entry+' '+pkg.version
  catalog.set(license,[...(catalog.get(license)??[]),head])
}
writeFileSync('public/notices.txt',intro+'\n'+Array.from(catalog.entries()).map(([body,names])=>names.join('\n')+'\n\n'+body.trim().replace(/[ \t]+$/gm,'')+'\n').join('\n\n'))
