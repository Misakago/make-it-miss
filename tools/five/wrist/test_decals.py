"""Small synthetic tests for the fixed visual intervention."""
from pathlib import Path
import sys
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parent))
import decals as d


class Decals(unittest.TestCase):
    def setUp(self):
        self.rgb = d.np.full((768,1040,3),175,d.np.uint8)

    def test_geometry(self):
        xy = d.center(self.rgb)
        self.assertEqual(xy,[48,720])
        for r,n,area in ((20,1257,1200),(27,2289,2212),(32,3209,3118)):
            edit = d.paint(self.rgb,xy,r)
            self.assertTrue(d.np.all(edit[720,48+r]==d.COL))
            self.assertTrue(d.np.all(edit[720,49+r]==175))
            self.assertTrue(d.np.all(self.rgb==175))
            d.observation(self.rgb,edit,xy,r,[True,n])
            self.assertEqual(d.footprint()['r'+str(r)],dict(pixels=n,contour=area))

    def test_no_relocation(self):
        xy = d.center(self.rgb)
        blocked = self.rgb.copy()
        blocked[680,8] = [175,175,181] # outside the disk, on the guard
        self.assertEqual(d.center(blocked),[64,720])
        self.assertTrue(d.np.array_equal(d.paint(blocked,xy,32),blocked))
        self.assertFalse(d.np.array_equal(d.paint(self.rgb,xy,32),self.rgb))
        self.assertTrue(d.np.array_equal(d.paint(self.rgb,None,32),self.rgb))
        self.assertTrue(d.np.array_equal(d.paint(self.rgb,xy,0),self.rgb))

    def test_background_limits_and_scan(self):
        for g,want in ((129,False),(130,True),(224,True),(225,False)):
            self.rgb.fill(g)
            self.assertEqual(d.clear(self.rgb,[48,720]),want)
        self.assertIsNone(d.center(self.rgb))
        self.rgb[344:425,952:1033] = [171,175,176]
        self.assertEqual(d.center(self.rgb),[992,384])
        self.rgb[384,992,0] = 170
        self.assertIsNone(d.center(self.rgb))

    def test_catches_tampering(self):
        edit = d.paint(self.rgb,[48,720],27)
        with self.assertRaisesRegex(ValueError,'count'):
            d.observation(self.rgb,edit,[48,720],27,[True,0])
        edit[0,0,0] = 191
        with self.assertRaisesRegex(ValueError,'Unexpected'):
            d.observation(self.rgb,edit,[48,720],27,[True,2289])

    def test_order(self):
        starts = [d.order(i)[0] for i in range(64)]
        for k in d.RADII:
            self.assertEqual(starts.count(k),16)
        self.assertEqual(d.order(1),['r20','r27','r32','native'])

    def test_paired_counting(self):
        rows = []
        for i in range(4):
            modes = {k:dict(ok=(i%2==0 if k=='native' else i<2),error=None,
                           action_sha256='x' if k=='native' else 'y') for k in d.RADII}
            rows.append(dict(task=d.TASKS[0],index=i,xy=None,replay=dict.fromkeys(d.RADII,True),
                         observations={k:[[False,0]] for k in d.RADII},**modes))
        report = d.describe(rows,[dict(native=None)]*4)[d.TASKS[0]]
        self.assertEqual(report['skipped_center'],list(range(4)))
        cell = report['conditions']['r32']
        self.assertEqual(cell['gains'],[1])
        self.assertEqual(cell['losses'],[2])
        self.assertEqual(cell['visible'],0)


if __name__=='__main__':
    unittest.main()
