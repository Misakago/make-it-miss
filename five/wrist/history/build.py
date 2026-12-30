from pathlib import Path
import hashlib
from difflib import unified_diff

HERE=Path(__file__).resolve().parent

def save(name,b):
    path=HERE/name
    if path.exists():
        assert path.read_bytes()==b
    else:path.write_bytes(b)
    print(name,len(b),hashlib.sha256(b).hexdigest())
src=next(p/'five/frontier/policy.py' for p in HERE.parents if (p/'five/frontier/policy.py').is_file()).read_bytes()
assert len(src)==4740
save('original.py',src)
a=src.decode('utf8')
a=a.replace('  # Complex XY in mm. The overhead camera sees two pixels per mm.', '  # Camera XY in mm.')
a=a.replace('  def xy(u,v):return (u-519.5+1j*(383.5-v))/2','''  O=T=0
  def xy(u,v):return ((u-519.5+1j*(383.5-v))/2-O)*R(-T)''').replace('-n.radians(d)','-n.radians(d)-T')
a=a.replace('  # The filled outline points to the head. The offset stem selects the well.', '''  # Move the palm into view. Measure its center and yaw.
  long=any(max(c.minAreaRect(f)[1])>190 for f in F)
  if long or len(F)<2:
    go(0,135,0,52,.62)
    diff=c.absdiff(im,see()).max(2)
    p,a=box(max(parts((diff>12).astype(n.uint8)),key=c.contourArea))
    T=a%(2*H)-H
    O=p-135j*R(T)

  # Earbuds''')
a=a.replace('  # Lift above the first marker before rolling the second one upright.','  # Markers').replace('  if any(max(c.minAreaRect(f)[1])>190 for f in F):','  if long:')
a=a.replace('  # Brace the cube from behind while the upper fingers turn the face.','  # Cube')
save('A.py',a.encode('utf8'))
b=a.replace('    O=p-135j*R(T)','    O=p')
save('B.py',b.encode('utf8'))
q=b.replace('    diff=c.absdiff(im,see()).max(2)\n    p,a=box(max(parts((diff>12).astype(n.uint8)),key=c.contourArea))','''    palm=c.inRange(c.cvtColor(see(),c.COLOR_RGB2HSV),(92,30,30),(118,80,255))
    p,a=box(max(parts(palm),key=c.contourArea))''')
save('C.py',q.encode('utf8'))
save('sham.py',q.replace('    O=p\n','    O=p\n    O=T=0\n').encode('utf8'))
