/** Signed zeros in a rounded angle or motor target survive both JS and Python.
 * JSON.stringify would print 0 and Python parses an integer -0 as +0. */
export function traceJSON(value:unknown,indent=''):string{
  if(typeof value==='number'){
    if(!Number.isFinite(value))throw Error('Non-finite trace value')
    return Object.is(value,-0)?'-0.0':String(value)
  }
  if(value===null||typeof value==='string'||typeof value==='boolean')return JSON.stringify(value)
  if(typeof value!=='object')throw Error('Invalid trace field')
  const child=indent+'  ',array=Array.isArray(value)
  const pieces=array
    ?Array.from(value,item=>traceJSON(item,child))
    :Object.entries(value).filter(([,v])=>v!==undefined)
      .map(([key,v])=>JSON.stringify(key)+': '+traceJSON(v,child))
  const body=pieces.length?'\n'+child+pieces.join(',\n'+child)+'\n'+indent:''
  return array?'['+body+']':'{'+body+'}'
}
