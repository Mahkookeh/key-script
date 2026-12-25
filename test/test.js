// node test/test.js — checks the app's encoder against the real firmware engine (compiled with gcc).
const { execFileSync } = require('child_process'), path = require('path'), os = require('os'), assert = require('assert');
const KS = require('../app/src/codec.js'), fw = path.join(__dirname, '../firmware/module/keyscript'), exe = path.join(os.tmpdir(), 'ks_harness');
execFileSync('gcc', ['-O1', '-Wall', '-Wextra', '-fsanitize=address,undefined', '-fno-sanitize-recover', '-I' + fw, path.join(__dirname, 'harness.c'), path.join(fw, 'engine.c'), '-o', exe]);
const run = (bytes, lim, seed, stop = 0) => {
  const L = execFileSync(exe, { input: `${lim} ${seed} ${stop} ${Buffer.from(bytes).toString('hex')}`, maxBuffer: 1 << 28 }).toString().trim().split('\n');
  const last = L.pop(); return { err: last.startsWith('ERR') ? +last.slice(4) : 0, end: last.split(' ').slice(1).map(Number), ev: L.map(l => l.split(' ').map(Number)) };
};
let n = 0; const test = (name, f) => { f(); n++; console.log('ok  ' + name); };
const S = (steps, o = {}) => ({ steps, minutes: 30, repeat: true, prime: false, natural: true, ...o });
const P = (key, hold, gap) => ({ t: 'press', key, hold, gap }), end = { t: 'end' };
const session = S([P('KeyA', [70, 130], [400, 900]), { t: 'loop', n: [2, 5] }, P('Space', [60, 120], [150, 350]), end, { t: 'chance', p: 15 }, { t: 'wait', ms: [2000, 6000] }, { t: 'down', key: 'ShiftLeft' }, { t: 'wait', ms: [40, 90] }, P('KeyB', [70, 130], [50, 90]), { t: 'up', key: 'ShiftLeft' }, end]);
const balanced = ev => { const h = new Set(); for (const [, k, d] of ev) { assert(d ? !h.has(k) : h.has(k)); d ? h.add(k) : h.delete(k); } assert.equal(h.size, 0); };

test('30-minute session: firmware stops on time with every key released', () => {
  const r = run(KS.encode(session).bytes, 1800, 42); assert.equal(r.err, 0); assert.deepEqual(r.end.slice(0, 2), [2, 1800000]); assert(r.end[2] > 1500); balanced(r.ev);
  console.log(`      ${r.end[2]} presses from ${KS.encode(session).bytes.length} bytes`);
});
test('app preview matches the firmware event for event', () => {
  for (const o of [{}, { prime: true }, { natural: false }, { prime: true, natural: false }]) for (const seed of [1, 99, 4294967295]) {
    const b = KS.encode({ ...session, ...o }).bytes, r = run(b, 300, seed), j = KS.simulate(b, 300000, seed);
    assert.deepEqual(j.events.map(e => [e[0], e[1], +e[2]]), r.ev); assert.deepEqual([j.reason, j.elapsed, j.presses], r.end);
  }
});
test('holds and gaps stay in range, vary, and are prime when asked', () => {
  const r = run(KS.encode(S([P('KeyA', [70, 130], [400, 900])], { prime: true })).bytes, 1800, 7), hold = [], gap = [];
  r.ev.slice(0, -2).forEach((e, i, a) => { if (i) (e[2] ? gap : hold).push(e[0] - a[i - 1][0]); });
  for (const [v, lo, hi] of [[hold, 70, 130], [gap, 400, 900]]) { assert(v.every(x => x >= lo && x <= hi && KS.isPrime(x)), 'range/prime'); assert(new Set(v).size > 8); }
});
const altgr = JSON.parse(require('fs').readFileSync(path.join(__dirname, '../examples/altgr-hold.json'))).scripts[0];
test('leaning a range matches the firmware, in both directions', () => {
  for (const l of [-31, -10, -1, 1, 6, 13, 31]) for (const prime of [false, true]) { const b = KS.encode(S([{ ...P('KeyA', [70, 900], [400, 9000]), holdLean: l, gapLean: -l }], { prime })).bytes, r = run(b, 600, 77), j = KS.simulate(b, 600000, 77); assert.deepEqual(j.events.map(e => [e[0], e[1], +e[2]]), r.ev); }
});
test('AltGr script: 5-30 s holds, mostly over 20 s, lifts between 0.5 and 1 s', () => {
  assert.equal(KS.check(altgr).length, 0); const b = KS.encode(altgr).bytes, hold = [], gap = [];
  for (let seed = 1; seed <= 200; seed++) run(b, 14400, seed).ev.slice(0, -1).forEach((e, i, a) => { if (i) (e[2] ? gap : hold).push(e[0] - a[i - 1][0]); });
  const pct = hold.filter(x => x > 20000).length / hold.length * 100, mm = v => [v.reduce((a, b) => Math.min(a, b)), v.reduce((a, b) => Math.max(a, b))];
  console.log(`      ${hold.length} holds: ${mm(hold)} ms, average ${Math.round(hold.reduce((a, b) => a + b) / hold.length)} ms, ${pct.toFixed(1)}% over 20 s; lifts ${mm(gap)} ms`);
  assert(mm(hold)[0] > 5000 && mm(hold)[1] < 30000 && mm(gap)[0] > 500 && mm(gap)[1] < 1000 && pct > 75);
  const mid = KS.sample({ natural: true }, [5000, 30000], 0, 50000), flat = x => mid.filter(v => v > x).length / 500; console.log(`      (untuned 5-30 s would be over 20 s only ${flat(20000).toFixed(0)}% of the time)`);
});
test('different seeds give different sessions', () => { const b = KS.encode(session).bytes; assert.notDeepEqual(run(b, 60, 1).ev, run(b, 60, 2).ev); });
test('stopping at any moment releases everything within 1 ms', () => {
  const b = KS.encode(session).bytes; for (let t = 1; t < 9000; t += 373) { const r = run(b, 1800, 5, t); assert.equal(r.end[0], 3); balanced(r.ev); assert(r.ev.every(e => e[0] <= t)); }
});
test('loops repeat the right number of times, nested', () => {
  const r = run(KS.encode(S([{ t: 'loop', n: [3, 3] }, P('KeyA', [10, 10], [10, 10]), { t: 'loop', n: [4, 4] }, P('KeyB', [10, 10], [10, 10]), end, end], { repeat: false })).bytes, 60, 1);
  assert.deepEqual([r.end[0], r.end[2]], [1, 15]);
});
test('chance blocks run about as often as set', () => {
  const c = p => run(KS.encode(S([P('KeyA', [5, 5], [5, 5]), { t: 'chance', p }, P('KeyB', [5, 5], [5, 5]), end])).bytes, 60, 3).ev.filter(e => e[2]).reduce((a, e) => (a[e[1]]++, a), { 4: 0, 5: 0 });
  let r = c(25); assert(Math.abs(r[5] / r[4] - .25) < .04); assert.equal(c(0)[5], 0); r = c(100); assert(Math.abs(r[5] - r[4]) < 2);
});
test('firmware rejects damaged scripts and never crashes on them', () => {
  const b = KS.encode(session).bytes; let rejected = 0; assert(run(b.slice(0, -1), 1, 1).err);
  for (let i = 0; i < 400; i++) { const x = Uint8Array.from(b); x[(i * 7919) % x.length] = (i * 104729) & 255; const r = run(x, 2, i); if (r.err) rejected++; else balanced(r.ev); }
  assert(rejected > 50); console.log(`      ${rejected} of 400 rejected, the rest ran safely`);
});
test('checker catches mistakes', () => {
  const e = s => KS.check(s).filter(p => !p.warn).length;
  assert.equal(e(session), 0); assert(e(S([]))); assert(e(S([end]))); assert(e(S([{ t: 'loop', n: [1, 2] }]))); assert(e(S([P('KeyA', [90, 70], [1, 2])])));
  assert(e(S([{ t: 'down', key: 'KeyA' }, { t: 'up', key: 'KeyA' }]))); assert(e(S([{ t: 'chance', p: 5 }, P('KeyA', [9, 9], [9, 9]), end]))); assert(e(S([P('KeyA', [9, 9], [9, 9])], { minutes: 0 })));
  assert(KS.encode(S(Array.from({ length: 600 }, () => P('KeyA', [9, 9], [9, 9])))).tooBig);
});
test('repeats for a set time, and reads scripts back from the keyboard', () => {
  const buff = S([P('KeyB', [50, 90], [500, 900]), ...[1, 2, 3].flatMap(() => [P('KeyF', [50, 90], [500, 900]), P('Digit6', [50, 90], [500, 900])]), P('KeyF', [50, 90], [500, 900]), { t: 'loop', s: 60 }, P('KeyF', [50, 90], [500, 900]), end], { repeat: false }), b = KS.encode(buff).bytes;
  for (const seed of [1, 7, 4294967295]) {
    const r = run(b, 1800, seed), j = KS.simulate(b, 1800000, seed), d = r.ev.filter(e => e[2]); assert.deepEqual(j.events.map(e => [e[0], e[1], +e[2]]), r.ev); assert.equal(r.end[0], 1); balanced(r.ev);
    assert.deepEqual(d.slice(0, 9).map(e => KS.byUsage.get(e[1])[2]).join(''), 'BF6F6F6FF'); assert(d.slice(8).every(e => e[1] === 9)); const t = r.end[1] - d[8][0]; assert(t >= 60000 && t < 61000, t);
  }
  assert(b.length < 40); console.log(`      B F 6 F 6 F 6 F, then F for 60 s: ${b.length} bytes`);
  for (const s of [buff, session, altgr, S([{ t: 'wait', ms: [5, 9], lean: -4 }, P('KeyA', [1, 2], [3, 4])], { prime: true })]) { const { steps, repeat, natural, prime } = KS.decode(KS.encode(s).bytes); assert.deepEqual(KS.encode({ steps, repeat, natural, prime }).bytes, KS.encode(s).bytes); assert.equal(steps.length, s.steps.length); }
});
test('a keyboard’s set of scripts packs and unpacks, shortening names to fit', () => {
  const a = { pos: 15, limit: 1800, bytes: KS.encode(altgr).bytes, name: 'AltGr hold' }, b = { pos: null, limit: 60, bytes: KS.encode(session).bytes, name: 'Señal ñandú con nombre larguísimo' };
  const p = KS.pack([a, b]), u = KS.unpack(p); assert.deepEqual([u[0], u[1].bytes, u[1].pos], [a, b.bytes, null]); assert(b.name.startsWith(u[1].name) && u[1].name.length > 15);
  const bare = KS.unpack(KS.pack([a, b], 0)); assert.equal(bare[0].name, ''); assert.deepEqual(bare[1].bytes, b.bytes); const min = KS.pack([a, b], 0).length; for (let r = min; r < min + 40; r++) { const q = KS.pack([a, b], r); assert(q.length <= r); assert(b.name.startsWith(KS.unpack(q)[1].name)); }
  assert.deepEqual(KS.unpack(KS.pack([])), []); assert.equal(KS.pack([]).length, 1);
});
test('recording becomes steps, including overlaps and unreleased keys', () => {
  const s = KS.fromRecording([[0, 'KeyA', true], [100, 'KeyA', false], [300, 'ShiftLeft', true], [350, 'KeyB', true], [420, 'KeyB', false], [500, 'ShiftLeft', false], [600, 'KeyC', true]], 10);
  assert.deepEqual(s[0], { t: 'press', key: 'KeyA', hold: [90, 110], gap: [180, 220] }); assert.equal(KS.check(S(s)).filter(p => !p.warn).length, 0); balanced(run(KS.encode(S(s)).bytes, 5, 1).ev);
});
test('catalogue: every keyboard has a usable drawing', () => {
  const fs = require('fs'), dir = path.join(__dirname, '../keyboards'), rows = JSON.parse(fs.readFileSync(dir + '/index.json')).rows, D = {}; for (let i = 0; i < 64; i++) { const n = String(i).padStart(2, '0'), o = JSON.parse(fs.readFileSync(`${dir}/${n}.json`)); for (const k in o) { assert.equal(KS.crc16(Buffer.from(k)) % 64, i); D[k] = o[k]; } }
  let dup = 0; assert(rows.length > 3500); for (const r of rows) { const k = D[r[0]]; assert(k && k.length === r[8], r[0]); assert(k.every(x => x.slice(0, 6).every(Number.isFinite) && x[2] > 0 && x[3] > 0 && (x[4] >> 8) < 256), r[0]); if (new Set(k.map(x => x[4])).size !== k.length) dup++; }
  console.log(`      ${rows.length} keyboards, ${dup} with two drawn keys on one switch`);
});
const g = exe + '_glue'; execFileSync('gcc', ['-O1', '-Wall', '-fsanitize=address,undefined', '-I' + fw, '-I' + path.join(__dirname, 'stubs'), path.join(__dirname, 'glue.c'), path.join(fw, 'engine.c'), '-o', g]); process.stdout.write(execFileSync(g)); n++;
console.log(`\n${n} tests passed`);
