// The Test keys view: lights up every key press that really reaches this computer, and checks the add-on step by step.
const tester = (() => {
  const g = id => document.getElementById(id), on = () => view === 'test' && !document.querySelector('dialog[open]');
  const nice = u => u === 0xE6 ? 'AltGr' : KS.byUsage.get(u)[2], secs = ms => ms < 1000 ? Math.round(ms) + ' ms' : (ms / 1000).toFixed(1) + ' s';
  let caps = [], down = new Map(), tested = new Set(), ctrlAt = -1, last = null, note = '';
  // was = the keyboard's state at the last look. mine = this page started the run.
  let pass = { typed: 0, stop: false, start: false }, was = 0, mine = false, sig = '', has = null, asked = '', holds = [];
  const span = ([a, b]) => a === b ? secs(a) : `${secs(a)} to ${secs(b)}`;
  const running = () => active() && !kb?.link.demo;

  // ---------- drawing
  function redraw() { caps = drawBoard(g('testBoard'), board.keys); down.clear(); tested.clear(); last = null; paint(); }
  function paint() {
    const held = new Set([...down.values()].map(d => d.u));
    for (const c of caps) { const s = c.pos === keys.stop, a = c.pos === keys.start; c.el.classList.toggle('dn', held.has(c.usage)); c.el.classList.toggle('ok', PLAY || !s && !a ? tested.has(c.usage) : s ? pass.stop : pass.start); c.el.classList.toggle('sk', s); c.el.classList.toggle('ak', a); }
    const n = caps.filter(c => c.usage && tested.has(c.usage)).length; g('testCount').textContent = `${n} of ${caps.filter(c => c.usage).length} keys seen`;
    g('testHeld').textContent = held.size ? 'Down right now: ' + [...held].map(nice).join(' + ') : last ? `Last key: ${nice(last.u)}, held ${secs(last.ms)}` : 'No keys pressed yet';
    g('testNote').textContent = note; g('testNote').hidden = !note;
  }
  function row(u, at) { const li = document.createElement('li'), b = document.createElement('b'), s = document.createElement('span'); b.textContent = nice(u); s.textContent = 'down…'; li.append(b, s); g('testLog').prepend(li); while (g('testLog').children.length > 60) g('testLog').lastChild.remove(); return { u, at, s }; }
  function release(code, why) { const d = down.get(code); if (!d) return; down.delete(code); const ms = performance.now() - d.at; last = { u: d.u, ms }; d.s.textContent = why || `held ${secs(ms)}`; hush(code);
    // Time it against the script on the keyboard, unless the stop key cut it short.
    const p = running() && !why && has?.presses.filter(p => p.u === d.u && p.hold); if (p?.length) setTimeout(() => { if (!running()) return; holds.push({ ms, ok: p.some(p => ms >= p.hold[0] - 40 && ms <= p.hold[1] + 40) }); checks(); }, 700);
  }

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
  const inBox = e => e.target.closest?.('textarea,select,input:not([type=range]):not([type=checkbox])');
  addEventListener('keydown', e => {
    if (!on() || inBox(e) && !running()) return; const ctl = e.target.closest?.('button,input'), k = KS.byCode.get(e.code);
    if (!(e.code === 'Tab' && !running()) && !(ctl && !running() && ['Enter', 'Space'].includes(e.code)) && !(e.ctrlKey && !e.getModifierState('AltGraph') && !/^Control/.test(e.code))) e.preventDefault();
    if (e.repeat || !k || down.has(e.code)) return;
    // Windows sends a made-up Left Ctrl just before AltGr on layouts such as Spanish.
    if (e.code === 'ControlLeft') ctrlAt = e.timeStamp; if (e.code === 'AltRight' && down.has('ControlLeft') && e.timeStamp - ctrlAt < 5) { down.get('ControlLeft').s.parentNode.remove(); down.delete('ControlLeft'); hush('ControlLeft'); if (!ctrlSeen) tested.delete(0xE0); }
    if (e.code !== 'ControlLeft') ctrlSeen = tested.has(0xE0);
    down.set(e.code, row(k[1], performance.now())); tested.add(k[1]); beep(e.code, k[1]); if (running() && has?.keys.includes(k[1])) { pass.typed ||= []; if (!pass.typed.includes(k[1])) pass.typed.push(k[1]); }
    const p = codePos(e.code); note = '';
    if (p != null && p === keys.stop) note = `Your computer received ${posName(p)}. With Key Script installed it never should, because the keyboard keeps its stop key to itself. Either you pressed it on another keyboard, or this one doesn’t have Key Script or uses a different stop key.`;
    else if (p != null && p === keys.start) note = `Your computer received ${posName(p)}, so it acted as a normal key and didn’t start anything. That means there’s no script on the keyboard right now. Make one on the Edit page and click Save to keyboard. ${kb?.room ? '' : 'Unplugging the keyboard erases the script.'}`;
    paint(); checks();
  }, true);
  let ctrlSeen = false;
  addEventListener('keyup', e => { if (view !== 'test') return; if (e.code === 'PrintScreen' && on() && !down.has(e.code)) { down.set(e.code, row(0x46, performance.now())); tested.add(0x46); beep(e.code, 0x46); } release(e.code); paint(); }, true);
  addEventListener('blur', () => { if (view !== 'test') return; for (const c of [...down.keys()]) release(c, 'lost sight of it'); paint(); });
  g('testReset').onclick = () => { tested.clear(); last = null; note = ''; pass = { typed: 0, stop: false, start: false }; holds = []; g('testLog').replaceChildren(); paint(); checks(); };
  g('testView').addEventListener('click', e => { if (e.detail > 0) e.target.closest('button,input[type=checkbox]')?.blur(); });

  // ---------- the check
  // Read the script back from the keyboard itself, whenever it changes.
  async function look() {
    const k = kb, id = st && st.state && !k.link.demo ? st.len + ':' + st.crc : ''; if (id === asked) return; asked = id; has = null; holds = []; pass.typed = 0; if (!id) return;
    try { const b = await k.read(st.len); if (asked !== id) return; if (KS.crc16(b) !== st.crc) throw 0; has = KS.outline(b); } catch { if (asked === id) asked = ''; }
    checks();
  }
  function describe() {
    const say = has.presses.slice(0, 4).map(p => nice(p.u) + (p.hold ? ` held ${span(p.hold)}` : '') + (p.gap ? `, then ${span(p.gap)} of nothing` : '')).join('. Then ');
    return say + (has.presses.length > 4 ? `. Then ${has.presses.length - 4} more` : '') + `. Stops by itself after ${+(st.limit / 60000).toFixed(1)} min.` + (st.saved ? ' It’s saved, so it survives unplugging.' : kb.room ? ' It isn’t saved, so unplugging erases it.' : ' This version of Key Script forgets it when unplugged.');
  }
  function heard() {
    const all = has.keys.map(nice), got = pass.typed.map(nice), bad = holds.filter(h => !h.ok).length, ms = holds.map(h => h.ms);
    return `Arrived: ${got.join(', ')}` + (got.length < all.length ? ` (${got.length} of ${all.length} keys so far).` : '.') + (ms.length ? ` ${ms.length} full hold${ms.length > 1 ? 's' : ''}, ${span([Math.min(...ms), Math.max(...ms)])}. ` + (bad ? `${bad} outside the times in the script.` : 'All within the times in the script.') : ' Keep it running to time some full holds.');
  }
  // Called whenever the keyboard's state is refreshed. Notices starts and stops made with the keyboard's own keys.
  let seenKb = null;
  function tick() {
    if (kb && kb !== seenKb) { seenKb = kb; pass = { typed: 0, stop: false, start: false }; was = 0; mine = false; note = ''; holds = []; has = null; asked = ''; } // plugged in again, maybe with a new version: check afresh
    const s = kb && !kb.link.demo && st ? st.state : 0, go = s >= 2;
    if (go && was < 2) { if (busy || mine) mine = false; else if (view === 'test') pass.start = true; }
    if (!go && was >= 2 && st?.reason === 3) pass.stop = true;
    mine = busy === 'start';
    was = s; if (view !== 'test') return; if (kb && st) look(); const n = [!!kb, kb?.link.demo, s, st?.reason, st?.crc, st?.saved, st?.stopPos, st?.startPos, busy, !!enc, JSON.stringify(pass)].join(); if (n !== sig) { sig = n; checks(); paint(); }
  }
  function checks() {
    if (PLAY) return; const real = kb && !kb.link.demo && st, stop = posName(real ? st.stopPos : keys.stop), start = posName(real ? st.startPos : keys.start), go = running();
    const btn = (t, f, main, off) => { const b = document.createElement('button'); b.textContent = t; b.onclick = f; b.disabled = !!off; if (main) b.className = 'primary'; return b; };
    const item = (ok, title, text, ...more) => { const li = document.createElement('li'), d = document.createElement('div'), b = document.createElement('b'), s = document.createElement('span'); li.className = ok ? 'yes' : ''; b.textContent = title; s.textContent = text; d.append(b, s); li.append(d, ...more); return li; };
    const wait = 'Connect the keyboard first.', none = 'Put a script on the keyboard first.';
    g('checks').replaceChildren(
      item(real, 'Connected', real ? `${kb.name} answered. Key Script is installed.` : 'Plug in the keyboard you want to test and connect it.', ...real ? [] : [btn('Connect', () => $('connect').click(), true)]),
      item(real && has, 'What’s on the keyboard', !real ? wait : !st.state ? 'Nothing yet. Make a script on the Edit page and click Save to keyboard.' : has ? describe() : 'Reading it…', ...real && !st.state ? [btn('Go to Edit', () => show('edit'), true)] : []),
      item(pass.start, `${start} starts it`, pass.start ? 'Yes. The keyboard started by itself.' : !real ? wait : !st.state ? none : st.startPos == null ? 'No start key yet. Choose one on the right.' : go ? `It’s already running. Press ${stop}, then ${start}.` : `Press ${start} on the keyboard now.`),
      item(pass.typed && !holds.some(h => !h.ok), 'It types what the script says', !real ? wait : !st.state ? none : pass.typed && has ? heard() : go ? 'Hands off. Waiting for its keys to arrive…' : `Press ${start}, then take your hands off the keyboard and watch below.`),
      item(pass.stop, `${stop} stops it`, pass.stop ? 'Yes. The keyboard stopped and let go of every key.' : !real ? wait : !st.state ? none : go ? `When you’ve seen enough, press ${stop} on the keyboard.` : `Press ${start} first, then press ${stop} while it runs.`));
    g('checkDone').hidden = !(real && pass.typed && pass.stop && pass.start);
  }
  function leave() { for (const c of [...down.keys()]) release(c, 'stopped watching'); }
  return { redraw, paint, checks, tick, leave, init() { redraw(); checks(); } };
})();
