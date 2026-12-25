#!/usr/bin/env python3
"""Make the keyboard catalogue the app uses, from QMK's own data.

  python3 tools/catalog.py QMK_DIR [--limit N]

Each key is [x, y, width, height, row*256+column, USB key number, (rotation, centre x, centre y)].
Writes keyboards/index.json (one row per keyboard) and keyboards/NN.json (drawings, 64 groups).
"""
import json, os, re, sys, contextlib, io
from pathlib import Path
from multiprocessing import Pool

qmk = Path(sys.argv[1]).resolve()
limit = int(sys.argv[sys.argv.index('--limit') + 1]) if '--limit' in sys.argv else None
out = Path(__file__).resolve().parent.parent / 'keyboards'
os.chdir(qmk)
os.environ.setdefault('ORIG_CWD', str(qmk))
sys.path.insert(0, str(qmk / 'lib/python'))


def crc16(b):
    c = 0xFFFF
    for x in b:
        c ^= x << 8
        for _ in range(8):
            c = ((c << 1) ^ 0x1021 if c & 0x8000 else c << 1) & 0xFFFF
    return c


def load_usages():
    """QMK key names -> USB key numbers, for ordinary keys only."""
    import hjson
    d = hjson.loads((qmk / 'data/constants/keycodes/keycodes_0.0.1_basic.hjson').read_text())['keycodes']
    u = {}
    for num, k in d.items():
        n = int(num, 16)
        if 0x04 <= n <= 0xA4 or 0xE0 <= n <= 0xE7:
            for name in [k['key'], *k.get('aliases', [])]:
                u[name] = n
    # Combined keys: named after what they type on their own.
    u.update({k: 0x29 for k in ('QK_GESC', 'KC_GESC', 'QK_GRAVE_ESCAPE')})
    u.update({'SC_LSPO': 0xE1, 'KC_LSPO': 0xE1, 'SC_RSPC': 0xE5, 'KC_RSPC': 0xE5, 'SC_LCPO': 0xE0, 'SC_RCPC': 0xE4, 'SC_SENT': 0x28, 'KC_SFTENT': 0x28})
    return u


USAGE = load_usages()


def basic(kc):
    """The USB number of the plain key a keycode types, -1 for a layer (Fn) key, 0 for anything else."""
    kc = kc.strip()
    m = re.match(r'\w+\((?:.*,)?\s*(KC_\w+)\s*\)$', kc)
    if m and (kc.startswith(('LT(', 'MT(')) or '_T(' in kc):
        kc = m.group(1)
    if kc.startswith(('MO(', 'TG(', 'LT(', 'TT(', 'DF(', 'OSL(', 'FN_MO', 'TL_', 'TO(')):
        return -1
    return USAGE.get(kc, 0)


def form(keys, split):
    n = len(keys)
    w = max(k[0] + k[2] for k in keys) - min(k[0] for k in keys)
    if n <= 30:
        return 'pad'
    if split:
        return 'split'
    if n >= 100 and w >= 20:
        return '100'
    if n >= 92 or (n >= 88 and w >= 18.6):
        return '96'
    if w >= 17.4 and n >= 80:
        return 'tkl'
    if n >= 74:
        return '75'
    if n >= 65:
        return '65'
    if n >= 58:
        return '60'
    return '40'


def one(kb):
    try:
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            return _one(kb)
    except BaseException as e:
        return kb, None, f'{type(e).__name__}: {e}'[:200]


def _one(kb):
    from qmk.info import info_json
    from qmk.keymap import locate_keymap, c2json
    info = info_json(kb)
    layouts = {k: v['layout'] for k, v in info['layouts'].items()}
    names, chosen = [], None
    km = locate_keymap(kb, 'default')
    if km:
        try:
            j = json.loads(km.read_text()) if km.suffix == '.json' else c2json(kb, 'default', km, use_cpp=False)
            lay = info.get('layout_aliases', {}).get(j['layout'], j['layout'])
            if lay in layouts and len(j['layers'][0]) == len(layouts[lay]):
                chosen, names = lay, [basic(k) for k in j['layers'][0]]
        except Exception:
            pass
    if not chosen:
        chosen = next((k for k in layouts if k != 'LAYOUT_all'), next(iter(layouts)))
    lab = {tuple(k['matrix']): n for k, n in zip(layouts[chosen], names)}
    # LAYOUT_all often stacks alternatives on top of each other: draw a real layout, keep the names.
    if chosen == 'LAYOUT_all' and len(layouts) > 1:
        rest = [k for k in layouts if k != 'LAYOUT_all']
        rest.sort(key=lambda k: (('iso' in k) + ('split' in k) + ('wkl' in k or 'hhkb' in k), k))
        chosen = rest[0]
    keys = []
    for k in layouts[chosen]:
        r, c = k['matrix']
        row = [round(k['x'], 2), round(k['y'], 2), k.get('w', 1), k.get('h', 1), r << 8 | c, lab.get((r, c), 0)]
        if k.get('r'):
            row += [k['r'], round(k.get('rx', k['x']), 2), round(k.get('ry', k['y']), 2)]
        keys.append(row)
    usb = info.get('usb', {})
    f = info.get('features', {})
    boot = None
    if f.get('bootmagic'):
        m = info.get('bootmagic', {}).get('matrix', [0, 0])
        boot = m[0] << 8 | m[1]
    name, maker = info.get('keyboard_name', kb), info.get('manufacturer', '')
    return kb, [kb, name, maker, int(usb.get('vid', '0'), 16), int(usb.get('pid', '0'), 16), form(keys, bool(info.get('split', {}).get('enabled'))),
                info.get('bootloader', ''), boot, len(keys)], keys


if __name__ == '__main__':
    from qmk.keyboard import list_keyboards
    kbs = sorted(list_keyboards())[:limit]
    rows, shards, bad = [], [{} for _ in range(64)], []
    with Pool() as p:
        for kb, row, keys in p.imap(one, kbs, 8):
            if row is None:
                bad.append((kb, keys))
                continue
            rows.append(row)
            shards[crc16(kb.encode()) % 64][kb] = keys
    out.mkdir(exist_ok=True)
    J = dict(ensure_ascii=False, separators=(',', ':'))
    (out / 'index.json').write_text('{"columns":["id","name","maker","vid","pid","size","bootloader","bootKey","keys"],"rows":[\n' + ',\n'.join(json.dumps(r, **J) for r in rows) + '\n]}\n')
    for i, s in enumerate(shards):
        (out / f'{i:02d}.json').write_text('{\n' + ',\n'.join(json.dumps(k) + ':' + json.dumps(v, **J) for k, v in s.items()) + '\n}\n')
    print(len(rows), 'keyboards,', len(bad), 'skipped')
    for b in bad[:20]:
        print('  ', *b)
