"""Check the wrist verifier without generating a trial or using an active file."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

if __package__:
    from . import seal
else:
    import seal


class WristVerifier(unittest.TestCase):
    def test_build_identity(self):
        builder=seal.module('wrist/assemble.py').builder()
        self.assertEqual(builder.NEXT,seal.FIVE/'wrist')
        self.assertEqual(builder.ROOT,seal.FIVE/'runs/wrist-rig')
        builder.NEXT=seal.FIVE/'frontier'
        files=builder.inputs(False,'ffd83462b491662b794f3b449ae4663b9c5974090ffae708d661a8420573eb12')
        reg=json.loads(files[Path('five/registration.json')])
        self.assertIn(reg['primary']['files']['policy.py'],seal.EARLIER_PROGRAMS)
        self.assertEqual(reg['round'],seal.THIRD_ROUND)

    def test_new_checker_does_not_change_old(self):
        prior=seal.module('repair/seal.py')
        caller=seal.checker('01'*32,7000000,'ab'*32)
        self.assertEqual(prior.PULSE,seal.SECOND)
        self.assertNotEqual(caller.PULSE,prior.PULSE)
        with self.assertRaises(ValueError):
            caller.beacon((seal.FIVE/'frontier/evidence/extra/beacon.json').read_bytes())

    def test_exclusions(self):
        a=seal.checker('01'*32,7000000,'ab'*32)
        first,paired,summary=seal.schedules(a,seal.cue_pulse())
        self.assertEqual(summary['distinct_previous'],155408)
        self.assertEqual(sum(map(len,first.values())),50000)
        self.assertEqual(sum(map(len,paired.values())),320)
        self.assertEqual(summary['overlap'],0)
        self.assertEqual(len(summary['previous_pulses']),4)
        with self.assertRaisesRegex(ValueError,'Repeated'):
            seal.schedules(a,seal.THIRD)
        taken=json.loads((seal.FIVE/'frontier/evidence/extra/seed.json').read_bytes())
        used=taken['seeds']['earbuds-ood'][-1]
        original=a.layout
        def planted(pulse):
            one,two,ids=original(pulse)
            if pulse==a.PULSE:
                ids.remove(two['pens'][3])
                two['pens'][3]=used
                ids.add(used)
            return one,two,ids
        with patch.object(a,'layout',side_effect=planted):
            with self.assertRaisesRegex(ValueError,'overlaps'):
                seal.schedules(a,seal.cue_pulse())

    def test_reject_existing_output(self):
        with tempfile.TemporaryDirectory() as d:
            target=Path(d)
            seal.directory(target,{},True)
            (target/'other').mkdir()
            with self.assertRaisesRegex(ValueError,'new or empty'):
                seal.directory(target,{},True)


if __name__=='__main__':
    unittest.main()
