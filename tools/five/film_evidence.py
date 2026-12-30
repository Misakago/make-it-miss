"""Build the three-film evidence ZIP, or audit a download offline with --check.

Needs Python 3.10+, Pillow, FFmpeg and FFprobe. No renderer or simulation runs.
"""
import argparse
import csv
from fractions import Fraction
import gzip
from hashlib import sha256
import io
import json
import math
from pathlib import Path
import re
import shutil
import struct
import subprocess
import tempfile
from zipfile import ZipFile, ZipInfo, ZIP_STORED

from PIL import Image


ROOT = Path(__file__).resolve().parents[2]
RENDER = ROOT / '.render'
MISS, DOTS, TAKE = 'one-miss-320-pairs', '123-pixels', 'first-take'
FILMS = {MISS: ('repair/transfer', 16), DOTS: ('frontier-film/scores', 12),
         TAKE: ('first-take', 16)}
TASKS = ('cube', 'pens', 'earbuds', 'letters', 'shoves')
POLICY = ('f7a556eab5938ae54f502327ff82d0b56128ac714bdcae4a92761691d9ca0b32',
          '06f36f05640a9026363d557699d5f81c67740dafeefd61c239f620e359804753',
          'a649648f60dbe798e2dccffb011fae6d6759b9b7ce48a0d8210f6f3d2a2dde66')
LANGS = ('en', 'ja', 'ko', 'zh-CN', 'zh-TW')
LOCAL_REFERENCE = re.compile(rb'(?i)(?:[a-z]:[\\/]|file:|/(?:home|Users|private|tmp)/|\.wav\b)')
STAMP = (1980, 1, 1, 0, 0, 0)
ARCHIVE = 'film-evidence.zip'
README = b"""# Five tasks | Film evidence

Keep this ZIP beside the three original MP4 downloads. From the source tree run
`python -B tools/five/film_evidence.py --check --dir DOWNLOADS` with Pillow,
FFmpeg and FFprobe installed. No network, video render or simulator is needed.
Compare this ZIP's SHA-256 with the release checksum before relying on it.

Each folder matches an MP4 stem. In source-frames.csv, output_frame starts at
zero at 30 fps. Find summary.json beside the CSV and all other sources under
inputs/. The one-miss study summaries are in primary/ and transfer/. R5V1 times
are relative to the first pose at 100 Hz. PNG rows index an RGB observation.
JSON rows identify the data behind a graphic. Blank sample fields are intentional.
Observer cameras and speed changes are editorial choices. The controller saw RGB.

* one-miss-320-pairs uses a known failure and its replay. The ending overlays
  results from a separate 320-pair study on the same replay.
* 123-pixels compares the original and recolored opening, then shows a known
  replay. Its scorecard comes from separate tests with new layouts.
* first-take uses index 0 in each of five shifted cells. The card reports
  counts across all ten cells. inputs/ contains all controller PNGs and the
  reconstruction manifest. Check differences against the archived records.

manifest.json lists file sizes, SHA-256 hashes and video receipts. SHA256SUMS
covers all members except itself. At build time the silent picture was matched
to its report and the delivered movie by H.264 Annex B hash and packet timing.
Offline checks repeat those checks on each delivered track against the receipts.
The movies, audio stems and intermediate observer images are excluded. A receipt
does not prove pixel-for-pixel reproducibility across GPUs. See the full study
archives to recompute the scores.
"""


def check(ok, why):
    if not ok:
        raise ValueError(why)


def sha(b):
    return sha256(b).hexdigest()


def digest(stream):
    h = sha256()
    for block in iter(lambda: stream.read(1 << 18), b''):
        h.update(block)
    return h.hexdigest()


def file_sha(path):
    with path.open('rb') as f:
        return digest(f)


def encode(obj):
    return (json.dumps(obj, sort_keys=True, indent=2, allow_nan=False) + '\n').encode()


def movie(path, seconds, mixed):
    """Hash the elementary stream and verify every presentation timestamp."""
    def probe(*opts):
        return json.loads(subprocess.check_output(
            ['ffprobe', '-v', 'error', *opts, '-of', 'json', str(path)]))

    tag = path.name
    info = probe('-show_streams', '-show_format')
    streams = info['streams']
    check([s['codec_type'] for s in streams] == (['video', 'audio'] if mixed else ['video']), tag)
    v = streams[0]
    check((v['codec_name'], v['profile'], v['width'], v['height'], v['pix_fmt'], v['color_space'])
          == ('h264', 'High', 1080, 1080, 'yuv420p', 'bt709'), tag + ' picture')
    n = seconds * 30
    check(v['avg_frame_rate'] == v['r_frame_rate'] == '30/1' and int(v['nb_frames']) == n
          and float(v['start_time']) == 0 and float(v['duration']) == seconds
          and abs(float(info['format']['duration']) - seconds) < .002, tag + ' duration')
    if mixed:
        a = streams[1]
        check(a['codec_name'] == 'aac' and int(a['sample_rate']) == 48000 and a['channels'] == 2
              and abs(float(a['duration']) - seconds) < .002, tag + ' audio')
    scale = Fraction(v['time_base']) * 30
    packets = probe('-select_streams', 'v:0', '-show_entries', 'packet=pts,dts,duration')['packets']
    timing = [[int(p[k]) * scale for k in ('pts', 'dts', 'duration')] for p in packets]
    check(sorted(t[0] for t in timing) == list(range(n))
          and all(dts == timing[0][1]+i and d == 1 for i, (_, dts, d) in enumerate(timing)),
          tag + ' packet timestamps')
    cmd = ['ffmpeg', '-nostdin', '-v', 'error', '-xerror', '-threads', '1', '-i', str(path),
           '-map', '0:v:0', '-c:v', 'copy', '-bsf:v', 'h264_mp4toannexb', '-f', 'h264', 'pipe:1']
    with subprocess.Popen(cmd, stdout=subprocess.PIPE) as ff:
        annex = digest(ff.stdout)
        check(ff.wait() == 0 and annex != sha(b''), tag + ' Annex B extraction')
    return dict(sha256=file_sha(path), bytes=path.stat().st_size, annex_b_sha256=annex,
                timing_sha256=sha(encode([[str(x) for x in t] for t in timing])))


class Inventory:
    """The same fixed list of reads drives both local packaging and offline audit."""
    def __init__(self, archive=None):
        self.archive = archive
        self.sources = {}
        self.files = {}

    def read(self, name, path, expected=None):
        # No filename supplied by a study, renderer or downloaded manifest becomes a path.
        check(re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9./-]+', name) and '..' not in name, name)
        check(name not in self.files, 'duplicate ' + name)
        if self.archive is None:
            check(path.resolve().is_relative_to(ROOT) and not path.is_symlink(), name)
            data = path.read_bytes()
            self.sources[name] = path
        else:
            data = self.archive.read(name)
        if name.endswith(('.json', '.csv', '.vtt')):
            check(not LOCAL_REFERENCE.search(data), name + ' includes a local reference')
        self.files[name] = dict(bytes=len(data), sha256=sha(data))
        if expected is not None:
            check(self.files[name]['sha256'] == expected, name + ' checksum')
        return data


def poses(packed, item):
    """Check the compressed file, raw pose bytes, sample count and 10 ms clock."""
    check(len(packed) == item['bytes'] and sha(packed) == item['sha256'], 'replay file')
    with gzip.GzipFile(fileobj=io.BytesIO(packed)) as stream:
        magic, size = struct.unpack('<4sI', stream.read(8))
        check(magic == b'R5V1' and size < 2**22, 'R5V1 header')
        raw = stream.read(size)
        check(not LOCAL_REFERENCE.search(raw), 'local reference in pose metadata')
        head = json.loads(raw)
        count, stride = head['frames'], 8*(1 + 12*len(head['bodies']))
        check(0 < count == item['frames'] < 10000 and stride < 2**17
              and abs((count-1)/100-item['duration']) < 1e-7, 'pose count')
        h = sha256()
        for i in range(count):
            frame = stream.read(stride)
            t, = struct.unpack_from('<d', frame)
            if not i:
                start = t
            check(len(frame) == stride and abs(t-start-i/100) < 1e-7, 'pose clock')
            h.update(frame)
        check(not stream.read(1) and h.hexdigest() == head['frames_sha256'] == item['frames_sha256'],
              'raw pose checksum')
    return head['meta']


def pixels(png):
    with Image.open(io.BytesIO(png)) as image:
        check((image.format, image.mode, image.size) == ('PNG', 'RGB', (1040, 768)), 'RGB input')
        return image.tobytes()


def transcript(meta, images, read):
    """Recompute action, RGB and interleaved transcript hashes from controller input."""
    row, views, actions = meta['result'], meta['views'], meta['actions']
    check(len(actions) == row['moves'] <= 96 and 0 < len(views) == len(images) == row['views'] <= 64,
          'controller counts')
    trace, rgb, moves = sha256(), sha256(), sha256()
    events = [(t, 'S', i) for i, t in enumerate(views)]
    events.extend((a[0], 'M', i) for i, a in enumerate(actions))
    for t, op, i in sorted(events, key=lambda e: e[0]):
        trace.update(op.encode())
        if op == 'S':
            entry = images[i]
            raw = pixels(read(i, entry))
            check(entry.get('t', t) == t and ('rgb_sha256' not in entry or entry['rgb_sha256'] == sha(raw)),
                  'observation mismatch')
            rgb.update(raw)
            trace.update(struct.pack('<II', 768, 1040))
            trace.update(raw)
        else:
            packet = struct.pack('<B7d', *actions[i][1:])
            moves.update(packet)
            trace.update(packet)
    for name, h in [('action', moves), ('trace', trace), ('rgb', rgb)]:
        check(row[name + '_sha256'] == h.hexdigest(), name + ' transcript checksum')


def scores(summary, policy, n, tasks=TASKS):
    cells = summary['cells']
    check(summary['policy_sha256'] == policy and summary['episodes'] == 2*n*len(tasks)
          and set(cells) == {t + '-' + k for t in tasks for k in ('standard', 'ood')}, 'study cells')
    check(all(c['n'] == n and 0 <= c['success'] <= n for c in cells.values()), 'study counts')
    return {key: c['success'] for key, c in cells.items()}


def source_row(row, original):
    # The native header preserves Python's float types. The JS report may
    # serialize a whole-valued float as an integer. Rebuild the signed-off
    # row using the native types and the original renderer-dependent digests.
    candidate = dict(row, index=original['index'], rgb_sha256=original['rgb_sha256'],
                     trace_sha256=original['trace_sha256'])
    raw = json.dumps(candidate, sort_keys=True, ensure_ascii=False, allow_nan=False, separators=(',', ':'))
    check(dict(candidate, row_sha256=sha((raw + '\n').encode())) == original, 'source row checksum')


class Inputs:
    def __init__(self, inventory, film, base):
        self.inventory = inventory
        self.prefix = film + '/'
        self.base = base
        self.hashes = {}
        self.replays = {}

    def read(self, name, expected=None):
        raw = self.inventory.read(self.prefix + 'inputs/' + name, self.base / name, expected)
        self.hashes[name] = sha(raw)
        return raw

    def summary(self, directory, expected, prefix=''):
        name = prefix + 'summary.json'
        raw = self.inventory.read(self.prefix + name, ROOT / directory / 'summary.json', expected)
        self.hashes[name] = sha(raw)
        return json.loads(raw)

    def replay(self, stem, item, *, separate_images=False):
        name = stem + '.r5z'
        m = poses(self.read(name, item['sha256']), item)
        self.replays[name] = item['frames'], m
        if not separate_images:
            def get_image(i, image):
                filename = f'{stem}-{i}.png'
                check(image['file'] == filename, 'image order')
                return self.read(filename, image['sha256'])
            transcript(m, item['images'], get_image)
        return m


def miss_sources(src, report):
    pair = json.loads(src.read('comparison.json', report['comparison_sha256']))
    primary = src.summary('five/evidence/primary', report['summary_sha256'], 'primary/')
    original = pair['source']
    check(report['summary_sha256'] == pair['summary_sha256']
          and sum(scores(primary, POLICY[0], 5000).values()) == 49999
          and original['index'] == 1371 and pair['cell'] == 'shoves-standard'
          and primary['cells'][pair['cell']]['failures'] == [dict(index=1371, seed=original['seed'], error=None)],
          'original failure')
    for i, name in enumerate(('before', 'after')):
        m = src.replay(name, pair[name])
        r = m['result']
        check(r == pair[name]['result'] and r['ok'] is bool(i) and r['seed'] == original['seed']
              and r['policy_sha256'] == POLICY[i], name + ' replay')
        if name == 'before':
            source_row(r, original)
    check(pair['before']['result'] == {k: v for k, v in original.items() if k not in ('index', 'row_sha256')}
          and src.hashes['before-4.png'] == src.hashes['after-4.png'], 'shared observation')
    card = report['proofData']['transfer']
    p = src.summary('five/next/evidence/transfer', card['summary_sha256'], 'transfer/')
    check(p['schema'] == 'five-contact-transfer-v1' and not p['pilot'] and not p['primary']
          and p['pairs'] == p['matched_openings'] == p['matched_plans'] == 320
          and p['both'] + p['improved'] + p['regressed'] + p['neither'] == 320
          and p['old']['success'] == p['both'] + p['regressed']
          and p['new']['success'] == p['both'] + p['improved'], 'paired study')
    check(card == dict(pairs=320, old=p['old']['success'], revised=p['new']['success'],
                       gains=p['improved'], losses=p['regressed'], both=p['both'], neither=p['neither'],
                       summary_sha256=card['summary_sha256'], receipt_sha256=p['receipt_sha256'],
                       rows_sha256=p['rows_sha256']), 'paired scorecard')


def dots_sources(src, report):
    proof = report['proofData']
    data = json.loads(src.read('measurement.json', proof['measurement_sha256']))
    study = data['study']
    cue = src.summary('five/analysis/cue/evidence', proof['study_sha256'], 'cue/')
    check(study['summary_sha256'] == proof['study_sha256']
          and cue['policy_sha256'] == study['policy_sha256'] == POLICY[1]
          and cue['overall']['n'] == cue['overall']['native']['success'] == study['pairs'] == study['native'] == 128
          and cue['overall']['shell']['success'] == study['shell'] == cue['max_outside'] == 0
          and cue['opening_differences'][0] == dict(index=0, **study['diff']), 'cue study')
    src.replay('native', data['native'], separate_images=True)
    m = src.replay('shell', data['replay'], separate_images=True)
    check(m['result'] == data['row'] and m['views'] == data['views'] and m['actions'] == data['actions']
          and m['result']['policy_sha256'] == data['revision_sha256'] == POLICY[2]
          and m['result']['ok'] and m['result']['seed'] == study['seed'] and study['index'] == m['index'] == 0
          and len(data['observation_sha256']) == 3, 'earbud replay')
    transcript(m, [dict(rgb_sha256=h) for h in data['observation_sha256']],
               lambda i, _: src.read(f'view-{i}.png'))
    a, b = [pixels(src.read(n + '.png', study['png'][n])) for n in ('native', 'shell')]
    changed = ([i//3 % 1040, i//3120] for i in range(0, len(a), 3) if a[i:i+3] != b[i:i+3])
    check(sha(b) == data['observation_sha256'][0] and len(study['changed_xy']) == 123
          and all(next(changed, None) == xy for xy in study['changed_xy']) and next(changed, None) is None,
          'opening pixel difference')
    card = proof['scores']
    p = src.summary('five/frontier/evidence/extra', card['summary_sha256'])
    check(p['schema'] == 'five-frontier-stress-v1' and not p['pilot'] and not p['primary']
          and card['denominator'] == 1000
          and scores(p, POLICY[2], 1000, ('earbuds', 'shoves')) == card['counts'], 'extra tests')


def take_sources(src, report):
    proof = report['proofData']
    check(proof['dev'] is False and proof['policy'] == POLICY[2] and proof['bytes'] == 4740,
          'only the sealed first-take edit qualifies')
    ledger = proof['ledger']
    p = src.summary('five/frontier/evidence/primary', ledger['summary_sha256'])
    counts = scores(p, POLICY[2], 5000)
    check(p['mode'] == 'drand' and counts == ledger['scores'] and ledger['episodes'] == 50000
          and min(counts.values()) == ledger['minimum']
          and sum(counts.values()) == ledger['passed'], 'primary scorecard')
    files = json.loads(src.read('manifest.json', proof['manifest_sha256']))
    check(set(files) == {t + '-ood' for t in TASKS} and len(proof['clips']) == 5, 'first trial slots')
    for task, clip in zip(TASKS, proof['clips']):
        key = task + '-ood'
        item, first = files[key], ledger['first'][task]
        meta = src.replay(key, item)
        row = meta['result']
        check(meta['development'] is False and meta['index'] == first['index'] == 0
              and meta['task'] == row['task'] == task and row['shifted'] is True
              and row['policy_sha256'] == POLICY[2]
              and meta['source_row_sha256'] == item['result_sha256'] == first['row_sha256'],
              key + ' source receipt')
        source_row(row, first)
        delta = sorted(k for k in row if row[k] != first[k])
        check(set(delta) <= {'trace_sha256', 'rgb_sha256'} and delta == item['differences']
              and delta == sorted(clip['differences']), key + ' reconstruction differences')
        expected = dict(task=task, key=key, file=key+'.r5z', views=meta['views'],
                        source_row_sha256=first['row_sha256'], differences=clip['differences'])
        expected.update({k: item[k] for k in ('sha256', 'frames_sha256', 'frames', 'duration')})
        expected.update({k: row[k] for k in ('seed', 'ok', 'moves', 'score', 'action_sha256', 'rgb_sha256')})
        check(clip == expected, key + ' receipt')


def source_at(film, frame):
    if film == MISS:
        return 'before.r5z' if frame < 120 else 'before-4.png' if frame < 312 else 'after.r5z'
    if film == DOTS:
        return next(name for end, name in ((24, 'native.r5z'), (48, 'shell.r5z'), (84, 'native.png'),
                    (96, 'shell.png'), (168, 'measurement.json'), (312, 'shell.r5z'), (360, 'summary.json'))
                    if frame < end)
    return TASKS[min(frame//72, 4)]+'-ood.r5z' if frame < 414 else 'summary.json'


def timeline(film, src, csv_bytes, cameras, plates=None):
    rows = list(csv.reader(io.StringIO(csv_bytes.decode())))
    fields = ['output_frame', 'output_s', 'source', 'sha256', 'source_frame', 'source_s']
    columns = fields + (['shot', 'observations', 'ok'] if film == TAKE else ['layer'])
    check(rows.pop(0) == columns and len(rows) == FILMS[film][1]*30, film + ' timeline length')
    seen = 0
    for f, row in enumerate(rows):
        tag = f'{film} frame {f}'
        index, time, name, checksum, sample, seconds, layer, *extra = row
        check(len(row) == len(columns) and index == str(f) and time == f'{f/30:.6f}'
              and name == source_at(film, f) and checksum == src.hashes[name] and layer, tag + ' source')
        if name.endswith('.json'):
            check(not any([sample, seconds, *extra]) and layer == {
                'summary.json': 'results' if film == TAKE else 'tests',
                'measurement.json': 'changed pixels' if f < 120 else 'silhouettes'
            }[name], tag + ' graphic')
        elif name.endswith('.png'):
            view, t = (4, src.replays['before.r5z'][1]['views'][4]) if film == MISS else (0, 0.)
            check((sample, seconds) == (str(view), f'{t:.2f}'), tag + ' RGB')
        else:
            c = cameras[seen]
            seen += 1
            n, m = src.replays[name]
            i = c['sample']
            check(c['f'] == f and c['sha256'] == checksum and c['source'] == (
                name if film == TAKE else name[:-4]) and type(i) is int and 0 <= i < n
                and sample == str(i) and seconds == f'{i/100:.2f}', tag + ' pose')
            cam = c['camera']
            check(0 < cam['fov'] < 180 and len(cam['eye']) == len(cam['target']) == 3
                  and all(map(math.isfinite, cam['eye'] + cam['target']))
                  and re.fullmatch('[0-9a-f]{64}', c['image_sha256']), tag + ' camera')
            if plates is not None:
                check(file_sha(plates / f'{f}.png') == c['image_sha256'], tag + ' WebGL plate')
            if film == TAKE:
                count = sum(t <= i/100 + 1e-7 for t in m['views'])
                check(layer == c['shot'] and extra == [str(count), json.dumps(m['result']['ok'])],
                      tag + ' shot')
    check(seen == len(cameras), film + ' unused cameras')
    return seen


def captions(raw, seconds):
    blocks = raw.decode().strip().split('\n\n')
    check(blocks.pop(0) == 'WEBVTT', 'caption header')
    stops = [0]
    for i, block in enumerate(blocks, 1):
        index, span, text = block.split('\n', 2)
        times = re.fullmatch(r'00:00:(\d\d\.\d{3}) --> 00:00:(\d\d\.\d{3})( .+)?', span)
        check(times and index == str(i) and text.strip(), 'invalid cue')
        start, end = (int(t.replace('.', '')) for t in times.groups()[:2])
        check(start == stops[-1] and start < end, 'invalid caption clock')
        stops.append(end)
    check(stops[-1] == seconds*1000-1, 'caption duration')
    return stops


def film_receipt(inv, film, folder):
    path, seconds = FILMS[film]
    base = RENDER / path
    assets = base if film == TAKE else base.parent

    def get(name, expected=None):
        return inv.read(film + '/' + name, base / name, expected)

    report = json.loads(get('report.json'))
    check(report['duration'] == seconds and report['frames'] == seconds*30
          and report['pixels'] == 'yuv420p', film + ' report')
    csv_bytes = get('source-frames.csv', report['source_frames_sha256'])
    cameras = json.loads(get('cameras.json', report['cameras_sha256']))
    with Image.open(io.BytesIO(get('poster.jpg'))) as poster:
        check(poster.format == 'JPEG' and poster.size == (1080, 1080) and not poster.getexif(), 'poster')
        poster.load()
    stops = [captions(get(f'captions/{lang}.vtt'), seconds) for lang in LANGS]
    check(all(s == stops[0] for s in stops), film + ' caption timing')

    origin = {MISS: ROOT / 'public/five/repair', DOTS: assets, TAKE: base / 'inputs'}[film]
    src = Inputs(inv, film, origin)
    {MISS: miss_sources, DOTS: dots_sources, TAKE: take_sources}[film](src, report)
    local = inv.archive is None
    plates = assets / 'plates'
    camera_frames = timeline(film, src, csv_bytes, cameras, plates if local and plates.exists() else None)
    release = movie(folder / (film + '.mp4'), seconds, True)
    # The offline reader can reconstruct this receipt solely from the report
    # and the released bitstream. Building it requires both actual video files.
    picture = dict(release, sha256=report['sha256'], bytes=report['bytes'])
    if local:
        check(movie(base / 'picture.mp4', seconds, False) == picture,
              film + ' silent master, track or timestamp mismatch')
    print(f"{film}  {seconds*30} frames  {camera_frames} camera samples  H.264 {release['annex_b_sha256']}")
    return dict(mixed=release, silent=picture, duration_s=seconds, frame_rate=30, size=[1080, 1080],
                frames=seconds*30, camera_frames=camera_frames, cue_times_ms=stops[0])


def metadata(inv, films):
    files = {**inv.files, 'README.md': dict(bytes=len(README), sha256=sha(README))}
    manifest = encode(dict(schema='five-film-evidence-v1', films=films, files=files))
    hashes = {name: receipt['sha256'] for name, receipt in files.items()}
    hashes['manifest.json'] = sha(manifest)
    sums = ''.join(f'{hashes[n]}  {n}\n' for n in sorted(hashes)).encode()
    return {'README.md': README, 'manifest.json': manifest, 'SHA256SUMS': sums}


def write_zip(path, inv, films):
    static = metadata(inv, films)
    with ZipFile(path, 'w', allowZip64=False) as z:
        for name in sorted(inv.sources.keys() | static.keys()):
            entry = ZipInfo(name, STAMP)
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            entry.compress_type = ZIP_STORED
            if name in static:
                z.writestr(entry, static[name])
            else:
                with inv.sources[name].open('rb') as source, z.open(entry, 'w') as dest:
                    shutil.copyfileobj(source, dest, 1 << 18)


def verify_zip(path, folder):
    with ZipFile(path) as z:
        names = z.namelist()
        check(not z.comment and len(names) < 512 and names == sorted(set(names)), 'ZIP index')
        for item in z.infolist():
            check(item.date_time == STAMP and item.compress_type == ZIP_STORED
                  and item.file_size < 32*1024*1024 and not item.extra and not item.comment
                  and item.external_attr == 0o100644 << 16 and not item.flag_bits,
                  'noncanonical ZIP member')
        inv = Inventory(z)
        films = {name: film_receipt(inv, name, folder) for name in FILMS}
        expected = metadata(inv, films)
        check(set(names) == inv.files.keys() | expected.keys(), 'unexpected files in evidence package')
        for name, data in expected.items():
            check(z.read(name) == data, name + ' does not match the supplied films and evidence')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='Read the ZIP and mixed MP4s only')
    parser.add_argument('--dir', type=Path, default=ROOT/'out/five',
                        help='Folder containing the three MP4s and evidence ZIP')
    args = parser.parse_args()
    folder = args.dir.resolve()
    path = folder / ARCHIVE
    if args.check:
        verify_zip(path, folder)
    else:
        for film, (base, _) in FILMS.items():
            for required in (folder/(film+'.mp4'), RENDER/base/'picture.mp4', RENDER/base/'report.json'):
                check(required.is_file(), 'missing final artifact ' + str(required))
        inv = Inventory()
        films = {name: film_receipt(inv, name, folder) for name in FILMS}
        with tempfile.TemporaryDirectory(dir=folder) as tmp:
            candidate = Path(tmp) / ARCHIVE
            write_zip(candidate, inv, films)
            verify_zip(candidate, folder)
            candidate.replace(path)
    print(f'Verified {path.name}  {path.stat().st_size} bytes  SHA-256 {file_sha(path)}')


if __name__ == '__main__':
    main()
