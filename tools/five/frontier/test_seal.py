"""Offline checks using only old public sources, first-round logs and synthetic IDs."""
from contextlib import redirect_stderr
from hashlib import sha256
from io import StringIO
import json
import sys
import unittest
from unittest.mock import Mock, patch

if __package__:
    from . import seal
else:
    import seal


class AuditTests(unittest.TestCase):
    def test_public_first_draw_in_private_checker(self):
        prior = seal.module('repair/seal.py')
        audit = seal.checker(prior.crosscheck.REGISTRATION, 6773846, prior.crosscheck.ROOT)
        reg = json.loads((seal.FIVE/'registration.json').read_bytes())
        primary, paired, _ = audit.layout(audit.PULSE)
        root = seal.FIVE/'evidence'
        audit.beacon((root/'primary/beacon.json').read_bytes())
        audit.receipt(root/'primary', reg, 'primary', primary)
        audit.receipt(root/'stress', reg, 'paired', paired)
        self.assertEqual(prior.PULSE, seal.SECOND)
        self.assertEqual(prior.ROUND, 6773996)
        with self.assertRaisesRegex(ValueError, 'public pulse'):
            prior.beacon((root/'primary/beacon.json').read_bytes())
        primary['cube-ood'].reverse()
        with self.assertRaisesRegex(ValueError, 'schedule'):
            audit.receipt(root/'primary', reg, 'primary', primary)

    def test_builder_against_second_registration(self):
        prior = seal.module('repair/seal.py')
        builder = seal.module('frontier/assemble.py').builder()
        builder.NEXT = seal.FIVE/'next'
        files = builder.inputs(False, prior.REG)
        reg = json.loads(files[seal.Path('five/registration.json')])
        self.assertEqual(len(reg['primary']['files']), 14)
        self.assertEqual(sha256(files[seal.Path('five/policy.py')]).hexdigest(),
                         reg['primary']['files']['policy.py'])
        with self.assertRaisesRegex(ValueError, 'Changed source'):
            builder.inputs(False, '0'*64)

    def test_exclusion_of_prior_studies(self):
        audit = seal.checker('12'*32, 7_000_000, 'ab'*32)
        cue = '34'*32
        primary, camera, coverage = seal.schedules(audit, cue)
        self.assertEqual(len(primary), 10)
        self.assertEqual(len(camera), 5)
        self.assertEqual(coverage['distinct_current'], 50320)
        self.assertEqual(coverage['overlap'], 0)
        # Force a collision with each supplementary stream. The checker must
        # reject the assigned draw without replacing the offending index.
        layout = audit.layout
        earlier = layout(audit.crosscheck.ROOT)[2] | layout(seal.SECOND)[2]
        transfer = audit.draw(seal.SECOND, b'five-contact-transfer-v1/', 320, earlier)
        earbuds = audit.draw(cue, b'five-earbud-cue-v1/', 128, earlier)
        for used in (transfer[0], earbuds[-1]):
            def collision(root):
                a,b,ids = layout(root)
                if root == audit.PULSE:
                    ids.remove(a['cube-ood'][0])
                    a['cube-ood'][0] = used
                    ids.add(used)
                return a,b,ids
            with patch.object(audit,'layout',side_effect=collision):
                with self.assertRaisesRegex(ValueError, 'overlaps'):
                    seal.schedules(audit, cue)
        with self.assertRaisesRegex(ValueError, 'Repeated'):
            seal.schedules(audit, seal.SECOND)

    def test_separate_extra_archive_is_not_traversed(self):
        root, extra, stray = Mock(), Mock(), Mock()
        root.is_symlink.return_value = extra.is_symlink.return_value = False
        extra.name = 'extra'
        stray.name = 'summary.json'
        root.iterdir.return_value = [extra]
        seal.directory(root, {}, True)
        extra.iterdir.assert_not_called()
        root.iterdir.return_value = [extra, stray]
        with self.assertRaisesRegex(ValueError, 'only extra'):
            seal.directory(root, {}, True)

    def test_auxiliary_beacon_pins(self):
        signature = bytes(range(96))
        root = sha256(signature).hexdigest()
        raw = json.dumps(dict(round=seal.CUE_ROUND, signature=signature.hex(), randomness=root)).encode()
        with patch.object(seal.Path,'read_bytes',return_value=raw):
            with self.assertRaisesRegex(ValueError, 'Changed'):
                seal.cue_pulse()
            with patch.object(seal,'CUE_BEACON',sha256(raw).hexdigest()):
                with self.assertRaisesRegex(ValueError, 'Different'):
                    seal.cue_pulse()
                with patch.object(seal,'CUE',root):
                    self.assertEqual(seal.cue_pulse(), root)

    def test_cli_requires_independent_pins(self):
        for argv in (['verify','--pulse','01'*32], ['pack','--registration-sha256','01'*32],
                     ['verify','--pulse','wrong','--registration-sha256','01'*32]):
            with patch.object(sys,'argv',['seal.py',*argv]), redirect_stderr(StringIO()):
                with self.assertRaises(SystemExit) as result:
                    seal.main()
                self.assertEqual(result.exception.code, 2)


if __name__ == '__main__':
    unittest.main()
