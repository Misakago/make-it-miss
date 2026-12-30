// Frame artwork is painted directly over recorded simulation footage.
// This function runs in an empty, offline page with two bundled typefaces.
export async function titles({inter,plex,mark,camera,patch,conclusion}){
  const c=document.createElement('canvas')
  c.width=c.height=1080
  const g=c.getContext('2d')
  const font=async(name,data,weight)=>{
    const f=new FontFace(name,'url(data:font/woff2;base64,'+data+')',{weight})
    await f.load()
    document.fonts.add(f)
  }
  const picture=async(data,type)=>{
    const im=new Image()
    im.src='data:image/'+type+';base64,'+data;await im.decode()
    return im
  }
  const [logo,frame]=await Promise.all([picture(mark,'svg+xml'),picture(camera,'png'),font('Inter',inter,'100 900'),font('Plex',plex,'500')])
  const white='#fafafa',grey='#d1d6df',green='#89f7c9',blue='#b7cfff',red='#ff9577'
  const edge=62
  const clamp=x=>Math.min(1,Math.max(0,x))
  const arrive=(f,start,n=6)=>1-Math.pow(1-clamp((f-start)/n),3)
  const draw=(s,x,y,size,weight=620,color=white,tracking=-.046,align='left',family='Inter')=>{
    g.font=weight+' '+size+'px '+family
    g.textAlign=align
    g.letterSpacing=(size*tracking)+'px'
    g.fillStyle=color
    g.fillText(s,x,y)
    const w=g.measureText(s).width
    if(align==='left'&&w+x>1040)throw Error('Caption overflow '+s)
    return w
  }
  const mono=(s,x,y,size=27,color=grey,align='left')=>draw(s,x,y,size,500,color,.005,align,'Plex')
  const shade=(y1,y2,start,end)=>{
    const a=g.createLinearGradient(0,y1,0,y2)
    a.addColorStop(0,`rgba(6,10,18,${start})`)
    a.addColorStop(1,`rgba(6,10,18,${end})`)
    g.fillStyle=a;g.fillRect(0,Math.min(y1,y2),1080,Math.abs(y2-y1))
  }
  function plate(x,y,w,h,rad,color){
    g.beginPath()
    g.roundRect(x,y,w,h,rad)
    g.fillStyle=color
    g.fill()
  }
  const strap=(alpha=1)=>{
    g.save()
    g.globalAlpha=alpha
    g.drawImage(logo,edge-4,53,45,45)
    draw('Heuristic Learning',edge+55,87,35,640,white,-.033)
    mono('MuJoCo sim',1080-edge,86,28,grey,'right')
    g.restore()
  }
  const big=(txt,y=895,shade=white,size=89)=>draw(txt,edge,y,size,674,shade,-.055)
  const sub=(txt,y=958,shade=grey)=>draw(txt,edge+3,y,37,504,shade,-.023)
  function recovered(number,accent,copy,dy){
    const x=edge-4
    const w=draw(number,x,927+dy,129,715,accent,-.073)
    const z=draw('/32',x+w+9,927+dy,100,616,white,-.059)
    draw('recoveries',x+w+z+42,925+dy,76,585,white,-.052)
    sub(copy,987+dy)
  }
  const hud=(f)=>{
    g.clearRect(0,0,1080,1080)
    const freeze=f>=72&&f<120
    const up=f>=304&&f<354
    const cut=f>=240&&f<304
    if(!freeze){
      if(!up)shade(cut?696:666,1080,0,.97)
      shade(0,up?426:208,up?.95:.80,0)
    }else{
      const a=arrive(f,71,5)
      g.fillStyle=`rgba(5,10,19,${.62+.23*a})`
      g.fillRect(0,0,1080,1080)
    }
    strap()
    if(f<72){
      recovered('0',red,'Two shoves per trial',0)
      if(f>=25&&f<42){
        const t=arrive(f,25,4)
        g.globalAlpha=t
        const x=770, y=352
        const end=y+189*arrive(f,25,7)
        g.lineWidth=4
        g.strokeStyle=red
        g.beginPath();g.moveTo(x,y);g.lineTo(x,end)
        g.moveTo(x-12,y);g.lineTo(x+12,y)
        g.moveTo(x-11,end-12);g.lineTo(x,end);g.lineTo(x+11,end-12)
        g.stroke()
        mono('39 mm',x+23,y+104,39,red)
        g.globalAlpha=1
      }
    }else if(f<120){
      const t=arrive(f,71,6)
      g.save()
      g.translate(0,15*(1-t))
      g.globalAlpha=t
      mono('01_once.py   →   02_rescan.py',edge,296,30,grey)
      big('Codex rewrote the loop.',399,white,79)
      const x=edge+3
      g.fillStyle='rgba(230,235,245,.28)'
      g.fillRect(x,465,947,2)
      const chars=Math.max(0,Math.floor((f-74)*1.34))
      for(const [i,line] of patch.entries()){
        const n=chars-(i?patch[0].length+3:0)
        if(n<0)continue
        const text=line.slice(0,n)
        const y=612+113*i
        mono('+',x+2,y,67,green)
        const start=x+95
        const width=mono(text,start,y,71,green)
        if(n<=line.length+1||i===1&&f%18<11){
          g.fillStyle=white;g.fillRect(start+width+5,y-60,5,72)
        }
      }
      g.restore()
    }else if(f<180){
      if(f<146)big('Look again.',931,white,98)
      else big('Fix what moved.',931,white,98)
      const t=arrive(f,119,5)
      g.save()
      g.globalAlpha=t
      g.translate(19*(1-t),0)
      const x=733,y=159,w=284,h=162
      plate(x-2,y-2,w+4,h+59,17,'rgba(10,15,24,.94)')
      g.save()
      g.beginPath();g.roundRect(x,y,w,h,[15,15,0,0]);g.clip()
      // This is image 2 requested by the historical rescan policy.
      // Crop for presentation only. It reaches the policy at full size.
      g.drawImage(frame,135,342,770,439,x,y,w,h)
      g.restore()
      mono('RGB   /   02',x+18,y+h+37,26,white)
      g.restore()
    }else if(f<240){
      const t=arrive(f,179,6)
      g.globalAlpha=t
      recovered('31',green,'Same 32 development trials',14*(1-t))
      g.globalAlpha=1
    }else if(f<304){
      if(f<283)big('Eight prototypes.',943,white,84)
      else big('Policy frozen.',943,blue,86)
    }else if(f<354){
      big('4,050 bytes',209,white,91)
      sub('One Python file',268)
    }else if(f<426){
      big('Five tasks.',905,white,94)
      if(f>=380)sub('RGB only. No task ID.',969,white)
    }else{
      const t=arrive(f,425,6)
      g.globalAlpha=t
      big('50,000 trials',894+14*(1-t),white,108)
      sub(conclusion,964+14*(1-t),green)
    }
    return c.toDataURL().split(',')[1]
  }
  window.getTitle=hud
}
