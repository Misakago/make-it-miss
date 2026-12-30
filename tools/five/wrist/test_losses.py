"""Synthetic unit checks. No archive access or physical episodes."""
import sys
from pathlib import Path
import unittest
from unittest.mock import Mock
sys.path.insert(0,str(Path(__file__).resolve().parent))
import losses as l


def row(ok,index,**extra):
    h = '0'*64
    r = dict(index=index,seed=index+1,task='cube',shifted=True,policy_sha256=h,views=1,moves=1,
             rgb_sha256=h,action_sha256=h,trace_sha256=h,ok=ok,score=dict(ok=ok),warnings=0,
             arms_hit=False,penetration_mm=0.,seconds=.1,error=None,**extra)
    return dict(r,row_sha256=l.digest(l.encode(r)))


class Losses(unittest.TestCase):
    def test_census(self):
        logs = [row(True,0),row(False,1),row(False,2)]
        raw = b''.join(map(l.encode,logs))
        blob = l.compress(raw)
        root = Mock()
        root.__truediv__ = Mock(return_value=Mock(read_bytes=lambda:blob))
        failed = [dict(index=i,seed=i+1,error=None) for i in (1,2)]
        stats = dict(failures=failed,n=3,success=1,gzip_sha256=l.digest(blob),rows_sha256=l.digest(raw))
        args = root,'cube-ood',[1,2,3],stats,'0'*64
        self.assertEqual(l.failed_rows(*args),logs[1:])
        stats['failures'] = failed[:1]
        with self.assertRaises(ValueError):
            l.failed_rows(*args)
        stats['failures'] = failed
        stats['rows_sha256'] = '0'*64
        with self.assertRaises(ValueError):
            l.failed_rows(*args)

    def test_intervention_and_order(self):
        first = l.np.full((768,1040,3),125,l.np.uint8)
        first[244:333,100:150,:] = 43
        warp,affine = l.pairs.transform(1)
        r = row(False,0,opening_sha256=l.digest(first),shown_sha256=l.digest(warp(first)),
                intervention=dict(affine=affine))
        ref,_ = l.case(3,'cube-ood',r,first,'archive',None,'hash','scene')
        self.assertEqual(l.ORDER,['v1','v2','v3','v4','sham'])
        self.assertEqual(ref['trial'],1)
        r['shown_sha256'] = l.digest(first)
        with self.assertRaises(ValueError):
            l.case(3,'cube-ood',r,first,'archive',None,'hash','scene')

    def test_disclose_drift(self):
        r = row(False,0)
        events = [[0,'S','a','a'],[0,'M',0],[.62,'S','b','b']]
        live = dict(r,ok=True,events=events,rgb_sha256='1'*64)
        ref = dict(id='case',source=r,draw=3,full_rgb_match=False,group='calibration',
                   archive='fake',cell='cube-ood',trial=1)
        doc = dict(reference=ref,order=['v3','v4','sham'],v3=live,v4=live,
                   sham=dict(live,events=events[:2]+[[.62,'S','c','c']]))
        info = l.describe(doc)
        self.assertEqual(info['rerender_differences'],['ok','rgb_sha256'])
        self.assertFalse(info['same_second_view'])
        self.assertTrue(info['same_first_move'])
        pens = dict(info,id='d2-primary-pens-ood-4279',settled_ms={k:270 for k in ['published',*l.ORDER]})
        body = l.panel([info,pens],False)
        self.assertIn(b'full RGB hash differs',body)
        self.assertIn(b'matching second photograph',body)
        self.assertIn(b'published 270',body)


    def test_secondary_frame_is_checked(self):
        # An in-memory, synthetic two-photo sequence with no robot actions.
        a = l.np.zeros((768,1040,3),l.np.uint8)
        b = a.copy()
        b[23:66,190:424] = 243
        warp,affine = l.pairs.transform(1)
        r = row(False,0,opening_sha256=l.digest(a),shown_sha256=l.digest(warp(a)),
                intervention=dict(affine=affine))
        ref,_ = l.case(3,'cube-ood',r,a,'archive',None,'hash','scene')
        opened = dict(raw=l.digest(a),shown=l.digest(warp(a)),state={})
        events = [[0,'S',l.digest(warp(x)),l.digest(x)] for x in (a,b)]
        trace = l.digest(b''.join(l.pairs.HEADER+warp(x).tobytes() for x in (a,b)))
        run = row(False,0)
        del run['row_sha256']
        run.update(views=2,moves=0,events=events,frames=1+round(l.bench.SETTLE/.01),frames_sha256='0'*64,
                   state_sha256=l.digest(l.encode({})),refused=None,seconds=0,action_sha256=l.digest(b''),
                   rgb_sha256=l.digest(warp(a).tobytes()+warp(b).tobytes()),trace_sha256=trace)
        run['row_sha256'] = l.digest(l.encode(run))
        doc = dict(reference=ref,opening=opened,order=l.ORDER,**dict.fromkeys(l.ORDER,run))
        def archive(tamper):
            buf = l.BytesIO()
            with l.ZipFile(buf,'w') as z:
                l.frame(z,'opening.png',a)
                l.frame(z,'delivered.png',warp(a))
                for k in l.ORDER:
                    l.frame(z,k+'/01.png',b)
                    l.frame(z,k+'/01-delivered.png',b if tamper else warp(b))
                l.cue.put(z,'record.json',l.encode(doc))
            return buf.getvalue()
        with unittest.mock.patch.object(l,'setup',return_value=(opened,warp)):
            args = ref,a,dict.fromkeys(l.ORDER,'0'*64),False
            self.assertEqual(l.inspect(archive(False),*args),doc)
            with self.assertRaisesRegex(ValueError,'Changed camera input'):
                l.inspect(archive(True),*args)


if __name__=='__main__':
    unittest.main()
