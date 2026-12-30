export async function setup(assets){
  const canvas=(n=1080,h=n)=>{
    const c=document.createElement('canvas')
    c.width=n;c.height=h
    return c
  }
  const c=canvas(),g=c.getContext('2d')
  const load=async(data,type='png')=>{
    const image=new Image()
    image.src='data:image/'+type+';base64,'+data
    await image.decode()
    return image
  }
  const font=async(name,data,weight)=>{
    const face=new FontFace(name,'url(data:font/woff2;base64,'+data+')',{weight})
    await face.load()
    document.fonts.add(face)
  }
  const [mark]=await Promise.all([load(assets.mark,'svg+xml'),
    font('Inter',assets.inter,'100 900'),font('Plex',assets.plex,'500')])
  const {clips,dev,ledger,bytes}=assets
  const white='#f7f9fd',muted='#c1cddb',mint='#8efacc',coral='#ff9878',ink='#0a101b'
  const edge=63
  function measure(s,size,weight,track,family='Inter'){
    g.font=weight+' '+size+'px '+family
    g.letterSpacing=track*size+'px'
    return g.measureText(s).width
  }
  function text(s,x,y,size,weight=650,color=white,track=-.05,align='left',family='Inter'){
    g.fillStyle=color
    g.textAlign=align
    const w=measure(s,size,weight,track,family)
    if((align==='left'&&w+x>1037)||(align==='right'&&x-w<44)||(align==='center'&&(x-w/2<40||x+w/2>1040)))throw Error('Caption overflow '+s+': '+w)
    g.fillText(s,x,y)
    return w
  }
  const mono=(s,x,y,size=28,col=muted,align='left')=>text(s,x,y,size,500,col,0,align,'Plex')
  function fill(x,y,w,h,color){
    g.fillStyle=color
    g.fillRect(x,y,w,h)
  }
  function fade(y1,y2,alpha){
    const a=g.createLinearGradient(0,y1,0,y2)
    a.addColorStop(0,'rgba(6,10,19,'+alpha+')')
    a.addColorStop(1,'rgba(6,10,19,0)')
    fill(0,Math.min(y1,y2),1080,Math.abs(y1-y2),a)
  }
  const task=['Cube','Pens','Earbuds','Letters','Shoves']
  const num=n=>n.toLocaleString('en-US')
  function brand(tag){
    g.drawImage(mark,edge-4,49,48,48)
    text('Heuristic Learning',edge+53,86,34,633,white,-.037)
    mono(tag,1080-edge,85,30,muted,'right')
  }
  function caption(a,b='',accent=mint,size=88){
    const y=926,x=edge-3
    const w=text(a,x,y,size,670,white,-.056)
    if(b)text(b,x+18+w,y,size,684,accent,-.056)
  }
  function main(f,index,count){
    const clip=clips[index]
    if(clip.missing)fill(0,0,1080,1080,ink)
    fade(0,219,.95)
    fade(1080,678,.96);fade(1080,834,.74)
    brand('0'+(index+1)+' / 05   '+task[index])
    if(clip.missing){
      text('No replay file.',edge-4,528,94,669,coral,-.052)
      text('This slot stays open.',edge,613,52,568,muted,-.035)
      caption('Missing input.')
    }else if(!clip.ok){
      text('Trial failed.',edge-4,910,88,665,coral,-.055)
    }else if(index===0)caption('Five tasks.','First take.',mint,88)
    else if(index===1)caption('One','RGB policy.',mint,92)
    else if(index===2)caption(num(bytes),'bytes.',mint,99)
    else if(index===3)caption('No','task ID.',mint,94)
    else if(f<336)caption('Two','shoves.',coral,94)
    else if(f<378)caption('Look','again.',mint,94)
    else caption('Back in place.')
    const who=dev?'DEVELOPMENT   /   MuJoCo':'MuJoCo   /   First shifted trial'
    mono(who,edge,997,30,muted)
    if(!clip.missing){
      const suffix=count===1?' frame':' frames'
      mono(count+' RGB'+suffix,1080-edge,997,30,count?white:muted,'right')
    }
  }
  function closing(){
    fill(0,0,1080,1080,ink)
    brand(dev?'Development':'MuJoCo')
    text('One RGB policy.',edge-5,284,105,669,white,-.061)
    text(num(bytes)+' bytes.',edge-4,395,105,668,mint,-.059)
    fill(edge,500,954,2,'#334359')
    if(dev){
      text('Rehearsal only.',edge-3,717,92,668,white,-.054)
      text('No study scores.',edge,821,57,559,muted,-.036)
      return
    }
    if(ledger.passed===ledger.episodes){
      text(num(ledger.minimum)+' passes in each of '+Object.keys(ledger.scores).length+' groups.',edge,616,56,580,white,-.038)
      mono('TRIALS PASSED',edge,744,34,muted)
      const a=num(ledger.passed),b='/ '+num(ledger.episodes)
      const scale=929/(measure(a,154,692,-.066)+measure(b,120,556,-.060))
      const x=edge-5+text(a,edge-5,922,154*scale,692,mint,-.066)
      text(b,x+25,920,120*scale,556,white,-.060)
      return
    }
    text(num(ledger.episodes)+' trials across 10 groups.',edge,616,56,580,white,-.038)
    mono('LOWEST PASS COUNT',edge,744,34,muted)
    const x=edge-5+text(num(ledger.minimum),edge-5,936,166,692,mint,-.066)
    text('/ 5,000',x+30,933,126,556,white,-.060)
  }
  window.title=([f,index,count])=>{
    g.clearRect(0,0,1080,1080)
    if(f<414)main(f,index,count)
    else closing()
    return c.toDataURL().split(',')[1]
  }
}
