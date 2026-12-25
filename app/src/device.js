// Talks to the keyboard. HidLink = real keyboard, DemoLink = a pretend one that answers the same commands.
const CH = 0x4B, SET = 7, GET = 8, V = { WRITE: 1, COMMIT: 2, START: 3, STOP: 4, LEARN: 5, KEYS: 6, LOAD: 7, INFO: 16, STATUS: 17, READ: 18 };
const ERR = ['', 'The keyboard is already running a script.', 'The script doesn’t fit on the keyboard.', 'The script was damaged on the way to the keyboard. Try again.', 'The keyboard rejected the script.', 'There’s no script on the keyboard.', 'Choose a stop key first. The keyboard won’t start without one.'];
const b16 = n => [n >> 8 & 255, n & 255], b32 = n => [n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255];

class HidLink {
  static filters = [{ usagePage: 0xFF60, usage: 0x61 }];
  static async pick(ask) {
    const list = ask ? await navigator.hid.requestDevice({ filters: HidLink.filters }) : await navigator.hid.getDevices();
    return list.find(d => d.collections.some(c => c.usagePage === 0xFF60 && c.usage === 0x61));
  }
  constructor(dev) { this.dev = dev; this.name = dev.productName || 'Keyboard'; }
  async open(onReport) { if (!this.dev.opened) await this.dev.open(); this.fn = e => onReport(new Uint8Array(e.data.buffer, e.data.byteOffset, e.data.byteLength)); this.dev.addEventListener('inputreport', this.fn); }
  send(bytes) { return this.dev.sendReport(0, bytes); }
  async close() { this.dev.removeEventListener('inputreport', this.fn); await this.dev.close(); }
}

class DemoLink {
  constructor(onKey) { this.name = 'Demo keyboard'; this.demo = true; this.eng = new KS.Engine((k, d) => onKey(k, d)); this.stop = keys.stop ?? 0xFFFF; this.start = keys.start ?? 0xFFFF; this.learn = 0; this.room = 502; this.len = this.crc = 0; }
  async open(onReport) { this.reply = onReport; this.timer = setInterval(() => this.run(), 4); }
  run() { const now = Math.floor(performance.now()); for (let t = this.at || now; t <= now;) { const n = this.eng.tick(t); this.at = n; if (n > now) break; t = n; } this.at = now; }
  pressStop() { this.eng.stop(3); }
  async close() { clearInterval(this.timer); this.eng.stop(4); }
  async send(inp) {
    const r = Uint8Array.from(inp), d = r.subarray(3), e = this.eng, u16 = i => d[i] << 8 | d[i + 1], u32 = i => (u16(i) << 16 | u16(i + 2)) >>> 0;
    const busy = e.state >= 2, now = Math.floor(performance.now());
    if (r[0] === SET && r[2] === V.WRITE) { if (busy) d[0] = 1; else { e.state = 0; e.buf.set(d.slice(3, 3 + d[2]), u16(0)); d[0] = 0; } }
    else if (r[0] === SET && r[2] === V.COMMIT) { const n = u16(0), b = e.buf.slice(0, n); if (KS.crc16(b) !== u16(2)) d[0] = 3; else { this.len = n; this.crc = u16(2); e.load(b, u32(4) * 1000); d[0] = 0; this.saved = 0; if (!d[12] && this.room) { this.kept = n <= this.room && [b, n, u16(2), u32(4)]; this.saved = +!!this.kept; } } }
    else if (r[0] === SET && r[2] === V.START) { if (busy) d[0] = 1; else if (!e.state) d[0] = 5; else if (this.stop === 0xFFFF) d[0] = 6; else { this.at = now; e.start(now, u16(0), u32(2)); d[0] = 0; } }
    else if (r[0] === SET && r[2] === V.STOP) { e.stop(4); d[0] = 0; }
    else if (r[0] === SET && r[2] === V.LEARN) { d[0] = 0; }
    else if (r[0] === SET && r[2] === V.KEYS) { this.stop = u16(0); this.start = u16(2); d[0] = 0; }
    else if (r[0] === SET && r[2] === V.LOAD) { if (busy) d[0] = 1; else if (!this.kept) d[0] = 5; else { [, this.len, this.crc] = this.kept; e.load(this.kept[0], this.kept[3] * 1000); this.saved = 1; d[0] = 0; } }
    else if (r[2] === V.INFO) d.set([3, ...b16(KS.BUF), ...b16(KS.crc16(new TextEncoder().encode(this.target ?? board.id))), 6, 17, ...b16(this.room)]);
    else if (r[2] === V.STATUS) d.set([e.state, e.reason, ...b32(e.elapsed), ...b32(e.presses), ...b32(e.limit), ...b16(this.len), ...b16(this.crc), ...b16(this.stop), ...b16(this.start), 0, this.saved || 0]);
    else if (r[2] === V.READ) d.set(e.buf.slice(u16(0), u16(0) + d[2]), 3);
    setTimeout(() => this.reply(r), 1);
  }
}

class Keyboard {
  constructor(link) { this.link = link; this.name = link.name; this.chain = Promise.resolve(); }
  async open() {
    await this.link.open(r => { const w = this.wait; if (w && r[1] === CH && r[2] === w.v && (r[0] === w.c || r[0] === 0xFF)) { this.wait = null; w.ok(r); } });
    const r = await this.ask(GET, V.INFO);
    if (r[0] === 0xFF) throw new Error('NOADDON');
    if (r[3] !== 3) throw new Error('This keyboard has an older version of Key Script. Install the new one from the Guide, step 4.');
    this.buf = r[4] << 8 | r[5]; this.target = r[6] << 8 | r[7]; this.room = r[10] << 8 | r[11]; // room for a script that survives unplugging, 0 = none
  }
  // One request at a time; each waits for its own reply.
  ask(c, v, data = [], ms = 800) {
    const go = () => new Promise((ok, no) => {
      const out = new Uint8Array(32); out.set([c, CH, v, ...data]);
      const t = setTimeout(() => { this.wait = null; no(new Error('The keyboard didn’t answer.')); }, ms);
      this.wait = { c, v, ok: r => { clearTimeout(t); ok(r); } };
      this.link.send(out).catch(e => { clearTimeout(t); this.wait = null; no(e); });
    });
    const p = this.chain.then(go, go); this.chain = p.catch(() => {}); return p;
  }
  async set(v, data, ms) { const r = await this.ask(SET, v, data, ms); if (r[0] === 0xFF || r[3]) throw new Error(ERR[r[3]] || 'The keyboard refused that.'); }
  async upload(bytes, limitS, test) { // test = don’t save it over the script already kept on the keyboard
    for (let i = 0; i < bytes.length; i += 26) { const p = bytes.slice(i, i + 26); await this.set(V.WRITE, [...b16(i), p.length, ...p]); }
    for (let i = 0; i < bytes.length; i += 26) {
      const n = Math.min(26, bytes.length - i), r = await this.ask(GET, V.READ, [...b16(i), n]);
      for (let j = 0; j < n; j++) if (r[6 + j] !== bytes[i + j]) throw new Error(ERR[3]);
    }
    await this.set(V.COMMIT, [...b16(bytes.length), ...b16(KS.crc16(bytes)), ...b32(limitS), ...crypto.getRandomValues(new Uint8Array(4)), test ? 1 : 0], 4000);
  }
  restore() { return this.room ? this.ask(SET, V.LOAD).catch(() => {}) : Promise.resolve(); }
  async read(len) { const out = new Uint8Array(len); for (let i = 0; i < len; i += 26) { const n = Math.min(26, len - i), r = await this.ask(GET, V.READ, [...b16(i), n]); out.set(r.slice(6, 6 + n), i); } return out; } // what’s really on the keyboard
  start(delayMs) { const s = crypto.getRandomValues(new Uint8Array(4)); return this.set(V.START, [...b16(delayMs), ...s]); }
  // Sent at once, without queueing behind other requests.
  stop() { const out = new Uint8Array(32); out.set([SET, CH, V.STOP]); return this.link.send(out); }
  async setKeys(stop, start) { const r = await this.ask(SET, V.KEYS, [...b16(stop), ...b16(start ?? 0xFFFF)]); if (r[3]) throw new Error(ERR[r[3]]); }
  learn(role) { return this.set(V.LEARN, [role]); }
  async status() {
    const r = await this.ask(GET, V.STATUS), d = r.subarray(3), u16 = i => d[i] << 8 | d[i + 1], u32 = i => (u16(i) << 16 | u16(i + 2)) >>> 0;
    return { state: d[0], reason: d[1], elapsed: u32(2), presses: u32(6), limit: u32(10), len: u16(14), crc: u16(16), stopPos: u16(18) === 0xFFFF ? null : u16(18), startPos: u16(20) === 0xFFFF ? null : u16(20), learn: d[22], saved: d[23] === 1 };
  }
  close() { return this.link.close().catch(() => {}); }
}
