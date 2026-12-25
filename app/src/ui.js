const $ = id => document.getElementById(id), copyOf = o => JSON.parse(JSON.stringify(o));
const store = { get: readStore, set: writeStore };
const uid = () => Math.random().toString(36).slice(2, 9);
const press = (key, hold = [70, 130], gap = [200, 450]) => ({ t: 'press', key, hold, gap });
const blank = (name, steps = []) => ({ id: uid(), name, steps, minutes: 30, delay: 5, repeat: true, natural: true, prime: false });
const example = () => blank('Example', [press('KeyA', [70, 130], [400, 900]), { t: 'loop', n: [2, 4] }, press('Space', [60, 120], [150, 350]), { t: 'end' }, { t: 'chance', p: 15 }, { t: 'wait', ms: [2000, 6000] }, { t: 'end' }]);

let scripts = store.get('scripts', null), cur, sel = new Set(), anchor = null, clip = store.get('clip', []), undo = [], redo = [], seed = 1;
if (!Array.isArray(scripts) || !scripts.length) scripts = PLAY ? [{ ...blank('AltGr hold', [{ ...press('AltRight', [5100, 29500], [550, 950]), holdLean: 10, gapLean: 0 }]), rules: [5, 20, 30] }, example()] : [example()];
cur = scripts.find(s => s.id === store.get('cur')) || scripts[0];
let kb = null, st = null, busy = false, learning = 0, learnFrom = 0;
const active = () => !!st && st.state >= 2;

// ---------- editing
function change(fn, keep) { undo.push(JSON.stringify(cur)); if (undo.length > 200) undo.shift(); redo = []; fn(); if (!keep) render(); else refresh(); save(); }
function save() { store.set('scripts', scripts); store.set('cur', cur.id); }
function swap(from, to) { if (!from.length) return; to.push(JSON.stringify(cur)); const s = JSON.parse(from.pop()); scripts[scripts.indexOf(cur)] = s; cur = s; sel.clear(); render(); save(); }
function open(s) { cur = s; sel.clear(); undo = []; redo = []; render(); save(); }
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
  if (s.t === 'loop') { word('Loop'); pair('repeat', s.n, 'times'); }
  if (s.t === 'chance') { word('Chance'); const l = document.createElement('label'); l.append('do this', num(() => s.p, v => s.p = v, 'Chance percent'), '% of the time'); el.append(l); }
  const tunes = s.t === 'press' ? [['Hold', 'hold', 'holdLean'], ['Then wait', 'gap', 'gapLean']] : s.t === 'wait' ? [['Wait', 'ms', 'lean']] : [];
  if (tunes.length) {
    const b = document.createElement('button'); b.className = 'tune' + (tunes.some(t => s[t[2]]) ? ' on' : ''); b.textContent = 'Tune'; b.setAttribute('aria-expanded', tuned.has(s)); el.append(b);
    b.onclick = e => { e.stopPropagation(); tuned.has(s) ? tuned.delete(s) : tuned.add(s); render(); };
    if (tuned.has(s)) for (const t of tunes) el.append(tuner(s, ...t));
  }
  if (s.t === 'end') { word('End'); const p = pairOf(i), m = document.createElement('span'); m.className = 'muted'; m.textContent = p < 0 ? '' : `of ${cur.steps[p].t} (step ${p + 1})`; el.append(m); }
  return el;
}
function render() {
  $('scripts').replaceChildren(...scripts.map(s => { const b = document.createElement('button'); b.textContent = s.name || 'Untitled'; b.className = s === cur ? 'on' : ''; b.onclick = () => open(s); return b; }));
  $('name').value = cur.name; for (const k of ['minutes', 'delay']) $(k).value = cur[k]; for (const k of ['repeat', 'natural', 'prime']) $(k).checked = cur[k];
  let d = 0; const rows = cur.steps.map((s, i) => { if (s.t === 'end') d = Math.max(0, d - 1); const el = row(s, i, d); if (s.t === 'loop' || s.t === 'chance') d++; return el; });
  if (!rows.length) { const e = document.createElement('div'); e.className = 'empty'; e.textContent = 'No steps yet. Add a key press, or use Record to type them.'; rows.push(e); }
  $('steps').replaceChildren(...rows); refresh();
}
let probs = [], enc = null, view = 'guide', step = 1;
const cap = () => kb?.buf || KS.BUF, simActive = () => view === 'sim' || view === 'guide' && step === 3;
function refresh() { // problems, size and preview, without rebuilding the inputs
  probs = KS.check(cur); const hard = probs.filter(p => !p.warn); enc = hard.length ? null : KS.encode(cur);
  document.querySelectorAll('.step').forEach(el => {
    el.querySelectorAll('.prob').forEach(p => p.remove()); const mine = probs.filter(p => p.i === +el.dataset.i); el.classList.toggle('bad', mine.some(p => !p.warn));
    for (const p of mine) { const m = document.createElement('div'); m.className = 'prob' + (p.warn ? ' w' : ''); m.textContent = p.msg; el.append(m); }
  });
  const g = probs.filter(p => p.i < 0).map(p => p.msg); if (hard.some(p => p.i >= 0)) g.push('Fix the steps marked in red.');
  if (enc) enc.tooBig ||= enc.bytes.length > cap();
  if (enc?.tooBig) g.push(enc.bytes.length > cap() ? `Too long for the keyboard by ${enc.bytes.length - cap()} bytes. Remove some steps.` : `Uses ${enc.ranges} different delay ranges; the keyboard holds ${KS.MAX_TIMES}.`);
  $('problems').textContent = g.join(' '); $('problems').style.color = 'var(--bad)'; $('problems').hidden = !g.length;
  $('size').textContent = enc ? `Uses ${enc.bytes.length.toLocaleString()} of ${cap().toLocaleString()} bytes of space on the keyboard.` + (!kb || kb.link.demo ? '' : !kb.room ? ' This version of Key Script forgets it when unplugged.' : enc.bytes.length <= kb.room ? ' Short enough to stay saved after unplugging.' : ` Too long to stay saved after unplugging (the limit for that is ${kb.room}).`) : '';
  $('undo').disabled = !undo.length; $('redo').disabled = !redo.length; for (const b of ['dup', 'cut', 'copy', 'rm']) $(b).disabled = !sel.size; $('paste').disabled = !clip.length;
  document.querySelectorAll('.tuner').forEach(t => t.draw()); document.querySelectorAll('.step').forEach(el => { const s = cur.steps[el.dataset.i]; el.querySelector('.tune')?.classList.toggle('on', !!(s.holdLean || s.gapLean || s.lean)); });
  if (view === 'edit') preview(); else if (simActive()) sim.reset(); controls(); tester.checks(); guide.paint();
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

// ---------- keyboard
const REASON = ['', 'Finished the script.', 'Time’s up.', 'Stopped with the stop key.', 'Stopped from this app.', 'Stopped because the PC slept or disconnected.', 'Stopped: too many keys held at once.'];
const mmss = ms => { const s = Math.floor(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
let msgT; function say(t, bad) { $('msg').textContent = t; $('msg').className = bad ? 'bad' : ''; $('msg').hidden = false; clearTimeout(msgT); msgT = setTimeout(() => $('msg').hidden = true, bad ? 8000 : 4000); }
let heldNow = new Set();
// Is the script open here the same as the one on the keyboard, time limit included?
const limitS = () => Math.min(14400, Math.max(1, Math.round(cur.minutes * 60))), same = () => !!(st && st.state && enc && st.len === enc.bytes.length && st.crc === KS.crc16(enc.bytes) && st.limit === limitS() * 1000), fits = () => !kb?.room || enc.bytes.length <= kb.room;
const kept = () => same() && (st.saved || !kb.room || !fits());
function syncText() {
  if (!kb || !st) return ''; if (!st.state) return 'The keyboard has no script yet.'; const forget = !kb.room ? 'This version of Key Script forgets it when unplugged.' : 'It’s too long to stay there after unplugging.';
  if (!same()) return `“${cur.name}” as it is here isn’t on the keyboard. The keyboard still has the last script you saved.`;
  return st.saved ? `“${cur.name}” is saved on the keyboard. It works on any computer, without this page.` : kept() ? `“${cur.name}” is on the keyboard. ${forget}` : `“${cur.name}” is on the keyboard, but not saved yet.`;
}
function controls() {
  const run = active(); $('conn').textContent = kb ? `Connected to ${kb.name}` : 'No keyboard connected'; $('conn').className = kb ? 'on' : '';
  $('connect').textContent = kb && !kb.link.demo ? 'Disconnect' : 'Connect keyboard'; $('demo').textContent = kb?.link.demo ? 'Leave the demo' : 'Try the demo';
  const s = $('state'); s.className = run ? (st.state === 2 ? 'cd' : 'run') : ''; s.textContent = !kb ? 'Not connected' : !st ? 'Connecting…' : st.state === 2 ? 'Starting…' : st.state === 3 ? 'Running' : 'Ready';
  $('bar').style.width = st && st.limit ? Math.min(100, st.elapsed / st.limit * 100) + '%' : 0;
  $('info').textContent = !kb ? 'Nothing is connected. Use Simulate to test without a keyboard.' : !st ? '' : st.state === 2 ? 'Click the window you want the keys to go to.' : st.state === 3 ? `${mmss(st.elapsed)} of ${mmss(st.limit)}, ${st.presses.toLocaleString()} presses` + (kb.link.demo && heldNow.size ? ` — pressing ${[...heldNow].map(k => KS.byUsage.get(k)[2]).join(' + ')}` : '')
    : st.reason ? `${REASON[st.reason]} Ran ${mmss(st.elapsed)}, ${st.presses.toLocaleString()} presses.` : st.stopPos == null ? 'Choose a stop key below before you start.' : kb.link.demo ? 'Demo mode: nothing is really typed.' : st.state === 0 ? `There’s no script on the keyboard yet${kb.room ? '' : ' (unplugging it erases the script)'}. Click Save to keyboard.` : `Press ${posName(st.startPos)} on the keyboard to run its script.`;
  $('start').disabled = !kb || !st || run || busy || !enc || enc.tooBig || st.stopPos == null; $('start').textContent = busy === 'start' ? 'Sending to keyboard…' : !kb || same() ? 'Start now' : 'Save and start now'; $('save').disabled = !kb || !st || run || busy || !enc || enc.tooBig || kept(); $('save').textContent = busy === 'save' ? 'Saving…' : kb && st && kept() ? 'Saved on the keyboard' : 'Save to keyboard'; $('sync').textContent = syncText(); $('stop').disabled = !kb;
  $('kStop').textContent = posName(st ? st.stopPos : keys.stop); $('kStart').textContent = posName(st ? st.startPos : keys.start);
  $('keyNote').textContent = kb || board.generic || PLAY ? '' : keys.pending ? 'Your choice will be sent to the keyboard when you connect it.' : ''; $('keyNote').hidden = !$('keyNote').textContent;
  $('stopHelp').textContent = kb?.link.demo ? 'On a real keyboard, the stop key does the same.' : (st ? st.stopPos : keys.stop) == null ? 'You haven’t chosen a stop key yet.' : `Or press ${$('kStop').textContent} on the keyboard. That works even if this page is closed or frozen. It won’t light up on a keyboard checker, because it only stops scripts now.`;
  for (const [b, r] of [['learnStop', 1], ['learnStart', 2]]) { $(b).disabled = run || !!kb && !st; $(b).textContent = learning === r ? 'Press a key…' : 'Change'; }
  guide.tick(); tester.tick();
}
async function attach(link) {
  await detach(); const k = new Keyboard(link);
  try { await k.open(); kb = k; st = await k.status(); if (!link.demo) await matchBoard(k, link.dev); await syncKeys(k); poll(k); refresh(); }
  catch (e) { await k.close(); kb = null; if (e.message === 'NOADDON') { $('noAddGo').onclick = () => { $('noAdd').close(); show('guide', 4); }; $('noAdd').showModal(); } else say(/open/i.test(e.message) ? 'Couldn’t open the keyboard. Close VIA or any other tab using it, then try again.' : e.message, true); }
  controls();
}
async function detach() { if (!kb) return; const k = kb; if (active()) await k.stop().catch(() => {}); kb = null; st = null; learning = 0; heldNow.clear(); await k.close(); controls(); }
async function poll(k) {
  let miss = 0;
  while (kb === k) {
    try { const n = await k.status(); if (kb !== k) return; miss = 0; st = n;
      if (learning && !n.learn) { const now = learning === 1 ? n.stopPos : n.startPos; if (now !== learnFrom) keepKeys(n.stopPos, n.startPos, false); say(now !== learnFrom ? `${learning === 1 ? 'Stop' : 'Start'} key is now ${posName(now)}.` : 'Key not changed. Stop and Start need different keys.'); learning = 0; }
      controls(); }
    catch (e) { if (++miss >= 4 && kb === k) { say('Lost contact with the keyboard. If a script was running, press the stop key or unplug it.', true); kb = null; st = null; learning = 0; k.close(); controls(); return; } }
    await new Promise(r => setTimeout(r, learning || active() ? 150 : 500));
  }
}
function keepKeys(stop, start, pending) { keys = { stop, start, pending, chosen: true }; store.set('keys3', { ...store.get('keys3', {}), [board.id]: keys }); sim.setStop(); tester.paint(); tester.checks(); guide.paint(); }
function setBoard(b) { useBoard(b); sim.redraw(); tester.redraw(); drawPicker(); controls(); guide.paint(); }
// The add-on says which keyboard it was built for, so the drawing always matches.
async function matchBoard(k, dev) {
  try { const all = (await catalog.load()).filter(r => KS.crc16(new TextEncoder().encode(r[0])) === k.target), row = all.find(r => r[3] === dev.vendorId && r[4] === dev.productId) || (all.length === 1 ? all[0] : null); if (row && row[0] !== board.id) { setBoard(await catalog.board(row[0])); } } catch { }
}
// On connecting: send keys chosen earlier, otherwise show the ones already on the keyboard.
async function syncKeys(k) {
  if ((k.link.demo || keys.pending || st.stopPos == null) && keys.stop != null) try { await k.setKeys(keys.stop, keys.start); st = await k.status(); if (!k.link.demo) { keepKeys(keys.stop, keys.start, false); say(`Stop key set to ${posName(keys.stop)}, start key: ${posName(keys.start)}.`); } return; }
    catch (e) { say('Your chosen keys weren’t sent. ' + e.message, true); }
  if (st.stopPos == null) return;
  // Save them on the keyboard. Until then it looks for Pause and Scroll Lock at every plug-in, and loses them if a VIA layout moved those keys.
  const start = st.startPos ?? (keys.start === st.stopPos ? null : keys.start);
  if (!active()) try { await k.setKeys(st.stopPos, start); st = await k.status(); } catch { }
  keepKeys(st.stopPos, st.startPos, false);
}
// Without a keyboard connected, choose from a drawing (or by pressing the key).
let choosing = 0;
function chooseKey(role) { choosing = role; $('keyQ').textContent = `Choose the ${role === 1 ? 'stop' : 'start'} key`; $('keyErr').textContent = ''; $('keyDlg').showModal(); }
async function chosen(pos) {
  if (pos == null) return $('keyErr').textContent = 'That key can’t be recognized by pressing it. Click it above instead.';
  if (pos === (choosing === 1 ? keys.start : keys.stop)) return $('keyErr').textContent = `That’s already the ${choosing === 1 ? 'start' : 'stop'} key. Pick a different one.`;
  keepKeys(choosing === 1 ? pos : keys.stop, choosing === 2 ? pos : keys.start, !board.generic); choosing = 0; $('keyDlg').close();
  if (kb?.link.demo) { await kb.setKeys(keys.stop, keys.start).catch(() => {}); if (kb) st = await kb.status(); } controls();
}
function drawPicker() { for (const c of drawBoard($('keyBoard'), board.keys, chosen)) if (!c.cap && c.usage !== 0x2C) svgEl('title', {}, c.el, posName(c.pos)); } drawPicker(); $('keyNo').onclick = () => { choosing = 0; $('keyDlg').close(); }; $('keyDlg').addEventListener('cancel', e => e.preventDefault());
addEventListener('keydown', e => { if (!choosing) return; e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) chosen(codePos(e.code)); }, true);
// Windows only reports Print Screen when it's let go.
addEventListener('keyup', e => { if (choosing && e.code === 'PrintScreen') chosen(codePos(e.code)); }, true);
async function learn(role) { if (!kb || kb.link.demo) return chooseKey(role); try { await kb.learn(role); learning = role; learnFrom = role === 1 ? st.stopPos : st.startPos; st.learn = role; controls(); } catch (e) { say(e.message, true); } }
let cancelled = false;
$('start').onclick = async () => {
  if ($('start').disabled) return; busy = 'start'; cancelled = false; controls();
  try { if (!kept()) await kb.upload(enc.bytes, limitS()); if (!cancelled) await kb.start(Math.max(0, Math.min(60, cur.delay || 0)) * 1000); if (cancelled) await kb.stop(); st = await kb.status(); }
  catch (e) { say(e.message, true); }
  busy = false; $('start').blur(); controls();
};
$('save').onclick = async () => {
  if ($('save').disabled) return; busy = 'save'; controls();
  try { await kb.upload(enc.bytes, limitS()); st = await kb.status(); if (!same()) throw new Error('The keyboard didn’t keep the script. Try again.'); say(st.saved ? 'Saved on the keyboard.' : 'Sent to the keyboard.'); } catch (e) { say(e.message, true); }
  busy = false; $('save').blur(); controls();
};
$('stop').onclick = async () => { cancelled = true; try { await kb.stop(); } catch { say('Couldn’t reach the keyboard. Press the stop key or unplug it.', true); } };
$('learnStop').onclick = () => learn(1); $('learnStart').onclick = () => learn(2);
$('connect').onclick = async () => {
  if (kb && !kb.link.demo) return detach();
  if (!navigator.hid) return say('This browser can’t talk to keyboards. Use Chrome or Edge on a computer.', true);
  try { const d = await HidLink.pick(true); if (d) await attach(new HidLink(d)); } catch (e) { say(e.message, true); }
};
$('demo').onclick = () => kb?.link.demo ? detach() : attach(new DemoLink((k, d) => d ? heldNow.add(k) : heldNow.delete(k)));
if (navigator.hid) { navigator.hid.addEventListener('disconnect', e => { if (kb?.link.dev === e.device) { kb = null; st = null; learning = 0; say('Keyboard unplugged. Any running script has stopped.'); controls(); } }); HidLink.pick(false).then(d => d && !kb && attach(new HidLink(d))).catch(() => {}); }
// Keys the script types must not edit the script if this page happens to be in front.
for (const t of ['keydown', 'keyup', 'keypress']) window.addEventListener(t, e => { if (active() && !kb.link.demo) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);

// ---------- recording
let rec = null;
$('rec').onclick = () => { rec = []; $('recLog').textContent = 'Waiting for the first key…'; $('recDlg').showModal(); $('recLog').tabIndex = -1; $('recLog').focus(); };
for (const t of ['keydown', 'keyup']) window.addEventListener(t, e => { if (!rec || e.target.id === 'spread') return; e.preventDefault(); e.stopPropagation(); if (e.repeat || !KS.byCode.has(e.code)) return; rec.push([e.timeStamp, e.code, t === 'keydown']); if (t === 'keydown') $('recLog').textContent = rec.filter(r => r[2]).map(r => KS.byCode.get(r[1])[2]).join('  '); }, true);
$('recDlg').addEventListener('cancel', e => e.preventDefault()); $('recCancel').onclick = () => { rec = null; $('recDlg').close(); };
$('recDone').onclick = () => { const s = KS.fromRecording(rec, Math.max(0, Math.min(80, +$('spread').value || 0))); rec = null; $('recDlg').close(); if (s.length) change(() => insert(s)); };

// ---------- wiring
document.querySelectorAll('[data-add]').forEach(b => b.onclick = () => add(b.dataset.add));
$('undo').onclick = () => swap(undo, redo); $('redo').onclick = () => swap(redo, undo); $('reroll').onclick = () => { seed = Math.random() * 2 ** 32 >>> 0; preview(); };
const copySel = () => { clip = copyOf(selected(true).map(i => cur.steps[i])); store.set('clip', clip); };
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
  if (view !== 'edit' || e.target.closest('input,select,dialog')) return; const c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), go = id => { e.preventDefault(); if (!$(id).disabled) $(id).click(); };
  if (c && k === 'z') go(e.shiftKey ? 'redo' : 'undo'); else if (c && k === 'y') go('redo'); else if (c && k === 'c' && sel.size) go('copy'); else if (c && k === 'x' && sel.size) go('cut'); else if (c && k === 'v') go('paste'); else if (c && k === 'd') go('dup');
  else if (c && k === 'a') { e.preventDefault(); sel = new Set(cur.steps.keys()); render(); } else if (k === 'delete') go('rm');
});
$('name').onchange = () => change(() => cur.name = $('name').value.trim() || 'Untitled');
$('minutes').onchange = () => change(() => cur.minutes = +$('minutes').value, true); $('delay').onchange = () => change(() => { cur.delay = Math.max(0, Math.min(60, Math.round(+$('delay').value) || 0)); $('delay').value = cur.delay; }, true);
for (const k of ['repeat', 'natural', 'prime']) $(k).onchange = () => change(() => cur[k] = $(k).checked, true);
$('new').onclick = () => { const s = blank('New script'); scripts.push(s); open(s); };
$('del').onclick = () => { $('delQ').textContent = `Delete “${cur.name}”?`; $('delDlg').showModal(); }; $('delNo').onclick = () => $('delDlg').close();
$('delYes').onclick = () => { $('delDlg').close(); scripts = scripts.filter(s => s !== cur); if (!scripts.length) scripts = [blank('New script')]; open(scripts[0]); };
$('export').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ format: 'keyscript', version: 1, scripts }, null, 2)], { type: 'application/json' })); a.download = 'keyscripts.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
$('import').onclick = () => { $('impText').value = ''; $('impDlg').showModal(); }; $('impNo').onclick = () => $('impDlg').close(); $('impFile').onclick = () => $('file').click();
$('copyAll').onclick = async () => { try { await navigator.clipboard.writeText(JSON.stringify({ format: 'keyscript', version: 1, scripts: [cur] })); say('Copied. In the app, click Import and paste it.'); } catch { say('Your browser blocked copying.', true); } };
$('file').onchange = async () => { const f = $('file').files[0]; $('file').value = ''; if (f) importText(await f.text()); }; $('impGo').onclick = () => importText($('impText').value);
function importText(text) {
  try {
    const o = JSON.parse(text); if (o.format !== 'keyscript' || !Array.isArray(o.scripts)) throw 0;
    const shape = s => s && ({ press: () => [s.hold, s.gap].every(Array.isArray), wait: () => Array.isArray(s.ms), loop: () => Array.isArray(s.n), chance: () => 'p' in s, down: () => 1, up: () => 1, end: () => 1 })[s.t]?.();
    const got = o.scripts.map(s => { if (!Array.isArray(s.steps) || !s.steps.every(shape)) throw 0; return { ...blank(String(s.name || 'Imported').slice(0, 60)), steps: s.steps, minutes: +s.minutes || 30, delay: +s.delay || 0, repeat: !!s.repeat, natural: !!s.natural, prime: !!s.prime, ...(Array.isArray(s.rules) && s.rules.length === 3 && s.rules.every(Number.isFinite) ? { rules: s.rules } : {}) }; });
    if (!got.length) throw 0; scripts.push(...got); open(got[0]); $('impDlg').close(); say(`Imported ${got.length} script${got.length > 1 ? 's' : ''}.`);
  } catch { $('impDlg').close(); say('That isn’t a Key Script file.', true); }
}
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => view === 'edit' ? preview() : simActive() && sim.drawHolds(), 100); });
