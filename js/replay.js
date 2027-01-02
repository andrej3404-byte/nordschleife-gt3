// Recording and replay. While you drive, each frame leaves nothing but a row of numbers in memory that was set aside beforehand: no pictures,
// no encoding, no new objects. The replay puts cars, wheels, lights, wiper, weather and camera back from those rows, smoothly in between.
import * as THREE from 'three';
import { Car } from './physics.js';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, k) => a + (b - a) * k, TAU = Math.PI * 2;
// one row for your own car: 0 time, 1 place, 4 turn, 8 speed, 11 forces, 13 steering, 14 revs, 15 gear, 16 shift, 17 pedals, 19 knocks, 22 helpers, 24 lap,
// 26 four wheels of nine, 62 wiper, 65 camera, 74 weather, 84 race, 87 lamps and flags, 88 finish, 89 dirt, 90 wetness
const OWN = 92, W0 = 26, WN = 9, CAM = 65, SKY = 74, RACE = 84;
const RIV = 19; // and a shorter one for each rival, every second frame
const ROWS = 1800, MAX = 20 * 60; // thirty seconds of memory at a time, twenty minutes at most
const VIEW = ['cockpit', 'chase', 'bonnet', 'roof'];
const EVERY = { kinds: ['clear', 'cloudy', 'overcast', 'drizzle', 'rain', 'storm', 'fog'] };

export class Recorder {
  constructor() { this.on = false; this.tape = null; }
  start(info) { this.tape = { ...info, n: 0, m: 0, len: 0, own: [], riv: [] }; this.more(0); this.on = true; }
  stop() { this.on = false; this.next = this.nextR = null; return this.tape; }
  more(i) { const q = this.tape, k = q.rivals.length; q.own[i] = this.next || new Float32Array(ROWS * OWN); q.riv[i] = this.nextR || (k ? new Float32Array(ROWS / 2 * RIV * k) : null); this.next = this.nextR = null; }
  // called once a frame, after everything for that frame is known. s: what does not belong to the car
  snap(dt, c, riv, cam, s, wx, race) {
    const q = this.tape, n = q.n, b = n / ROWS | 0, i = n - b * ROWS; if (n) q.len += dt; if (q.len > MAX) return false;
    if (i === 0 && n) this.more(b); else if (i === ROWS >> 1) { this.next = new Float32Array(ROWS * OWN); if (riv.length) this.nextR = new Float32Array(ROWS / 2 * RIV * riv.length); } // the next block, well ahead
    const A = q.own[b], p = c.p, r = c.q, v = c.v; let o = i * OWN; A[o] = q.len; A[o + 1] = p[0]; A[o + 2] = p[1]; A[o + 3] = p[2]; A[o + 4] = r[0]; A[o + 5] = r[1]; A[o + 6] = r[2]; A[o + 7] = r[3]; A[o + 8] = v[0]; A[o + 9] = v[1]; A[o + 10] = v[2];
    A[o + 11] = c.ax; A[o + 12] = c.ay; A[o + 13] = c.steer; A[o + 14] = c.rpm; A[o + 15] = c.gear; A[o + 16] = c.shifted || 0; A[o + 17] = c.throttle; A[o + 18] = c.inp.brake; A[o + 19] = c.hit; A[o + 20] = c.scrape; A[o + 21] = s.splash; A[o + 22] = c.tc; A[o + 23] = c.cut; A[o + 24] = c.prog; A[o + 25] = c.s;
    for (let k = 0, e = o + W0; k < 4; k++, e += WN) { const w = c.wheels[k]; A[e] = w.rot; A[e + 1] = w.steer; A[e + 2] = w.c; A[e + 3] = w.surf; A[e + 4] = w.slip; A[e + 5] = w.slipSpeed; A[e + 6] = w.Fz; A[e + 7] = w.abs; A[e + 8] = w.temp; }
    A[o + 62] = s.sweep; A[o + 63] = s.wash; A[o + 64] = s.wiper; A[o + CAM] = s.view; const cp = cam.position, cq = cam.quaternion; A[o + 66] = cp.x; A[o + 67] = cp.y; A[o + 68] = cp.z; A[o + 69] = cq.x; A[o + 70] = cq.y; A[o + 71] = cq.z; A[o + 72] = cq.w; A[o + 73] = cam.fov;
    for (let k = 0; k < 5; k++) A[o + SKY + k] = wx.v[k]; A[o + 79] = wx.wet; A[o + 80] = wx.dry; A[o + 81] = wx.flash; A[o + 82] = wx.drift; A[o + 83] = EVERY.kinds.indexOf(wx.kind);
    A[o + RACE] = race.t; A[o + 85] = race.delta ?? NaN; A[o + 86] = race.fuel; A[o + 87] = (race.go ? 1 : 0) | (race.flying ? 2 : 0) | (race.done ? 4 : 0) | (c.inp.brake > .05 ? 8 : 0) | (c.gear < 0 ? 16 : 0) | (s.lamp || 0) << 5; A[o + 88] = c.fin ?? NaN; A[o + 89] = c.dirt || 0; A[o + 90] = s.wetness || 0;
    if (riv.length && !(n & 1)) { const B = q.riv[b]; o = (i >> 1) * RIV * riv.length; for (let k = 0; k < riv.length; k++, o += RIV) { const e = riv[k], p = e.p, r = e.q, w = e.wheels; B[o] = p[0]; B[o + 1] = p[1]; B[o + 2] = p[2]; B[o + 3] = r[0]; B[o + 4] = r[1]; B[o + 5] = r[2]; B[o + 6] = r[3]; B[o + 7] = e.rpm; B[o + 8] = e.gear; B[o + 9] = this.sh?.[k] || e.shifted || 0; B[o + 10] = e.throttle; B[o + 11] = e.inp.brake; B[o + 12] = w[0].steer; B[o + 13] = w[0].rot; B[o + 14] = w[2].rot; B[o + 15] = e.s; B[o + 16] = e.prog; B[o + 17] = e.fin ?? NaN; B[o + 18] = e.dirt || 0; } }
    else if (riv.length) { const S = this.sh ||= []; for (let k = 0; k < riv.length; k++) S[k] = riv[k].shifted || 0; } // a gear change in a frame that is not written goes into the next
    q.n++; return true;
  }
}

const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), turn = (a, b, want) => { let d = (b - a - want) % TAU; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; return d + want; };
export class Replay {
  constructor(tape, T) {
    this.q = tape; this.T = T; this.len = tape.len; this.time = 0; this.i = 0; this.a = 0; this.b = tape.len; this.playing = true; this.rate = 1; this.cam = 'driven'; this.view = 'cockpit'; this.cp = new THREE.Vector3(); this.cq = new THREE.Quaternion(); this.fov = 60; this.spot = null;
    this.me = new Car(T); this.me.id = 99; this.me.name = 'You'; this.riv = tape.rivals.map((r, i) => { const c = new Car(T); c.id = i; c.name = r.name; return c; }); this.race = { kind: tape.kind, end: tape.end, best: tape.best, t: 0, go: true, flying: false, done: false, fuel: 62, delta: null, rec: [] };
  }
  own(i) { return [this.q.own[i / ROWS | 0], i % ROWS * OWN]; }
  other(i, k) { return [this.q.riv[i / ROWS | 0], (i % ROWS >> 1) * RIV * this.riv.length + k * RIV]; }
  find(t) { const n = this.q.n, at = i => this.q.own[i / ROWS | 0][i % ROWS * OWN]; let i = this.i; if (at(i) > t || at(Math.min(n - 1, i + 90)) < t) { let a = 0, b = n - 1; while (b - a > 1) { const m = a + b >> 1; if (at(m) <= t) a = m; else b = m; } i = a; } while (i < n - 2 && at(i + 1) <= t) i++; return i; }
  // everything as it was at this moment. Returns true if the picture jumps here
  at(t, step = 1 / 60) {
    t = clamp(t, 0, this.len); const was = this.i, back = t < this.time - .001, far = Math.abs(t - this.time) > .5; this.time = t; const i = this.i = this.find(t), c = this.me, T = this.T, j = Math.min(this.q.n - 1, i + 1), [A, a] = this.own(i), [B, b] = this.own(j), t0 = A[a], h = Math.max(1e-4, B[b] - t0), f = i === j ? 0 : clamp((t - t0) / h, 0, 1), L = k => lerp(A[a + k], B[b + k], f);
    let jump = back || far; const dx = B[b + 1] - A[a + 1], dz = B[b + 3] - A[a + 3], sp = Math.hypot(A[a + 8], A[a + 10]), cut = Math.hypot(dx, dz) > sp * h * 2.5 + 2; const g = cut ? 0 : f;
    this.curve(c, A, a + 1, B, b + 1, A[a + 8], A[a + 9], A[a + 10], B[b + 8], B[b + 9], B[b + 10], h, g); this.pose(c, A, a + 4, B, b + 4, g); for (let k = 0; k < 3; k++) c.v[k] = lerp(A[a + 8 + k], B[b + 8 + k], g); c._read();
    c.ax = L(11); c.ay = L(12); c.steer = L(13); c.rpm = L(14); c.gear = A[a + 15]; c.throttle = c.inp.throttle = L(17); c.inp.brake = L(18); c.tc = A[a + 22]; c.cut = A[a + 23]; c.prog = L(24); c.fin = isNaN(A[a + 88]) ? null : A[a + 88]; c.dirt = L(89); this.wetness = L(90);
    // what happened since the last picture, however many rows that covers
    c.shifted = 0; c.hit = c.scrape = c.splash = 0; if (!jump && step > .002) for (let k = was + 1; k <= i; k++) { const [D, d] = this.own(k); if (D[d + 16]) c.shifted = D[d + 16]; c.hit = Math.max(c.hit, D[d + 19]); c.scrape = Math.max(c.scrape, D[d + 20]); c.splash = Math.max(c.splash, D[d + 21]); if (k > was + 1 || i > was) { const [P, p] = this.own(k - 1); if (Math.hypot(D[d + 1] - P[p + 1], D[d + 3] - P[p + 3]) > Math.hypot(P[p + 8], P[p + 10]) * (D[d] - P[p]) * 2.5 + 2) jump = true; } }
    T.locate(c.p[0], c.p[2], A[a + 25], c.lap); c.s = c.lap.s; c.d = c.lap.d; c.last = c.s;
    for (let k = 0; k < 4; k++) { const w = c.wheels[k], e = W0 + k * WN; w.rot = A[a + e] + turn(A[a + e], B[b + e], c.vx / w.r * h) * f; w.steer = L(e + 1); w.c = L(e + 2); w.surf = A[a + e + 3]; w.slip = L(e + 4); w.slipSpeed = L(e + 5); w.Fz = L(e + 6); w.abs = A[a + e + 7]; w.temp = A[a + e + 8]; } this.ground(c);
    { let x = B[b + 62] - A[a + 62]; if (x < -1) x += 2; this.sweep = (A[a + 62] + x * f) % 2; this.wash = L(63); this.wiper = L(64); }
    { const same = A[a + CAM] === B[b + CAM] && !cut, k = same ? f : 0; this.view = VIEW[A[a + CAM]] || 'chase'; this.cp.set(lerp(A[a + 66], B[b + 66], k), lerp(A[a + 67], B[b + 67], k), lerp(A[a + 68], B[b + 68], k)); if (same && !cut) { /* the camera rides with the car: take the car's own smooth path and add what differs from it */ for (const [n, x] of [['x', 0], ['y', 1], ['z', 2]]) this.cp[n] += c.p[x] - lerp(A[a + 1 + x], B[b + 1 + x], k); } this.cq.copy(qa.fromArray(A, a + 69)).slerp(qb.fromArray(B, b + 69), k); this.fov = lerp(A[a + 73], B[b + 73], k); }
    for (let k = 0; k < this.riv.length; k++) this.rival(k, i, t);
    const R = this.race, F = A[a + 87]; R.t = L(RACE); R.delta = isNaN(A[a + 85]) ? null : A[a + 85]; R.fuel = A[a + 86]; R.go = !!(F & 1); R.flying = !!(F & 2); R.done = !!(F & 4); this.lamp = F >> 5 & 3; this.sky = [A, a, B, b, f]; return jump;
  }
  rival(k, i, t) {
    const c = this.riv[k], i0 = i & ~1, i1 = i0 + 2 < this.q.n ? i0 + 2 : i0, [A, a] = this.other(i0, k), [B, b] = this.other(i1, k), [O, o] = this.own(i0), [P, p] = this.own(i1), h = Math.max(1e-4, P[p] - O[o]), f = i1 === i0 ? 0 : clamp((t - O[o]) / h, 0, 1);
    // speed from the rows on either side; Catmull-Rom between them
    const ia = Math.max(0, i0 - 2), ib = Math.min((this.q.n - 1) & ~1, i1 + 2), [C, d] = this.other(ia, k), [D, e] = this.other(ib, k), [M, m] = this.own(ia), [N, n] = this.own(ib), ha = Math.max(1e-4, P[p] - M[m]), hb = Math.max(1e-4, N[n] - O[o]), far = (X, x, Y, y) => Math.abs(X[x] - Y[y]) + Math.abs(X[x + 2] - Y[y + 2]) > 14, cut = far(A, a, B, b), g = cut ? 0 : f; const u = [], v = []; for (let q = 0; q < 3; q++) { const w = cut ? 0 : (B[b + q] - A[a + q]) / h; u[q] = far(C, d, A, a) ? w : (B[b + q] - C[d + q]) / ha; v[q] = far(D, e, B, b) ? w : (D[e + q] - A[a + q]) / hb; }
    this.curve(c, A, a, B, b, u[0], u[1], u[2], v[0], v[1], v[2], h, g); this.pose(c, A, a + 3, B, b + 3, g); for (let q = 0; q < 3; q++) c.v[q] = lerp(u[q], v[q], g); c._read(); const L = q => lerp(A[a + q], B[b + q], f); c.rpm = L(7); c.gear = A[a + 8]; c.shifted = this.seen !== undefined && c.row !== i0 ? A[a + 9] : 0; c.row = i0; c.throttle = c.inp.throttle = L(10); c.inp.brake = L(11); c.steer = L(12); this.T.locate(c.p[0], c.p[2], A[a + 15], c.lap); c.s = c.lap.s; c.d = c.lap.d; c.prog = L(16); c.fin = isNaN(A[a + 17]) ? null : A[a + 17]; c.dirt = L(18); c.hit = c.scrape = 0;
    for (let q = 0; q < 4; q++) { const w = c.wheels[q], z = q < 2 ? 13 : 14; w.rot = A[a + z] + turn(A[a + z], B[b + z], c.vx / w.r * h) * f; w.steer = q < 2 ? L(12) : 0; w.surf = 0; w.Fz = 3500; w.slip = .3; w.slipSpeed = 0; } this.ground(c); this.seen = 1;
  }
  curve(c, A, a, B, b, ux, uy, uz, vx, vy, vz, h, f) { const f2 = f * f, f3 = f2 * f, h0 = 2 * f3 - 3 * f2 + 1, h1 = f3 - 2 * f2 + f, h2 = 3 * f2 - 2 * f3, h3 = f3 - f2, p = c.p || (c.p = [0, 0, 0]), q = c.v || (c.v = [0, 0, 0]); p[0] = h0 * A[a] + h1 * h * ux + h2 * B[b] + h3 * h * vx; p[1] = h0 * A[a + 1] + h1 * h * uy + h2 * B[b + 1] + h3 * h * vy; p[2] = h0 * A[a + 2] + h1 * h * uz + h2 * B[b + 2] + h3 * h * vz; }
  pose(c, A, a, B, b, f) { qa.set(A[a], A[a + 1], A[a + 2], A[a + 3]).slerp(qb.set(B[b], B[b + 1], B[b + 2], B[b + 3]), f).normalize().toArray(c.q); c._mat(); }
  // where each tyre touches the road, for spray, puddles and marks
  ground(c) { const R = c.R, L = c.lap; for (const w of c.wheels) { const x = R[0] * w.x + R[2] * w.z, z = R[6] * w.x + R[8] * w.z; w.s = this.T.wrap(c.s + x * L.tx + z * L.tz); w.d = c.d + z * L.tx - x * L.tz; w.y = this.T.height(w.s, w.d); if (c !== this.me) w.surf = Math.abs(w.d) > this.T.at(this.T.width, w.s) / 2 + .6 ? 4 : 0; } }
  weather(wx, dt) { const [A, a, B, b, f] = this.sky, L = k => lerp(A[a + k], B[b + k], f); for (let k = 0; k < 5; k++) wx.v[k] = L(SKY + k); wx.wet = L(79); wx.dry = L(80); const fl = A[a + 81]; if (fl > wx.flash + .3 && dt > .002) wx.thunder.push([1.2, .6]); wx.flash = L(81); wx.drift = L(82); wx.kind = EVERY.kinds[A[a + 83]] || 'clear'; wx.apply(dt); }
  // a camera on a tripod at the roadside: on the outside of bends, zooming along, handing over to the next one when you have gone by
  trackside(cam, dt, fresh) {
    const T = this.T, c = this.me, gap = !this.spot ? -999 : T.tripod ? T.past(c, this.spot) : T.gap(c.s, this.spot.s); let S = this.spot; if (!S || fresh || gap < -60 || gap > 230) { S = this.spot = this.place(c); fresh = true; }
    const dx = c.p[0] - S.x, dy = c.p[1] + .15 - S.y, dz = c.p[2] - S.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz), want = clamp(2 * Math.atan(3.3 / Math.max(3, d)) * 180 / Math.PI, 12, 58); S.fov = fresh ? want : S.fov + (want - S.fov) * Math.min(1, dt * 3.5); S.d = d; cam.position.set(S.x, S.y, S.z); cam.up.set(0, 1, 0); cam.lookAt(c.p[0], c.p[1] + .15, c.p[2]); return S.fov;
  }
  place(c) {
    if (this.T.tripod) return this.T.tripod(c); const T = this.T, o = {}, step = 135; let best = null; for (let n = 1; n < 4; n++) { const k = Math.floor((c.s + 40) / step) + n, s = T.wrap(k * step + (k * 7919 % 50) - 25); let bend = 0; for (let e = -30; e <= 30; e += 10) bend += T.curv[T.wrap(s + e) | 0]; const side = Math.abs(bend) > .012 ? (bend > 0 ? -1 : 1) : k & 1 ? 1 : -1, half = T.at(T.width, s) / 2, wall = Math.abs(T.at(side > 0 ? T.wallR : T.wallL, s)) || 9, d = side * Math.max(half + .5, Math.min(half + 2.6, wall - .7)); let up = [1.25, 2.1, 3.3][((k % 3) + 3) % 3]; T.pos(s, d, o); const q = { s, x: o.x, z: o.z, y: o.y + up };
      // nothing may stand in the way: raise the tripod over a crest, or take the next spot
      let block = 0; for (let e = .1; e < .95; e += .1) { const x = lerp(q.x, c.p[0], e), z = lerp(q.z, c.p[2], e), l = T.locate(x, z, T.wrap(lerp(0, T.gap(s, c.s), e) + s), {}), y = lerp(q.y, c.p[1], e); block = Math.max(block, (T.height(l.s, l.d) + .35 - y) / (1 - e * .8)); if (Math.abs(l.d) > 16) block = Math.max(block, 9); } if (block > 0) q.y += Math.min(block, 2.5); if (block < 2.5) return q; best ||= q; }
    return best;
  }
}
