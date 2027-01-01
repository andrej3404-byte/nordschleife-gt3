// How sharp the picture is drawn, as a share of the screen's own pixels.
// Automatic looks for the sharpest picture that stays above the lowest frame rate you allow. Manual keeps the share you set;
// there the lowest frame rate is either a warning or a safety net. Changes glide, so the picture never jumps or pumps.
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, FIXED = .35; // the part of a frame's work that does not depend on resolution
export class Governor {
  // trim: gives up a bit of scenery, false when there is nothing left to give
  constructor(trim) { this.trim = trim; this.a = []; this.tick = 16.7; this.now = this.goal = .5; this.top = 1; this.low = .3; this.soft = .42; this.fps = 60; this.on = true; this.cost = null; this.under = false; this.held = false; this.rest(); }
  rest() { this.a.length = 0; this.sum = 0; this.t = 0; this.at = -99; this.up = -99; this.bad = this.good = 0; this.calm = 2; this.cap = 9; this.capT = 0; this.test = null; this.held = false; }
  // settings changed: on = may move by itself
  set(o) { Object.assign(this, o); this.rest(); if (!this.on) { this.now = this.goal = this.top; return; } this.now = Math.min(this.now, this.top); let g = Math.min(this.goal, this.top); const c = this.cost; if (c) { const want = this.fit(c.m, c.s, this.want()); if (want < g || c.m > this.tick * 1.04) g = want; } this.goal = clamp(g, this.low, this.top); }
  want() { return Math.max(1000 / this.fps * .92, this.fps > 950 / this.tick ? this.tick * .95 : 0); } // milliseconds to aim for
  fit(m, s, want) { return s * Math.sqrt(Math.max(.1, (want / m - FIXED) / (1 - FIXED))); }
  glide(dt) { const d = this.goal - this.now; if (!d) return; if (Math.abs(d) < .0015) this.now = this.goal; else this.now += d * (1 - Math.exp(-dt * (d < 0 ? 5 : 1.7))); }
  // one frame took ms
  frame(ms) {
    this.t += ms / 1000; if (Math.abs(this.goal - this.now) > .004) { this.a.length = 0; this.sum = 0; return; }
    this.a.push(ms); this.sum += ms; const n = this.a.length; if (n < 24 || this.sum < 700) return;
    const a = this.a.sort((x, y) => x - y), k = n - Math.ceil(n * .06), lo = a[n * .1 | 0]; let m = 0, late = 0; for (let i = 0; i < k; i++) m += a[i] / k; if (lo > 6 && lo < this.tick) this.tick = Math.max(8.2, lo); for (const v of a) if (v > this.tick * 1.45) late++; this.a = []; this.sum = 0; this.judge(m, lo, late);
  }
  judge(m, lo, late) {
    const T = 1000 / this.fps, R = this.tick, most = Math.max(T * .975, R * 1.035), even = lo > R * 1.85 && m < R * 2.15 && T < R * 1.9; this.cost = { m, s: this.now }; this.under = m > Math.max(T * 1.015, R * 1.06);
    if (!this.on) return; if (this.held) { if (lo > R * 1.7) return; this.held = false; }
    if (this.test) { // was it the display? Low Power Mode shows every frame twice, however little there is to draw
      const s = this.test; this.test = null; if (even) { this.goal = s; this.held = true; return; } this.goal = clamp(this.fit(m, this.now, this.want()), this.low, s * .97); this.at = this.t; return;
    }
    if (m > most || this.fps > 950 / R && late > 3) {
      this.good = 0; if (++this.bad < 2 && m < T * 1.07) return; if (even && this.bad < 3) { if (this.bad === 2) { this.test = this.now; this.goal = this.low; } return; } this.bad = 0;
      if (this.t - this.up < 14) { this.calm = Math.min(40, this.calm * 2); this.cap = this.now; this.capT = this.t + this.calm * 3; }
      const s = this.now; if (s <= this.soft + .004 && this.trim()) { this.at = this.t; return; }
      let g = Math.min(this.fit(m, s, this.want()), s - .012); g = Math.max(g, s * .7); if (s > this.soft + .004) g = Math.max(g, this.soft); this.goal = Math.max(this.low, g); this.at = this.t; return;
    }
    this.bad = 0; const room = m < T * .87, sat = m < R * 1.03 && late < 2; if (!(room || sat) || this.now >= this.top) { this.good = 0; return; }
    if (++this.good < 2 || this.t - this.at < this.calm) return; let g = room ? Math.min(this.fit(m, this.now, this.want()), this.now * 1.09) : this.now + .016; if (this.t < this.capT) g = Math.min(g, this.cap - .012); if (g < this.now + .008) return;
    if (this.t - this.up > 30) this.calm = Math.max(2, this.calm * .7); this.goal = Math.min(this.top, g); this.at = this.up = this.t; this.good = 0;
  }
}
