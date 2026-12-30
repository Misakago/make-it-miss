"""Synthetic checks only. See PAIRS.md for a separate tiny native pilot."""
from copy import deepcopy
from hashlib import sha256
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from zipfile import BadZipFile

sys.dont_write_bytecode = True
sys.path.insert(0,str(Path(__file__).resolve().parent))
import pairs as p
from pairs import digest,encode


def resign(pair):
    # Recalculate enclosing checksums to exercise the inner checks.
    for obj,key in [(pair[k],'row_sha256') for k in p.ARMS]+[(pair,'pair_sha256')]:
        obj.pop(key,None)
        obj[key] = digest(encode(obj))


def synthetic(plan,i=1):
    warp,affine = p.transform(i)
    raw = p.np.zeros((768,1040,3),dtype=p.np.uint8)
    raw[90:117,117:225] = (220,20,80)
    later = p.np.roll(raw,28,axis=1)
    first = (raw,warp(raw))
    second = (later,warp(later))
    state = dict(scene_sha256='1'*64, integration_sha256='2'*64, model_sha256='3'*64, pending=[])
    opening = dict(state=state, raw=digest(raw), shown=digest(first[1]))
    pair = dict(index=i,seed=i,task='letters',protocol_sha256=digest(encode(plan)),
                opening=opening, order=p.order(i), affine=affine)
    command = [0,0.,0.,.15,0.,.08,.2,0.]
    packet = p.cue.MOVE.pack(*command)
    rgb,trace = sha256(),sha256()
    events = []
    for j,(a,b) in enumerate((first,second)):
        events.append([j*.2,'S',digest(b),digest(a)])
        rgb.update(b)
        trace.update(p.HEADER)
        trace.update(b)
        if not j:
            events.append([0.,'M',*command])
            trace.update(b'M'+packet)
    for k in p.ARMS:
        pair[k] = dict(task='letters',shifted=True,index=i,seed=i,ok=False,score={'ok':False},
                       error='Synthetic failure',seconds=.2,penetration_mm=.01,warnings=0,arms_hit=False,
                       policy_sha256=plan['policies'][k]['sha256'],rgb_sha256=rgb.hexdigest(),
                       trace_sha256=trace.hexdigest(),action_sha256=digest(packet),views=2,moves=1,
                       events=deepcopy(events),state_sha256=digest(encode(state)),
                       refused=None,frames=81,frames_sha256='4'*64)
    resign(pair)
    return pair,first,{k:[first,second] for k in p.ARMS}


class TestPairs(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.plan = p.plan(True,True)
        cls.fixture = synthetic(cls.plan)

    def test_pins_and_pilot_separation(self):
        plan = p.plan(False,True)
        self.assertEqual([plan['policies'][k]['bytes'] for k in p.ARMS],[4740,4796])
        self.assertEqual(plan['registration_sha256'],p.REG4)
        self.assertEqual(plan['per_task'],1000)
        self.assertEqual(self.plan['policies']['wrist']['bytes'],4405)
        self.assertEqual(p.receipt(self.plan,None)['seeds'],{k:[0,1] for k in p.TASKS})
        with self.assertRaises(ValueError):
            p.receipt(self.plan,b'{}')
        with self.assertRaises(ValueError):
            p.receipt(plan,None)
        with self.assertRaises(ValueError):
            p.scope(p.WRIST/'paired',self.plan)
        with self.assertRaises(ValueError):
            p.checked(encode(dict(self.plan,per_task=4)),False)
        with self.assertRaises(ValueError):
            p.pinned(p.WRIST/'registration.json',p.REG3)

    def test_independent_exclusions_and_order(self):
        # Invented bytes, never an issued fourth pulse or an official schedule.
        root = 'aa'*32
        used,streams = p.excluded(root)
        self.assertEqual(len(used),205728)
        self.assertEqual(len(streams),8)
        self.assertEqual(streams['1-primary'],'85bed6c783663da70179f70db6235b0ed2df70a6547bd37245a68166db10fee9')
        self.assertEqual(streams['2-camera'],'c98da8b6ef4a6c0c0d63315f3cdd26205e83fc17552b76c7f983431b96df2535')
        seed = p.cue.draw(root,p.DOMAIN,1,used.copy())[0]
        used.add(seed)  # Force a rejection of the first candidate.
        ids = p.cue.draw(root,p.DOMAIN,10,used.copy())
        self.assertFalse(used.intersection(ids))
        p.crosscheck_ids(root,used.copy(),ids)
        with self.assertRaises(ValueError):
            p.crosscheck_ids(root,used.copy(),ids[::-1])
        with self.assertRaises(ValueError):
            p.check_beacon(encode(dict(round=100,signature='aa'*96,randomness='bb'*32)),100)
        self.assertEqual(sum(p.order(i)[0]=='wrist' for i in range(1000)),500)

    def test_later_camera_and_packets(self):
        pair,photos,images = self.fixture
        warp = p.validate(pair,'letters',1,1,self.plan)
        data = p.store(pair,photos,images)
        self.assertEqual(p.inspect(data,'letters',1,1,self.plan),pair)
        self.assertEqual(p.check_images(data,pair,warp,{}),[])
        broken = deepcopy(images)
        broken['wrist'][1] = (images['wrist'][1][0],photos[1])
        with self.assertRaisesRegex(ValueError,'Different transformed pixels'):
            p.check_images(p.store(pair,photos,broken),pair,warp,{})

    def test_tampering(self):
        for key in ('order','opening','seed','state','affine','clock','packet','samples','trace'):
            pair,photos,images = deepcopy(self.fixture)
            row = pair['wrist']
            if key == 'order':
                pair['order'].reverse()
            elif key == 'opening':
                row['events'][0][2] = 'f'*64
            elif key == 'seed':
                pair['seed'] += 1
            elif key == 'state':
                row['state_sha256'] = '5'*64
            elif key == 'affine':
                pair['affine'][0][2] += .01
            elif key == 'clock':
                row['events'][2][0] += .002
            elif key == 'packet':
                row['events'][1][-1] = -0.
            elif key == 'samples':
                row['frames'] += 1
            else:
                row['trace_sha256'] = '0'*64
            resign(pair)
            with self.subTest(key=key), self.assertRaises(ValueError):
                warp = p.validate(pair,'letters',1,1,self.plan)
                p.check_images(p.store(pair,photos,images),pair,warp,{})

    def test_both_failed_opening(self):
        agents = {k:SimpleNamespace(sha256=self.plan['policies'][k]['sha256']) for k in p.ARMS}
        with patch.object(p,'opening',side_effect=RuntimeError('Unavailable camera')):
            pair,photos,images = p.episode('pens',0,0,digest(encode(self.plan)),agents,None)
        p.validate(pair,'pens',0,0,self.plan)
        self.assertTrue(p.retain(pair))
        self.assertEqual(len(list(p.records(pair))),0)
        result = p.tally([pair],True)
        self.assertEqual((result['neither'],result['unmatched_indices']),(1,[0]))
        for k in p.ARMS:
            self.assertEqual(result[k]['errors'],1)
            self.assertIsNone(result[k]['above_99'])

    def test_paired_denominators(self):
        off = self.fixture[0]['frontier']
        on = dict(off,ok=True,error=None,score=dict(ok=True,lifted='JEPA',error_mm=[0]*4,
                  yaw_deg=[0]*4,tilt_deg=0,pushes=[],quiet_s=.2))
        rows = [dict(index=i,frontier=off if i<10 else on,wrist=off if 3 <= i < 12 else on)
                for i in range(1000)]
        self.assertTrue(p.retain(rows[0]))
        self.assertTrue(p.retain(rows[10]))
        self.assertFalse(p.retain(rows[12]))
        self.assertTrue(p.retain(dict(rows[12],index=0)))
        result = p.tally(rows,False)
        self.assertEqual((result['gains'],result['losses'],result['net']), (3,2,1))
        self.assertEqual((result['both'],result['neither']), (988,7))
        self.assertFalse(result['frontier']['above_99'])
        self.assertTrue(result['wrist']['above_99'])

    def test_windows_checkpoint_recovery(self):
        p.PILOT.mkdir(parents=True,exist_ok=True)
        with TemporaryDirectory(dir=p.PILOT) as tmp:
            path = Path(tmp)/'checkpoint.zip'
            tmpfile = path.with_suffix('.zip.writing')
            tmpfile.write_bytes(p.store(*self.fixture))
            row,_ = p.restored(path,'letters',1,1,self.plan)
            self.assertEqual(row,self.fixture[0])
            self.assertTrue(path.is_file())
            with self.assertRaises(ValueError):
                p.preserve(path,b'different')
            bad = Path(tmp)/'broken.zip'
            bad.with_suffix('.zip.writing').write_bytes(b'unfinished')
            with self.assertRaises(BadZipFile):
                p.restored(bad,'letters',1,1,self.plan)


if __name__ == '__main__':
    unittest.main()
