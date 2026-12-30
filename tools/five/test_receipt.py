"""Small offline receipt fixtures. Re-executes only local registered programs."""
import gzip
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import struct
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from zipfile import ZipFile

from PIL import Image

sys.dont_write_bytecode = True
if __package__:
    from . import receipt
else:
    import receipt

ROOT = receipt.FIVE.parent
PACK = struct.Struct('<B7d')


def encoded(obj):
    return json.dumps(obj, allow_nan=False).encode()


def update(files, name, **fields):
    files[name] = encoded(dict(json.loads(files[name]), **fields))


def native(i=0):
    # Build the website's native-development format from a published R5V1.
    folder = ROOT/'public/five'/('examples', 'revised', 'frontier')[i]
    data = gzip.decompress((folder/'cube-ood.r5z').read_bytes())
    meta = json.loads(data[8:8+struct.unpack_from('<I', data, 4)[0]])['meta']
    actions = meta['actions']
    photo = (folder/'cube-ood-0.png').read_bytes()
    control = dict(origin='native-development', actions=actions, action_fields=receipt.FIELDS,
                   frames_s=meta['views'], images=[dict(file='rgb-00.png', sha256=receipt.digest(photo))])
    return {'control.json':encoded(control), 'record.json':encoded(meta['result']), 'rgb-00.png':photo,
            'policy.py':(receipt.REGISTRATIONS[i][0]/'policy.py').read_bytes(), 'README.txt':b'Test',
            'actions.bin':b''.join(PACK.pack(*a[1:]) for a in actions)}


def shell():
    # Use the actual failed image and accepted prefix. Only the error text and
    # environment labels model the way the browser reports that rejection.
    with ZipFile(receipt.FIVE/'analysis/cue/evidence/frames.zip') as z:
        row = json.loads(z.read('000/record.json'))['shell']
        image = z.read('000/shell/00.png')
    for key in ('events','index','lifts_mm','opening','rgba_sha256','row_sha256'):
        row.pop(key, None)
    row.update(origin='browser', challenge='shell', camera_backend='webgl2',
               error='pyodide.ffi.JsException: RangeError: Invalid arm or non-finite target\n')
    control = dict(origin='browser', actions=[], action_fields=receipt.FIELDS,
                   frames_s=[0], images=[dict(file='rgb-00.png', sha256=receipt.digest(image))])
    return {'control.json':encoded(control), 'record.json':encoded(row), 'actions.bin':b'',
            'rgb-00.png':image, 'README.txt':b'Test', 'policy.py':(receipt.FIVE/'next/policy.py').read_bytes()}


class TestReceipt(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        folder = ROOT/'.tmp/receipt-dev'
        folder.mkdir(parents=True, exist_ok=True)
        if folder.resolve() != folder:
            raise ValueError('Refusing redirected temporary folder')
        temp = TemporaryDirectory(dir=folder)
        cls.addClassCleanup(temp.cleanup)
        cls.path = Path(temp.name)/'episode.zip'

    def replay(self, files):
        with ZipFile(self.path, 'w') as z:
            for name, raw in files.items():
                z.writestr(name, raw)
        return receipt.verify(self.path)

    def test_registered_programs(self):
        for i,size in enumerate((4050,4405,4740)):
            with self.subTest(version=i+1):
                report = self.replay(native(i))
                self.assertEqual(report['policy_bytes'], size)
                self.assertEqual(report['replay'], 'complete')
        self.assertEqual(list(self.path.parent.iterdir()), [self.path])

    def test_reproduced_rejection(self):
        report = self.replay(shell())
        self.assertEqual(report['replay'], 'matched rejection before first command')
        self.assertEqual(report['native_error'], 'PolicyError: Expected seven finite numbers at line 6')
        self.assertEqual((report['views'],report['moves']), (1,0))
        self.assertFalse(report['reported_task_success'])

    def test_other_truncations_fail(self):
        for change in (dict(error='Different exception'), dict(challenge='wide'),
                       dict(error=''), dict(ok=True), dict(moves=1)):
            files = shell()
            update(files, 'record.json', **change)
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.replay(files)
        # A genuine image that would instead lead to a command cannot be
        # passed off as an early rejection, even with consistent hashes.
        files = shell()
        with ZipFile(receipt.FIVE/'analysis/cue/evidence/frames.zip') as z:
            image = files['rgb-00.png'] = z.read('000/native/00.png')
        pixels = Image.open(BytesIO(image)).tobytes()
        update(files,'control.json', images=[dict(file='rgb-00.png',sha256=receipt.digest(image))])
        update(files,'record.json', rgb_sha256=receipt.digest(pixels),
               trace_sha256=receipt.digest(b'S'+struct.pack('<II',768,1040)+pixels))
        with self.assertRaisesRegex(ValueError, 'Native replay failed'):
            self.replay(files)

    def test_signed_zero_remains_visible_to_replay(self):
        files = native()
        # Flip a zero roll in the binary record. JSON still says 0. Rebuild
        # both honest digests to ensure the fresh policy comparison catches it.
        raw = bytearray(files['actions.bin'])
        self.assertEqual(PACK.unpack_from(raw)[-1], 0.)
        raw[PACK.size-1] ^= 0x80
        files['actions.bin'] = bytes(raw)
        h = sha256(b'S'+struct.pack('<II',768,1040)+Image.open(BytesIO(files['rgb-00.png'])).tobytes())
        for i in range(0,len(raw),PACK.size):
            h.update(b'M'+raw[i:i+PACK.size])
        update(files,'record.json', action_sha256=receipt.digest(raw), trace_sha256=h.hexdigest())
        with self.assertRaisesRegex(ValueError, r'Command 1 differs in roll_rad.*-0\.0'):
            self.replay(files)

    def test_reject_before_running(self):
        for case in ('source','unknown','member','rgb','trace','binary','order','action','duration','time'):
            files = native()
            if case in ('source','unknown'):
                files['policy.py'] = b'print(123)'
                if case == 'unknown':
                    update(files,'record.json',policy_sha256=receipt.digest(files['policy.py']))
            elif case == 'member':
                files['../local.py'] = b'print(123)'
            elif case == 'rgb':
                files['rgb-00.png'] += b'x'
            elif case == 'trace':
                update(files,'record.json',trace_sha256='a'*64)
            elif case == 'binary':
                files['actions.bin'] = files['actions.bin'][:-1]
            elif case == 'duration':
                update(files,'record.json',seconds=0)
            elif case == 'order':
                update(files,'control.json',frames_s=[2])
            else:
                actions = json.loads(files['control.json'])['actions']
                actions[1][0 if case=='time' else 3] += .002
                update(files,'control.json',actions=actions)
            with self.subTest(case=case), patch.object(receipt, 'Worker') as runner:
                with self.assertRaises(ValueError):
                    self.replay(files)
                runner.assert_not_called()


if __name__ == '__main__':
    unittest.main()
