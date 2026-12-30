"""Self-contained synthetic tests. No task, score or external policy is read."""
import hashlib
import math
from pathlib import Path
import struct
import tempfile
import unittest

import numpy as np

from isolated import PolicyError, Worker

SAMPLE = """import cv2 as cv, numpy as np, math
cache=[]
def play(see,move):
    f=see()
    cache.append(1)
    mask=cv.inRange(f,(110,0,0),(255,30,30))
    _,lab,stats,centers=cv.connectedComponentsWithStats(mask)
    c=cv.findContours(mask,cv.RETR_EXTERNAL,cv.CHAIN_APPROX_SIMPLE)[0][0]
    rect=cv.minAreaRect(c)
    left,top,w,h=cv.boundingRect(c)
    box=cv.boxPoints(rect)
    ellipse=cv.fitEllipse(c)
    m=cv.moments(c)
    r=cv.getRotationMatrix2D(rect[0],0,1)
    again=cv.warpAffine(mask,r,(f.shape[1],f.shape[0]))
    edge=cv.Canny(again,10,40)
    cv.morphologyEx(edge,cv.MORPH_CLOSE,np.ones((3,3),np.uint8))
    _,binary=cv.threshold(mask,2,255,cv.THRESH_BINARY)
    d={k:v for k,v in zip([0,1],centers[1])}
    p=sorted(d.items(),key=lambda pair:pair[0])
    def parity(n):
        return 0 if n==0 else 1-parity(n-1)
    x,y=(v for _,v in p)
    f[:]=0
    if move(parity(len(cache)),x,y,.2,math.pi,.01,.4) is not None:
        move(1,9,9,9,9,9,9)
    g=see()
    if g.max()>0:
        move(0,.1,.2,.3,-1,0,.8,roll=-.5)
"""


def picture():
    f = np.zeros((160, 192, 3), np.uint8)
    x, y = np.indices(f.shape[:2])
    f[(x-50)**2+(y-40)**2 < 20**2, 0] = 255
    return f[::-1, ::-1]  # Noncontiguous input, red disc centered at (151,109).


class TestAdapter(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory(dir=Path(__file__).resolve().parent)
        self.addCleanup(folder.cleanup)
        self.file = Path(folder.name) / 'policy.py'

    def source(self, text):
        self.file.write_bytes(text.encode('utf-8') if isinstance(text, str) else text)
        return self.file

    def test_isolated_and_dev(self):
        f = picture()
        digest = hashlib.sha256(SAMPLE.encode('utf-8')).hexdigest()
        data = f.tobytes(order='C')
        packets = [struct.pack('<B7d', *a) for a in (
            (1,151.,109.,.2,math.pi,.01,.4,0.), (0,.1,.2,.3,-1.,0.,.8,-.5))]
        image = struct.pack('<cII', b'S', 160, 192) + data
        trace = b''.join(image + b'M' + p for p in packets)
        expected = dict(views=2, moves=2, policy_sha256=digest,
                        rgb_sha256=hashlib.sha256(data*2).hexdigest(),
                        action_sha256=hashlib.sha256(b''.join(packets)).hexdigest(),
                        trace_sha256=hashlib.sha256(trace).hexdigest())
        for local in (False, True):
            with Worker(self.source(SAMPLE), in_process=local, expected_sha256=digest) as w:
                running = w.proc
                self.file.write_bytes(b'not the frozen program')
                for _ in range(3):
                    actions = []
                    def move(*args):
                        actions.append(struct.pack('<B7d', *args))
                        return 'must never reach play'
                    self.assertEqual(w.play(lambda:f, move), expected)
                    self.assertEqual(actions, packets)
                    self.assertIs(w.proc, running)
                    self.assertEqual(f.tobytes(), data)
                self.assertEqual(w.verify([f,f], expected), expected)
                for field in expected:
                    with self.assertRaisesRegex(PolicyError, 'mismatch'):
                        w.verify([f,f], {**expected, field:'not a match'})
                with self.assertRaisesRegex(PolicyError, 'Missing'):
                    w.verify([f], expected)
                with self.assertRaisesRegex(PolicyError, 'Unused'):
                    w.verify([f,f,f], expected)
                self.assertEqual(w.verify([f,f], expected), expected)
            if running:
                self.assertIsNotNone(running.poll())

    def test_kernel_boundary(self):
        with Worker(self.source('def play(see,move):\n see()\n move(0,1,2,3,4,5,6)')) as w:
            child = w.proc
            for image in [np.zeros((1,1),np.uint8),np.zeros((2,2,4),np.uint8),
                          np.zeros((0,2,3),np.uint8),np.zeros((1,1,3),float)]:
                with self.assertRaisesRegex(PolicyError, 'RGB'):
                    w.play(lambda:image, lambda *_:None)
                self.assertEqual(w.last['views'], 0)
            def abort(*_):
                raise RuntimeError('evaluator interrupted')
            with self.assertRaisesRegex(RuntimeError, 'evaluator interrupted'):
                w.play(picture, abort)
            self.assertEqual(w.last['moves'], 1)
            self.assertEqual(w.play(picture, lambda *_:None)['moves'], 1)
            self.assertIs(w.proc, child)

    def test_size_and_syntax(self):
        source = 'def play(see,move): see()\n#'
        raw = (source+'球').encode().ljust(5000, b' ')
        with Worker(self.source(raw), in_process=True) as w:
            self.assertEqual(len(w.raw), 5000)
        with self.assertRaisesRegex(PolicyError, 'hash mismatch'):
            Worker(self.file, expected_sha256='0'*64)
        for bad in [raw + b' ', b'\xff', b'pass', b'def play(see): pass',
                    b'def play(see,move,task=None): pass', b'def play(see,move):\n pass\n'*2]:
            with self.subTest(bad=bad[:20]), self.assertRaises(PolicyError):
                Worker(self.source(bad), in_process=True)

    def test_rejected_capabilities(self):
        for attempted in ['import os', 'import socket', 'import time', 'import sys',
                          'from numpy import load', 'open("abc")', 'print(1)',
                          'np.load("abc")', 'cv.imread("abc")', 'np.random.rand()',
                          'cv.getTickCount()', 'getattr(see,"x")', 'see.__self__',
                          'globals()', 'eval("1")', 'np.pi = 0', 'see().tofile("abc")',
                          'np.array("now",dtype="datetime64[s]")']:
            with self.subTest(attempted=attempted), self.assertRaises(PolicyError):
                source = 'import numpy as np, cv2 as cv\n'+attempted+'\ndef play(see,move): see()'
                Worker(self.source(source), in_process=True)

    def test_budget_and_actions(self):
        for statement, cause in [
            ('pass', 'never called'), ('move(1,0,0,0,0,0,1)', 'before moving'),
            ('see(); move(2,0,0,0,0,0,1)', 'arm must'),
            ('see(); move(0,0,0,0,0,0,1,float("nan"))', 'finite'),
            ('see(); move(0,0,0,0,0,0,float("inf"))', 'finite'),
            ('[see() for i in range(65)]', '64 views'),
            ('see(); [move(0,0,0,0,0,0,1) for i in range(97)]', '96 moves'),
            ('see(); 1/0', 'ZeroDivisionError at line 2'),
        ]:
            source = 'def play(see,move):\n '+statement
            with self.subTest(statement=statement), Worker(self.source(source)) as w:
                for _ in range(2):
                    with self.assertRaisesRegex(PolicyError, cause):
                        w.play(lambda:np.zeros((2,3,3),np.uint8), lambda *_:None)

    def test_timeout_and_recovery(self):
        src = 'def play(see,move):\n if see()[0,0,0]:\n  while True: pass'
        with Worker(self.source(src), timeout=.15) as w:
            with self.assertRaisesRegex(PolicyError, 'timed out'):
                w.play(lambda:np.ones((1,1,3),np.uint8), lambda *_:None)
            self.assertIsNone(w.proc)
            self.assertEqual(w.play(picture, lambda *_:None)['views'], 1)


if __name__ == '__main__':
    unittest.main(verbosity=2)
