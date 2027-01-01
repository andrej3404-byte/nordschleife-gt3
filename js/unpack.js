// Turns the JSON packs in assets/ into typed arrays. A pack is a header plus base64
// buffers, the way glTF embeds geometry; vertex and index data are meshopt-coded.
// No rendering code here: it also runs in the background worker and in Node.
import { MeshoptDecoder as M } from '../lib/meshopt_decoder.module.js';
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
