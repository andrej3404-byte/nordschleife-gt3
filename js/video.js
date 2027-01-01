// Turning a replay into a film. Every picture gets the time it belongs to, an even step after the last one, no matter how long it took to draw.
import { Muxer, StreamTarget } from '../lib/mp4-muxer.js';
import { Tape } from './audio.js';
// how many bits each dot of each picture may take; slower films get a little more, since more changes from one picture to the next
export const QUALITY = { small: .06, good: .11, high: .16, best: .28 };
export const bits = (w, h, o) => Math.round(Math.min(90e6, Math.max(1.5e6, w * h * o.fps * QUALITY[o.q] * (o.fps < 50 ? 1.3 : 1))));
const wait = ms => new Promise(f => setTimeout(f, ms)), within = (p, ms) => Promise.race([p, wait(ms).then(() => { throw new Error('no answer'); })]);
// what this device can really encode at this size: asked for, then tried with one picture, because some browsers promise more than they keep
const KINDS = [...['avc1.640033', 'avc1.640034', 'avc1.640032', 'avc1.64002a', 'avc1.4d0033', 'avc1.42e033', 'avc1.42e02a'].map(c => [c, 'avc']), ['hvc1.1.6.L153.B0', 'hevc'], ['vp09.00.51.08', 'vp9'], ['av01.0.13M.08', 'av1']];
async function choose(canvas, w, h, o) {
  if (!('VideoEncoder' in window) || !('VideoFrame' in window)) return null; const bitrate = bits(w, h, o);
  for (const [codec, mux] of KINDS) {
    const cfg = { codec, width: w, height: h, bitrate, framerate: o.fps, latencyMode: 'quality' }; if (mux === 'avc') cfg.avc = { format: 'avc' }; if (mux === 'hevc') cfg.hevc = { format: 'hevc' }; let e;
    try { const s = await VideoEncoder.isConfigSupported(cfg); if (!s.supported) continue; let got = 0, bad = null; e = new VideoEncoder({ output: () => got++, error: x => bad = x }); e.configure(cfg); const f = new VideoFrame(canvas, { timestamp: 0, duration: 16667 }); e.encode(f, { keyFrame: true }); f.close(); await within(e.flush(), 6000); if (!got || bad) continue; return { cfg, mux }; } catch { } finally { try { e?.close(); } catch { } }
  } return null;
}
// Sound for the film, always as AAC. packets: called with each finished piece and its place in time
class Voice {
  static async open(packets, fail, kbit) {
    if (!window.OfflineAudioContext || !window.Worker) return null; const v = new Voice(); v.packets = packets; v.rest = [new Float32Array(0), new Float32Array(0)]; v.at = v.k = v.open_ = 0; v.peak = 0;
    try {
      const w = v.w = new Worker(new URL('./aac.js', import.meta.url), { type: 'module' }); const info = await within(new Promise((ok, no) => { w.onerror = e => no(new Error(e.message || 'sound worker')); w.onmessage = ({ data: d }) => d.err ? no(new Error(d.err)) : ok(d); w.postMessage({ rate: 48000, bits: kbit * 1000 }); }), 15000); v.n = info.size;
      v.meta = { decoderConfig: { codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, description: info.info } }; w.onerror = e => fail(new Error(e.message || 'sound worker')); w.onmessage = ({ data: d }) => { if (d.err) { fail(new Error(d.err)); v.done?.(); return; } for (const p of d.out) { v.packets(p, v.k++ * v.n / 48000, v.n / 48000, v.meta); } if (d.end) v.done?.(); }; return v;
    } catch (e) { console.warn('no sound for the film:', e); v.close(); return null; }
  }
  // any length of stereo sound; passed on in the encoder's own portions
  pcm(L, R, last) {
    const [a, b] = this.rest, N = a.length + L.length, l = new Float32Array(N), r = new Float32Array(N); l.set(a); l.set(L, a.length); r.set(b); r.set(R, b.length); for (let i = 0; i < L.length; i += 7) this.peak = Math.max(this.peak, Math.abs(L[i])); let i = 0;
    for (; i + this.n <= N || last && i < N; i += this.n) { const q = new Float32Array(this.n * 2); for (let j = 0; j < this.n && i + j < N; j++) { q[j * 2] = l[i + j]; q[j * 2 + 1] = r[i + j]; } this.w.postMessage({ pcm: q, at: this.at }, [q.buffer]); this.at += this.n; } this.rest = [l.slice(i), r.slice(i)];
  }
  async end() { const z = new Float32Array(this.n); this.pcm(z, z, true); await within(new Promise(f => { this.done = f; this.w.postMessage({}); }), 60000); } // one portion of silence pushes the last real one out
  close() { this.w?.terminate(); this.w = null; }
}
// The file grows in pieces the browser may keep outside the page's own memory; only its first bytes stay at hand, because the length is written there last.
class Pile {
  constructor() { this.parts = []; this.now = []; this.size = 0; this.held = 0; this.head = null; }
  add(d, pos) {
    if (pos < this.size) { const H = this.head; if (pos + d.length <= H.length) H.set(d, pos); else throw new Error('cannot rewrite the film'); return; }
    if (pos > this.size) throw new Error('gap in the film'); let c = d.slice(); this.size += c.length; if (!this.head) { this.head = c; return; } if (this.head.length < 64) { const j = new Uint8Array(this.head.length + c.length); j.set(this.head); j.set(c, this.head.length); this.head = j; return; }
    this.now.push(c); this.held += c.length; if (this.held > 8e6) { this.parts.push(new Blob(this.now)); this.now = []; this.held = 0; }
  }
  blob(type) { return new Blob([this.head, ...this.parts, ...this.now], { type }); }
}
// the usual way: pictures through WebCodecs as H.264, sound as AAC, both in an MP4
class Film {
  constructor(canvas, v, o) { this.c = canvas; this.cfg = v; this.fps = o.fps; this.o = o; this.pile = new Pile(); this.err = null; this.type = 'video/mp4'; this.ext = 'mp4'; this.exact = true; this.sound = false; }
  async open(snd) {
    const fail = e => this.err ||= e, v = this.cfg; if (snd) this.a = await Voice.open((d, t, n, m) => { try { this.mux.addAudioChunkRaw(d, 'key', Math.round(t * 1e6), Math.round(n * 1e6), m); } catch (e) { fail(e); } }, fail, this.o.snd);
    this.mux = new Muxer({ target: new StreamTarget({ onData: (d, p) => this.pile.add(d, p) }), fastStart: false, firstTimestampBehavior: 'strict', video: { codec: v.mux, width: v.cfg.width, height: v.cfg.height, frameRate: this.fps }, ...(this.a ? { audio: { codec: 'aac', numberOfChannels: 2, sampleRate: 48000 } } : {}) });
    this.v = new VideoEncoder({ output: (c, m) => { try { this.mux.addVideoChunk(c, m); } catch (e) { fail(e); } }, error: fail }); this.v.configure(v.cfg); if (this.a) this.tape = new Tape(snd, (L, R) => this.a?.w && this.a.pcm(L, R), 1 / this.fps); return this;
  }
  async frame(i) { if (this.err) throw this.err; const f = new VideoFrame(this.c, { timestamp: Math.round(i * 1e6 / this.fps), duration: Math.round(1e6 / this.fps) }); this.v.encode(f, { keyFrame: i % (this.fps * 2) === 0 }); f.close(); while (this.v.encodeQueueSize > 4 && !this.err) await wait(3); }
  async end(seconds) { if (this.tape) await this.tape.end(seconds); await this.v.flush(); if (this.a) { await this.a.end(); this.sound = this.a.peak > .001; } if (this.err) throw this.err; this.mux.finalize(); this.close(); return this.pile.blob(this.type); }
  close() { try { if (this.v && this.v.state !== 'closed') this.v.close(); } catch { } this.a?.close(); }
}
// The fallback for browsers without WebCodecs. MediaRecorder stamps pictures with the clock on the wall, so this one is only as even as the drawing is quick.
class Camcorder {
  constructor(canvas, o) {
    this.fps = o.fps; this.type = ['video/mp4;codecs=avc1.640033', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(t => MediaRecorder.isTypeSupported?.(t)) || ''; this.ext = /mp4/.test(this.type) ? 'mp4' : 'webm'; this.exact = this.sound = false; let s = canvas.captureStream(0), t = s.getVideoTracks()[0]; if (!t.requestFrame) { s = canvas.captureStream(o.fps); t = s.getVideoTracks()[0]; } this.t = t; this.got = []; this.r = new MediaRecorder(s, { ...(this.type ? { mimeType: this.type } : {}), videoBitsPerSecond: bits(canvas.width, canvas.height, o) }); this.r.ondataavailable = e => e.data.size && this.got.push(e.data); this.r.onerror = e => this.err = e.error || new Error('recorder'); this.r.start(1000); this.t0 = performance.now();
  }
  async frame(i) { if (this.err) throw this.err; this.t.requestFrame?.(); const left = this.t0 + (i + 1) * 1000 / this.fps - performance.now(); if (left > 1) await wait(left); }
  async end() { await new Promise(f => { this.r.onstop = f; this.r.stop(); }); this.t.stop(); return new Blob(this.got, { type: this.type.split(';')[0] || 'video/webm' }); }
  close() { try { if (this.r.state !== 'inactive') this.r.stop(); this.t.stop(); } catch { } }
}
// o: fps, q (see QUALITY), snd: kilobits a second for the sound, 0 for none
export async function film(canvas, snd, o) {
  const v = await choose(canvas, canvas.width, canvas.height, o); if (v) return new Film(canvas, v, o).open(o.snd ? snd : null); if (window.MediaRecorder && canvas.captureStream) return new Camcorder(canvas, o); return null;
}

// Handing the film over. Inside Claude the app has to ask; on the iPad the share sheet offers Save Video; elsewhere it is an ordinary download.
let store = null; export const ready = () => { try { store ||= window.claude?.use?.('downloads')?.catch?.(() => null) || null; } catch { store = null; } };
export async function keep(blob, name) {
  const s = store && await Promise.race([store, wait(1500).then(() => null)]); if (s) { try { await s.save({ filename: name, data: blob }); return 'saved'; } catch (e) { if (e?.code === 'declined') return 'no'; if (e?.code === 'rate_limited') return 'again'; if (e?.code === 'host_unavailable') return 'host'; throw e; } }
  const f = new File([blob], name, { type: blob.type }); if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return 'saved'; } catch (e) { if (e.name === 'AbortError') return 'no'; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); return 'saved';
}
