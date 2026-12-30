"""Offline checks for the Node CLI. Stage the pinned runtime first. See WASM.md."""
from hashlib import sha256
from io import BytesIO
import json
import math
from pathlib import Path
import struct
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from zipfile import ZipFile

from PIL import Image

sys.dont_write_bytecode = True
if __package__:
    from . import receipt, test_receipt
else:
    import receipt, test_receipt

ROOT = receipt.FIVE.parent
CLI = ROOT/'tools/five/wasm_receipt.mjs'


def square(change=None):
    """Square with 128 px between outer pixel centres. No simulator or score."""
    im = Image.new('RGB', (1040,768), (160,160,160))
    if change != 'wrong image':
        im.paste((220,30,50), (456,320,585,449))
    out = BytesIO()
    im.save(out, format='PNG')
    image = out.getvalue()
    raw = im.tobytes()
    turn = math.pi/2
    targets = [(1,.08,.019,0,.095,.42), (1,0,.019,0,.095,.25), (1,0,.019,0,.048,.19),
               (0,0,.120,0,.094,.52), (0,0,.048,0,.094,.28), (0,0,.048,0,.049,.19),
               (0,0,.048,turn,.049,.68), (0,0,.048,turn,.096,.23), (0,0,.150,turn,.096,.30),
               (1,0,.019,0,.100,.20), (1,.08,.019,0,.100,.26)]
    actions = []
    binary = bytearray()
    trace = sha256(b'S'+struct.pack('<II',768,1040)+raw)
    t = 0.
    for _ in range(60):
        t += .002
    start = t
    for i, (arm,y,z,yaw,gap,seconds) in enumerate(targets):
        # Pixel (520,384) maps to (+0.25,-0.25) mm about the optical centre.
        y = (y*1000-.25)/1000
        if i == 0 and change == 'one bit':
            y = math.nextafter(y,1.)
        stamp = t-start
        if i == 1 and change == 'clock':
            stamp = math.nextafter(stamp,1.)
        a = [stamp,arm,.00025,y,z,yaw,gap,seconds,0.]
        actions.append(a)
        packet = bytearray(receipt.MOVE.pack(*a[1:]))
        if i == 0 and change == 'signed zero':
            packet[-1] ^= 0x80
        trace.update(b'M'+packet)
        binary.extend(packet)
        for _ in range(round(seconds/.002)):
            t += .002
    source = (receipt.FIVE/'frontier/policy.py').read_bytes()
    if change == 'unknown source':
        source += b'\n'
    # All forged transcripts get consistent hashes. Only the local replay
    # catches a flipped sign or a one-bit change to a numeric target.
    row = dict(origin='browser', task='cube', shifted=False, seed=0, seconds=t-start,
               views=1, moves=len(actions), error=None, ok=False, score={'ok':False},
               penetration_mm=0., warnings=0, arms_hit=False, policy_sha256=receipt.digest(source),
               rgb_sha256=receipt.digest(raw), action_sha256=receipt.digest(binary),
               trace_sha256=trace.hexdigest())
    control = dict(origin='browser', frames_s=[0], actions=actions, action_fields=receipt.FIELDS,
                   images=[dict(file='rgb-00.png',sha256=receipt.digest(image))])
    return {'control.json':json.dumps(control), 'record.json':json.dumps(row), 'actions.bin':binary,
            'policy.py':source, 'rgb-00.png':image, 'README.txt':b'Synthetic CLI test'}


class WasmReceipt(unittest.TestCase):
    def run_cli(self, files, error=None):
        with TemporaryDirectory(dir=ROOT/'.tmp') as temp:
            path = Path(temp)/'offline.zip'
            with ZipFile(path,'w') as z:
                for name, raw in files.items():
                    z.writestr(name, raw)
            result = subprocess.run(['node', CLI, '--python', sys.executable, path],
                                    capture_output=True, text=True, timeout=90)
            self.assertEqual(list(path.parent.iterdir()),[path])
        if error is not None:
            self.assertNotEqual(result.returncode, 0)
            self.assertIn(error,result.stderr)
        else:
            self.assertEqual(result.returncode, 0, result.stderr)
            return json.loads(result.stdout)

    def test_complete(self):
        result = self.run_cli(square())
        self.assertEqual((result['views'],result['moves'],result['replay']), (1,11,'complete'))
        self.assertFalse(result['reported_task_success'])

    def test_tampering(self):
        for change, reason in [('signed zero','differs in roll_rad'), ('one bit','differs in y_m'),
                               ('wrong image','Different end of transcript'), ('clock','time differs'),
                               ('unknown source','Unknown policy')]:
            with self.subTest(change=change):
                self.run_cli(square(change), reason)

    def test_rejection(self):
        files = test_receipt.shell()
        result = self.run_cli(files)
        self.assertEqual(result['replay'],'matched rejection before first command')
        self.assertEqual(result['error'],receipt.WEB_ERROR)
        self.assertFalse(result['reported_task_success'])
        test_receipt.update(files,'record.json',error='a different failure')
        self.run_cli(files, 'Unsupported error')

    def test_native(self):
        self.run_cli(test_receipt.native(), 'Expected a browser receipt')


if __name__ == '__main__':
    unittest.main()
