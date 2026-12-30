"""Measure repeated OpenGL reads in the 20 non-identical opening groups.

This is a diagnostic after the first stress run. It cannot recover old pixel
differences. It does not execute a policy or contribute to a pass count.
"""
import json
from pathlib import Path
import sys

import numpy as np

FIVE = Path(__file__).resolve().parents[2]/'five'
sys.path.insert(0, str(FIVE))
import bench
from freeze import TASKS, digest


def measure(cam, task, problem):
    frames, worlds, changes = {}, set(), 0
    for _ in range(8):
        m, d, _ = bench.world(task, True, problem['seed'])
        worlds.add(digest(np.r_[d.qpos, d.qvel, d.xpos.ravel(), d.geom_xpos.ravel(),
                                m.cam_pos.ravel(), m.cam_quat.ravel()]))
        ref = cam(m,d).copy()
        frames[digest(ref)] = ref
        for _ in range(3):
            current = cam(m,d).copy()
            changes += int(digest(current) != digest(ref))
            frames[digest(current)] = current
    first = next(iter(frames.values())).astype(np.int16)
    worst = []
    for frame in frames.values():
        diff = np.abs(frame.astype(np.int16) - first).max(-1)
        worst.append((int(np.sum(diff>0)), int(diff.max()), int(np.sum(diff>1))))
    original = set(problem['opening_sha256'].values())
    return dict(task=task, index=problem['index'], worlds=len(worlds), variants=len(frames),
                same_world_changes=changes, original_match=len(original.intersection(frames)),
                original_variants=len(original), worst=np.max(worst, axis=0).tolist())


def main():
    report = json.loads((FIVE/'evidence/stress-original/diagnostic.json').read_bytes())
    camera = bench.Camera()
    try:
        rows = [measure(camera, task, row) for task in TASKS
                for row in report['opening_mismatches'] if row['task']==task]
        print(json.dumps(rows, indent=2))
    finally:
        camera.close()


if __name__ == '__main__':
    main()
