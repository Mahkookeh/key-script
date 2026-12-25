// Makes an HTML element: H('p', { cls: 'muted', onclick: f }, 'text', child, ...)
const H = (tag, a = {}, ...kids) => { const e = document.createElement(tag); for (const k in a) k.startsWith('on') ? e[k] = a[k] : k === 'text' ? e.textContent = a[k] : a[k] != null && a[k] !== false && e.setAttribute(k === 'cls' ? 'class' : k, a[k] === true ? '' : a[k]); e.append(...kids.flat().filter(x => x != null && x !== false && x !== '')); return e; };

// Describes scripts in plain words.
const words = (() => {
  const key = c => c === 'AltRight' ? 'AltGr' : KS.byCode.get(c)?.[2] || '?', num = x => +x.toFixed(2);
  const time = ([a, b]) => { const s = b >= 1000, f = x => s ? num(x / 1000) : x; return (a === b ? f(a) : `${f(a)} to ${f(b)}`) + (s ? ' s' : ' ms'); };
  const lean = l => !l ? '' : l > 0 ? ', usually longer' : ', usually shorter', times = s => s.s != null ? `for ${num(s.s)} seconds` : s.n[0] >= 65535 ? 'forever' : s.n[0] === s.n[1] ? `${s.n[0]} times` : `${s.n[0]} to ${s.n[1]} times`;
  // One line per step: [indent, text]
  function lines(s) {
    const out = []; let d = 0;
    for (const x of s.steps) {
      if (x.t === 'end') { d = Math.max(0, d - 1); continue; }
      out.push([d, x.t === 'press' ? `Press ${key(x.key)} for ${time(x.hold)}${lean(x.holdLean)}. Then wait ${time(x.gap)}${lean(x.gapLean)}.` : x.t === 'wait' ? `Wait ${time(x.ms)}${lean(x.lean)}.` : x.t === 'down' ? `Push ${key(x.key)} down and keep it down.` : x.t === 'up' ? `Let go of ${key(x.key)}.` : x.t === 'loop' ? `Repeat this ${times(x)}:` : `${x.p}% of the time, also do this:`]);
      if (x.t === 'loop' || x.t === 'chance') d++;
    }
    return out;
  }
  const ending = s => (s.repeat ? 'Starts over at the end. ' : 'Then it stops by itself. ') + `Never runs longer than ${num(s.minutes)} min.`;
  // The whole script in one line: "B F 6 F, then F for 60 seconds"
  function brief(s) {
    const go = i => { let out = '', join = ' '; for (; i < s.steps.length; i++) { const x = s.steps[i]; if (x.t === 'end') break; let bit = ''; if (x.t === 'press') bit = key(x.key); else if (x.t === 'down') bit = key(x.key) + '↓'; else if (x.t === 'up') bit = key(x.key) + '↑'; else if (x.t === 'loop' || x.t === 'chance') { const [t, j] = go(i + 1); i = j; if (t) { out += (out ? ', then ' : '') + (x.t === 'loop' ? `${t} ${times(x)}` : `${x.p}% of the time ${t}`); join = ', then '; } continue; } if (bit) { out += (out ? join : '') + bit; join = ' '; } } return [out, i]; };
    const one = s.steps.length === 1 && s.steps[0].t === 'press' && s.steps[0]; return one ? `${key(one.key)} for ${time(one.hold)}, again and again`.replace(s.repeat ? '' : ', again and again', '') : go(0)[0] || 'Nothing yet';
  }
  return { key, time, lines, ending, brief };
})();
