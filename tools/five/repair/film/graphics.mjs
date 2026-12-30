// Runs in an offline page. Measurements and the two control targets are
// in source-pixel coordinates. All crops, labels and strokes are editorial.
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
  const [mark,rgb,mask]=await Promise.all([load(assets.mark,'svg+xml'),load(assets.image),load(assets.mask),
    font('Inter',assets.inter,'100 900'),font('Plex',assets.plex,'500')])
  const {before,after}=assets.vision
  const white='#f7f9fd',muted='#c1cddb',mint='#8efacc',coral='#ff9878',ink='#0a101b'
  const edge=63
  const clamp=x=>Math.min(1,Math.max(0,x))
  const ease=(f,start,end)=>{const t=clamp((f-start)/(end-start));return t*t*(3-2*t)}
  const pop=(f,start,n=6)=>1-Math.pow(1-clamp((f-start)/n),3)
  const mix=(a,b,u)=>a+(b-a)*u
  function text(s,x,y,size,weight=650,color=white,track=-.05,align='left',family='Inter'){
    g.fillStyle=color
    g.font=weight+' '+size+'px '+family
    g.letterSpacing=track*size+'px'
    g.textAlign=align
    const w=g.measureText(s).width
    if((align==='left'&&w+x>1037)||(align==='right'&&x-w<44))throw Error('Caption overflow '+s+': '+w)
    g.fillText(s,x,y)
    return w
  }
  const mono=(s,x,y,size=28,col=muted,align='left')=>text(s,x,y,size,500,col,0,align,'Plex')
  const line=(points,width,color,close=false)=>{
    g.strokeStyle=color
    g.lineWidth=width
    g.beginPath()
    points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y))
    if(close)g.closePath()
    g.stroke()
  }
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
  const matte=canvas(1040,768),cutout=canvas(1040,768)
  // Turn the byte-valued OpenCV mask into opacity so that P's hole and the
  // two-pixel E/P contact survive. No dilation, erosion or interpolation.
  const a=matte.getContext('2d')
  a.drawImage(mask,0,0)
  const raster=a.getImageData(0,0,1040,768)
  for(let i=0;i<raster.data.length;i+=4)raster.data[i+3]=raster.data[i]
  a.putImageData(raster,0,0)
  const b=cutout.getContext('2d')
  b.drawImage(matte,0,0)
  b.globalCompositeOperation='source-in'
  b.drawImage(rgb,0,0)

  function header(tag){
    g.drawImage(mark,edge-5,50,48,48)
    text('Heuristic Learning',edge+54,86,35,632,white,-.037)
    mono(tag,1080-edge,84,28,muted,'right')
  }
  function score(f){
    const x=edge-5
    const n=text(assets.hits,x,866,121,693,white,-.065)
    const s=text('/',x+n+24,859,96,420,'#a1aec0',0)
    text(assets.count,x+n+s+45,866,111,585,'#d3dce8',-.059)
    if(f<60)text('One failed trial.',edge,966,66,617,coral,-.044)
    else{
      const w=text('Replay passed.',edge,963,55,640,mint,-.04)
      text('Score unchanged.',edge+w+16,963,55,563,white,-.04)
    }
  }
  function transferCard(){
    const d=assets.transfer
    // The JEPA lockup is still the known replay. A separate scorecard
    // occupies the negative space above and below that scene.
    fade(0,455,.97)
    fade(1080,612,.99)
    header('Separate test')
    text(d.pairs+' new layouts',edge-3,263,87,664,white,-.054)
    text('Wider push angles (±60°)',edge,333,50,547,'#d2ddea',-.032)
    const w=text(String(d.old),edge-5,864,135,625,white,-.059)
    const x=edge+w+25
    line([[x,814],[x+90,814]],9,white)
    line([[x+60,784],[x+90,814],[x+60,844]],9,white)
    const n=text(String(d.revised),x+127,864,135,689,mint,-.059)
    text('passes',x+n+157,861,77,572,white,-.041)
    const a=text(d.gains+' gains',edge,972,61,605,mint,-.039)
    text('·',edge+a+19,972,61,590,muted)
    text(d.losses+' losses',edge+a+55,972,61,605,coral,-.039)
  }
  function tries(f){
    const width=144
    for(let i=0;i<6;i++){
      const x=edge+162*i,t=i?pop(f,64+12*(i-1),3):1
      fill(x,830,width,6,'#494f5c')
      fill(x,830,width*t,6,coral)
    }
    const w=text('Six tries.',edge-3,969,99,660,white,-.058)
    text('No lift.',edge+23+w,969,99,657,coral,-.058)
  }
  function camera(f){
    const t=ease(f,125,135)
    const ratio=mix(4.03,2.72,t)
    const x=mix(540,368,t),y=481
    const w=224*ratio,h=161*ratio
    const sx=x-6*ratio,sy=y+49*ratio
    g.drawImage(rgb,410,534.5,224,161,x-w/2,y-h/2,w,h)
    const k=pop(f,133,6)
    if(k>0){
      g.save()
      g.globalAlpha=k
      const r=6*ratio
      const rect=(x,y,r,color,width)=>line([[x-r,y-r],[x+r,y-r],[x+r,y+r],[x-r,y+r]],width,color,true)
      rect(sx,sy,r,ink,7);rect(sx,sy,r,white,3)
      const link=[[sx+r+3,sy],[699,sy],[746,492]]
      line(link,6,'#151d2d');line(link,2,white)
      const z=24,dx=729,dy=317
      const cx=dx+6*z,cy=dy+6*z
      g.translate(cx,cy)
      g.scale(.73+.27*k,.73+.27*k)
      g.translate(-cx,-cy)
      g.drawImage(rgb,510,658,12,12,dx,dy,12*z,12*z)
      for(let i=1;i<12;i++){
        fill(dx+i*z-1,dy,1.5,12*z,'#16213155')
        fill(dx,dy+i*z-1,12*z,1.5,'#16213155')
      }
      line([[cx-11,cy-z],[cx+10,cy-z],[cx+10,cy+z],[cx-11,cy+z]],8,ink,true)
      line([[cx-11,cy-z],[cx+10,cy-z],[cx+10,cy+z],[cx-11,cy+z]],4,white,true)
      mono('2 px seam',cx,664,38,white,'center')
      g.restore()
    }
    text('Their pixels touched.',edge-3,944,91,670,white,-.052)
  }
  function focus(x,y,w,h,k,color){
    g.globalAlpha=k
    for(const i of [-1,1])for(const j of [-1,1]){
      const u=x+i*(w/2+15*(1-k)),v=y+j*(h/2+15*(1-k))
      line([[u-31*i,v],[u,v],[u,v-31*j]],5,color)
    }
    g.globalAlpha=1
  }
  function maskShot(f,split,under=false){
    const m=split?after:before
    const ratio=3.82
    const dx=540-522*ratio,dy=467-615*ratio
    const project=([x,y])=>[dx+(x+.5)*ratio,dy+(y+.5)*ratio]
    const crop=im=>g.drawImage(im,410,535,224,160,dx+410*ratio,dy+535*ratio,224*ratio,160*ratio)
    const k=split?pop(f,275,9):1
    crop(matte)
    if(split){
      g.save()
      g.beginPath();g.rect(80,125,k*940,666);g.clip()
      crop(cutout)
      g.restore()
    }
    if(under)return
    const progress=split?pop(f,280,7):pop(f,171,7)
    for(const i of (split?[2,3]:[2])){
      const shape=m.contours[i].map(project)
      const xs=shape.map(p=>p[0]),ys=shape.map(p=>p[1])
      const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys)
      const color=split?(i===2?mint:'#ffdc7a'):coral
      // Reserve a clear seam between the two separate sets of corners.
      // The colored outlines below follow the actual touching contours.
      const lo=split&&i===3?project([518,0])[0]:l-18
      const hi=split&&i===2?project([513,0])[0]:r+18
      focus((lo+hi)/2,(t+b)/2,hi-lo,b-t+36,progress,color)
      g.globalAlpha=progress
      line(shape,4,color,true)
      g.globalAlpha=1
    }
    const [x,y]=project(m.grasp_px)
    const on=pop(f,split?285:182,5)
    const rad=21+(1-on)*26
    g.globalAlpha=on
    for(const [color,width] of [[ink,10],[split?mint:coral,5]]){
      g.beginPath();g.arc(x,y,rad,0,2*Math.PI);g.lineWidth=width;g.strokeStyle=color;g.stroke()
      for(const s of [-1,1]){
        line([[x+s*(rad-5),y],[x+s*(rad+16),y]],width,color)
        line([[x,y+s*(rad-5)],[x,y+s*(rad+16)]],width,color)
      }
    }
    g.globalAlpha=1
    if(split){
      text('Split by color.',edge-3,889,94,665,mint,-.055)
      text('Read by shape.',edge,968,59,586,white,-.04)
    }else{
      const w=text('It read E + P as',edge-3,945,96,655,white,-.054)
      text('J.',edge+w+21,945,96,674,coral,-.054)
    }
  }
  function patch(f){
    g.globalAlpha=.035
    maskShot(f,false,true)
    g.globalAlpha=1
    text('Codex changed',edge-3,285,100,670,white,-.056)
    text('the program.',edge-3,390,100,670,white,-.056)
    fill(edge,479,954,2,'#384252')
    for(let i=0;i<2;i++){
      const u=pop(f,219+i*5,6)
      g.globalAlpha=u
      const y=595+79*i+12*(1-u)
      mono('+',edge,y,45,mint)
      mono(assets.code[i],edge+52,y,45,mint)
      g.globalAlpha=1
    }
    fill(edge,756,954,2,'#384252')
    const w=text(assets.oldBytes,edge-4,933,91,591,muted,-.052)
    const x=edge+w+31
    const t=pop(f,231,8)
    g.globalAlpha=t
    line([[x,900],[x+67*t,900]],6,white)
    line([[x+67*t-23,877],[x+67*t,900],[x+67*t-23,923]],6,white)
    g.globalAlpha=pop(f,234,6)
    const u=text(assets.newBytes,x+105,933,91,686,mint,-.052)
    text('bytes',x+u+133,933,72,565,white,-.045)
    g.globalAlpha=1
  }
  window.title=([f,sample])=>{
    g.clearRect(0,0,1080,1080)
    g.imageSmoothingEnabled=false
    g.lineJoin='round'
    if(assets.transfer&&f>=420){
      transferCard()
    }else if(assets.transfer&&f>=360){
      fade(0,201,.92)
      fade(1080,631,.98)
      header('Same pushes')
      text('Replay passed.',edge-2,882,91,662,mint,-.052)
      text('Original score unchanged.',edge,965,56,535,white,-.037)
    }else if(f<120||f>=312){
      fade(0,201,.92)
      fade(1080,f<60||f>=420?629:731,.98)
      header(f<60?'5 tasks  /  MuJoCo sim':f<120?'Sim  /  '+(sample/100).toFixed(2)+' s':'MuJoCo replay')
      if(f<60||f>=420)score(f)
      else if(f<120)tries(f)
      else{
        const w=text('Same start.',edge-2,961,76,640,white,-.051)
        if(f>=360){
          g.globalAlpha=pop(f,359,5)
          text('Same shoves.',edge+19+w,961,76,640,mint,-.051)
          g.globalAlpha=1
        }
      }
    }else{
      fill(0,0,1080,1080,ink)
      if(f<168){header('RGB  /  14.36 s');camera(f)}
      else if(f<216){header('Binary mask');maskShot(f,false)}
      else if(f<276){header('Patch excerpt');patch(f)}
      else{header('Hue bands');maskShot(f,true)}
    }
    return c.toDataURL().split(',')[1]
  }
}
