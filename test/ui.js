// node test/ui.js — drives the finished page in headless Chrome with the demo keyboard. Needs Playwright.
const { chromium } = require('playwright'), assert = require('assert'), path = require('path'), shots = process.env.SHOTS;
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1440, height: 860 } }), errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text())); p.on('dialog', d => d.accept());
  await p.goto('file://' + path.join(__dirname, '../index.html')); const T = id => p.locator('#' + id).textContent(), ok = m => console.log('ok  ' + m);
  console.log('WebHID available from a local file:', await p.evaluate(() => isSecureContext && 'hid' in navigator));
  assert(await p.locator('#start').isDisabled()); await p.click('#demo'); await p.waitForFunction(() => !document.getElementById('start').disabled); ok('demo connects');
  await p.fill('#delay', '1'); await p.locator('#delay').blur(); await p.click('#start'); await p.waitForFunction(() => document.getElementById('state').textContent === 'Starting…'); ok('countdown');
  await p.waitForFunction(() => document.getElementById('state').textContent === 'Running'); await p.waitForTimeout(3000); if (shots) await p.screenshot({ path: shots + '/run.png' });
  assert(/[1-9]\d* presses/.test(await T('info'))); await p.click('#stop'); await p.waitForFunction(() => /Stopped from this app/.test(document.getElementById('info').textContent), 0, { timeout: 1000 }); ok('runs and stops: ' + await T('info'));
  await p.click('#start'); await p.waitForTimeout(150); await p.click('#stop'); await p.waitForTimeout(1500); assert.equal(await T('state'), 'Ready'); ok('stop during the countdown');
  await p.fill('#minutes', '0.1'); await p.fill('#delay', '0'); await p.locator('#delay').blur(); await p.click('#start'); await p.waitForFunction(() => /Time’s up/.test(document.getElementById('info').textContent), 0, { timeout: 9000 }); ok('time limit: ' + await T('info'));
  const n = () => p.locator('.step').count(), n0 = await n(); await p.click('[data-add=press]'); assert.equal(await n(), n0 + 1); await p.click('[data-add=loop]'); assert.equal(await n(), n0 + 3); await p.click('#undo'); await p.click('#undo'); assert.equal(await n(), n0); await p.click('#redo'); await p.click('#undo'); ok('add, wrap in a loop, undo, redo');
  await p.locator('.grip').nth(1).click(); await p.click('#dup'); assert.equal(await n(), n0 + 3); await p.click('#rm'); assert((await n()) < n0 + 3); await p.click('#undo'); await p.click('#undo'); assert.equal(await n(), n0); ok('duplicate and remove a block');
  await p.locator('.grip').nth(0).dragTo(p.locator('.step').nth(4)); assert.equal(await p.locator('.step').first().locator('.k').textContent(), 'Loop'); assert(await p.locator('#start').isEnabled()); await p.click('#undo'); ok('drag to reorder');
  await p.locator('.step').first().locator('input').first().fill('999'); await p.locator('.step').first().locator('input').first().blur(); assert(await p.locator('.step.bad').count()); assert(await p.locator('#start').isDisabled()); if (shots) await p.screenshot({ path: shots + '/bad.png' }); await p.click('#undo'); assert.equal(await p.locator('.step.bad').count(), 0); ok('bad range blocks Start');
  await p.locator('.tune').first().click(); const pct = () => p.locator('.tuner .pct').first().textContent().then(parseFloat), a0 = await pct(); await p.locator('.tuner input[type=range]').first().fill('20'); assert(await pct() > a0 + 20); assert.equal(await p.evaluate(() => cur.steps[0].holdLean), 20); await p.click('#undo'); assert.equal(await p.evaluate(() => cur.steps[0].holdLean || 0), 0); ok('tuning a range');
  if (shots) { await p.setInputFiles('#file', path.join(__dirname, '../altgr-hold.json')); await p.locator('.tune').first().click(); await p.waitForTimeout(200); await p.screenshot({ path: shots + '/altgr.png' }); await p.click('#del'); await p.click('#delYes'); }
  await p.click('#rec'); for (const k of ['KeyQ', 'Space', 'KeyW']) { await p.keyboard.down(k); await p.waitForTimeout(60); await p.keyboard.up(k); await p.waitForTimeout(90); } await p.click('#recDone'); assert.equal(await n(), n0 + 3); ok('record');
  const name = 'keep me'; await p.fill('#name', name); await p.locator('#name').blur(); await p.reload(); assert.equal(await p.inputValue('#name'), name); assert.equal(await n(), n0 + 3); ok('survives a reload');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#export')]); await p.setInputFiles('#file', await dl.path()); await p.waitForFunction(() => document.querySelectorAll('#scripts button').length === 2); ok('export and import');
  await p.click('#new'); assert.equal(await n(), 0); if (shots) { await p.screenshot({ path: shots + '/new.png' }); await p.locator('#scripts button').first().click(); await p.setViewportSize({ width: 620, height: 900 }); await p.screenshot({ path: shots + '/narrow.png' }); }

  // Choosing keys with nothing connected
  assert(await p.evaluate(() => !kb)); await p.setViewportSize({ width: 1440, height: 860 });
  await p.click('#learnStop'); await p.keyboard.press('ScrollLock'); assert(/already the start key/.test(await T('keyErr'))); if (shots) await p.screenshot({ path: shots + '/keys.png' }); await p.keyboard.press('F9'); assert.equal(await T('kStop'), 'F9'); assert(/will be sent/.test(await T('keyNote')));
  await p.click('#learnStart'); await p.locator('#keyBoard g', { hasText: 'Ins' }).click(); assert.equal(await T('kStart'), 'Insert'); await p.reload(); assert.equal(await T('kStop'), 'F9'); ok('choose stop and start keys without a keyboard');
  await p.fill('#minutes', '30'); await p.locator('#minutes').blur(); await p.click('#tabSim'); assert(/stop/.test(await p.locator('#board g').nth(9).getAttribute('class'))); await p.click('#play'); await p.waitForTimeout(300); await p.keyboard.press('F9'); assert(/Stop key pressed/.test(await T('simMsg'))); ok('simulator uses the chosen stop key');
  await p.keyboard.press('Insert'); await p.waitForTimeout(300); assert.equal(await T('play'), 'Pause'); await p.keyboard.press('F9'); assert(/Stop key pressed at 0:/.test(await T('simMsg'))); await p.locator('#board .start').click(); await p.waitForTimeout(200); await p.locator('#board .stop').click(); assert.equal(await T('play'), 'Start again'); if (shots) await p.screenshot({ path: shots + '/sim.png' }); ok('start and stop keys work in the simulator, pressed or clicked');

  // The playground
  const y = await b.newPage({ viewport: { width: 1280, height: 1150 } }), Y = id => y.locator('#' + id).textContent(); y.on('pageerror', e => errs.push(e.message));
  await y.goto('file://' + path.join(__dirname, '../playground.html')); await y.click('#play'); await y.waitForTimeout(6000); if (shots) await y.screenshot({ path: shots + '/play.png' });
  assert(/on/.test(await y.locator('#board g', { hasText: 'AltGr' }).getAttribute('class'))); await y.locator('#board .stop').click(); assert(/Stop key pressed at [56]:.*released at once/.test(await Y('simMsg'))); ok('playground plays at 60x and stops: ' + await Y('simMsg'));
  await y.click('#play'); await y.click('#skip'); assert(/30:00 \/ 30:00/.test(await Y('clock'))); assert.equal(await Y('o0'), 'none'); assert.equal(await Y('o2'), 'none'); ok('skip to end: ' + (await y.locator('#figs div').evaluateAll(d => d.map(x => x.children[1].textContent + ' ' + x.children[0].textContent))).join(', '));
  await y.click('#many'); ok('100 sessions: ' + await Y('manyOut')); assert(/None under 5 s, none over 30 s/.test(await Y('manyOut')));
  await y.locator('#scripts button').nth(1).click(); await y.click('#skip'); assert(parseInt((await y.locator('#figs b').first().textContent()).replace(',', '')) > 2000); if (shots) await y.screenshot({ path: shots + '/play2.png' }); await y.click('#many'); await y.click('#tabEdit'); assert(await y.locator('.step').count() === 7); await y.click('#tabSim');
  await y.locator('#scripts button').first().click(); await y.setViewportSize({ width: 400, height: 900 }); assert(await y.evaluate(() => document.documentElement.scrollWidth <= 400)); await y.click('#skip'); if (shots) await y.screenshot({ path: shots + '/phone.png', fullPage: true }); ok('other scripts, editing, phone width');

  // A pretend USB keyboard behind the real WebHID code, first without the add-on, then with it.
  const q = await b.newPage({ viewport: { width: 1440, height: 860 } }); q.on('pageerror', e => errs.push(e.message));
  await q.addInitScript(() => { const hid = new EventTarget(); hid.getDevices = async () => []; hid.requestDevice = async () => [window.dev]; Object.defineProperty(navigator, 'hid', { value: hid }); });
  await q.addInitScript(() => localStorage.setItem('keyscript.keys', '{"stop":9,"start":46,"pending":true}'));
  await q.goto('file://' + path.join(__dirname, '../index.html'));
  await q.evaluate(() => { const d = new EventTarget(); Object.assign(d, { productName: 'promise87', collections: [{ usagePage: 0xFF60, usage: 0x61 }], opened: false, old: true, async open() { this.opened = true; }, async close() { this.opened = false; },
    async sendReport(id, o) { const say = r => { const e = new Event('inputreport'); e.data = new DataView(r.buffer); d.dispatchEvent(e); }; if (id !== 0 || o.length !== 32) throw Error('size'); if (d.old) { const r = Uint8Array.from(o); r[0] = 0xFF; return setTimeout(() => say(r), 1); } d.demo.reply = say; return d.demo.send(o); } });
    d.demo = new DemoLink(() => {}); d.demo.open(() => {}); window.dev = d; });
  await q.click('#connect'); await q.waitForSelector('#noAdd[open]'); await q.click('#noAdd button'); ok('explains missing firmware');
  await q.evaluate(() => { dev.old = false; }); await q.click('#connect'); await q.waitForFunction(() => /promise87/.test(document.getElementById('conn').textContent)); assert.equal(await q.evaluate(() => dev.demo.stop), 9); assert.equal(await q.evaluate(() => keys.pending), false); ok('chosen keys are sent on connecting'); await q.fill('#delay', '0'); await q.locator('#delay').blur(); await q.click('#start'); await q.waitForFunction(() => document.getElementById('state').textContent === 'Running');
  const before = await q.evaluate(() => JSON.stringify(cur)); await q.keyboard.press('Delete'); await q.keyboard.press('Enter'); assert.equal(await q.evaluate(() => JSON.stringify(cur)), before); ok('typed keys can’t edit the script while it runs');
  await q.evaluate(() => dev.demo.pressStop()); await q.waitForFunction(() => /stop key/.test(document.getElementById('info').textContent)); ok('stop key is reported');
  assert.deepEqual(errs, []); await b.close(); console.log('\nAll interface tests passed');
})().catch(e => { console.error(e); process.exit(1); });
