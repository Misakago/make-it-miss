"""Tests with synthetic records. Add --native to replay one development ID."""
from contextlib import closing
from copy import deepcopy
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

if __package__:
    from . import pulses as p
else:
    import pulses as p

LIVE = '--native' in sys.argv
if LIVE:
    sys.argv.remove('--native')
CELL = 'shoves-standard'


def hashed(r, key='row_sha256'):
    r.pop(key, None)
    r[key] = p.digest(p.encode(r))
    return r


def sample():
    h = p.digest(b'synthetic')
    old = hashed(dict(task='shoves', shifted=False, seed=1, index=0, moves=2, views=1,
                      ok=False, error=None, warnings=0, seconds=2., arms_hit=False,
                      penetration_mm=.1, score=dict(ok=False, pushes=[['J',.5,30.01,0.,.04]]),
                      rgb_sha256=h, trace_sha256=h, action_sha256=h, policy_sha256=p.TARGET))
    event = dict(letter='J', forced_steps=20, on_s=.5, off_s=.54, duration_s=.04,
                 start_xy_m=[0.,0.], log_xy_m=[.03,0.], wrench=[.02,-.2,0.,0.,0.,0.],
                 clear_before_ms=100., touching_before=False, touching_at_start=False,
                 contact_steps_during=0, contact_steps_after_to_log=0, log_s=.75,
                 logged_mm=30.01, displacement_mm=30., credit_s=None, regrasp_s=None)
    record = dict(index=0, seed=1, row_sha256=old['row_sha256'], archived_ok=False,
                  replay_ok=False, error=None, action_sha256=h, rgb_sha256=h,
                  different_fields=[], two_distinct=False, pulses=[event], fresh=deepcopy(old))
    return old, hashed(record,'audit_sha256')


class Tests(unittest.TestCase):
    def setUp(self):
        root = p.TOOLS.parents[1]/'.tmp/pulses-local'
        root.mkdir(parents=True, exist_ok=True)
        tmp = TemporaryDirectory(dir=root)
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)

    def test_measurement_and_source_tampering(self):
        ref, rec = sample()
        self.assertEqual(p.checked(p.encode(rec), CELL, ref), rec)
        for k,v in [('seed',2), ('archived_ok',True), ('row_sha256','wrong'),
                    ('different_fields',['ok']), ('two_distinct',True)]:
            with self.subTest(k=k), self.assertRaises(ValueError):
                p.checked(p.encode(hashed({**rec,k:v},'audit_sha256')), CELL, ref)
        for k,v in [('duration_s',.03), ('logged_mm',30.), ('touching_before',True),
                    ('displacement_mm',30.01), ('log_xy_m',[.01,0.]), ('contact_steps_during',21)]:
            bad = deepcopy(rec)
            bad['pulses'][0][k] = v
            with self.subTest(k=k), self.assertRaises(ValueError):
                p.checked(p.encode(hashed(bad,'audit_sha256')), CELL, ref)

    def test_preserve_failures_and_resume(self):
        ref, rec = sample()
        work = self.tmp/'work'
        work.mkdir()
        out, originals = self.tmp/'sealed', {CELL:[ref]}
        self.assertEqual(len(p.pending(work,originals)),1)
        path = p.path_for(work,CELL,0)
        path.with_suffix('.json.writing').write_bytes(p.encode(rec))
        self.assertFalse(p.pending(work, originals))
        self.assertEqual(path.read_bytes(), p.encode(rec))
        with self.assertRaises(ValueError):
            p.preserve(path,b'other')
        with patch('builtins.print'):
            result = p.report({'per_cell':1},originals,out,work)
            self.assertEqual(result['counts']['replay_passes'],0)
            self.assertEqual(result['cells'][CELL]['replay_failures'],[0])
            self.assertEqual(result, p.report({'per_cell':1},originals,out))
            with self.assertRaises(ValueError):
                p.report({'per_cell':1},originals,out,expected='wrong')
            (out/'summary.json').write_bytes(b'{}')
            with self.assertRaises(ValueError):
                p.report({'per_cell':1},originals,out)

    def test_host_error_is_a_row(self):
        class Dummy:
            sha256 = p.TARGET
        old, _ = sample()
        with patch.object(p,'replay',side_effect=RuntimeError('synthetic error')):
            row = p.measure(None,Dummy(),old)
        checked = p.checked(p.encode(row),CELL,old)
        counts = p.statistics([checked])
        self.assertEqual((counts['errors'],counts['unknown_measurements'],counts['pulses']), (1,1,0))

    def test_retry_does_not_recreate_a_trial(self):
        from unittest.mock import Mock
        fn = Mock(side_effect=[PermissionError(), PermissionError(), b'done'])
        with patch.object(p.time, 'sleep'):
            self.assertEqual(p.retry(fn), b'done')
        self.assertEqual(fn.call_count,3)

    @unittest.skipUnless(LIVE,'Use --native for the serial development smoke test')
    def test_native(self):
        with closing(p.bench.Camera()) as camera, p.Worker(p.POLICY, expected_sha256=p.TARGET) as w:
            row = p.normalize(p.bench.Experiment('shoves',False,1,camera).run(w))
        refs = {CELL:[hashed(dict(row, index=0))]}
        p.collect(self.tmp,refs,1)
        self.assertFalse(p.pending(self.tmp,refs))
        result = p.report({'per_cell':1},refs,self.tmp/'sealed',self.tmp)
        self.assertEqual(result['counts']['episodes'],1)
        self.assertEqual(result['counts']['pulses'],2)
        self.assertEqual(result['counts']['regrasped'],2)


if __name__ == '__main__':
    unittest.main()
