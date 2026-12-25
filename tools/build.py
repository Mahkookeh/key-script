#!/usr/bin/env python3
"""Build Key Script firmware for QMK keyboards.

  python3 tools/build.py QMK_DIR OUT_DIR --kb wuque/promise87/ansi [--kb ...]
  python3 tools/build.py QMK_DIR OUT_DIR --shard 3/20      (every keyboard, split between machines)

Each keyboard keeps its own default keymap. If the full version doesn't fit, smaller ones are tried.
Writes OUT_DIR/<keyboard>.<uf2|hex|bin> and OUT_DIR/built-<shard>.json.
"""
import argparse, hashlib, json, os, re, shutil, subprocess, sys, time
from pathlib import Path

RAM = {'atmega32u4': 2560, 'atmega32u2': 1024, 'atmega16u2': 512, 'atmega16u4': 1280, 'at90usb1286': 8192, 'at90usb1287': 8192,
       'at90usb646': 4096, 'at90usb647': 4096, 'at90usb162': 512, 'atmega328p': 2048, 'atmega328': 2048, 'atmega32a': 2048}
EEPROM = {'atmega16u2': 512, 'at90usb162': 512, 'at90usb1286': 4096, 'at90usb1287': 4096, 'at90usb646': 2048, 'at90usb647': 2048}  # other AVRs: 1024
LOG = ['']
STACK = 550  # bytes an AVR keyboard needs free

# (options, what the user should be told)
SLIM = {'MOUSEKEY_ENABLE': 'no', 'NKRO_ENABLE': 'no'}
DARK = {'RGB_MATRIX_ENABLE': 'no', 'RGBLIGHT_ENABLE': 'no', 'LED_MATRIX_ENABLE': 'no', 'OLED_ENABLE': 'no'}
PLANS = [
    ({}, ''),                                                    # 0
    ({'KS_HOOK': 1}, ''),                                        # 1
    ({'KS_LAYERS': 3}, ''),                                      # 2
    ({'KS_LAYERS': 2}, ''),                                      # 3
    ({'KS_BUF': 480, **SLIM}, 'small'),                          # 4
    ({'KS_BUF': 256, 'KS_LAYERS': 2, **SLIM}, 'small'),          # 5
    ({'VIA_ENABLE': 'no'}, 'novia'),                             # 6
    ({'VIA_ENABLE': 'no', 'KS_BUF': 256, **SLIM}, 'novia small'),  # 7
    ({'KS_BUF': 480, **SLIM, **DARK}, 'nolight small'),          # 8
    ({'VIA_ENABLE': 'no', 'KS_BUF': 256, **SLIM, **DARK}, 'nolight novia small'),  # 9
    ({'KS_LAYERS': 8}, ''),                                      # 10
    ({'KS_LAYERS': 16}, ''),                                     # 11
]


def plan_order(err):
    """Choose which plans to try next from the first failure."""
    if re.search(r'too large|not within region|overflowed|will not fit|RAM:', err):
        return [4, 5, (4, 4), (5, 4), 7, 8, 9]  # (plan, 4) = don't save the script, rather than lose VIA or the lights
    if 'layers exceeds maximum' in err:
        return [10, 11, 6]
    if 'multiple definition' in err:
        return [1, 6]
    if 'EEPROM' in err or 'Dynamic keymaps are configured' in err:
        return [2, 3, 6]
    return [6, 1]


def storage(info, mcu):
    """Where to keep the scripts while unplugged, best first. (KS_SAVE, KS_TAIL): see firmware/module/keyscript/config.h."""
    if mcu not in RAM:
        return [(508, 0), (128, 0), (48, 0), (4, 0)]
    # VIA keeps four layers of keys, then its macros. Take most of the macro space, but leave VIA at least 40 bytes of it.
    size = info.get('matrix_size', {})
    free = EEPROM.get(mcu, 1024) - 45 - 4 - size.get('rows', 0) * size.get('cols', 0) * 8
    tails = [min(508, free - max(40, free // 4))] if free >= 100 else []
    return [(4, t) for t in tails + [60, 32] if t >= 32] + [(4, 0)]


def make_keymap(qmk, kb):
    from qmk.keymap import locate_keymap
    src = locate_keymap(kb, 'default')
    if not src:
        raise RuntimeError('no default keymap')
    dst = qmk / 'keyboards' / kb / 'keymaps' / 'keyscript'
    shutil.rmtree(dst, ignore_errors=True)
    shutil.copytree(src.parent, dst)
    kj = dst / 'keymap.json'
    j = json.loads(kj.read_text()) if kj.exists() else {}
    j['modules'] = [m for m in j.get('modules', []) if m != 'keyscript'] + ['keyscript']
    if 'keymap' in j:
        j['keymap'] = 'keyscript'
    kj.write_text(json.dumps(j))
    return dst


def build(qmk, kb, out, jobs):
    from qmk.info import info_json
    info = info_json(kb)
    mcu, avr = info.get('processor', '').lower(), info.get('platform') == 'avr' or info.get('processor', '').lower() in RAM
    dst = make_keymap(qmk, kb)
    safe = kb.replace('/', '_')
    try:
        queue, first = [0], True
        err = ''
        saves = storage(info, mcu)
        while queue:
            plan = queue.pop(0)
            save = saves[0]
            if isinstance(plan, tuple):
                plan, save = plan[0], (4, 0)
            opts, note = PLANS[plan]
            if opts.get('VIA_ENABLE') == 'no' and save[1]:
                save = (min(508, EEPROM.get(mcu, 1024) - 200), 0)  # no VIA, so there's plenty of room
            o = {'VIA_ENABLE': 'yes', 'CONSOLE_ENABLE': 'no', 'COMMAND_ENABLE': 'no', 'KS_SAVE': save[0], **({'KS_TAIL': save[1]} if save[1] else {}), **({'LTO_ENABLE': 'yes'} if avr else {}), **opts}
            for f in qmk.glob(f'{safe}_keyscript.*'):
                f.unlink()
            shutil.rmtree(qmk / '.build', ignore_errors=True)
            r = subprocess.run(['make', f'-j{jobs}', 'SKIP_GIT=yes', 'COLOR=false', f'{kb}:keyscript', *(f'{k}={v}' for k, v in o.items())], cwd=qmk, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors='replace', stdin=subprocess.DEVNULL)
            err = LOG[0] = r.stdout
            files = sorted(qmk.glob(f'{safe}_keyscript.*'), key=lambda f: ['.uf2', '.hex', '.bin'].index(f.suffix) if f.suffix in ('.uf2', '.hex', '.bin') else 9)
            files = [f for f in files if f.suffix in ('.uf2', '.hex', '.bin')]
            if r.returncode == 0 and files and 'too large' not in err:
                if mcu in RAM:
                    size = subprocess.run(['avr-size', str(next((qmk / '.build').glob('*.elf')))], capture_output=True, text=True).stdout.split('\n')[1].split()
                    if int(size[1]) + int(size[2]) + STACK > RAM[mcu]:
                        err = f'RAM: {int(size[1]) + int(size[2])} of {RAM[mcu]} used'
                        files = []
                if files:
                    data = files[0].read_bytes()
                    target = out / (kb + files[0].suffix)
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_bytes(data)
                    for f in files:
                        f.unlink()
                    return {'file': kb + files[0].suffix, 'sha256': hashlib.sha256(data).hexdigest(), 'size': len(data), 'buf': int(opts.get('KS_BUF', 1024)), 'v': 4, 'save': save[1] - 4 if save[1] else max(0, save[0] - 8), 'via': o['VIA_ENABLE'] == 'yes', **({'note': note} if note else {})}
            if save != (4, 0) and len(saves) > 1 and ('EEPROM' in err or 'Dynamic keymaps are configured' in err or 'is negative' in err):
                saves.pop(0)  # keep the layers, save less
                queue.insert(0, plan)
                continue
            if first:
                queue, first = plan_order(err), False
        return {'error': ' | '.join([l.strip() for l in err.split('\n') if re.search(r'error|RAM:|too large|overflow|multiple def|undefined ref|not within', l, re.I)][:3])[:400] or err[-300:]}
    finally:
        shutil.rmtree(dst, ignore_errors=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('qmk', type=Path)
    ap.add_argument('out', type=Path)
    ap.add_argument('--kb', action='append')
    ap.add_argument('--shard', default='0/1')
    ap.add_argument('--jobs', type=int, default=os.cpu_count())
    a = ap.parse_args()
    qmk, out = a.qmk.resolve(), a.out.resolve()
    module = Path(__file__).resolve().parent.parent / 'firmware/module/keyscript'
    shutil.rmtree(qmk / 'modules/keyscript', ignore_errors=True)
    shutil.copytree(module, qmk / 'modules/keyscript')
    os.chdir(qmk)
    os.environ.setdefault('ORIG_CWD', str(qmk))
    sys.path.insert(0, str(qmk / 'lib/python'))
    from qmk.keyboard import list_keyboards
    n, of = map(int, a.shard.split('/'))
    boards = a.kb or [k for i, k in enumerate(sorted(list_keyboards())) if i % of == n]
    done = {}
    out.mkdir(parents=True, exist_ok=True)
    for kb in boards:
        t = time.time()
        try:
            done[kb] = build(qmk, kb, out, a.jobs)
            if 'error' in done[kb]:
                (out / 'log').mkdir(exist_ok=True)
                (out / 'log' / (kb.replace('/', '_') + '.txt')).write_text(LOG[0][-6000:])
        except Exception as e:
            done[kb] = {'error': f'{type(e).__name__}: {e}'[:300]}
        r = done[kb]
        print(f"{'ok  ' if 'file' in r else 'FAIL'} {kb} {time.time() - t:.0f}s {r.get('note', '')} {r.get('error', '')}", flush=True)
        (out / f'built-{n}.json').write_text(json.dumps(done, indent=0))
    print(sum('file' in r for r in done.values()), 'of', len(done), 'built')


main()
