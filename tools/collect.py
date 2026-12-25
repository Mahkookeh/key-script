#!/usr/bin/env python3
"""Merge the built-N.json files from tools/build.py into one built.json."""
import json, shutil, sys
from pathlib import Path

d = Path(sys.argv[1])
root = Path(__file__).resolve().parent.parent
boards = {}
for f in sorted(d.glob('built-*.json')):
    boards.update(json.loads(f.read_text()))
    f.unlink()
shutil.rmtree(d / 'log', ignore_errors=True)
ok = {k: v for k, v in sorted(boards.items()) if 'file' in v and (d / v['file']).exists()}
bad = {k: v.get('error', 'missing') for k, v in sorted(boards.items()) if k not in ok}
qmk = (root / 'firmware/QMK_COMMIT').read_text().strip()
(d / 'built.json').write_text(json.dumps({'qmk': qmk, 'boards': ok, 'failed': bad}, indent=0))
(d / 'README.md').write_text(f'Key Script firmware for {len(ok)} keyboards, built automatically from QMK {qmk[:10]}.\nUse https://mahkookeh.github.io/key-script/ to get the right file.\n\nSource and license (GPL-2.0-or-later): the main branch, plus QMK at that commit.\n')
print(len(ok), 'built,', len(bad), 'failed')
assert ok, 'nothing was built'
