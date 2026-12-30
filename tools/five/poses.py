"""Read-only MuJoCo observer and lossless, deterministic R5V1 serializer."""
from __future__ import annotations

import gzip
import hashlib
import json
from pathlib import Path
import struct

import mujoco as mj
import numpy as np


_KINDS = {int(getattr(mj.mjtGeom, 'mjGEOM_'+kind.upper())): kind for kind in
          ('plane', 'box', 'capsule', 'cylinder', 'sphere', 'ellipsoid')}


def _digest(data):
    return hashlib.sha256(data).hexdigest()


def _require(cond, text):
    if not cond:
        raise ValueError(text)


def _description(m):
    geoms = []
    for i in range(m.ngeom):
        g = m.geom(i)
        typ = _KINDS.get(int(m.geom_type[i]))
        _require(typ, 'Unsupported primitive '+g.name)
        mat = int(m.geom_matid[i])
        color = m.geom_rgba[i]
        if mat >= 0 and np.array_equal(color, np.float32([.5,.5,.5,1])):
            color = m.mat_rgba[mat]
        rotation = np.empty(9)
        mj.mju_quat2Mat(rotation, m.geom_quat[i])
        geoms.append(dict(name=g.name, body=int(m.geom_bodyid[i]), type=typ,
                          size=m.geom_size[i].tolist(), rgba=color.tolist(),
                          pos=m.geom_pos[i].tolist(), mat=rotation.tolist()))
    return dict(bodies=[m.body(i).name for i in range(m.nbody)], geoms=geoms,
                timestep=float(m.opt.timestep), mujoco=mj.__version__)


class Recorder:
    """Call recorder(m, d) after forward kinematics at each observation."""
    def __init__(self, *, check=True):
        self.check = check
        self.frames = 0
        self._raw = bytearray()

    def __call__(self, m, d):
        if not self.frames:
            self._model = _description(m)
            self._ids = m.geom_bodyid.copy()
            self._local = m.geom_pos.copy()
            self._basis = np.array([g['mat'] for g in self._model['geoms']]).reshape(-1,3,3)
            self._row = np.empty(1 + m.nbody*12, dtype='<f8')
            self._xyzr = self._row[1:].reshape(m.nbody,12)
            self.start = float(d.time)
        self._row[0] = d.time
        self._xyzr[:, :3] = d.xpos
        self._xyzr[:, 3:] = d.xmat
        _require(np.isfinite(self._row).all(), 'Non-finite frame')
        _require(self._xyzr[0, 3] == 1, 'Observe after MuJoCo forward kinematics')
        if self.check:
            # Independently verify that factoring out static mesh transforms
            # is valid for every observed geom, including palm and fingertip.
            rotations = d.xmat[self._ids].reshape(-1,3,3)
            centers = d.xpos[self._ids] + (rotations @ self._local[...,None])[...,0]
            _require(np.max(np.abs(centers-d.geom_xpos)) < 1e-10, 'Geometry moved within a body')
            _require(np.max(np.abs(rotations @ self._basis-d.geom_xmat.reshape(-1,3,3))) < 1e-10,
                     'Geometry rotated within a body')
        if self.frames and d.time == self.end:
            _require(self._raw[-self._row.nbytes:] == self._row.tobytes(), 'Conflicting frame times')
            return
        _require(not self.frames or d.time > self.end, 'Expected increasing times')
        self.end = float(d.time)
        self.frames += 1
        self._raw.extend(self._row.tobytes())

    def save(self, path, meta=None):
        _require(self.frames, 'No observations')
        header = dict(self._model, frames=self.frames, meta={} if meta is None else meta,
                      frames_sha256=_digest(self._raw))
        text = json.dumps(header, sort_keys=True, separators=(',',':'), allow_nan=False).encode()
        text += b' ' * (-len(text) % 8)
        target = Path(path)
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open('wb') as stream:
            with gzip.GzipFile(filename='', fileobj=stream, mode='wb', compresslevel=6, mtime=0) as writer:
                writer.write(struct.pack('<4sI',b'R5V1',len(text)))
                writer.write(text)
                writer.write(self._raw)
        return dict(sha256=_digest(target.read_bytes()), frames_sha256=header['frames_sha256'],
                    frames=self.frames, duration=self.end-self.start, bytes=target.stat().st_size)


def read(path, sha256=None):
    """Return the static metadata and the original time / body float64 rows."""
    blob = Path(path).read_bytes()
    _require(sha256 is None or _digest(blob)==sha256, 'File digest mismatch')
    data = gzip.decompress(blob)
    magic, size = struct.unpack_from('<4sI',data)
    _require(magic==b'R5V1' and size%8==0, 'Bad replay header')
    header = json.loads(data[8:8+size])
    raw = memoryview(data)[8+size:]
    _require(_digest(raw)==header['frames_sha256'], 'Frame digest mismatch')
    frames = np.frombuffer(raw,'<f8').reshape(header['frames'],1+12*len(header['bodies']))
    _require(np.isfinite(frames).all() and np.all(np.diff(frames[:,0])>0), 'Bad replay timeline')
    return header, frames


if __name__ == '__main__':
    import sys
    header, rows = read(*sys.argv[1:])
    print(json.dumps(dict(frames=len(rows), duration=rows[-1,0]-rows[0,0],
                          frames_sha256=header['frames_sha256'])))
