"""Two free earbuds, two mirrored stem wells, one passive hinged cover.

This module constructs objects and evaluates physical contact. Nothing here
reads the controller, writes a command, or modifies a live body.
"""
from math import atan2, cos, degrees, hypot, pi, sin
import numpy as np

WHITE = '.99 .99 .99'
CASE = '.045 .065 .09'
EDGE = '.115 .15 .19'
LINER = '.008 .011 .015'
WELL = .021
GRIP = .0075
HALF = .018
KEY = .0033
OPEN = 1.93

def xyz(*p):
    return ' '.join(f'{x:.10g}' for x in p)

def geom(name,pos,half,color,mass=None,kind='box',flags=''):
    mass = '' if mass is None else f' mass="{mass}"'
    return f'<geom name="{name}" type="{kind}" pos="{xyz(*pos)}" size="{xyz(*half)}" rgba="{color} 1"{mass} {flags}/>'

def bud(i,x,y,yaw,mass):
    s=2*i-1
    n=f'bud{i}'
    parts=[f'<body name="{n}" pos="{xyz(x,y,GRIP+.0001)}" euler="0 0 {yaw}"><freejoint/>']
    def add(name,p,h,k,kind='box',color=WHITE,flags=''):
        parts.append(geom(n+name,p,h,color,k*mass,kind,flags))
    # Opposed flat patches, a rounded speaker, and a stem keyed to one side.
    add('shell',(0,-.001,0),(GRIP,.0055,GRIP),.63)
    add('dome',(0,.003,0),(.0074,),.21,'sphere')
    add('stem',(s*KEY,-.014,0),(.00265,.008,.0026),.13)
    add('tip',(s*KEY,-.022,0),(.00265,),.03,'sphere')
    add('speaker',(-s*.003,.0004,.00754),(.0021,.000065),0,'cylinder',LINER,
        'contype="0" conaffinity="0"')
    return ''.join(parts)+'</body>'

def case(x,y,yaw,weight):
    parts=[f'<body name="dock" pos="{xyz(x,y,0)}" euler="0 0 {yaw}">']
    def add(n,p,h,c=CASE):
        parts.append(geom('dock'+n,p,h,c))
    # Closed-bottom wells. The earbud shoulders bear on the top edges.
    add('floor',(0,0,.001),(.034,.016,.001),LINER)
    hz=(WELL-.002)*.5
    z=WELL-hz
    dx,dy=.00585,.00565
    a=HALF+KEY
    for side,s in enumerate((-1,1)):
        add('lip'+str(side),(0,s*(.016+dy)/2,z),(.034,(.016-dy)/2,hz),EDGE)
        add('end'+str(side),(s*(.034+a+dx)/2,0,z),((.034-a-dx)/2,dy,hz),EDGE)
    add('bridge',(0,0,z),(a-dx,dy,hz),EDGE)
    parts.append(f'<body name="lid" pos="0 .016 .021" euler="{-OPEN} 0 0">')
    parts.append(f'<joint name="lidhinge" type="hinge" axis="1 0 0" range="0 {OPEN}" damping=".00032" frictionloss=".000012" solreflimit=".005 1"/>')
    def lid(n,p,h,k,c=CASE):
        parts.append(geom('lid'+n,p,h,c,weight*k))
    lid('top',(0,-.016,.019),(.034,.016,.001),.46)
    lid('front',(0,-.031,.009),(.034,.001,.009),.2)
    lid('back',(0,-.001,.009),(.034,.001,.009),.14)
    for j,s in enumerate((-1,1)):
        lid('end'+str(j),(s*.033,-.016,.009),(.001,.014,.009),.1)
    return ''.join(parts)+'</body></body>'

def layout(rng,ood):
    def pose(x,y,dx,dy,a):
        x+=rng.uniform(-dx,dx)
        y+=rng.uniform(-dy,dy)
        return [float(x),float(y),float(rng.uniform(-a,a))]
    positions=[pose(s*.105,-.073,.052,.052,pi) for s in (-1,1)]
    if rng.integers(2): positions.reverse()
    dock=pose(0,.069,.06,.013,.25)
    if ood:
        for p in [*positions,dock]:
            theta=rng.uniform(-pi,pi)
            p[0]+=.012*cos(theta)
            p[1]+=.012*sin(theta)
    return positions,dock

def scene(rng: np.random.Generator,ood:bool)->str:
    buds,dock=layout(rng,ood)
    return ''.join(bud(i,*p,rng.uniform(.0043,.0054)) for i,p in enumerate(buds))+case(*dock,rng.uniform(.007,.011))

class Judge:
    def __init__(self,m,d,rng=None,ood=False):
        self.m,self.d=m,d
        body=lambda n:m.body(n).id
        self.buds=[body('bud0'),body('bud1')]
        self.lid=body('lid')
        self.dock=body('dock')
        self.hinge=m.joint('lidhinge').qposadr[0]
        self.pads={m.geom(f'arm{i}_{j}pad').id:2*i+j for i in range(2) for j in range(2)}
        self.arm=set(body(f'arm{i}{k}') for i in range(2) for k in ('','_0','_1'))
        self.lifts=[0.,0.]
        self.peak=0.
        self.touch_lid=False
        self.seated=False
        self.held=0.
        self.valid=True
        self.last=0.
        self.rest=0.
        self.closing=False

    def tick(self):
        m,d=self.m,self.d
        masks=[0,0]
        seated=[False,False]
        clear=True
        for c in d.contact:
            self.peak=max(self.peak,-c.dist)
            a,b=c.geom1,c.geom2
            ba,bb=m.geom_bodyid[a],m.geom_bodyid[b]
            if ba in self.arm: a,b,ba,bb=b,a,bb,ba
            if bb in self.arm:
                clear=False
                if ba==self.lid:
                    self.touch_lid=True
                elif ba in self.buds and b in self.pads:
                    if c.efc_address>=0 and d.efc_force[c.efc_address]>.0005:
                        masks[self.buds.index(ba)] |= 1<<self.pads[b]
                else: self.valid=False
            if ba==self.dock and bb in self.buds: seated[self.buds.index(bb)]=True
            if bb==self.dock and ba in self.buds: seated[self.buds.index(ba)]=True
        origin=d.xpos[self.dock]
        basis=d.xmat[self.dock].reshape(3,3)
        self.errors=[]
        self.angles=[]
        self.depth=[]
        for j,body in enumerate(self.buds):
            p=(d.xpos[body]-origin)@basis
            rot=basis.T@d.xmat[body].reshape(3,3)
            angle=degrees(np.arccos(max(-1.,min(1.,(rot[0,0]+rot[2,1]-rot[1,2]-1)*.5))))
            if masks[j] in (3,12):
                self.lifts[j]=max(self.lifts[j],p[2]-GRIP)
            self.errors.append(hypot(p[0]-(2*j-1)*HALF,p[1]))
            self.angles.append(angle)
            self.depth.append(abs(p[2]-(WELL+.0065)))
        closed=OPEN-d.qpos[self.hinge]
        self.angle=degrees(closed)
        inserted=all(seated) and max(self.errors)<.004 and max(self.depth)<.0018 and max(self.angles)<9
        if inserted and self.angle>80 and clear: self.seated=True
        if self.angle<70 and not self.seated:self.valid=False
        stable=inserted and clear and abs(self.angle)<3 and max(abs(d.qvel[:13]))<.08
        self.rest=self.rest+(d.time-self.last) if stable else 0.
        self.last=d.time

    def score(self):
        ok=self.valid and self.peak<.002 and self.touch_lid and self.seated and min(self.lifts)>.035 and self.rest>=.35
        return dict(ok=bool(ok),liftMm=round(min(self.lifts)*1000,2),seatMm=round(max(self.errors)*1000,3),
                    depthMm=round(max(self.depth)*1000,3),axisDeg=round(max(self.angles),2),lidDeg=round(self.angle,2),
                    lidContact=self.touch_lid,bothSeated=self.seated,stableS=round(self.rest,3),
                    penetrationMm=round(self.peak*1000,3),legal=self.valid)
