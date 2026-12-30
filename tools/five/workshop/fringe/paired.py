"""Two isolated controllers, one shifted start and identical photos on a common prefix.

The frozen runner owns both simulations. Only the host can inspect trajectory
state or reuse a photograph. Once a prefix differs, the camera stays live.
"""
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import struct
import sys
from zipfile import ZIP_STORED, ZipFile

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[2]/'wrist'))
import pairs
from pairs import check, digest, encode

p = pairs
ARMS = ('wrist', 'clean')
MOVE = p.cue.MOVE
EMPTY = digest(b'')
ROW_FIELDS = p.crosscheck.ROW_FIELDS | {'state_sha256', 'events', 'refused', 'frames', 'frames_sha256'}


def order(i):
    return list(ARMS if i % 2 == 0 else ARMS[::-1])


def retain(pair, keep=False):
    return keep or pair['index'] == 0 or any(not pair[k]['ok'] for k in ARMS)


def records(pair, keep=False):
    if not retain(pair, keep) or 'error' in pair['opening']:
        return
    yield 'opening', None, 0
    for k in pair['order']:
        for j in range(1, pair[k]['views']):
            yield f'{k}/{j:02}', k, j


def snapshot(m, d):
    """Integration state includes controls, applied forces and solver warm starts.

    Also include cached body and render transforms. At a notification boundary
    these do not necessarily describe the same instant as integrated qpos.
    """
    import mujoco as mj
    spec = mj.mjtState.mjSTATE_INTEGRATION
    values = p.np.empty(mj.mj_stateSize(m, spec))
    mj.mj_getState(m, d, values, spec)
    h = sha256(struct.pack('<d', d.time))
    for a in (values, d.xpos, d.xmat):
        h.update(a.tobytes())
    h.update(bytes.fromhex(p.capture_once.scene_key(m, d)))
    return h.hexdigest()


def witness(event, state, motion, reused):
    return dict(event=event, state_sha256=state, motion_sha256=motion, reused=reused)


def matches(prior, current):
    return all(prior[k] == current[k] for k in ('event', 'state_sha256', 'motion_sha256'))


class Session:
    """Forward requests unchanged. No camera state goes to the actor."""
    def __init__(self, actor, camera, opening, reference=None):
        self.actor, self.render, self.reference = actor, camera, reference
        self.sha256 = actor.sha256
        self.moves, self.motion = 0, sha256()
        self.marks = [] if 'error' in opening else [witness(0, digest(encode(opening['state'])), EMPTY, True)]

    @property
    def last(self):
        return self.actor.last

    @last.setter
    def last(self, value):
        self.actor.last = value

    def play(self, see, move):
        def send(*args):
            self.moves += 1
            self.motion.update(MOVE.pack(*args))
            return move(*args)
        return self.actor.play(see, send)

    def camera(self, m, d):
        # pairs.play serves the shared opening itself. This starts at read #2.
        j = len(self.marks)
        mark = witness(self.moves+j, snapshot(m, d), self.motion.hexdigest(), False)
        if self.reference is not None:
            marks, images = self.reference
            if j < len(marks) and matches(marks[j], mark):
                mark['reused'] = True
                self.marks.append(mark)
                return images[j][0]  # pairs.play copies before applying the fixed warp.
            self.reference = None
        raw = self.render(m, d)
        check(snapshot(m, d) == mark['state_sha256'], 'Camera modified the simulation')
        self.marks.append(mark)
        return raw


def assignment(task, i, seed, plan_sha, programs, keep):
    check(task in p.TASKS and type(i) is int and i >= 0 and type(seed) is int and 0 <= seed < 2**53
          and type(keep) is bool and p.HEX.fullmatch(plan_sha), 'Invalid assignment')
    check(set(programs) == set(ARMS) and all(p.HEX.fullmatch(v) for v in programs.values()), 'Wrong programs')


def pack(pair, opening, images, keep):
    buf = BytesIO()
    with ZipFile(buf, 'w') as z:
        p.cue.put(z, 'record.json', encode(pair))
        for label, k, j in records(pair, keep):
            raw, shown = images[k][j] if k else opening
            for suffix, image in (('raw', raw), ('shown', shown)):
                png = BytesIO()
                p.Image.fromarray(image).save(png, format='PNG', compress_level=3)
                p.cue.put(z, f'{label}-{suffix}.png', png.getvalue())
    return buf.getvalue()


def run(task, i, seed, plan_sha, workers, camera, keep=False):
    programs = {k: w.sha256 for k, w in workers.items()}
    assignment(task, i, seed, plan_sha, programs, keep)
    check(all(not w.in_process for w in workers.values()), 'Use isolated workers')
    warp, affine = p.transform(seed)
    try:
        opening, photos = p.opening(camera, task, seed, warp)
    except Exception as exc:
        opening, photos = dict(error=p.failure(exc)), None
    pair = dict(task=task, index=i, seed=seed, protocol_sha256=plan_sha,
                order=order(i), opening=opening, affine=affine, camera={})
    images, reference = {}, None
    for k in pair['order']:
        session = Session(workers[k], camera, opening, reference)
        row, images[k] = p.play(task, i, seed, session, session.camera, opening, photos, warp)
        pair[k] = row
        marks = session.marks[:row['views']]
        pair['camera'][k] = marks
        reference = marks, images[k]
    pair['pair_sha256'] = digest(encode(pair))
    validate(pair, task, i, seed, plan_sha, programs)
    return pack(pair, photos, images, keep)


def check_prefix(pair):
    prior = None
    for side in pair['order']:
        marks, events = pair['camera'][side], pair[side]['events']
        check(type(marks) is list and len(marks) == pair[side]['views'], 'Missing read witnesses')
        motion, j = sha256(), 0
        for n, e in enumerate(events):
            if e[1] == 'M':
                motion.update(MOVE.pack(*e[2:]))
                continue
            mark = marks[j]
            state = mark['state_sha256']
            check(p.HEX.fullmatch(state), 'Invalid camera state digest')
            if not j:
                check(state == pair[side]['state_sha256'] and n == 0, 'Opening state mismatch')
                reuse = True
            elif prior and j < len(prior) and matches(prior[j], mark):
                reuse = True
                first = pair[pair['order'][0]]['events'][n]
                check(e == first, 'Common-prefix pixels differ')
            else:
                prior = None
                reuse = False
            check(encode(mark) == encode(witness(n, state, motion.hexdigest(), reuse)), 'False reuse claim')
            j += 1
        prior = marks


def validate(pair, task, i, seed, plan_sha, programs):
    p.fingerprint(pair, 'pair_sha256')
    fields = {'task', 'index', 'seed', 'protocol_sha256', 'order', 'opening', 'affine',
              'camera', 'pair_sha256', *ARMS}
    check(set(pair) == fields and pair['task'] == task and type(pair['index']) is int
          and pair['index'] == i and type(pair['seed']) is int and pair['seed'] == seed
          and pair['protocol_sha256'] == plan_sha and pair['order'] == order(i)
          and set(pair['camera']) == set(ARMS), 'Wrong schema or assignment')
    warp, affine = p.transform(seed)
    check(encode(pair['affine']) == encode(affine), 'Wrong camera transform')
    first = pair['opening']
    if 'error' in first:
        check(set(first) == {'error'} and isinstance(first['error'], str) and first['error'], 'Opening error')
    else:
        state = first['state']
        check(set(first) == {'raw', 'shown', 'state'} and
              set(state) == {'scene_sha256', 'integration_sha256', 'model_sha256', 'pending'} and
              all(p.HEX.fullmatch(v) for v in (first['raw'], first['shown'], state['scene_sha256'],
                  state['integration_sha256'], state['model_sha256'])) and
              state['pending'] == p.expected_pulses(task, seed), 'Invalid opening or planned pushes')
    for k in ARMS:
        r = pair[k]
        check(set(r) == ROW_FIELDS and type(r['index']) is int and isinstance(r['events'], list),
              'Invalid episode fields')
        p.check_row(r, task+'-ood', i, seed, programs[k])
        check(r['error'] is None or isinstance(r['error'], str) and r['error'] and not r['ok'], 'Error status')
        if r['seconds'] is None:
            check(r['error'] and r['score'] == {'ok': False} and
                  all(r[v] is None for v in ('warnings', 'arms_hit', 'penetration_mm')), 'Host error')
        else:
            check(type(r['seconds']) in (int, float) and 0 <= r['seconds'] <= 45.001 and
                  type(r['warnings']) is int and r['warnings'] >= 0 and type(r['arms_hit']) is bool and
                  type(r['penetration_mm']) in (int, float) and r['penetration_mm'] >= 0, 'Host fields')
        if 'error' in first or r['state_sha256'] != digest(encode(first['state'])):
            check(r['error'] and not r['events'] and r['seconds'] is None, 'Unmatched opening')
        p.timeline(r, first)
        if r['ok']:
            p.crosscheck.physical(r, {})
    check_prefix(pair)
    return warp


def replay(actor, row, shown):
    """Require the recorded interleaving and compare each command, including -0."""
    class Refused(Exception):
        pass

    n = j = 0
    events = row['events']

    def see():
        nonlocal n, j
        if n == len(events) and row['refused'] == 'S':
            raise Refused
        check(n < len(events) and events[n][1] == 'S', 'Unexpected replay read')
        n += 1
        j += 1
        return shown[j-1]

    def move(*args):
        nonlocal n
        check(n < len(events) and events[n][1] == 'M' and
              MOVE.pack(*args) == MOVE.pack(*events[n][2:]), 'Different replay command')
        n += 1
        if n == len(events) and row['refused'] == 'M':
            raise Refused

    actor.last = None
    error = None
    try:
        actor.play(see, move)
    except Refused:
        error = row['error']
    except Exception as exc:
        error = f'{type(exc).__name__}: {exc}'[:180]
    check(error == row['error'] and n == len(events) and j == len(shown) and actor.last
          and all(row[k] == v for k, v in actor.last.items()), 'Actor replay mismatch')


def check_images(z, pair, warp, actors):
    def photo(name, shown_hash, raw_hash):
        a = p.read_png(z, name+'-raw.png')
        b = p.read_png(z, name+'-shown.png')
        check(digest(a) == raw_hash and digest(b) == shown_hash and p.np.array_equal(warp(a), b),
              'Different pixels at '+name)
        return b

    opening = pair['opening']
    first = photo('opening', opening['shown'], opening['raw'])
    for k in pair['order']:
        r = pair[k]
        rgb, trace, images = sha256(), sha256(), []
        for e in r['events']:
            if e[1] == 'S':
                b = first if not images else photo(f'{k}/{len(images):02}', *e[2:])
                images.append(b)
                rgb.update(b)
                trace.update(p.HEADER)
                trace.update(b)
            else:
                trace.update(b'M'+MOVE.pack(*e[2:]))
        check(rgb.hexdigest() == r['rgb_sha256'] and trace.hexdigest() == r['trace_sha256'],
              'Wrong retained image or event digest')
        if actors is not None and images:
            replay(actors[k], r, images)


def inspect(raw, task, i, seed, plan_sha, programs, keep=False, actors=None):
    assignment(task, i, seed, plan_sha, programs, keep)
    if actors is not None:
        check({k: w.sha256 for k, w in actors.items()} == programs and
              all(not w.in_process for w in actors.values()), 'Wrong replay actors')
    with ZipFile(BytesIO(raw)) as z:
        check(all(e.compress_type == ZIP_STORED and e.file_size == e.compress_size <= 3*1024**2
                  and e.filename == e.orig_filename for e in z.infolist()), 'Invalid archive member')
        line = z.read('record.json')
        pair = json.loads(line)
        check(encode(pair) == line, 'Noncanonical pair')
        warp = validate(pair, task, i, seed, plan_sha, programs)
        names = ['record.json']+[f'{name}-{suffix}.png' for name, _, _ in records(pair, keep)
                                  for suffix in ('raw', 'shown')]
        check(z.namelist() == names, 'Wrong capture inventory')
        if len(names) > 1:
            check_images(z, pair, warp, actors)
    return pair
