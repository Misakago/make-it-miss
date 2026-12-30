"""Protocol checks plus a tiny, deliberately failing isolated simulation."""
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

from freeze import CELLS, HERE, SOURCES, derive
from verify import compress, wilson


class AuditTests(unittest.TestCase):
    def test_draw(self):
        schedule = derive('0'*64, 5000)
        seeds = [s for cell in schedule.values() for s in cell]
        self.assertEqual(list(schedule), list(CELLS))
        self.assertEqual(len(set(seeds)), 50000)
        self.assertTrue(all(1_000_000 <= s < 2**53 for s in seeds))
        self.assertEqual(schedule, derive('0'*64, 5000))
        self.assertNotEqual(schedule, derive('1'*64, 5000))
        with self.assertRaises(ValueError):
            derive('0'*63, 2)

    def test_statistics(self):
        self.assertAlmostEqual(wilson(100, 100)[0], .96300650)
        self.assertAlmostEqual(wilson(0, 100)[1], .03699350)
        self.assertLess(wilson(4951, 5000)[0], .99)
        self.assertEqual(compress(b'abc'), compress(b'abc'))

    def test_resume(self):
        # Never execute or copy the real submission. The stand-in always
        # requests a frame, then exceeds the virtual-time budget.
        with tempfile.TemporaryDirectory(dir=HERE) as tmp:
            root = Path(tmp)
            for name in SOURCES:
                if name != 'policy.py':
                    shutil.copyfile(HERE/name, root/name)
            (root/'policy.py').write_bytes(b'def play(see,move): see();move(0,0,0,.1,0,.05,46)\n')
            def call(script, folder, *args, reject=False):
                p = subprocess.run([sys.executable, '-B', root/script, '--out', folder, *args],
                                   capture_output=True, text=True, timeout=90)
                self.assertEqual(p.returncode != 0, reject, p.stdout + p.stderr)
            first, second = root/'original', root/'resume'
            for folder in first, second:
                call('freeze.py', folder, '--pilot', '2', '--root', 'b'*64)
            call('freeze.py', first, '--pilot', '2', '--root', 'c'*64, reject=True)
            call('evaluate.py', first, '--jobs', '1')
            call('verify.py', first)
            import json
            summary = json.loads((first/'summary.json').read_bytes())
            self.assertEqual(summary['mode'], 'pilot')
            for cell in CELLS:
                result = summary['cells'][cell]
                self.assertEqual(len(result['failures']), 2)
                self.assertTrue(all('TimeoutError' in f['error'] for f in result['failures']))
            # Resume in the middle of a cube shard with different worker count.
            for cell in ('letters-standard', 'letters-ood', 'cube-standard', 'cube-ood'):
                path = Path('shards')/cell/'00000.jsonl'
                (second/path).parent.mkdir(parents=True)
                lines = (first/path).read_bytes().splitlines(keepends=True)
                (second/path).write_bytes(b''.join(lines[:1 if cell == 'cube-ood' else 2]))
            call('evaluate.py', second, '--jobs', '2')
            for f in [*first.glob('*.gz'), first/'summary.json']:
                self.assertEqual(f.read_bytes(), (second/f.name).read_bytes(), f.name)
            (second/'summary.json').write_bytes(b'{}')
            call('verify.py', second, reject=True)
            (first/'letters-ood.jsonl.gz').write_bytes(compress(b'{}\n'))
            call('verify.py', first, reject=True)
            with (root/'policy.py').open('ab') as f:
                f.write(b'\n')
            call('evaluate.py', first, reject=True)


if __name__ == '__main__':
    unittest.main()
