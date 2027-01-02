// Turns the JSON packs in assets/ into typed arrays. A pack is a header plus base64
// buffers, the way glTF embeds geometry; vertex and index data are meshopt-coded.
// No rendering code here: it also runs in the background worker and in Node.
import { MeshoptDecoder as M } from '../lib/meshopt_decoder.module.js';
import { town } from './town.js';
import { props } from './props.js';
export const ready = M.ready;
const LUT = new Uint8Array(128); 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'.split('').forEach((c, i) => LUT[c.charCodeAt(0)] = i);
export function b64(s) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(s);
  const n = s.length, pad = s.endsWith('==') ? 2 : s.endsWith('=') ? 1 : 0, o = new Uint8Array(n / 4 * 3 - pad); let p = 0;
  for (let i = 0; i < n; i += 4) { const v = LUT[s.charCodeAt(i)] << 18 | LUT[s.charCodeAt(i + 1)] << 12 | LUT[s.charCodeAt(i + 2) & 127] << 6 | LUT[s.charCodeAt(i + 3) & 127]; o[p++] = v >> 16; if (p < o.length) o[p++] = v >> 8 & 255; if (p < o.length) o[p++] = v & 255; } return o;
}
// one group of a pack: position 3f, normal 3b, uv 2f, lap position 2s, tone 4B = 32 bytes a vertex
export function group(data, g, sd = true) {
  const n = g.nv, V = new Uint8Array(n * 32); M.decodeVertexBuffer(V, n, 32, data.subarray(g.v[0], g.v[0] + g.v[1]));
  const wide = n > 65535, I = new Uint8Array(g.ni * (wide ? 4 : 2)); M.decodeIndexBuffer(I, g.ni, wide ? 4 : 2, data.subarray(g.i[0], g.i[0] + g.i[1]));
  const f = new Float32Array(V.buffer), i8 = new Int8Array(V.buffer), i16 = new Int16Array(V.buffer), pos = new Float32Array(n * 3), nor = new Int8Array(n * 4), uv = new Float32Array(n * 2), col = new Uint8Array(n * 4), ex = new Uint8Array(n * 4), s = sd ? new Float32Array(n * 2) : null;
  for (let i = 0; i < n; i++) {
    const a = i * 8, b = i * 32; pos[i * 3] = f[a]; pos[i * 3 + 1] = f[a + 1]; pos[i * 3 + 2] = f[a + 2]; nor[i * 4] = i8[b + 12]; nor[i * 4 + 1] = i8[b + 13]; nor[i * 4 + 2] = i8[b + 14]; uv[i * 2] = f[a + 4]; uv[i * 2 + 1] = f[a + 5];
    if (s) { s[i * 2] = i16[i * 16 + 12] / 32; s[i * 2 + 1] = i16[i * 16 + 13] / 256; } ex.set(V.subarray(b + 24, b + 28), i * 4); col[i * 4] = V[b + 28]; col[i * 4 + 1] = V[b + 29]; col[i * 4 + 2] = V[b + 30]; col[i * 4 + 3] = V[b + 31];
  }
  // shorter lists of the same triangles: what is seen from the driver's seat, and from outside
  let x = null; if (g.x) { x = {}; for (const k in g.x) { const [a, b, c] = g.x[k], J = new Uint8Array(c * (wide ? 4 : 2)); if (c) M.decodeIndexBuffer(J, c, wide ? 4 : 2, data.subarray(a, a + b)); x[k] = wide ? new Uint32Array(J.buffer) : new Uint16Array(J.buffer); } }
  return { m: g.m, b: g.b, x, pos, nor, uv, sd: s, col, ex, idx: wide ? new Uint32Array(I.buffer) : new Uint16Array(I.buffer) };
}
// the same for scenery, left exactly as it is stored: 32 bytes a vertex in one block, which the vertex shader takes apart by itself
export function block(data, g) {
  const n = g.nv, V = new Uint8Array(n * 32); M.decodeVertexBuffer(V, n, 32, data.subarray(g.v[0], g.v[0] + g.v[1])); const wide = n > 65535, I = new Uint8Array(g.ni * (wide ? 4 : 2)); M.decodeIndexBuffer(I, g.ni, wide ? 4 : 2, data.subarray(g.i[0], g.i[0] + g.i[1]));
  return { m: g.m, b: g.b, k: g.k, v: new Uint32Array(V.buffer), idx: wide ? new Uint32Array(I.buffer) : new Uint16Array(I.buffer) };
}
export const blocks = j => { const d = b64(j.data); return { c: j.c, s0: j.s0, g: j.g.map(g => block(d, g)) }; };
export const pack = (j, sd) => { const d = b64(j.data); return { c: j.c, s0: j.s0, g: j.g.map(g => group(d, g, sd)) }; };
export function track(j) {
  const M2 = j.n * 2, K = 105, V = new Uint8Array(M2 * 212); M.decodeVertexBuffer(V, M2, 212, b64(j.heights)); const v = new Int16Array(V.buffer), H = new Int16Array(M2 * K); for (let i = 0; i < M2; i++) { let a = 0; for (let k = 0; k < K; k++) { a = (a + v[i * 106 + k]) << 16 >> 16; H[i * K + k] = a; } }
  const R = b64(j.surfaces), P = new Uint8Array(M2 * K); let p = 0; for (let k = 0; k < K; k++) { let i = 0; while (i < M2) { const c = R[p++]; let n = 0, s = 0, x; do { x = R[p++]; n |= (x & 127) << s; s += 7; } while (x > 127); for (const e = i + n; i < e; i++) P[i * K + k] = c; } }
  const l = b64(j.line); return { meta: j, line: new Float32Array(l.buffer.slice(l.byteOffset, l.byteOffset + l.byteLength)), H, P };
}
// The ground of one square kilometre for the physics: every triangle with its surface, sorted into squares of four metres.
const KIND = { l_asph: 0, l_cobble: 0, l_deck: 0, l_kerb: 1, l_slab: 2, l_court: 2, l_grass: 4, l_forest: 20, l_water: 36, l_track: 5, l_soil: 6, l_stub: 22 }; // the low four bits are the surface, the rest tells meadow, wood, water and lawn apart
export function floor(C) {
  const L = C.g.filter(g => g.m in KIND); let n = 0; for (const g of L) { g.full = 0; for (let i = 0; i < g.k[0]; i++) g.full += g.k[1 + i * 6 + 4] * 3; n += g.full / 3; }
  const t = new Int16Array(n * 9), s = new Uint8Array(n), at = new Uint32Array(65537); let p = 0; const c16 = v => v < -32767 ? -32767 : v > 32767 ? 32767 : Math.round(v);
  for (const g of L) { const f = new Float32Array(g.v.buffer), i16 = new Int16Array(g.v.buffer), k = KIND[g.m]; for (let i = 0; i < g.full; i += 3, p++) { s[p] = k === 4 && i16[g.idx[i] * 16 + 13] > 128 ? 52 : k; for (let e = 0; e < 3; e++) { const v = g.idx[i + e] * 8, o = p * 9 + e * 3; t[o] = c16(f[v] * 63); t[o + 1] = c16(f[v + 1] * 100); t[o + 2] = c16(f[v + 2] * 63); } } }
  const box = i => { const o = i * 9, c = v => { v = Math.floor((v / 63 + 512) / 4); return v < 0 ? 0 : v > 255 ? 255 : v; }; return [c(Math.min(t[o], t[o + 3], t[o + 6])), c(Math.max(t[o], t[o + 3], t[o + 6])), c(Math.min(t[o + 2], t[o + 5], t[o + 8])), c(Math.max(t[o + 2], t[o + 5], t[o + 8]))]; };
  // a square of the grid lists only triangles that really reach into it: long thin ones would otherwise be everywhere
  const reach = (i, x, z) => { const o = i * 9, X = (x * 4 - 512) * 63, Z = (z * 4 - 512) * 63, w = 252; for (let e = 0; e < 3; e++) { const a = o + e * 3, b = o + (e + 1) % 3 * 3, q = o + (e + 2) % 3 * 3; let nx = -(t[b + 2] - t[a + 2]), nz = t[b] - t[a]; if (nx * (t[q] - t[a]) + nz * (t[q + 2] - t[a + 2]) < 0) { nx = -nx; nz = -nz; } const mx = nx > 0 ? X + w : X, mz = nz > 0 ? Z + w : Z; if (nx * (mx - t[a]) + nz * (mz - t[a + 2]) < 0) return false; } return true; };
  for (let i = 0; i < n; i++) { const [a, b, c, d] = box(i); for (let z = c; z <= d; z++) for (let x = a; x <= b; x++) if (reach(i, x, z)) at[z * 256 + x + 1]++; } for (let i = 0; i < 65536; i++) at[i + 1] += at[i]; const li = new Uint32Array(at[65536]), w = at.slice(0, 65536);
  for (let i = 0; i < n; i++) { const [a, b, c, d] = box(i); for (let z = c; z <= d; z++) for (let x = a; x <= b; x++) if (reach(i, x, z)) li[w[z * 256 + x]++] = i; } return { t, s, at, li };
}
// height of the ground inside a block, for whatever is set on it there
function probe(C) { const F = C.floor, t = F.t, c = v => v < 0 ? 0 : v > 255 ? 255 : v; let hit = -1, y = 0;
  const find = (x, z) => { const X = x * 63, Z = z * 63, i = c(Math.floor((z + 512) / 4)) * 256 + c(Math.floor((x + 512) / 4)); hit = -1; for (let q = F.at[i]; q < F.at[i + 1]; q++) { const o = F.li[q] * 9, ax = t[o], az = t[o + 2], bx = t[o + 3] - ax, bz = t[o + 5] - az, cx = t[o + 6] - ax, cz = t[o + 8] - az, D = bx * cz - cx * bz; if (!D) continue; const px = X - ax, pz = Z - az, u = (px * cz - cx * pz) / D, v = (bx * pz - px * bz) / D; if (u < -.002 || v < -.002 || u + v > 1.002) continue; hit = F.li[q]; y = (t[o + 1] + (t[o + 4] - t[o + 1]) * u + (t[o + 7] - t[o + 1]) * v) / 100; return; } };
  const h = (x, z) => { find(x, z); return hit < 0 ? null : y; }; h.kind = (x, z) => { find(x, z); return hit < 0 ? 0 : F.s[hit]; }; return h; }
// a soft dark edge on the ground all around every building
function contact(S, c, h, mesh) {
  const M = mesh('p_ao'), one = [255, 255, 255, 255], up = [0, 1, 0]; for (const v of S) { const n = v.length / 2; if (n < 3) continue; let A = 0; const P = []; for (let i = 0; i < n; i++) P.push([v[i * 2] / 50, v[i * 2 + 1] / 50]); for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; A += a[0] * b[1] - b[0] * a[1]; } const s = A > 0 ? 1 : -1, W = .95;
    for (let i = 1; i < n; i++) { const a = P[i - 1], b = P[i], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); if (l < .4) continue; const tx = dx / l, tz = dz / l, nx = tz * s, nz = -tx * s, m = Math.max(1, Math.round(l / 3)), k = M.cell(Math.floor((a[0] + 512) / 51.2) * 100 + Math.floor((a[1] + 512) / 51.2)); let p = -1; for (let e = 0; e <= m; e++) { const d = l * e / m, x = a[0] + tx * d, z = a[1] + tz * d, ex = e === 0 ? -.55 : e === m ? .55 : 0, X = x + nx * W + tx * ex, Z = z + nz * W + tz * ex, y1 = h(X, Z), y0 = h(x + nx * .32, z + nz * .32) ?? y1; if (y1 === null || Math.abs(y1 - y0) > 1.1) { p = -1; continue; } const o = M.v(x - nx * .05, y0 + .02, z - nz * .05, up, 0, 0, 0, 0, one); M.v(X, y1 + .02, Z, up, 0, 1, 0, 0, one); if (p >= 0) k.add(1, ...(s > 0 ? [p, p + 1, o, p + 1, o + 1, o] : [p, o, p + 1, p + 1, o, o + 1])); p = o; } } }
}
// where buildings stand, one bit for every square metre: nothing grows there
function plot(S) { const b = new Uint8Array(131072); for (const v of S) { const n = v.length / 2; let lo = 1e9, hi = -1e9; for (let i = 0; i < n; i++) { lo = Math.min(lo, v[i * 2 + 1]); hi = Math.max(hi, v[i * 2 + 1]); } for (let z = Math.max(0, Math.floor(lo / 50 + 512)); z <= Math.min(1023, hi / 50 + 512); z++) { const y = (z + .5 - 512) * 50, X = []; for (let i = 0, k = n - 1; i < n; k = i++) { const a = v[i * 2 + 1], c = v[k * 2 + 1]; if (a > y !== c > y) X.push(v[i * 2] + (y - a) / (c - a) * (v[k * 2] - v[i * 2])); } X.sort((p, q) => p - q); for (let i = 1; i < X.length; i += 2) for (let x = Math.max(0, Math.round(X[i - 1] / 50 + 512)); x < Math.min(1024, Math.round(X[i] / 50 + 512)); x++) b[z * 128 + (x >> 3)] |= 1 << (x & 7); } } return b; }
// a parked car stands on its four wheels, whatever lies beneath them
function seat(q, h, cy) { const x = q[1] / 50, z = q[2] / 50, s = Math.sin(q[4] / 1000), c = Math.cos(q[4] / 1000), w = (l, r) => h(x + s * l + c * r, z + c * l - s * r), a = w(1.35, .75), b = w(1.35, -.75), d = w(-1.35, .75), e = w(-1.35, -.75); if (a === null || b === null || d === null || e === null || Math.max(a, b, d, e) - Math.min(a, b, d, e) > 1.4) return; const gl = (a + b - d - e) / 5.4, gr = (a + d - b - e) / 3; q[3] = ((a + b + d + e) / 4 + cy) * 50; q[6] = -(s * gl + c * gr) * 1000; q[7] = -(c * gl - s * gr) * 1000; }
// and one under every parked car
function patch([, X, Z, , H], c, h, mesh) { const M = mesh('p_ao'), x = X / 50, z = Z / 50, s = Math.sin(H / 1000), q = Math.cos(H / 1000), k = M.cell(Math.floor((x + 512) / 51.2) * 100 + Math.floor((z + 512) / 51.2)), o = M.n, L = [-2.75, -1.95, 1.95, 2.75], W = [-1.35, -.72, .72, 1.35]; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const a = x + s * L[i] + q * W[j], b = z + q * L[i] - s * W[j], y = h(a, b); M.v(a, (y ?? h(x, z) ?? -99) + .02, b, [0, 1, 0], 0, i % 3 && j % 3 ? .04 : 1, 0, 0, [255, 255, 255, 255]); } for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const a = o + i * 4 + j; k.add(1, a, a + 4, a + 1, a + 1, a + 4, a + 5); } }
export const country = j => { const C = blocks(j); C.floor = floor(C); C.s = (j.s || []).flatMap(v => { const o = []; for (let i = 2; i < v.length; i += 2) o.push([v[i - 2] / 50, v[i - 1] / 50, v[i] / 50, v[i + 1] / 50, 900]); return o; }); for (const v of j.sw || []) C.s.push([v[0] / 50, v[1] / 50, v[2] / 50, v[3] / 50, v[4] / 50]); C.floor.b = plot(j.s || []); if (j.x || j.p) { const h = probe(C), more = []; for (const q of j.p?.m || []) if (q[0] > 5 && q[0] < 11) seat(q, h, C.c[1]); C.g.push(...town(j.x || [], C.c, mesh => { contact(j.s || [], C.c, h, mesh); if (j.p) { C.s.push(...props(j.p, C.c, mesh, h)); for (const q of j.p.m || []) if (q[0] > 5 && q[0] < 11) patch(q, C.c, h, mesh); } }, h, more)); C.p = [...(j.p?.m || []), ...more]; } if (j.t) C.t = trees(b64(j.data), j.t); return C; };
// trees: twelve bytes each, see wood() in land.js
export function trees(d, t) { const V = new Uint8Array(t.n * 12); M.decodeVertexBuffer(V, t.n, 12, d.subarray(t.v[0], t.v[0] + t.v[1])); return V; }
