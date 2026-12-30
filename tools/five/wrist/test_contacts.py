"""Lightweight controls and optional native development trials. No archive required."""
import copy
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

sys.path.insert(0,str(Path(__file__).resolve().parent))
import contacts as c
from contact_monitor import FourPads, Span
from freeze import digest, encode

NATIVE = '--native' in sys.argv
if NATIVE:
    sys.argv.remove('--native')


class TestMonitor(unittest.TestCase):
    def test_gate(self):
        c.pinned()

    def test_duration(self):
        span = Span()
        span.add(1)
        self.assertEqual(span.best,0)
        for i in range(2,27):
            span.add(i)
        self.assertEqual(span.best,50)
        self.assertEqual(span.tail(27),50)
        span.add(29)
        self.assertEqual(span.tail(30),0)
        self.assertEqual(span.tail(31),0)
        self.assertEqual(span.best,50)

    def test_four_pads(self):
        g = FourPads(0)
        for i,(held,angle) in enumerate([(False,10),(True,20),(True,40),(False,43),
                                          (True,80),(True,75),(False,84)]):
            g.step(i,held,angle)
        self.assertEqual(g.closed,2)
        self.assertEqual(g.max_turn,37)
        self.assertEqual(g.support.best,2)

    def test_wire(self):
        a = (1,.2,.3,.4,.5,.6,.7,.8)
        raw = c.COMMAND.pack(*a)
        row = dict(fresh=dict(moves=1,action_sha256=digest(raw)),
                   commands_b64=c.base64.b64encode(raw).decode())
        self.assertEqual(c.commands(row),[a])
        row['commands_b64'] = c.base64.b64encode(b'\0'*len(raw)).decode()
        with self.assertRaises(ValueError):
            c.commands(row)

    @unittest.skipUnless(NATIVE,'Opt in with --native to repeat five development starts')
    def test_loop(self):
        cam = c.bench.Camera()
        worker = c.Worker(c.POLICY,expected_sha256=c.TARGET)
        self.addCleanup(worker.close)
        self.addCleanup(cam.close)
        for task in c.bench.TASKS:
            with self.subTest(task=task), TemporaryDirectory() as tmp:
                old = c.bench.Experiment(task,True,48007,cam).run(worker)
                old['index'] = 0
                old['row_sha256'] = digest(encode(old))
                cell = task+'-ood'
                row = c.measure(cam,worker,old)
                fresh = row['fresh']
                self.assertIsNone(fresh['error'])
                self.assertTrue(fresh['ok'])
                self.assertEqual(fresh['action_sha256'],old['action_sha256'])
                self.assertEqual(fresh['score'],old['score'])
                out = Path(tmp)
                path = out/cell/'0000.json'
                path.parent.mkdir()
                c.preserve(path,encode(row))
                result = c.cell_report(out,cell,[old],work=out,step=1)
                self.assertEqual(result,c.cell_report(out,cell,[old]))
                stats = result['stats']
                key = 'continuous_70_deg' if task=='cube' else 'all_lifts_50_ms'
                self.assertEqual(stats[key],1)
                if task=='shoves':
                    self.assertEqual(stats['both_relifts_50_ms'],1)
                    self.assertEqual(stats['pulses']['full_40ms'],2)
                if task=='earbuds':
                    self.assertEqual(stats['lid_force'],1)
                if task in ('pens','earbuds'):
                    self.assertEqual(stats['positive_end_interval'],1)
                fake = copy.deepcopy(row)
                fake['changed'].append('ok')
                del fake['audit_sha256']
                fake['audit_sha256'] = digest(encode(fake))
                with self.assertRaises(ValueError):
                    c.validate(encode(fake),cell,old)
                fake = copy.deepcopy(row)
                fake['physical']['steps'] += 1
                with self.assertRaises(ValueError):
                    c.physics(fake)


if __name__=='__main__':
    unittest.main()
