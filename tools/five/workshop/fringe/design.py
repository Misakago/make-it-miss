"""Separate, post-study camera experiment. The four registered draws never change."""
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
import sys
import time

HERE = Path(__file__).resolve().parent
TOOLS = HERE.parents[1]
ROOT = TOOLS.parents[1]
FIVE = ROOT/'five'
sys.path[:0] = [str(HERE), str(TOOLS/'wrist')]
import pairs as p
from pairs import check, digest, encode
from beacon import pulse_time, CHAIN

BASE = FIVE/'wrist'
DRAW = 6774746
DOMAIN = b'five-workshop-opening-v1/'
PER_TASK = 1000
LINE = b'    palm=c.morphologyEx(palm,c.MORPH_OPEN,n.ones((3,3),n.uint8))\n'
PREVIOUS = '45d2983eb1f392269e980d565672c14f53d8cf5927d14684e7ede36bd5b391e7'
SOURCE = '2392256ec378f26875549b79b76f89282b3cc631c4ac4537e6c66983fb19a0a5'
PROGRAMS = {'wrist': BASE/'policy.py', 'clean': HERE/'clean.py'}
HASHES = {'wrist': 'f6e6464eb3730bf1086252ebc736fddfdda9b37aa725dd2d2b900d9f6c88a7e9',
          'clean': '52a2fad458ddaf2992917da2c9deabb473ed4839efd5ad6f617301b897d59f1d'}
KNOWN = (0, 66, 347, 417, 489, 570, 793, 889)


def policies():
    before, after = [p.pinned(PROGRAMS[k], h) for k, h in HASHES.items()]
    marker = b'    p,a=box(max(parts(palm),key=c.contourArea))\n'
    check(len(before) == 4796 and before.count(marker) == 1 and len(LINE) == 65 and
          before.replace(marker, LINE+marker) == after and len(after) == 4861,
          'Expected exactly one added line')
    for raw in (before, after):
        p._compile(raw)
    return {k: dict(sha256=h, bytes=len(PROGRAMS[k].read_bytes())) for k,h in HASHES.items()}


def plan(running=False):
    prior = p.plan(False, running)
    check(digest(encode(prior)) == '4b08eb8c6ef9b05d051e983c281dbd2fb5a061335ac548a3d62a1ed25c66a841',
          'Changed paired study')
    pins = {k: digest((HERE/k).read_bytes()) for k in
            ['DESIGN.md', 'design.py', 'paired.py', 'study.py']}
    return dict(schema='five-workshop-opening-v1', primary=False,
                policies=policies(), added_line=LINE.decode(), study_pins=pins,
                prior_protocol_sha256=digest(encode(prior)), paired_summary_sha256=SOURCE,
                previous_public_randomness=PREVIOUS, known_cube_indices=list(KNOWN),
                round=DRAW, scheduled_utc=datetime.fromtimestamp(pulse_time(DRAW), timezone.utc).isoformat(),
                url=f'https://api.drand.sh/{CHAIN}/public/{DRAW}', domain=DOMAIN.decode(),
                runtime=prior['runtime'], tasks=list(p.TASKS), shifted=True,
                intervention=prior['intervention'], per_task=PER_TASK,
                order='wrist first on even zero-based indices, clean first on odd',
                endpoint='Report all paired gains and losses by task, including errors, with no pass gate.',
                capture='all eight known failures, index zero and either failure on every fresh task')


def registered(running=False):
    doc = plan(running)
    check((HERE/'protocol.json').read_bytes() == encode(doc), 'Different registered design or runtime')
    return doc


def prior_seeds():
    used, _ = p.excluded(PREVIOUS)
    check(len(used) == 205728, 'Unexpected earlier draw count')
    values = p.cue.draw(PREVIOUS, p.DOMAIN, len(p.TASKS)*p.COUNT, used)
    ids = {t: values[i*p.COUNT:(i+1)*p.COUNT] for i,t in enumerate(p.TASKS)}
    check(len(used) == 210728, 'Earlier paired count')
    return used, ids


def generate(root, used, n):
    """Draw in counter order. Reserve all 10-run browser seeds and earlier study IDs."""
    prefix = DOMAIN+bytes.fromhex(root)
    counter = 0
    values = []
    while len(values) < n:
        data = prefix+counter.to_bytes(8,'big')
        counter += 1
        seed = int.from_bytes(sha256(data).digest(), 'big') >> 203
        if seed >= 1 << 36 and seed not in used:
            values.append(seed)
            used.add(seed)
    return values


def schedule(doc, pulse=None, pilot=False):
    if pilot:
        check(pulse is None, 'No public pulse for a dry run')
        return dict(pilot=True, protocol_sha256=digest(encode(doc)),
                    seeds={t:[91352,91353] for t in doc['tasks']})
    check(pulse and time.time() >= pulse_time(DRAW), 'Wait for the preselected public round')
    root = p.check_beacon(pulse, DRAW)
    used, _ = prior_seeds()
    skipped = digest(encode(sorted(used)))
    check(root != PREVIOUS, 'Repeated public pulse')
    count = doc['per_task']
    values = generate(root, used, len(doc['tasks'])*count)
    return dict(pilot=False, protocol_sha256=digest(encode(doc)), root=root,
                beacon_sha256=digest(pulse), excluded_sha256=skipped, excluded_below=1 << 36,
                seeds={t:values[i*count:(i+1)*count] for i,t in enumerate(doc['tasks'])})
