"""Synthetic checks. --native adds four conditions per task at development seed 1."""
from contextlib import redirect_stdout
from io import BytesIO, StringIO
import json
import sys
import unittest
from unittest.mock import patch
from zipfile import ZipFile, ZipInfo

if __package__:
    from . import rail as r
else:
    import rail as r
import numpy as np

NATIVE = '--native' in sys.argv
if NATIVE:
    sys.argv.remove('--native')


def memory_check():
    if sys.platform == 'win32':
        import ctypes
        info = (ctypes.c_uint64*8)()
        info[0] = ctypes.sizeof(info)
        if not ctypes.windll.kernel32.GlobalMemoryStatusEx(info) or info[2] <= 1.6*2**30:
            raise unittest.SkipTest('Wait for over 1.6 GiB available RAM before native tests')


class Rail(unittest.TestCase):
    def test_balanced_order(self):
        for j in range(4):
            self.assertEqual(set(r.order(i)[j] for i in range(4)),set(r.CONDITIONS))

    def test_exact_difference_boundary(self):
        a = np.zeros((5,8,3),np.uint8)
        b, mask = a.copy(), np.zeros(a.shape[:2],bool)
        b[2,1,0] = 12
        mask[2,1] = True
        self.assertTrue(r.compare(a,b,mask)['strict'])
        b[3,0,1] = 1
        diff = r.compare(a,b,mask)
        self.assertFalse(diff['strict'])
        self.assertEqual((diff['changed'],diff['xyxy'],diff['outside'],diff['outside_max']),
                         (2,[0,2,1,3],1,1))
        self.assertFalse(r.compare(a,a,mask)['strict'])

    def test_bilinear_support_includes_interpolated_edges(self):
        mask = r.support(0,'native')
        self.assertTrue(900 < mask.sum() < 2100)
        synthetic = np.repeat((mask*255).astype(np.uint8)[:,:,None],3,axis=2)
        rotated = r.transform('calibration',0,synthetic)[0](synthetic)
        warped = r.support(0,'calibration')
        self.assertTrue(np.all(~rotated.any(axis=2) | warped))
        self.assertTrue((warped & ~mask).any())

    def test_outside_drift_never_excludes_a_failure(self):
        trials = []
        for i in (0,1):
            runs = {k:dict(index=i,ok=not k.endswith('_hidden') or i==0,error=None) for k in r.CONDITIONS}
            c = dict(changed=dict(changed=11,strict=i==0,outside=i,outside_max=i),
                     same_commands=False,archive=dict(ok=True,same_commands=True,changed=dict(changed=0)))
            trials.append(dict(index=i,runs=runs,comparisons={m:c for m in r.MODES}))
        result = r.stats(trials)
        for k in r.MODES:
            self.assertEqual(result['visible_to_hidden'][k]['losses'],[1])
            self.assertEqual(result['visible_to_hidden'][k]['non_strict'],[1])
            self.assertEqual(result['conditions'][k+'_hidden']['n'],2)

    @unittest.skipUnless(NATIVE,'Pass --native for development seed 1 only')
    def test_native(self):
        memory_check()
        base = r.FIVE.parent/'.tmp/rail-dev'
        work = base/'checkpoints'
        work.mkdir(parents=True,exist_ok=True)
        refs = []
        for task in r.TASKS:
            model,data,_ = r.bench.world(task,True,1)
            scene = r.capture_once.scene_key(model,data)
            refs.append(dict(task=task,seed=1,index=0,photo={'scene':scene}))
        original = r.record
        def guarded(*args):
            memory_check()
            return original(*args)
        with patch.object(r,'record',guarded):
            r.collect(work,refs)
        # Use the development visible conditions as a fixture. No study files.
        photos = BytesIO()
        with ZipFile(photos,'w') as z:
            for ref in refs:
                key = r.key(ref)
                with ZipFile(work/(key+'.zip')) as archive:
                    z.writestr(ZipInfo(key+'.png'),archive.read('native.png'))
                for mode in r.MODES:
                    row = json.loads((work/f'{key}.{mode}.json').read_bytes())
                    ref[mode] = dict(row,shown_sha256=row['frame_sha256'][0])
                ref['photo'].update(file=key+'.png',rgb_sha256=ref['native']['shown_sha256'])
        plan = dict(tasks=list(r.TASKS),per_task=1,development=True)
        out = base/'fixture'
        with redirect_stdout(StringIO()):
            report = r.report(plan,refs,photos,out,work)
            self.assertEqual(r.report(plan,refs,photos,out),report)
            with self.assertRaises(ValueError):
                r.report(plan,refs,photos,out,expected='changed')
        self.assertEqual(report['episodes'],8)
        for task, summary in report['tasks'].items():
            for key, stats in summary['visible_to_hidden'].items():
                print(task,key,'changed',stats['changed_range'],'outside',stats['outside_pixels'])
                self.assertGreater(stats['changed_range'][0],0)


if __name__ == '__main__':
    unittest.main()
