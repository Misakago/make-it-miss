"""Image-only adapter for an audited play(see, move) policy. See README.md.

This is a reproducibility and interface boundary, not a hostile-code sandbox.
The child receives the submitted source, fresh RGB frames and no simulator.
"""
from __future__ import annotations

import ast
import builtins
import gc
import hashlib
import json
import math
import os
from pathlib import Path
import struct
import subprocess
import sys
import threading
from types import SimpleNamespace

import numpy as np

MAX_BYTES, MAX_VIEWS, MAX_MOVES = 5000, 64, 96
_ACTION = struct.Struct("<B7d")
_IMAGE = struct.Struct("<II")
_SIZE = struct.Struct("<H")
_SAFE = """abs all any bool dict divmod enumerate filter float frozenset int len
list map max min next pow range reversed round set slice sorted sum tuple zip""".split()
_METHODS = set("""T real imag size shape dtype ndim itemsize flat nbytes
astype copy item tolist ravel flatten reshape squeeze sort argsort nonzero
argmax argmin std var min max mean sum prod all any clip dot round fill repeat
transpose swapaxes diagonal take cumsum cumprod searchsorted
append clear count extend index insert pop remove reverse add difference
discard intersection union update get items keys setdefault values""".split())
_NUMPY = """pi e inf nan newaxis bool_ int8 int16 int32 int64 uint8 uint16
uint32 uint64 float16 float32 float64 intp array asarray ascontiguousarray
zeros ones full zeros_like ones_like full_like eye identity arange linspace
indices mgrid ogrid meshgrid fromiter stack hstack vstack dstack column_stack
concatenate expand_dims squeeze atleast_1d atleast_2d broadcast_to repeat
tile reshape ravel transpose swapaxes moveaxis pad flip flipud fliplr rot90
roll diff gradient add subtract multiply divide maximum minimum hypot clip
log log2 log10 exp abs absolute square sqrt sign floor ceil trunc round rint
cos sin tan angle arctan arctan2 arcsin arccos degrees radians deg2rad rad2deg
where nonzero argwhere flatnonzero count_nonzero bincount histogram unique
all any sum prod mean median average percentile quantile std var min max
argmin argmax argsort sort partition argpartition lexsort cumsum cumprod
take take_along_axis unravel_index ravel_multi_index searchsorted isfinite
isnan isinf isclose allclose array_equal nan_to_num isin logical_and
logical_or logical_not bitwise_and bitwise_or bitwise_not bitwise_xor
dot inner outer cross matmul einsum trace diag cov vdot interp""".split()
_LINALG = "norm solve lstsq det inv pinv svd eig eigh".split()
_CV = """cvtColor inRange split merge extractChannel mixChannels resize rotate
flip transpose GaussianBlur medianBlur blur boxFilter bilateralFilter
threshold adaptiveThreshold Canny Sobel Laplacian filter2D erode dilate
morphologyEx getStructuringElement findContours connectedComponents
connectedComponentsWithStats moments HuMoments boundingRect minAreaRect
boxPoints fitEllipse minEnclosingCircle contourArea arcLength approxPolyDP
convexHull isContourConvex pointPolygonTest matchShapes distanceTransform
HoughLines HoughLinesP HoughCircles fitLine matchTemplate minMaxLoc
getRotationMatrix2D getAffineTransform invertAffineTransform warpAffine
getPerspectiveTransform warpPerspective transform perspectiveTransform
getRectSubPix remap circle line ellipse rectangle fillPoly fillConvexPoly
polylines drawContours normalize absdiff bitwise_and bitwise_or bitwise_not
bitwise_xor add addWeighted subtract findNonZero countNonZero mean meanStdDev
norm convertScaleAbs compare copyMakeBorder calcHist equalizeHist""".split()
_NODES = (
    ast.Module, ast.FunctionDef, ast.arguments, ast.arg, ast.Return, ast.Assign,
    ast.AugAssign, ast.Nonlocal, ast.Expr, ast.Constant, ast.Name, ast.Load,
    ast.Store, ast.Tuple, ast.List, ast.Dict, ast.Set, ast.ListComp, ast.SetComp,
    ast.DictComp, ast.GeneratorExp, ast.comprehension, ast.Yield, ast.YieldFrom,
    ast.If, ast.IfExp, ast.For, ast.While, ast.Break, ast.Continue, ast.Pass,
    ast.UnaryOp, ast.BoolOp, ast.BinOp, ast.Compare, ast.operator, ast.unaryop,
    ast.boolop, ast.cmpop, ast.Call, ast.keyword, ast.Attribute, ast.Subscript,
    ast.Slice, ast.Starred, ast.Lambda, ast.NamedExpr,
)


class PolicyError(ValueError):
    """Invalid policy, interface or trace."""


def _check(condition, message):
    if not condition:
        raise PolicyError(message)


def _library(module, names):
    return SimpleNamespace(**{k: getattr(module, k) for k in names if hasattr(module, k)})


def _numeric_import(name, *args, **kwargs):
    # ndarray.max/mean/etc. lazily resolve these helpers from the calling
    # frame. User references to __import__ and all nested imports are banned.
    _check(name in ('numpy._core._methods', 'numpy.core._methods'), 'Unexpected native import')
    return builtins.__import__(name, *args, **kwargs)


def _bindings(imports):
    # Only these capability objects enter the submission namespace. No full
    # modules, runner globals, file objects, score or episode identifier.
    values = {"__builtins__": {k: getattr(builtins, k) for k in _SAFE}}
    values['__builtins__']['__import__'] = _numeric_import
    for alias, module in imports.items():
        if module == 'numpy':
            values[alias] = _library(np, _NUMPY)
            values[alias].linalg = _library(np.linalg, _LINALG)
        elif module == 'math':
            values[alias] = _library(math, (k for k in dir(math) if not k.startswith('_')))
        else:
            import cv2
            cv2.setRNGSeed(0)
            values[alias] = _library(cv2, _CV)
            for k in dir(cv2):
                if k.isupper() and isinstance(getattr(cv2, k), (int, float)):
                    setattr(values[alias], k, getattr(cv2, k))
    return values


def _compile(raw):
    _check(0 < len(raw) <= MAX_BYTES, 'Expected 1..5000 uncompressed UTF-8 bytes')
    try:
        tree = ast.parse(raw.decode('utf-8'), '<policy>', 'exec')
    except (UnicodeError, SyntaxError, ValueError) as exc:
        raise PolicyError('Invalid UTF-8 Python source') from exc
    imports, body = {}, []
    for node in tree.body:
        if isinstance(node, ast.Import):
            for entry in node.names:
                _check(entry.name in ('math', 'cv2', 'numpy'), 'Forbidden import')
                alias = entry.asname or entry.name
                _check(not alias.startswith('__') and alias not in imports, 'Invalid import alias')
                imports[alias] = entry.name
        else:
            body.append(node)
    tree.body = body
    entries = [n for n in body if isinstance(n, ast.FunctionDef) and n.name == 'play']
    _check(len(entries) == 1, 'Define play(see, move) once')
    args = entries[0].args
    _check([x.arg for x in args.args] == ['see', 'move'] and not
           (args.kwarg or args.vararg or args.kwonlyargs or args.posonlyargs or args.defaults),
           'Expected def play(see, move)')
    names = _METHODS | set(_NUMPY) | set(_LINALG) | set(_CV) | {'linalg'}
    names.update(k for k in dir(math) if not k.startswith('_'))
    reserved = set("open print exec eval compile type object super input help repr ascii "
                   "getattr hasattr setattr delattr locals globals vars dir id hash breakpoint "
                   "memoryview bytes bytearray str format chr ord exit quit".split())
    for node in ast.walk(tree):
        lineno = ' at line ' + str(getattr(node, 'lineno', '?'))
        _check(isinstance(node, _NODES), 'Forbidden ' + type(node).__name__ + lineno)
        if isinstance(node, ast.Attribute):
            _check(isinstance(node.ctx, ast.Load) and not node.attr.startswith('_') and
                   (node.attr in names or node.attr.isupper()), 'Forbidden attribute ' + node.attr + lineno)
        if isinstance(node, ast.Name):
            _check(not node.id.startswith('__') and node.id not in reserved, 'Forbidden name ' + node.id + lineno)
            _check(node.id != 'play' or not isinstance(node.ctx, ast.Store), 'Cannot replace play' + lineno)
        if isinstance(node, ast.FunctionDef):
            _check(not node.decorator_list, 'No decorators' + lineno)
        if isinstance(node, ast.Constant):
            _check(not isinstance(node.value, bytes), 'No byte literals' + lineno)
            if isinstance(node.value, str):
                _check(node.value.lower() not in ('now', 'today') and 'datetime' not in node.value.lower(),
                       'No clock strings' + lineno)
    try:
        return compile(tree, '<policy>', 'exec', dont_inherit=True), imports
    except SyntaxError as exc:
        raise PolicyError('Invalid policy syntax') from exc


def _run(program, see, move):
    code, imports = program
    scope = _bindings(imports)
    try:
        exec(code, scope)
        scope['play'](see, move)
    finally:
        scope.clear()


def _command(arm, x, y, z, yaw, gap, seconds, roll=0.):
    _check(isinstance(arm, (int, np.integer)) and not isinstance(arm, bool) and arm in (0, 1),
           'arm must be integer 0 or 1')
    values = (x, y, z, yaw, gap, seconds, roll)
    _check(all(isinstance(v, (int, float, np.integer, np.floating)) and
               not isinstance(v, bool) and math.isfinite(v) for v in values), 'Expected seven finite numbers')
    return _ACTION.pack(arm, *values)


def _read(pipe, size):
    data = pipe.read(size)
    if len(data) != size:
        raise EOFError('Policy connection closed')
    return data


class _Stop(BaseException):
    pass


def _child():
    src, out = sys.stdin.buffer, sys.stdout.buffer
    program = _compile(_read(src, _SIZE.unpack(_read(src, 2))[0]))
    if 'cv2' in program[1].values():
        import cv2
        cv2.setNumThreads(1)
        cv2.ocl.setUseOpenCL(False)

    def request(data):
        out.write(data)
        out.flush()
        if _read(src, 1) != b'+':
            raise _Stop()

    def see():
        request(b'S')
        h, w = _IMAGE.unpack(_read(src, _IMAGE.size))
        return np.frombuffer(_read(src, h*w*3), np.uint8).reshape(h, w, 3).copy()

    def move(arm, x, y, z, yaw, gap, seconds, roll=0.):
        request(b'M' + _command(arm, x, y, z, yaw, gap, seconds, roll))

    out.write(b'R')
    out.flush()
    episodes = 0
    while src.read(1) == b'P':
        try:
            _run(program, see, move)
        except _Stop:
            pass
        except BaseException as exc:
            tb, line = exc.__traceback__, 0
            while tb:
                if tb.tb_frame.f_code.co_filename == '<policy>':
                    line = tb.tb_lineno
                tb = tb.tb_next
            detail = str(exc) if isinstance(exc, PolicyError) else type(exc).__name__
            msg = (detail + ' at line ' + str(line)).encode('utf-8')[:1000]
            out.write(b'E' + _SIZE.pack(len(msg)) + msg)
        else:
            out.write(b'D')
        out.flush()
        episodes += 1
        if episodes % 32 == 0:
            gc.collect()
        else:
            gc.collect(0)


class _Trial:
    def __init__(self, see, move):
        self.read_frame, self.act = see, move
        self.views = self.moves = 0
        self.rgb, self.actions, self.trace = (hashlib.sha256() for _ in range(3))

    def image(self):
        _check(self.views < MAX_VIEWS, 'Exceeded 64 views')
        a = self.read_frame()
        _check(type(a) is np.ndarray and a.dtype == np.uint8 and a.ndim == 3 and
               min(a.shape) > 0 and a.shape[2] == 3, 'Expected RGB uint8 H x W x 3')
        data = np.ascontiguousarray(a)
        self.rgb.update(data)
        self.trace.update(b'S' + _IMAGE.pack(*a.shape[:2]))
        self.trace.update(data)
        self.views += 1
        return data

    def send(self, raw):
        _check(self.views, 'Call see() before moving')
        _check(self.moves < MAX_MOVES, 'Exceeded 96 moves')
        args = _ACTION.unpack(raw)
        _command(*args)
        self.actions.update(raw)
        self.trace.update(b'M' + raw)
        self.moves += 1
        self.act(*args)

    def result(self, digest):
        return dict(policy_sha256=digest, views=self.views, moves=self.moves,
                    rgb_sha256=self.rgb.hexdigest(), action_sha256=self.actions.hexdigest(),
                    trace_sha256=self.trace.hexdigest())


class Worker:
    """Create once per evaluator process. Calls are serial and reset the policy."""
    def __init__(self, path, *, in_process=False, expected_sha256=None, timeout=30):
        with Path(path).open('rb') as f:
            self.raw = f.read(MAX_BYTES+1)
        self.sha256 = hashlib.sha256(self.raw).hexdigest()
        if expected_sha256 is not None:
            _check(self.sha256 == expected_sha256, 'Program hash mismatch')
        self.program = _compile(self.raw)
        self.in_process = in_process
        self.timeout = timeout
        self.last = self.proc = None
        if not in_process:
            self._start()

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()

    def close(self):
        p, self.proc = self.proc, None
        if p is not None:
            if p.poll() is None:
                p.kill()
            p.wait()
            p.stdin.close()
            p.stdout.close()

    def _start(self):
        env = {k: os.environ[k] for k in ('SYSTEMROOT', 'WINDIR') if k in os.environ}
        env.update(OMP_NUM_THREADS='1', OPENBLAS_NUM_THREADS='1', MKL_NUM_THREADS='1')
        self.proc = p = subprocess.Popen(
            [sys.executable, '-I', '-B', '-u', str(Path(__file__).resolve()), '--child'],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            env=env, close_fds=True)
        startup = threading.Timer(30, p.kill)
        startup.start()
        try:
            p.stdin.write(_SIZE.pack(len(self.raw)) + self.raw)
            p.stdin.flush()
            _check(_read(p.stdout, 1) == b'R', 'Policy did not start')
        except BaseException:
            self.close()
            raise
        finally:
            startup.cancel()

    def _remote(self, trial):
        if self.proc is None:
            self._start()
        p = self.proc
        timed_out = threading.Event()
        def stop():
            timed_out.set()
            p.kill()
        timer = threading.Timer(self.timeout, stop)
        timer.start()
        try:
            p.stdin.write(b'P')
            while True:
                p.stdin.flush()
                op = _read(p.stdout, 1)
                if op == b'D':
                    break
                if op == b'E':
                    length, = _SIZE.unpack(_read(p.stdout, 2))
                    raise PolicyError(_read(p.stdout, length).decode('utf-8'))
                try:
                    if op == b'S':
                        a = trial.image()
                        p.stdin.write(b'+' + _IMAGE.pack(*a.shape[:2]))
                        p.stdin.write(a)
                    elif op == b'M':
                        trial.send(_read(p.stdout, _ACTION.size))
                        p.stdin.write(b'+')
                    else:
                        raise PolicyError('Unexpected policy message')
                except BaseException:
                    if p.poll() is None:
                        p.stdin.write(b'X')
                        p.stdin.flush()
                    raise
        except (EOFError, BrokenPipeError) as exc:
            self.close()
            raise PolicyError('Policy timed out' if timed_out.is_set() else 'Policy process exited') from exc
        finally:
            timer.cancel()

    def play(self, see, move, *, expected=None):
        if expected is not None:
            _check(expected.get('policy_sha256') == self.sha256, 'Program hash mismatch')
        trial = _Trial(see, move)
        try:
            if self.in_process:
                def image():
                    return trial.image().copy()
                def command(arm, x, y, z, yaw, gap, seconds, roll=0.):
                    trial.send(_command(arm, x, y, z, yaw, gap, seconds, roll))
                _run(self.program, image, command)
            else:
                self._remote(trial)
            _check(trial.views, 'Policy never called see()')
        finally:
            self.last = trial.result(self.sha256)
        if expected is not None:
            for key, value in self.last.items():
                _check(expected.get(key) == value, 'Replay mismatch: ' + key)
        return self.last

    def verify(self, frames, expected):
        """Replay only recorded RGB images. No simulator, scores or motion feedback."""
        stream = iter(frames)
        def image():
            try:
                return next(stream)
            except StopIteration as exc:
                raise PolicyError('Missing replay frame') from exc
        record = self.play(image, lambda *_: None, expected=expected)
        end = object()
        _check(next(stream, end) is end, 'Unused replay frames')
        return record


if __name__ == '__main__':
    if sys.argv[1:] == ['--child']:
        _child()
    elif len(sys.argv) == 3 and sys.argv[1] == 'inspect':
        with Worker(sys.argv[2], in_process=True) as worker:
            print(json.dumps(dict(policy_sha256=worker.sha256, bytes=len(worker.raw))))
    elif len(sys.argv) == 5 and sys.argv[1] == 'verify':
        expected = json.loads(Path(sys.argv[3]).read_text(encoding='utf-8'))
        with Worker(sys.argv[2], expected_sha256=expected['policy_sha256']) as worker:
            print(json.dumps(worker.verify(np.load(sys.argv[4], allow_pickle=False), expected)))
    else:
        raise SystemExit('isolated.py inspect POLICY.py | verify POLICY.py RECORD.json RGB.npy')
