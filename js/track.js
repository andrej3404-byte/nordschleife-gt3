// The lap as data: centre line every metre, laser-scanned heights every half
// metre, surface types and guard-rail positions. No rendering in here, so the
// same file runs in the page and in the headless tests.
const H2 = (a, b) => Math.sqrt(a * a + b * b);
export const SURF = { road: 0, kerb: 1, runoff: 2, gravel: 3, grass: 4 };

export class Track {
  constructor({ meta, line, H, P }) {
    this.meta = meta; this.H = H; this.P = P;
    const N = this.N = meta.n, M = this.M = N * 2, K = this.K = 105;
    this.length = N;
    const f = line;
    this.x = f.subarray(0, N); this.y = f.subarray(N, 2 * N); this.z = f.subarray(2 * N, 3 * N);
    this.wallL = f.subarray(3 * N, 4 * N); this.wallR = f.subarray(4 * N, 5 * N);
    this.line = f.subarray(5 * N, 6 * N); this.width = f.subarray(6 * N, 7 * N);
    // tangents (horizontal, unit)
    this.tx = new Float32Array(N); this.tz = new Float32Array(N); this.curv = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = (i + N - 1) % N, b = (i + 1) % N;
      const dx = this.x[b] - this.x[a], dz = this.z[b] - this.z[a], l = H2(dx, dz);
      this.tx[i] = dx / l; this.tz[i] = dz / l;
    }
    for (let i = 0; i < N; i++) {
      const a = (i + N - 2) % N, b = (i + 2) % N;
      this.curv[i] = (this.tx[a] * this.tz[b] - this.tz[a] * this.tx[b]) / 4; // + = right
    }
  }

  wrap(s) { const n = this.N; s %= n; return s < 0 ? s + n : s; }
  // signed shortest distance a -> b along the lap
  gap(a, b) { let d = (b - a) % this.N; if (d > this.N / 2) d -= this.N; if (d < -this.N / 2) d += this.N; return d; }

  // Position on the lap (s, d) of a world point; hint is the last known s.
  // d is metres to the right of the centre line.
  locate(x, z, hint, out) {
    const N = this.N; let s = hint;
    for (let it = 0; it < 6; it++) {
      s = this.wrap(s); const i = s | 0, f = s - i, j = i + 1 === N ? 0 : i + 1;
      let tx = this.tx[i] + (this.tx[j] - this.tx[i]) * f, tz = this.tz[i] + (this.tz[j] - this.tz[i]) * f;
      const l = 1 / H2(tx, tz); tx *= l; tz *= l;
      const dx = x - (this.x[i] + (this.x[j] - this.x[i]) * f), dz = z - (this.z[i] + (this.z[j] - this.z[i]) * f);
      const al = dx * tx + dz * tz, d = dz * tx - dx * tz;
      out.d = d; out.tx = tx; out.tz = tz;
      const k = 1 - d * this.curv[i]; s += al / Math.max(.35, Math.min(2.5, k));
      if (al < .004 && al > -.004) break;
    }
    out.s = this.wrap(s); return out;
  }
  // global search, used when a car is dropped somewhere new
  find(x, z) { let b = 1e12, bi = 0; for (let i = 0; i < this.N; i += 4) { const dx = x - this.x[i], dz = z - this.z[i], q = dx * dx + dz * dz; if (q < b) { b = q; bi = i; } } return bi; }

  pos(s, d, out) {
    s = this.wrap(s); const i = s | 0, f = s - i, j = i + 1 === this.N ? 0 : i + 1;
    let tx = this.tx[i] + (this.tx[j] - this.tx[i]) * f, tz = this.tz[i] + (this.tz[j] - this.tz[i]) * f; const l = 1 / H2(tx, tz); tx *= l; tz *= l;
    out.x = this.x[i] + (this.x[j] - this.x[i]) * f - tz * d; out.z = this.z[i] + (this.z[j] - this.z[i]) * f + tx * d;
    out.tx = tx; out.tz = tz; out.y = this.height(s, d); return out;
  }
  _lat(d) { // fractional column of a lateral offset
    if (d <= -24) return 0; if (d >= 24) return 103.999;
    if (d < -12) return d + 24; if (d < -8) return 12 + (d + 12) * 2; if (d <= 8) return 20 + (d + 8) * 4;
    if (d <= 12) return 84 + (d - 8) * 2; return 92 + (d - 12);
  }
  height(s, d) {
    const K = this.K, M = this.M, N = this.N; s = this.wrap(s);
    const q = s * 2, a = q | 0, fs = q - a, b = a + 1 === M ? 0 : a + 1, c = this._lat(d), k = c | 0, fk = c - k, H = this.H;
    const h0 = H[a * K + k] * (1 - fk) + H[a * K + k + 1] * fk, h1 = H[b * K + k] * (1 - fk) + H[b * K + k + 1] * fk;
    const i = s | 0, f = s - i, j = i + 1 === N ? 0 : i + 1;
    return (h0 * (1 - fs) + h1 * fs) * .001 + this.y[i] * (1 - f) + this.y[j] * f;
  }
  surface(s, d) {
    if (d < -24 || d > 24) return 4;
    return this.P[Math.round(this.wrap(s) * 2) % this.M * this.K + Math.round(this._lat(d))];
  }
  at(arr, s) { s = this.wrap(s); const i = s | 0, f = s - i, j = i + 1 === this.N ? 0 : i + 1; return arr[i] * (1 - f) + arr[j] * f; }
}
