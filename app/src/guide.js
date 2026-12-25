// The step-by-step guide, written for someone who has never set up a keyboard before.
const guide = (() => {
  const box = $('stepBox'), STEPS = ['Your keyboard', 'Your script', 'Test it', 'Install it', 'Save it'], SITE = 'https://mahkookeh.github.io/key-script/';
  const h = (tag, a = {}, ...kids) => { const e = document.createElement(tag); for (const k in a) k.startsWith('on') ? e[k] = a[k] : k === 'text' ? e.textContent = a[k] : a[k] != null && a[k] !== false && e.setAttribute(k === 'cls' ? 'class' : k, a[k] === true ? '' : a[k]); e.append(...kids.flat().filter(x => x != null && x !== false)); return e; };
  const P = (...t) => h('p', {}, ...t), B = (text, onclick, cls) => h('button', { onclick, cls, text }), link = (text, href) => h('a', { href, target: '_blank', rel: 'noopener', text }), note = (cls, ...t) => h('div', { cls: 'note ' + cls }, ...t), steps = (...li) => h('ol', { cls: 'do' }, li.filter(Boolean).map(x => h('li', {}, ...[x].flat())));
  const picture = (list, hot, cls = 'pic') => { const s = document.createElementNS(SVGNS, 'svg'); s.setAttribute('class', cls); s.setAttribute('aria-hidden', 'true'); for (const c of drawBoard(s, list)) if (hot != null && c.pos === hot) c.el.classList.add('hot'); return s; };
  const nav = (next, label, off) => h('div', { cls: 'nav' }, step > 1 ? B('Back', () => go(step - 1)) : h('span'), next && h('button', { cls: 'primary', id: 'next', onclick: next, disabled: off, text: label || 'Next' }));
  const go = n => { step = n; writeStore('step', n); if (n === 3) sim.reset(); paint(true); };
  const done = () => [!board.generic, !!readStore('made'), !!readStore('tested'), !!readStore('installed'), !!readStore('ran')];
  let paintAll = {}, lastStep = 0;

  // ---------- 1: which keyboard
  let found = null, foundMsg = '', query = '', size = '', loadErr = false, sizesOpen = false;
  async function pick(id) { try { setBoard(await catalog.board(id)); found = null; foundMsg = ''; query = ''; size = ''; writeStore('installed', false); } catch { foundMsg = 'Couldn’t load that keyboard. Check your internet connection and try again.'; } paint(); }
  async function detect() {
    foundMsg = ''; if (!navigator.hid) { foundMsg = 'This browser can’t check keyboards. Open this page in Chrome or Edge on a computer, or search for yours below.'; return paint(); }
    try {
      const [d] = await navigator.hid.requestDevice({ filters: [] }); if (!d) return; await catalog.load(); const m = catalog.match(d.vendorId, d.productId, d.productName), nm = d.productName || 'That device';
      if (m.length === 1) { await pick(m[0][0]); foundMsg = `Found it: ${nm}. Check that the picture below looks like yours.`; }
      else if (m.length) { found = m; foundMsg = `${nm} could be any of these. Pick the one that matches yours.`; }
      else { found = null; foundMsg = `We couldn’t match “${nm}” to a supported keyboard. If you’re sure you picked your keyboard, it probably doesn’t run QMK, or its maker uses a private version. You can still make and test scripts here, but you may not be able to install them on it. Try searching below to be sure.`; }
    } catch (e) { foundMsg = 'Checking didn’t work: ' + e.message; } paint();
  }
  function results() {
    const list = h('div', { cls: 'found', id: 'found' }); let rows = found; if (!rows && catalog.rows && (query.trim().length > 1 || size)) rows = catalog.search(query, size);
    if (!rows) return list; if (!rows.length) { list.append(P('No keyboards match. Try just the brand, or part of the name.')); return list; }
    for (const r of rows.slice(0, 40)) list.append(h('button', { onclick: () => pick(r[0]) }, h('b', { text: r[1] || r[0] }), h('small', { text: [r[2], SIZES[r[5]][0], r[8] + ' keys', r[0]].filter(Boolean).join(' · ') })));
    if (rows.length > 40) list.append(P(`And ${(rows.length - 40).toLocaleString()} more. Type more of the name to narrow it down.`)); return list;
  }
  function one() {
    const search = h('input', { type: 'search', id: 'kbSearch', placeholder: 'For example: Keychron Q1, Planck, DZ60', 'aria-label': 'Search for your keyboard', style: 'flex:1;min-width:220px' }); search.value = query;
    const sel = h('select', { id: 'kbSize', 'aria-label': 'Keyboard size' }, new Option('Any size', ''), SIZE_ORDER.map(k => new Option(SIZES[k][0], k, false, k === size)));
    const upd = () => { query = search.value; size = sel.value; found = null; $('found').replaceWith(results()); }; search.oninput = upd; sel.onchange = upd;
    if (!catalog.rows && !loadErr) catalog.load().then(() => step === 1 && view === 'guide' && $('found')?.replaceWith(results()), () => { loadErr = true; paint(); });
    return [h('h2', { text: 'Which keyboard do you have?' }),
      P('Key Script makes your keyboard press keys by itself, following a list you write. It lives inside the keyboard, so we need to know which one you have. It works on keyboards that run a free program called QMK. Many custom and enthusiast keyboards do. Most ordinary office keyboards don’t.'),
      !PLAY && h('div', {}, h('h3', { text: 'Let the page check' }), P('Plug the keyboard in with its cable, then click below. Your browser shows a list: choose your keyboard and click Connect.'), B('Check my keyboard', detect, 'primary')),
      foundMsg && h('div', { cls: 'note ' + (/^Found/.test(foundMsg) ? 'good' : /could be/.test(foundMsg) ? '' : 'warn'), role: 'status', style: 'margin-top:16px', id: 'foundMsg', text: foundMsg }),
      h('h3', { text: 'Or search for it' }), P('The name is usually on a sticker underneath, on the box or in your order email.'), loadErr ? note('warn', 'The keyboard list couldn’t load. Check your internet connection and refresh the page.') : h('div', { cls: 'row' }, search, sel), results(),
      h('details', { id: 'sizes', open: sizesOpen, ontoggle: e => sizesOpen = e.target.open }, h('summary', { text: 'I don’t know, or I just want to try it out' }), P('Pick the shape that looks like yours. You can make and test scripts right away. To install one later, you’ll need the exact model.'),
        h('div', { cls: 'tiles' }, SIZE_ORDER.map(k => h('button', { cls: 'tile' + (board.id === 'size:' + k ? ' on' : ''), 'data-size': k, onclick: () => { found = null; foundMsg = ''; setBoard(genericBoard(k)); } }, picture(makeKeys(GENERIC[k]), null, 'mini'), h('b', { text: SIZES[k][0] }), h('span', { text: SIZES[k][1] }))))),
      h('h3', { text: board.generic ? 'Using an example keyboard' : 'Your keyboard: ' + board.name }), picture(board.keys),
      P(h('span', { cls: 'muted', text: board.generic ? SIZES[board.size][0] + ' example. Good for making and testing scripts.' : `${SIZES[board.size][0]}, ${board.keys.length} keys (${board.id}). The labels show the usual layout, so a few may differ on yours.${variant() ? ' This model was sold with different circuit boards. Before you install anything, step 4 helps you check which one you have.' : ''}` })),
      nav(() => go(2), board.generic ? 'Continue with this example' : 'Yes, that’s mine')];
  }

  // ---------- 2: what to do
  const KINDS = { tap: ['Press one key again and again', 'With a random pause between presses'], hold: ['Hold a key down for a long time', 'Then let go briefly and hold it again'], several: ['Press several keys in order', 'One after another, then repeat'], record: ['Copy what I type', 'Press the keys yourself once, and it repeats them'], blank: ['Build it from scratch', 'For people who want full control'] };
  let kind = '', f = { key: 'Space', list: ['KeyA', 'KeyB'], hold: [.07, .13], gap: [1, 3], minutes: 30 };
  const secs = s => +s.toFixed(3), t = r => r[0] === r[1] ? `${secs(r[0] / 1000)}` : `${secs(r[0] / 1000)} to ${secs(r[1] / 1000)}`, kn = c => KS.byCode.get(c)?.[2] || '?', leanText = l => !l ? '' : l > 0 ? ', usually toward the longer end' : ', usually toward the shorter end';
  function describe(s) {
    const out = []; let d = 0; s.steps.forEach(x => {
      if (x.t === 'end') return void (d = Math.max(0, d - 1));
      const line = x.t === 'press' ? `Press ${kn(x.key)} and hold it for ${t(x.hold)} seconds${leanText(x.holdLean)}. Let go and wait ${t(x.gap)} seconds${leanText(x.gapLean)}.` : x.t === 'wait' ? `Wait ${t(x.ms)} seconds${leanText(x.lean)}.` : x.t === 'down' ? `Push ${kn(x.key)} down and keep it down.` : x.t === 'up' ? `Let go of ${kn(x.key)}.` : x.t === 'loop' ? `Do this ${x.n[0] === x.n[1] ? x.n[0] : x.n[0] + ' to ' + x.n[1]} times:` : `${x.p}% of the time, also do this:`;
      out.push([d, line]); if (x.t === 'loop' || x.t === 'chance') d++;
    }); return out;
  }
  const keySelect = (v, on) => { const s = h('select', { 'aria-label': 'Key', onchange: e => on(e.target.value) }); for (const [c, , l] of KS.KEYS) s.add(new Option(l, c, false, c === v)); return s; };
  const pairIn = (r, name) => [0, 1].flatMap(i => { const n = h('input', { type: 'number', min: 0.001, step: 'any', 'aria-label': `${name}, ${i ? 'longest' : 'shortest'}, seconds`, onchange: e => r[i] = +e.target.value }); n.value = r[i]; return i ? ['to', n] : [n]; });
  function make() {
    const ms = r => r.map(x => Math.round(x * 1000)), good = r => r.every(x => x >= .001 && x <= 65) && r[0] <= r[1];
    if (!good(f.hold) || !good(f.gap)) return say('Times need to be between 0.001 and 65 seconds, with the shorter one first.', true); if (!(f.minutes >= .1 && f.minutes <= 240)) return say('It can run for 0.1 to 240 minutes.', true);
    const ks = kind === 'several' ? f.list : [f.key], s = blank(kind === 'hold' ? 'Hold ' + kn(f.key) : 'Press ' + ks.map(kn).join(', ').slice(0, 40), ks.map(k => ({ ...press(k, ms(f.hold), ms(f.gap)), ...(kind === 'hold' ? { holdLean: 10 } : {}) })));
    s.minutes = f.minutes; scripts.push(s); open(s); writeStore('made', 1); writeStore('tested', false); kind = ''; paint(true); say('Script made and saved in this browser.');
  }
  function two() {
    const form = kind && h('div', {}, h('h3', { text: KINDS[kind][0] }), h('div', { cls: 'fields' },
      kind === 'several' ? h('div', { cls: 'row' }, 'Keys, in order: ', f.list.map((k, i) => keySelect(k, v => f.list[i] = v)), B('Add a key', () => { f.list.push('KeyC'); paint(); }), f.list.length > 1 && B('Remove last', () => { f.list.pop(); paint(); })) : h('label', {}, 'Which key? ', keySelect(f.key, v => f.key = v)),
      h('label', {}, 'Hold it down for ', pairIn(f.hold, 'Hold'), ' seconds'), h('label', {}, 'Then wait ', pairIn(f.gap, 'Wait'), ' seconds'),
      h('label', {}, 'Keep going for ', (() => { const n = h('input', { type: 'number', min: .1, max: 240, step: 'any', 'aria-label': 'Minutes', onchange: e => f.minutes = +e.target.value }); n.value = f.minutes; return n; })(), ' minutes, then stop')),
      P(h('span', { cls: 'muted', text: 'Every time is picked at random between your two numbers, so it isn’t the same each time. A normal key tap is about 0.07 to 0.13 seconds.' })), h('button', { cls: 'primary', id: 'makeIt', onclick: make, text: 'Make this script' }));
    const choose = k => { if (k === 'record') { const s = blank('Recorded keys'); scripts.push(s); open(s); writeStore('made', 1); $('rec').click(); return; } if (k === 'blank') { const s = blank('New script'); scripts.push(s); open(s); writeStore('made', 1); return show('edit'); } kind = k; f.hold = k === 'hold' ? [10, 30] : [.07, .13]; f.gap = k === 'hold' ? [.5, 1] : [1, 3]; paint(); box.querySelector('.fields select').focus(); };
    return [h('h2', { text: 'What should it do?' }), P('A script is a list of keys to press, with times. Pick the closest match and fill in the blanks.'),
      h('div', { cls: 'tiles' }, Object.keys(KINDS).map(k => h('button', { cls: 'tile' + (k === kind ? ' on' : ''), 'data-kind': k, onclick: () => choose(k) }, h('b', { text: KINDS[k][0] }), h('span', { text: KINDS[k][1] })))), form,
      h('h3', { text: 'Your script right now: ' + cur.name }), scripts.length > 1 && h('p', {}, h('label', {}, 'Use another one: ', (() => { const s = h('select', { id: 'gScript', onchange: e => open(scripts[+e.target.value]) }); scripts.forEach((x, i) => s.add(new Option(x.name, i, false, x === cur))); return s; })())),
      cur.steps.length ? h('div', { cls: 'note', id: 'plain' }, describe(cur).map(([d, l]) => h('div', { style: `padding-left:${d * 22}px`, text: l })), h('div', { text: cur.repeat ? `Start again from the top until ${cur.minutes} minutes are up.` : 'Then stop.' })) : note('warn', 'This script is empty. Pick one of the choices above.'),
      cur.steps.length > 0 && probs.some(p => !p.warn) && note('bad', 'Something in this script needs fixing. Open Edit to see what’s marked in red.'),
      P(h('span', { cls: 'muted', text: 'Scripts save by themselves in this browser. To keep a backup or move them to another computer, use ' + (PLAY ? 'Copy' : 'Export') + ' and Import on the Edit page.' }), ' ', B('Change the details', () => show('edit'))),
      nav(() => { writeStore('made', 1); go(3); }, 'Next: test it', !enc || enc.tooBig)];
  }

  // ---------- 3: try it safely (the simulator is moved in below)
  function three() {
    return [h('h2', { text: 'Test it safely' }), P('This plays your script on a pretend keyboard, sped up. Nothing is really typed.'),
      keys.stop == null ? note('warn', h('b', { text: 'First, choose a stop key. ' }), 'It’s the emergency brake: pressing it stops everything at once. Your keyboard has no Pause key, so pick a key you rarely use. It won’t work as a normal key any more.', h('div', { style: 'margin-top:10px' }, h('button', { cls: 'primary', id: 'gStopKey', onclick: () => chooseKey(1), text: 'Choose a stop key' })))
        : note('', 'Your stop key is ', h('b', { text: posName(keys.stop) }), '. It’s the emergency brake: pressing it stops everything at once. ', h('button', { id: 'gStopKey', onclick: () => chooseKey(1), text: 'Change stop key' })),
      note('', keys.start == null ? 'You don’t have a start key. It’s optional: it lets you start the script from the keyboard, without this page. ' : ['Your start key is ', h('b', { text: posName(keys.start) }), '. It starts the script from the keyboard, without this page. '], h('button', { id: 'gStartKey', onclick: () => chooseKey(2), text: keys.start == null ? 'Choose a start key' : 'Change start key' })),
      steps('Press any keys on your real keyboard. They light up orange here, just as they’d normally work.', 'Press your start key, or click Start. The script’s keys light up blue.', 'Press your stop key, or click the red STOP key on the drawing. Everything should stop right away.', 'Look at the numbers underneath. Is that what you wanted? If not, go back and change the times.'),
      h('div', { id: 'simSlot' }), nav(() => { writeStore('tested', 1); go(4); }, 'Next: install it', keys.stop == null)];
  }

  // ---------- 4: put it on the keyboard
  // Keyboards sold with several circuit boards under one name. "use" is the version that fits; without it, installing is blocked.
  const VARIANTS = [{ match: 'wuque/promise87/', ask: 'Which circuit board does your Promise 87 have?', intro: 'It was sold with four different boards, and the wrong file can stop it working. If you can see P1, P2, P3 or P4 printed on the circuit board, go by that. Otherwise, use the descriptions.',
    help: ['Does it have Bluetooth, or a light under every key? Then it’s a P4.', 'If not, pull off a keycap and gently pull the switch with a switch puller. If the switch won’t budge, don’t force it: it may be soldered, which means P3.', 'If the switch comes out, it’s a P1 or P2. With Windows keys it’s a P2. With gaps where those keys would be, it’s a P1.'],
    kinds: [['P1', 'No Windows keys. Wired. Switches pull out.', 'wuque/promise87/wkl'], ['P2', 'Has Windows keys. Wired. Switches pull out.', 'wuque/promise87/ansi'], ['P3', 'Wired. Switches are soldered in and don’t pull out.', null, 'We haven’t confirmed which file fits the P3, so please don’t install one yet. Ask the shop or the maker, Wuque Studio, whether it uses the QMK “ansi” or “wkl” version.'], ['P4', 'Has Bluetooth and a light under every key.', null, 'Don’t install this on a P4. Its maker, Wuque Studio, warns that installing QMK files on its wireless boards can damage them permanently. You can still make and test scripts here.'], ['?', 'I’m not sure', null, 'Use the steps below to find out. Don’t install anything until you know.']] }];
  const variant = () => VARIANTS.find(v => board.id.startsWith(v.match)); let chosenKind = {};
  function askVariant(v) {
    const k = v.kinds.find(k => k[0] === chosenKind[v.match]), right = k && k[2] === board.id;
    return h('div', { id: 'variant' }, h('h3', { text: v.ask }), P(v.intro), h('div', { cls: 'tiles' }, v.kinds.map(x => h('button', { cls: 'tile' + (x === k ? ' on' : ''), 'data-variant': x[0], 'aria-pressed': String(x === k), onclick: () => { chosenKind[v.match] = x[0]; paint(); } }, x[0] !== '?' && h('b', { text: x[0] }), h('span', { text: x[1] })))),
      k && !k[2] && note(k[0] === '?' ? 'warn' : 'bad', k[3]), (!k || k[0] === '?') && h('details', { open: !!k }, h('summary', { text: 'How to tell them apart' }), steps(...v.help)),
      k && k[2] && !right && note('warn', `The ${k[0]} needs a different version from the one you picked (“${board.id}”). `, h('div', { style: 'margin-top:10px' }, h('button', { cls: 'primary', id: 'fixVariant', onclick: () => pick(k[2]), text: `Switch to the ${k[0]} version` }))), right && note('good', `This version matches the shop’s description of the ${k[0]}. The maker hasn’t confirmed it, so check the rest carefully too.`));
  }
  let fw = null, fwFor = '', saved = '', ticks = {};
  async function loadFw() { fwFor = board.id; fw = null; saved = ''; try { fw = await catalog.firmware(board.id); } catch { fw = { error: true }; } if (step === 4) paint(); }
  async function download() {
    try {
      $('dl').disabled = true; $('dl').textContent = 'Downloading…'; const r = await catalog.fetchFirmware(fw.file), data = await r.arrayBuffer(), sum = [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map(b => b.toString(16).padStart(2, '0')).join('');
      if (sum !== fw.sha256) throw new Error('the file arrived damaged'); saved = 'keyscript_' + board.id.replace(/\//g, '_') + fw.file.slice(fw.file.lastIndexOf('.'));
      const a = h('a', { href: URL.createObjectURL(new Blob([data])), download: saved }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); paint();
    } catch (e) { paint(); say(/HTTP|fetch/i.test(e.message) ? `GitHub, where the files are kept, isn’t responding right now (${e.message}). Wait a minute, then try again.` : 'The download didn’t work: ' + e.message + '. Try again.', true); }
  }
  const TOOLBOX = 'https://github.com/qmk/qmk_toolbox/releases/download/0.3.4/';
  const OWN_WAY = ['custom', '', 'at32-dfu', 'gd32v-dfu']; // not covered by QMK Toolbox
  let again = false; // show the install steps although it's installed
  function four() {
    const T = h('h2', { text: 'Put it on your keyboard' });
    if (PLAY) return [T, P('This preview can’t install anything. On the full site, this step gives you the right file for your keyboard and walks you through it.'), P(link('Open the full site', SITE)), nav()];
    if (kb && !kb.link.demo && !again) return [h('h2', { text: 'Already installed' }), note('good', h('b', { text: `Key Script is on your ${board.name}. ` }), 'You only install it once. Changing your script never needs this step again.'),
      !kb.room && note('warn', 'This version forgets your script when you unplug the keyboard. A newer file may be able to keep it, depending on your keyboard’s memory.'),
      P('Next, save your script on the keyboard.'), P(B('Install it again or update it', () => { again = true; paint(true); })), nav(() => { again = false; writeStore('installed', 1); go(5); }, 'Save my script to the keyboard')];
    if (board.generic) return [T, note('warn', 'We need your exact keyboard for this step. A file made for a different keyboard can stop yours from working until you fix it.'), P('Look for a name on a sticker underneath, on the box, in your order email, or on the shop’s website.'), nav(() => go(1), 'Find my keyboard')];
    if (fwFor !== board.id) loadFw(); if (!fw) return [T, P('Looking for the file for ' + board.name + '…'), nav()];
    if (fw.error) return [T, note('warn', 'Couldn’t check for your keyboard’s file. The files may still be being made, or you may be offline. Try again in a while.'), B('Try again', () => { catalog.fw = null; loadFw(); }), nav()];
    if (!fw.file) return [T, note('bad', `Sorry, Key Script can’t be installed on the ${board.name}. ${fw.failed && /RAM|region|large|overflow/.test(fw.failed) ? 'Its chip doesn’t have enough memory.' : 'We couldn’t make a working file for it.'}`), P('You can still make and test scripts here.'), nav()];
    const drive = fw.file.endsWith('.uf2'), dfu = ['atmel-dfu', 'lufa-dfu', 'qmk-dfu'].includes(board.bootloader), own = !drive && OWN_WAY.includes(board.bootloader), n = fw.note || '', mac = /Mac/.test(navigator.platform), linux = /Linux/.test(navigator.platform) && !/Android/.test(navigator.userAgent);
    const T4 = [['model', `My keyboard is exactly the ${board.name}${board.maker ? ' by ' + board.maker : ''}, version “${board.id}”. The wrong file can stop it working.`], ['reset', 'I understand its keys go back to QMK’s standard layout. Any custom layout, macros or lighting settings are erased. (If you set it up with VIA or Vial, save a copy there first.)'], ['maker', 'I understand special features added by the maker may stop working, including wireless or Bluetooth.'], ['spare', 'I have another keyboard nearby, or I know how to open the on-screen keyboard, in case I need to type while this one is off.'], ['backup', 'I’ve saved what I need to go back, or I’m fine with using standard QMK instead.']];
    const v = variant(), fits = !v || v.kinds.find(k => k[0] === chosenKind[v.match])?.[2] === board.id, ready = fits && T4.every(x => ticks[board.id + x[0]]), tick = ([k, text]) => { const c = h('input', { type: 'checkbox', id: 'tick-' + k, onchange: e => { ticks[board.id + k] = e.target.checked; paint(); } }); c.checked = !!ticks[board.id + k]; return h('label', {}, c, h('span', { text })); };
    const bk = board.bootKey, bkName = bk != null && board.keys.some(k => k.pos === bk) ? posName(bk) : null;
    const setup = ['Put the keyboard in setup mode. ', bkName ? [h('b', { text: `Unplug it. Hold down ${/^Key at/.test(bkName) ? 'the orange key shown below' : bkName}, and plug it back in while still holding. ` }), 'Let go after two seconds. If nothing happens, '] : 'Unplug it, plug it back in, then ', 'press the tiny reset button on the keyboard’s circuit board. It’s often underneath, sometimes through a small hole.', drive ? ' On some boards you hold a button marked BOOT while plugging in.' : ''].flat();
    return [T, P('Keyboards have a small program inside that tells them what each key does. You’ll replace it with one that also includes Key Script. People call this “flashing”. It takes about five minutes, and you can do it again if something goes wrong.'),
      fw.via === false && note('warn', 'On this keyboard, Key Script leaves no room for VIA, the app some people use to rearrange keys. You won’t be able to rearrange keys while it’s installed.'), /nolight/.test(n) && note('warn', 'This keyboard has little memory, so its lights and any small screen will be off while Key Script is installed.'), fw.buf < 1024 && note('', `This keyboard has room for shorter scripts (${fw.buf} bytes). Yours uses ${enc ? enc.bytes.length : 0}.`, enc && enc.bytes.length > fw.buf ? ' That’s too long, so remove some steps first.' : ''),
      note('', 'These files are made automatically for thousands of keyboards. Most haven’t been tried on the real thing, so there’s some risk.'),
      v && askVariant(v), v && !fits ? nav() : [h('h3', { text: '1. Save what you have now' }), P('Installing erases the program that’s in your keyboard, and this page can’t copy it for you. To be able to go back, do whichever of these fits before you start:'),
        h('ul', { id: 'saveFirst' }, [['You’ve never changed it: ', 'download the original firmware file for your exact model from the maker’s website. If you can’t find it, ask them for it now.'], ['You rearranged keys with VIA or Vial: ', 'open that app and save your layout to a file. Get the maker’s original file too, because the layout only works with a program that understands it.'], ['You installed your own QMK file: ', 'find that file. It ends in .hex, .bin or .uf2. If you made it on the QMK Configurator website, save your keymap from there as well.']].map(([a, b]) => h('li', {}, h('b', { text: a }), b))),
      h('h3', { text: '2. Check these' }), h('div', { cls: 'ticks' }, T4.map(tick)),
      h('h3', { text: '3. Download your file' }), h('p', {}, h('button', { cls: 'primary', id: 'dl', disabled: !ready, onclick: download, text: saved ? 'Download it again' : 'Download the file for my keyboard' })), !ready ? P(h('span', { cls: 'muted', text: 'Tick every box to continue.' })) : saved && note('good', 'Saved to your Downloads folder as ', h('b', { text: saved }), '.'),
      ready && h('div', {}, h('h3', { text: '4. Put it on the keyboard' }), bkName && !own && picture(board.keys, bk),
        own ? note('warn', `The ${board.name} has its own way of installing files, so we can’t give you steps here. Look for instructions on the maker’s website or on `, link('its QMK page', 'https://github.com/qmk/qmk_firmware/tree/master/keyboards/' + board.id), '. If you’re not sure, stop here and ask the maker.') : drive ? steps(setup, 'A new drive appears on your computer, like when you plug in a USB stick. It’s often called RPI-RP2.', ['Drag ', h('b', { text: saved || 'the file you downloaded' }), ' from Downloads onto that drive.'], 'The drive disappears by itself. That means it worked, and your keyboard types again.')
          : linux ? steps(['Install the QMK command-line tool by following ', link('QMK’s instructions', 'https://docs.qmk.fm/newbs_getting_started'), '.'], setup, ['In a terminal, run: ', h('code', { text: `qmk flash ${saved || 'your-file'}` })], 'Wait until it says it’s finished.')
            : steps(['Install the free app ', mac ? link('QMK Toolbox 0.3.4', TOOLBOX + 'QMK.Toolbox.pkg') : link('QMK Toolbox 0.3.4', TOOLBOX + 'qmk_toolbox_install.exe'), mac ? '.' : '. Use this version even if a newer one exists: version 0.5.0 failed to install files when we tried it. If it offers to install drivers, say yes, and allow it if Windows asks.'], ['In QMK Toolbox, click ', h('b', { text: 'Open' }), ' and choose ', h('b', { text: saved || 'the file you downloaded' }), '. Check that the Local file box ends in that name, because it remembers files you used before.'], setup, 'QMK Toolbox shows a yellow line saying a device connected. The keyboard won’t type during this part. That’s normal.', ['Click ', h('b', { text: 'Flash' }), '. Don’t unplug anything until it says “Flash complete”.'], ['Read the lines above “Flash complete”. ', ...(dfu ? [h('b', { text: 'It only worked if they say “Success”. ' }), 'If they say “no device present”, nothing was installed and your keyboard is unchanged. See the help below.'] : ['If any of them mention an error, it didn’t work. See the help below.']), ' If it worked, your keyboard types again.']),
        h('details', { id: 'trouble' }, h('summary', { text: 'It didn’t work, or my keyboard stopped typing' }),
          !drive && !mac && !linux && !own && h('div', {}, dfu && P(h('b', { text: '“No device present”: ' }), 'check under Help → About that you have version 0.3.4. Close Zadig and any page using the keyboard, plug straight into the computer instead of a USB hub, and try again.'),
            dfu && h('div', {}, P(h('b', { text: 'A red line says the driver “should be WinUSB”: ' }), 'Windows is using an old driver for setup mode. To fix it:'), steps(['With the keyboard in setup mode, open the free tool ', link('Zadig', 'https://zadig.akeo.ie/'), ' and click Options → List All Devices.'], ['Choose the device whose USB ID is ', h('b', { text: '03EB 2FF4' }), board.bootloader === 'atmel-dfu' ? ', often called ATm32U4DFU. (A few keyboards use another number starting with 03EB.)' : ' or another number starting with 03EB.'], [h('b', { text: 'Stop if the driver on the left says HidUsb. ' }), 'That’s a normal keyboard or mouse, and changing it can stop it working.'], 'Set the driver on the right to WinUSB, click Replace Driver, then open QMK Toolbox again.')),
            P(h('b', { text: '“This action requires administrator rights”: ' }), 'that’s only about installing drivers. Click Retry and allow it. If your drivers already work, click Cancel.')),
          h('ul', {}, ['Don’t panic. Setup mode is separate from the program you replaced, so you can almost always do these steps again.', 'Nothing appears in setup mode? Try another USB port or cable. Some cables only charge.', 'Click the on-screen keyboard to type meanwhile: on Windows press Start and look for “On-Screen Keyboard”.'].map(x => h('li', { text: x })), h('li', {}, 'Your keyboard’s own page may show where its reset button is: ', link(board.name + ' on QMK', 'https://github.com/qmk/qmk_firmware/tree/master/keyboards/' + board.id), '.')))),
      h('details', { id: 'goBack' }, h('summary', { text: 'How to put my keyboard back the way it was' }), steps(
        ['Install your saved file the same way you installed this one. That’s the maker’s original file, or your own QMK file. It replaces Key Script completely.'],
        'If you used VIA or Vial, open it and load the layout you saved. Your keys and macros come back.',
        'Lighting and similar settings may need setting again by hand.'),
        P(h('b', { text: 'Didn’t save a file? ' }), 'Ask the maker for the original. Or make a standard file with ', link('QMK Configurator', 'https://config.qmk.fm/#/' + board.id), '. Your keys will work normally, but extras from the maker, and VIA, may be missing. A custom program you no longer have a copy of can’t be recovered.')),
      nav(() => { writeStore('installed', 1); go(5); }, 'I’ve installed it')]].flat();
  }

  // ---------- 5: run
  function five() {
    if (PLAY) return [h('h2', { text: 'Run it' }), P('Running a script needs a real keyboard and the full site.'), P(link('Open the full site', SITE)), nav()];
    const real = kb && !kb.link.demo;
    return [h('h2', { text: real ? 'Put your script on the keyboard' : 'Connect your keyboard' }),
      real ? steps(['Click ', h('b', { text: 'Save to keyboard' }), ' below. The keyboard remembers it after that, even unplugged, if the script is short enough.'], ['Open a blank document, like Notepad, and press your start key', st?.startPos != null ? [' (', h('b', { text: posName(st.startPos) }), ')'] : '', '. Your keyboard starts pressing keys.'].flat(), ['Press your stop key', st?.stopPos != null ? [' (', h('b', { text: posName(st.stopPos) }), ')'] : '', '. ', h('b', { text: 'Everything should stop at once. ' }), 'If it ever doesn’t, unplug the keyboard.'].flat())
        : [P('Plug the keyboard in with its cable. Click below, choose it in the list your browser shows, and click Connect.'), h('p', {}, h('button', { cls: 'primary', id: 'gConnect', onclick: () => $('connect').click(), text: 'Connect my keyboard' })), P(h('span', { cls: 'muted', text: 'It needs Chrome or Edge on a computer. If your keyboard isn’t in the list, or it says something needs installing, go back one step.' }))],
      real && h('div', { cls: 'right-in', id: 'runSlot' }),
      real && st?.reason === 3 && note('good', h('b', { text: 'The stop key works. ' }), 'You’re all set. On any computer, plug in the keyboard and press the start key. You don’t need this page.'),
      real && P('To check what the keyboard really does, step by step, use ', B('Test keyboard', () => show('test')), '.'),
      real && note('', 'Your keyboard runs the script by itself, so you can close this page. Don’t leave it running where random key presses could cause trouble, and check the rules first: many online games ban this.'),
      nav(real ? () => { writeStore('ran', 1); show('edit'); } : null, 'Done')];
  }

  function paint(top) {
    $('boardName').textContent = board.name; if (view !== 'guide') return place(); const ok = done(), hold = document.activeElement?.id;
    $('rail').replaceChildren(...STEPS.map((s, i) => h('li', {}, h('button', { cls: (step === i + 1 ? 'now ' : '') + (ok[i] ? 'done' : ''), 'aria-current': step === i + 1 ? 'step' : null, onclick: () => go(i + 1), text: `${i + 1}. ${s}` }))));
    // While a script runs, don't rebuild the page under the person's mouse.
    place('park'); box.replaceChildren(...[one, two, three, four, five][step - 1]().flat().filter(Boolean)); place();
    if (top || lastStep !== step) { $('guideView').scrollTop = 0; box.focus({ preventScroll: true }); } else if (hold) $(hold)?.focus({ preventScroll: true }); lastStep = step; if (step === 3) sim.drawHolds();
  }
  // The simulator and the run controls live in one place at a time.
  function place(park) {
    const inGuide = view === 'guide' && !park, simTo = inGuide && step === 3 ? $('simSlot') : document.querySelector('main'), runTo = inGuide && step === 5 && $('runSlot') || document.querySelector('aside.right');
    if ($('simView').parentNode !== simTo) simTo.append($('simView')); if ($('rightBody').parentNode !== runTo) runTo.append($('rightBody')); $('simView').hidden = !(view === 'sim' || inGuide && step === 3);
  }
  let sig = ''; // repaint step 5 only when something it shows has changed
  function tick() { if (view !== 'guide' || step < 4) return; const s = [!!kb, kb?.link.demo, st?.stopPos, st?.startPos, st?.reason].join(); if (s !== sig) { sig = s; paint(); } }
  return { paint, go, tick, describe };
})();

function show(v, n) {
  if (view === 'test' && v !== 'test') tester.leave(); view = v; $('testView').hidden = v !== 'test'; document.body.classList.toggle('testing', v === 'test'); if (n) step = n; writeStore('view', v); document.body.classList.toggle('guide', v === 'guide'); $('editView').hidden = v !== 'edit';
  for (const [b, x] of [['tabGuide', 'guide'], ['tabEdit', 'edit'], ['tabSim', 'sim'], ['tabTest', 'test']]) { $(b).classList.toggle('on', v === x); $(b).setAttribute('aria-pressed', v === x); } if (!simActive()) sim.pause(); render(); if (n) guide.paint(true);
}
$('tabGuide').onclick = () => show('guide'); $('tabEdit').onclick = () => show('edit'); $('tabSim').onclick = () => show('sim'); $('tabTest').onclick = () => show('test'); tester.init(); $('boardChange').onclick = () => show('guide', 1);
step = Math.min(5, Math.max(1, readStore('step', 1) | 0)); show(['guide', 'edit', 'sim', 'test'].includes(readStore('view')) ? readStore('view') : 'guide');
