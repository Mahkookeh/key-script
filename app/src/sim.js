// Try it: plays a whole session at high speed with the same engine as the keyboard.
const sim = (() => {
  const g = id => document.getElementById(id), name = u => KS.byUsage.get(u)[2], sec = ms => ms < 1000 ? Math.round(ms) + ' ms' : (ms / 1000).toFixed(1) + ' s';
  const clock = ms => { const s = Math.floor(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  let run = null, holds = [], t = 0, prev = 0, playing = false, speed = 60, raf = 0, last = 0, key = 0, limit = 0, stopped = false, caps = [];
  const NS = 'http://www.w3.org/2000/svg', el = (n, a, parent, text) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (text != null) e.textContent = text; parent.append(e); return e; };

  const redraw = () => { caps = drawBoard(g('board'), board.keys, pos => { if (pos === keys.stop) stopNow(); if (pos === startOf(cur)) startKey(); }); }; redraw();
  function setStop() { for (const c of caps) { c.stop = c.pos === keys.stop; c.el.classList.toggle('stop', c.stop); const go = c.pos === startOf(cur); c.el.classList.toggle('start', go); c.text.textContent = c.stop ? 'STOP' : go ? 'START' : c.cap; c.text.setAttribute('font-size', Math.min(13, c.room / Math.max(1, c.text.textContent.length) * (c.stop || go ? 1.4 : 1.55)).toFixed(1)); } hint(); }
  const posLabel = posName;
  function hint() { if (t === 0 && !playing) g('simMsg').textContent = keys.stop == null ? 'Click Start, then Stop. This keyboard has no stop key yet. Choose one under My keyboard.' : `Press ${startOf(cur) == null ? 'the Start button' : posLabel(startOf(cur))} to start and ${posLabel(keys.stop)} to stop, or click the colored keys on the keyboard above.`; }
  for (const s of [1, 10, 60, 300]) { const b = document.createElement('button'); b.textContent = s + '×'; b.onclick = () => { speed = s; marks(); }; b.dataset.s = s; g('speeds').append(b); }
  const marks = () => { for (const b of g('speeds').children) { b.classList.toggle('on', +b.dataset.s === speed); b.setAttribute('aria-pressed', +b.dataset.s === speed); } };

  // ---------- Your own keyboard, pressed for real
  // Mirrors the firmware: you and the script share one keyboard, so letting go of a key the script holds releases it too.
  const mine = new Map(), seenMine = new Set(), broken = new Set(), MODS = u => u >= 0xE0 && u <= 0xE7, short = u => u === 0xE6 ? 'AltGr' : name(u), ORDER = u => MODS(u) ? 0 : 1;
  let scriptDown = new Set(), layout = null, ctrlAt = -1, paper = '';
  navigator.keyboard?.getLayoutMap?.().then(m => layout = m, () => {});
  const seen = () => [...new Set([...[...scriptDown].filter(u => !broken.has(u)), ...seenMine])].sort((a, b) => ORDER(a) - ORDER(b));
  const combo = u => MODS(u) ? short(u) : [...seen().filter(x => MODS(x) && x !== u), u].map(short).join(' + ');
  function log(cls, text) { const li = document.createElement('li'); li.className = cls; const b = document.createElement('b'), s = document.createElement('span'), w = document.createElement('time'); b.textContent = { y: 'You', s: 'Script', n: 'Page' }[cls]; s.textContent = text; w.textContent = t > 0 ? clock(t) : ''; li.append(b, s, w); g('log').prepend(li); g('log').scrollTop = 0; while (g('log').children.length > 40) g('log').lastChild.remove(); }
  function type(u, ch, own) { // a rough page of text; combinations with Ctrl, Alt, AltGr or Win are only named in the list
    const m = seen().filter(MODS), shift = m.some(x => x === 0xE1 || x === 0xE5), other = m.some(x => x !== 0xE1 && x !== 0xE5 && !(own && seenMine.has(x) && !scriptDown.has(x) && x === 0xE6));
    if (other || MODS(u)) return; if (u === 0x2A) paper = [...paper].slice(0, -1).join(''); else if (u === 0x28 || u === 0x58) paper += '\n'; else if (u === 0x2C) paper += ' '; else if (u === 0x2B) paper += '\t';
    else if (ch && [...ch].length === 1) paper += shift && /\p{L}/u.test(ch) ? ch.toUpperCase() : own || !shift || /\p{L}/u.test(ch) ? ch : ''; else return;
    paper = paper.slice(-2000); g('paper').textContent = paper; g('paper').scrollTop = 1e6;
  }
  const scriptChar = u => { const k = KS.byUsage.get(u); return layout?.get(k[0]) || (k[2].length === 1 ? k[2].toLowerCase() : /^Num .$/.test(k[2]) ? k[2][4] : ''); };
  function light() {
    const me = new Set([...mine.values()].map(m => m.u)); for (const c of caps) c.el.classList.toggle('me', c.usage != null && me.has(c.usage));
    for (const c of caps) c.el.classList.toggle('cut', c.usage != null && broken.has(c.usage) && scriptDown.has(c.usage));
    now(); const s = seen(); g('sees').textContent = 'Your computer sees: ' + (s.length ? s.map(short).join(' + ') : 'no keys');
  }
  function releaseMine() { mine.clear(); seenMine.clear(); light(); }
  function clearAll() { seenMine.clear(); scriptDown = new Set(); broken.clear(); light(); } // what the firmware does when it stops
  function listening() { const on = document.hasFocus(); g('listen').className = on ? '' : 'off'; g('listen').textContent = on ? 'Listening to your keyboard. Press any key to see what it does.' : 'Click here, then press keys on your keyboard.'; }
  // One plain sentence about what the script is doing right now.
  function now() {
    const box = g('nowBox'), up = [...broken].filter(u => scriptDown.has(u)), held = [...scriptDown].filter(u => !broken.has(u)), next = u => holds.find(h => h.a > t && (u == null || h.k === u)), wait = h => sec(Math.max(0, h.a - t)); box.className = ''; let s;
    if (!running()) s = t > 0 ? 'The script has stopped. Only your own keys do anything now.' : 'The script isn’t running yet. Only your own keys do anything now.';
    else if (speed > 10) s = `The script is running ${speed} times faster than real life.`;
    else if (up.length) { const u = up[0], h = next(u); box.className = 'cut'; s = `${short(u)} is up because you let go of it. ` + (h ? `The script presses it again in ${wait(h)}.` : 'The script won’t press it again this session.'); }
    else if (held.length) s = 'The script is holding ' + held.map(u => `${short(u)} (${sec(t - holds.findLast(h => h.k === u && h.a <= t).a)} so far)`).join(' and ') + '.';
    else { const h = next(); s = h ? `The script is between presses. It presses ${short(h.k)} in ${wait(h)}.` : 'The script has nothing left to press.'; }
    if (running() && !playing) s = 'Paused. ' + s; if (box.textContent !== s) box.textContent = s;
  }
  const typingIn = e => e.target.closest?.('textarea,select,input:not([type=range]):not([type=checkbox])');
  addEventListener('keydown', e => {
    if (!simActive() || !run || document.querySelector('dialog[open]') || typingIn(e)) return;
    const onButton = e.target.closest?.('button,summary,a,input'), browserKey = e.key === 'Tab' || e.metaKey || e.ctrlKey && !e.getModifierState('AltGraph') && !/^Control/.test(e.code); // keep the page usable by keyboard
    if (!browserKey && !(onButton && ['Enter', 'Space'].includes(e.code))) e.preventDefault(); if (e.repeat || mine.has(e.code)) return;
    // Windows sends a made-up Left Ctrl just before AltGr.
    if (e.code === 'ControlLeft') ctrlAt = e.timeStamp; if (e.code === 'AltRight' && mine.has('ControlLeft') && e.timeStamp - ctrlAt < 5) { mine.delete('ControlLeft'); seenMine.delete(0xE0); if (/^You pressed Left Ctrl\.$/.test(g('log').firstChild?.children[1].textContent)) g('log').firstChild.remove(); }
    const k = KS.byCode.get(e.code), p = codePos(e.code); if (!k) { log('y', `You pressed ${e.key || 'a key'}. This page can’t show that key.`); return; }
    mine.set(e.code, { u: k[1], at: performance.now(), special: p != null && (p === keys.stop || p === startOf(cur)) });
    if (p != null && p === keys.stop) { log('y', running() ? 'You pressed the stop key. Everything stops and every key is released.' : 'You pressed the stop key. Nothing is running, so nothing happens.'); stopNow(); light(); return; }
    if (p != null && p === startOf(cur)) { log('y', playing ? 'You pressed the start key. The script is already running, so nothing happens.' : 'You pressed the start key. The script runs in real time.'); if (!playing) { speed = 1; marks(); startKey(); } light(); return; }
    const shared = scriptDown.has(k[1]) && !broken.has(k[1]); broken.delete(k[1]); seenMine.add(k[1]);
    log('y', `You pressed ${combo(k[1])}.` + (shared ? ' The script is already holding it. When you let go, it’s released for the script too.' : p == null ? ' It isn’t on this drawing, so nothing lights up.' : '')); type(k[1], e.key, true); light();
  });
  addEventListener('keyup', e => {
    if (e.code === 'PrintScreen' && simActive() && run && !mine.has(e.code) && !document.querySelector('dialog[open]')) log('y', 'You pressed Print Screen.'); // Windows only reports letting go
    const m = mine.get(e.code); if (!m) return; mine.delete(e.code); if (!m.special) { const s = (performance.now() - m.at) / 1000, both = scriptDown.has(m.u) && !broken.has(m.u); seenMine.delete(m.u); if (both) broken.add(m.u); if (both || s >= 1) log('y', both ? `You let go of ${short(m.u)}. The script was holding it too, so it’s up for both of you until the script presses it again.` : `You let go of ${short(m.u)} after ${s.toFixed(1)} s.`); } light();
  });
  addEventListener('blur', () => { if (simActive() && run && mine.size) log('n', 'Something else took over, such as a Windows shortcut. Click this page to keep testing.'); releaseMine(); listening(); }); addEventListener('focus', listening); g('listen').onclick = () => { window.focus(); listening(); };
  // After a mouse click, don't leave a button focused: Space and Enter should reach the pretend keyboard.
  g('simView').addEventListener('click', e => { if (e.detail > 0) e.target.closest('button')?.blur(); listening(); });
  g('liveClear').onclick = () => { paper = ''; g('paper').textContent = ''; g('log').replaceChildren(); };
  const running = () => playing || t > 0 && run && t < run.elapsed;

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
    g('scrub').max = run.elapsed; setRules(); marks(); broken.clear(); listening(); drawHolds(); paint();
  }
  function setRules() { // your own limits if you've set them, otherwise the script's range
    let r = cur.rules; const s = cur.steps.find(s => s.t === 'press' && KS.byCode.get(s.key)[1] === key);
    if (!r) { const [a, b] = s ? s.hold : [0, 1000]; r = [a, a + (b - a) * .6, b].map(x => +(x / 1000).toPrecision(3)); }
    r.forEach((v, i) => g('r' + i).value = v);
  }
  const rules = () => [0, 1, 2].map(i => (+g('r' + i).value || 0) * 1000);
  function paint() {
    const idle = t === 0 && !playing; if (idle) prev = -1; // nothing is pressed until the script starts
    const inFrame = x => !idle && x > prev && x <= t, held = new Set(), up = new Set(), tapped = new Set();
    for (const h of holds) { if (idle || h.a > t) break; if (h.b > t) held.add(h.k); if (inFrame(h.b)) up.add(h.k); if (inFrame(h.a)) tapped.add(h.k); }
    const slow = speed <= 10; // at high speed the list would be a blur
    for (const h of holds) { if (h.a > t) break; if (!playing && !inFrame(h.b)) continue; if (inFrame(h.a)) { broken.delete(h.k); scriptDown.add(h.k); if (slow) { log('s', `The script pressed ${combo(h.k)}.`); type(h.k, scriptChar(h.k)); } } if (inFrame(h.b)) { const early = broken.has(h.k), yours = seenMine.has(h.k); broken.delete(h.k); scriptDown.delete(h.k); seenMine.delete(h.k); if (slow && !h.cut && (early || yours || h.b - h.a >= 1000)) log('s', early ? `The script finished its turn with ${short(h.k)}. It was already up because you let go of it.` : `The script let go of ${short(h.k)} after ${sec(h.b - h.a)}.` + (yours ? ' You’re still pressing it, but your computer sees it as released.' : '')); } }
    scriptDown = held; light();
    // Show quick taps and lifts for one frame even when they fall between frames.
    for (const c of caps) if (c.usage && !c.stop) c.el.classList.toggle('on', held.has(c.usage) ? !broken.has(c.usage) && !(up.has(c.usage) && playing) : playing && tapped.has(c.usage));
    const its = holds.filter(h => h.k === key && h.a <= t), done = its.filter(h => h.b <= t && !h.cut), len = done.map(h => h.b - h.a), avg = v => v.length ? sec(v.reduce((a, b) => a + b, 0) / v.length) : '–', lifts = its.map(h => h.lift).filter(x => x != null);
    const down = its.reduce((a, h) => a + Math.min(h.b, t) - h.a, 0), heldNow = held.has(key) && !broken.has(key) ? sec(t - its[its.length - 1].a) : 'Up';
    g('figs').innerHTML = [[holds.filter(h => h.a <= t).length.toLocaleString(), 'presses, all keys'], [done.length.toLocaleString(), 'full holds'], [heldNow, 'held right now'], [avg(len), 'average hold'], [len.length ? sec(Math.min(...len)) : '–', 'shortest'], [len.length ? sec(Math.max(...len)) : '–', 'longest'], [avg(lifts), 'average time up'], [t ? Math.round(down / t * 100) + '%' : '–', 'of the time held']].map(([a, b]) => `<div><b>${a}</b><span>${b}</span></div>`).join('');
    const [lo, mid, hi] = rules(), n = f => len.filter(f).length, pct = x => len.length ? ` (${Math.round(x / len.length * 100)}%)` : '';
    const out = (i, x, cls, p) => { g('o' + i).textContent = x ? x.toLocaleString() + (p ? pct(x) : ' holds') : 'none'; g('o' + i).className = len.length ? cls : ''; };
    const a = n(x => x < lo), b = n(x => x > mid), c = n(x => x > hi); out(0, a, a ? 'over' : 'good'); out(1, b, '', 1); out(2, c, c ? 'over' : 'good');
    g('scrub').value = t; g('clock').textContent = `${clock(t)} / ${clock(limit)}`; g('play').textContent = playing ? 'Pause' : t >= run.elapsed ? 'Start again' : t > 0 ? 'Resume' : 'Start'; g('simStop').disabled = !running(); g('skip').disabled = t >= run.elapsed;
    g('head')?.setAttribute('width', g('holds')._x ? g('holds')._x(t) : 0); prev = idle ? -1 : t;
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
  function frame(now) { if (!playing) return; t = Math.min(run.elapsed, t + Math.max(0, Math.min(100, now - last)) * speed); last = Math.max(last, now); if (t >= run.elapsed) finish(); else { paint(); raf = requestAnimationFrame(frame); } }
  function finish() { t = run.elapsed; playing = false; cancelAnimationFrame(raf); paint(); if (run.reason !== 1) clearAll(); if (!stopped) { const c = holds.filter(h => h.cut); g('simMsg').textContent = (run.reason === 1 ? 'The script finished.' : 'Time’s up. Every key was released.') + (c.length ? ` The last hold was cut to ${sec(c[c.length - 1].b - c[c.length - 1].a)} by the time limit, so it isn’t counted below.` : ''); } }
  function stopNow() {
    if (!run || !running()) return; stopped = true; t = Math.max(1, Math.floor(t)); load(t); playing = false; cancelAnimationFrame(raf); g('scrub').max = run.elapsed; drawHolds(); paint(); clearAll();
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
  return { reset, drawHolds, setStop, redraw() { redraw(); if (run) reset(); }, get ran() { return stopped; }, pause() { playing = false; releaseMine(); } };
})();
