"""Verify an in-memory website receipt against a local frozen policy.

    python -B tools/five/receipt.py episode.zip

Requires the native Python environment in five/requirements.txt. No extraction,
network, physics or code execution from the ZIP. A matched rejection is a
failed episode with a reproducible input prefix, never a successful task.
"""
import argparse
import gzip
from hashlib import sha256
from io import BytesIO
import json
import math
import re
from pathlib import Path
import stat
import struct
import sys
from zipfile import BadZipFile, ZipFile, ZIP_DEFLATED, ZIP_STORED
import zlib

import numpy as np
from PIL import Image

sys.dont_write_bytecode = True
FIVE = Path(__file__).resolve().parents[2]/'five'
sys.path.insert(0, str(FIVE))
from isolated import Worker, PolicyError

REGISTRATIONS = (
    (FIVE, '5c050bd3e6267bbe4034a46341c1dd40d6dc5ae2a5e8809895a94d81a1d8ecc9'),
    (FIVE/'next', '0d25a5768b31e85f015ae0dd1043bb367e1f7cfc2a1b889134b36b941ebc8e84'),
    (FIVE/'frontier', 'ffd83462b491662b794f3b449ae4663b9c5974090ffae708d661a8420573eb12'),
)
FIELDS = ['time_s','arm','x_m','y_m','z_m','yaw_rad','gap_m','duration_s','roll_rad']
MOVE = struct.Struct('<B7d')
W, H = 1040, 768
PNG = b'\x89PNG\r\n\x1a\n'+struct.pack('>I4sIIBBBBB', 13, b'IHDR', W, H, 8, 2, 0, 0, 0)
WEB_ERROR = 'RangeError: Invalid arm or non-finite target'
NATIVE_ERROR = 'Expected seven finite numbers at line 6'
LIMITS = {'policy.py':5000, 'actions.bin':MOVE.size*96, 'control.json':131072,
          'record.json':65536, 'README.txt':32768}
IMAGES = [f'rgb-{i:02d}.png' for i in range(64)]


def check(ok, message):
    if not ok:
        raise ValueError(message)


def digest(data):
    return sha256(data).hexdigest()


def number(x):
    return type(x) in (int, float) and math.isfinite(x)


def document(archive, name):
    def fields(pairs):
        values = dict(pairs)
        check(len(values) == len(pairs), 'Duplicate JSON key in '+name)
        return values

    obj = json.loads(archive.read(name).decode('utf8'), object_pairs_hook=fields)
    # Reject non-finite numbers, including overflowing exponents.
    json.dumps(obj, allow_nan=False)
    check(type(obj) is dict, 'Expected a JSON object in '+name)
    return obj


def local_program(raw, expected):
    check(digest(raw) == expected, 'policy.py digest mismatch')
    for version, (folder, pin) in enumerate(REGISTRATIONS, 1):
        declaration = (folder/'registration.json').read_bytes()
        check(digest(declaration) == pin, 'Local registration changed')
        plan = json.loads(declaration)['primary']
        if plan['files']['policy.py'] == expected:
            program = folder/'policy.py'
            check(program.read_bytes() == raw and len(raw) == plan['policy_bytes'],
                  'Receipt differs from local policy')
            check(digest((FIVE/'isolated.py').read_bytes()) == plan['files']['isolated.py'],
                  'Local policy adapter changed')
            return version, program
    raise ValueError('Unknown policy, only three locally registered versions are supported')


def envelope(z):
    entries = z.infolist()
    check(len(set(z.namelist())) == len(entries) <= len(LIMITS)+len(IMAGES), 'Duplicate or excessive ZIP entries')
    for item in entries:
        name = item.filename
        limit = LIMITS.get(name, 3*1024*1024 if name in IMAGES else -1)
        check(item.orig_filename == name and 0 <= item.file_size <= limit and
              item.compress_type in (ZIP_STORED, ZIP_DEFLATED) and not item.flag_bits & 1 and
              not stat.S_ISLNK(item.external_attr >> 16), 'Unexpected ZIP member, encoding or size')
    row, control = document(z, 'record.json'), document(z, 'control.json')
    views, moves = row['views'], row['moves']
    check(type(views) is int and 1 <= views <= 64 and type(moves) is int and 0 <= moves <= 96,
          'Invalid view or action count')
    check(set(z.namelist()) == set(LIMITS) | set(IMAGES[:views]), 'Missing or extra ZIP member')
    z.read('README.txt').decode('utf8')
    version, source = local_program(z.read('policy.py'), row['policy_sha256'])
    origin = control['origin']
    check((origin in ('native-development', 'native-reconstruction') and 'origin' not in row and 'challenge' not in row)
          or (origin == 'browser' and row['origin'] == origin), 'Origin mismatch')
    check(type(row['seed']) is int and 0 <= row['seed'] < 2**53 and type(row['shifted']) is bool
          and row['task'] in ('shoves','letters','pens','cube','earbuds'), 'Invalid layout fields')
    if 'challenge' in row:
        spec = row['challenge']
        selected = re.fullmatch(r'aim:(0|-?[1-9][0-9]?),(0|-?[1-9][0-9]?)', spec) if type(spec) is str else None
        manual = selected is not None and all(abs(int(x)) <= 60 for x in selected.groups())
        check((row['task'], spec) in (('earbuds','shell'),('shoves','wide'))
              or (row['task'] == 'shoves' and manual), 'Invalid challenge')
    if origin == 'native-reconstruction':
        check(version == 3 and row['shifted'] and type(control['index']) is int and control['index'] == 0,
              'Expected the first shifted trial from draw three')
        from freeze import encode
        root = FIVE/'frontier/evidence/primary'
        name = row['task']+'-ood'
        cell = json.loads((root/'summary.json').read_bytes())['cells'][name]
        body = (root/(name+'.jsonl.gz')).read_bytes()
        check(digest(body) == cell['gzip_sha256'], 'Local archive fingerprint mismatch')
        payload = gzip.decompress(body)
        check(digest(payload) == cell['rows_sha256'], 'Local archive contents mismatch')
        original = json.loads(payload.split(b'\n', 1)[0])
        fingerprint = original.pop('row_sha256')
        check(fingerprint == control['source_row_sha256'] == digest(encode(original))
              and original.pop('index') == 0 and original.keys() == row.keys(), 'Reconstruction source mismatch')
        diff = sorted(k for k in original if row[k] != original[k])
        check(diff == control['differences'] and set(diff) <= {'rgb_sha256','trace_sha256'},
              'Reconstruction differs from the selected commands, outcome or declared RGB changes')
    check(type(row['ok']) is bool and type(row['score']['ok']) is bool
          and type(row['arms_hit']) is bool and type(row['warnings']) is int and row['warnings'] >= 0
          and number(row['penetration_mm']) and row['penetration_mm'] >= 0
          and (not row['ok'] or row['score']['ok'] and row['error'] is None and not row['arms_hit']
               and row['warnings'] == 0 and row['penetration_mm'] <= 2), 'Conflicting status fields')
    check(control['action_fields'] == FIELDS and type(control['images']) is list
          and type(control['actions']) is list and type(control['frames_s']) is list
          and len(control['images']) == len(control['frames_s']) == views
          and len(control['actions']) == moves, 'Control fields or counts disagree')
    return row, control, version, source


def picture(z, i, item):
    name = IMAGES[i]
    raw = z.read(name)
    check(item == dict(file=name, sha256=digest(raw)), 'PNG digest or order mismatch at '+name)
    check(raw.startswith(PNG) and raw.endswith(b'\x00\x00\x00\x00IEND\xaeB\x60\x82'),
          'Expected a 1040 by 768 RGB8 PNG at '+name)
    with Image.open(BytesIO(raw), formats=['PNG']) as im:
        check(im.mode == 'RGB' and im.n_frames == 1 and 'transparency' not in im.info,
              'Unexpected PNG channels or animation')
        im.verify()
    with Image.open(BytesIO(raw), formats=['PNG']) as im:
        return np.asarray(im)


def events(z, row, control, commands):
    """Check the host's 2 ms boundaries separately. The trace digest omits time."""
    check(len(commands) == MOVE.size*row['moves'] and digest(commands) == row['action_sha256'],
          'Wrong actions.bin length or SHA-256')
    ticks, photo = 0, 0
    times = control['frames_s']
    rgb, trace = sha256(), sha256()
    order = []

    def same_time(value):
        return number(value) and 0 <= value <= 45.001 and abs(value-ticks*.002) <= 1e-9

    for i in range(row['moves']+1):
        # On a shared boundary S precedes M. A frame at the end has no next M.
        while photo < len(times) and same_time(times[photo]):
            image = picture(z, photo, control['images'][photo])
            rgb.update(image)
            trace.update(b'S'+struct.pack('<II', H, W))
            trace.update(image)
            order.append('S')
            photo += 1
        if i == row['moves']:
            break
        action = control['actions'][i]
        check(photo and type(action) is list and len(action) == len(FIELDS)
              and same_time(action[0]) and type(action[1]) is int and action[1] in (0,1)
              and all(map(number,action[2:])) and 0 < action[7] <= 45, f'Invalid action or time at {i}')
        packet = commands[i*MOVE.size:(i+1)*MOVE.size]
        # JSON.stringify loses the sign of zero. Never rebuild binary commands
        # from JSON. Both the trace and the native replay retain the sign bit.
        check(MOVE.unpack(packet) == tuple(action[1:]), f'JSON and binary action {i} disagree')
        ticks += max(1, round(action[7]/.002))
        order.append('M')
        trace.update(b'M'+packet)
    check(photo == len(times) and same_time(row['seconds']), 'Observation times or duration disagree')
    check(rgb.hexdigest() == row['rgb_sha256'], 'Raw RGB digest mismatch')
    check(trace.hexdigest() == row['trace_sha256'], 'Interleaved event digest mismatch')
    return order


def replay(z, row, control, commands, order, version, source):
    rejection = row['error'] is not None
    if rejection:
        check(version == 2 and control['origin'] == 'browser' and row['task'] == 'earbuds'
              and row.get('challenge') == 'shell' and not row['ok'] and not row['score']['ok']
              and row['seconds'] == 0 and order == ['S'] and isinstance(row['error'],str)
              and row['error'].strip()
              and row['error'].strip().splitlines()[-1] in (WEB_ERROR, 'pyodide.ffi.JsException: '+WEB_ERROR),
              'Unsupported recorded error. A partial transcript cannot verify this failure')
    index = photo = moves = 0

    def event(kind):
        nonlocal index
        check(index < len(order) and order[index] == kind, f'Native event {index} differs')
        index += 1

    def see():
        nonlocal photo
        event('S')
        image = picture(z, photo, control['images'][photo])
        photo += 1
        return image

    def move(*values):
        nonlocal moves
        event('M')
        packet = commands[moves*MOVE.size:(moves+1)*MOVE.size]
        if MOVE.pack(*values) != packet:
            for key, saved, native in zip(FIELDS[1:], MOVE.unpack(packet), values):
                if struct.pack('<d',saved) != struct.pack('<d',native):
                    raise ValueError(f'Command {moves+1} differs in {key}. Saved {saved!r}, native {native!r}')
            raise ValueError('Command bytes differ')
        moves += 1

    # The worker reads the pinned checkout path only. No ZIP entry is executed.
    with Worker(source, expected_sha256=row['policy_sha256']) as worker:
        try:
            worker.play(see, move)
        except PolicyError as exc:
            check(rejection and str(exc) == NATIVE_ERROR, 'Unexpected native error: '+str(exc))
        else:
            check(not rejection, 'The recorded rejection did not recur')
        check(index == len(order) and worker.last and all(row[k] == v for k,v in worker.last.items()),
              'Native replay ended with a different transcript')
    return dict(scope='RGB inputs, accepted command bytes and event order only',
                replay='matched rejection before first command' if rejection else 'complete',
                policy_bytes=source.stat().st_size, origin=control['origin'], views=photo, moves=moves,
                reported_task_success=row['ok'], recorded_error=WEB_ERROR if rejection else None,
                native_error='PolicyError: '+NATIVE_ERROR if rejection else None,
                limit=('The rejected target was not recorded. Only the accepted prefix and rejection type match. '
                       if rejection else '')+'No physics, score or provenance verification.')


def verify(path):
    check(path.stat().st_size < 200*1024**2, 'ZIP too large')
    with ZipFile(path) as z:
        row, control, version, source = envelope(z)
        commands = z.read('actions.bin')
        order = events(z, row, control, commands)
        try:
            return replay(z, row, control, commands, order, version, source)
        except ValueError as exc:
            raise ValueError('Stored digests match. Native replay failed. '+str(exc)) from exc


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('episode', type=Path)
    args = parser.parse_args()
    try:
        report = verify(args.episode)
    except (BadZipFile, OSError, EOFError, ValueError, IndexError, KeyError, TypeError,
            OverflowError, RecursionError, struct.error, SyntaxError, zlib.error) as exc:
        print('NOT VERIFIED:', type(exc).__name__, str(exc)[:200], file=sys.stderr)
        sys.exit(1)
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()
