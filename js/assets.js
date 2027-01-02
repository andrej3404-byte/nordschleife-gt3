// Fetching files and handing them to three.js.
import * as THREE from 'three';
import { country, ready, pack, track, blocks } from './unpack.js';
export { ready, pack, track };

export const opts = { half: false, r: null, sq: null }; // r: the renderer, sq: the texture squeezer (astc.js)
// decoded pictures are big, so only a few small ones or a single large one are in memory at any moment
let room = 3; const queue = []; const next = () => { while (queue.length && queue[0][0] <= room) { const [w, go] = queue.shift(); room -= w; go(); } }, seat = w => new Promise(go => { queue.push([w, go]); next(); });
export const stats = { got: 0, want: 0, name: '' };
const BASE = 'assets/';
export async function fetchBuf(path, count = true) {
  for (let t = 0; ; t++) {
    try {
      const r = await fetch(BASE + path); if (!r.ok) throw new Error(path + ' ' + r.status);
      if (!count || !r.body) { const b = await r.arrayBuffer(); if (count) stats.got += b.byteLength; return b; }
      const rd = r.body.getReader(), parts = []; let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; stats.got += value.length; }
      const o = new Uint8Array(n); let p = 0; for (const c of parts) { o.set(c, p); p += c.length; } return o.buffer;
    } catch (e) { if (t >= 3) throw e; await new Promise(f => setTimeout(f, 400 * (t + 1))); }
  }
}
export const json = async p => JSON.parse(new TextDecoder().decode(await fetchBuf(p)));
function drop() { this.array = null; }
export function geometry(g, keepCpu = false) {
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(g.pos, 3)); G.setAttribute('normal', new THREE.BufferAttribute(g.nor, 4, true)); G.setAttribute('uv', new THREE.BufferAttribute(g.uv, 2)); if (g.sd) G.setAttribute('sd', new THREE.BufferAttribute(g.sd, 2)); G.setAttribute('tone', new THREE.BufferAttribute(g.col, 4, true)); G.setIndex(new THREE.BufferAttribute(g.idx, 1)); if (!keepCpu) for (const a of [...Object.values(G.attributes), G.index]) a.onUpload(drop); // the GPU has its own copy
  const b = g.b; G.boundingSphere = new THREE.Sphere(new THREE.Vector3((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2), Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2); return G;
}
// scenery: one buffer for everything about a vertex (see block() in unpack.js and VERT in world.js)
export function scenery(g) {
  const G = new THREE.BufferGeometry(), B = new THREE.InterleavedBuffer(g.v, 8); for (const [n, o] of [['a0', 0], ['a1', 4]]) { const a = new THREE.InterleavedBufferAttribute(B, 4, o, false); a.gpuType = THREE.IntType; G.setAttribute(n, a); } G.setIndex(new THREE.BufferAttribute(g.idx, 1)); B.onUpload(drop); G.index.onUpload(drop);
  const b = g.b; G.boundingSphere = new THREE.Sphere(new THREE.Vector3((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2), Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2); return G;
}
// circuit tiles go through the worker; if a browser refuses workers, the main thread does it
let wk, seq = 0; const wait = new Map();
try { wk = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); wk.onmessage = ({ data }) => { const w = wait.get(data.id); wait.delete(data.id); data.err ? w[1](new Error(data.err)) : w[0](data.o); }; wk.onerror = () => { wk = null; for (const w of wait.values()) w[1](new Error('worker')); wait.clear(); }; } catch { wk = null; }
export async function tilePack(path) { if (wk) try { return await new Promise((ok, no) => { const id = ++seq; wait.set(id, [ok, no]); wk.postMessage({ id, url: new URL(BASE + path, document.baseURI).href }); }); } catch { } return blocks(await json(path)); }

export async function landPack(path) { if (wk) try { return await new Promise((ok, no) => { const id = ++seq; wait.set(id, [ok, no]); wk.postMessage({ id, land: 1, url: new URL(BASE + path, document.baseURI).href }); }); } catch { } const j = await json(path), k = path.split('#')[1]; return country(k ? j[k] : j); }
// the sunlight map of a tile, decoded in the background; null where the browser cannot do that there
export async function shadePack(path) { if (!wk) return null; try { return await new Promise((ok, no) => { const id = ++seq; wait.set(id, [ok, no]); const at = p => new URL(BASE + p, document.baseURI).href; wk.postMessage({ id, img: at(path.replace(/(\d+\.webp)$/, 'a$1')), url: at(path) }); /* sunlight, and beside it the small shadows at the foot of things */ }); } catch { return null; } }
export async function texture(path, { srgb = true, repeat = true, aniso = 4, mips = true, flip = false, keep = false, two = false, one = false, squeeze = srgb } = {}) {
  const b = await fetchBuf(path); const w = b.byteLength > 250e3 ? 3 : 1; await seat(w);
  try { return await make(b, path, { srgb, repeat, aniso, mips, flip, keep, two, one, squeeze }); } finally { room += w; next(); }
}
async function make(b, path, { srgb, repeat, aniso, mips, flip, keep, two, one, squeeze }) {
  const blob = new Blob([b], { type: path.endsWith('.png') ? 'image/png' : 'image/webp' }); let img;
  try { img = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: flip ? 'flipY' : 'from-image' }); } catch { img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(blob); }); }
  if (opts.half && !keep && img.width >= 1024) try { const s = await createImageBitmap(img, 0, 0, img.width, img.height, { resizeWidth: img.width / 2, resizeHeight: img.height / 2, resizeQuality: 'medium', premultiplyAlpha: 'none' }); img.close?.(); img = s; } catch { }
  if (opts.sq?.ok && squeeze && !two && img.close && img.width * img.height >= 65536) { const T = new THREE.Texture(); T.flipY = false; T.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; T.wrapS = T.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; T.generateMipmaps = false; opts.sq.into(T, img, img.width, img.height, srgb, mips, repeat, aniso); img.close(); return T; }
  const t = new THREE.Texture(img); t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.anisotropy = aniso; t.generateMipmaps = mips; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; if (two) t.format = THREE.RGFormat; if (one) t.format = THREE.RedFormat; t.needsUpdate = true;
  const size = { width: img.width, height: img.height }; t.onUpdate = () => { if (img.close) img.close(); t.onUpdate = null; t.image = t.source.data = size; }; if (opts.r) opts.r.initTexture(t); // the GPU has it, free the CPU copy
  return t;
}
