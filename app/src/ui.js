const $ = id => document.getElementById(id), copyOf = o => JSON.parse(JSON.stringify(o));
const uid = () => Math.random().toString(36).slice(2, 9);
const press = (key, hold = [70, 130], gap = [200, 450]) => ({ t: 'press', key, hold, gap });
const blank = (name, steps = []) => ({ id: uid(), name, steps, minutes: 30, repeat: true, natural: true, prime: false });
const EXAMPLES = /*EXAMPLES*/;

let scripts = readStore('scripts', []), cur, sel = new Set(), anchor = null, clip = readStore('clip', []), undo = [], redo = [], seed = 1;
if (!Array.isArray(scripts)) scripts = [];
let kb = null, st = null, lib = null, busy = false; // the keyboard, its latest status, the scripts on it, and whether we're sending something
let view = 'scripts', mode = 'edit', probs = [], enc = null;
const active = () => !!st && st.state >= 2, simActive = () => view === 'scripts' && mode === 'try', stopPos = () => kb && st ? st.stop : keys.stop;

// ---------- start keys
// Each script remembers its start key as { board, pos, u }. On another keyboard, the key with the same name is used.
const RARE = [0x47, 0x68, 0x69, 0x6A, 0x6B, 0x49, 0x46, 0x65, 0x53, 0x4B, 0x4E, 0x4D, 0x4A, 0x45, 0x44, 0x43, 0x42]; // Scroll Lock, F13-16, Insert, Print Screen, Menu, ...
function startOf(s) { const k = s?.start; if (!k) return null; if (k.board === board.id && board.keys.some(b => b.pos === k.pos)) return k.pos; return k.u > 0 ? board.keys.find(b => b.u === k.u)?.pos ?? null : null; }
const startAt = pos => pos == null ? null : { board: board.id, pos, u: board.keys.find(b => b.pos === pos)?.u ?? 0 };
const pressedBy = s => new Set(s.steps.filter(x => x.key).map(x => KS.byCode.get(x.key)?.[1]));
function suggestStart(s) {
  const taken = new Set([stopPos(), ...scripts.filter(x => x !== s).map(startOf), ...(lib || []).map(x => x.pos)]), own = pressedBy(s);
  for (const u of RARE) { const k = board.keys.find(b => b.u === u); if (k && !taken.has(k.pos) && !own.has(u)) return startAt(k.pos); } return null;
}

// ---------- editing
function change(fn, keep) { undo.push(JSON.stringify(cur)); if (undo.length > 200) undo.shift(); redo = []; fn(); if (!keep) render(); else refresh(); save(); }
function save() { writeStore('scripts', scripts); writeStore('cur', cur.id); }
function swap(from, to) { if (!from.length) return; to.push(JSON.stringify(cur)); const s = JSON.parse(from.pop()); scripts[scripts.indexOf(cur)] = s; cur = s; sel.clear(); render(); save(); }
function open(s) { cur = s; if (!s.start && s.steps.length) s.start = suggestStart(s); sel.clear(); undo = []; redo = []; render(); save(); }
const pairOf = i => { // matching start/end of a block
  const s = cur.steps, isStart = t => t === 'loop' || t === 'chance'; let d = 0;
  if (isStart(s[i].t)) { for (let j = i; j < s.length; j++) { if (isStart(s[j].t)) d++; if (s[j].t === 'end' && !--d) return j; } }
  if (s[i].t === 'end') { for (let j = i; j >= 0; j--) { if (s[j].t === 'end') d++; if (isStart(s[j].t) && !--d) return j; } }
  return -1;
};
const selected = whole => { // whole = include everything inside selected blocks
  const r = new Set(sel); for (const i of sel) { const p = pairOf(i); if (p < 0) continue; if (whole) for (let j = Math.min(i, p); j <= Math.max(i, p); j++) r.add(j); else r.add(p); }
  return [...r].sort((a, b) => a - b);
};
function insert(steps, at) { if (at == null) at = sel.size ? Math.max(...sel) + 1 : cur.steps.length; cur.steps.splice(at, 0, ...copyOf(steps)); sel = new Set(steps.map((_, i) => at + i)); anchor = at; }
function add(t) {
  change(() => {
    if (t === 'loop' || t === 'chance') {
      const a = t === 'loop' ? { t, n: [2, 4] } : { t, p: 20 };
      if (sel.size) { const w = selected(true), lo = w[0], hi = w[w.length - 1]; cur.steps.splice(hi + 1, 0, { t: 'end' }); cur.steps.splice(lo, 0, a); sel = new Set([lo]); }
      else { insert([a, { t: 'end' }]); sel = new Set([Math.min(...sel)]); }
    } else insert([t === 'press' ? press('KeyA') : t === 'wait' ? { t, ms: [500, 1000] } : { t, key: 'ShiftLeft' }]);
  });
  document.querySelector('.step.sel')?.scrollIntoView({ block: 'nearest' });
}
// "Tune" panel: leans a range shorter or longer and shows what that does.
const tuned = new WeakSet(), showMs = ms => ms >= 1000 ? +(ms / 1000).toFixed(1) + ' s' : Math.round(ms) + ' ms';
function tuner(s, name, rk, lk) {
  const box = document.createElement('div'); box.className = 'tuner';
  box.innerHTML = `<b></b><label>Shorter <input type="range" min="-31" max="31" step="1"> Longer</label><svg width="150" height="34" viewBox="0 0 150 34" aria-hidden="true"></svg><span class="muted"><span class="avg"></span> <span class="pct"></span> are over <input type="number" min="0" step="any"> sec</span>`;
  const [slide, over] = box.querySelectorAll('input'), r = () => s[rk]; box.querySelector('b').textContent = name; slide.value = s[lk] || 0; slide.setAttribute('aria-label', name + ': favor shorter or longer');
  over.setAttribute('aria-label', name + ': compare with this many seconds'); over.value = +((r()[0] + (r()[1] - r()[0]) * .6) / 1000).toPrecision(2);
  box.draw = () => {
    if (!r().every(Number.isInteger) || r()[0] > r()[1] || r()[0] < 1 || r()[1] > 65535) return;
    const v = KS.sample(cur, r(), +slide.value), bins = new Array(25).fill(0), span = r()[1] - r()[0] + 1; for (const x of v) bins[Math.floor((x - r()[0]) / span * 25)]++;
    const top = Math.max(...bins); box.querySelector('svg').innerHTML = bins.map((n, i) => `<rect x="${i * 6}" y="${34 - n / top * 34}" width="5" height="${n / top * 34}" fill="#00b4ff"/>`).join('');
    box.querySelector('.avg').textContent = `Average ${showMs(v.reduce((a, b) => a + b, 0) / v.length)}.`; box.querySelector('.pct').textContent = Math.round(v.filter(x => x > over.value * 1000).length / v.length * 100) + '%';
  };
  slide.oninput = over.oninput = box.draw; slide.onchange = () => change(() => s[lk] = +slide.value, true); box.draw(); return box;
}
function row(s, i, depth) {
  const el = document.createElement('div'); el.className = 'step' + (sel.has(i) ? ' sel' : '') + (s.t === 'loop' || s.t === 'chance' || s.t === 'end' ? ' block' : '');
  el.style.marginLeft = depth * 24 + 'px'; el.dataset.i = i;
  const grip = document.createElement('div'); grip.className = 'grip'; grip.textContent = i + 1; grip.draggable = true; grip.title = 'Drag to move. Click to select.'; el.append(grip);
  const word = t => { const b = document.createElement('span'); b.className = 'k'; b.textContent = t; el.append(b); };
  const num = (get, set, aria) => { const n = document.createElement('input'); n.type = 'number'; n.value = get(); n.setAttribute('aria-label', aria); n.onchange = () => change(() => set(n.value === '' ? NaN : Math.round(+n.value)), true); return n; };
  const pair = (label, a, unit) => { const l = document.createElement('label'); l.append(label, num(() => a[0], v => a[0] = v, label + ' minimum'), 'to', num(() => a[1], v => a[1] = v, label + ' maximum'), unit); el.append(l); };
  const key = () => { const k = document.createElement('select'); k.setAttribute('aria-label', 'Key'); for (const [c, , l] of KS.KEYS) k.add(new Option(l, c, false, c === s.key)); k.onchange = () => change(() => s.key = k.value, true); el.append(k); };
  if (s.t === 'press') { word('Press'); key(); pair('hold', s.hold, 'ms'); pair('then wait', s.gap, 'ms'); }
  if (s.t === 'down') { word('Hold'); key(); } if (s.t === 'up') { word('Release'); key(); }
  if (s.t === 'wait') { word('Wait'); pair('', s.ms, 'ms'); }
  if (s.t === 'loop') {
    word('Repeat'); if (s.s != null) { const l = document.createElement('label'); l.append('for', num(() => s.s, v => s.s = v, 'Seconds to repeat for')); el.append(l); } else pair('', s.n, '');
    const u = document.createElement('select'); u.setAttribute('aria-label', 'Repeat by'); u.className = 'short'; u.add(new Option('times', 'n', false, s.s == null)); u.add(new Option('seconds', 's', false, s.s != null)); u.onchange = () => change(() => { if (u.value === 's') { delete s.n; s.s = 60; } else { delete s.s; s.n = [2, 4]; } }); el.append(u);
  }
  if (s.t === 'chance') { word('Chance'); const l = document.createElement('label'); l.append('do this', num(() => s.p, v => s.p = v, 'Chance percent'), '% of the time'); el.append(l); }
  const tunes = s.t === 'press' ? [['Hold', 'hold', 'holdLean'], ['Then wait', 'gap', 'gapLean']] : s.t === 'wait' ? [['Wait', 'ms', 'lean']] : [];
  if (tunes.length) {
    const b = document.createElement('button'); b.className = 'tune' + (tunes.some(t => s[t[2]]) ? ' on' : ''); b.textContent = 'Tune'; b.setAttribute('aria-expanded', tuned.has(s)); el.append(b);
    b.onclick = e => { e.stopPropagation(); tuned.has(s) ? tuned.delete(s) : tuned.add(s); render(); };
    if (tuned.has(s)) for (const t of tunes) el.append(tuner(s, ...t));
  }
  if (s.t === 'end') { word('End'); const p = pairOf(i), m = document.createElement('span'); m.className = 'muted'; m.textContent = p < 0 ? '' : `of ${cur.steps[p].t === 'loop' ? 'repeat' : 'chance'} (step ${p + 1})`; el.append(m); }
  return el;
}
function render() {
  $('scripts').replaceChildren(...scripts.filter(s => mode !== 'new' || s.steps.length).map(s => { const b = document.createElement('button'), n = document.createElement('span'), k = document.createElement('small'), p = startOf(s); n.textContent = s.name || 'Untitled'; k.textContent = p == null ? 'No start key' : posName(p) + (slotOf(s) ? ', on keyboard' : ''); b.append(n, k); b.className = s === cur && mode !== 'new' ? 'on' : ''; b.onclick = () => { if (mode === 'new') mode = 'edit'; open(s); show('scripts'); }; return b; }));
  $('name').value = cur.name; $('minutes').value = cur.minutes; for (const k of ['repeat', 'natural', 'prime']) $(k).checked = cur[k];
  let d = 0; const rows = cur.steps.map((s, i) => { if (s.t === 'end') d = Math.max(0, d - 1); const el = row(s, i, d); if (s.t === 'loop' || s.t === 'chance') d++; return el; });
  if (!rows.length) { const e = document.createElement('div'); e.className = 'empty'; e.textContent = 'No steps yet. Add a key press, or use Record to type them.'; rows.push(e); }
  $('steps').replaceChildren(...rows); refresh();
}
function refresh() { // problems, preview and buttons, without rebuilding the inputs
  probs = KS.check(cur); const hard = probs.filter(p => !p.warn); enc = hard.length ? null : KS.encode(cur);
  document.querySelectorAll('.step').forEach(el => {
    el.querySelectorAll('.prob').forEach(p => p.remove()); const mine = probs.filter(p => p.i === +el.dataset.i); el.classList.toggle('bad', mine.some(p => !p.warn));
    for (const p of mine) { const m = document.createElement('div'); m.className = 'prob' + (p.warn ? ' w' : ''); m.textContent = p.msg; el.append(m); }
  });
  const g = probs.filter(p => p.i < 0).map(p => p.msg); if (hard.some(p => p.i >= 0)) g.push('Fix the steps marked in red.');
  if (enc) { enc.tooBig ||= enc.bytes.length > KS.BUF - 7; if (enc.tooBig) g.push('This script is too long for any keyboard. Remove some steps.'); }
  $('problems').textContent = g.join(' '); $('problems').hidden = !g.length;
  $('undo').disabled = !undo.length; $('redo').disabled = !redo.length; for (const b of ['dup', 'cut', 'copy', 'rm']) $(b).disabled = !sel.size; $('paste').disabled = !clip.length;
  document.querySelectorAll('.tuner').forEach(t => t.draw()); document.querySelectorAll('.step').forEach(el => { const s = cur.steps[el.dataset.i]; el.querySelector('.tune')?.classList.toggle('on', !!(s.holdLean || s.gapLean || s.lean)); });
  if (view === 'scripts') mode === 'edit' ? preview() : mode === 'try' && sim.reset(); controls();
}
function preview() {
  const svg = $('strip'); svg.replaceChildren(); $('est').textContent = ''; if (!enc || enc.tooBig) { svg.setAttribute('height', 0); return; }
  const full = KS.simulate(enc.bytes, cur.minutes * 60000, seed), longest = Math.max(0, ...cur.steps.flatMap(s => [s.hold, s.gap, s.ms].filter(Boolean).map(r => r[1]))), T = longest <= 6000 ? 20000 : longest <= 15000 ? 60000 : 180000, bars = [], on = {};
  for (const [t, k, d] of full.events) { if (t > T && d) break; if (d) on[k] = t; else if (k in on) { bars.push([k, on[k], Math.min(t, T)]); delete on[k]; } }
  for (const k in on) if (on[k] < T) bars.push([+k, on[k], Math.min(T, full.elapsed)]);
  $('prevT').textContent = `Example of the first ${T < 60000 ? '20 seconds' : T === 60000 ? 'minute' : '3 minutes'}`;
  const keys = [...new Set(bars.map(b => b[0]))].slice(0, 8), W = svg.clientWidth || 700, L = 116, H = 18, ns = 'http://www.w3.org/2000/svg';
  const el = (n, a, txt) => { const e = document.createElementNS(ns, n); for (const k in a) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; svg.append(e); };
  svg.setAttribute('height', keys.length * H + 20); svg.setAttribute('viewBox', `0 0 ${W} ${keys.length * H + 20}`); const x = t => L + t / T * (W - L - 14);
  for (let s = 0; s <= T / 1000; s += T / 4000) { el('line', { x1: x(s * 1000), x2: x(s * 1000), y1: 0, y2: keys.length * H, stroke: '#2a2a33' }); el('text', { x: x(s * 1000), y: keys.length * H + 14, fill: '#a0a0ac', 'font-size': 11, 'text-anchor': 'middle' }, s + 's'); }
  keys.forEach((k, r) => el('text', { x: 0, y: r * H + 13, fill: '#e9e9ee', 'font-size': 12 }, KS.byUsage.get(k)[2]));
  for (const [k, a, b] of bars) { const r = keys.indexOf(k); if (r >= 0) el('rect', { x: x(a), y: r * H + 4, width: Math.max(2, x(b) - x(a)), height: 11, rx: 1.5, fill: '#00b4ff' }); }
  const el2 = full.elapsed / 60000; $('est').textContent = `About ${full.presses.toLocaleString()} presses in ${el2 >= 1 ? +el2.toFixed(1) + ' min' : Math.round(full.elapsed / 1000) + ' sec'}`;
}

// ---------- messages
const REASON = ['', 'It finished.', 'It reached its time limit.', 'You stopped it with the stop key.', 'You stopped it from this page.', 'It stopped because the computer slept or lost the keyboard.', 'It stopped because too many keys were held at once.', 'Another script took over.'];
const mmss = ms => { const s = Math.floor(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
let msgT; function say(t, bad) { $('msg').textContent = t; $('msg').className = bad ? 'bad' : ''; $('msg').hidden = false; clearTimeout(msgT); msgT = setTimeout(() => $('msg').hidden = true, bad ? 9000 : 4000); }
let answer = null;
function ask(q, text, yes, no = 'Cancel') { $('askQ').textContent = q; $('askText').textContent = text; $('askYes').textContent = yes; $('askNo').textContent = no; $('askDlg').showModal(); return new Promise(ok => answer = v => { answer = null; $('askDlg').close(); ok(v); }); }
$('askYes').onclick = () => answer?.(true); $('askNo').onclick = () => answer?.(false); $('askDlg').addEventListener('cancel', e => { e.preventDefault(); answer?.(false); });

// ---------- what's on the keyboard
const limitOf = s => Math.min(14400, Math.max(1, Math.round(s.minutes * 60))), equal = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const bytesOf = s => KS.check(s).some(p => !p.warn) ? null : KS.encode(s).bytes;
// Is this script on the keyboard (maybe an older version of it)? "s.on" remembers where it was last saved.
const isSame = (slot, s) => slot.name === s.name || !!s.on && s.on.pos === slot.pos && s.on.crc === KS.crc16(slot.bytes);
const slotOf = s => lib?.find(x => isSame(x, s)) || null, ownerOf = slot => scripts.find(s => isSame(slot, s)) || null;
const slotName = slot => ownerOf(slot)?.name || slot.name || 'Script on ' + posName(slot.pos);
function upToDate(s) { const x = slotOf(s), b = x && bytesOf(s); return !!b && equal(b, x.bytes) && x.pos === startOf(s) && x.limit === limitOf(s) && s.name.startsWith(x.name); }
const slotScript = slot => ({ ...blank(slotName(slot)), ...KS.decode(slot.bytes), minutes: slot.limit / 60, start: startAt(slot.pos), on: { pos: slot.pos, crc: KS.crc16(slot.bytes) } });
let readFor = '';
async function readLib(k) { // read the scripts back from the keyboard itself, whenever they change
  const id = st.len + ':' + st.crc; if (id === readFor && lib) return; const b = st.len ? await k.read(st.len) : []; if (kb !== k) return;
  if (st.len && KS.crc16(b) !== st.crc) return; readFor = id; lib = KS.unpack(b); render();
}
async function writeLib(slots) { // slots = everything that should be on the keyboard from now on
  const room = kb.room || kb.buf, bytes = KS.pack(slots, room);
  if (slots.length > KS.MAX_SCRIPTS) throw new Error(`The keyboard holds up to ${KS.MAX_SCRIPTS} scripts. Remove one first.`);
  if (bytes.length > room) throw new Error(`There isn’t enough room: it needs ${bytes.length} bytes and the keyboard has ${room}. Remove a script from the keyboard, or shorten this one.`);
  await kb.upload(bytes); st = await kb.status(); readFor = ''; lib = null; await readLib(kb); if (!lib || kb.room && !st.saved) throw new Error('The keyboard didn’t keep the change. Try again.');
}
async function saveCur() {
  const s = cur, pos = startOf(s); if (!kb || !lib || busy || active() || !enc || enc.tooBig) return;
  if (pos == null) return pickKey('start'); if (pos === st.stop) return say(`${posName(pos)} is the stop key. Choose a different start key.`, true);
  const mine = slotOf(s), clash = lib.find(x => x !== mine && x.pos === pos); let rest = lib;
  if (clash) { if (!await ask(`${posName(pos)} is already taken`, `On your keyboard, it starts “${slotName(clash)}”. Two scripts can’t share a start key.`, 'Choose another key', 'Don’t save')) return; return pickKey('start'); }
  busy = true; controls();
  try { const slot = { pos, limit: limitOf(s), bytes: enc.bytes, name: s.name }; await writeLib(mine ? rest.map(x => x === mine ? slot : x) : [...rest, slot]); s.on = { pos, crc: KS.crc16(enc.bytes) }; save(); say(`Saved. ${posName(pos)} now starts “${s.name}”.`); }
  catch (e) { say(e.message, true); }
  busy = false; render();
}
async function removeSlot(slot) {
  const own = ownerOf(slot), name = slotName(slot); if (busy || active() || !await ask(`Remove “${name}” from the keyboard?`, own ? 'It stays in your list of scripts, so you can save it again later.' : 'It isn’t in this browser’s list, so a copy will be kept there first.', 'Remove')) return;
  if (!own) { scripts.push(slotScript(slot)); save(); } busy = true; controls();
  try { await writeLib(lib.filter(x => x !== slot)); say(`“${name}” is off the keyboard.`); } catch (e) { say(e.message, true); } busy = false; render();
}
function syncText() {
  if (!enc) return 'Fix the problems first.'; if (!kb) return 'Connect your keyboard to save this script on it.'; if (!lib) return 'Reading what’s on the keyboard…'; if (active()) return 'A script is running. Stop it before you save.';
  const x = slotOf(cur), p = startOf(cur), kept = kb.room ? '' : ' This keyboard forgets its scripts when unplugged.'; if (p == null) return 'Choose a start key first.';
  return upToDate(cur) ? `Saved. ${posName(p)} starts it on any computer.${kept}` : x ? 'You’ve changed it since you saved it. The keyboard still has the old version.' : 'Not on the keyboard yet.';
}

// ---------- connection
function controls() {
  const run = active(), slot = run && lib?.[st.slot], saved = !!(kb && lib && enc) && upToDate(cur);
  $('conn').textContent = !kb ? '' : run ? `Running ${slot ? '“' + slotName(slot) + '”' : ''} ${mmss(st.elapsed)}` : `Connected to ${kb.name}`; $('conn').className = run ? 'run' : 'on'; $('connect').textContent = kb ? 'Disconnect' : 'Connect keyboard'; $('connect').className = kb ? '' : 'primary'; $('stop').hidden = !run;
  $('kStart').textContent = posName(startOf(cur)); $('save').disabled = !kb || !lib || run || busy || !enc || enc.tooBig || saved; $('save').textContent = busy ? 'Saving…' : saved ? 'Saved on the keyboard' : kb && slotOf(cur) ? 'Save the changes' : 'Save to keyboard'; $('sync').textContent = syncText(); $('goKb').hidden = !saved;
  const p = startOf(cur), twin = p != null && scripts.find(s => s !== cur && startOf(s) === p); $('startNote').textContent = p == null ? 'Press this key on the keyboard to run the script.' : twin ? `“${twin.name}” uses this key too. Only one of them can be on the keyboard at a time.` : 'Press it on the keyboard to run this script.'; $('startNote').className = twin ? 'warnt' : 'muted';
  mykb.tick(); setup.tick(); picker.tick();
}
async function attach(link) {
  await detach(); const k = new Keyboard(link);
  try { await k.open(); st = await k.status(); kb = k; await matchBoard(k, link.dev); if (st.stop == null && keys.stop != null) { await k.setStop(keys.stop); st = await k.status(); } if (st.stop != null) keepStop(st.stop); await readLib(k); poll(k); render(); }
  catch (e) {
    await k.close(); kb = null; st = null; lib = null; render();
    if (e.message === 'NOADDON') { if (await ask('One thing to install first', 'It connected, but Key Script isn’t installed on this keyboard yet. Set up shows you how, step by step.', 'Show me how', 'Not now')) setup.install(); }
    else if (e.message === 'OLD') { setup.old = true; if (await ask('Your keyboard needs an update', 'It has an older version of Key Script. The new one holds several scripts at once, each with its own start key. You install it the same way as before.', 'Show me how', 'Not now')) setup.install(); }
    else say(/open/i.test(e.message) ? 'Couldn’t open the keyboard. Close VIA and any other page using it, then try again.' : e.message, true);
  }
}
function lost() { kb = null; st = null; lib = null; readFor = ''; picker.close(); render(); }
async function detach() { if (!kb) return; const k = kb; if (active()) await k.stop().catch(() => {}); lost(); await k.close(); }
async function poll(k) {
  let miss = 0;
  while (kb === k) {
    if (!busy) try { const n = await k.status(); if (kb !== k) return; miss = 0; if (!busy) { st = n; if (!active()) await readLib(k); controls(); } }
      catch { if (++miss >= 4 && kb === k) { say('Lost contact with the keyboard. If a script was running, press the stop key or unplug it.', true); lost(); k.close(); return; } }
    await new Promise(r => setTimeout(r, picker.open || active() || view === 'kb' ? 150 : 500));
  }
}
function keepStop(pos) { keys = { stop: pos, chosen: true }; writeStore('keys3', { ...readStore('keys3', {}), [board.id]: keys }); sim.setStop(); mykb.redraw(); }
function setBoard(b) { useBoard(b); sim.redraw(); mykb.redraw(); render(); setup.paint(); }
// The keyboard says which file was installed on it, so the drawing always matches.
async function matchBoard(k, dev) {
  try { const all = (await catalog.load()).filter(r => KS.crc16(new TextEncoder().encode(r[0])) === k.target), row = all.find(r => r[3] === dev.vendorId && r[4] === dev.productId) || (all.length === 1 ? all[0] : null); if (row && row[0] !== board.id) setBoard(await catalog.board(row[0])); } catch { }
}
async function connect() {
  if (kb) return detach(); if (!navigator.hid) return say('This browser can’t talk to keyboards. Use Chrome or Edge on a computer.', true);
  try { const d = await HidLink.pick(true); if (d) await attach(new HidLink(d)); } catch (e) { say(e.message, true); }
}
$('connect').onclick = $('kbConnect').onclick = connect;
$('stop').onclick = async () => { try { await kb.stop(); } catch { say('Couldn’t reach the keyboard. Press the stop key or unplug it.', true); } };
$('save').onclick = saveCur; $('goKb').onclick = () => show('kb'); $('pickStart').onclick = () => pickKey('start'); $('pickStop').onclick = () => pickKey('stop');

// ---------- choosing a stop or start key
const picker = (() => {
  let role = '', caps = [], pos = null, asked = 0; const taken = p => lib?.find(x => x.pos === p && !(role === 'start' && x === slotOf(cur)));
  const TYPING = u => u >= 0x04 && u <= 0x39 || u >= 0x4F && u <= 0x52 || u >= 0xE0;
  function look(p) {
    pos = p; for (const c of caps) c.el.classList.toggle('sel', c.pos === p); const n = posName(p), u = board.keys.find(k => k.pos === p)?.u; let bad = '', warn = '';
    if (role === 'start' && p === stopPos()) bad = `${n} is the stop key.`; else if (taken(p)) bad = `${n} already starts “${slotName(taken(p))}”.`;
    else if (role === 'start' && pressedBy(cur).has(u)) warn = `This script presses ${n} itself. It works, but you won’t be able to type ${n} yourself.`; else if (TYPING(u)) warn = `You won’t be able to use ${n} as a normal key any more. A key you rarely use is better.`;
    $('keyMsg').textContent = bad ? bad + ' Choose a different one.' : `You chose ${n}. ${warn}`; $('keyMsg').className = bad ? 'badt' : warn ? 'warnt' : ''; $('keyUse').disabled = !!bad;
  }
  function open(r) {
    role = r; pos = null; $('keyQ').textContent = r === 'stop' ? 'Choose the stop key' : `Choose the start key for “${cur.name}”`; $('keyHow').textContent = 'Press the key on your keyboard, or click it here. Nothing changes until you click “Use this key”.'; $('keyMsg').textContent = ''; $('keyUse').disabled = true; $('ownLegend').hidden = r === 'stop';
    const own = r === 'start' ? pressedBy(cur) : new Set(); caps = drawBoard($('keyBoard'), board.keys, look); for (const c of caps) { c.el.classList.toggle('sk', c.pos === stopPos()); const t = taken(c.pos); c.el.classList.toggle('ak', !!t); c.el.classList.toggle('own', own.has(c.usage)); svgEl('title', {}, c.el, c.pos === stopPos() ? 'Stop key' : t ? `Starts “${slotName(t)}”` : posName(c.pos)); }
    $('keyDlg').showModal(); asked = 0; tick();
  }
  function close() { if (!role) return; role = ''; $('keyDlg').close(); kb?.learn(false).catch(() => {}); }
  function tick() { // a connected keyboard tells us exactly which key was pressed, whatever is on it
    if (!role || !kb || !st) return; if (st.picked != null && asked) { look(st.picked); asked = 0; } if (!st.learning && (!asked || Date.now() - asked > 1500)) { asked = Date.now(); st.picked = null; kb.learn(true).catch(() => {}); }
  }
  async function use() {
    const p = pos, r = role; close(); if (r === 'start') { change(() => cur.start = startAt(p)); if (kb && slotOf(cur)) say('Start key changed. Save the changes to put it on the keyboard.'); return; }
    try { if (kb) { await kb.setStop(p); st = await kb.status(); } keepStop(p); say(`${posName(p)} is now the stop key.`); } catch (e) { say(e.message, true); } render();
  }
  $('keyUse').onclick = use; $('keyNo').onclick = close; $('keyDlg').addEventListener('cancel', e => e.preventDefault());
  const typed = e => { const p = codePos(e.code); if (p != null) look(p); else { $('keyMsg').textContent = 'That key can’t be recognized by pressing it. Click it above instead.'; $('keyMsg').className = 'warnt'; } };
  addEventListener('keydown', e => { if (!role) return; e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) typed(e); }, true);
  addEventListener('keyup', e => { if (role && e.code === 'PrintScreen') typed(e); }, true); // Windows only reports Print Screen when it's let go
  return { start: open, close, tick, get open() { return !!role; } };
})(), pickKey = r => picker.start(r);

// ---------- recording
let rec = null;
$('rec').onclick = () => { rec = []; $('recLog').textContent = 'Waiting for the first key…'; $('recDlg').showModal(); $('recLog').tabIndex = -1; $('recLog').focus(); };
for (const t of ['keydown', 'keyup']) window.addEventListener(t, e => { if (!rec || e.target.id === 'spread') return; e.preventDefault(); e.stopPropagation(); if (e.repeat || !KS.byCode.has(e.code)) return; rec.push([e.timeStamp, e.code, t === 'keydown']); if (t === 'keydown') $('recLog').textContent = rec.filter(r => r[2]).map(r => KS.byCode.get(r[1])[2]).join('  '); }, true);
$('recDlg').addEventListener('cancel', e => e.preventDefault()); $('recCancel').onclick = () => { rec = null; $('recDlg').close(); };
$('recDone').onclick = () => { const s = KS.fromRecording(rec, Math.max(0, Math.min(80, +$('spread').value || 0))); rec = null; $('recDlg').close(); if (s.length) change(() => insert(s)); };

// ---------- new scripts
const maker = (() => {
  const h = H, KINDS = { tap: ['Press one key again and again', 'With a random pause between presses'], several: ['Press several keys in order', 'One after another, then repeat'], hold: ['Hold a key down for a long time', 'Then let go briefly and hold it again'], record: ['Copy what I type', 'Press the keys once and it repeats them'], blank: ['Build it step by step', 'For full control'] };
  let kind = '', f = {};
  const keySelect = (v, on) => { const s = h('select', { 'aria-label': 'Key', onchange: e => on(e.target.value) }); for (const [c, , l] of KS.KEYS) s.add(new Option(l, c, false, c === v)); return s; };
  const field = (get, set, name) => { const n = h('input', { type: 'number', min: 0.001, step: 'any', 'aria-label': name, onchange: e => set(+e.target.value) }); n.value = get(); return n; };
  const pair = (r, name) => [field(() => r[0], v => r[0] = v, `${name}, shortest, seconds`), 'to', field(() => r[1], v => r[1] = v, `${name}, longest, seconds`), 'seconds'];
  function add(s) { scripts = scripts.filter(x => x.steps.length || x.name !== 'New script'); s.start = suggestStart(s); scripts.push(s); mode = 'edit'; open(s); show('scripts'); }
  function make() {
    const ms = r => r.map(x => Math.round(x * 1000)), good = r => r.every(x => x >= .001 && x <= 65) && r[0] <= r[1]; if (!good(f.hold) || !good(f.gap)) return say('Times need to be between 0.001 and 65 seconds, with the shorter one first.', true); if (!(f.minutes >= .1 && f.minutes <= 240)) return say('It can run for 0.1 to 240 minutes.', true);
    const s = blank(kind === 'hold' ? 'Hold ' + words.key(f.list[0]) : f.list.map(words.key).join(' ').slice(0, 40), f.list.map(k => ({ ...press(k, ms(f.hold), ms(f.gap)), ...(kind === 'hold' ? { holdLean: 10 } : {}) }))); s.minutes = f.minutes; add(s);
  }
  function choose(k) {
    if (k === 'blank') return add(blank('New script')); if (k === 'record') { add(blank('Recorded keys')); return $('rec').click(); }
    kind = k; f = { list: k === 'several' ? ['KeyA', 'KeyB'] : ['Space'], hold: k === 'hold' ? [10, 30] : [.07, .13], gap: k === 'hold' ? [.5, 1] : [1, 3], minutes: 30 }; paint(); $('makeView').querySelector('.fields select').focus();
  }
  function paint() {
    const form = kind && h('div', {}, h('h3', { text: KINDS[kind][0] }), h('div', { cls: 'fields' }, h('div', { cls: 'row' }, kind === 'several' ? 'Keys, in order: ' : 'Which key? ', f.list.map((k, i) => keySelect(k, v => f.list[i] = v)), kind === 'several' && h('button', { text: 'Add a key', onclick: () => { f.list.push('KeyC'); paint(); } }), f.list.length > 1 && h('button', { text: 'Remove last', onclick: () => { f.list.pop(); paint(); } })),
      h('div', { cls: 'row' }, 'Hold it down for ', pair(f.hold, 'Hold')), h('div', { cls: 'row' }, 'Then wait ', pair(f.gap, 'Wait')), h('div', { cls: 'row' }, 'Stop after ', field(() => f.minutes, v => f.minutes = v, 'Minutes'), ' minutes')), h('p', { cls: 'muted', text: 'Each time is picked at random between your two numbers. A normal key tap is about 0.07 to 0.13 seconds.' }), h('button', { cls: 'primary', id: 'makeIt', onclick: make, text: 'Make this script' }));
    $('makeView').replaceChildren(...[h('h2', { text: scripts.length > 1 || cur.steps.length ? 'New script' : 'Make your first script' }), h('p', { text: 'A script is a list of keys to press, with times. Pick the closest match. You can change everything afterwards.' }),
      h('div', { cls: 'tiles' }, Object.keys(KINDS).map(k => h('button', { cls: 'tile' + (k === kind ? ' on' : ''), 'data-kind': k, onclick: () => choose(k) }, h('b', { text: KINDS[k][0] }), h('span', { text: KINDS[k][1] })))), form,
      h('h3', { text: 'Or start from a ready-made one' }), h('div', { cls: 'tiles' }, EXAMPLES.map((x, i) => h('button', { cls: 'tile', 'data-example': i, onclick: () => add({ ...blank(x.name), ...copyOf(x), id: uid() }) }, h('b', { text: x.name }), h('span', { text: words.brief(x) })))), scripts.length > 0 && cur.steps.length > 0 && h('p', {}, h('button', { text: 'Cancel', id: 'makeNo', onclick: () => { mode = 'edit'; show('scripts'); } }))].filter(Boolean));
  }
  return { open() { kind = ''; mode = 'new'; show('scripts'); }, paint };
})();

// ---------- pages
function show(v) {
  if (view === 'kb' && v !== 'kb') mykb.leave(); view = v; writeStore('page', v); const s = v === 'scripts';
  for (const [id, x] of [['setupView', 'setup'], ['scriptsView', 'scripts'], ['kbView', 'kb']]) $(id).hidden = v !== x;
  for (const [id, x] of [['tabSetup', 'setup'], ['tabScripts', 'scripts'], ['tabKb', 'kb']]) { $(id).classList.toggle('on', v === x); $(id).setAttribute('aria-current', v === x ? 'page' : 'false'); }
  $('makeView').hidden = mode !== 'new'; document.querySelector('.head').hidden = $('settings').hidden = mode === 'new'; $('scriptsView').classList.toggle('making', mode === 'new'); $('editView').hidden = mode !== 'edit'; $('simView').hidden = mode !== 'try'; $('modeEdit').classList.toggle('on', mode === 'edit'); $('modeTry').classList.toggle('on', mode === 'try');
  if (!simActive()) sim.pause(); if (s && mode === 'new') maker.paint(); if (v === 'setup') setup.paint(); if (v === 'kb') mykb.redraw(); render();
}
$('tabSetup').onclick = () => show('setup'); $('tabScripts').onclick = () => show('scripts'); $('tabKb').onclick = () => show('kb'); $('modeEdit').onclick = () => { mode = 'edit'; show('scripts'); }; $('modeTry').onclick = () => { mode = 'try'; show('scripts'); };

// ---------- wiring
document.querySelectorAll('[data-add]').forEach(b => b.onclick = () => add(b.dataset.add));
$('undo').onclick = () => swap(undo, redo); $('redo').onclick = () => swap(redo, undo); $('reroll').onclick = () => { seed = Math.random() * 2 ** 32 >>> 0; preview(); };
const copySel = () => { clip = copyOf(selected(true).map(i => cur.steps[i])); writeStore('clip', clip); };
const remove = whole => { const x = new Set(selected(whole)); change(() => { cur.steps = cur.steps.filter((_, i) => !x.has(i)); sel.clear(); }); };
$('copy').onclick = () => { copySel(); refresh(); }; $('cut').onclick = () => { copySel(); remove(true); }; $('rm').onclick = () => remove(false); $('paste').onclick = () => change(() => insert(clip));
$('dup').onclick = () => { const w = selected(true); change(() => insert(w.map(i => cur.steps[i]), w[w.length - 1] + 1)); };
$('steps').addEventListener('click', e => {
  if (e.target.closest('input,select')) return; const el = e.target.closest('.step'); if (!el) { sel.clear(); return render(); }
  const i = +el.dataset.i; if (e.shiftKey && anchor != null) { sel = new Set(); for (let j = Math.min(i, anchor); j <= Math.max(i, anchor); j++) sel.add(j); } else if (e.ctrlKey || e.metaKey) { sel.has(i) ? sel.delete(i) : sel.add(i); anchor = i; } else { sel = sel.size === 1 && sel.has(i) ? new Set() : new Set([i]); anchor = i; }
  render();
});
let drag = null;
$('steps').addEventListener('dragstart', e => { const i = +e.target.closest('.step').dataset.i; if (!sel.has(i)) { sel = new Set([i]); document.querySelectorAll('.step').forEach(x => x.classList.toggle('sel', +x.dataset.i === i)); } drag = selected(true); e.dataTransfer.setData('text/plain', 'steps'); e.dataTransfer.effectAllowed = 'move'; });
$('steps').addEventListener('dragover', e => { if (!drag) return; e.preventDefault(); const box = $('steps').getBoundingClientRect(); if (e.clientY < box.top + 40) $('steps').scrollTop -= 14; if (e.clientY > box.bottom - 40) $('steps').scrollTop += 14; document.querySelectorAll('.over').forEach(x => x.classList.remove('over')); e.target.closest('.step')?.classList.add('over'); });
$('steps').addEventListener('drop', e => { if (!drag) return; e.preventDefault(); const el = e.target.closest('.step'), to = el ? +el.dataset.i : cur.steps.length, x = new Set(drag); if (!x.has(to)) change(() => { const mv = drag.map(i => cur.steps[i]), at = to - drag.filter(i => i < to).length; cur.steps = cur.steps.filter((_, i) => !x.has(i)); insert(mv, at); }); else render(); });
$('steps').addEventListener('dragend', () => { drag = null; document.querySelectorAll('.over').forEach(x => x.classList.remove('over')); });
document.addEventListener('keydown', e => {
  if (view !== 'scripts' || mode !== 'edit' || e.target.closest('input,select,dialog')) return; const c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), go = id => { e.preventDefault(); if (!$(id).disabled) $(id).click(); };
  if (c && k === 'z') go(e.shiftKey ? 'redo' : 'undo'); else if (c && k === 'y') go('redo'); else if (c && k === 'c' && sel.size) go('copy'); else if (c && k === 'x' && sel.size) go('cut'); else if (c && k === 'v') go('paste'); else if (c && k === 'd') go('dup');
  else if (c && k === 'a') { e.preventDefault(); sel = new Set(cur.steps.keys()); render(); } else if (k === 'delete') go('rm');
});
$('name').onchange = () => change(() => cur.name = $('name').value.trim() || 'Untitled');
$('minutes').onchange = () => change(() => cur.minutes = +$('minutes').value, true);
for (const k of ['repeat', 'natural', 'prime']) $(k).onchange = () => change(() => cur[k] = $(k).checked, true);
$('new').onclick = () => maker.open();
$('del').onclick = async () => { const on = slotOf(cur); if (!await ask(`Delete “${cur.name}”?`, on ? 'This deletes it from this browser only. It stays on your keyboard until you remove it under My keyboard.' : 'This can’t be undone.', 'Delete')) return; scripts = scripts.filter(s => s !== cur); if (scripts.length) return open(scripts[0]); cur = blank('New script'); scripts = [cur]; undo = []; redo = []; sel.clear(); save(); maker.open(); };
$('export').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ format: 'keyscript', version: 1, scripts }, null, 2)], { type: 'application/json' })); a.download = 'keyscripts.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
$('import').onclick = () => { $('impText').value = ''; $('impDlg').showModal(); }; $('impNo').onclick = () => $('impDlg').close(); $('impFile').onclick = () => $('file').click();
$('file').onchange = async () => { const f = $('file').files[0]; $('file').value = ''; if (f) importText(await f.text()); }; $('impGo').onclick = () => importText($('impText').value);
function importText(text) {
  try {
    const o = JSON.parse(text); if (o.format !== 'keyscript' || !Array.isArray(o.scripts)) throw 0;
    const shape = s => s && ({ press: () => [s.hold, s.gap].every(Array.isArray), wait: () => Array.isArray(s.ms), loop: () => Array.isArray(s.n) || Number.isFinite(s.s), chance: () => 'p' in s, down: () => 1, up: () => 1, end: () => 1 })[s.t]?.();
    const got = o.scripts.map(s => { if (!Array.isArray(s.steps) || !s.steps.every(shape)) throw 0; return { ...blank(String(s.name || 'Imported').slice(0, 40)), steps: s.steps, minutes: +s.minutes || 30, repeat: !!s.repeat, natural: !!s.natural, prime: !!s.prime, ...(Array.isArray(s.rules) && s.rules.length === 3 && s.rules.every(Number.isFinite) ? { rules: s.rules } : {}) }; });
    if (!got.length) throw 0; for (const s of got) s.start = suggestStart(s), scripts.push(s); open(got[0]); $('impDlg').close(); say(`Imported ${got.length} script${got.length > 1 ? 's' : ''}.`);
  } catch { $('impDlg').close(); say('That isn’t a Key Script file.', true); }
}
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => view === 'scripts' && (mode === 'edit' ? preview() : mode === 'try' && sim.drawHolds()), 100); });
// Keys a running script types must not change anything on this page.
for (const t of ['keydown', 'keyup', 'keypress']) addEventListener(t, e => { if (active() && view !== 'kb') { e.preventDefault(); e.stopImmediatePropagation(); } }, true);

// ---------- start (called once everything has loaded)
function start() {
  if (navigator.hid) { navigator.hid.addEventListener('disconnect', e => { if (kb?.link.dev === e.device) { say('Keyboard unplugged. Any running script has stopped.'); lost(); } }); navigator.hid.addEventListener('connect', () => reconnect()); }
  const reconnect = async () => { if (!kb && navigator.hid) try { const d = await HidLink.pick(false); if (d && !kb) await attach(new HidLink(d)); } catch { } }; // keyboards you've allowed before
  const fresh = !scripts.length; if (fresh) scripts = [blank('New script')];
  for (const s of scripts) delete s.delay;
  cur = scripts.find(s => s.id === readStore('cur')) || scripts[0];
  if (!cur.start && cur.steps.length) { const old = readStore('keys3', {})[board.id]?.start; cur.start = old != null && old !== keys.stop ? startAt(old) : suggestStart(cur); } // one start key for everything, in older versions
  if (fresh) mode = 'new';
  { const p = readStore('page', null); show(['setup', 'scripts', 'kb'].includes(p) ? p : board.generic ? 'setup' : 'scripts'); } reconnect();
}
