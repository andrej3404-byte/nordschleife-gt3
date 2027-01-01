// Touch, tilt, game controller and keyboard, all boiled down to steer / throttle / brake.
import { Pad } from './pad.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
// what each controller button does while driving (standard layout)
const KEYS = { 2: 'reset', 3: 'camera', 4: 'down', 5: 'up', 8: 'clean', 9: 'pause', 10: 'limit', 12: 'lights', 13: 'weather', 14: 'music', 15: 'next' };
export class Input {
  constructor(el) {
    this.el = el; this.steer = 0; this.throttle = 0; this.brake = 0; this.hand = 0; this.events = []; this.keys = {}; this.touch = { steer: null, gas: null, brake: null, hand: null, back: null }; this.held = { hand: 0, back: 0 }; this.raw = 0; this.g = 0; this.b = 0; this.mode = 'touch'; this.tiltOn = false; this.tilt0 = null; this.tiltV = 0; this.pad = new Pad(); this.look = 0; this.dead = .08; this.soft = 1.6; this.ctl = 1; this.swap = false; this.enabled = false; this.last = 'touch';
    const $ = id => document.getElementById(id); this.zs = $('steerZone'); this.zg = $('gas'); this.zb = $('brake'); this.knob = $('steerKnob');
    const on = (z, k, f) => { z.addEventListener('pointerdown', e => { if (this.touch[k] != null) return; this.touch[k] = e.pointerId; z.setPointerCapture?.(e.pointerId); this.last = 'touch'; f(e, true); e.preventDefault(); }); z.addEventListener('pointermove', e => { if (this.touch[k] === e.pointerId) f(e, false); }); const up = e => { if (this.touch[k] !== e.pointerId) return; this.touch[k] = null; f(null); }; z.addEventListener('pointerup', up); z.addEventListener('pointercancel', up); z.addEventListener('lostpointercapture', up); };
    on(this.zs, 'steer', (e, down) => { if (!e) { this.raw = 0; this.rest(); return; } const w = Math.min(150, innerWidth * .13); if (down) { this.x0 = e.clientX; this.y0 = e.clientY; this.knob.classList.add('on'); } let d = e.clientX - this.x0; if (Math.abs(d) > w) { this.x0 = e.clientX - Math.sign(d) * w; d = Math.sign(d) * w; } this.raw = -d / w; this.knob.style.transform = `translate(${this.x0}px,${this.y0}px) scale(${this.ctl})`; this.knob.firstElementChild.style.transform = `rotate(${(d / w * 95).toFixed(1)}deg)`; });
    const pedal = (z, set) => (e) => { if (!e) { set(0); z.style.setProperty('--v', 0); return; } const r = z.getBoundingClientRect(), v = clamp((r.bottom - e.clientY) / r.height / .62, .22, 1); set(v); z.style.setProperty('--v', v); }; on(this.zg, 'gas', pedal(this.zg, v => this.g = v)); on(this.zb, 'brake', pedal(this.zb, v => this.b = v));
    for (const [id, k] of [['bHand', 'hand'], ['bBack', 'back']]) on($(id), k, e => { this.held[k] = e ? 1 : 0; $(id).classList.toggle('on', !!e); }); // only while a finger is on them
    addEventListener('keydown', e => { if (e.target.matches?.('input,select')) return; const k = e.key.toLowerCase(); if (!this.keys[k]) { if (k === 'c') this.fire('camera'); if (k === 'r') this.fire('reset'); if (k === 'escape' || k === 'p') this.fire('pause'); if (k === 'e' || k === 'x') this.fire('up'); if (k === 'q' || k === 'z') this.fire('down'); if (k === 'm') this.fire('music'); if (k === 'l') this.fire('lights'); if (k === 'v') this.fire('limit'); if (k === 'n') this.fire('wipers'); } this.keys[k] = 1; if (/^arrow| /.test(k) && this.enabled) { e.preventDefault(); this.last = 'keys'; } if (/^[wasd]$/.test(k)) this.last = 'keys'; }); addEventListener('keyup', e => this.keys[e.key.toLowerCase()] = 0); addEventListener('blur', () => { this.keys = {}; });
    this.rest(); addEventListener('resize', () => this.rest());
    this._tilt = e => { const b = e.beta, g = e.gamma; if (b == null) return; const o = screen.orientation?.angle ?? window.orientation ?? 90; const a = o === 90 ? b : o === 270 || o === -90 ? -b : g; this.tiltSeen = true; if (this.tilt0 == null) this.tilt0 = a; this.tiltV += (a - this.tilt0 - this.tiltV) * .55; };
  }
  rest() { const k = this.ctl, s = (innerHeight < 560 ? 84 : 118) * k + 18, l = Math.max(22, innerWidth * .02) + 118 * k, x = this.swap ? innerWidth - l : l; this.knob.classList.remove('on'); this.knob.style.transform = `translate(${x}px,${innerHeight - s}px) scale(${k})`; this.knob.firstElementChild.style.transform = ''; }
  fire(n) { this.on?.(n); }
  // resolves to false where the device or app gives a page no motion data
  async enableTilt() {
    try { const pm = await Promise.race([window.claude?.use?.('permissions') ?? null, new Promise(r => setTimeout(r, 1500, null))]); if (pm?.request) await pm.request(['motion']).catch(() => 0); if (typeof DeviceOrientationEvent === 'undefined') return false; if (DeviceOrientationEvent.requestPermission) { if (await DeviceOrientationEvent.requestPermission() !== 'granted') return false; } } catch { return false; }
    this.tiltSeen = false; this.tilt0 = null; addEventListener('deviceorientation', this._tilt); await new Promise(r => setTimeout(r, 1100)); if (!this.tiltSeen) { removeEventListener('deviceorientation', this._tilt); return false; } return this.tiltOn = true;
  }
  disableTilt() { removeEventListener('deviceorientation', this._tilt); this.tiltOn = false; }
  centre() { this.tilt0 = null; this.tiltV = 0; }
  update(dt) {
    let s = 0, g = 0, b = 0, h = 0, rate = 9; const P = this.pad; this.look = 0;
    if (P.live) {
      if (P.moved()) this.last = 'pad'; if (this.last === 'pad') { const a = Math.abs(P.lx), d = this.dead, q = a <= d ? 0 : (Math.min(a, .98) - d) / (.98 - d), tr = v => v < .03 ? 0 : (v - .03) / .97; s = -Math.sign(P.lx) * Math.pow(q, this.soft); g = tr(P.b[7]); b = tr(P.b[6]); h = P.b[1] > .5 ? 1 : 0; rate = 14; this.look = P.ry > .8 ? 3.1416 : Math.abs(P.rx) > .2 ? P.rx * 1.35 : 0; }
      for (let i = 0; i < 16; i++) if (KEYS[i] && P.hit(i)) this.fire(KEYS[i]);
    }
    if (this.last === 'keys') { const k = this.keys; s = (k.arrowleft || k.a ? 1 : 0) - (k.arrowright || k.d ? 1 : 0); g = k.arrowup || k.w ? 1 : 0; b = k.arrowdown || k.s ? 1 : 0; h = k[' '] ? 1 : 0; rate = 4.2; }
    if (this.last === 'touch') { const r = this.raw; s = Math.sign(r) * Math.pow(Math.abs(r), 1.35); if (this.tiltOn) { const t = clamp(-this.tiltV / 26, -1, 1); s = Math.sign(t) * Math.pow(Math.abs(t), 1.25); } g = this.g; b = this.b; rate = 11; }
    this.steer += clamp(s - this.steer, -rate * dt, rate * dt); this.throttle += clamp(g - this.throttle, -12 * dt, 6 * dt); this.brake += clamp(b - this.brake, -14 * dt, 9 * dt); this.hand = h || this.held.hand; this.back = this.held.back > 0 || this.last === 'pad' && P.live && P.b[11] > .5 || this.last === 'keys' && !!this.keys.b; if (this.back) this.look = 3.1416;
  }
}
