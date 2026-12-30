"""Offline, serial ZIP tests. Only the public subset and temporary files are used."""
from contextlib import redirect_stdout
import gzip
from hashlib import sha256
from io import StringIO
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from zipfile import ZipFile

sys.dont_write_bytecode = True
if __package__:
    from . import bundle as kit
else:
    import bundle as kit


class BundleTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        sandbox = kit.ROOT/'.tmp/kit5'
        sandbox.mkdir(parents=True, exist_ok=True)
        if sandbox.resolve() != sandbox:
            raise ValueError('Expected a local test folder')
        temp = tempfile.TemporaryDirectory(dir=sandbox)
        cls.addClassCleanup(temp.cleanup)
        cls.root = Path(temp.name)
        if cls.root.resolve().parent != sandbox:
            raise ValueError('Temporary test folder outside sandbox')

    def test_inventory(self):
        part, full = map(lambda flag:set(kit.inventory(flag)), (True, False))
        self.assertLess(part, full)
        for member in full:
            self.assertNotIn('runs', Path(member).parts)
            self.assertFalse(member.endswith(('.mp4','.mjs','.ts','.js','.env','.whl')))
            self.assertTrue(member.startswith(('five/', 'tools/five/')) or member in {'LICENSE','NOTICE'})
        for prefix in kit.PREFIX:
            self.assertIn(prefix+'registration.json', part)
            for cell in kit.CELLS:
                self.assertIn(prefix+'evidence/primary/'+cell+'.jsonl.gz', full)
        self.assertEqual({x.split('/')[-1] for x in full if x.startswith('five/analysis/clearance/')},
                         {'README.md','pairs.jsonl.gz','comparisons.jsonl.gz','summary.json'})
        for name in ('WALKTHROUGH.md','SELECTION.md','CONTACTS.md'):
            self.assertIn('five/frontier/'+name, part)
        for name in ('receipt.py','first_take.py','frontier/pulses.py'):
            self.assertIn('tools/five/'+name, part)
        self.assertEqual({x for x in full-part if x.startswith(kit.MEASUREMENTS)},
                         {kit.MEASUREMENTS+name for name in
                          ('README.md','summary.json','shoves-standard.jsonl.gz','shoves-ood.jsonl.gz')})
        self.assertEqual({x.split('/')[-1] for x in full-part if x.startswith('five/analysis/rail/')},
                         {'README.md','layouts.jsonl.gz','openings.zip','summary.json'})
        self.assertIn('tools/five/frontier/rail.py', part)
        self.assertNotIn('five/frontier/evidence/extra/summary.json', part)
        self.assertIn('five/frontier/evidence/extra/summary.json', full)
        self.assertIn('five/analysis/layouts/frontier.json', full)

    def test_reject_paths_and_unlisted_attachments(self):
        for name in ('../out', 'x/../y', 'five/runs/data', '/unsafe', 'x\\y', 'x:y', '.env', 'x//y'):
            with self.subTest(name=name), self.assertRaises(ValueError):
                kit.safe(self.root, name)
        for name, member in [('openings.zip', 'pens-000.png'),
                             ('captures.zip','000/shoves-ood/record.json'),
                             ('recheck.zip','pens-ood-4278/rgb-01.png'),
                             ('frames.zip','000/shell/render.png')]:
            archive = self.root/name
            with ZipFile(archive, 'x') as z:
                z.writestr(member, b'test')
            kit.photos(archive)
            with ZipFile(archive, 'a') as z:
                z.writestr('other.txt', b'unlisted')
            with self.assertRaises(ValueError):
                kit.photos(archive)

    def test_reject_missing_files_and_overwrite(self):
        target = self.root/'three-draws-audit.zip'
        with self.assertRaisesRegex(ValueError, 'Missing'):
            kit.run(self.root, target)
        with self.assertRaisesRegex(ValueError, 'partial.zip'):
            kit.run(self.root, target, partial=True)
        self.assertFalse(target.exists())
        target.write_bytes(b'kept')
        with self.assertRaisesRegex(ValueError, 'must not exist'):
            kit.run(self.root, target)
        self.assertEqual(target.read_bytes(), b'kept')

    def test_separate_seals(self):
        prefix = 'five/frontier/'
        folder = prefix+'evidence/'
        records = {'primary/summary.json':'a'*64, 'check.json':'b'*64}
        hashes = {folder+k:h for k,h in records.items()}
        hashes[folder+'SHA256SUMS'] = sha256(kit.manifest(records)).hexdigest()
        hashes[folder+'extra/summary.json'] = 'c'*64
        kit.check_seal(prefix, hashes)
        hashes[folder+'check.json'] = 'd'*64
        with self.assertRaisesRegex(ValueError, 'seal'):
            kit.check_seal(prefix, hashes)

    def test_replay_differences_and_missing_measurements(self):
        # Tiny synthetic records exercise both outcome directions, a changed
        # photograph on a pass, and an error before a measurement was possible.
        old, replay = self.root/'old.gz', self.root/'fresh.gz'
        originals, reports = [], []

        def stamp(obj, field='row_sha256'):
            return dict(obj, **{field:sha256(kit.canonical(obj)).hexdigest()})

        def write(path, rows):
            path.write_bytes(gzip.compress(b''.join(kit.canonical(r) for r in rows)))

        for i in range(3):
            original = dict(index=i, seed=10+i, task='shoves', shifted=True, policy_sha256='x',
                            ok=i!=1, score={'ok':i!=1}, seconds=2., error=None, rgb_sha256='a',
                            action_sha256='b', trace_sha256='c')
            new = dict(original, ok=i!=2, score={'ok':i!=2}, rgb_sha256='d', trace_sha256='e')
            if i == 2:
                new.update(error='Host failed', seconds=None, action_sha256='f')
            originals.append(stamp(original))
            events = [dict(letter=k, clear_before_ms=10, displacement_mm=19.9,
                           touching_before=False, touching_at_start=False, contact_steps_during=0,
                           contact_steps_after_to_log=0, duration_s=.04, off_s=1., log_s=1.21,
                           regrasp_s=1.9, credit_s=1.9) for k in 'JE'] if i < 2 else []
            reports.append(dict(index=i, seed=new['seed'], row_sha256=originals[-1]['row_sha256'],
                                fresh=stamp(new), archived_ok=original['ok'], replay_ok=new['ok'],
                                error=new['error'], rgb_sha256=new['rgb_sha256'], action_sha256=new['action_sha256'],
                                different_fields=sorted(k for k in new if new[k] != original[k]),
                                two_distinct=bool(events), pulses=events))

        def verify(data):
            write(replay, [stamp(r, 'audit_sha256') for r in data])
            total = kit.pulse_counts()
            cell = kit.pulse_cell(old, replay, 'shoves-ood', 'x', 3, total)
            self.assertEqual(cell['counts'], total)
            return cell

        write(old, originals)
        cell = verify(reports)
        self.assertEqual(cell['archived_failures'], [1])
        self.assertEqual(cell['replay_failures'], [2])
        self.assertEqual(cell['changed_outcomes'], [1,2])
        counts = cell['counts']
        self.assertEqual(counts['matches'], dict(ok=1,score=1,action_sha256=2,rgb_sha256=0,trace_sha256=0))
        self.assertEqual((counts['errors'], counts['unknown_measurements']), (1,1))
        self.assertEqual((counts['pulses'], counts['moved_20mm'], counts['min_displacement_mm']), (4,0,19.9))
        for change in (dict(row_sha256='z'*64), dict(different_fields=[]), dict(two_distinct=False),
                       dict(fresh=dict(reports[0]['fresh'], seconds=99.))):
            with self.subTest(field=next(iter(change))), self.assertRaises(ValueError):
                verify([dict(reports[0], **change), *reports[1:]])
        for rows in (reports[:2], reports+reports[:1], list(reversed(reports))):
            with self.assertRaises(ValueError):
                verify(rows)

    def test_clean_round_trip(self):
        out, copy, folder = self.root/'one.partial.zip', self.root/'two.partial.zip', self.root/'clean'
        with redirect_stdout(StringIO()):
            pin = kit.run(kit.ROOT, out, partial=True)
        with ZipFile(out) as z:
            names = sorted([*kit.inventory(True), 'README.md', 'SHA256SUMS'])
            self.assertEqual(z.namelist(), names)
            self.assertEqual(sha256(z.read('SHA256SUMS')).hexdigest(), pin)
            self.assertTrue(z.read('README.md').startswith(b'# DEVELOPMENT SAMPLE'))
            z.extractall(folder)
        # Isolated mode, no site-packages, no imports from the working tree.
        def command(*args):
            return subprocess.run([sys.executable, '-I', '-S', '-B', 'tools/five/frontier/bundle.py', *args],
                                  cwd=folder, capture_output=True, text=True, encoding='utf-8')
        no = command('--check')
        self.assertNotEqual(no.returncode, 0)
        self.assertIn('Missing', no.stderr)
        yes = command('--partial', '--check', '--expect-manifest', pin)
        self.assertEqual(yes.returncode, 0, yes.stderr)
        rebuilt = command('--partial', '--out', str(copy))
        self.assertEqual(rebuilt.returncode, 0, rebuilt.stderr)
        self.assertEqual(kit.digest(out), kit.digest(copy))
        (folder/'five/frontier/policy.py').write_bytes(b'changed')
        changed = command('--partial', '--check')
        self.assertNotEqual(changed.returncode, 0)
        self.assertIn('Registered file changed', changed.stderr)


if __name__ == '__main__':
    unittest.main()
