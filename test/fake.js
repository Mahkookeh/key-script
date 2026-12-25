// A pretend keyboard for test/ui.js. It answers the same commands as firmware/module/keyscript/keyscript.c, runs scripts with
// the same engine, keeps its start and stop keys to itself, and sends everything else to the page as key presses.
class FakeKeyboard {
  constructor(o = {}) {
    this.dev = { vendorId: 0x906D, productId: 5 }; this.name = 'promise87'; this.target = 'wuque/promise87/ansi'; this.room = 115; this.version = 4; this.stop = 16; this.store = []; Object.assign(this, o); this.sent = 0; this.buf = new Uint8Array(1024); this.plugIn();
    this.eng = new KS.Engine((u, d) => this.type(u, d)); this.slot = 0;
  }
  type(u, d) { dispatchEvent(new KeyboardEvent(d ? 'keydown' : 'keyup', { code: KS.byUsage.get(u)[0], bubbles: true, cancelable: true })); }
  plugIn() { this.lib = this.room ? [...this.store] : []; this.buf.set(this.lib); this.picked = 0xFFFF; this.learning = false; if (this.eng) { this.eng.stop(5); this.eng.state = 0; this.eng.reason = 0; } }
  async open(f) { this.reply = f; this.timer = setInterval(() => this.run(), 2); }
  async close() { clearInterval(this.timer); this.eng.stop(5); }
  run() { const now = Math.floor(performance.now()); for (let t = this.at || now; t <= now;) { const n = this.eng.tick(t); this.at = n; if (n > now) break; t = n; } this.at = now; }
  slots() { return KS.unpack(Uint8Array.from(this.lib)); }
  // Press and let go of a physical key, by position.
  key(pos) {
    if (this.learning) { this.learning = false; this.picked = pos; return; } if (pos === this.stop) return this.eng.stop(3);
    const i = this.slots().findIndex(s => s.pos === pos); if (i < 0) { const u = board.keys.find(k => k.pos === pos).u; this.type(u, true); return this.type(u, false); }
    if (this.eng.state >= 2) { if (this.slot === i) return; this.eng.stop(7); } this.slot = i; const s = this.slots()[i]; this.eng.load(s.bytes, s.limit * 1000); this.at = Math.floor(performance.now()); this.eng.start(this.at, 0, Math.random() * 2 ** 32 >>> 0);
  }
  async send(inp) {
    const r = Uint8Array.from(inp), d = r.subarray(3), e = this.eng, u16 = i => d[i] << 8 | d[i + 1], busy = e.state >= 2, set = r[0] === SET;
    if (set) this.sent++;
    if (set && r[2] === V.WRITE) { if (busy) d[0] = 1; else { this.buf.set(d.slice(3, 3 + d[2]), u16(0)); d[0] = 0; } }
    else if (set && r[2] === V.COMMIT) { const b = [...this.buf.slice(0, u16(0))]; if (this.fail) d[0] = 3; else { this.lib = b; if (b.length <= this.room) this.store = b; e.state = 0; d[0] = 0; } }
    else if (set && r[2] === V.STOP) { e.stop(4); d[0] = 0; } else if (set && r[2] === V.LEARN) { this.learning = !!d[0]; this.picked = 0xFFFF; d[0] = 0; }
    else if (set && r[2] === V.STOPKEY) { if (busy) d[0] = 1; else { this.stop = u16(0); d[0] = 0; } } else if (set && r[2] === V.LOAD) { this.lib = [...this.store]; this.buf.set(this.lib); d[0] = 0; }
    else if (r[2] === V.INFO) d.set([this.version, ...b16(1024), ...b16(KS.crc16(new TextEncoder().encode(this.target))), 6, 17, ...b16(this.room)]);
    else if (r[2] === V.STATUS) { const n = this.lib[0] || 0; d.set([busy ? e.state : n ? 1 : 0, e.reason, ...b32(e.elapsed), ...b32(e.presses), ...b32(e.limit), ...b16(this.lib.length), ...b16(KS.crc16(this.lib)), ...b16(this.stop ?? 0xFFFF), ...b16(this.picked), +this.learning, +(this.lib.length <= this.room), this.slot, n]); }
    else if (r[2] === V.READ) { const o = u16(0), n = d[2]; d.set(this.buf.slice(o, o + n), 3); }
    setTimeout(() => this.reply(r), 1);
  }
}
