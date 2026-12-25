// node app/build.js: builds index.html from app/src/. There are no other build steps.
const fs = require('fs'), p = require('path'), at = (...f) => p.join(__dirname, ...f), src = f => fs.readFileSync(at('src', f), 'utf8');
const examples = ['altgr-hold.json', 'bf6-rotation.json'].flatMap(f => JSON.parse(fs.readFileSync(at('..', 'examples', f), 'utf8')).scripts);
const js = ['codec.js', 'generic.js', 'boards.js', 'words.js', 'device.js', 'sim.js', 'mykb.js', 'ui.js', 'setup.js'].map(src).join('\n').replace('/*EXAMPLES*/', () => JSON.stringify(examples));
fs.writeFileSync(at('..', 'index.html'), src('template.html').replace('/*STYLE*/', () => src('style.css')).replace('/*SCRIPT*/', () => js + '\nstart();'));
