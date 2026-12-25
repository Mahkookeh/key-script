// node app/build.js — builds index.html (the app) and playground.html (simulator only) from src/
const fs = require('fs'), p = require('path'), r = f => fs.readFileSync(p.join(__dirname, 'src', f), 'utf8');
const js = ['codec.js', 'keypos.js', 'device.js', 'sim.js', 'ui.js'].map(r).join('\n');
const meta = '<meta name="claude:search" content="A keyboard macro simulator. Edit a script of randomized key presses, then play a 30-minute session at up to 300 times speed on a drawn 87-key keyboard. Shows press counts, hold lengths and a stop key. Dark tool-style page.">';
for (const [file, mode, title] of [['index.html', '', 'Key Script'], ['playground.html', 'play', 'Key Script playground']])
  fs.writeFileSync(p.join(__dirname, '..', file), r('template.html').replace('<title>Key Script</title><!--META-->', `<title>${title}</title>${mode ? meta : ''}`).replace('/*MODE*/', mode).replace('/*STYLE*/', () => r('style.css')).replace('/*SCRIPT*/', () => js));
