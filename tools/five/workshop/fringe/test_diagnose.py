"""Offline regression checks. No simulator or browser."""
import cmath
import json
import math
import unittest

import diagnose as audit


class Fringe(unittest.TestCase):
    def test_yaw_wrap_preserves_the_center(self):
        p = 17.1-33.2j
        offset = -2.15+7j
        for side in (-1, 1):
            angle = side*math.radians(44.9)
            turn = -side*math.radians(.65)
            q = (p-offset)*cmath.exp(-1j*turn)
            t = math.remainder(angle-turn, math.pi/2)
            o, a = audit.infer((p, angle), (q, t))
            self.assertAlmostEqual(abs(o-offset), 0)
            self.assertAlmostEqual(a, turn)

    def test_strict_threshold_before_rounding(self):
        report = audit.distribution([1.99, 2., 2.000001])
        self.assertEqual(report['above_mm']['2'], 1)

    def test_altered_record_or_action_is_rejected(self):
        summary, lines, _ = audit.inputs()
        pair = json.loads(lines[0])
        row = pair['wrist']
        row['events'][4][3] += .001
        with self.assertRaisesRegex(ValueError, 'pair_sha256'):
            audit.fingerprint(pair, 'pair_sha256')
        row.pop('row_sha256')
        row['row_sha256'] = audit.digest(audit.encode(row))
        with self.assertRaisesRegex(ValueError, 'Motion transcript'):
            audit.commands(pair, 'wrist', summary['policies']['wrist']['sha256'])

    def test_full_archive(self):
        report = audit.diagnose()
        self.assertEqual(report['all_pairs']['n'], 1000)
        self.assertEqual(report['passed']['n'], 992)
        self.assertEqual(report['passed']['above_mm']['2'], 18)
        self.assertEqual(report['failed']['above_mm']['2'], 8)
        self.assertEqual(report['verified_captures'], 41)
        misses = report['misses']
        self.assertEqual([m['index'] for m in misses], [0,66,347,417,489,570,793,889])
        self.assertEqual([m['index'] for m in misses if not m['earlier_pass']], [66])
        self.assertEqual([m['index'] for m in misses if not m['changed_support']], [347,417,570,793])
        self.assertEqual(report['captured_gains_with_extension'], {82:8,487:1,607:3,789:1})
        self.assertEqual(sum(m['pixels'] for m in misses), 201)
        for m in misses:
            self.assertEqual(m['pixels'], m['blue_and_gray'])
            self.assertEqual(m['raw_hsv_match'], 0)
            self.assertLess(m['max_edge_distance_px'], 1.46)
            self.assertGreater(m['shown_short_px'], 70)
            self.assertLessEqual(m['raw_short_px'], 60)


if __name__ == '__main__':
    unittest.main()
