"""No simulator or archives required. Run with python -B tools/five/frontier/test_revisit.py."""
from copy import deepcopy
import unittest

if __package__:
    from . import revisit as r
else:
    import revisit as r


def record(x=0., move=True):
    events = [[0., 'S', r.digest(b'pixel')]]
    act = b''
    if move:
        args = [0, x, .1, .12, .1, .02, .2, .0]
        act = r.cue.MOVE.pack(*args)
        events.append([0., 'M', *args])
    return dict(task='earbuds', seed=3, index=0, shifted=False, policy_sha256=r.TARGET,
                opening={'state_sha256':r.digest(b'opening')}, rgba_sha256=r.digest(b'shell'),
                action_sha256=r.digest(act), rgb_sha256=r.digest(b'pixel'),
                trace_sha256=r.digest(b'trace'), events=events, moves=int(move), views=1,
                ok=False, score=dict(ok=False,liftMm=0.), lifts_mm=[0.,0.],
                error=None, seconds=.2 if move else 0.)


class Checks(unittest.TestCase):
    def test_exact_packet_comparison(self):
        row = record()
        self.assertTrue(r.compare(row, row)['same_moves'])
        for other in (record(move=False), record(-.0), record(1e-14)):
            delta = r.compare(row, other)
            self.assertFalse(delta['same_moves'])
            self.assertEqual(delta['first_different_move'], 0)

    def test_sensor_order_is_independent_of_move_hash(self):
        a, b = record(), record()
        b['events'].reverse()
        delta = r.compare(a, b)
        self.assertTrue(delta['same_moves'])
        self.assertFalse(delta['same_timed_event_order'])

    def test_bad_pairing_even_after_rehash(self):
        ref = record()
        def verify(row):
            row['row_sha256'] = r.digest(r.encode(row))
            r.check_result(row, ref)
        verify(deepcopy(ref))
        for key, value in [('seed', 4), ('seconds', .4), ('opening', {}),
                           ('rgba_sha256', r.digest(b'native')), ('policy_sha256',r.cue.TARGET)]:
            with self.subTest(field=key), self.assertRaises(ValueError):
                verify({**ref, key:value})
        for event, pos, value in [(0,2,r.digest(b'other pixel')), (1,0,.1)]:
            other = deepcopy(ref)
            other['events'][event][pos] = value
            with self.assertRaises(ValueError):
                verify(other)


if __name__ == '__main__':
    unittest.main()
