// Game controllers: PS4, PS5, Xbox One and Xbox Series X|S, plus anything else a browser reports in the standard layout.
// Reads the sticks and triggers, drives the menus, and shakes the controller where the browser allows it.
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const KIND = { ps5: 'PS5 controller', ps4: 'PS4 controller', xbox: 'Xbox controller', pad: 'Controller' };
// Safari says "DualSense Wireless Controller Extended Gamepad"; Chrome and Firefox add maker 054c or 045e and a product number
export function kindOf(id) {
  const s = id.toLowerCase(); if (/dualsense|0ce6|0df2|playstation 5|ps5/.test(s)) return 'ps5'; if (/dualshock|05c4|09cc|0ba0|playstation 4|ps4/.test(s) || /054c/.test(s)) return 'ps4';
  if (/xbox|xinput|045e|x-box/.test(s)) return 'xbox'; if (/^wireless controller/.test(s)) return 'ps4'; return 'pad';
}
// button order of the standard layout: 0 bottom, 1 right, 2 left, 3 top, 4 L1, 5 R1, 6 L2, 7 R2, 8 share/view, 9 options/menu, 10 L3, 11 R3, 12-15 d-pad, 16 home
const N = 17, RAW_PS = [1, 2, 0, 3, 4, 5, 6, 7, 8, 9, 10, 11], LINUX_X = [0, 1, 2, 3, 4, 5, -1, -1, 6, 7, 9, 10], LINUX_PS = [0, 1, 3, 2, 4, 5, 6, 7, 8, 9, 11, 12];

export class Pad {
  constructor() {
    this.b = new Float32Array(N); this.was = new Uint8Array(N); this.lx = this.ly = this.rx = this.ry = 0; this.on = false; this.kind = 'pad'; this.idx = -1; this.active = false; this.wait = 0; this.rep = 0; this.dir = ''; this.sent = 0; this.shakeA = this.shakeB = 0;
    addEventListener('gamepadconnected', e => this._join(e.gamepad)); addEventListener('gamepaddisconnected', e => { if (e.gamepad.index === this.idx) { this.on = this.active = false; this.idx = -1; this.b.fill(0); this.lx = this.ly = this.rx = this.ry = 0; this.onLeave?.(); } });
  }
  _join(p) { if (!p || this.on && this.idx === p.index) return; this.on = true; this.idx = p.index; this.kind = kindOf(p.id); this.was.fill(1); this.onJoin?.(this.kind); }
  get name() { return KIND[this.kind]; }
  // once a frame; true while a controller is there. Browsers announce one on its first button press, so without one only look now and then.
  poll() { return this.live = !this.on && (this.idle = (this.idle || 0) + 1) % 30 ? false : this._poll(); }
  _poll() {
    let L; try { L = navigator.getGamepads ? navigator.getGamepads() : null; } catch { L = null; } if (!L) return false; let p = this.idx >= 0 ? L[this.idx] : null; if (!p || !p.connected) { p = null; for (let i = 0; i < L.length; i++) if (L[i] && L[i].connected) { p = L[i]; break; } if (!p) return this.on = false; this.idx = -1; } if (this.idx !== p.index) this._join(p);
    const B = p.buttons, A = p.axes, b = this.b, v = i => { const q = B[i]; return q ? Math.max(q.value || 0, q.pressed && !q.value ? 1 : 0) : 0; };
    if (p.mapping === 'standard' || B.length >= 16 && A.length <= 4) { for (let i = 0; i < N; i++) b[i] = v(i); this.lx = A[0] || 0; this.ly = A[1] || 0; this.rx = A[2] || 0; this.ry = A[3] || 0; }
    else { // browsers that pass the raw report through
      const ps = this.kind !== 'xbox', lin = A.length === 8, M = lin ? ps ? LINUX_PS : LINUX_X : RAW_PS; b.fill(0); for (let i = 0; i < M.length; i++) if (M[i] >= 0) b[i] = v(M[i]); this.lx = A[0] || 0; this.ly = A[1] || 0; const T = x => clamp(((x ?? -1) + 1) / 2, 0, 1);
      if (lin) { this.rx = A[3] || 0; this.ry = A[4] || 0; b[6] = T(A[2]); b[7] = T(A[5]); b[12] = A[7] < -.5 ? 1 : 0; b[13] = A[7] > .5 ? 1 : 0; b[14] = A[6] < -.5 ? 1 : 0; b[15] = A[6] > .5 ? 1 : 0; } else { this.rx = A[2] || 0; this.ry = A[5] || 0; const h = A[9]; if (h != null && h <= 1.01) { const q = Math.round((h + 1) * 3.5); b[12] = q === 7 || q <= 1 ? 1 : 0; b[15] = q >= 1 && q <= 3 ? 1 : 0; b[13] = q >= 3 && q <= 5 ? 1 : 0; b[14] = q >= 5 && q <= 7 ? 1 : 0; } }
    }
    this.p = p; return true;
  }
  // true in the one frame a button goes down
  hit(i) { const d = this.b[i] > .5; if (d && !this.was[i]) { this.was[i] = 1; return true; } if (!d) this.was[i] = 0; return false; }
  moved() { if (Math.abs(this.lx) > .25 || Math.abs(this.ly) > .4) return true; for (let i = 0; i < 16; i++) if (this.b[i] > .15) return true; return false; }
  // stick or d-pad as menu steps, repeating while held
  step(dt) { const h = this.b[15] - this.b[14] + (Math.abs(this.lx) > .55 ? Math.sign(this.lx) : 0), v = this.b[13] - this.b[12] + (Math.abs(this.ly) > .55 ? Math.sign(this.ly) : 0), d = Math.abs(v) >= Math.abs(h) && v ? v > 0 ? 'down' : 'up' : h ? h > 0 ? 'right' : 'left' : ''; if (d !== this.dir) { this.dir = d; this.rep = .38; return d; } if (d && (this.rep -= dt) < 0) { this.rep = .11; return d; } return ''; }
  // a: heavy motor, b: light motor, 0-1; ms long. Sent at most ten times a second.
  shake(a, b, now, vol, lt = 0, rt = 0) {
    this.shakeA = Math.max(this.shakeA, a); this.shakeB = Math.max(this.shakeB, b); if (vol <= 0 || now - this.sent < 95) return; const V = this.p?.vibrationActuator, x = this.shakeA * vol, y = this.shakeB * vol; this.shakeA = this.shakeB = 0; if (!V?.playEffect || x < .02 && y < .02 && lt < .05 && rt < .05) return; this.sent = now; const E = V.effects, trig = E ? E.includes('trigger-rumble') : false; if (E && !trig && !E.includes('dual-rumble')) return;
    try { V.playEffect(trig ? 'trigger-rumble' : 'dual-rumble', { startDelay: 0, duration: 125, strongMagnitude: clamp(x, 0, 1), weakMagnitude: clamp(y, 0, 1), leftTrigger: clamp(lt * vol, 0, 1), rightTrigger: clamp(rt * vol, 0, 1) })?.catch?.(() => 0); } catch { }
  }
  get canShake() { const V = this.p?.vibrationActuator; return !!V?.playEffect && (!V.effects || V.effects.length > 0); }
}

// Moving a highlight around the menus. Whatever sheet is on top owns it.
const Q = 'button:not([disabled]),input,a[href]', box = e => (e.matches('input[type=radio],input[type=checkbox]') ? e.parentElement : e).getBoundingClientRect();
export class Menu {
  constructor(layers) { this.layers = layers; this.at = null; }
  top() { for (const id of this.layers) { const e = document.getElementById(id); if (e && !e.hidden) return e; } return null; }
  items() { const t = this.top(); return t ? [...t.querySelectorAll(Q)].filter(e => { const r = box(e); return r.width > 2 && r.height > 2; }) : []; }
  mark(e) { this.at?.classList.remove('pf'); this.at = e; if (!e) return; e.classList.add('pf'); (e.matches('input') ? e.parentElement : e).scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); }
  start(prefer) { const L = this.items(); this.mark(L.find(e => e === prefer) || L.find(e => e.classList.contains('main') || e.id === 'go') || L[0] || null); }
  fresh() { const t = this.top(); return !!this.at && !!t && t.contains(this.at) && box(this.at).width > 2; }
  go(dir) {
    if (!this.fresh()) return this.start(); const a = this.at; if (a.type === 'range' && (dir === 'left' || dir === 'right')) { const s = +a.step || .05; a.value = +a.value + (dir === 'right' ? s : -s); a.dispatchEvent(new Event('input', { bubbles: true })); return; }
    const r = box(a), cx = r.left + r.width / 2, cy = r.top + r.height / 2; let best = null, bd = 1e9; for (const e of this.items()) { if (e === a) continue; const q = box(e), x = q.left + q.width / 2, y = q.top + q.height / 2, h = dir === 'left' || dir === 'right', f = (h ? x - cx : y - cy) * (dir === 'left' || dir === 'up' ? -1 : 1); if (f < 6) continue; const off = h ? Math.max(0, Math.abs(y - cy) - (r.height + q.height) / 2 * .6) : Math.max(0, Math.max(q.left - r.right, r.left - q.right)) + Math.abs(x - cx) * .12; const d = f + off * 3.2; if (d < bd) { bd = d; best = e; } } if (best) this.mark(best);
  }
  press() { if (!this.fresh()) return this.start(); this.at.click(); }
}
