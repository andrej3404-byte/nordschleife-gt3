// The Graphics tab: every setting by hand. A change shows at once on the picture behind; the few that need textures or shaders
// built again are marked and wait for one reload.
const pc = v => Math.round(v * 100) + '%', m = v => Math.round(v) + ' m', OFF = v => v <= 0 ? 'Off' : pc(v);
export const BASE = { dof: 1, dofF: 80, dofC: 1, mb: 1, mbR: 32, mbN: 6, mbCar: 1, heat: 1, bloom: 1, sharp: 1, haze: 1, lens: 1, bright: 1, sat: 1, con: 1, vig: 1, grain: 1, warm: 0, close: 28, sh: 2048, map: 4096, cab: 1, half: 0, fly: 560, lod: 1 };
export const GFX = [
  ['Picture'],
  ['msaa', 'Smooth edges', { 0: 'Off', 2: '2×', 4: '4×' }],
  ['half', 'Textures', { 1: 'Half', 0: 'Full' }, 1],
  ['aniso', 'Road texture at an angle', { 1: 'Off', 4: '4×', 8: '8×', 16: '16×' }, 1],
  ['detail', 'Surface relief', { 0: 'Off', 1: 'On' }, 1],
  ['Depth of field'],
  ['dof', 'Blur', [0, 2.5, .1], OFF],
  ['dofF', 'Sharp up to', [15, 300, 5], m],
  ['dofC', 'Cockpit blur', [0, 3, .1], OFF],
  ['World'],
  ['lod', 'Level of detail (LOD)', [.5, 2.5, .05], pc],
  ['forest', 'Trees up to', [600, 3000, 100], m],
  ['trees', 'Number of trees', [.4, 1.6, .05], pc],
  ['close', 'Detailed trees up to', [12, 60, 1], m],
  ['grass', 'Grass up to', [0, 300, 10], v => v < 1 ? 'Off' : m(v)],
  ['near', 'Thickness of grass', [6, 50, 1], v => pc(v / 27)],
  ['Light and shadow'],
  ['sh', 'Car shadows', { 1024: 'Low', 2048: 'High', 4096: 'Ultra' }, 1],
  ['map', 'Landscape shadows', { 2048: 'Low', 4096: 'High' }, 1],
  ['cab', 'Shadows in the cockpit', { 0: 'Off', 1: 'On' }],
  ['air', 'Light shafts', [0, 2.5, .1], OFF],
  ['haze', 'Haze', [0, 3, .1], OFF],
  ['Motion blur'],
  ['mb', 'Strength', [0, 2, .1], OFF],
  ['mbR', 'Longest streak', [6, 40, 1], v => Math.round(v) + ' px'],
  ['mbN', 'Samples', { 4: '4', 6: '6', 8: '8' }],
  ['mbCar', 'Your own car', { 1: 'Always sharp', 0: 'By its movement' }],
  ['Effects'],
  ['bloom', 'Glow', [0, 2.5, .1], OFF],
  ['sharp', 'Sharpening', [0, 2, .1], OFF],
  ['heat', 'Shimmering hot air', [0, 2, .1], OFF],
  ['lens', 'Rain on the camera', [0, 2, .1], OFF],
  ['mirror', 'Mirror screen', { 0: 'Off', .5: 'Slow', 1: 'Smooth' }],
  ['fly', 'Spray, smoke and leaves', [150, 1000, 50], v => pc(v / 560), 1],
  ['rain', 'Raindrops', [300, 3000, 100], v => pc(v / 1300), 1],
  ['Colour'],
  ['bright', 'Brightness', [.6, 1.6, .05], pc],
  ['con', 'Contrast', [.8, 1.3, .01], pc],
  ['sat', 'Colour', [0, 1.7, .05], pc],
  ['warm', 'Warmth', [-1, 1, .1], v => Math.abs(v) < .05 ? 'Neutral' : (v > 0 ? '+' : '−') + Math.abs(Math.round(v * 100))],
  ['vig', 'Dark corners', [0, 2.5, .1], OFF],
  ['grain', 'Film grain', [0, 4, .1], OFF]
];
export const KEYS = GFX.filter(g => g.length > 1).map(g => g[0]);
// root: where to build. Q: the live values. on(key, needsReload): called after each change
export function panel(root, Q, on) {
  const all = []; for (const [k, name, spec, a, b] of GFX) {
    if (!name) { const h = document.createElement('h3'); h.textContent = k; root.append(h); continue; }
    const id = 'g-' + k, range = Array.isArray(spec), show = range ? a : null, re = range ? b : a, l = document.createElement(range ? 'label' : 'b'); l.textContent = name; if (re) { const s = document.createElement('small'); s.textContent = 'after reload'; l.append(s); } root.append(l);
    if (range) { const i = document.createElement('input'), o = document.createElement('output'); i.type = 'range'; i.id = l.htmlFor = id; [i.min, i.max, i.step] = spec; const put = () => { i.value = Q[k]; o.textContent = show(+Q[k]); }; i.oninput = () => { Q[k] = +i.value; o.textContent = show(Q[k]); on(k, re); }; all.push(put); put(); root.append(i, o); }
    else { const f = document.createElement('fieldset'), g = document.createElement('legend'); g.className = 'sr'; g.textContent = name; f.append(g); const keys = Object.keys(spec).sort((x, y) => k === 'half' ? y - x : x - y), put = () => { const near = keys.reduce((p, c) => Math.abs(c - Q[k]) < Math.abs(p - Q[k]) ? c : p); for (const v of keys) document.getElementById(id + v).checked = v === near; }; for (const v of keys) { const e = document.createElement('label'), i = document.createElement('input'), s = document.createElement('span'); i.type = 'radio'; i.name = id; i.id = id + v; s.textContent = spec[v]; i.onchange = () => { Q[k] = +v; on(k, re); }; e.append(i, s); f.append(e); } root.append(f); all.push(put); put(); }
  } return () => all.forEach(p => p());
}

// Resolution: automatic above a lowest frame rate, or locked by hand. P: {man, pct, fps, low}. least, most: what automatic may use.
// on(): called after each change. Returns a function that refreshes the line about what is happening right now.
export function resolution(root, P, { least, most, now }, on) {
  const add = (tag, o = {}, ...kids) => { const e = Object.assign(document.createElement(tag), o); e.append(...kids); root.append(e); return e; };
  add('h3', { textContent: 'Resolution' });
  const two = (id, name, key, labels) => { const b = add('b', { textContent: name }), f = add('fieldset', { id: 'f-' + id }, Object.assign(document.createElement('legend'), { className: 'sr', textContent: name })), r = labels.map((t, v) => { const l = document.createElement('label'), i = Object.assign(document.createElement('input'), { type: 'radio', name: 'g-' + id, id: 'g-' + id + v }), s = document.createElement('span'); s.textContent = t; i.onchange = () => { P[key] = !!v; put(); on(); }; l.append(i, s); f.append(l); return i; }); return { show: k => b.hidden = f.hidden = !k, put: () => r[+!!P[key]].checked = true }; };
  const line = (id, name, key, [min, max, step], text, k = 1) => { const l = add('label', { textContent: name, htmlFor: 'g-' + id }), i = add('input', { type: 'range', id: 'g-' + id, min, max, step }), o = add('output'); i.oninput = () => { P[key] = i.value / k; put(); on(); }; return { show: v => l.hidden = i.hidden = o.hidden = !v, put: () => { i.value = P[key] * k; o.textContent = text(P[key]); } }; };
  const mode = two('man', 'Mode', 'man', ['Automatic', 'Manual']), size = line('pct', 'Resolution', 'pct', [Math.round(least * 100), 100, 1], pc, 100), fps = line('fps', 'Minimum frame rate', 'fps', [30, 60, 1], v => v + ' fps'), low = two('low', 'If it drops below', 'low', ['Just warn me', 'Lower resolution']), note = add('p', { id: 'gRes' });
  const px = k => Math.round(innerWidth * k * (devicePixelRatio || 1)) + ' × ' + Math.round(innerHeight * k * (devicePixelRatio || 1));
  const say = () => { const n = now(), t = n.held ? 'The screen itself is held at half speed right now, as Low Power Mode does, so a lower resolution would not help.' : !P.man ? `Now ${pc(n.share)}, ${px(n.share)}. The picture gets as sharp as it can while staying above ${P.fps} fps, between ${pc(least)} and ${pc(most)} of the screen.` : P.low ? `Now ${pc(n.share)}, ${px(n.share)}. Your ${pc(P.pct)} is kept unless the frame rate falls below ${P.fps} fps; then it goes lower until there is room again.` : `Locked at ${pc(P.pct)}, ${px(P.pct)}. Below ${P.fps} fps the frame rate shows in the corner in yellow.`; const q = P.man && P.pct > most + .004 ? t + ' This is sharper than Automatic ever goes, so expect fewer frames.' : t; if (note.textContent !== q) note.textContent = q; };
  const put = () => { for (const r of [mode, size, fps, low]) r.put(); size.show(P.man); low.show(P.man); say(); }; put(); return say;
}
