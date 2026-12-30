"""Generic Cartesian servo rig. The two jaws close along the local X axis.

World coordinates in metres, radians and seconds. The target is the midpoint
between the two contact pads. Positive roll tips the upper wrist toward
local -Y, after yaw around world Z. The rear wrist has no roll joint.
"""
from math import isfinite, pi
import numpy as np

# Each row is x, y, z, yaw, full gap, roll.
HOME = ((.245,.16,.17,0,.106,0),(0,.196,.020,0,.106,0))

def box(name,xyz,half,rgba,extra=''):
    return f'<geom name="{name}" type="box" pos="{xyz}" size="{half}" rgba="{rgba} 1" {extra} />'

def hands(mu):
    xml,act=[],[]
    for i,home in enumerate(HOME):
        base=f'arm{i}'
        center=' '.join(str(v) for v in home[:3])
        xml.append(f'<body name="{base}" pos="{center}">')
        palm='0 0 .060' if not i else '0 .080 0'
        inert='0 0 .069' if not i else '0 .095 0'
        xml.append(f'<inertial pos="{inert}" mass=".45" diaginertia=".001 .0014 .0015"/>')
        for k,axis in zip('xyzar' if not i else 'xyza',['1 0 0','0 1 0','0 0 1','0 0 1','1 0 0']):
            joint=base+k
            yaw=k in 'ar'
            kind='hinge' if yaw else 'slide'
            xml.append(f'<joint name="{joint}" type="{kind}" axis="{axis}"/>')
            kp,kv,f=(32,.45,3.5) if yaw else (12000,145,100)
            if k=='r':kp,kv,f=110,1.1,6
            act.append(f'<position joint="{joint}" kp="{kp}" kv="{kv}" forcerange="-{f} {f}"/>')
        color='.35 .40 .45' if not i else '.52 .58 .64'
        xml.append(box(base+'palm',palm,'.077 .015 .012',color))
        xyz='0 0 .124' if not i else '0 .155 0'
        half='.015 .015 .054' if not i else '.015 .060 .012'
        xml.append(box(base+'wrist',xyz,half,color))
        for side,sg in enumerate((-1,1)):
            finger=f'{base}_{side}'
            xml.append(f'<body name="{finger}" pos="{sg*.053} 0 0">')
            com='0 0 .022' if not i else '0 .030 0'
            xml.append(f'<inertial pos="{com}" mass=".040" diaginertia=".000028 .000024 .000020"/>')
            xml.append(f'<joint name="{finger}" type="slide" axis="{sg} 0 0" range="-.053 .009"/>')
            act.append(f'<position joint="{finger}" kp="2600" kv="18" forcerange="-10 10"/>')
            # The two contact surfaces are x = +/- gap/2. Palm and links also collide.
            xyz=f'{sg*.005} 0 0'
            half='.005 .009 .006' if not i else '.005 .017 .011'
            xml.append(box(finger+'pad',xyz,half,'.16 .17 .19',f'condim="4" friction="{mu} .005 .0001" priority="1"'))
            xyz=f'{sg*.0055} 0 .027' if not i else f'{sg*.0055} .042 0'
            half='.004 .008 .022' if not i else '.004 .026 .008'
            xml.append(box(finger+'stem',xyz,half,'.68 .70 .72'))
            xml.append('</body>')
        xml.append('</body>')
    return ''.join(xml),''.join(act)


def xml(objects:str, grip:float=.96, dt:float=.002)->str:
    arms,act=hands(grip)
    return f"""<mujoco>
    <compiler angle="radian"/>
    <visual>
      <global offwidth="1040" offheight="768"/>
      <quality offsamples="2"/>
      <headlight ambient=".55 .55 .55" diffuse=".16 .16 .16" specular=".03 .03 .03"/>
    </visual>
    <option timestep="{dt}" integrator="implicitfast" cone="elliptic" impratio="10" gravity="0 0 -9.81" iterations="50" tolerance="1e-9"/>
    <default><geom condim="3" friction=".46 .002 .0001" solref=".003 1" solimp=".94 .985 .001"/></default>
    <worldbody>
      <light pos=".20 -.24 1.2" dir="-.20 .24 -1.2" directional="true" diffuse=".34 .34 .34" specular=".04 .04 .04"/>
      <camera name="overhead" pos="0 0 .78" projection="orthographic" fovy=".384"/>
      <geom name="table" type="plane" size=".27 .202 .01" rgba=".68 .68 .68 1"/>
      {objects}
      {arms}
    </worldbody>
    <actuator>{act}</actuator>
    </mujoco>"""


class Arm:
    """Finite-force position servos with a smooth quintic setpoint.

    Only ctrl changes. The other robot maintains its last reference.
    The observer runs at segment boundaries and every 10 ms, never twice
    at a shared boundary. A short final partial interval is allowed.
    """
    def __init__(self,m,d,observer=None,guard=None):
        import mujoco as mj
        self._step = mj.mj_step
        self._guard = guard
        self._model,self._data,self._observer=m,d,observer
        self._targets=np.array(HOME)
        self._dt=m.opt.timestep
        self._stride=max(1,round(.01/self._dt))
        self._observed=None

    def _notify(self):
        if self._observer is not None and self._observed!=self._data.time:
            self._observed=self._data.time
            self._observer()

    def move(self,arm,x,y,z,yaw,gap,seconds,roll=0.):
        if arm not in (0,1) or not all(map(isfinite,(x,y,z,yaw,gap,seconds,roll))):
            raise ValueError("Invalid arm or non-finite target")
        if not 0<=gap<=.124 or not 0<seconds<=120 or abs(yaw)>2*pi or abs(roll)>pi/2+1e-8:
            raise ValueError("Target outside actuator limits")
        if arm and roll!=0:
            raise ValueError("The rear gripper only has a yaw axis")
        start=self._targets[arm]
        end=np.array([x,y,z,yaw,gap,roll])
        n=max(1,round(seconds/self._dt))
        t=np.arange(1,n+1)/n
        w=t*t*t*(10+t*(-15+6*t))
        path=(start-HOME[arm])+(end-start)*w[:,None]
        path[:,4]*=.5
        order=[0,1,2,3,4,4] if arm else [0,1,2,3,5,4,4]
        ctrl=self._data.ctrl[7:] if arm else self._data.ctrl[:7]
        self._notify()
        for i,p in enumerate(path[:,order],1):
            ctrl[:]=p
            self._step(self._model,self._data)
            if self._guard is not None:self._guard()
            if i%self._stride==0:self._notify()
        self._notify()
        self._targets[arm]=end
