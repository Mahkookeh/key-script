// My keyboard: the scripts on it, and a live check of what it really types.
const mykb = (() => {
  const g = id => document.getElementById(id), on = () => view === 'kb' && !document.querySelector('dialog[open]'), nice = u => u === 0xE6 ? 'AltGr' : KS.byUsage.get(u)[2], secs = ms => ms < 1000 ? Math.round(ms) + ' ms' : (ms / 1000).toFixed(1) + ' s';
  let caps = [], down = new Map(), tested = new Set(), sig = '', odd = '';

  // ---------- drawing
  function redraw() { caps = drawBoard(g('kbBoard'), board.keys); down.clear(); paint(); }
  function paint() {
    const held = new Set([...down.values()].map(d => d.u)), starts = new Map((lib || []).map(s => [s.pos, s]));
    for (const c of caps) { const s = c.pos === stopPos(), a = starts.has(c.pos); c.el.classList.toggle('dn', held.has(c.usage)); c.el.classList.toggle('ok', !s && !a && tested.has(c.usage)); c.el.classList.toggle('sk', s); c.el.classList.toggle('ak', a); }
    g('held').textContent = held.size ? 'Down now: ' + [...held].map(nice).join(' + ') : ''; g('oddKey').textContent = odd; g('oddKey').hidden = !odd;
  }
  function row(u) { const s = H('span', { text: 'down…' }), li = H('li', {}, H('b', { text: nice(u) }), s); g('keyLog').prepend(li); while (g('keyLog').children.length > 80) g('keyLog').lastChild.remove(); return { li, s }; }

  // ---------- sounds: a short note per key, higher to the right and further up
  let audio, voices = new Map(), snd = readStore('sound', { on: true, vol: 40 });
  function beep(code, u) {
    if (!snd.on || !+snd.vol) return; try { audio ||= new AudioContext(); if (audio.state === 'suspended') audio.resume(); } catch { return; }
    const k = board.keys.find(k => k.u === u), scale = [0, 2, 4, 7, 9], i = k ? Math.max(0, Math.round(k.x * .7 + (5 - Math.min(5, k.y)) * 2)) : 8, t = audio.currentTime, o = audio.createOscillator(), a = audio.createGain();
    o.type = 'triangle'; o.frequency.value = 196 * 2 ** ((Math.floor(i / 5) * 12 + scale[i % 5]) / 12); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(snd.vol / 100 * .5, t + .008); a.gain.exponentialRampToValueAtTime(.0008, t + .9); o.connect(a).connect(audio.destination); o.start(t); o.stop(t + .95); voices.set(code, a);
  }
  function hush(code) { const a = voices.get(code); if (!a) return; voices.delete(code); const t = audio.currentTime; a.gain.cancelScheduledValues(t); a.gain.setTargetAtTime(0, t, .04); }
  g('sndOn').checked = snd.on; g('sndVol').value = snd.vol; g('sndOn').onchange = g('sndVol').oninput = () => { snd = { on: g('sndOn').checked, vol: +g('sndVol').value }; writeStore('sound', snd); };

  // ---------- what the computer receives
  const events = []; // finished presses, newest last: { u, a, b } in ms. b is null if we lost track.
  let ctrlAt = -1, ctrlSeen = false;
  function release(code, lostIt) { const d = down.get(code); if (!d) return; down.delete(code); d.p.b = lostIt ? null : performance.now(); d.p.done = true; d.s.textContent = lostIt ? 'lost sight of it' : 'held ' + secs(d.p.b - d.p.a); hush(code); }
  function pushed(code, u) { const p = { u, a: performance.now() }, r = row(u); events.push(p); if (events.length > 4000) events.splice(0, 1000); down.set(code, { u, p, ...r }); tested.add(u); beep(code, u); }
  addEventListener('keydown', e => {
    if (!on()) return; const ctl = e.target.closest?.('button,input,summary'), k = KS.byCode.get(e.code), run = active();
    if (!(e.code === 'Tab' && !run) && !(ctl && !run && ['Enter', 'Space'].includes(e.code)) && !(e.ctrlKey && !e.getModifierState('AltGraph') && !/^Control/.test(e.code))) e.preventDefault();
    if (e.repeat || !k || down.has(e.code)) return;
    // Windows sends a made-up Left Ctrl just before AltGr on layouts such as Spanish.
    if (e.code === 'ControlLeft') ctrlAt = e.timeStamp; if (e.code === 'AltRight' && down.has('ControlLeft') && e.timeStamp - ctrlAt < 5) { const c = down.get('ControlLeft'); c.li.remove(); events.splice(events.indexOf(c.p), 1); down.delete('ControlLeft'); hush('ControlLeft'); if (!ctrlSeen) tested.delete(0xE0); }
    if (e.code !== 'ControlLeft') ctrlSeen = tested.has(0xE0);
    pushed(e.code, k[1]); const p = codePos(e.code), s = lib?.find(x => x.pos === p); odd = '';
    if (kb && p != null && (p === st.stop || s)) odd = `Your computer received ${posName(p)}. Your keyboard should keep that key to itself, because it ${s ? `starts “${slotName(s)}”` : 'is the stop key'}. Did you press it on a different keyboard?`;
    paint();
  }, true);
  addEventListener('keyup', e => { if (view !== 'kb') return; if (e.code === 'PrintScreen' && on() && !down.has(e.code)) pushed(e.code, 0x46); release(e.code); paint(); }, true); // Windows only reports Print Screen when it's let go
  addEventListener('blur', () => { if (view !== 'kb') return; for (const c of [...down.keys()]) release(c, true); paint(); });
  g('clear').onclick = () => { tested.clear(); odd = ''; runs.clear(); g('keyLog').replaceChildren(); sig = ''; tick(); paint(); };
  g('kbView').addEventListener('click', e => { if (e.detail > 0) e.target.closest('button,input[type=checkbox]')?.blur(); });

  // ---------- the check: compare what arrived with the script on the keyboard
  const runs = new Map(), id = s => s.pos + ':' + s.limit + ':' + KS.crc16(s.bytes), SLACK = 40; // ms of slack for USB and the browser
  let now = null, was = { state: 0 };
  const plan = s => { const { steps } = KS.decode(s.bytes), ps = steps.filter(x => x.t === 'press'), us = c => KS.byCode.get(c)[1]; return { keys: [...pressedBy({ steps })], holds: ps.map(p => [us(p.key), p.hold]), gaps: ps.map(p => [us(p.key), p.gap]), simple: steps.every(x => ['press', 'loop', 'end'].includes(x.t)) }; };
  // Looks at the finished presses since the run began. Ones the stop key or time limit cut short aren't timed.
  function judge(r) {
    const end = r.end ?? performance.now() - 700, mine = events.filter(p => p.a >= r.t0 - 60 && p.a <= (r.end ?? 1e15) && r.plan.keys.includes(p.u)); r.seen = new Set(mine.map(p => p.u)); r.count = 0; r.bad = [];
    const fit = (list, u, ms) => list.some(([k, t]) => k === u && ms >= t[0] - SLACK && ms <= t[1] + SLACK), has = (list, u) => list.some(([k]) => k === u);
    mine.forEach((p, i) => {
      const next = mine[i + 1]; if (!p.done || p.b == null || p.b > end - 40) return;
      if (has(r.plan.holds, p.u)) { r.count++; if (!fit(r.plan.holds, p.u, p.b - p.a)) r.bad.push(`${nice(p.u)} was held for ${secs(p.b - p.a)}`); }
      if (r.plan.simple && next && next.a < end - 40) { r.count++; if (!fit(r.plan.gaps, p.u, next.a - p.b)) r.bad.push(`there were ${secs(next.a - p.b)} between ${nice(p.u)} and ${nice(next.u)}`); }
    });
  }
  function follow() {
    const go = active(), t = performance.now(), fresh = go && (was.state < 2 || st.slot !== was.slot || st.elapsed < was.elapsed);
    if (now && (!go || fresh)) { now.end = go ? t - st.elapsed : now.t0 + st.elapsed; now.how = go ? 7 : st.reason; if (now.how === 3 && view === 'kb') now.stopped = true; judge(now); now = null; }
    if (fresh && lib?.[st.slot] && view === 'kb') { const s = lib[st.slot], old = runs.get(id(s)); now = { t0: t - st.elapsed, plan: plan(s), started: true, stopped: old?.stopped }; runs.set(id(s), now); }
    was = { state: st?.state || 0, slot: st?.slot, elapsed: st?.elapsed || 0 }; if (now) judge(now);
  }

  // ---------- the list
  const chip = (state, text) => H('span', { cls: 'chip ' + state, text: (state === 'yes' ? '✓ ' : state === 'no' ? '✗ ' : '') + text });
  function verdict(r) { // one sentence about the latest run
    if (!r) return ''; const names = r.plan.keys.map(nice), missing = r.plan.keys.filter(u => !r.seen.has(u)).map(nice);
    if (r.bad.length) return `Not as planned: ${r.bad[r.bad.length - 1]}. ${r.bad.length > 1 ? `(${r.bad.length} like this.) ` : ''}Another keyboard or a busy computer can cause this.`;
    return (missing.length === names.length ? 'Waiting for its keys…' : missing.length ? `Received so far: ${r.plan.keys.filter(u => r.seen.has(u)).map(nice).join(', ')}. Still to come: ${missing.join(', ')}.` : `Received ${names.join(', ')}.`) + (r.count ? ` Checked ${r.count} times, all within the script’s range.` : '') + (r.end ? ' ' + REASON[r.how] : '');
  }
  const passed = r => r && r.started && r.stopped && r.count > 0 && !r.bad.length && r.plan.keys.every(u => r.seen.has(u));
  function item(s, i) {
    const r = runs.get(id(s)), live = active() && st.slot === i, script = slotScript(s), own = ownerOf(s), busyNow = active() || busy;
    return H('li', { cls: live ? 'live' : '' }, H('kbd', { cls: 'amber', text: posName(s.pos) }), H('div', { cls: 'about' }, H('b', { text: slotName(s) }), H('span', { cls: 'muted', text: words.brief(script) }), live && H('span', { cls: 'runline', text: `Running: ${mmss(st.elapsed)} of ${mmss(st.limit)}, ${st.presses.toLocaleString()} presses` }),
      H('div', { cls: 'chips' }, chip(r?.started ? 'yes' : '', 'Starts'), chip(r && r.plan.keys.every(u => r.seen.has(u)) ? 'yes' : '', 'Right keys'), chip(r?.bad.length ? 'no' : r?.count ? 'yes' : '', 'Right times'), chip(r?.stopped ? 'yes' : '', 'Stops')), r && H('span', { cls: r.bad.length ? 'warnt' : 'muted', text: verdict(r) }),
      H('details', { open: opened.has(id(s)), ontoggle: e => e.target.open ? opened.add(id(s)) : opened.delete(id(s)) }, H('summary', { text: 'What it does' }), words.lines(script).map(([d, t]) => H('div', { style: `padding-left:${d * 20}px`, text: t })), H('div', { text: words.ending(script) }))),
      H('div', { cls: 'acts' }, H('button', { text: 'Edit', disabled: busyNow, onclick: () => { let t = own; if (!t) { t = script; scripts.push(t); } mode = 'edit'; open(t); show('scripts'); } }), H('button', { text: 'Remove', disabled: busyNow, onclick: () => removeSlot(s) })));
  }
  const opened = new Set();
  function hint() {
    if (!lib) return ['', 'Reading what’s on your keyboard…']; if (st.stop == null) return ['warn', 'Choose a stop key first. Nothing can start without one.'];
    if (!lib.length) return ['', 'There are no scripts on your keyboard yet. Go to Scripts, pick one and click Save to keyboard.']; const stop = posName(st.stop), live = active() && lib[st.slot];
    if (live) { const r = runs.get(id(live)); return ['', r && !r.count ? `“${slotName(live)}” is running. Take your hands off the keyboard and watch its keys below.` : `“${slotName(live)}” is running. When you’ve seen enough, press ${stop} on the keyboard. Everything should stop at once.`]; }
    const next = lib.find(s => !passed(runs.get(id(s)))); if (!next) return ['good', 'Everything works. Your keyboard does this by itself, so it does the same on any computer, without this page.'];
    const r = runs.get(id(next)); return ['', r?.started && !r.stopped ? `Press ${posName(next.pos)} again, then press ${stop} while “${slotName(next)}” is still running.` : `To test “${slotName(next)}”, press ${posName(next.pos)} on your keyboard.`];
  }
  // Runs every time the keyboard's status is refreshed.
  function tick() {
    if (kb && st) follow(); else { now = null; was = { state: 0 }; if (!kb) runs.clear(); } if (view !== 'kb') return;
    g('kbOff').hidden = !!kb; g('kbOn').hidden = !kb; if (!kb || !st) { sig = ''; return; }
    const [cls, text] = hint(), n = JSON.stringify([st.stop, st.state, st.slot, Math.floor(st.elapsed / 1000), st.presses, busy, readFor, text, board.id, [...runs].map(([k, r]) => [k, r.seen?.size, r.count, r.bad?.length, r.stopped, r.end])]); if (n === sig) return; sig = n;
    g('hint').className = 'note ' + cls; g('hint').textContent = text; g('kStop').textContent = posName(st.stop); g('pickStop').disabled = active() || busy;
    const had = document.activeElement?.closest?.('#kbList li') && [...document.querySelectorAll('#kbList button, #kbList summary')].indexOf(document.activeElement); g('kbList').replaceChildren(...(lib || []).map(item)); if (had >= 0 && had !== null) document.querySelectorAll('#kbList button, #kbList summary')[had]?.focus();
    const used = lib ? KS.pack(lib, kb.room || kb.buf).length : 0; g('space').textContent = !lib ? '' : !lib.length ? `Empty, ${kb.room || kb.buf} bytes free` : `${used} of ${kb.room || kb.buf} bytes used` + (kb.room ? '' : '. This keyboard forgets its scripts when unplugged.'); paint();
  }
  return { redraw, tick, leave() { for (const c of [...down.keys()]) release(c, true); } };
})();
