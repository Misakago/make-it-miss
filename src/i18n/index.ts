/** Small synchronous catalog. Nothing here performs a request. */
import { physics } from './physics'
import { dialogs } from './dialogs'
import { lab } from './lab'
import { records } from './records'

export const languages={
  en:'English', 'zh-CN':'简体中文', 'zh-TW':'繁體中文', ja:'日本語', ko:'한국어',
} as const
export type Locale=keyof typeof languages
export type Catalog=Record<string,[string,string,string,string]>
const choice=Object.keys(languages) as Locale[]
const preference='make-it-miss.language'
function prefer(input:string):Locale|undefined{
  const normalized=input.toLowerCase().replaceAll('_','-')
  if(normalized==='zh'||normalized.startsWith('zh-')) return /hant|tw|hk|mo/.test(normalized)?'zh-TW':'zh-CN'
  const primary=normalized.split('-')[0]
  if(primary==='en'||primary==='ja'||primary==='ko')return primary
}
export function bestLocale(list:readonly string[]):Locale{
  for(const key of list){
    const language=prefer(key)
    if (language)return language
  }
  return 'en'
}
function detect():Locale{
  if(typeof document==='undefined')return 'en'
  const requested=new URLSearchParams(location.search).get('lang')
  if(requested&&prefer(requested))return prefer(requested)!
  try {
    const stored=localStorage.getItem(preference)
    if(stored&&choice.includes(stored as Locale))return stored as Locale
  } catch { /* Private browsing may disable preference storage. */ }
  return bestLocale(navigator.languages?.length ? navigator.languages:[navigator.language])
}
let current=detect()
export const lang=()=>current
export function setLanguage(next:Locale){
  if(!choice.includes(next))return
  current=next
  if(typeof document!=='undefined'){
    document.documentElement.lang=next
    try {localStorage.setItem(preference,next)} catch { /* Session-only. */ }
    const url=new URL(location.href)
    if(url.searchParams.has('lang')){
      url.searchParams.set('lang',next)
      window.history.replaceState(null,'',url)
    }
  }
}
export const catalog:Catalog={...physics,...dialogs,...lab,...records}
const numerical=Object.keys(physics).filter(key=>key.includes('{v1}')).map(key=>{
  const pattern=key.split(/\{v\d\}/g).map(piece=>piece.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('(-?[0-9.]+)')
  return {key,re:new RegExp('^'+pattern+'$')}
})
type Args=Record<string,number|string>
export function translate(locale:Locale, source:string,args?:Args):string{
  if(!source)return ''
  const i=choice.indexOf(locale)-1
  let template=source
  if(i>=0){
    if(Object.hasOwn(catalog,source)) template=catalog[source][i]
    else if(/\d/.test(source))for(const {key,re} of numerical){
      const match=source.match(re)
      if(match){
        template=catalog[key][i]
        args=Object.fromEntries(match.slice(1).map((value,index)=>['v'+(index+1),value]))
        break
      }
    }
  }
  return args?template.replace(/\{(\w+)\}/g,(all,key)=>Object.hasOwn(args,key)?String(args[key]):all):template
}
export const t=(source:string,args?:Args)=>translate(current,source,args)
if(typeof document!=='undefined')document.documentElement.lang=current
