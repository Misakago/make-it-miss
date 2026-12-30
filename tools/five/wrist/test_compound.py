"""Two development seeds with one isolated worker at a time. Never open the paired archive."""
from contextlib import closing, redirect_stdout
from copy import deepcopy
from io import StringIO
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from zipfile import BadZipFile, ZipFile

sys.dont_write_bytecode = True
sys.path.insert(0,str(Path(__file__).resolve().parent))
import compound as c
from compound import digest,encode,p


def dev_refs():
    """Calibration alone on two non-study inputs. No search or outcome filtering."""
    refs = {}
    with closing(c.bench.Camera()) as camera,c.isolated() as worker:
        for task,seed in [('earbuds',0),('shoves',1)]:
            warp,affine = p.transform(seed)
            first,images = p.opening(camera,task,seed,warp)
            r,_ = p.play(task,0,seed,worker,camera,first,images,warp)
            refs[task] = [dict(task=task,index=0,seed=seed,affine=affine,opening=first,
                               wrist=r,history=c.history(r),pair_sha256=digest(b'development '+task.encode()))]
    return refs


class Compound(unittest.TestCase):
    def setUp(self):
        parent = p.ROOT/'.tmp/wrist-compound'
        parent.mkdir(parents=True,exist_ok=True)
        temp = TemporaryDirectory(dir=parent)
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)

    def test_only_sealed_sources(self):
        self.assertEqual(c.method()['controller'],dict(bytes=4796,sha256=c.PIN))
        with patch.object(c,'PRIOR',self.folder),patch.object(p,'report') as reader:
            with self.assertRaisesRegex(ValueError,'sealed'):
                c.source('f'*64,None,False)
            with self.assertRaisesRegex(ValueError,'method'):
                c.source('f'*64,'0'*64,False)
            reader.assert_not_called()

    def test_missing_and_changed_images(self):
        def item(i,ok,seen=True):
            return dict(index=i,seed=i,task='shoves',ok=ok,views=int(seen),moves=int(seen),
                        seconds=1. if seen else None,score={},error=None if ok else 'camera',
                        rgb_sha256='a'*64,action_sha256='b'*64)
        refs,docs = [],[]
        for i,(a,b) in enumerate([(1,1),(0,1),(1,0),(0,0)]):
            ref = dict(wrist=item(i,bool(a)),opening={'shown':'a','raw':'b'},index=i)
            doc = dict(combined=item(i,bool(b),i != 3),before=None,audit=None,
                       opening={'shown':'c','raw':'b'} if i != 3 else None)
            refs.append(ref)
            docs.append(doc)
            self.assertTrue(c.retain(doc,ref))
        with patch.object(p.crosscheck,'physical',return_value=None):
            totals = c.tally('shoves',refs,docs)
        self.assertEqual((totals['n'],totals['gains'],totals['losses'],totals['neither']),(4,1,1,1))
        self.assertEqual(totals['comparisons']['archived_to_new_shown'],
                         dict(same=0,changed=3,unavailable_indices=[3]))
        self.assertEqual(totals['combined']['no_moves'],1)
        self.assertEqual(totals['comparisons']['actions']['same'],4)
        refs[0]['index'] = 2
        self.assertFalse(c.retain(docs[0],refs[0]))

    def test_first_different_request(self):
        move = [0.,'M',0,0.,.1,.2,.3,.04,.5,.6]
        row = dict(events=[[0.,'S','image1','raw1'],move,[.5,'S','image2','raw2']])
        before = c.history(row)
        row['events'][1][3] = -0.
        row['events'].pop()
        after = c.history(row)
        self.assertEqual(c.first_change(before['moves'],after['moves']),0)
        self.assertEqual(c.first_change(before['views'],after['views']),1)
        self.assertIsNone(c.first_change(before['views'],before['views']))

    def test_local_pipeline(self):
        plan = dict(method=c.method(True),development=True,source_summary_sha256=digest(b'pilot'))
        stamp = digest(encode(plan))
        refs = dev_refs()
        work,out = self.folder/'scratch',self.folder/'archive'
        (work/'captures').mkdir(parents=True)
        with patch.object(c,'COUNT',1),redirect_stdout(StringIO()):
            c.run(work,plan,refs,1)
            with patch.object(c,'ProcessPoolExecutor',side_effect=AssertionError('unexpected rerun')):
                c.run(work,plan,refs,1)
            result = c.archive(work,out,plan,refs)
            summary_sha = digest((out/'summary.json').read_bytes())
            self.assertEqual(result,c.report(out,plan,refs,expected=summary_sha,pixels=True,states=True))
            self.assertEqual(result['added_episodes'],2)
            for task in c.TASKS:
                ref = refs[task][0]
                with ZipFile(out/c.archive_name(task,0)) as z:
                    doc = json.loads(z.read('record.json'))
                self.assertEqual(doc['before'],ref['opening']['state'])
                self.assertEqual(doc['combined']['policy_sha256'],c.PIN)
                self.assertGreater(doc['combined']['views'],0)
                self.assertEqual(doc['combined']['events'][0][2],doc['opening']['shown'])
                self.assertEqual(doc['before']['integration_sha256'],doc['after']['integration_sha256'])
                self.assertEqual(doc['before']['model_sha256'],doc['after']['model_sha256'])
                if task == 'earbuds':
                    self.assertGreater(doc['pixels_changed']['raw'],0)
                    self.assertGreater(doc['pixels_changed']['shown'],0)
                else:
                    self.assertEqual(doc['pixels_changed'],dict(raw=0,shown=0))
                    self.assertNotEqual(doc['before']['pending'],doc['after']['pending'])
                wrong = deepcopy(doc)
                wrong['affine'][0][2] += .01
                del wrong['record_sha256']
                wrong['record_sha256'] = digest(encode(wrong))
                with self.assertRaisesRegex(ValueError,'calibration'):
                    c.validate(wrong,ref,stamp,c.PIN)
                with self.assertRaisesRegex(ValueError,'Source'):
                    c.validate(doc,dict(ref,pair_sha256='0'*64),stamp,c.PIN)
            with self.assertRaisesRegex(ValueError,'summary'):
                c.report(out,plan,refs,expected='c'*64)
            broken = work/c.archive_name('shoves',0)
            broken.write_bytes(b'incomplete')
            with self.assertRaises(BadZipFile):
                c.run(work,plan,refs,1)


if __name__ == '__main__':
    unittest.main()
