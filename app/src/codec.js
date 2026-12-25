// Script steps -> bytes for the keyboard. No browser code here.
const KS = (() => {
  const BUF = 1024, MAX_DEPTH = 6, MAX_TIMES = 64, MAX_MS = 65535;
  // [KeyboardEvent.code, USB usage, label]
  const KEYS = [];
  for (let i = 0; i < 26; i++) { const c = String.fromCharCode(65 + i); KEYS.push(['Key' + c, 4 + i, c]); }
  for (let i = 1; i <= 10; i++) KEYS.push(['Digit' + i % 10, 0x1D + i, String(i % 10)]);
  KEYS.push(['Enter', 0x28, 'Enter'], ['Escape', 0x29, 'Esc'], ['Backspace', 0x2A, 'Backspace'], ['Tab', 0x2B, 'Tab'], ['Space', 0x2C, 'Space'],
    ['Minus', 0x2D, '-'], ['Equal', 0x2E, '='], ['BracketLeft', 0x2F, '['], ['BracketRight', 0x30, ']'], ['Backslash', 0x31, '\\'],
    ['IntlHash', 0x32, 'ISO #'], ['Semicolon', 0x33, ';'], ['Quote', 0x34, "'"], ['Backquote', 0x35, '`'], ['Comma', 0x36, ','], ['Period', 0x37, '.'], ['Slash', 0x38, '/'], ['CapsLock', 0x39, 'Caps Lock']);
  for (let i = 1; i <= 12; i++) KEYS.push(['F' + i, 0x39 + i, 'F' + i]);
  KEYS.push(['PrintScreen', 0x46, 'Print Screen'], ['ScrollLock', 0x47, 'Scroll Lock'], ['Pause', 0x48, 'Pause'], ['Insert', 0x49, 'Insert'], ['Home', 0x4A, 'Home'],
    ['PageUp', 0x4B, 'Page Up'], ['Delete', 0x4C, 'Delete'], ['End', 0x4D, 'End'], ['PageDown', 0x4E, 'Page Down'],
    ['ArrowRight', 0x4F, 'Right'], ['ArrowLeft', 0x50, 'Left'], ['ArrowDown', 0x51, 'Down'], ['ArrowUp', 0x52, 'Up'],
    ['NumLock', 0x53, 'Num Lock'], ['NumpadDivide', 0x54, 'Num /'], ['NumpadMultiply', 0x55, 'Num *'], ['NumpadSubtract', 0x56, 'Num -'], ['NumpadAdd', 0x57, 'Num +'], ['NumpadEnter', 0x58, 'Num Enter']);
  for (let i = 1; i <= 10; i++) KEYS.push(['Numpad' + i % 10, 0x58 + i, 'Num ' + i % 10]);
  KEYS.push(['NumpadDecimal', 0x63, 'Num .'], ['IntlBackslash', 0x64, 'ISO \\'], ['ContextMenu', 0x65, 'Menu']);
  for (let i = 13; i <= 24; i++) KEYS.push(['F' + i, 0x68 + i - 13, 'F' + i]);
  KEYS.push(['ControlLeft', 0xE0, 'Left Ctrl'], ['ShiftLeft', 0xE1, 'Left Shift'], ['AltLeft', 0xE2, 'Left Alt'], ['MetaLeft', 0xE3, 'Left Win'],
    ['ControlRight', 0xE4, 'Right Ctrl'], ['ShiftRight', 0xE5, 'Right Shift'], ['AltRight', 0xE6, 'AltGr (Right Alt)'], ['MetaRight', 0xE7, 'Right Win']);
  const byCode = new Map(KEYS.map(k => [k[0], k])), byUsage = new Map(KEYS.map(k => [k[1], k]));

  const isPrime = n => { if (n < 2) return false; for (let d = 2; d * d <= n; d++) if (n % d === 0) return false; return true; };
  const hasPrime = ([a, b]) => { for (let i = a; i <= b; i++) if (isPrime(i)) return true; return false; };
  const crc16 = b => { let c = 0xFFFF; for (const x of b) { c ^= x << 8; for (let i = 0; i < 8; i++) c = (c & 0x8000 ? (c << 1) ^ 0x1021 : c << 1) & 0xFFFF; } return c; };

  // Problems, each {i, msg, warn}. A script with any non-warning problem can't be sent.
  function check(script) {
    const out = [], st = script.steps, stack = [], down = new Map();
    const bad = (i, msg, warn = false) => out.push({ i, msg, warn });
    const range = (i, r, lo, hi, what) => {
      if (!Array.isArray(r) || !r.every(Number.isInteger)) { bad(i, `${what} needs two whole numbers`); return false; }
      if (r[0] > r[1]) { bad(i, `${what}: the minimum is above the maximum`); return false; }
      if (r[0] < lo || r[1] > hi) { bad(i, `${what} must be between ${lo} and ${hi.toLocaleString('en-US')}`); return false; }
      return true;
    };
    const time = (i, r, what, lean = 0) => { if (!Number.isInteger(lean) || Math.abs(lean) > 31) bad(i, `${what}: the shorter/longer setting isn’t valid`); if (range(i, r, 1, MAX_MS, what) && script.prime && !hasPrime(r)) bad(i, `${what}: no prime number in this range`, true); };
    let timed = false;
    if (!st.length) bad(-1, 'Add at least one step');
    st.forEach((s, i) => {
      if ('key' in s && !byCode.has(s.key)) bad(i, 'Choose a key');
      if (s.t === 'press') {
        time(i, s.hold, 'Hold', s.holdLean); time(i, s.gap, 'Then wait', s.gapLean); timed = true;
        if (down.has(s.key)) bad(i, 'This key is already held down here');
      } else if (s.t === 'down') {
        if (down.has(s.key)) bad(i, 'This key is already held down here');
        down.set(s.key, i);
        if (down.size > 10) bad(i, 'More than 10 keys held at once');
      } else if (s.t === 'up') {
        if (!down.delete(s.key)) bad(i, 'This key isn’t held down here', true);
      } else if (s.t === 'wait') { time(i, s.ms, 'Wait', s.lean); timed = true;
      } else if (s.t === 'loop') { if (s.s != null) { if (!(s.s >= 0.1 && s.s <= 6500)) bad(i, 'Repeat time must be between 0.1 and 6,500 seconds'); } else range(i, s.n, 1, 65535, 'Repeat count'); stack.push(i);
      } else if (s.t === 'chance') { range(i, [s.p, s.p], 0, 100, 'Chance'); stack.push(i);
      } else if (s.t === 'end') { if (!stack.length) bad(i, 'This “End” has no matching start'); else stack.pop();
      } else bad(i, 'Unknown step');
      if (stack.length > MAX_DEPTH - 1) bad(i, 'Too many blocks inside each other');
    });
    stack.forEach(i => bad(i, 'This block has no “End”'));
    down.forEach((i) => bad(i, 'This key is never released, so it stays down until the script ends', true));
    // With no wait that always runs, a repeating script could send keys flat out.
    if (st.length && !out.some(p => !p.warn)) {
      let d = 0, sure = false;
      st.forEach(s => { if (s.t === 'chance') d++; else if (s.t === 'end') { if (d) d--; } else if (!d && (s.t === 'press' || s.t === 'wait')) sure = true; else if (s.t === 'loop' && d) d++; });
      if (!timed || !sure) bad(-1, 'Add a key press or wait outside the “chance” blocks, so repeats can’t run with no delay');
    }
    if (!(script.minutes >= 0.1 && script.minutes <= 240)) bad(-1, 'Session length must be between 0.1 and 240 minutes');
    return out;
  }

  // lean: -31 (strongly shorter) to 31 (strongly longer); 0 uses the session setting
  const flagsFor = (script, lean = 0) => (script.prime ? 1 : 0) | (script.natural ? 2 : 0) | (lean < 0 ? 4 : 0) | Math.abs(lean) << 3;
  function encode(script) {
    const times = [], ix = new Map(), ops = [], fixes = [], stack = [];
    const wait = (r, lean) => { const f = flagsFor(script, lean), k = [...r, f].join(); if (!ix.has(k)) { ix.set(k, times.length); times.push([...r, f]); } ops.push(3, ix.get(k)); };
    const u = k => byCode.get(k)[1], w = n => [n >> 8, n & 255];
    const time = (r, lean) => { wait(r, lean); return ops.splice(-2)[1]; };
    if (script.repeat) ops.push(8);
    for (const s of script.steps) {
      if (s.t === 'press') { const h = time(s.hold, s.holdLean), g = time(s.gap, s.gapLean); if (h < 8 && g < 16) ops.push(0x80 | h << 4 | g, u(s.key)); else ops.push(1, u(s.key), 3, h, 2, u(s.key), 3, g); }
      else if (s.t === 'down') ops.push(1, u(s.key));
      else if (s.t === 'up') ops.push(2, u(s.key));
      else if (s.t === 'wait') wait(s.ms, s.lean);
      else if (s.t === 'loop' && s.s != null) { stack.push(null); ops.push(9, ...w(Math.round(s.s * 10))); }
      else if (s.t === 'loop') { stack.push(null); ops.push(4, ...w(s.n[0]), ...w(s.n[1])); }
      else if (s.t === 'chance') { stack.push(ops.length + 2); ops.push(6, s.p, 0, 0); }
      else { const at = stack.pop(); if (at == null) ops.push(5); else { ops.push(7); fixes.push([at, ops.length]); } }
    }
    if (script.repeat) ops.push(5);
    ops.push(0);
    const base = 1 + times.length * 5;
    for (const [at, to] of fixes) [ops[at], ops[at + 1]] = w(to + base);
    const bytes = Uint8Array.from([times.length, ...times.flatMap(r => [...w(r[0]), ...w(r[1]), r[2]]), ...ops]);
    return { bytes, ranges: times.length, tooBig: bytes.length > BUF || times.length > MAX_TIMES };
  }

  // Bytes -> script, to read back what's really on a keyboard.
  function decode(b) {
    const w = p => b[p] << 8 | b[p + 1], T = i => { const p = 1 + i * 5, f = b[p + 4]; return [[w(p), w(p + 2)], (f >> 3) * (f & 4 ? -1 : 1), f]; }, key = u => byUsage.get(u)?.[0], steps = [], n = b[0];
    let p = 1 + n * 5, repeat = false; const flags = Array.from({ length: n }, (_, i) => b[5 + i * 5]), lean = (k, v) => v ? { [k]: v } : {};
    const pressOf = (u, h, g) => ({ t: 'press', key: key(u), hold: T(h)[0], gap: T(g)[0], ...lean('holdLean', T(h)[1]), ...lean('gapLean', T(g)[1]) });
    if (b[p] === 8) { repeat = true; p++; }
    while (p < b.length && b[p]) {
      const op = b[p];
      if (op >= 128) { steps.push(pressOf(b[p + 1], op >> 4 & 7, op & 15)); p += 2; }
      else if (op === 1 && b[p + 2] === 3 && b[p + 4] === 2 && b[p + 5] === b[p + 1] && b[p + 6] === 3) { steps.push(pressOf(b[p + 1], b[p + 3], b[p + 7])); p += 8; }
      else if (op === 1 || op === 2) { steps.push({ t: op === 1 ? 'down' : 'up', key: key(b[p + 1]) }); p += 2; }
      else if (op === 3) { const t = T(b[p + 1]); steps.push({ t: 'wait', ms: t[0], ...lean('lean', t[1]) }); p += 2; }
      else if (op === 4) { steps.push({ t: 'loop', n: [w(p + 1), w(p + 3)] }); p += 5; }
      else if (op === 6) { steps.push({ t: 'chance', p: b[p + 1] }); p += 4; }
      else if (op === 8) { steps.push({ t: 'loop', n: [65535, 65535] }); p++; }
      else if (op === 9) { steps.push({ t: 'loop', s: w(p + 1) / 10 }); p += 3; }
      else { steps.push({ t: 'end' }); p++; }
    }
    if (repeat) steps.pop(); // the end of the outer repeat
    return { steps, repeat, natural: flags.some(f => f & 2), prime: flags.some(f => f & 1) };
  }

  // The set of scripts on a keyboard. slots: [{ pos, limit (seconds), bytes, name }], pos = its start key or null.
  // Names are shortened, or left out, if that's what it takes to fit in "room".
  const MAX_SCRIPTS = 8, NAME = 24;
  function pack(slots, room = BUF) {
    const w = n => [n >> 8 & 255, n & 255], body = [slots.length, ...slots.flatMap(s => [...w(s.pos ?? 0xFFFF), ...w(s.limit), ...w(s.bytes.length)]), ...slots.flatMap(s => [...s.bytes])];
    for (let max = NAME; max > 0; max--) {
      const names = slots.flatMap(s => { let t = [...(s.name || '')], b; do { b = new TextEncoder().encode(t.join('')); t.pop(); } while (b.length > max); return [b.length, ...b]; });
      if (body.length + names.length <= room) return Uint8Array.from([...body, ...names]);
    }
    return Uint8Array.from(body);
  }
  function unpack(b) {
    const w = p => b[p] << 8 | b[p + 1], n = b.length ? b[0] : 0, out = []; let at = 1 + n * 6;
    for (let i = 0; i < n; i++) { const p = 1 + i * 6, len = w(p + 4), pos = w(p); out.push({ pos: pos === 0xFFFF ? null : pos, limit: w(p + 2), bytes: b.slice(at, at + len), name: '' }); at += len; }
    for (const s of out) { if (at >= b.length) break; s.name = new TextDecoder().decode(b.slice(at + 1, at + 1 + b[at])); at += 1 + b[at]; }
    return out;
  }

  // The keyboard's engine, step for step (engine.c). Used by the preview and the demo keyboard.
  class Engine {
    constructor(onKey) { this.onKey = onKey; this.state = 0; this.reason = 0; this.elapsed = 0; this.presses = 0; this.limit = 0; this.buf = new Uint8Array(BUF); }
    rd(p) { return this.buf[p] << 8 | this.buf[p + 1]; }
    rnd() { let r = this.rng; r ^= r << 13; r ^= r >>> 17; r ^= r << 5; return (this.rng = r >>> 0); }
    pick(lo, hi, f) {
      const span = hi - lo + 1, lean = f >> 3; let v;
      if (lean) {
        v = this.rnd() % span; let n = lean >> 2; if ((lean & 3) && (this.rnd() & 3) < (lean & 3)) n++;
        while (n--) { const x = this.rnd() % span; if (f & 4 ? x < v : x > v) v = x; }
      } else if (f & 2) v = Math.floor((this.rnd() % span + this.rnd() % span + this.rnd() % span + 1) / 3); else v = this.rnd() % span;
      v += lo;
      if (f & 1) for (let d = 0; d < span; d++) { if (v >= lo + d && isPrime(v - d)) return v - d; if (v + d <= hi && isPrime(v + d)) return v + d; }
      return v;
    }
    load(bytes, limitMs) { this.buf.set(bytes); this.limit = limitMs; this.state = 1; this.reason = 0; this.elapsed = this.presses = 0; }
    start(now, delay, seed) {
      this.rng = (seed >>> 0) || 0x1234567; this.pc = 1 + this.buf[0] * 5; this.stack = []; this.held = []; this.waiting = false; this.phase = 0;
      this.elapsed = this.presses = 0; this.reason = 0; this.t0 = now + delay; this.tKey = this.t0 - 4; this.tRef = this.t0; this.state = 2;
    }
    stop(reason) { if (this.state < 2) return; this.state = 1; this.reason = reason; while (this.held.length) this.onKey(this.held.pop(), false, this.elapsed); }
    // Returns the next time (ms) at which anything can happen.
    tick(now) {
      if (this.state === 2) { if (now < this.t0) return this.t0; this.state = 3; }
      if (this.state !== 3) return Infinity;
      this.elapsed = now - this.t0;
      const end = this.t0 + this.limit;
      if (this.elapsed >= this.limit) { this.elapsed = this.limit; this.stop(2); return Infinity; }
      if (this.waiting) { if (now < this.tNext) return Math.min(this.tNext, end); this.waiting = false; this.tRef = now; }
      for (let n = 16; n; n--) {
        const b = this.buf, code = b[this.pc], op = code < 128 ? code : [1, 3, 2, 3][this.phase]; // a whole key press is the same as its four parts
        const next = () => { if (code < 128) this.pc += 2; else if (++this.phase === 4) { this.phase = 0; this.pc += 2; } };
        if (op === 1 || op === 2) {
          if (now - this.tKey < 4) return now + 1;
          const k = b[this.pc + 1], i = this.held.indexOf(k);
          if (op === 1 && i < 0) { if (this.held.length === 10) { this.stop(6); return Infinity; } this.held.push(k); this.presses++; this.onKey(k, true, this.elapsed); }
          if (op === 2 && i >= 0) { const last = this.held.pop(); if (i < this.held.length) this.held[i] = last; this.onKey(k, false, this.elapsed); }
          this.tKey = this.tRef = now; next(); return now + 1;
        } else if (op === 3) {
          const t = 1 + (code < 128 ? b[this.pc + 1] : this.phase === 1 ? code >> 4 & 7 : code & 15) * 5; this.tNext = this.tRef + this.pick(this.rd(t), this.rd(t + 2), b[t + 4]);
          this.waiting = true; next(); return Math.min(Math.max(this.tNext, now + 1), end);
        } else if (op === 4) {
          const lo = this.rd(this.pc + 1), hi = this.rd(this.pc + 3); this.pc += 5;
          this.stack.push({ body: this.pc, left: lo ? this.pick(lo, hi, 0) : 0 });
        } else if (op === 8) { this.pc++; this.stack.push({ body: this.pc, left: 0 });
        } else if (op === 9) { const until = now + this.rd(this.pc + 1) * 100; this.pc += 3; this.stack.push({ body: this.pc, until });
        } else if (op === 5) { const s = this.stack[this.stack.length - 1]; if (s.until != null ? now < s.until : s.left === 0 || --s.left) this.pc = s.body; else { this.stack.pop(); this.pc++; } }
        else if (op === 6) this.pc = this.rnd() % 100 < b[this.pc + 1] ? this.pc + 4 : this.rd(this.pc + 2);
        else if (op === 7) this.pc++;
        else { this.stop(1); return Infinity; }
      }
      return now + 1;
    }
  }
  function sample(script, r, lean, n = 8000) { const e = new Engine(() => {}); e.rng = 12345; const f = flagsFor(script, lean); return Array.from({ length: n }, () => e.pick(r[0], r[1], f)); }
  function simulate(bytes, limitMs, seed, stopAt = Infinity) {
    const ev = [], e = new Engine((k, d, t) => ev.push([t, k, d])); e.load(bytes, limitMs); e.start(0, 0, seed);
    for (let now = 0; now < Infinity;) { if (now >= stopAt) { e.elapsed = stopAt; e.stop(3); break; } now = Math.min(e.tick(now), e.state >= 2 ? stopAt : Infinity); }
    return { events: ev, elapsed: e.elapsed, presses: e.presses, reason: e.reason };
  }

  // Recorded [ms, code, isDown] events -> steps, with delays widened by ±spread %.
  function fromRecording(ev, spread) {
    const r = ms => { ms = Math.max(1, Math.min(60000, Math.round(ms))); return [Math.max(1, Math.round(ms * (1 - spread / 100))), Math.max(1, Math.round(ms * (1 + spread / 100)))]; };
    const seen = new Set(), clean = [];
    for (const [t, k, d] of ev) { if (!byCode.has(k) || d === seen.has(k)) continue; d ? seen.add(k) : seen.delete(k); clean.push([t, k, d]); }
    const end = clean.length ? clean[clean.length - 1][0] : 0;
    seen.forEach(k => clean.push([end + 50, k, false]));
    const steps = [];
    for (let i = 0; i < clean.length; i++) {
      const [t, k, d] = clean[i], n = clean[i + 1], nn = clean[i + 2];
      if (d && n && n[1] === k && !n[2]) { steps.push({ t: 'press', key: k, hold: r(n[0] - t), gap: r(nn ? nn[0] - n[0] : 250) }); i++; }
      else { steps.push({ t: d ? 'down' : 'up', key: k }); if (n) steps.push({ t: 'wait', ms: r(n[0] - t) }); }
    }
    return steps;
  }
  return { BUF, MAX_TIMES, KEYS, byCode, byUsage, isPrime, crc16, MAX_SCRIPTS, check, encode, decode, pack, unpack, Engine, sample, simulate, fromRecording };
})();
if (typeof module !== 'undefined') module.exports = KS;
