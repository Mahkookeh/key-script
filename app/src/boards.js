// Which keyboard is in use, how to draw it, and which keys start and stop.
const PLAY = document.body.classList.contains('play');
const REPO = 'Mahkookeh/key-script', RAW = `https://raw.githubusercontent.com/${REPO}/`;
const SIZES = { 100: ['Full size (100%)', 'Letters, arrows and a number pad on the right'], 96: ['Compact full size (96%)', 'A number pad, but everything squeezed together'], tkl: ['Tenkeyless (80%)', 'No number pad, with arrows in their own group'], 75: ['75%', 'A top row of F-keys, with arrows squeezed in'], 65: ['65%', 'Arrow keys, but no top row of F-keys'], 60: ['60%', 'No arrow keys and no F-keys'], 40: ['40% and smaller', 'Letters only, no number row'], split: ['Split', 'Two separate halves'], pad: ['Number pad or macro pad', 'A small extra pad'] };
const SIZE_ORDER = ['100', '96', 'tkl', '75', '65', '60', '40', 'split', 'pad'];
const readStore = (k, d) => { try { return JSON.parse(localStorage.getItem('keyscript.' + k)) ?? d; } catch { return d; } }, writeStore = (k, v) => { try { localStorage.setItem('keyscript.' + k, JSON.stringify(v)); } catch { } };

const CAPS = { 0x28: 'Enter', 0x2A: 'Bksp', 0x2C: '', 0x39: 'Caps', 0x46: 'PrtSc', 0x47: 'ScrLk', 0x48: 'Pause', 0x49: 'Ins', 0x4B: 'PgUp', 0x4C: 'Del', 0x4E: 'PgDn', 0x4F: '→', 0x50: '←', 0x51: '↓', 0x52: '↑', 0x53: 'Num', 0x32: '#', 0x64: '\\', 0x54: '/', 0x55: '*', 0x56: '-', 0x57: '+', 0x58: 'Enter', 0x63: '.', 0xE0: 'Ctrl', 0xE1: 'Shift', 0xE2: 'Alt', 0xE3: 'Win', 0xE4: 'Ctrl', 0xE5: 'Shift', 0xE6: 'AltGr', 0xE7: 'Win' };
const capOf = u => u === -1 ? 'Fn' : !u ? '' : CAPS[u] ?? KS.byUsage.get(u)?.[2].replace('Num ', '') ?? '';
const makeKeys = rows => rows.map(([x, y, w, h, pos, u, r = 0, rx = 0, ry = 0]) => ({ x, y, w, h, pos, u, r, rx, ry }));
const genericBoard = size => ({ id: 'size:' + size, name: SIZES[size][0] + ' keyboard', size, generic: true, keys: makeKeys(GENERIC[size]) });

let board = genericBoard('tkl'), keys = { stop: null, start: null, pending: false };
const labelOf = k => k.u > 0 ? KS.byUsage.get(k.u)?.[2] : k.u === -1 ? 'Fn' : null;
function posName(p) { if (p == null) return 'Not set'; const k = board.keys.find(k => k.pos === p); return k && labelOf(k) || `Key at row ${(p >> 8) + 1}, column ${(p & 255) + 1}`; }
const codePos = code => { const k = KS.byCode.get(code); return k && board.keys.find(b => b.u === k[1])?.pos; };
function useBoard(b) {
  const old = board, was = keys, at = u => b.keys.find(k => k.u === u)?.pos ?? null, same = p => { const k = old.keys.find(k => k.pos === p); return k && k.u > 0 ? at(k.u) : null; };
  board = b; const saved = readStore('keys3', {})[b.id];
  if (saved) keys = saved;
  else { // carry over a choice made on another drawing, else use Pause and Scroll Lock if this keyboard has them
    let stop = was.chosen ? same(was.stop) : null, start = was.chosen ? same(was.start) : null; stop ??= at(0x48); start ??= at(0x47); if (start === stop) start = null;
    keys = { stop, start, pending: !!was.chosen && !b.generic, chosen: !!was.chosen };
  }
  writeStore('board', b.generic ? { size: b.size } : { ...b });
}
{ const s = readStore('board', null); try { useBoard(s?.keys ? s : genericBoard(SIZES[s?.size] ? s.size : 'tkl')); } catch { useBoard(genericBoard('tkl')); } }

// Draws a keyboard. Returns one entry per key.
const SVGNS = 'http://www.w3.org/2000/svg', svgEl = (n, a, parent, text) => { const e = document.createElementNS(SVGNS, n); for (const k in a) e.setAttribute(k, a[k]); if (text != null) e.textContent = text; parent.append(e); return e; };
function drawBoard(svg, list, click) {
  svg.replaceChildren(); const U = 40, box = [1e9, 1e9, -1e9, -1e9];
  const caps = list.map(k => {
    const g = svgEl('g', k.r ? { transform: `rotate(${k.r} ${k.rx * U} ${k.ry * U})` } : {}, svg), cap = capOf(k.u), room = k.w * U - 8;
    svgEl('rect', { x: k.x * U + 2, y: k.y * U + 2, width: k.w * U - 4, height: k.h * U - 4, rx: 5 }, g);
    const text = svgEl('text', { x: (k.x + k.w / 2) * U, y: (k.y + k.h / 2) * U + 5, 'font-size': Math.min(13, room / Math.max(1, cap.length) * 1.55).toFixed(1) }, g, cap), a = (k.r || 0) * Math.PI / 180;
    for (const [px, py] of [[k.x, k.y], [k.x + k.w, k.y], [k.x, k.y + k.h], [k.x + k.w, k.y + k.h]]) { const dx = px - k.rx, dy = py - k.ry, X = k.r ? k.rx + dx * Math.cos(a) - dy * Math.sin(a) : px, Y = k.r ? k.ry + dx * Math.sin(a) + dy * Math.cos(a) : py; box[0] = Math.min(box[0], X); box[1] = Math.min(box[1], Y); box[2] = Math.max(box[2], X); box[3] = Math.max(box[3], Y); }
    if (click) { g.onclick = () => click(k.pos); g.classList.add('hit'); }
    return { el: g, text, room, cap, pos: k.pos, usage: k.u > 0 ? k.u : null };
  });
  svg.setAttribute('viewBox', `${box[0] * U - 5} ${box[1] * U - 5} ${(box[2] - box[0]) * U + 10} ${(box[3] - box[1]) * U + 10}`); return caps;
}

// The catalogue of every QMK keyboard. Rows: [id, name, maker, vid, pid, size, bootloader, bootKey, keyCount]
const catalog = {
  base: location.protocol === 'file:' ? RAW + 'main/keyboards/' : 'keyboards/', rows: null, shards: {}, fw: null,
  // Firmware files, from GitHub's file server. It sometimes has hiccups, so try again, then use GitHub's API instead.
  async fetchFirmware(path) {
    const api = `https://api.github.com/repos/${REPO}/contents/${path}?ref=firmware`, tries = [[RAW + 'firmware/' + path], [RAW + 'firmware/' + path], [api, { headers: { Accept: 'application/vnd.github.raw' } }], [RAW + 'firmware/' + path]]; let err;
    for (let i = 0; i < tries.length; i++) { if (i) await new Promise(ok => setTimeout(ok, 700 * i)); try { const r = await fetch(...tries[i]); if (r.ok) return r; err = new Error('HTTP ' + r.status); } catch (e) { err = e; } }
    throw err;
  },
  async json(url) { const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); },
  async load() { return this.rows ??= (await this.json(this.base + 'index.json')).rows; },
  async board(id) {
    const row = (await this.load()).find(r => r[0] === id), n = String(KS.crc16(new TextEncoder().encode(id)) % 64).padStart(2, '0');
    const list = (this.shards[n] ??= await this.json(`${this.base}${n}.json`))[id];
    return { id, name: row[1] || id, maker: row[2], vid: row[3], pid: row[4], size: row[5], bootloader: row[6], bootKey: row[7], keys: makeKeys(list) };
  },
  async firmware(id) { this.fw ??= await (await this.fetchFirmware('built.json')).json(); return { ...this.fw.boards[id], failed: this.fw.failed[id] }; },
  search(q, size) {
    const words = q.toLowerCase().split(/[\s_/-]+/).filter(Boolean), hay = r => (r[0] + ' ' + r[1] + ' ' + r[2]).toLowerCase(), flat = s => s.replace(/[\s_/-]+/g, ''), all = flat(q.toLowerCase());
    return this.rows.filter(r => (!size || r[5] === size) && (words.every(w => hay(r).includes(w)) || all.length > 2 && flat(hay(r)).includes(all)))
      .map(r => [flat(r[1].toLowerCase()) === all ? 0 : flat(r[1].toLowerCase()).startsWith(all) ? 1 : 2, r]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  },
  // Boards that could be the USB device the person picked.
  match(vid, pid, product) {
    const c = this.rows.filter(r => r[3] === vid && r[4] === pid), clean = (product || '').toLowerCase().replace(/[^a-z0-9]/g, ''), p = /^(usb|hid|gaming|wireless|mechanical|composite|standard|the|qmk|via)*(keyboard|keypad|device|receiver|converter|kb)?$/.test(clean) || clean.length < 3 ? '' : clean, score = r => { const n = r[1].toLowerCase().replace(/[^a-z0-9]/g, ''), i = r[0].replace(/[^a-z0-9]/g, ''); return !p ? 0 : n === p ? 3 : n.includes(p) || p.includes(n) && n.length > 2 ? 2 : i.includes(p) ? 2 : 0; };
    const s = c.map(r => [score(r), r]).sort((a, b) => b[0] - a[0]), best = s[0]?.[0] || 0;
    // Shared "no-name" IDs are only trusted when the name matches too.
    return (vid === 0xFEED || c.length > 12 || best >= 2 ? s.filter(x => x[0] === best && best > 0) : s).map(x => x[1]);
  },
};
