// Everything that flies: tyre spray, puddle splashes, tyre smoke, dust, leaves, grass, sparks, exhaust flame.
// Mist and smoke are frames of a real fluid simulation; drops and splashes are frames of a quarter of a million simulated drops.
import * as THREE from 'three';
import { U, LIGHT, KEEP } from './light.js';
import { texture } from './assets.js';
const MIST = 0, DROPS = 1, SPLASH = 2, BIT = 3, SPARK = 4, F = 24, rnd = Math.random, LEAF = [0, 1, 2, 3], TUFT = [4, 5];
// slots in a particle: age life | x y z | vx vy vz | size0 size1 | r g b a | kind cell | drag gravity | turn spin | ground flip | wind -
export class Particles {
  async load() { const grey = { repeat: false, srgb: false, aniso: 1, two: true }; this.pics = [this.mist, this.sheet, this.bits] = await Promise.all([texture('tex/mist.webp', grey), texture('tex/fx.webp', grey), texture('tex/bits.webp', { repeat: false, aniso: 2 })]); }
  constructor(scene, T, W, cap) { this.T = T; this.W = W; this.cap = cap; this.P = new Float32Array(cap * F); for (let i = 0; i < cap; i++) this.P[i * F] = 9; this.i = 0; this.o = {}; this.scene = scene; }
  build() {
    const n = this.cap, g = this.g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3)); g.setIndex([0, 1, 2, 1, 3, 2]); this.a = ['iA', 'iB', 'iC', 'iD'].map(k => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; }); g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...KEEP, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...U, uMist: { value: this.mist }, uFx: { value: this.sheet }, uBits: { value: this.bits } }, vertexShader: LIGHT + `
attribute vec4 iA,iB,iC,iD; varying vec2 v; varying vec4 vC,vF; varying float vK,vCell,vPh,vH,vNear;
void main(){ float code=iC.x,k=mod(code,8.); vK=k; vCell=floor(code/8.); vPh=iC.y; vC=iB; vec2 q=position.xy; vec4 p=viewMatrix*vec4(iA.xyz,1.); float s=iA.w,d=-p.z; vec3 m=(viewMatrix*vec4(iD.xyz,0.)).xyz; vec2 sv=m.xy-p.xy/min(p.z,-.3)*m.z; float sl=length(sv); vec2 ax=sl>1e-4?sv/sl:vec2(0.,1.); vec2 o; v=q*.5+.5;
 if(k<.5){ float c=cos(iC.z),n=sin(iC.z); o=vec2(q.x*c-q.y*n,q.x*n+q.y*c)*s; o+=ax*dot(o,ax)*min(1.6,sl*.55/s); vNear=smoothstep(.5,2.6,d); }
 else if(k<1.5||k>3.5){ float L=s*(k>3.5?.5:.62)+min(sl*.5,s*2.6); o=ax*q.y*L+vec2(-ax.y,ax.x)*q.x*s*(k>3.5?.16:.62); vNear=smoothstep(.25,1.1,d); }
 else if(k<2.5){ vec3 up=viewMatrix[1].xyz; float f=(viewMatrix*vec4(iD.xyz,0.)).x<0.?-1.:1.; v=vec2(q.x*.5+.5,q.y*.5+.5); vec2 w=vec2((q.x*.5+.46)*f,q.y*.5+.47)*s; o=vec2(w.x,0.)+up.xy*w.y; vNear=smoothstep(.4,1.6,d); }
 else { float c=cos(iC.z),n=sin(iC.z); vec2 w=q*s*vec2(.25+.75*abs(sin(iC.z*1.7+iC.y*3.)),1.); o=vec2(w.x*c-w.y*n,w.x*n+w.y*c); vNear=smoothstep(.15,.5,d); }
 p.xy+=o; vH=iA.y+dot(viewMatrix[1].xy,o)-iC.w; vF=fogA(iA.xyz); gl_Position=projectionMatrix*p; }`, fragmentShader: `precision highp float; uniform sampler2D uMist,uFx,uBits; varying vec2 v; varying vec4 vC,vF; varying float vK,vCell,vPh,vH,vNear;
// frames of a sheet: g across and down, starting at height o, z of its height. Grey sheets hold brightness (sRGB) and cover.
vec2 at(float f,vec2 g,float o,float z){ vec2 c=vec2(mod(f,g.x),floor(f/g.x)); vec2 u=clamp(v,vec2(.012),vec2(.988)); vec2 q=(c+vec2(u.x,1.-u.y))/g; return vec2(q.x,o+q.y*z); }
vec2 grey(sampler2D t,float f,vec2 g,float o,float z,float l){ vec2 a=textureLod(t,at(f,g,o,z),l).rg; return vec2(a.r*a.r,a.g); }
void main(){ vec4 c; if(vK<.5){ float f=clamp(vPh,0.,1.)*62.,i=floor(f),hot=step(2.,vC.r),l=mix(2.1,.3,hot); vec2 a=mix(grey(uMist,i,vec2(8.),0.,1.,l),grey(uMist,i+1.,vec2(8.),0.,1.,l),f-i); a.g*=mix(mix(.55,1.,a.g),1.,hot); a.r=mix(.45+.5*a.r,a.r,hot); float e=smoothstep(1.,.25,length(v*2.-1.)); c=vec4(vC.rgb*(.66+.52*a.r),a.g*vC.a*e*smoothstep(-.02,.34,vH)); }
 else if(vK<1.5){ vec2 a=grey(uFx,vCell,vec2(8.,2.),.66667,.33333,.5); c=vec4(vC.rgb*a.r,a.g*vC.a*smoothstep(-.03,.05,vH)); }
 else if(vK<2.5){ float f=clamp(vPh,0.,1.)*30.,i=floor(f); vec2 a=mix(grey(uFx,i,vec2(8.,4.),0.,.66667,0.),grey(uFx,i+1.,vec2(8.,4.),0.,.66667,0.),f-i); c=vec4(vC.rgb*a.r,a.g*vC.a); }
 else if(vK<3.5){ vec4 a=textureLod(uBits,at(vCell,vec2(4.,2.),0.,1.),0.); if(a.a<.4) discard; c=vec4(a.rgb*vC.rgb,vC.a); }
 else { float r=1.-abs(v.x*2.-1.); c=vec4(vC.rgb,vC.a*r*r*smoothstep(0.,.3,v.y)*smoothstep(1.,.85,v.y)); }
 c.a*=vNear; if(c.a<.003) discard; gl_FragColor=vec4(vK>3.5?c.rgb:mix(c.rgb,vF.rgb,vF.a),c.a); }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 64; this.scene.add(this.mesh);
  }
  clear() { for (let i = 0; i < this.cap; i++) this.P[i * F] = 9; }
  add(kind, cell, x, y, z, vx, vy, vz, s0, s1, life, r, g, b, a, drag, grav, ground, flip = 1) { const P = this.P, o = (this.i = (this.i + 1) % this.cap) * F; P[o] = 0; P[o + 1] = life; P[o + 2] = x; P[o + 3] = y; P[o + 4] = z; P[o + 5] = vx; P[o + 6] = vy; P[o + 7] = vz; P[o + 8] = s0; P[o + 9] = s1; P[o + 10] = r; P[o + 11] = g; P[o + 12] = b; P[o + 13] = a; P[o + 14] = kind; P[o + 15] = cell; P[o + 16] = drag; P[o + 17] = grav; P[o + 18] = rnd() * 6.28; P[o + 19] = (rnd() - .5) * (kind === BIT ? 16 : .9); P[o + 20] = ground; P[o + 21] = flip; P[o + 22] = rnd() * 6.28; return o; }
  smoke(x, y, z, vx, vy, vz, s0, s1, life, r, g, b, a) { this.add(MIST, 0, x, y, z, vx, vy, vz, s0, s1, life, r, g, b, a, 1.7, -.35, y - .2); }
  spark(x, y, z, vx, vy, vz) { this.add(SPARK, 0, x, y, z, vx, vy, vz, .05, .03, .25 + rnd() * .5, 14, 6.5, 1.6, 1, .6, 9.8, y - .3); }
  flame(car, k) { const R = car.R, x = car.p[0] - R[2] * 2.25 - R[1] * .12, y = car.p[1] - R[5] * 2.25 - R[4] * .02, z = car.p[2] - R[8] * 2.25 - R[7] * .12; for (let i = 0; i < 3; i++) this.add(MIST, 0, x, y, z, car.v[0] - R[2] * (3 + i * 3), car.v[1] + .3, car.v[2] - R[8] * (3 + i * 3), .045, .13 + .11 * k * rnd(), .05 + .05 * rnd(), 11 * k, 4.2 * k, .9 * k, .9, .2, -1, y - 3); }
  // one car on a wet road. near: how much detail it deserves, 1 for our own
  wet(c, dt, wet, H, near) {
    const v = Math.abs(c.vx), T = this.T; if (wet < .08 || v < 5) return; const R = c.R, V = c.v, k = Math.min(1, (v - 5) / 40) * Math.min(1, wet * 1.35), A = c.wa || (c.wa = new Float32Array(12)), r = H.r, g = H.g, b = H.b, far = near < .5;
    for (let i = 0; i < 4; i++) {
      const w = c.wheels[i], rear = i > 1; A[8 + i] -= dt; if (w.surf > 2 || w.Fz < 250) continue; const ox = R[0] * w.x + R[2] * (w.z - .28), oz = R[6] * w.x + R[8] * (w.z - .28), X = c.p[0] + ox, Z = c.p[2] + oz, y = w.y, out = w.side; // out: +1 towards the car's left
      const pud = this.W.wetAt(w.s, w.d);
      // drifting mist, evenly along the path covered this frame so it reads as one plume
      A[i] += dt * k * near * (rear ? 62 : 17) * (.7 + .3 * wet); while (A[i] > 1) { A[i]--; const q = rnd() * dt, e = .30 + .28 * rnd(), l = (rnd() - .35) * 1.5 * out, lift = (.5 + 2.6 * rnd() * rnd()) * (.35 + .65 * k) * (rear ? 1 : .55), t = .78 + .34 * rnd(), big = far ? 1.5 : 1; this.add(MIST, 0, X - V[0] * q, y + .10 + .16 * rnd(), Z - V[2] * q, V[0] * e + R[0] * l, lift, V[2] * e + R[6] * l, (.16 + .14 * rnd()) * big, (.75 + 1.35 * k * (.5 + .8 * rnd())) * big, .55 + 1.1 * rnd() * (.5 + .5 * k), r * t, g * t, b * t, (.12 + .17 * rnd()) * (.45 + .55 * k) * (rear ? 1 : .7), 1.9, .1, y); }
      if (far) continue;
      // drops torn off the tread: up and back behind the rear, low and sideways from the front
      A[4 + i] += dt * k * near * (rear ? 58 : 30); while (A[4 + i] > 1) { A[4 + i]--; const q = rnd() * dt, e = .52 + .30 * rnd(), side = rear ? (rnd() - .4) * 2.2 : 1.2 + 2.8 * rnd(), up = rear ? 1.2 + 4.4 * k * rnd() : .5 + 1.5 * rnd(), t = 1.0 + .35 * rnd(); this.add(DROPS, rnd() * 16 | 0, X - V[0] * q, y + .06 + .22 * rnd() * (rear ? 1 : .4), Z - V[2] * q, V[0] * e + R[0] * side * out, up, V[2] * e + R[6] * side * out, .16 + .18 * rnd(), .42 + .34 * rnd(), .24 + .30 * rnd(), r * t, g * t, b * t, .42 + .45 * k, 1.1, 9.8, y); }
      // standing water: a sheet is thrown out to the side
      if (pud > .30 && v > 8 && A[8 + i] < 0) { const s = Math.min(1, (pud - .2) * 1.3) * Math.min(1, v / 38) * Math.min(1, wet * 1.5); A[8 + i] = .075 + .05 * rnd(); for (const z of rear ? [out] : [out, -out]) this.add(SPLASH, 0, X + R[0] * .12 * z, y - .02, Z + R[6] * .12 * z, V[0] * .74, .15, V[2] * .74, (.8 + 2.1 * s) * (z === out ? 1 : .55), (.9 + 2.5 * s) * (z === out ? 1 : .55), .36 + .22 * s, r * 1.12, g * 1.12, b * 1.12, .42 + .36 * s, .9, 0, y, 0), this.side(R[0] * z, R[6] * z); c.splash = Math.max(c.splash || 0, s); }
    }
  }
  side(x, z) { const o = this.i * F, P = this.P; P[o + 21] = 2; P[o + 18] = x; P[o + 19] = z; } // a splash remembers which way is out
  // leaves: let go by the trees, picked up again by the car
  leaves(c, dt, wind, shade, tone) {
    const T = this.T, o = this.o, C = () => LEAF[rnd() * 4 | 0], br = () => .55 + rnd() * .7; if (rnd() < dt * (1 + 5 * Math.max(0, wind - .6)) * shade * 1.6) { if (T.from) T.from(c.p[0], c.p[2], c.R[2], c.R[8], 12 + rnd() * 45, (rnd() - .5) * 13, o); else T.pos(c.s + 12 + rnd() * 45, (rnd() - .5) * 13, o); const t = br() * tone; this.add(BIT, C(), o.x, o.y + 2.5 + rnd() * 5, o.z, wind * (1 + rnd()), -.5, wind * (.4 + rnd()), .045 + .03 * rnd(), .05, 6, t * 1.5, t * 1.05, t * .5, 1, 1.6, 1.5, o.y); }
    const v = Math.abs(c.vx); if (v > 14 && rnd() < dt * shade * v * .035) { const R = c.R, t = br() * tone, x = c.p[0] - R[2] * 2 + R[0] * (rnd() - .5) * 1.8, z = c.p[2] - R[8] * 2 + R[6] * (rnd() - .5) * 1.8, y = c.wheels[2].y; this.add(BIT, C(), x, y + .05, z, c.v[0] * .45 + (rnd() - .5) * 3, 1.5 + rnd() * 2.6, c.v[2] * .45 + (rnd() - .5) * 3, .05, .05, 2.4, t * 1.5, t * 1.05, t * .5, 1, 1.5, 3, y); }
  }
  turf(x, y, z, c, tone) { const t = tone * (.7 + rnd() * .5); this.add(BIT, TUFT[rnd() * 2 | 0], x, y + .05, z, c.v[0] * (.3 + rnd() * .35) + (rnd() - .5) * 4, 1.6 + rnd() * 3.4, c.v[2] * (.3 + rnd() * .35) + (rnd() - .5) * 4, .05 + .06 * rnd(), .07, 1.3, t * .75, t * .80, t * .45, 1, .5, 9.8, y); }
  update(dt, vel, t) {
    const P = this.P, [A, B, C, D] = this.a.map(a => a.array); let n = 0; for (let i = 0; i < this.cap; i++) {
      const o = i * F; if (P[o] >= P[o + 1]) continue; const k = (P[o] += dt) / P[o + 1]; if (k >= 1) continue; const kind = P[o + 14], dr = Math.max(0, 1 - P[o + 16] * dt); P[o + 5] *= dr; P[o + 6] = P[o + 6] * dr - P[o + 17] * dt; P[o + 7] *= dr;
      if (kind === MIST) { const f = P[o + 22] + t * 2.6, m = dt * 1.5; P[o + 5] += Math.sin(f) * m; P[o + 6] += Math.sin(f * 1.7 + 2) * m * .5; P[o + 7] += Math.cos(f * 1.3) * m; } else if (kind === BIT && P[o + 3] > P[o + 20] + .3) { P[o + 5] += Math.sin(P[o + 22] + t * 5) * dt * 5; P[o + 7] += Math.cos(P[o + 22] + t * 4) * dt * 5; }
      P[o + 2] += P[o + 5] * dt; P[o + 3] += P[o + 6] * dt; P[o + 4] += P[o + 7] * dt; if (P[o + 3] < P[o + 20] && kind !== SPLASH) { if (kind === DROPS) { P[o] = 9; continue; } P[o + 3] = P[o + 20]; P[o + 6] *= kind === SPARK ? -.45 : 0; if (kind === BIT) { P[o + 5] *= .9; P[o + 7] *= .9; P[o + 19] *= .85; } } if (P[o + 21] !== 2) P[o + 18] += P[o + 19] * dt;
      const w = n++ * 4, e = kind === MIST ? 1 - (1 - k) * (1 - k) : k, sz = P[o + 8] + (P[o + 9] - P[o + 8]) * e; A[w] = P[o + 2]; A[w + 1] = P[o + 3]; A[w + 2] = P[o + 4]; A[w + 3] = sz; B[w] = P[o + 10]; B[w + 1] = P[o + 11]; B[w + 2] = P[o + 12]; B[w + 3] = P[o + 13] * (kind === MIST ? (1 - k) * Math.min(1, k * 14 + .25) : kind === BIT ? Math.min(1, (1 - k) * 5) : kind === SPLASH ? Math.min(1, (1 - k) * 2.6) : Math.min(1, (1 - k) * 2.2));
      C[w] = kind + 8 * P[o + 15]; C[w + 1] = kind === MIST ? .08 + .9 * k : k; C[w + 3] = P[o + 20];
      if (P[o + 21] === 2) { C[w + 2] = 0; D[w] = P[o + 18]; D[w + 1] = 0; D[w + 2] = P[o + 19]; } else { C[w + 2] = P[o + 18]; const sh = kind === MIST ? .030 : .020; D[w] = (P[o + 5] - vel[0]) * sh; D[w + 1] = (P[o + 6] - vel[1]) * sh; D[w + 2] = (P[o + 7] - vel[2]) * sh; }
    }
    this.g.instanceCount = n; this.mesh.visible = n > 0; if (n) for (const a of this.a) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; } this.n = n;
  }
}
