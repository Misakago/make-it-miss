import cv2 as c,numpy as n
def play(see,move):
 H=n.pi/2
 R=lambda a:n.exp(1j*a)
 def go(p,z,a,w,t,r=0,b=0):move(b,p.real/1000,p.imag/1000,z/1000,a,w/1000,t,r)
 def grab(p,a,z,g,w,h):
  go(p,h,a,g,.55)
  go(p,z,a,g,.34)
  go(p,z,a,w,.16)
  go(p,h,a,w,.34)
 def xy(u,v):return (u-519.5+1j*(383.5-v))/2
 def box(f):
  (x,y),(w,h),d=c.minAreaRect(f)
  return xy(x,y),H*(w>h)-n.radians(d)
 def parts(m):return [f for f in c.findContours(m,0,2)[0] if c.contourArea(f)>300]
 im=see()
 def color(im):return c.inRange(c.cvtColor(im,c.COLOR_RGB2HSV),(0,100,40),(180,255,255))
 m=color(im)
 F=parts(m)
 if len(F)>5:
  p,a=box(c.findNonZero(m))
  a=(a+H/2)%H-H/2
  q=p+80j*R(a)
  def base(p,g,t):go(p,19,a,g,t,0,1)
  base(q,95,.42)
  base(p,95,.25)
  base(p,48,.19)
  go(p,120,a,94,.52)
  go(p,48,a,94,.28)
  go(p,48,a,49,.19)
  a0=a+H
  go(p,48,a0,49,.68)
  go(p,48,a0,96,.23)
  go(p,150,a0,96,.30)
  base(p,100,.2)
  base(q,100,.26)
  return
 for lap in range(6):
  fixed=0
  for f in F:
   p,a=box(f)
   def hit(x,y):
    q=p+R(a)*(x+y*1j)
    return m[round(383.5-2*q.imag),round(519.5+2*q.real)]>0
   j=hit(0,11)
   e=not j and hit(0,22) and hit(0,-22)
   if not (hit(0,22) and hit(-15,22) and hit(15,22) and (not e or hit(-15,11))):a+=2*H
   a=(a+2*H)%(4*H)-2*H
   k=0 if j else 1 if e else 3 if hit(15,-22) else 2
   q=k*74-111-70j
   if abs(p-q)<3 and abs(a)<.06:continue
   fixed+=1
   grab(p+26j*R(a),a,10,44,34,82)
   q+=26j
   go(q,82,0,34,.7)
   go(q,10,0,34,.32)
   go(q,10,0,50,.18)
   go(q,82,0,50,.28)
   if lap:break
  if not fixed:return
  go(-230-162j,110,0,52,.62)
  m=color(see())
  F=sorted(parts(m),key=lambda f:-box(f)[0].imag)
