// GT3 vehicle model: rigid body on four corners, each with its own unsprung
// mass, tyre spring, damper, anti-roll bar and a combined-slip tyre. The
// numbers are those of a 5.4 l V8 front-engined GT3 car.
export const SPEC = {
  mass: 1425, Ixx: 620, Iyy: 2150, Izz: 1900,           // roll, yaw, pitch
  a: 1.418, b: 1.282, hcg: .455, track: [.85, .845], radius: [.34, .3525],
  spring: [176e3, 158e3], bump: [8600, 7800], rebound: [13200, 12200], arb: [105e3, 30e3],
  unsprung: 46, tyreK: 292e3, tyreC: 900, travel: .062, stop: .027, stopK: 2e7, // rubber stops: soft at first, then hard, 1 cm below where the car sits
  clA: 3.05, cdA: 1.08, aeroFront: .44,
  brake: [4300, 3150], steerMax: .46, steerRatio: 13.2,
  gears: [10.75, 7.95, 6.2, 5.05, 4.26, 3.68], finalEff: .93, reverse: 11,
  idle: 1100, limiter: 7950, shiftUp: 7700, engineI: .135,
  torque: [[0, 120], [1000, 300], [2000, 392], [3000, 452], [4000, 505], [5000, 548], [6000, 566], [6500, 564], [7000, 552], [7400, 532], [7800, 496], [8200, 430]],
  mu: [1.66, 1.70], loadSens: .105, Fz0: 3600, peakSlipA: .108, peakSlipK: .095, C: 1.47
};
const GRIP = [1, .95, .93, .58, .46, .68, .50], DRAG = [0, 0, 0, .16, .045, .010, .075], ROUGH = [0, 0, .001, .012, .014, .006, .016]; // road, kerb, paving, gravel trap, grass, farm track, field
const G = 9.81, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const BODY = [[.92, -.33, 2.2], [-.92, -.33, 2.2], [.92, -.33, -2.2], [-.92, -.33, -2.2], [.55, .76, .1], [-.55, .76, .1], [.5, .7, -1], [-.5, .7, -1], [.9, .3, 1.9], [-.9, .3, 1.9], [.9, .5, -2.1], [-.9, .5, -2.1]];
const RPM = 60 / (2 * Math.PI);

export function engineTorque(rpm) {
  const t = SPEC.torque; if (rpm <= 0) return t[0][1];
  for (let i = 1; i < t.length; i++) if (rpm < t[i][0]) { const a = t[i - 1], b = t[i]; return a[1] + (b[1] - a[1]) * (rpm - a[0]) / (b[0] - a[0]); }
  return 0;
}
// normalised tyre curve: rises to 1 at slip 1, then falls away
// Math.hypot is many times slower than a square root and leaves garbage behind
const H2 = (a, b) => Math.sqrt(a * a + b * b), H3 = (a, b, c) => Math.sqrt(a * a + b * b + c * c), H4 = (a, b, c, d) => Math.sqrt(a * a + b * b + c * c + d * d);
const Bn = Math.tan(Math.PI / 2 / SPEC.C);
const curve = s => Math.sin(SPEC.C * Math.atan(Bn * s));

export class Car {
  constructor(track) {
    this.T = track; // doubles from the start, so engines keep these as plain numbers
    this.p = [0, 0, 0]; this.v = [0, 0, 0]; this.w = [0, 0, 0]; // world pos/vel, body angular velocity
    this.q = [0, 0, 0, 1]; this.R = new Float64Array(9);
    this.wheels = [0, 1, 2, 3].map(i => ({
      i, front: i < 2, side: i % 2 ? -1 : 1, // LF RF LR RR, left is +x
      x: (i % 2 ? -1 : 1) * SPEC.track[i >> 1], z: i < 2 ? SPEC.a : -SPEC.b, r: SPEC.radius[i >> 1],
      c: .02, cv: 0, om: 0, sa: 0, sk: 0, Fz: 3500, Fx: 0, Fy: 0, slip: 0, slipSpeed: 0, surf: 0, s: 0, d: 0, y: 0, steer: 0, rot: 0, abs: 1, temp: 78, load: 0, pen: 0, lastPen: NaN, grip: 1
    }));
    this.engine = 1100 / RPM; this.gear = 1; this.shiftT = 0; this.nextGear = 1; this.throttle = 0; this.tc = 1;
    this.inp = { steer: 0, throttle: 0, brake: 0, hand: 0 };
    this.assist = { abs: true, tc: true, stability: .0, auto: true, steerHelp: true, caster: 0 };
    this.s = 0; this.d = 0; this.lap = { s: 0, d: 0, tx: 0, tz: 1 }; this.hit = 0; this.scrape = 0; this.draft = 0; this.speed = 0; this.vx = 0; this.vy = 0; this.steer = 0; this.cut = 0; this.ax = 0; this.ay = 0; this.air = 0; this.locked = false; this.damage = 0; this.gripScale = 1;
    this._o = { s: 0, d: 0, tx: 0, tz: 1 }; this._c = { s: 0, d: 0, tx: 0, tz: 1 }; this._F = [0, 0, 0]; this._M = [0, 0, 0];
  }

  place(s, d, speed = 0, yawOff = 0) {
    const T = this.T, o = {}; T.pos(s, d, o);
    const slope = (T.height(s + 1.4, d) - T.height(s - 1.4, d)) / 2.8, bank = (T.height(s, d + .8) - T.height(s, d - .8)) / 1.6;
    // body axes: x left, y up, z forward
    const yaw = Math.atan2(o.tx, o.tz) + yawOff, pitch = -Math.atan(slope), roll = -Math.atan(bank);
    this.q = qmul(qmul(axis(0, 1, 0, yaw), axis(1, 0, 0, pitch)), axis(0, 0, 1, roll)); this._mat();
    const h = SPEC.hcg - .002;
    this.p = [o.x, o.y + h, o.z]; const f = [this.R[2], this.R[5], this.R[8]];
    this.v = f.map(c => c * speed); this.w = [0, 0, 0]; this.s = s; this.d = d; this.lap.s = s;
    for (const w of this.wheels) { w.c = (w.front ? 3320 : 3670) / SPEC.spring[w.front ? 0 : 1]; w.cv = 0; w.om = speed / w.r; w.sa = w.sk = 0; w.s = s; w.abs = 1; w.lastPen = NaN; }
    this.gear = 1; if (speed > 5) { for (let g = 1; g <= 6; g++) { this.gear = g; if (speed / SPEC.radius[1] * SPEC.gears[g - 1] * RPM < 6800) break; } }
    this.nextGear = this.gear; this.shiftT = 0; this.engine = Math.max(1100 / RPM, speed / SPEC.radius[1] * SPEC.gears[this.gear - 1]); this.hit = this.scrape = 0; this.steer = 0; this._read();
  }
  _mat() {
    const Q = this.q, x = Q[0], y = Q[1], z = Q[2], w = Q[3], R = this.R;
    R[0] = 1 - 2 * (y * y + z * z); R[1] = 2 * (x * y - z * w); R[2] = 2 * (x * z + y * w);
    R[3] = 2 * (x * y + z * w); R[4] = 1 - 2 * (x * x + z * z); R[5] = 2 * (y * z - x * w);
    R[6] = 2 * (x * z - y * w); R[7] = 2 * (y * z + x * w); R[8] = 1 - 2 * (x * x + y * y);
  }
  _read() {
    const R = this.R, v = this.v; this.vx = v[0] * R[2] + v[1] * R[5] + v[2] * R[8]; this.vy = v[0] * R[0] + v[1] * R[3] + v[2] * R[6]; this.speed = H3(v[0], v[1], v[2]);
    this.rpm = this.engine * RPM;
  }
  shift(dir) {
    if (this.shiftT > 0) return false; const g = this.gear + dir; if (g < -1 || g > 6) return false;
    if (dir < 0 && g > 0) { const om = Math.abs(this.vx) / SPEC.radius[1] * SPEC.gears[g - 1] * RPM; if (om > 8250) return false; }
    if (g === -1 && this.vx > 3) return false;
    this.nextGear = g; this.shiftT = dir > 0 ? .055 : .085; this.shiftDir = dir; this.shifted = dir; return true;
  }
  ratio() { return this.gear > 0 ? SPEC.gears[this.gear - 1] : this.gear < 0 ? -SPEC.reverse : 0; }

  // advance dt seconds in fixed sub steps
  step(dt, sub = 8) {
    const h = dt / sub, I = this.inp; this.hit = 0; this.scrape = 0; this.shifted = 0;
    if (this.assist.auto) this._autoShift(dt);
    // front wheels follow the steering column; the column itself has some inertia
    let want = clamp(I.steer, -1, 1) * this.steerLimit();
    // caster: a real rack turns itself into a slide, a touch screen cannot be felt doing it
    if (this.assist.caster && this.vx > 7) { const be = Math.atan2(this.vy, this.vx) - Math.sign(this.vy) * .035; if (be * this.vy > 0) want = clamp(want + be * this.assist.caster, -SPEC.steerMax, SPEC.steerMax); } this.steer += clamp(want - this.steer, -1.9 * dt, 1.9 * dt);
    const V = this.v, v0x = V[0], v0y = V[1], v0z = V[2];
    for (let k = 0; k < sub; k++) this._sub(h);
    this._read(); const R = this.R, a0 = (V[0] - v0x) / dt, a1 = (V[1] - v0y) / dt, a2 = (V[2] - v0z) / dt; const k = Math.min(1, dt * 9);
    this.ax += ((a0 * R[2] + a1 * R[5] + a2 * R[8]) - this.ax) * k; this.ay += ((a0 * R[0] + a1 * R[3] + a2 * R[6]) - this.ay) * k;
    for (let i = 0; i < 4; i++) { const w = this.wheels[i]; w.rot = (w.rot + w.om * dt) % (Math.PI * 2); }
  }
  // most road-wheel angle that is still useful at this speed (what keeps a touch screen drivable)
  steerLimit() {
    if (!this.assist.steerHelp) return SPEC.steerMax; const v = Math.max(4, Math.abs(this.vx)), mu = 1.55 + .6 * SPEC.clA * v * v / (SPEC.mass * G) * 1.5;
    const slide = Math.max(0, Math.atan2(-this.vy * Math.sign(this.steer || 1), v)); return Math.min(SPEC.steerMax, Math.atan(2.7 * mu * G / (v * v)) + .075 + slide * .9 + Math.min(.12, this._counter(v)));
  }
  _counter(v) { return Math.abs(Math.atan2(this.vy, v)) > .06 && Math.sign(this.inp.steer) === Math.sign(this.vy) ? Math.abs(Math.atan2(this.vy, v)) : 0; }
  _autoShift(dt) {
    if (this.shiftT > 0 || this.gear < 1) return; this._hold = Math.max(0, (this._hold || 0) - dt); if (this._hold > 0) return; const r = this.engine * RPM, g = this.gear;
    const slip = Math.max(this.wheels[2].sk, this.wheels[3].sk); if (r > SPEC.shiftUp && g < 6 && this.inp.throttle > .3 && slip < .25) { if (this.shift(1)) this._hold = .28; return; }
    if (g > 1) { const lower = this.vx / SPEC.radius[1] * SPEC.gears[g - 2] * RPM, lim = this.inp.brake > .1 ? 7250 : this.inp.throttle > .8 ? 6300 : 5000; if (lower < lim && r < (this.inp.brake > .1 ? 6200 : 5600)) if (this.shift(-1)) this._hold = .16; }
  }

  _sub(h) {
    const S = SPEC, R = this.R, T = this.T, F = this._F, M = this._M, I = this.inp; F[0] = 0; F[1] = -S.mass * G; F[2] = 0; M[0] = M[1] = M[2] = 0;
    const v = this.v, w = this.w, p = this.p; const vx = v[0] * R[2] + v[1] * R[5] + v[2] * R[8]; const av = Math.abs(vx);
    // gearbox
    if (this.shiftT > 0) { this.shiftT -= h; if (this.shiftT <= 0) { this.gear = this.nextGear; } }
    const shifting = this.shiftT > 0, ratio = shifting ? 0 : this.ratio();
    // --- engine and driveline
    const wl = this.wheels[2], wr = this.wheels[3]; let rpm = this.engine * RPM, th = clamp(I.throttle, 0, 1);
    if (rpm > S.limiter) this.cut = .035; if (this.cut > 0) { this.cut -= h; th = 0; } if (shifting) th = this.shiftDir < 0 ? .55 : 0;
    if (this.assist.tc && ratio > 0) { const sl = Math.max(wl.sk, wr.sk) / S.peakSlipK, side = Math.max(Math.abs(wl.sa), Math.abs(wr.sa)) / S.peakSlipA; const over = Math.max(0, sl - 1.02) + Math.max(0, H2(sl, side * .8) - 1.25) * .8; this.tc += (clamp(1 - over * 1.6, .06, 1) - this.tc) * Math.min(1, h * (over > 0 ? 60 : 9)); th *= this.tc; } else this.tc = 1;
    this.throttle = th; const fr = 26 + rpm * .0112 + (rpm < 1300 ? 0 : 6);
    let Te = engineTorque(rpm) * th - fr * (1 - th * .4); if (rpm < S.idle) Te += (S.idle - rpm) * .9;
    const axle = (wl.om + wr.om) * .5; let Tc = 0;
    if (ratio !== 0) { const slip = this.engine - axle * ratio; const low = clamp((rpm - 900) / 2400, 0, 1); const cap = Math.abs(axle * ratio * RPM) < 1500 ? 60 + 760 * low * low : 1150; const kc = 34; Tc = clamp(slip * kc, -cap, cap); if (Math.abs(vx) < 4 && I.throttle < .03) Tc = 0; }
    this.engine += (Te - Tc) / S.engineI * h; if (this.engine < 60) this.engine = 60; if (shifting && this.shiftDir > 0) { const tgt = axle * (this.nextGear > 0 ? S.gears[this.nextGear - 1] : 0); if (tgt > 100) this.engine += (tgt - this.engine) * Math.min(1, h * 38); } if (shifting && this.shiftDir < 0 && this.nextGear > 0) { const tgt = axle * S.gears[this.nextGear - 1]; this.engine += (tgt - this.engine) * Math.min(1, h * 34); }
    const Td = Tc * ratio * S.finalEff, dw = wl.om - wr.om, lock = clamp(dw * 220, -1, 1) * (70 + Math.abs(Td) * .24);
    const driveL = Td * .5 - lock, driveR = Td * .5 + lock;
    // --- aero
    const cl = .6 * S.clA * vx * av, drag = .6 * S.cdA * this.speed * (1 - .32 * this.draft); const sideD = .6 * 2.1 * this.speed;
    const vyB = v[0] * R[0] + v[1] * R[3] + v[2] * R[6]; const Df = cl * (1 - .12 * this.draft); let Bx = -sideD * vyB, By = -Df, Bz = -drag * vx;
    F[0] += R[0] * Bx + R[1] * By + R[2] * Bz; F[1] += R[3] * Bx + R[4] * By + R[5] * Bz; F[2] += R[6] * Bx + R[7] * By + R[8] * Bz;
    M[0] += -Df * ((S.aeroFront * (S.a + S.b)) - S.b) * -1; M[1] += -vyB * this.speed * .6 * .35 * -1 * .5;
    // --- corners
    const st = this.steer, wb = S.a + S.b; const arbF = S.arb[0] * (this.wheels[0].c - this.wheels[1].c), arbR = S.arb[1] * (this.wheels[2].c - this.wheels[3].c); let onAir = 0;
    for (let i = 0; i < 4; i++) {
      const W = this.wheels[i], fr2 = W.front ? 0 : 1; // mount in body space, hub sits below it
      const hub = W.r - S.hcg + (W.c - .02); // hub height relative to the centre of gravity
      const lx = W.x, ly = hub, lz = W.z; const wx = p[0] + R[0] * lx + R[1] * ly + R[2] * lz, wy = p[1] + R[3] * lx + R[4] * ly + R[5] * lz, wz = p[2] + R[6] * lx + R[7] * ly + R[8] * lz;
      const o = this._o; T.locate(wx, wz, W.s, o); W.s = o.s; W.d = o.d; const sf = W.surf = T.surface(o.s, o.d); const h0 = T.height(o.s, o.d); let gy = h0;
      if (ROUGH[sf]) gy += ROUGH[sf] * (Math.sin(o.s * 5.1 + o.d * 3.3) + .7 * Math.sin(o.s * 11.7 - o.d * 7.1)); else if (sf === 0) gy += .0007 * Math.sin(o.s * 3.1 + o.d * 5.);
      const gs = (T.height(o.s + .45, o.d) - h0) / .45, gd = (T.height(o.s, o.d + .35) - h0) / .35; const cs = clamp(gs, -.5, .5), cd = clamp(gd, -.6, .6);
      let nx = -(o.tx * cs + -o.tz * cd), ny = 1, nz = -(o.tz * cs + o.tx * cd); const nl = 1 / H3(nx, ny, nz); nx *= nl; ny *= nl; nz *= nl; W.y = gy;
      // vertical: tyre spring against the ground, suspension against the body
      const pen = W.r - (wy - gy) * ny; W.pen = pen; const pr = (W.lastPen === W.lastPen ? pen - W.lastPen : 0) / h; W.lastPen = pen;
      let Ft = pen > 0 ? S.tyreK * pen + clamp(S.tyreC * pr, -2500, 2500) : 0; if (Ft < 0) Ft = 0; if (Ft > 26000) Ft = 26000;
      let Fs = S.spring[fr2] * W.c + (W.cv > 0 ? S.bump : S.rebound)[fr2] * W.cv + (W.front ? arbF : arbR) * W.side; const t = S.travel; if (W.c > S.stop) { const e = W.c - S.stop; Fs += e * e * S.stopK; } if (W.c > t) Fs += (W.c - t) * 9e5; if (W.c < -.028) Fs += (W.c + .028) * 6e5; else if (Fs < 0 && W.c < 0) Fs *= .6;
      W.cv += (Ft - Fs) / S.unsprung * h; W.cv = clamp(W.cv, -6, 6); W.c += W.cv * h; W.c = clamp(W.c, -.06, .1);
      W.Fz = Ft; if (Ft < 50) onAir++;
      // contact patch velocity
      const cx = lx, cy = ly - W.r, cz = lz; const bx = w[1] * cz - w[2] * cy, by = w[2] * cx - w[0] * cz, bz = w[0] * cy - w[1] * cx;
      const ux = v[0] + R[0] * bx + R[1] * by + R[2] * bz, uy = v[1] + R[3] * bx + R[4] * by + R[5] * bz, uz = v[2] + R[6] * bx + R[7] * by + R[8] * bz;
      let sa = 0; if (W.front) { sa = st; const tn = Math.tan(st); if (Math.abs(tn) > 1e-4) { const Rr = wb / tn; sa = Math.atan(wb / (Rr - W.x * .55)); } sa += W.side * -.0012; } else sa = W.side * .0022; W.steer = sa;
      const c = Math.cos(sa), sn = Math.sin(sa); // wheel forward in body: (sin, 0, cos), x is left
      let fx = R[0] * sn + R[2] * c, fy = R[3] * sn + R[5] * c, fz = R[6] * sn + R[8] * c; const fd = fx * nx + fy * ny + fz * nz; fx -= nx * fd; fy -= ny * fd; fz -= nz * fd; const fl = 1 / H3(fx, fy, fz); fx *= fl; fy *= fl; fz *= fl;
      const sx = ny * fz - nz * fy, sy = nz * fx - nx * fz, sz = nx * fy - ny * fx; // left along the ground
      const vl = ux * fx + uy * fy + uz * fz, vs = ux * sx + uy * sy + uz * sz, vr = W.om * W.r, al = Math.abs(vl);
      // slip builds up over the tyre's relaxation length
      const Lx = .16, Ly = .34; W.sk = (W.sk + h * (vr - vl) / Lx) / (1 + h * Math.max(al, Math.abs(vr) * .5) / Lx); W.sa = (W.sa + h * -vs / Ly) / (1 + h * al / Ly); W.sk = clamp(W.sk, -1.2, 3); W.sa = clamp(W.sa, -1.6, 1.6);
      const load = Math.max(0, 1 - S.loadSens * (Ft - S.Fz0) / S.Fz0), tg = 1 - Math.pow((W.temp - 88) / 118, 2) * .5, gr = GRIP[sf] * load * clamp(tg, .8, 1) * this.gripScale * (W.front ? 1 : 1.05); W.grip = gr;
      const loose = sf >= 3 ? 1.9 : 1; const nk = W.sk / (S.peakSlipK * loose), na = W.sa / (S.peakSlipA * loose), n = H2(nk, na); let Fl = 0, Fsd = 0; W.slip = n;
      if (n > 1e-5 && Ft > 0) { const k = curve(n) / n * Ft * gr; Fl = k * nk * S.mu[1]; Fsd = k * na * S.mu[0]; }
      if (al < 3) { const q = (3 - al) / 3; Fsd -= clamp(vs * 5200, -Ft * .5, Ft * .5) * q; Fl -= clamp((vl - vr) * 2600, -Ft * .4, Ft * .4) * q; }
      // rolling drag; loose ground digs in
      const rd = Ft * (.013 + DRAG[sf] * Math.min(1, al / 4)) * clamp(vl, -1, 1); W.Fx = Fl; W.Fy = Fsd; W.slipSpeed = H2(vr - vl, vs);
      // wheel spin
      let Tb = S.brake[fr2] * clamp(I.brake, 0, 1) * W.abs; if (!W.front && I.hand) Tb += 3200 * I.hand;
      if (this.assist.abs && I.brake > 0) { const lim = -S.peakSlipK * loose * (1.12 - Math.min(.45, Math.abs(na) * .4)); W.abs += (W.sk < lim && al > 2.5 ? -h * 26 : h * 9); W.abs = clamp(W.abs, .12, 1); } else W.abs = 1;
      const Iw = W.front ? 1.25 : 1.35; let om = W.om + ((i === 2 ? driveL : i === 3 ? driveR : 0) - Fl * W.r) / Iw * h; const db = (Tb + 6) / Iw * h; if (Math.abs(om) <= db) om = 0; else om -= Math.sign(om) * db; if (W.front === false && ratio !== 0 && !shifting) { } W.om = clamp(om, -60, 330);
      // heat
      const Q = H2(Fl * (vr - vl), Fsd * vs); W.temp += ((Q * .00021 + Ft * al * 4.2e-6) - (W.temp - 22) * (.012 + al * .00042)) * h * .55;
      // apply: suspension force through the mount, tyre force at the patch
      const Fxw = fx * (Fl - rd) + sx * Fsd, Fyw = fy * (Fl - rd) + sy * Fsd, Fzw = fz * (Fl - rd) + sz * Fsd; const up = Math.max(0, Fs); const Fnx = nx * up, Fny = ny * up, Fnz = nz * up;
      const tX = Fxw + Fnx, tY = Fyw + Fny, tZ = Fzw + Fnz; F[0] += tX; F[1] += tY; F[2] += tZ;
      const bX = R[0] * tX + R[3] * tY + R[6] * tZ, bY = R[1] * tX + R[4] * tY + R[7] * tZ, bZ = R[2] * tX + R[5] * tY + R[8] * tZ; const ry = cy + .045; // roll centre a little above the road
      M[0] += ry * bZ - cz * bY; M[1] += cz * bX - cx * bZ; M[2] += cx * bY - ry * bX;
    }
    this.air = onAir;
    // gentle electronic help for touch driving: damps yaw the driver did not ask for
    if (this.assist.stability > 0 && av > 8 && onAir < 3) { const wantY = clamp(vx * Math.tan(st) / wb, -16 / av, 16 / av) , e = w[1] - wantY; const beta = Math.atan2(vyB, av); M[1] -= this.assist.stability * (e * 5200 + -beta * 9000 * Math.min(1, av / 25)); }
    // bodywork on the ground: only looked at when the car is badly out of shape
    if (R[4] < .82 || onAir > 2) for (let bi = 0; bi < BODY.length; bi++) {
      const lx = BODY[bi][0], ly = BODY[bi][1], lz = BODY[bi][2];
      const rx = R[0] * lx + R[1] * ly + R[2] * lz, ry = R[3] * lx + R[4] * ly + R[5] * lz, rz = R[6] * lx + R[7] * ly + R[8] * lz, c = T.locate(p[0] + rx, p[2] + rz, this.s, this._c); const dep = T.height(c.s, c.d) - (p[1] + ry); if (dep <= 0) continue;
      const wx = R[0] * w[0] + R[1] * w[1] + R[2] * w[2], wy = R[3] * w[0] + R[4] * w[1] + R[5] * w[2], wz = R[6] * w[0] + R[7] * w[1] + R[8] * w[2]; const ux = v[0] + wy * rz - wz * ry, uy = v[1] + wz * rx - wx * rz, uz = v[2] + wx * ry - wy * rx;
      const fn = clamp(Math.min(dep, .25) * 160e3 - uy * 9e3, 0, 60e3), us = H2(ux, uz) + .3, tx = -ux / us * fn * .42, tz = -uz / us * fn * .42; F[0] += tx; F[1] += fn; F[2] += tz; if (uy < -1.5) this.hit = Math.max(this.hit, -uy); this.scrape = Math.max(this.scrape, us);
      const bX = R[0] * tx + R[3] * fn + R[6] * tz, bY = R[1] * tx + R[4] * fn + R[7] * tz, bZ = R[2] * tx + R[5] * fn + R[8] * tz; M[0] += ly * bZ - lz * bY; M[1] += lz * bX - lx * bZ; M[2] += lx * bY - ly * bX;
    }
    // integrate
    const im = h / S.mass; v[0] += F[0] * im; v[1] += F[1] * im; v[2] += F[2] * im; p[0] += v[0] * h; p[1] += v[1] * h; p[2] += v[2] * h;
    const Ix = S.Izz, Iy = S.Iyy, Iz = S.Ixx; // about body x (pitch), y (yaw), z (roll)
    w[0] += (M[0] - (Iz - Iy) * w[1] * w[2]) / Ix * h; w[1] += (M[1] - (Ix - Iz) * w[2] * w[0]) / Iy * h; w[2] += (M[2] - (Iy - Ix) * w[0] * w[1]) / Iz * h;
    for (let i = 0; i < 3; i++) { w[i] = clamp(w[i], -9, 9); v[i] = clamp(v[i], -105, 105); }
    const q = this.q, hx = w[0] * h * .5, hy = w[1] * h * .5, hz = w[2] * h * .5, x = q[0], y = q[1], z = q[2], qw = q[3];
    q[0] = x + qw * hx + y * hz - z * hy; q[1] = y + qw * hy + z * hx - x * hz; q[2] = z + qw * hz + x * hy - y * hx; q[3] = qw - x * hx - y * hy - z * hz;
    const ql = 1 / H4(q[0], q[1], q[2], q[3]); q[0] *= ql; q[1] *= ql; q[2] *= ql; q[3] *= ql; this._mat();
    this._walls(h);
  }

  _walls(h) {
    const R = this.R, p = this.p, T = this.T, o = this._o; T.locate(p[0], p[2], this.s, o); this.s = o.s; this.d = o.d; this.lap.tx = o.tx; this.lap.tz = o.tz;
    if (T.solid) return T.solid(this, h); const wl = T.at(T.wallL, o.s), wr = T.at(T.wallR, o.s); if (o.d > -wl + 2.6 && o.d < wr - 2.6) return;
    for (let k = 0; k < 4; k++) {
      const lx = k & 1 ? -1.0 : 1.0, lz = k & 2 ? -2.25 : 2.3, rx = R[0] * lx + R[2] * lz, rz = R[6] * lx + R[8] * lz; const c = T.locate(p[0] + rx, p[2] + rz, o.s + lz, this._c);
      const L = T.at(T.wallL, c.s), Q = T.at(T.wallR, c.s); let pen = 0, sg = 0; if (c.d < -L) { pen = -L - c.d; sg = 1; } else if (c.d > Q) { pen = c.d - Q; sg = -1; } if (!pen) continue;
      const wa = sg > 0 ? T.wallL : T.wallR, sl = clamp((T.at(wa, c.s + 1.5) - T.at(wa, c.s - 1.5)) / 3, -.6, .6);
      // inward normal: across the road, tilted by how fast the rail closes in
      let nx = -c.tz * sg + c.tx * sl, nz = c.tx * sg + c.tz * sl; const nl = 1 / H2(nx, nz); nx *= nl; nz *= nl;
      pen = Math.min(pen, .6); p[0] += nx * pen * .5; p[2] += nz * pen * .5; this.impulse(rx, rz, nx, nz, .12, .32, k);
    }
  }
  // horizontal impulse at an offset from the centre against something solid
  impulse(rx, rz, nx, nz, rest, fric) {
    const wy = this.w[1] * this.R[4]; const vx = this.v[0] + wy * rz, vz = this.v[2] - wy * rx, vn = vx * nx + vz * nz; if (vn >= 0) return 0;
    const im = 1 / SPEC.mass, ii = 1 / SPEC.Iyy, rn = rz * nx - rx * nz; let j = -(1 + (vn < -2 ? rest : 0)) * vn / (im + rn * rn * ii); const tx = -nz, tz = nx, vt = vx * tx + vz * tz, rt = rz * tx - rx * tz; const jt = clamp(-vt / (im + rt * rt * ii), -fric * j, fric * j);
    this.kick(rx, rz, nx * j + tx * jt, nz * j + tz * jt); this.hit = Math.max(this.hit, -vn); this.scrape = Math.max(this.scrape, Math.abs(vt)); return j;
  }
  kick(rx, rz, jx, jz) { this.v[0] += jx / SPEC.mass; this.v[2] += jz / SPEC.mass; this.w[1] += (rz * jx - rx * jz) / SPEC.Iyy; }
}

// two cars touching: separating axis test on their footprints, then an impulse
export function collide(A, B) {
  const dx = B.p[0] - A.p[0], dz = B.p[2] - A.p[2]; if (dx * dx + dz * dz > 27 || Math.abs(B.p[1] - A.p[1]) > 2) return 0; const hw = 1.0, hl = 2.3; let best = 1e9, bx = 0, bz = 0;
  const ax = [[A.R[0], A.R[6]], [A.R[2], A.R[8]], [B.R[0], B.R[6]], [B.R[2], B.R[8]]];
  for (const [ux, uz] of ax) { const l = 1 / H2(ux, uz), x = ux * l, z = uz * l; const ex = c => hw * Math.abs(c.R[0] * x + c.R[6] * z) + hl * Math.abs(c.R[2] * x + c.R[8] * z); const d = dx * x + dz * z, o = ex(A) + ex(B) - Math.abs(d); if (o <= 0) return 0; if (o < best) { best = o; const s = d < 0 ? 1 : -1; bx = x * s; bz = z * s; } }
  // contact point: average of the corners that lie inside the other car
  let cx = 0, cz = 0, n = 0; for (const [P, Q] of [[A, B], [B, A]]) for (let k = 0; k < 4; k++) { const lx = k & 1 ? -hw : hw, lz = k & 2 ? -hl : hl, x = P.p[0] + P.R[0] * lx + P.R[2] * lz, z = P.p[2] + P.R[6] * lx + P.R[8] * lz, ex = x - Q.p[0], ez = z - Q.p[2]; if (Math.abs(ex * Q.R[0] + ez * Q.R[6]) < hw + .05 && Math.abs(ex * Q.R[2] + ez * Q.R[8]) < hl + .05) { cx += x; cz += z; n++; } } if (n) { cx /= n; cz /= n; } else { cx = (A.p[0] + B.p[0]) / 2; cz = (A.p[2] + B.p[2]) / 2; }
  const m = best * .5; A.p[0] += bx * m; A.p[2] += bz * m; B.p[0] -= bx * m; B.p[2] -= bz * m;
  const rax = cx - A.p[0], raz = cz - A.p[2], rbx = cx - B.p[0], rbz = cz - B.p[2]; const vx = A.v[0] + A.w[1] * raz - B.v[0] - B.w[1] * rbz, vz = A.v[2] - A.w[1] * rax - B.v[2] + B.w[1] * rbx, vn = vx * bx + vz * bz; if (vn >= 0) return 0;
  const ra = raz * bx - rax * bz, rb = rbz * bx - rbx * bz, j = -1.18 * vn / (2 / SPEC.mass + (ra * ra + rb * rb) / SPEC.Iyy) * .9; A.kick(rax, raz, bx * j, bz * j); B.kick(rbx, rbz, -bx * j, -bz * j); A.hit = Math.max(A.hit, -vn); B.hit = Math.max(B.hit, -vn); return -vn;
}

function axis(x, y, z, a) { const s = Math.sin(a / 2); return [x * s, y * s, z * s, Math.cos(a / 2)]; }
function qmul(a, b) { return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; }
