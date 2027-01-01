// Real recordings only: seven steady-rev loops of flat-plane V8s, tyres, wind, gravel, impacts, birds.
import { fetchBuf } from './assets.js';
const RPM = [1088, 1656, 2938, 4253, 6697, 7166, 8038], NM = ['e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7'];
export const TRACKS = [['night', 'Night Driving', 'HoliznaCC0'], ['dizzy', 'Dizzy Racing', 'Zane Little'], ['fifty', '50 Over the Speed Limit', 'HoliznaCC0'], ['giga', 'Giga Metal', 'Loyalty Freak Music'], ['snow', 'Snowboard Rock', 'Loyalty Freak Music'], ['super', 'Super Metal', 'Loyalty Freak Music'], ['ultra', 'Ultra Metal', 'Loyalty Freak Music']];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
// Move a sound control only when it really changes; dozens of repeated commands a frame keep the audio thread on its slow path.
const to = (p, v, t, tc, tol = .004) => { const o = p.last; if (o !== undefined && Math.abs(v - o) <= tol * Math.max(1e-3, Math.abs(o)) && (v !== 0 || o === 0)) return; p.last = v; p.setTargetAtTime(v, t, tc); };
// Nature around the standing car. Nothing here is a loop: each bird is a set of real calls, and who sings, where, how far away, which call comes next and
// how long it stays silent is drawn anew. A call only comes back once all the others of that bird have had their turn.
// Where each call is in calls.mp3: start and length in seconds.
const CALLS = {whistler:[[0.08,1.1],[1.27,1.16],[2.52,1.03],[3.64,1.33],[5.06,1.17],[6.32,1.32],[7.73,1.35],[9.17,1.12],[10.38,1.18],[11.65,1.56],[13.3,1.21],[14.6,1.25],[15.94,1.14],[17.17,1.2],[18.46,1.47],[20.02,1.1]],triller:[[21.21,1.83],[23.13,1.61],[24.83,1.72],[26.64,1.74],[28.47,1.74]],warbler:[[30.3,0.54],[30.93,1.4],[32.42,0.4],[32.91,1.41],[34.41,0.99],[35.49,0.4],[35.98,0.81],[36.88,1.16]],flock:[[38.13,1.72],[39.94,1.87],[41.9,1.53],[43.52,1.52],[45.13,1.28]],scold:[[46.5,0.56],[47.15,1.88],[49.12,1.47]],clear:[[50.68,0.67],[51.44,1.23]],pecker:[[52.76,0.77],[53.62,0.86],[54.57,0.72],[55.38,0.8]],crow:[[56.27,0.576],[56.936,1.07],[58.096,1.33],[59.516,1.33],[60.936,1.18],[62.206,1.28]]};
// bird: fewest and most calls in a row, shortest and longest pause between them, how often it turns up, loudness
const BIRDS = { whistler: [3, 8, 2.6, 7.5, 5, .9], triller: [1, 3, 3.5, 9, 2, .6], warbler: [4, 8, .5, 3, 4, .8], flock: [1, 3, 2, 7, 2, .6], scold: [1, 2, 2, 5, 1, .55], clear: [1, 2, 1.6, 5, 1.2, .9], pecker: [1, 3, 5, 12, 1.2, .8], crow: [2, 5, .6, 4, 1.2, .45] };
const rnd = (a, b) => a + Math.random() * (b - a);
class Wild {
  constructor() { this.now = []; this.past = []; this.t = -1; this.beds = {}; this.birds = []; this.bird = 0; this.bag = {}; this.rest = {}; this.heard = -99; }
  // what begins at moment t. All pieces of a film that ask for the same moment get the same answer.
  at(t, beds, birds, buf) {
    if (t === this.t) return this.now; this.t = t; const O = this.now = []; this.past = this.past.filter(e => t < e.at + e.len / e.rate);
    // rain and rustling leaves: long stretches from random places, faded into one another
    for (const [to, b, max] of beds) { const q = this.beds[to] ||= { next: 0, off: -99 }; if (t < q.next) continue; const D = buf[b].duration - .1, len = Math.min(D * .7, rnd(.6, 1) * max), rate = rnd(.94, 1.06), fade = len * .25; let off = rnd(0, D - len); if (Math.abs(off - q.off) < D * .1) off = (off + D * .15) % (D - len); O.push({ to, b, at: t, off, len, rate, v: 1, fade }); q.off = off; q.next = t + len / rate - fade; }
    if (birds) {
      if (t - this.heard > 5) { this.birds.length = 0; this.bird = t + rnd(.2, 2.5); } this.heard = t;
      if (t >= this.bird) { this.bird = t + rnd(3, 15); if (this.birds.length < 3) { const L = Object.keys(BIRDS).filter(k => t >= (this.rest[k] || 0) && !this.birds.some(q => q.k === k)); if (L.length) { let w = L.reduce((a, k) => a + BIRDS[k][4], 0) * Math.random(); const k = L.find(k => (w -= BIRDS[k][4]) <= 0) || L[0], B = BIRDS[k], far = Math.random(); this.rest[k] = t + 1e3 / (CALLS[k].length + 6); /* a bird with few calls stays away longer */ const left = Math.round(rnd(B[0], B[1])); this.deal(k, left); this.birds.push({ k, left, next: t + rnd(0, .6), pan: rnd(-.9, .9), rate: rnd(.95, 1.05), v: B[5] * (1 - .8 * far), lp: 12000 - 8500 * far }); } } }
      for (const q of this.birds) if (t >= q.next) { const B = BIRDS[q.k], c = CALLS[q.k][this.draw(q.k)], rate = q.rate * rnd(.985, 1.015); O.push({ to: 'wild', b: 'calls', at: t, off: c[0], len: c[1], rate, v: q.v * rnd(.7, 1.05), pan: q.pan, lp: q.lp, fade: .012 }); q.next = t + c[1] / rate + rnd(B[2], B[3]); q.left--; }
      this.birds = this.birds.filter(q => q.left > 0);
    }
    this.past.push(...O); return O;
  }
  // enough different calls for a whole song: first those not heard yet, then the ones longest ago, the latest at the very end
  deal(k, need) { const n = CALLS[k].length, b = this.bag[k] ||= { L: [], old: [] }; if (b.L.length >= need) return; const used = [...Array(n).keys()].filter(i => !b.L.includes(i)).sort((x, y) => b.old.lastIndexOf(x) - b.old.lastIndexOf(y)), h = used.length + 1 >> 1, mix = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0;[a[i], a[j]] = [a[j], a[i]]; } return a; }; b.L = [...mix(used.slice(h)), ...mix(used.slice(0, h)), ...mix(b.L)]; b.old = b.old.slice(-2 * n); }
  draw(k) { this.deal(k, 1); const b = this.bag[k], c = b.L.pop(); b.old.push(c); return c; }
}
export class Sound {
  constructor() { this.raw = {}; this.buf = {}; this.vol = { fx: .9, music: .45 }; this.track = 0; }
  async fetch() { const f = [...NM.map(n => n + '.wav'), 'squeal.wav', 'wind.wav', 'gravel.wav', 'roll.wav', 'pop1.mp3', 'pop2.mp3', 'pop3.mp3', 'pop4.mp3', 'crash1.mp3', 'crash2.mp3', 'thud.mp3', 'start.mp3', 'calls.mp3', 'leaves.mp3', 'rain.wav', 'storm.wav', 'thun1.mp3', 'thun2.mp3', 'thun3.mp3', 'splash1.mp3', 'splash2.mp3']; await Promise.all(f.map(async n => { this.raw[n.split('.')[0]] = await fetchBuf('sound/' + n); })); }
  // must run inside a tap
  unlock() {
    if (this.ctx) { this.ctx.resume(); return this.up; } try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { }
    const C = this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); C.resume(); const g = this._desk(0);
    this.el = new Audio(); this.el.preload = 'none'; this.el.addEventListener('ended', () => this.next()); try { C.createMediaElementSource(this.el).connect(this.mus); } catch { }
    document.addEventListener('visibilitychange', () => { if (document.hidden) { C.suspend(); this.el.pause(); } else { C.resume(); if (this.playing) this.el.play().catch(() => 0); } });
    return this.up = this._build(g);
  }
  _desk(v) { const C = this.ctx, g = (v, to) => { const n = C.createGain(); n.gain.value = v; n.connect(to); return n; }; this.comp = C.createDynamicsCompressor(); this.comp.threshold.value = -14; this.comp.ratio.value = 5; this.comp.attack.value = .004; this.comp.release.value = .16; this.make = C.createGain(); this.make.gain.value = 1.42; this.comp.connect(this.make).connect(C.destination); this.fx = g(v, this.comp); this.mus = g(this.vol.music * .55, this.comp); this.ui = g(.8, this.comp); return g; }
  get now() { return this.clock ?? this.ctx.currentTime; } // a film has its own clock
  async _build(g) {
    const C = this.ctx; await Promise.all(Object.entries(this.raw).map(async ([k, b]) => { this.buf[k] = await C.decodeAudioData(b.slice(0)); })); this.raw = {}; this._wire(g);
  }
  _wire(g) {
    const C = this.ctx; this.me = this._engine(g, true); this.others = [0, 1, 2].map(() => this._engine(g, false)); const loop = (n, v = 0) => { const s = C.createBufferSource(); s.buffer = this.buf[n]; s.loop = true; const f = C.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 9000; const a = g(v, this.fx); s.connect(f).connect(a); s.start(0, Math.random() * 2); return { s, f, a }; };
    this.sq = loop('squeal'); this.sq2 = loop('squeal'); this.wind = loop('wind'); this.roll = loop('roll'); this.grav = loop('gravel'); this.kerb = loop('gravel'); const bed = () => { const f = C.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 9000; const a = g(0, this.fx); f.connect(a); return { f, a }; }; this.rainA = bed(); this.rainB = bed(); this.wood = bed(); this.wild = bed(); this.nature ||= new Wild(); this.hiss = loop('rain'); this.ready = true;
  }
  _engine(g, own) {
    const C = this.ctx, out = g(0, this.fx), pan = C.createStereoPanner ? C.createStereoPanner() : null, lp = C.createBiquadFilter(), pk = C.createBiquadFilter(), hs = C.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6000; lp.Q.value = .5; pk.type = 'peaking'; pk.frequency.value = 170; pk.Q.value = .8; pk.gain.value = own ? 5 : 1; hs.type = 'highshelf'; hs.frequency.value = 2600; hs.gain.value = 0; lp.connect(pk); pk.connect(hs); if (pan) { hs.connect(pan); pan.connect(out); } else hs.connect(out);
    const L = NM.map((n, i) => { const s = C.createBufferSource(); s.buffer = this.buf[n]; s.loop = true; const a = C.createGain(); a.gain.value = 0; s.connect(a).connect(lp); s.start(0, Math.random() * s.buffer.duration); return { s, a, r: RPM[i] }; }); return { out, pan, lp, pk, hs, L };
  }
  // a sound nobody can hear is unplugged, so its loops and filters cost nothing; plugged back in the moment it is needed
  _live(o, node, v, t) { if (this.clock != null) return true; if (v > 1e-4) { o.quiet = 0; if (o.cut) { o.cut = false; node.connect(this.fx); } return true; } o.quiet ||= t; if (!o.cut && t - o.quiet > .8) { o.cut = true; node.disconnect(); } return !o.cut; }
  _drive(E, rpm, load, vol, lpHz, pan, dop = 1) {
    if (!this._live(E, E.out, vol, this.now)) return; const t = this.now, k = Math.max(.025, this.lag || 0), r = clamp(rpm, 700, 8400); let hi = RPM.findIndex(x => x >= r); if (hi < 0) hi = 6; const lo = Math.max(0, hi - 1); const f = hi === lo ? 1 : clamp((Math.log(r) - Math.log(RPM[lo])) / (Math.log(RPM[hi]) - Math.log(RPM[lo])), 0, 1), w = f * f * (3 - 2 * f);
    for (let i = 0; i < 7; i++) { const q = E.L[i], g = i === hi && i === lo ? 1 : i === hi ? Math.sin(w * Math.PI / 2) : i === lo ? Math.cos(w * Math.PI / 2) : 0; to(q.a.gain, g, t, k); if (g > .001) to(q.s.playbackRate, r / q.r * dop, t, Math.max(.012, this.lag || 0), .0008); }
    to(E.out.gain, vol, t, .03); to(E.lp.frequency, lpHz, t, .04, .01); to(E.hs.gain, -9 + load * 11, t, .04, .01); if (E.pan) to(E.pan.pan, clamp(pan, -1, 1), t, .04, .02);
  }
  // one piece of nature; late: how much of it is already over, for the next piece of a film
  _call(e, late = 0) {
    const C = this.ctx, t = this.now, L = e.len / e.rate, end = t + L - late, F = e.fade, v = e.v; if (L - late < .05) return; const s = C.createBufferSource(), g = C.createGain(), G = g.gain; s.buffer = this.buf[e.b]; s.playbackRate.value = e.rate;
    const shape = x => x < F ? Math.sin(x / F * Math.PI / 2) : x > L - F ? Math.sin(Math.max(0, L - x) / F * Math.PI / 2) : 1; G.setValueAtTime(v * shape(late), t); // equal loudness while one piece fades into the next
    for (const x of [F / 2, F, L - F, L - F / 2, L]) if (x > late + .002) G.linearRampToValueAtTime(v * shape(x), t + x - late);
    s.connect(g); let n = g; if (e.lp) { const f = C.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = e.lp; n.connect(f); n = f; if (C.createStereoPanner) { const p = C.createStereoPanner(); p.pan.value = e.pan; n.connect(p); n = p; } } n.connect(this[e.to].f); s.start(t, e.off + late * e.rate, e.len - late * e.rate);
  }
  one(n, v = 1, rate = 1, pan = 0, bus) { if (!this.ready || !this.buf[n]) return; const C = this.ctx, s = C.createBufferSource(); s.buffer = this.buf[n]; s.playbackRate.value = rate; const g = C.createGain(); g.gain.value = v; s.connect(g); if (C.createStereoPanner) { const p = C.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(bus || this.fx); } else g.connect(bus || this.fx); s.start(this.clock ?? 0); return s; }
  mute(on) { if (this.ctx) this.fx.gain.setTargetAtTime(on ? 0 : this.vol.fx, this.ctx.currentTime, .12); }
  setVol(k, v) { this.vol[k] = v; if (!this.ctx) return; const t = this.ctx.currentTime; if (k === 'music') this.mus.gain.setTargetAtTime(v * .55, t, .05); else if (!this.quiet) this.fx.gain.setTargetAtTime(v, t, .05); }
  frame(car, cam, view, others, dt) {
    if (!this.ready) return; const t = this.now, in_ = view === 'cockpit', still = view === 'track', th = car.throttle, sp = Math.abs(car.vx), W = car.wheels; const load = this.load = (this.load || 0) + (clamp(th * 1.05, 0, 1) - (this.load || 0)) * Math.min(1, dt * 18); const cut = car.cut > 0 ? .45 : 1;
    const rn = car.rpm / 8000; let far = 1, px = 0, dop = 1, air = 1e5; if (still) { const e = cam.matrixWorld.elements, cp = cam.position, dx = car.p[0] - cp.x, dy = car.p[1] - cp.y, dz = car.p[2] - cp.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) + .01; far = clamp(13 / (d + 9), 0, 1.1); px = (dx * e[0] + dy * e[1] + dz * e[2]) / d * .8; dop = clamp(343 / (343 + (car.v[0] * dx + car.v[1] * dy + car.v[2] * dz) / d), .78, 1.3); air = clamp(14000 - d * 55, 1400, 14000); } this.far = far;
    this._drive(this.me, car.rpm, load, (.34 + .42 * load + .20 * rn) * cut * (in_ ? .78 : .95) * far, Math.min(air, in_ ? 1500 + 3200 * load + 1800 * rn : 2600 + 9000 * load + 2500 * rn), px, dop); const pk = in_ ? 7 : 3; if (pk !== this.pk0) { this.pk0 = pk; this.me.pk.gain.setValueAtTime(pk, t); }
    // lifting off at high revs: unburnt fuel in the exhaust
    if (this.pl > .6 && th < .15 && car.rpm > 5200) this.popT = .5; this.pl = th; if (this.popT > 0) { this.popT -= dt; if (Math.random() < dt * 9) this.one('pop' + (1 + Math.random() * 4 | 0), (in_ ? .16 : .3) * (.5 + Math.random() * .6), .85 + Math.random() * .4); }
    if (car.shifted > 0) { this.one('thud', in_ ? .34 : .18, 1.5); if (Math.random() < .7) this.one('pop' + (1 + Math.random() * 4 | 0), in_ ? .14 : .28, 1.15); } else if (car.shifted < 0) this.one('thud', in_ ? .28 : .14, 1.25);
    // tyres, wind and rivals every other frame is plenty
    this.odd = !this.odd; if (car.hit > 1.2) this._bang(car, t); if (this.odd) return;
    let sl = 0, sr = 0, gr = 0, kb = 0, lat = 0; for (const w of W) { const hard = w.surf < 3 && w.Fz > 400; if (hard) { const x = clamp((w.slip - .82) * .9, 0, 1) * (1 - .8 * (this.wetK || 0)) * clamp(w.slipSpeed / 3, 0, 1); if (w.side > 0) sl = Math.max(sl, x); else sr = Math.max(sr, x); } if (w.surf >= 3) gr += .25; if (w.surf === 1) kb += .25; lat = Math.max(lat, w.slipSpeed); }
    const set = (o, v, r, f) => { if (!this._live(o, o.a, v, t)) return; to(o.a.gain, v, t, .045); if (r) to(o.s.playbackRate, r, t, .06); if (f) to(o.f.frequency, f, t, .06, .01); }; const q = (in_ ? .5 : .75) * (still ? far : 1); set(this.sq, Math.max(sl, sr) * q, .82 + clamp(lat / 26, 0, .42), in_ ? 3200 : 7000); set(this.sq2, Math.min(sl, sr) * q * .7, .7 + clamp(lat / 30, 0, .35), in_ ? 2600 : 6000);
    set(this.wind, still ? .03 : clamp(sp / 75, 0, 1) ** 2 * (in_ ? .55 : .7), .8 + sp / 130, in_ ? 1500 + sp * 30 : 5000); set(this.roll, clamp(sp / 60, 0, 1) * (in_ ? .55 : .38) * (still ? far * far : 1), .6 + sp / 90, in_ ? 900 + sp * 14 : 2600); set(this.grav, gr * clamp(sp / 14, 0, 1) * .95, .7 + sp / 90, 5000); set(this.kerb, kb * clamp(sp / 12, 0, 1) * 1.1, .34 + sp / 160, 900);
    if (car.scrape > 4 && t > (this.nextScr || 0)) { this.nextScr = t + .3; this.one('crash2', .22, .7 + Math.random() * .5); }
    // nearest rivals, with distance, side and doppler
    const e = cam.matrixWorld.elements, cp = cam.position; const N = this.nr || (this.nr = []); N.length = 0; for (let i = 0; i < others.length; i++) { const o = others[i], q = o.ear || (o.ear = { o }), dx = o.p[0] - cp.x, dy = o.p[1] - cp.y, dz = o.p[2] - cp.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) + .01; q.d = d; q.x = (dx * e[0] + dy * e[1] + dz * e[2]) / d; q.rv = (still ? o.v[0] * dx + o.v[2] * dz : (o.v[0] - car.v[0]) * dx + (o.v[2] - car.v[2]) * dz) / d; N.push(q); } N.sort(this.byD || (this.byD = (a, b) => a.d - b.d));
    for (let i = 0; i < 3; i++) { const E = this.others[i], n = N[i]; if (!n || n.d > 260) { if (this._live(E, E.out, 0, t)) to(E.out.gain, 0, t, .1); continue; } const v = clamp(7 / (n.d + 3), 0, 1.0) * (in_ ? .42 : .8) * (.55 + .45 * n.o.throttle); this._drive(E, n.o.rpm, n.o.throttle, v, clamp(9000 - n.d * 40, 900, 9000) * (in_ ? .4 : 1), n.x * .85, clamp(343 / (343 + n.rv), .8, 1.25)); }
  }
  _bang(car, t) { if (t > (this.nextHit || 0)) { this.nextHit = t + .22; const h = clamp(car.hit / 14, .12, 1); this.one(car.hit > 7 ? 'crash1' : car.hit > 3 ? 'crash2' : 'thud', h * 1.1, .9 + Math.random() * .2); } }
  weather(wx, view, car, dt) { // rain on the roof when you sit inside, all around you when you do not; water hissing off the tyres
    if (!this.ready) return; const t = this.now, r = wx.v[1], in_ = view === 'cockpit', sp = car ? Math.abs(car.vx) : 0, set = (o, v, f, p) => { if (!this._live(o, o.a, v, t)) return; to(o.a.gain, v, t, .25); to(o.f.frequency, f, t, .25, .01); if (p) to(o.s.playbackRate, p, t, .2); };
    set(this.rainA, clamp(r * 1.5, 0, 1) * (in_ ? .42 : .34), in_ ? 2400 : 9000); set(this.rainB, clamp((r - .4) * 1.6, 0, 1) * (in_ ? .55 : .5), in_ ? 1900 : 8000); set(this.hiss, wx.wet * clamp(sp / 45, 0, 1) * (in_ ? .42 : .55), 1200 + sp * 50, .75 + sp / 90); const d = wx.due(dt); if (d != null) this.one('thun' + (1 + Math.random() * 3 | 0), .35 + .75 * d, .85 + .25 * d); 
    // no bird sings in the rain; once you drive, the engine drowns out the forest
    const calm = car ? clamp(1 - sp / 12, 0, 1) * .8 : 1, wood = calm * (in_ ? .3 : .5) * (1 - clamp(r * 1.5, 0, 1) * .6), song = wx.v[1] > .25 || wx.v[0] > .9 ? 0 : calm * (in_ ? .3 : .48); set(this.wood, wood, in_ ? 1800 : 9000); set(this.wild, song, in_ ? 2600 : 16000);
    const B = this.bedL ||= []; B.length = 0; if (r > .001) B.push(['rainA', 'rain', 9]); if (r > .4) B.push(['rainB', 'storm', 9]); if (wood > .001) B.push(['wood', 'leaves', 20]); for (const e of this.nature.at(this.from === undefined ? t : this.from + t, B, song > .001, this.buf)) this._call(e);
  }
  splash(k, in_) { const t = this.ctx ? this.now : 0; if (!this.ready || t < (this.nextSp || 0)) return; this.nextSp = t + .11; this.one('splash' + (1 + Math.random() * 2 | 0), k * (in_ ? .6 : .5), .8 + Math.random() * .4, 0); }
  idle() { if (!this.ready) return; const t = this.ctx.currentTime; for (const E of [this.me, ...this.others]) to(E.out.gain, 0, t, .1); for (const o of [this.sq, this.sq2, this.wind, this.roll, this.grav, this.kerb, this.hiss]) to(o.a.gain, 0, t, .1); }
  play(i = this.track) { if (!this.ctx) return; this.track = (i + TRACKS.length) % TRACKS.length; this.el.src = 'assets/music/' + TRACKS[this.track][0] + '.mp3'; this.playing = true; this.el.play().catch(() => { }); this.onTrack?.(TRACKS[this.track]); }
  next() { let i = this.track + 1; if (i % TRACKS.length === 0) i = 1; this.play(i); }
  stop() { this.playing = false; this.el?.pause(); }
}

// The sound of a film: the same loops, filters and mixing desk, worked out faster or slower than real time. It is made in pieces of ten seconds that
// overlap by half a second and are faded into one another, so a long film never has to be in memory as a whole.
const SR = 48000, PART = 10, LAP = .5, PRE = .3;
export class Tape {
  constructor(snd, out, gap = 1 / 60) { this.src = snd; this.out = out; this.gap = gap; this.live = []; this.n = 0; this.t = 0; this.q = Promise.resolve(); this.tail = null; this.nature = new Wild(); }
  _part() { const k = this.n++, o = Object.create(Sound.prototype), from = k * PART - PRE; Object.assign(o, { raw: {}, buf: this.src.buf, vol: { ...this.src.vol }, ctx: new OfflineAudioContext(2, Math.round((PRE + PART + LAP) * SR), SR), clock: 0, lag: this.gap > .02 ? this.gap * .7 : 0, from, k, nature: this.nature, wetK: this.src.wetK }); o._wire(o._desk(o.vol.fx)); this.live.push(o); o.late = true; return o; }
  // all pieces this moment belongs to
  at(t) { this.t = t; while (this.n * PART - PRE <= t) this._part(); while (this.live.length && t > this.live[0].from + PRE + PART + LAP) this._done(this.live.shift()); for (const o of this.live) { o.clock = Math.max(0, t - o.from); if (o.late) { o.late = false; const T = o.from + o.clock; for (const e of this.nature.past) if (T < e.at + e.len / e.rate) o._call(e, T - e.at); } } }
  frame(...a) { for (const o of this.live) o.frame(...a); }
  weather(wx, ...a) { const d = wx.due; let first = true, v; for (const o of this.live) { wx.due = dt => first ? (first = false, v = d.call(wx, dt)) : v; o.weather(wx, ...a); } delete wx.due; }
  splash(...a) { for (const o of this.live) o.splash(...a); }
  one(...a) { for (const o of this.live) o.one(...a); }
  set wetK(v) { for (const o of this.live) o.wetK = v; }
  mute() { }
  _done(o, len) { const r = o.ctx.startRendering(); this.q = this.q.then(async () => { const b = await r, a = Math.round(PRE * SR), n = Math.round((len ?? PART) * SR), m = Math.round(LAP * SR), C = [0, 1].map(i => b.getChannelData(Math.min(i, b.numberOfChannels - 1))), L = C.map(c => c.slice(a, a + n)); if (this.tail) for (let i = 0; i < 2; i++) { const w = Math.min(m, n); for (let j = 0; j < w; j++) { const k = j / m * Math.PI / 2; L[i][j] = L[i][j] * Math.sin(k) + this.tail[i][j] * Math.cos(k); } } this.tail = C.map(c => c.slice(a + n, a + n + m)); this.out(L[0], L[1]); }); this.q.catch(() => 0); }
  async end(t) { while (this.live.length) { const o = this.live.shift(), a = o.k * PART; if (t > a) this._done(o, Math.min(PART, t - a)); } await this.q; }
}
