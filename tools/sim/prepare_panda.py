"""Rebuild the self-contained, collision-only MJCF from MuJoCo Menagerie."""

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import struct
import time
import urllib.request
import xml.etree.ElementTree as ET


REVISION = '0b8773ab17a2472e819ac366cd9f73d4df352435'
URL = f'https://raw.githubusercontent.com/google-deepmind/mujoco_menagerie/{REVISION}/franka_emika_panda/'
DEST = Path(__file__).resolve().parents[2] / 'public' / 'physics'


def fetch(name):
    for attempt in range(4):
        try:
            with urllib.request.urlopen(URL + name, timeout=20) as res:
                return res.read()
        except OSError:
            if attempt == 3:
                raise
            time.sleep(1 + attempt)


def inline(mesh):
    name = mesh.attrib.pop('file')
    data = fetch('assets/' + name)
    if name.endswith('stl'):
        points = [face[i:i+3] for face in struct.iter_unpack('<12fH', data[84:])
                  for i in (3, 6, 9)]
    else:
        points = [tuple(map(float, line.split()[1:4]))
                  for line in data.splitlines() if line.startswith(b'v ')]
    # MuJoCo uses the hull for collision. Let its compiler build that hull
    # directly from the original vertices, omitting all render-only data.
    mesh.set('vertex', ' '.join(f'{x:.9g}' for p in sorted(set(points)) for x in p))


def prepare():
    DEST.mkdir(parents=True, exist_ok=True)
    root = ET.fromstring(fetch('panda.xml'))
    (DEST / 'LICENSE').write_bytes(fetch('LICENSE'))
    root.remove(root.find('keyframe'))
    root.find('compiler').attrib.pop('meshdir')
    for parent in root.iter():
        for el in list(parent):
            if el.tag == 'material' or el.get('class') == 'visual':
                parent.remove(el)
    keep = {g.get('mesh') for g in root.iter('geom')}
    for el in list(root.find('asset')):
        if el.get('name', Path(el.get('file')).stem) not in keep:
            root.find('asset').remove(el)
    with ThreadPoolExecutor(6) as pool:
        list(pool.map(inline, root.iter('mesh')))
    for m in root.iter('mesh'):
        if m.get('name') is None:
            m.set('name', 'finger_0')
    ET.indent(root)
    about = f'''<!--
  Derived from Google DeepMind MuJoCo Menagerie, Apache-2.0 (see LICENSE).
  {URL}panda.xml
  Modified: omitted visual assets and home keyframe, inlined collision vertices.
  The simulation adds task geometry, contact settings and a tool site at runtime.
-->
'''
    (DEST / 'panda.xml').write_text(about + ET.tostring(root, encoding='unicode') + '\n',
                                    encoding='utf-8')


if __name__ == '__main__':
    prepare()
