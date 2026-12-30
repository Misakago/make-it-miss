import cv2 as c,numpy as n
def play(see,move):
  # Complex XY in mm. The overhead camera sees two pixels per mm.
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
  def parts(m,k=300):return [f for f in c.findContours(m,0,2)[0] if c.contourArea(f)>k]
  im=see()
  def color(im):return c.inRange(c.cvtColor(im,c.COLOR_RGB2HSV),(0,100,40),(180,255,255))
  m=color(im)
  def park():go(-245+220j,155,0,52,.65)
  if m[:112,832:].any():
    park()
    im=see()
    m=color(im)
  def close(m):return c.morphologyEx(m,c.MORPH_CLOSE,n.ones((7,7),n.uint8))
  F=parts(close(m),2400)

  # Use the acoustic port and stem offset to distinguish mirror images.
  if not F:
    def shades(im):
      v=im[:,:,0]
      t=float(v.mean())
      return parts(c.inRange(v,0,t*.11),20),c.inRange(v,t*1.16,255)
    dark,white=shades(im)
    wells=sorted((box(f)[0] for f in dark if 220<c.contourArea(f)<900),key=lambda p:p.real)
    if len(wells)!=2:return
    x,y=wells
    u=n.angle(y-x)
    def dock(p,z,g,t,r=0):go((x+y)/2+p*R(u),z,u,g,t,r)
    for _ in range(4):
      loose=[f for f in parts(close(white)) if abs(box(f)[0]-(x+y)/2)>43 and max(c.minAreaRect(f)[1])>53]
      if not loose:break
      Y,X=n.where(white)
      p,a=box(loose[0])
      b=min((box(g)[0] for g in dark),key=lambda h:abs(h-p))
      if ((b-p)/R(a)).imag<0:a+=2*H
      s=n.sign(((p-b)/R(a)).real)
      for _ in range(2):
        d=(xy(X,Y)-b)/R(a)
        d=d[(abs(d)<23)&(d.imag<-10)&(d.imag>-20)]
        a+=n.arcsin((s*6.3-d.real.mean())/d.imag.mean())
      grab(b+R(a)*(3*s-.4j),n.angle(R(a)),7.95,24,13,80)
      for z,w,t in [(80,13,.7),(31.5,13,.3),(31.5,24,.15),(85,24,.27)]:dock(18*s,z,w,t,H)
      park()
      dark,white=shades(see())
    dock(67j,86,18,.6)
    dock(67j,50,18,.23)
    dock(-11j,50,18,.43)
    dock(-11j,110,18,.32)
    return

  # Lift above the first marker before rolling the second one upright.
  if any(max(c.minAreaRect(f)[1])>190 for f in F):
    for dx in (-19,19):
      cup,*pens=sorted(F,key=c.contourArea,reverse=True)
      p,a=box(max(pens,key=c.contourArea))
      a=(a+H)%(2*H)-H
      grab(p+35j*R(a),a,9.8,45,12,250)
      q=box(cup)[0]+dx
      go(q,250,0,12,.72,H)
      go(q,102,0,12,.4,H)
      go(q,102,0,12,.12,H)
      go(q,102,0,28,.16,H)
      go(q-65j,102,0,28,.3,H)
      go(q-65j,193,0,45,.25,H)
      park()
      if dx<0:F=parts(color(see()),2400)
    return

  # Brace the cube from behind while the upper fingers turn the face.
  if len(F)==1:
    p,a=box(F[0])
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

  # Clear the rear jaw. Read the strokes again after each lift.
  # Measure the visible line before the letters cover it.
  L=im[550:630,150:890,0]
  y,x=n.where(L<L.mean()*.78)
  o,t=-103j,0
  if len(x)>200 and x.max()-x.min()>540:
    z=xy(x+150,y+550)
    t=.5*n.angle(((z-z.mean())**2).mean())
    o=(max(z.real)+min(z.real))/2+1j*z.imag.mean()
  def pose(p):return (p-o)*R(-t)-103j
  go(265j,20,0,106,.28,0,1)
  for _ in range(10):
    choices=[]
    for f in F:
      p,a=box(f)
      def hit(x,y):
        q=p+R(a)*(x+y*1j)
        return m[round(383.5-2*q.imag),round(519.5+2*q.real)]>0
      j=hit(0,11)
      e=not j and hit(0,22) and hit(0,-22)
      if not (hit(0,22) and hit(-15,22) and hit(15,22) and (not e or hit(-15,11))):a+=2*H
      k=0 if j else 1 if e else 3 if hit(15,-22) else 2
      p=pose(p)
      a=(a-t+2*H)%(4*H)-2*H
      q=k*74-111-70j
      if abs(p-q)<3 and abs(a)<.06:continue
      # Prefer clear destinations and short transfers.
      near=min((abs(q-pose(box(r)[0])) for r in F if r is not f),default=999)
      choices.append(((near<90,abs(q-p)),p,q,a,j))
    if not choices:return
    _,p,q,a,j=min(choices,key=lambda t:t[0])
    u=H if a<0 else -H
    x=0 if j else -12
    grab(p+x*R(a),a+u,10,62,48,82)
    q+=x
    go(q,82,u,48,.7)
    go(q,10,u,48,.32)
    go(q,10,u,62,.18)
    go(q,82,u,62,.28)
    park()
    im=see()
    m=color(im)
    F=parts(m,2400)
    if len(F)<4:
      # Touching strokes can merge. Split by visible hue, then read shape.
      h=c.cvtColor(im,c.COLOR_RGB2HSV)[:,:,0].astype(int)
      v=m.copy()
      F=[]
      for _ in range(4):
        peak=n.bincount(h[v>0],minlength=180).argmax()
        band=abs((h-peak+90)%180-90)<8
        F+=parts(v*band,2400)
        v[band]=0
