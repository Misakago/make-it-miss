/** The only network call in the app other than same-origin assets.
 * Invoked by a user action with user-entered settings. Keep these in memory only. */
import type { Policy } from '../contract'
import { parseModelPolicy, policyMessages, type PolicyRequest } from '../policy'
import { checkIntent } from './intent'

export interface Provider {
  endpoint: string
  key: string
  model: string
}

export function configure(endpoint: string, key: string, model: string):Provider {
  let url:URL
  try { url=new URL(endpoint.trim()) }
  catch { throw Error('Enter a complete HTTPS API base URL.') }
  if (url.protocol!=='https:' || url.username || url.password || url.search || url.hash) {
    throw Error('Use an HTTPS base URL without credentials, a query, or a fragment.')
  }
  const path=url.pathname.replace(/\/+$/,'')
  url.pathname=path.endsWith('/chat/completions') ? path : (path||'/v1')+'/chat/completions'
  if (!key.trim()||!model.trim()) throw Error('Enter the API key and model ID from your provider.')
  return {endpoint:url.href,key:key.trim(),model:model.trim()}
}

export async function requestPolicy(settings:Provider, input:PolicyRequest, signal:AbortSignal): Promise<Policy> {
  // No Cloudflare proxy. In particular, never follow a redirect to a different server.
  const {endpoint,key,model}=settings
  let response:Response
  try {
    response=await fetch(endpoint,{
      method:'POST',
      credentials:'omit',
      cache:'no-store',
      mode:'cors',
      referrerPolicy:'no-referrer',
      redirect:'error',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
      body:JSON.stringify({model,messages:policyMessages(input),stream:false}),
      signal,
    })
  } catch {
    if (signal.aborted) throw Error('The model request was cancelled or timed out.')
    throw Error('The provider could not be reached. Check that it allows browser requests (CORS).')
  }
  if (!response.ok) throw Error('Your provider returned HTTP '+response.status+'. Check the base URL, model and key.')
  const reader=response.body?.getReader()
  if (!reader) throw Error('Empty model response.')
  const dec=new TextDecoder()
  let content=''
  while (true) {
    const part=await reader.read().catch(()=>{
      if(signal.aborted) throw Error('The model request was cancelled or timed out.')
      throw Error('The provider closed the connection before the response was complete.')
    })
    if (part.done) break
    content+=dec.decode(part.value,{stream:true})
    if (content.length>524288) {
      await reader.cancel().catch(()=>{})
      throw Error('Model response too large.')
    }
  }
  let program
  try {
    program=JSON.parse(content+dec.decode()).choices[0].message.content
  } catch { throw Error('Expected a Chat Completions response.') }
  try {
    const policy=parseModelPolicy(program,input.previous,input.twin === true)
    checkIntent(policy,input)
    return policy
  }
  catch { throw Error('This model response failed the controller checks. Try a different task or model.') }
}
