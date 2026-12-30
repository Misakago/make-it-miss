"""Private binary pipe for wasm_receipt.mjs. Only decoded RGB and checked fields leave Python."""
import json
from pathlib import Path
import sys
from zipfile import ZipFile

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import receipt
from receipt import check


def clock(row, control, order):
    """Reconstruct Live.elapsed in binary64, including the initial 120 ms settle."""
    t = 0.
    for _ in range(60):
        t += .002
    start = t
    photos = actions = 0
    for event in order:
        if event == 'S':
            check(control['frames_s'][photos] == t-start, f'Browser frame {photos+1} time differs')
            photos += 1
        else:
            a = control['actions'][actions]
            check(a[0] == t-start, f'Browser action {actions+1} time differs')
            for _ in range(max(1, round(a[7]/.002))):
                t += .002
            actions += 1
    check(row['seconds'] == t-start, 'Browser duration differs')


def export(path, out):
    check(path.stat().st_size < 200*1024**2, 'ZIP too large')
    with ZipFile(path) as z:
        # Reject native reconstruction receipts before envelope() would consult
        # the native trial archive. The browser path never needs a study log.
        entry = z.getinfo('control.json')
        check(entry.file_size <= receipt.LIMITS['control.json'] and
              entry.compress_type in (0, 8) and not entry.flag_bits & 1, 'Invalid control entry')
        check(receipt.document(z, 'control.json')['origin'] == 'browser', 'Expected a browser receipt')
        row, control, version, _ = receipt.envelope(z)
        # The registered programs take at most two opening views and ten
        # post-transfer views. Bound the pipe even for forged ZIP headers.
        check(row['views'] <= 12, 'Too many views for a registered controller')
        commands = z.read('actions.bin')
        order = receipt.events(z, row, control, commands)
        clock(row, control, order)
        rejected = row['error'] is not None
        if rejected:
            check(version == 2 and row['task'] == 'earbuds' and row.get('challenge') == 'shell'
                  and not row['ok'] and not row['score']['ok'] and order == ['S']
                  and isinstance(row['error'], str) and row['error'].strip()
                  and row['error'].strip().splitlines()[-1] in
                  (receipt.WEB_ERROR, 'pyodide.ffi.JsException: '+receipt.WEB_ERROR),
                  'Unsupported error or truncated browser trace')
        header = {k: row[k] for k in ('views','moves','policy_sha256','rgb_sha256',
                                      'action_sha256','trace_sha256')}
        header.update(version=version, order=''.join(order), commands=commands.hex(),
                      rejection=rejected, reported_task_success=row['ok'])
        out.write((json.dumps(header)+'\n').encode('ascii'))
        for i, item in enumerate(control['images']):
            out.write(receipt.picture(z, i, item))


if __name__ == '__main__':
    try:
        export(Path(sys.argv[1]), sys.stdout.buffer)
    except Exception as exc:
        sys.exit(f'{type(exc).__name__}: {str(exc)[:180]!r}')
