// node app/build.js — builds index.html (the app) and playground.html (preview without a keyboard) from src/
const fs = require('fs'), p = require('path'), r = f => fs.readFileSync(p.join(__dirname, 'src', f), 'utf8');
const js = ['codec.js', 'generic.js', 'boards.js', 'device.js', 'sim.js', 'tester.js', 'ui.js', 'guide.js'].map(r).join('\n');
const meta = '<meta name="claude:search" content="A step-by-step guide and simulator for keyboard macros. Pick a QMK keyboard of any size, make a script of randomized key presses, and play a whole session at up to 300 times speed on a drawing of the keyboard, with press counts and a stop key. Dark tool-style page.">';
for (const [file, mode, title] of [['index.html', '', 'Key Script'], ['playground.html', 'play', 'Key Script playground']])
  fs.writeFileSync(p.join(__dirname, '..', file), r('template.html').replace('<title>Key Script</title><!--META-->', `<title>${title}</title>${mode ? meta : ''}`).replace('/*MODE*/', mode).replace('/*STYLE*/', () => r('style.css')).replace('/*SCRIPT*/', () => js));
