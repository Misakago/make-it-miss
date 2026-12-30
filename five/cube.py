"""Quarter-turn benchmark. Hold the lower two layers and rotate the upper face.

The free object has a single mechanical degree of freedom, not a full cube
puzzle. Its upper side stickers initially match the next positive quarter
turn. No joint limits, detents, external supports, motors or welds on the
object. Only a passive friction loss and viscous damping oppose rotation.

Regular starts use a 57 mm, 80 g cube with 18 mN m hinge friction and
1.5 mN m s/rad damping. Independent uniform offsets extend to 42 mm in X
and 22 mm in Y. The shifted distribution adds a 5–52 mm radial offset and samples
54.5–59.5 mm, 65–98 g, 12–42 mN m and 0.8–2.6 mN m s/rad. Both distributions
use yaw in [-45,45] degrees. World Z points up and the table is at Z=0.
"""
from math import acos, atan2, degrees, dist, pi
import numpy as np
from robot import box


def stickers(side,upper):
    d=side/3
    h=d/2-.00085
    edge=side/2+.00006
    stickers=[]
    def sticker(p,w,color):
        xyz=' '.join(map(str,p))
        half=' '.join(map(str,w))
        stickers.append(box(('cap' if upper else 'tile')+str(len(stickers)),xyz,half,color,
                            'mass="0" contype="0" conaffinity="0"'))
    colors=['.78 .12 .10','.07 .19 .75','.92 .36 .07','.07 .64 .23']
    for u in [-d,0,d]:
        if upper:
            for v in [-d,0,d]:sticker([u,v,d/2-.00016],[h,h,.0001],'.95 .80 .035')
        for i in range(4):
            for v in ([0] if upper else [-d/2,d/2]):
                flip=i%2
                w=[.0001,h,h] if not flip else [h,.0001,h]
                xy=[edge*(1 if i<2 else -1),u]
                if flip:xy.reverse()
                sticker([*xy,v],w,colors[(i+int(upper))%4])
    return ''.join(stickers)


def scene(rng: np.random.Generator,ood: bool)->str:
    u=rng.uniform
    x,y,a=u([-1,-1,-1],[1,1,1])*[.042,.022,pi/4]
    if ood:
        theta = u(-pi,pi)
        x,y = np.array([x,y])+u(.005,.052)*np.array([np.cos(theta),np.sin(theta)])
    side,mass,friction,damping=(u([.0545,.065,.012,.0008],[.0595,.098,.042,.0026])
                                if ood else (.057,.080,.018,.0015))
    h=side/2
    base=box('base','0 0 0',f'{h} {h} {side/3-.00025}', '.035 .035 .035',f'mass="{mass*2/3}"')
    top=box('top','0 0 0',f'{h} {h} {side/6-.00025}', '.035 .035 .035',f'mass="{mass/3}"')
    return f"""
      <body name="cube" pos="{x} {y} {side/3}" euler="0 0 {a}">
         <freejoint name="cube_free"/>
         {base}{stickers(side,False)}
         <body name="cap" pos="0 0 {h}">
            <joint name="face" type="hinge" axis="0 0 1" frictionloss="{friction}" damping="{damping}"
              solreffriction=".003 1" solimpfriction=".95 .995 .001"/>
            {top}{stickers(side,True)}
         </body>
      </body>"""


def yaw(q):
    w,x,y,z=q
    return degrees(atan2(2*(w*z+x*y),1-2*(y*y+z*z)))


class Judge:
    """Private 100 Hz assessment. Never called by or returned to the policy.

    >=70 degrees of net rotation must occur while both pairs hold their
    assigned layers at consecutive samples. Limit base motion to 8 mm
    and 8 degrees throughout. Require 0.2 s of hands-off rest on the table
    within 3 degrees of the absolute face target and 5 mm / 5 degrees of
    the original base pose. An extra full revolution does not count.
    """
    def __init__(self,m,d,rng,ood):
        self.d=d
        self.q=d.joint('cube_free').qpos
        self.start=m.qpos0[m.jnt_qposadr[m.joint('cube_free').id]:][:7]
        self.initial_yaw=yaw(self.start[3:])
        self.angle=d.joint('face').qpos
        self.speed=d.joint('face').qvel
        self.twist=0.
        self.peak_move=self.peak_yaw=self.peak_tilt=0.
        self.last=None
        self.rest=None
        self.rest_s=0.
        self.base=m.geom('base').id
        self.top=m.geom('top').id
        self.floor=m.geom('table').id
        self.objects={self.base,self.top}
        self.pairs={tuple(sorted((m.geom(f'arm{i}_{s}pad').id,part)))
                    for i,part in enumerate([self.top,self.base]) for s in [0,1]}
        self.floor_pair=tuple(sorted((self.floor,self.base)))

    def tick(self):
        t=self.d.time
        if self.last and t<=self.last[0]:return
        pairs=set()
        for c in self.d.contact:
            if c.efc_address>=0 and c.dist<=0 and self.d.efc_force[c.efc_address]>0:
                pairs.add(tuple(sorted((c.geom1,c.geom2))))
        angle=degrees(self.angle[0])
        held=self.pairs.issubset(pairs)
        continuous=self.last is not None and t-self.last[0]<=.012001
        if continuous and held and self.last[2]:
            self.twist+=angle-self.last[1]
        self.last=(t,angle,held)
        move=1000*dist(self.q[:3],self.start[:3])
        turn=abs((yaw(self.q[3:])-self.initial_yaw+180)%360-180)
        tilt=degrees(acos(max(-1.,min(1.,1-2*(self.q[4]**2+self.q[5]**2)))))
        self.peak_move=max(self.peak_move,move)
        self.peak_yaw=max(self.peak_yaw,turn)
        self.peak_tilt=max(self.peak_tilt,tilt)
        clear=self.floor_pair in pairs and not any(self.objects.intersection(p) for p in pairs-{self.floor_pair})
        if (clear and abs(angle-90)<=3 and abs(self.speed[0])<.10 and max(move,turn,tilt)<=5):
            if not continuous or self.rest is None:self.rest=t
            self.rest_s=t-self.rest
        else:
            self.rest=None
            self.rest_s=0.

    def score(self)->dict:
        self.tick()
        ok=(self.twist>=70 and max(self.peak_move,self.peak_yaw,self.peak_tilt)<=8
            and self.rest_s>=.2-1e-9)
        return dict(ok=bool(ok),face_deg=round(degrees(self.angle[0]),3),
                    gripped_deg=round(self.twist,3),peak_move_mm=round(self.peak_move,3),
                    peak_yaw_deg=round(self.peak_yaw,3),peak_tilt_deg=round(self.peak_tilt,3),
                    settled_s=round(self.rest_s,3))
