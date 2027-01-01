// Background thread: turns the sound of a film into AAC. The encoder comes with the game, because browsers differ in what they offer and a film
// with sound in another format plays silently on an iPad.
import create from '../lib/aac.js';
let M, c, n = 0; const fn = (k, r, a) => M.cwrap(k, r, a), F = {};
const drain = () => { const out = []; let size; while ((size = F.packet(c)) > 0) { const p = F.data(c), d = M.HEAPU8.slice(p, p + size); if (n++) out.push(d); } return out; }; // the first packet only holds the encoder's own run-in
onmessage = async ({ data: q }) => {
  try {
    if (q.rate) { M = await create(); Object.assign(F, { init: fn('init_encoder', 'number', ['number', 'number', 'number']), size: fn('get_encoder_frame_size', 'number', ['number']), ex: fn('get_encoder_extradata', 'number', ['number']), exn: fn('get_encoder_extradata_size', 'number', ['number']), input: fn('get_encode_input_ptr', 'number', ['number', 'number']), send: fn('send_frame', 'number', ['number', 'number']), packet: fn('receive_packet', 'number', ['number']), flush: fn('flush_encoder_start', null, ['number']), data: fn('get_encoded_data', 'number', ['number']) }); c = F.init(2, q.rate, q.bits); if (!c) throw new Error('no encoder'); const p = F.ex(c); postMessage({ size: F.size(c), info: M.HEAPU8.slice(p, p + F.exn(c)) }); return; }
    if (q.pcm) { const p = F.input(c, q.pcm.byteLength); M.HEAPU8.set(new Uint8Array(q.pcm.buffer), p); if (F.send(c, BigInt(q.at)) < 0) throw new Error('encoder refused the sound'); } else F.flush(c);
    const out = drain(); postMessage({ out, end: !q.pcm }, out.map(d => d.buffer));
  } catch (e) { postMessage({ err: String(e) }); }
};
