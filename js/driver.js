// Speed plan for the racing line, and a driver that follows it. Rivals use the
// same car physics as the player; only the feet and hands are different.
import { SPEC, engineTorque } from './physics.js';
const G = 9.81, clamp = (v, a, b) => v < a ? a : v > b ? b : v;

export function planSpeed(T, { mu = 1.42, brake = 1.0, power = 1, vmax = 81 } = {}) {
  const N = T.N, X = new Float64Array(N), Z = new Float64Array(N), Y = new Float64Array(N), v = new Float32Array(N), o = {};
  // smooth the line a little: a tyre cannot follow a 1 m wiggle
  const L = T.lineS || (T.lineS = smooth(T.line, 6));
  for (let i = 0; i < N; i++) { T.pos(i, L[i], o); X[i] = o.x; Z[i] = o.z; Y[i] = o.y; }
  const Ys = smooth(Y, 5), K = new Float32Array(N), V = new Float32Array(N), B = new Float32Array(N), SL = new Float32Array(N), DS = new Float32Array(N), st = 7;
  for (let i = 0; i < N; i++) {
    const a = (i + N - st) % N, b = (i + st) % N, x1 = X[i] - X[a], z1 = Z[i] - Z[a], x2 = X[b] - X[i], z2 = Z[b] - Z[i], l1 = Math.hypot(x1, z1), l2 = Math.hypot(x2, z2);
    K[i] = 2 * (x1 * z2 - z1 * x2) / (l1 * l2 * Math.hypot(X[b] - X[a], Z[b] - Z[a])); V[i] = (Ys[a] - 2 * Y[i] + Ys[b]) / (st * st); SL[i] = (Ys[b] - Ys[a]) / (l1 + l2);
    B[i] = (T.height(i, L[i] + 1.2) - T.height(i, L[i] - 1.2)) / 2.4; const n = (i + 1) % N; DS[i] = Math.max(.6, Math.hypot(X[n] - X[i], Z[n] - Z[i]));
  }
  const Ks = smooth(K, 5), Vs = smooth(V, 6); T.lineK = Ks; const df = .6 * SPEC.clA / SPEC.mass;
  for (let i = 0; i < N; i++) {
    const k = Math.abs(Ks[i]) + 1e-6, bank = B[i] * -Math.sign(Ks[i]); // outside edge higher helps
    // mu*(g + v2*kv + df*v2) + g*bank = v2*k
    const den = k - mu * (df * .93 + Vs[i] * .9) - k * bank * .3; let v2 = den > 1e-5 ? G * (mu * .985 + bank) / den : 1e5; v[i] = Math.min(vmax, Math.sqrt(Math.max(30, v2)));
    if (Vs[i] < 0) v[i] = Math.min(v[i], Math.sqrt(.93 * G / Math.max(1e-6, -Vs[i] - df * .6))); // do not take off
  }
  for (let r = 0; r < 2; r++) {
    for (let i = N - 1; i >= 0; i--) { const n = (i + 1) % N, u = v[n], g = Math.max(3, G + u * u * (Vs[i] + df)), lat = u * u * Math.abs(Ks[i]) / (mu * g), cap = mu * brake * g * Math.sqrt(Math.max(.04, 1 - Math.min(1, lat * lat))) + .6 * SPEC.cdA * u * u / SPEC.mass + SL[i] * G; v[i] = Math.min(v[i], Math.sqrt(u * u + 2 * Math.max(1.5, cap * .92) * DS[i])); }
    for (let i = 0; i < N; i++) { const p = (i + N - 1) % N, u = Math.max(8, v[p]), g = G + u * u * (Vs[i] + df), lat = u * u * Math.abs(Ks[i]) / (mu * Math.max(3, g)); let F = 0; for (const r of SPEC.gears) { const rpm = u / SPEC.radius[1] * r * 9.549; if (rpm < 7950) F = Math.max(F, engineTorque(Math.max(3000, rpm)) * r * SPEC.finalEff / SPEC.radius[1]); } F = Math.min(F * power, SPEC.mass * mu * g * .56 * Math.sqrt(Math.max(.02, 1 - Math.min(1, lat * lat)))); const a = F / SPEC.mass - .6 * SPEC.cdA * u * u / SPEC.mass - .16 - SL[i] * G; v[i] = Math.min(v[i], Math.sqrt(Math.max(64, u * u + 2 * a * DS[i]))); }
  }
  let t = 0; for (let i = 0; i < N; i++) t += DS[i] / v[i]; return { v, time: t };
}
export function smooth(a, r) { const N = a.length, o = new Float32Array(N); let s = 0; for (let i = -r; i <= r; i++) s += a[(i + N) % N]; const w = 2 * r + 1, t = new Float32Array(N); for (let i = 0; i < N; i++) { t[i] = s / w; s += a[(i + r + 1) % N] - a[(i - r + N) % N]; } s = 0; for (let i = -r; i <= r; i++) s += t[(i + N) % N]; for (let i = 0; i < N; i++) { o[i] = s / w; s += t[(i + r + 1) % N] - t[(i - r + N) % N]; } return o; }

export class Driver {
  constructor(car, plan, o = {}) { this.car = car; this.T = car.T; this.plan = plan; this.pace = o.pace ?? 1; this.off = 0; this.want = 0; this.stuck = 0; this.t = Math.random() * 100; this.noise = o.noise ?? .12; this.grid = o.grid ?? null; this._o = {}; this.int = 0; this.hold = 0; }
  open(s) { const T = this.T, k = x => Math.abs(T.at(T.lineK, s + x)); return k(20) < .0045 && k(60) < .007 && k(100) < .010 && k(150) < .016; }
  // traffic: [{s,d,v}] of the other cars
  update(dt, traffic) {
    const c = this.car, T = this.T, P = this.plan.v, I = c.inp, v = Math.max(2, c.vx), s = c.s, L = T.lineS; this.t += dt;
    const line = x => T.at(L, x);
    // traffic: leave room alongside, follow at a distance that can still be braked, pass where there is space
    let gapV = 1e3, lo = -99, hi = 99, tuck = false; this.hold -= dt; if (this.hold <= 0) this.want = 0;
    if (traffic) for (let ti = 0; ti < traffic.length; ti++) {
      const o = traffic[ti]; if (o === c || o.gone) continue; const g = T.gap(s, o.s); if (g < -9 || g > 90) continue; const lat = o.d - c.d, near = Math.abs(lat);
      if (Math.abs(g) < 6.4) { // overlapping: each keeps its own lane
        const w = T.at(T.width, s + 12) / 2 + .1, side = lat === 0 ? (c.id > o.id ? 1 : -1) : Math.sign(lat); const need = 2.42 + v * .003;
        if (side > 0) hi = Math.min(hi, o.d - need); else lo = Math.max(lo, o.d + need);
        // no room to run two wide through the bends: whoever is behind drops back
        if (g > (c.id > o.id ? 0 : .6) && !this.open(s)) gapV = Math.min(gapV, o.vx - 2.2 - Math.max(0, g) * .25);
        if (g > 1.2 && near < 2.35) gapV = Math.min(gapV, o.vx - 1.5 - (2.4 - near) * 2); else if (g > .3 && w * 2 < 7.2) gapV = Math.min(gapV, o.vx - 1); if (g > .5 && side > 0 && hi < -w + .9 || g > .5 && side < 0 && lo > w - .9) gapV = Math.min(gapV, o.vx - 2.5);
      } else if (g > 0) {
        const safe = Math.sqrt(Math.max(0, o.vx) ** 2 + 2 * 7.5 * Math.max(0, g - 6.6 - v * .06)); const dv = c.vx - o.vx; const w = T.at(T.width, s + g) / 2 - 1.15;
        const str = this.open(s + g);
        const L_ = o.d - 2.6, R_ = o.d + 2.6, okL = L_ > -w, okR = R_ < w;
        if (g < 12 + Math.max(0, dv) * 3 + v * .3 && (str || o.vx < 14 || this.hold > 0) && (okL || okR) && dv > -1.5) {
          if (this.hold <= 0) this.side = okL && okR ? (Math.abs(L_ - c.d) < Math.abs(R_ - c.d) ? -1 : 1) : okL ? -1 : 1;
          this.hold = 1.4; this.want = clamp(this.side < 0 ? L_ : R_, -w, w) - line(s + Math.min(g, 20)); if (near < 2.3) gapV = Math.min(gapV, safe + 1.5);
        } else if (near < 2.35) gapV = Math.min(gapV, safe);
      }
    }
    this.off += clamp(this.want - this.off, -2.8 * dt, 2.8 * dt);
    const wig = this.noise * Math.sin(this.t * .37) + this.noise * .6 * Math.sin(this.t * .91 + 1);
    const ofs = x => { const h = T.at(T.width, x) / 2 - 1.0; let q = clamp(line(x) + this.off + wig, -h - .15, h + .15); if (lo > hi) q = (lo + hi) / 2; else q = clamp(q, lo, hi); return clamp(q, -h - .5, h + .5); };
    // steering: aim ahead on the line, correct heading and offset
    const Q = Driver.gains, Ld = clamp(Q.l0 + v * Q.l1, 5, 28), o = T.pos(s + Ld, ofs(s + Ld), this._o), R = c.R, dx = o.x - c.p[0], dz = o.z - c.p[2], lx = dx * R[0] + dz * R[6], lz = dx * R[2] + dz * R[8], l2 = lx * lx + lz * lz;
    let k = 2 * lx / l2; const e = ofs(s) - c.d; this.int = clamp(this.int + e * dt * .02, -.03, .03);
    let delta = Math.atan(2.7 * k) * 1.02 + k * v * v * Q.us - (e * Q.ke + this.int) / (1 + v * .02); const beta = Math.atan2(c.vy, Math.max(3, c.vx)); delta += beta * Q.kb - (c.w[1] - v * k) * Q.ky;
    const lim = c.steerLimit(); I.steer = clamp(delta / lim, -1, 1);
    // pedals: look where the braking takes effect
    const tgt = Math.min(P[T.wrap(s + v * .10) | 0], P[T.wrap(s + v * .22) | 0] + 1.2) * this.pace * Math.sqrt(c.gripScale) * (1 - .3 * (1 - c.gripScale)); const away = Math.abs(ofs(s + v * .25) - line(s + v * .25)), bend = Math.min(1, Math.abs(T.at(T.lineK, s + v * .3)) * 90); let want = Math.min(tgt * (1 - .035 * bend * Math.min(4, away)), gapV); const off = Math.abs(c.d) - T.at(T.width, s) / 2; if (off > .3) want = Math.min(want, 24);
    const er = want - c.vx; let th = 0, br = 0; if (er > -.25) th = clamp(.35 + er * .55, 0, 1); else br = clamp((-er - .1) * .34, 0, 1);
    const slide = Math.max(Math.abs(c.wheels[2].sa), Math.abs(c.wheels[3].sa)); if (slide > .11 && c.vx > 8) th *= clamp(1 - (slide - .11) * 6, .15, 1); if (Math.abs(I.steer) > .92 && v > 10) th *= .7;
    I.throttle = th; I.brake = br; I.hand = 0; this.target = want;
    if (Math.abs(c.vx) < 1.5 && this.go !== false) this.stuck += dt; else this.stuck = Math.max(0, this.stuck - dt);
  }
}
Driver.gains = { l0: 2, l1: .20, us: .00036, ke: .045, kb: .45, ky: .18 };
