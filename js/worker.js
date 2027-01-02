// Background thread: fetches and unpacks the next stretch of circuit so the picture never waits.
import { ready, blocks, country } from './unpack.js';
async function get(url) { for (let t = 0; ; t++) { try { const r = await fetch(url); if (r.ok) return r; throw new Error(r.status); } catch (e) { if (t > 2) throw e; await new Promise(f => setTimeout(f, 500 * (t + 1))); } } }
const pick = (j, url) => { const k = url.split('#')[1]; return k ? j[k] : j; }; // one block out of a file that holds several
onmessage = async ({ data: { id, url, img, land } }) => {
  try {
    if (img) { // a picture used as data: one byte a pixel comes back
      const read = async u => { const im = await createImageBitmap(await (await get(u)).blob(), { colorSpaceConversion: 'none' }), W = im.width, H = im.height, x = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); im.close(); return [x.getImageData(0, 0, W, H).data, W, H]; };
      const [[p, W, H], [q, , h]] = await Promise.all([read(url), read(img)]), o = new Uint8Array(W * H), rg = new Uint8Array(W * H * 2).fill(255); for (let i = 0; i < o.length; i++) o[i] = rg[i * 2] = p[i * 4]; for (let i = 0; i < W * h; i++) rg[i * 2 + 1] = q[i * 4]; postMessage({ id, o: { g: o, rg } }, [o.buffer, rg.buffer]); return;
    }
    await ready; const o = (land ? country : blocks)(pick(await (await get(url)).json(), url)), T = []; if (o.floor) T.push(...Object.values(o.floor).map(a => a.buffer)); if (o.t) T.push(o.t.buffer); for (const g of o.g) T.push(g.v.buffer, g.idx.buffer); postMessage({ id, o }, T);
  } catch (e) { postMessage({ id, err: String(e) }); }
};
