"""Two free markers and one unpartitioned free cup. Coordinates in metres.

Markers lie along their local Y axes. Each colour has a symmetric body
with a flat end, a flat side and four bevels along its length. The cup is
a heavy disk and a ring of 24 collidable wall sections. No hidden supports.

Nominal centres have at least 155 mm pen-to-cup and 175 mm pen-to-pen
clearance. A shifted start independently perturbs each of the three
centres by a uniform 5–15 mm in a uniform direction. No shift is rejected.
Matched seeds keep their two headings and ordering. Mass and size vary
independently in the shifted set.
"""
from math import pi, degrees, acos, tan, sin, cos, sqrt
import numpy as np


def marker(name,x,y,angle,length,radius,mass,color):
    I=mass*(length**2+4*radius**2)/12
    Iy=mass*2*radius**2/3
    parts=[f'''<body name="{name}" pos="{x} {y} {radius+.00025}" euler="0 0 {angle}">
      <freejoint name="{name}_free"/>
      <inertial pos="0 0 0" mass="{mass}" diaginertia="{I} {Iy} {I}"/>''']
    b=.0028
    def box(suffix,dx,dz,w,h,theta=0):
        parts.append(f'<geom name="{name}{suffix}" type="box" pos="{dx} 0 {dz}" euler="0 {theta} 0" '
                     f'size="{w} {length/2} {h}" rgba="{color} 1"/>')
    box('',0,0,radius,radius-b)
    box('_flat',0,0,radius-b,radius)
    for i,(p,q) in enumerate([(-1,-1),(-1,1),(1,-1),(1,1)]):
        box('_bevel'+str(i),p*(radius-b),q*(radius-b),b/sqrt(2),b/sqrt(2),pi/4)
    # Flush ink bands wrap the same physical shaft. Both ends are equivalent.
    dark='.53 .035 .045' if name=='red' else '.035 .115 .58'
    for end in [-1,1]:
        for inset,width in [(.010,.0016),(.014,.00055)]:
            for i in range(4):
                theta=i*pi/2
                parts.append(f'<geom type="box" pos="{(radius+.00002)*sin(theta)} {end*(length/2-inset)} '
                             f'{(radius+.00002)*cos(theta)}" euler="0 {theta} 0" '
                             f'size="{radius-b} {width} .000025" rgba="{dark} 1" '
                             'mass="0" contype="0" conaffinity="0"/>')
    return ''.join(parts)+'</body>'


def holder(x,y,R,H,mass):
    n=24
    r=R-.004
    wall_z=.0035
    I=mass*(.35*R**2+.11*H**2)
    parts=[f'''<body name="cup" pos="{x} {y} .00015">
      <freejoint name="cup_free"/>
      <inertial pos="0 0 {.32*H}" mass="{mass}" diaginertia="{I} {I} {.66*mass*R**2}"/>
      <geom name="cup_floor" type="cylinder" pos="0 0 .002" size="{R} .002" rgba=".05 .57 .21 1"/>''']
    for i in range(n):
        angle=2*pi*i/n
        parts.append(f'<geom name="wall{i}" type="box" '
                     f'pos="{.5*(r+R)*cos(angle)} {.5*(r+R)*sin(angle)} {.5*(H+wall_z)}" '
                     f'euler="0 0 {angle}" size=".002 {R*tan(pi/n)} {.5*(H-wall_z)}" rgba=".045 .65 .21 1"/>')
    return ''.join(parts)+'</body>'


def scene(rng:np.random.Generator,ood:bool)->str:
    u=rng.uniform
    cup=u([-.107,.040],[.107,.095])
    for _ in range(1024):
        centres=u([-.170,-.110],[.170,.026],size=(2,2))
        if (np.linalg.norm(centres[0]-centres[1])>.175 and
                min(np.linalg.norm(centres-cup,axis=1))>.155):break
    else:raise ValueError('Failed to sample a placement')
    headings=u(-pi/2,pi/2,2)
    if ood:
        direction=u(-pi,pi,3)
        delta=u(.005,.015,(3,1))*np.stack([np.cos(direction),np.sin(direction)],axis=1)
        cup+=delta[0]
        centres+=delta[1:]
    R,H,M=u([.038,.068,.188],[.0405,.076,.30]) if ood else (.0395,.072,.245)
    world=holder(*cup,R,H,M)
    for xy,a,name,color in zip(centres,headings,['red','blue'],['.88 .052 .074','.045 .21 .93']):
        L,r,m=u([.112,.0085,.013],[.123,.00975,.023]) if ood else (.118,.009,.018)
        world+=marker(name,*xy,a,L,r,m,color)
    return world


class Judge:
    """Sample at 100 Hz. Both flat ends must rest on the inner floor together.

    Each marker must first be lifted 50 mm clear of the table while the same
    hand's two pads are simultaneously applying normal force to it.
    Either end may be down. The sides can touch each other and the cup wall,
    never the gripper. The cup itself must be upright and resting on the table.
    Require 0.3 s of continuous stability, not a snapshot of an insertion.
    """
    def __init__(self,m,d,rng,ood):
        self.m,self.d=m,d
        self.cup=d.body('cup')
        self.floor=m.geom('cup_floor').id
        self.table=m.geom('table').id
        self.inner=m.geom('cup_floor').size[0]-.004
        self.rim=2*m.geom('wall0').size[2]+.0035
        self.pens=[]
        for name in ('red','blue'):
            radius,half,_=m.geom(name).size
            self.pens.append((name,d.body(name),radius,half))
        self.target={b.id for _,b,_,_ in self.pens}|{self.cup.id}
        self.arms={i for i in range(m.nbody) if m.body(i).name.startswith('arm')}
        self.pad_bits={m.geom(f'arm{a}_{f}pad').id:1<<(a*2+f) for a in (0,1) for f in (0,1)}
        self.lifted={b.id:False for _,b,_,_ in self.pens}
        self.vs=[d.joint(n+'_free').qvel for n in ('red','blue','cup')]
        self.start=self.last=None
        self.settled=0.
        self.metrics={}

    def tick(self):
        t=self.d.time
        if self.last is not None and t<=self.last:return
        if self.last is not None and t-self.last>.012001:self.start=None
        self.last=t
        m,d=self.m,self.d
        floor_contacts=set()
        pressure={b:0 for b in self.lifted}
        table=False
        clear=True
        for c in d.contact:
            if c.efc_address<0 or c.dist>0 or d.efc_force[c.efc_address]<=0:continue
            a,b=c.geom1,c.geom2
            ba,bb=m.geom_bodyid[a],m.geom_bodyid[b]
            if ba in pressure:pressure[ba]|=self.pad_bits.get(b,0)
            if bb in pressure:pressure[bb]|=self.pad_bits.get(a,0)
            if a==self.floor or b==self.floor:
                other=b if a==self.floor else a
                floor_contacts.add(m.geom_bodyid[other])
                if other==self.table:table=True
            if (ba in self.target and bb in self.arms) or (bb in self.target and ba in self.arms):
                clear=False
        R=self.cup.xmat.reshape(3,3)
        upright=R[2,2]>cos(pi/36)
        quiet=all(v[:3]@v[:3]<.02**2 and v[3:]@v[3:]<.35**2 for v in self.vs)
        valid=table and clear and upright and quiet
        for name,body,r,h in self.pens:
            frame=body.xmat.reshape(3,3)
            axis=frame[:,1]
            pads=pressure[body.id]
            low=body.xpos[2]-h*abs(axis[2])-r*(abs(frame[2,0])+abs(frame[2,2]))
            if low>.05 and (pads&3==3 or pads&12==12):
                self.lifted[body.id]=True
            tilt=degrees(acos(min(1.,abs(axis[2]))))
            local=R.T@(body.xpos-self.cup.xpos)
            delta=R.T@axis
            if delta[2]<0:delta=-delta
            base=local-h*delta
            at_rim=base+delta*((self.rim-base[2])/max(1e-6,delta[2]))
            limit=(self.inner-r+.002)**2
            inside=(body.id in floor_contacts and .002<base[2]<.010 and
                    base[:2]@base[:2]<limit and at_rim[:2]@at_rim[:2]<limit and
                    (local+h*delta)[2]>self.rim)
            self.metrics[name+'_deg']=round(tilt,3)
            self.metrics[name+'_inside']=bool(inside)
            self.metrics[name+'_lifted']=self.lifted[body.id]
            valid=valid and inside and tilt<15 and self.lifted[body.id]
        if valid:
            if self.start is None:self.start=t
            self.settled=t-self.start
        else:
            self.start=None
            self.settled=0.

    def score(self)->dict:
        self.tick()
        return dict(ok=bool(self.settled>=.3-1e-9),settled_s=round(self.settled,3),**self.metrics)
