import first from '../../five/registration.json'
import second from '../../five/next/registration.json'
import third from '../../five/frontier/registration.json'

// Select a single registered experiment before loading a scene. The selector
// never reads the task, an image or a score. It cannot switch during inference.
export const editions={
  1:{id:1,bytes:'4,050',plan:first.primary,tag:'five-prereg-1',folder:'/five/',examples:'/five/examples/',project:'/five'},
  2:{id:2,bytes:'4,405',plan:second.primary,tag:'five-prereg-2',folder:'/five/next/',examples:'/five/revised/',project:'/five/next'},
  3:{id:3,bytes:'4,740',plan:third.primary,tag:'five-prereg-3',folder:'/five/frontier/',examples:'/five/frontier/',project:'/five/frontier'}
} as const
export type Edition=keyof typeof editions
export const versions=[1,2,3] as const
export const firstTakes='/five/first/'
export const firstHref='/five/?v=3&take=1&mode=shifted'
export const reelHref=firstHref+'&task=cube&film=first'
export const editionFrom=(s:string|null):Edition=>versions.find(v=>String(v)===s)??1
export const fingerprint=(id:Edition)=>editions[id].plan.files['policy.py']
export function identify(hash:string):Edition{
  for(const id of versions)if(hash===fingerprint(id))return id
  throw Error('No registered source for this digest')
}
export function editionUrl(url:URL,id:Edition){
  if(id!==1)url.searchParams.set('v',String(id))
  else url.searchParams.delete('v')
  return url
}
