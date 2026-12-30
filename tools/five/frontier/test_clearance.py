"""Synthetic checks only. Run with python -B tools/five/frontier/test_clearance.py."""
from copy import deepcopy
import unittest

if __package__:
    from . import clearance as c
else:
    import clearance as c


def hashed(row):
    row.pop('row_sha256', None)
    row['row_sha256'] = c.digest(c.encode(row))
    return row


def trial(mode):
    """An unsuccessful episode, two pushes, one view and one command."""
    move = [0, .1, .0, .07, .2, .04, 3., .0]
    h = c.digest(b'input')
    return hashed(dict(index=0, seed=1, task='shoves', shifted=False,
                       policy_sha256=c.HASH[mode], seconds=3., ok=False, error=None,
                       score=dict(ok=False, pushes=[['E',1.,32.,.5,.04],['J',2.,22.,-.1,.04]]),
                       events=[[0, 'S'], [0, 'M', *move]], frames=[[c.digest(b'state'),h]],
                       moves=1, views=1, action_sha256=c.digest(c.MOVE.pack(*move)),
                       rgb_sha256=h, trace_sha256=c.digest(b'trace'),
                       pulses=[[.5,1.,-18.,.001], [.7,1.,-18.,.001]],
                       forces=[dict(letter=letter, start_ms=t, end_ms=t+40, mass_kg=1.,
                                    wrench=[1.,-18.,0.,0.,0.,.001*(-18.)])
                               for letter,t in [('E',1000), ('J',2000)]]))


class Checks(unittest.TestCase):
    def setUp(self):
        self.a, self.b = trial('before'), trial('after')
        self.ref = deepcopy(self.a)
        self.pair = dict(index=0, before=self.a, after=self.b, order=['before','after'],
                         source_sha256=self.ref['row_sha256'])

    def test_plan_is_not_trigger_or_displacement(self):
        self.b['score']['pushes'][0][2] += 1
        r = c.compare(self.a,self.b)
        self.assertTrue(r['same_plan'] and r['same_triggers'])
        self.assertFalse(r['same_push_log'])
        self.b['score']['pushes'][0][1] += .01
        r = c.compare(self.a,self.b)
        self.assertTrue(r['same_targets'] and r['same_plan'])
        self.assertFalse(r['same_times'] or r['same_triggers'])
        self.b['score']['pushes'][0][0] = 'P'
        self.assertFalse(c.compare(self.a,self.b)['same_targets'])

    def test_missing_pushes_do_not_match(self):
        for row in (self.a, self.b):
            row['score']['pushes'].pop()
        r = c.compare(self.a,self.b)
        self.assertFalse(r['complete'] or r['same_triggers'] or r['same_times'])

    def test_changed_common_state_is_not_new_view(self):
        self.b['frames'][0][1] = c.digest(b'changed')
        self.b['frames'].append([c.digest(b'another state'),c.digest(b'new view')])
        r = c.compare(self.a,self.b)
        self.assertFalse(r['same_opening'])
        self.assertEqual((r['common_views'],r['differing_common_views']), (1,[0]))

    def test_bad_pair_after_rehash(self):
        self.assertEqual(len(c.pair_check(self.pair,self.ref)), 1)
        for change in ('clock','force','duration','image','command','order','plan'):
            p = deepcopy(self.pair)
            b = p['after']
            if change == 'clock':
                b['events'][0][0] = 10
            elif change == 'force':
                b['forces'][1]['wrench'][0] += .01
            elif change == 'duration':
                b['forces'][1]['end_ms'] += 10
            elif change == 'image':
                b['frames'][0][1] = c.digest(b'changed')
            elif change == 'command':
                b['events'][1][4] = -.0
            elif change == 'order':
                p['order'].reverse()
            else:
                b['pulses'][0][0] += .0001
            hashed(b)
            with self.subTest(change=change), self.assertRaises(ValueError):
                c.pair_check(p,self.ref)

    def test_all_outcomes_count_even_if_events_differ(self):
        rows = []
        for i,(old,new) in enumerate(((True,True),(False,True),(True,False),(False,False))):
            self.a.update(index=i, ok=old)
            self.b.update(index=i, ok=new)
            self.b['score']['pushes'][0][1] += 1
            rows.append(c.compare(self.a,self.b))
        report = c.counts(rows)
        self.assertEqual(report['matched_triggers'],0)
        self.assertEqual((report['n'],report['both'],report['neither']), (4,1,1))
        self.assertEqual((report['gains'],report['losses'],report['net']), ([1],[2],0))


if __name__ == '__main__':
    unittest.main()
