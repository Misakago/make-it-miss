"""Small offline regression checks. Only synthetic data and the first public report."""
from hashlib import sha256
from io import BytesIO
import json
import struct
import unittest
from unittest.mock import patch
from zipfile import ZipFile

from PIL import Image
if __package__:
    from . import seal
else:
    import seal


class Audit(unittest.TestCase):
    def test_rejection_and_domain(self):
        root = '77'*32
        domain = b'five-contact-transfer-v1/'
        stream = [int.from_bytes(sha256(domain + bytes.fromhex(root) + i.to_bytes(8,'big'))
                                 .digest()[:8], 'big') >> 11 for i in range(4)]
        used = {stream[1]}
        self.assertEqual(seal.draw(root,domain,3,used), [stream[0], *stream[2:]])
        self.assertEqual(set(stream), used)

    def test_primary_and_recheck_first_public_draw(self):
        first = seal.FIVE/'evidence'
        reg = json.loads((seal.FIVE/'registration.json').read_bytes())
        with patch.multiple(seal, ROUND=reg['round'], PULSE=seal.crosscheck.ROOT):
            seal.beacon((first/'primary/beacon.json').read_bytes())
            seeds, _, _ = seal.layout(seal.PULSE)
            seal.receipt(first/'primary', reg, 'primary', seeds)
            stats, detail = seal.crosscheck.inspect(first/'primary','shoves-standard',
                seeds['shoves-standard'], reg['primary']['files']['policy.py'])
            self.assertEqual(stats['success'], 4999)
            self.assertEqual(detail['recorded_pushes_in_passes'], 9998)
        reruns = json.loads((first/'recheck.json').read_bytes())
        binding = dict(policy_sha256=reg['primary']['files']['policy.py'],
                       summary_sha256=seal.digest((first/'primary/summary.json').read_bytes()))
        cases = seal.trials(reruns, first/'primary', binding)
        self.assertIn('shoves-standard-1371', cases)
        reruns['trials'].pop()
        with self.assertRaisesRegex(ValueError, 'Missing or extra'):
            seal.trials(reruns, first/'primary', binding)

    def test_capture_and_order(self):
        # Two observations, each immediately followed by a move. The terminal
        # picture is observer-only and deliberately different from either input.
        frames, raw = [], []
        for i in range(3):
            rgb = Image.new('RGB', (1040,768), color=(17,33,i))
            raw.append(rgb.tobytes())
            buf = BytesIO()
            rgb.save(buf,'PNG')
            frames.append(buf.getvalue())
        moves = [[i, .01,.02,.1,.4,.05,.25,0] for i in range(2)]
        packed = [struct.pack('<B7d', *m) for m in moves]
        events = b''.join(b'S'+struct.pack('<II',768,1040)+raw[i]+b'M'+packed[i] for i in range(2))
        case = 'cube-standard-0000'
        doc = dict(frames_s=[0,.25], actions=[[i*.25,*m] for i,m in enumerate(moves)])
        row = dict(views=2,moves=2,seconds=.5,trace_sha256=seal.digest(events),
                   rgb_sha256=seal.digest(raw[0]+raw[1]), action_sha256=seal.digest(b''.join(packed)))
        buf = BytesIO()
        with ZipFile(buf,'w') as z:
            z.writestr(case+'/control.json',json.dumps(doc))
            for name, data in zip(['rgb-00.png','rgb-01.png','terminal.png'],frames):
                z.writestr(case+'/'+name,data)
        with ZipFile(buf) as z:
            seal.trace(z,case,row)
            for key in ('rgb_sha256','trace_sha256','action_sha256'):
                with self.assertRaisesRegex(ValueError,'stream'):
                    seal.trace(z,case,{**row,key:'0'*64})

    def test_wrong_public_draw(self):
        with self.assertRaisesRegex(ValueError, 'Unexpected public pulse'):
            seal.beacon((seal.FIVE/'evidence/primary/beacon.json').read_bytes())


if __name__ == '__main__':
    unittest.main()
