import type {Vec2,Vec3,Frame} from '../../src/contract'
import type {Stage} from '../../src/scene'

export const paper='#f6f5ef', ink='#111317', blue='#1547ef', orange='#ff6419'
export const sat=(x:number)=>Math.max(0,Math.min(1,x))
export const mix=(a:number,b:number,t:number)=>a+(b-a)*sat(t)
export const out=(x:number)=>1-(1-sat(x))**3
export const smooth=(x:number)=>sat(x)**2*(3-2*sat(x))
export const remap=(t:number,a:number,b:number)=>sat((t-a)/(b-a))
export const fade=(t:number,a:number,b:number)=>out(remap(t,a,b))
export const lerp=(a:Vec2,b:Vec2,t:number):Vec2=>[mix(a[0],b[0],t),mix(a[1],b[1],t)]

export function graphics(c:CanvasRenderingContext2D){
  function save(draw:()=>void){c.save();draw();c.restore()}
  function alpha(amount:number,draw:()=>void){
    if(amount<=0)return
    save(()=>{c.globalAlpha*=sat(amount);draw()})
  }
  function rect(x:number,y:number,w:number,h:number,fill:string,r=0){
    if(!w||!h)return
    c.fillStyle=fill;c.beginPath();c.roundRect(x,y,w,h,r);c.fill()
  }
  function circle(x:number,y:number,r:number,color:string){
    if(r<=0)return
    c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()
  }
  function line(start:Vec2,end:Vec2,color:string,width=4,dash:number[]=[]){
    save(()=>{
      c.beginPath();c.moveTo(...start);c.lineTo(...end);c.strokeStyle=color;c.lineWidth=width
      c.setLineDash(dash);c.lineCap='round';c.stroke()
    })
  }
  function font(size:number,weight:number,mono=false){
    c.font=mono?'500 '+size+'px Plex':weight+' '+size+'px Inter'
    c.letterSpacing=(mono?-.023:size>=75?-.063:size>=38?-.042:-.016)*size+'px'
    c.textBaseline='alphabetic'
  }
  function label(str:string,x:number,y:number,size:number,color=ink,weight=680,align:CanvasTextAlign='left',mono=false){
    font(size,weight,mono)
    c.textAlign=align;c.fillStyle=color;c.fillText(str,x,y)
    return c.measureText(str).width
  }
  function type(str:string,x:number,y:number,size:number,color:string,k:number,weight=700){
    save(()=>{
      c.beginPath();c.rect(x-10,y-size*1.07,1120,size*1.32);c.clip()
      label(str,x,y+(1-out(k))*size*1.2,size,color,weight)
    })
  }
  function badge(phrase:string,x:number,y:number,fill=ink,fg='#fff',dot=orange){
    const size=27
    font(size,550,true)
    const width=c.measureText(phrase).width+(dot?84:54)
    rect(x,y,width,58,fill,29)
    if(dot)circle(x+30,y+29,8,dot)
    label(phrase,x+(dot?52:27),y+38,size,fg,500,'left',true)
    return width
  }
  function aperture(x:number,y:number,r:number,color:string,p:number){
    if(!p)return
    save(()=>{
      c.lineWidth=4;c.strokeStyle=color
      for(let i=0;i<4;i++){
        const angle=i*Math.PI*.5
        c.beginPath();c.arc(x,y,r,angle-.43*sat(p),angle+.43*sat(p));c.stroke()
      }
    })
  }
  function mark(x:number,y:number,s:number,t:number){
    save(()=>{
      c.translate(x,y);c.scale(s/100,s/100)
      c.lineWidth=19;c.lineCap='butt';c.strokeStyle=blue
      c.beginPath();c.moveTo(-37,-8);c.lineTo(-37,6);c.arc(0,6,37,Math.PI,0,true);c.lineTo(37,-8);c.stroke()
      circle(0,-19-100*(1-out(t))+Math.sin(sat(t)*Math.PI*2)*8,18,orange)
    })
  }
  return {save,alpha,rect,circle,line,font,label,type,badge,aperture,mark}
}

/** Photograph the same rigid bodies from an angle announced in degrees. */
export function lens(stage:Stage,az:number,el:number,center:Vec3,height:number,fov=28,dx=0,dy=0){
  const a=az*Math.PI/180,b=el*Math.PI/180
  const d=height/(2*Math.tan(fov*Math.PI/360))
  const target:Vec3=[center[0]+dx*Math.cos(a),center[1]+dx*Math.sin(a),center[2]+dy]
  stage.setShot([
    target[0]+d*Math.sin(a)*Math.cos(b),
    target[1]-d*Math.cos(a)*Math.cos(b),
    target[2]+d*Math.sin(b),
  ],target,fov)
}
export function center(frame:Frame,k=.5):Vec3{
  const ball=frame.bodies.orange.p, cup=frame.bodies.blue.p
  return [mix(ball[0],cup[0],k),mix(ball[1],cup[1],k),.137]
}
