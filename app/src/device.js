// Talks to the keyboard over USB (WebHID). The commands are in firmware/module/keyscript/keyscript.c.
const CH = 0x4B, SET = 7, GET = 8, V = { WRITE: 1, COMMIT: 2, START: 3, STOP: 4, LEARN: 5, STOPKEY: 6, LOAD: 7, INFO: 16, STATUS: 17, READ: 18 };
const ERR = ['', 'The keyboard is already running a script.', 'That doesn’t fit on the keyboard.', 'The script was damaged on the way to the keyboard. Try again.', 'The keyboard rejected that script.', 'There’s no script on the keyboard.', 'Choose a stop key first. The keyboard won’t start without one.'];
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

class Keyboard {
  constructor(link) { this.link = link; this.name = link.name; this.chain = Promise.resolve(); }
  async open() {
    await this.link.open(r => { const w = this.wait; if (w && r[1] === CH && r[2] === w.v && (r[0] === w.c || r[0] === 0xFF)) { this.wait = null; w.ok(r); } });
    const r = await this.ask(GET, V.INFO);
    if (r[0] === 0xFF) throw new Error('NOADDON');
    if (r[3] !== 4) throw new Error('OLD');
    this.buf = r[4] << 8 | r[5]; this.target = r[6] << 8 | r[7]; this.room = r[10] << 8 | r[11]; // room for scripts that survive unplugging, 0 = none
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
  // Replaces everything on the keyboard with this set of scripts (see KS.pack), and checks that it arrived.
  async upload(bytes) {
    try {
      for (let i = 0; i < bytes.length; i += 26) { const p = bytes.slice(i, i + 26); await this.set(V.WRITE, [...b16(i), p.length, ...p]); }
      const back = await this.read(bytes.length); if (back.some((x, i) => x !== bytes[i])) throw new Error(ERR[3]);
      await this.set(V.COMMIT, [...b16(bytes.length), ...b16(KS.crc16(bytes)), ...crypto.getRandomValues(new Uint8Array(4))], 6000);
    } catch (e) { await this.ask(SET, V.LOAD).catch(() => {}); throw e; } // put the saved ones back
  }
  async read(len) { const out = new Uint8Array(len); for (let i = 0; i < len; i += 26) { const n = Math.min(26, len - i), r = await this.ask(GET, V.READ, [...b16(i), n]); out.set(r.slice(6, 6 + n), i); } return out; } // what’s really on the keyboard
  // Sent at once, without queueing behind other requests.
  stop() { const out = new Uint8Array(32); out.set([SET, CH, V.STOP]); return this.link.send(out); }
  setStop(pos) { return this.set(V.STOPKEY, b16(pos)); }
  learn(on) { return this.set(V.LEARN, [on ? 1 : 0]); } // the next key pressed is only reported, as "picked"
  async status() {
    const r = await this.ask(GET, V.STATUS), d = r.subarray(3), u16 = i => d[i] << 8 | d[i + 1], u32 = i => (u16(i) << 16 | u16(i + 2)) >>> 0;
    const pos = i => u16(i) === 0xFFFF ? null : u16(i);
    return { state: d[0], reason: d[1], elapsed: u32(2), presses: u32(6), limit: u32(10), len: u16(14), crc: u16(16), stop: pos(18), picked: pos(20), learning: !!d[22], saved: !!d[23], slot: d[24], count: d[25] };
  }
  close() { return this.link.close().catch(() => {}); }
}
