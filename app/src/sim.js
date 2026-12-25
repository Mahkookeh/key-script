// The Simulate view: plays a whole session at high speed with the same engine as the keyboard.
// Chosen stop and start keys, by position. pending = chosen here but not yet sent to the keyboard.
let keys = { stop: 16, start: 15, pending: false };
try { const k = JSON.parse(localStorage.getItem('keyscript.keys')); if (k && BOARD.some(b => b[5] === k.stop) && BOARD.some(b => b[5] === k.start) && k.stop !== k.start) keys = k; } catch { }
const codePos = code => { const k = KS.byCode.get(code); return k && BOARD.find(b => b[4] === k[2])?.[5]; };
const PLAY = document.body.classList.contains('play');
const sim = (() => {
  const g = id => document.getElementById(id), name = u => KS.byUsage.get(u)[2], sec = ms => ms < 1000 ? Math.round(ms) + ' ms' : (ms / 1000).toFixed(1) + ' s';
  const clock = ms => { const s = Math.floor(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  let run = null, holds = [], t = 0, prev = 0, playing = false, speed = 60, raf = 0, last = 0, key = 0, limit = 0, stopped = false, caps = [];
  const NS = 'http://www.w3.org/2000/svg', el = (n, a, parent, text) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (text != null) e.textContent = text; parent.append(e); return e; };

  function drawBoard(svg, click) { return BOARD.map(([x, y, w, cap, full, pos]) => { const U = 40, k = el('g', {}, svg); el('rect', { x: x * U + 2, y: y * U + 2, width: w * U - 4, height: U - 4, rx: 5 }, k); const text = el('text', { x: (x + w / 2) * U, y: y * U + 25 }, k, cap); if (click) k.onclick = () => click(pos); return { el: k, text, cap, pos, usage: KS.KEYS.find(z => z[2] === full)?.[1] }; }); }
  caps = drawBoard(g('board'), pos => { if (pos === keys.stop) stopNow(); if (pos === keys.start) startKey(); });
  function setStop() { for (const c of caps) { c.stop = c.pos === keys.stop; c.el.classList.toggle('stop', c.stop); const go = c.pos === keys.start; c.el.classList.toggle('start', go); c.text.textContent = c.stop ? 'STOP' : go ? 'START' : c.cap; } hint(); }
  const posLabel = p => BOARD.find(b => b[5] === p)[4];
  function hint() { if (t === 0 && !playing) g('simMsg').textContent = `Press ${posLabel(keys.start)} to start and ${posLabel(keys.stop)} to stop, or click them on the keyboard above.`; }
  for (const s of [1, 10, 60, 300]) { const b = document.createElement('button'); b.textContent = s + '×'; b.onclick = () => { speed = s; marks(); }; b.dataset.s = s; g('speeds').append(b); }
  const marks = () => { for (const b of g('speeds').children) { b.classList.toggle('on', +b.dataset.s === speed); b.setAttribute('aria-pressed', +b.dataset.s === speed); } };

  // Turn key events into holds. "cut" = ended by the time limit or stop key, not by the script.
  function toHolds(r) {
    const on = {}, out = [], lastUp = {};
    for (const [at, k, d] of r.events) if (d) on[k] = at; else { out.push({ k, a: on[k], b: at, lift: k in lastUp ? on[k] - lastUp[k] : null, cut: at === r.elapsed && r.reason !== 1 }); lastUp[k] = at; delete on[k]; }
    return out.sort((x, y) => x.a - y.a);
  }
  function load(stopAt) { run = KS.simulate(enc.bytes, limit, seed, stopAt); holds = toHolds(run); }
  function reset() {
    playing = false; cancelAnimationFrame(raf); t = prev = 0; stopped = false;
    const ok = enc && !enc.tooBig; g('simBad').hidden = ok; g('simBody').hidden = !ok; if (!ok) return;
    setStop(); limit = Math.round(cur.minutes * 60) * 1000; load(); g('simMsg').className = 'muted'; hint(); g('manyOut').textContent = 'Checks the same limits over 100 different random sessions.';
    const used = [...new Set(run.events.map(e => e[1]))]; if (!used.includes(key)) key = used[0];
    g('simKey').replaceChildren(...used.map(u => new Option(name(u), u, false, u === key)));
    for (const c of caps) c.el.classList.toggle('used', used.includes(c.usage));
    g('scrub').max = run.elapsed; setRules(); marks(); drawHolds(); paint();
  }
  function setRules() { // your own limits if you've set them, otherwise the script's range
    let r = cur.rules; const s = cur.steps.find(s => s.t === 'press' && KS.byCode.get(s.key)[1] === key);
    if (!r) { const [a, b] = s ? s.hold : [0, 1000]; r = [a, a + (b - a) * .6, b].map(x => +(x / 1000).toPrecision(3)); }
    r.forEach((v, i) => g('r' + i).value = v);
  }
  const rules = () => [0, 1, 2].map(i => (+g('r' + i).value || 0) * 1000);
  function paint() {
    const inFrame = x => x > prev && x <= t, held = new Set(), up = new Set(), tapped = new Set();
    for (const h of holds) { if (h.a > t) break; if (h.b > t) held.add(h.k); if (inFrame(h.b)) up.add(h.k); if (inFrame(h.a)) tapped.add(h.k); }
    // Show quick taps and lifts for one frame even when they fall between frames.
    for (const c of caps) if (c.usage && !c.stop) c.el.classList.toggle('on', held.has(c.usage) ? !(up.has(c.usage) && playing) : playing && tapped.has(c.usage));
    const mine = holds.filter(h => h.k === key && h.a <= t), done = mine.filter(h => h.b <= t && !h.cut), len = done.map(h => h.b - h.a), avg = v => v.length ? sec(v.reduce((a, b) => a + b, 0) / v.length) : '–', lifts = mine.map(h => h.lift).filter(x => x != null);
    const down = mine.reduce((a, h) => a + Math.min(h.b, t) - h.a, 0), now = held.has(key) ? sec(t - mine[mine.length - 1].a) : 'Up';
    g('figs').innerHTML = [[holds.filter(h => h.a <= t).length.toLocaleString(), 'presses, all keys'], [done.length.toLocaleString(), 'full holds'], [now, 'held right now'], [avg(len), 'average hold'], [len.length ? sec(Math.min(...len)) : '–', 'shortest'], [len.length ? sec(Math.max(...len)) : '–', 'longest'], [avg(lifts), 'average time up'], [t ? Math.round(down / t * 100) + '%' : '–', 'of the time held']].map(([a, b]) => `<div><b>${a}</b><span>${b}</span></div>`).join('');
    const [lo, mid, hi] = rules(), n = f => len.filter(f).length, pct = x => len.length ? ` (${Math.round(x / len.length * 100)}%)` : '';
    const out = (i, x, cls, p) => { g('o' + i).textContent = x ? x.toLocaleString() + (p ? pct(x) : ' holds') : 'none'; g('o' + i).className = len.length ? cls : ''; };
    const a = n(x => x < lo), b = n(x => x > mid), c = n(x => x > hi); out(0, a, a ? 'over' : 'good'); out(1, b, '', 1); out(2, c, c ? 'over' : 'good');
    g('scrub').value = t; g('clock').textContent = `${clock(t)} / ${clock(limit)}`; g('play').textContent = playing ? 'Pause' : t >= run.elapsed ? 'Start again' : t > 0 ? 'Resume' : 'Start'; g('simStop').disabled = g('skip').disabled = t >= run.elapsed;
    g('head')?.setAttribute('width', g('holds')._x ? g('holds')._x(t) : 0); prev = t;
  }
  function drawHolds() {
    const s = g('holds'), W = s.clientWidth, H = 150, L = 40; if (!W || !run) return; s.replaceChildren(); s.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const mine = holds.filter(h => h.k === key), top = Math.max(1, ...mine.map(h => h.b - h.a)) * 1.12, x = ms => L + ms / limit * (W - L - 8), y = ms => 124 - ms / top * 118; s._x = x;
    const cp = el('clipPath', { id: 'seen' }, s); el('rect', { id: 'head', x: 0, y: 0, width: x(t), height: H }, cp);
    for (let i = 0; i < 3; i++) { const v = top * i / 2.24; el('line', { x1: L, x2: W - 8, y1: y(v), y2: y(v), stroke: '#2a2a33' }, s); el('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end' }, s, i ? (top > 3000 ? (v / 1000).toFixed(0) + ' s' : (v / 1000).toFixed(2)) : '0'); }
    for (let i = 0; i <= 6; i++) el('text', { x: x(limit * i / 6), y: 144, 'text-anchor': i === 6 ? 'end' : i ? 'middle' : 'start' }, s, clock(limit * i / 6));
    const bars = c => { const G = el('g', c, s); for (const h of mine) { const w = x(h.b) - x(h.a); el('rect', { x: x(h.a), y: y(h.b - h.a), width: Math.max(1, w - (w > 4 ? 1.5 : 0)), height: 124 - y(h.b - h.a), fill: h.cut ? '#ff8a8a' : '#00b4ff' }, G); } };
    bars({ opacity: .16 }); bars({ 'clip-path': 'url(#seen)' });
  }
  function frame(now) { if (!playing) return; t = Math.min(run.elapsed, t + Math.min(100, now - last) * speed); last = now; if (t >= run.elapsed) finish(); else { paint(); raf = requestAnimationFrame(frame); } }
  function finish() { t = run.elapsed; playing = false; cancelAnimationFrame(raf); paint(); if (!stopped) { const c = holds.filter(h => h.cut); g('simMsg').textContent = (run.reason === 1 ? 'The script finished.' : 'Time’s up. Every key was released.') + (c.length ? ` The last hold was cut to ${sec(c[c.length - 1].b - c[c.length - 1].a)} by the time limit, so it isn’t counted below.` : ''); } }
  function stopNow() {
    if (!run || t >= run.elapsed) return; stopped = true; t = Math.max(1, Math.floor(t)); load(t); playing = false; cancelAnimationFrame(raf); g('scrub').max = run.elapsed; drawHolds(); paint();
    const c = holds.filter(h => h.cut); g('simMsg').className = 'stopped'; g('simMsg').textContent = `Stop key pressed at ${clock(t)}. ` + (c.length ? `${c.map(h => name(h.k)).join(' and ')} released at once, after ${sec(c[0].b - c[0].a)}.` : 'No keys were down.');
  }
  function play() { if (playing) { playing = false; paint(); return; } if (t >= run.elapsed) reset(); playing = true; last = performance.now(); g('simMsg').textContent = ''; raf = requestAnimationFrame(frame); paint(); }
  // Like the real start key: always a fresh random run, and ignored while one is running.
  function startKey() { if (playing || !run) return; if (t > 0 && t < run.elapsed) return play(); seed = Math.random() * 2 ** 32 >>> 0; reset(); play(); }
  g('play').onclick = play; g('simStop').onclick = stopNow; g('skip').onclick = finish; g('again').onclick = () => { seed = Math.random() * 2 ** 32 >>> 0; const was = playing; reset(); if (was) play(); };
  g('scrub').oninput = () => { t = prev = +g('scrub').value; paint(); };
  g('simKey').onchange = () => { key = +g('simKey').value; setRules(); drawHolds(); paint(); };
  for (const i of [0, 1, 2]) g('r' + i).onchange = () => { cur.rules = rules().map(x => x / 1000); save(); paint(); };
  g('many').onclick = () => {
    const len = [], counts = []; for (let i = 0; i < 100; i++) { const r = KS.simulate(enc.bytes, limit, Math.random() * 2 ** 32 >>> 0), h = toHolds(r).filter(h => h.k === key && !h.cut); counts.push(h.length); for (const x of h) len.push(x.b - x.a); }
    if (!len.length) return g('manyOut').textContent = 'No full holds in these sessions.'; const [lo, mid, hi] = rules(), n = f => len.filter(f).length, S = v => v.reduce((a, b) => Math.min(a, b)), M = v => v.reduce((a, b) => Math.max(a, b)), no = x => x ? x.toLocaleString() : 'None';
    g('manyOut').textContent = `${len.length.toLocaleString()} holds, ${S(counts).toLocaleString()}–${M(counts).toLocaleString()} per session. Shortest ${sec(S(len))}, longest ${sec(M(len))}. ${no(n(x => x < lo))} under ${lo / 1000} s, ${no(n(x => x > hi)).toLowerCase()} over ${hi / 1000} s, ${Math.round(n(x => x > mid) / len.length * 100)}% over ${mid / 1000} s.`;
  };
  addEventListener('keydown', e => { if (view !== 'sim' || e.repeat || document.querySelector('dialog[open]') || e.target.closest('input,select,textarea') && !e.target.matches('[type=range],[type=checkbox]')) return; const p = codePos(e.code); if (p === keys.stop) { e.preventDefault(); stopNow(); } if (p === keys.start) { e.preventDefault(); startKey(); } });
  return { reset, drawHolds, drawBoard, setStop, pause() { playing = false; } };
})();
function show(v) { view = v; $('editView').hidden = v !== 'edit'; $('simView').hidden = v !== 'sim'; for (const [b, x] of [['tabEdit', 'edit'], ['tabSim', 'sim']]) { $(b).classList.toggle('on', v === x); $(b).setAttribute('aria-pressed', v === x); } }
document.getElementById('tabEdit').onclick = () => { sim.pause(); show('edit'); refresh(); }; document.getElementById('tabSim').onclick = () => { show('sim'); refresh(); };
