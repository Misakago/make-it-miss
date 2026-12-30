// All RGB magnification uses nearest-neighbor sampling of the source PNGs.
// The silhouette diagrams share the controller’s measured local coordinate system.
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
  const [mark,native,shell]=await Promise.all([load(assets.mark,'svg+xml'),load(assets.native),load(assets.shell),
    font('Inter',assets.inter,'100 900'),font('Plex',assets.plex,'500')])
  const {study,shapes,scores}=assets
  const white='#f7f9fd',muted='#c1cddb',mint='#8efacc',coral='#ff9878',ink='#0a101b'
  const edge=63
  const clamp=x=>Math.min(1,Math.max(0,x))
  const pop=(f,start,n=6)=>1-Math.pow(1-clamp((f-start)/n),3)
  const mix=(a,b,u)=>a+(b-a)*u
  function text(s,x,y,size,weight=650,color=white,track=-.05,align='left',family='Inter'){
    g.fillStyle=color
    g.font=weight+' '+size+'px '+family
    g.letterSpacing=track*size+'px'
    g.textAlign=align
    const w=g.measureText(s).width
    if((align==='left'&&w+x>1037)||(align==='right'&&x-w<44)||(align==='center'&&(x-w/2<40||x+w/2>1040)))throw Error('Caption overflow '+s+': '+w)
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
  function header(tag){
    g.drawImage(mark,edge-5,50,48,48)
    text('Heuristic Learning',edge+54,86,35,632,white,-.037)
    mono(tag,1080-edge,84,28,muted,'right')
  }
  const num=n=>n.toLocaleString('en-US')
  const ring=(x,y,r,col,width=3)=>{
    g.beginPath();g.arc(x,y,r,0,2*Math.PI)
    if(width){g.lineWidth=width;g.strokeStyle=col;g.stroke()}
    else{g.fillStyle=col;g.fill()}
  }
  const arrow=(x,y,to,y2,w,col)=>{
    const a=Math.atan2(y2-y,to-x),l=w*4
    line([[x,y],[to,y2]],w,col)
    line([-1,0,1].map(i=>i?[to-l*Math.cos(a+i*.76),y2-l*Math.sin(a+i*.76)]:[to,y2]),w,col)
  }

  function hero(f,port){
    const original=f<24
    fade(0,223,.92);fade(1080,415,1);fade(1080,579,.99)
    header('MuJoCo  /  Robot trials')
    const [x,y]=port.map(a=>a*1080)
    const k=original?pop(f,-1,6):pop(f,23,7)
    const radius=original?92+f*.57:100+f*.29+42*(1-k)
    g.globalAlpha=original?.64+.36*k:1
    for(let i=0;i<4;i++){
      const a=i*Math.PI/2+f*.005
      g.beginPath()
      g.arc(x,y,radius,a-.37,a+.37)
      g.lineWidth=original?5:7;g.strokeStyle='#e94925';g.stroke()
    }
    g.globalAlpha=1
    const t=original?mint:white
    const w=text(study.native+'/'+study.pairs,edge-4,866,130,678,t,-.061)
    const x0=edge+w+28
    arrow(x0,823,x0+90,823,9,white)
    text(study.shell+'/'+study.pairs,x0+121,866,130,678,original?white:coral,-.061)
    text('Turn two black dots white.',edge,967,66,596,white,-.044)
  }

  function microscope(f){
    header(f<96?'RGB  /  Layout 0':'RGB difference')
    const after=f>=84
    const img=after?shell:native
    // One unbroken crop of the real overhead view, at exactly 2×.
    const x0=210,y0=429,top=164
    g.drawImage(img,x0,y0,540,276,0,top,1080,552)
    for(const [i,[a,b]] of study.opening.centres_px.entries()){
      const x=2*(a+.5-x0),y=2*(b+.5-y0)+top
      const u=pop(f,59+12*i,7)
      const k=pop(f,47,6)*(1-u)
      if(k>0){
        g.globalAlpha=k
        ring(x,y,33+36*(1-k),ink,3)
        g.globalAlpha=1
      }
      if(!u)continue
      const cx=i?813:267,cy=443
      g.save()
      g.translate(mix(x,cx,u),mix(y,cy,u))
      g.scale(.13+.87*u,.13+.87*u)
      g.shadowBlur=30;g.shadowColor='#00000044'
      ring(0,0,196,ink,0);g.shadowBlur=0
      g.save()
      g.beginPath();g.arc(0,0,190,0,2*Math.PI);g.clip()
      const ox=Math.round(a)-8,oy=Math.round(b)-8,z=23
      const at=q=>z*(q-8.5)
      g.drawImage(img,ox,oy,17,17,at(0),at(0),17*z,17*z)
      if(f>=96){
        // Each colored cell corresponds to exactly one changed source pixel.
        for(const [px,py] of study.changed_xy){
          const dx=px-ox,dy=py-oy
          if(dx>=0&&dx<17&&dy>=0&&dy<17)fill(at(dx),at(dy),z,z,'#f9613b')
        }
      }
      for(let j=0;j<=17;j++){
        fill(at(j)-.8,-200,1.6,400,'#35475c55')
        fill(-200,at(j)-.8,400,1.6,'#35475c55')
      }
      g.restore()
      ring(0,0,189,white,3)
      g.restore()
      g.globalAlpha=u
      mono(study.diff.nearby_over_one[i]+' px',cx,773,38,f>=96?coral:white,'center')
      g.globalAlpha=1
    }
    if(f<96){
      text(study.diff.changed+' pixels changed.',edge-3,897,88,658,white,-.052)
      text('Out of '+num(study.pixels)+' in this frame.',edge,975,52,542,muted,-.032)
    }else{
      text('No valid moves.',edge-3,897,88,658,coral,-.052)
      text('All '+study.no_command+' trials stopped here.',edge,975,52,542,white,-.032)
    }
  }

  function shape(f){
    header('Silhouettes')
    const grow=pop(f,119,8),mass=pop(f,131,6),offset=pop(f,143,6)
    for(const [i,part] of shapes.entries()){
      const cx=i?784:296,cy=455,scale=15.7
      const [dx,dy]=part.centroid,[tx,ty]=part.tail
      const path=new Path2D()
      for(const [j,[x,y]] of part.outline_mm.entries())
        path[j?'lineTo':'moveTo'](cx+x*scale,cy-y*scale)
      path.closePath()
      g.strokeStyle=white;g.lineWidth=3;g.stroke(path)
      g.save()
      g.clip(path)
      fill(cx-160,cy+265-530*grow,320,530*grow,'#eaf0f9')
      if(offset>0){
        fill(cx-154,cy+4*scale,308,230,'#7df8d2')
      }
      g.restore()
      if(mass>0){
        g.globalAlpha=mass
        const u=cx+dx*scale,v=cy-dy*scale
        g.setLineDash([10,9])
        line([[cx,cy-277],[cx,cy+268]],3,'#52677b')
        g.setLineDash([])
        line([[u-18,v],[u+18,v]],5,ink)
        line([[u,v-18],[u,v+18]],5,ink)
        g.globalAlpha=1
      }
      if(offset>0){
        const y=cy-ty*scale
        g.globalAlpha=offset
        arrow(cx,y,cx+tx*scale,y,5,ink)
        text(part.slot==='L'?'Left':'Right',cx,780,51,602,mint,-.04,'center')
        g.globalAlpha=1
      }
    }
    text('Codex rewrote the rule.',edge-3,899,80,667,white,-.052)
    text('Read the stem.',edge,975,58,540,muted,-.036)
  }

  function physical(f){
    fade(0,235,.99);fade(1080,713,.97)
    header('Replay  /  Layout 0')
    if(f<216){
      text('Same white dots.',edge-2,963,85,650,white,-.05)
    }else if(f<276){
      const w=text(num(assets.study_bytes),edge-2,963,83,601,white,-.048)
      const x=edge+w+26
      arrow(x,933,x+68,933,7,white)
      text(num(assets.revision_bytes)+' bytes',x+97,963,83,649,mint,-.047)
    }else if(f<312){
      text('Both earbuds in.',edge-2,963,88,646,white,-.053)
    }else{
      text('Replay passed.',edge-2,879,96,661,mint,-.054)
      text(assets.views+' images. '+assets.moves+' moves.',edge,965,59,539,white,-.036)
    }
  }

  function scorecard(){
    // Only the two fresh earbud cells. No pooling with the known replay.
    header('New test  /  '+num(assets.revision_bytes)+' B')
    text('White dots.',edge-4,271,102,663,white,-.054)
    text('Fresh layouts.',edge-4,378,102,663,white,-.054)
    mono('PASSES',1016,530,32,muted,'right')
    for(let i=0;i<2;i++){
      const row=710+170*i
      const key=i?'earbuds-ood':'earbuds-standard'
      fill(edge,row-143,954,2,'#41526c')
      text(i?'Shifted':'Standard',edge,row,65,586,white,-.04)
      const w=text('/'+num(scores.denominator),1016,row,84,541,muted,-.049,'right')
      const n=text(num(scores.counts[key]),1006-w,row,91,665,mint,-.052,'right')
      if(n+w>593)throw Error('Score column overflow')
    }
  }

  window.title=([f,port])=>{
    g.clearRect(0,0,1080,1080)
    g.imageSmoothingEnabled=false
    g.lineJoin='round'
    if(f<48)hero(f,port)
    else if(f<168){
      fill(0,0,1080,1080,ink)
      if(f<120)microscope(f)
      else shape(f)
    }else if(scores&&f>=312){
      fill(0,0,1080,1080,ink)
      scorecard()
    }else physical(f)
    return c.toDataURL().split(',')[1]
  }
}
