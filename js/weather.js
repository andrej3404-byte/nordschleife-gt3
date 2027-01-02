// Weather that builds, breaks and dries. Everything else (light, road, grip, sound, spray) reads this.
import * as THREE from 'three';
import { U, KEEP } from './light.js';

const C = (r, g, b) => new THREE.Color(r, g, b), mix = (a, b, k) => a + (b - a) * k, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
//             cloud  rain  fog  wind  dark
export const KINDS = { clear: [.10, 0, 0, .45, 0], cloudy: [.55, 0, .03, .7, .05], overcast: [.96, 0, .12, .8, .16], drizzle: [.97, .32, .22, .8, .2], rain: [1, .68, .30, 1.1, .32], storm: [1, 1, .36, 1.9, .62], fog: [.92, 0, 1, .25, .10] };
export const NAMES = { clear: 'Sunny', cloudy: 'Clouds', overcast: 'Overcast', drizzle: 'Light rain', rain: 'Rain', storm: 'Storm', fog: 'Fog' };
const NEXT = { clear: ['cloudy', 'cloudy', 'overcast'], cloudy: ['clear', 'clear', 'overcast', 'drizzle'], overcast: ['cloudy', 'cloudy', 'drizzle', 'rain', 'fog'], drizzle: ['cloudy', 'overcast', 'rain', 'rain'], rain: ['drizzle', 'cloudy', 'storm'], storm: ['rain', 'drizzle'], fog: ['cloudy', 'overcast'] };
const SUNC = C(3.9, 3.35, 2.62), SKY = [C(.50, .66, .92), C(.80, .85, .90)], HAZE = [C(.62, .74, .88), C(.74, .78, .81)], ZEN = [C(.10, .24, .50), C(.44, .48, .53)], GLOW = C(1.5, 1.24, .92);

export class Weather {
  constructor(scene, n) {
    this.v = [...KINDS.clear]; this.kind = 'clear'; this.auto = false; this.wet = 0; this.dry = 0; this.t = 0; this.hold = 60; this.flash = 0; this.bolt = 9; this.thunder = []; this.level = 0; this.drift = Math.random(); this.seed();
    // falling rain: streaks in a box that travels with the camera
    this.n = n; const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), 3)); g.setIndex([0, 1, 2, 1, 3, 2]); const r = new Float32Array(n * 4); for (let i = 0; i < r.length; i++) r[i] = Math.random(); g.setAttribute('r', new THREE.InstancedBufferAttribute(r, 4)); g.instanceCount = 0;
    this.u = { ...U, uOff: { value: new THREE.Vector3() }, uRel: { value: new THREE.Vector3() }, uAmt: { value: 0 }, uLit: { value: new THREE.Color() } };
    this.rain = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...KEEP, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.u, vertexShader: `attribute vec4 r; uniform vec3 uOff,uRel,uCam; varying float a; varying vec2 q; void main(){ vec3 B=vec3(22.,13.,22.); vec3 p=(fract(r.xyz-uOff/B)-.5)*B+uCam; vec3 d=uRel*(.016+.012*r.w); vec3 v=normalize(p-uCam); vec3 s=normalize(cross(d,v))*(.0011+.0013*r.w)*(1.+length(p-uCam)*.20); vec3 w=p+d*position.y+s*position.x; float L=length(p-uCam); a=smoothstep(.5,1.6,L)*smoothstep(11.,5.,L)*(.4+.6*r.w); q=position.xy; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`, fragmentShader: `precision highp float; varying float a; varying vec2 q; uniform vec3 uLit; void main(){ float k=(1.-q.x*q.x)*sin(q.y*3.1416); gl_FragColor=vec4(uLit*(1.+.6*k),a*k*.34); }` })); this.rain.frustumCulled = false; this.rain.renderOrder = 66; scene.add(this.rain);
    // splashes where drops hit the tarmac
    const m = this.m = Math.round(n * .30), h = new THREE.InstancedBufferGeometry(); h.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), 3)); h.setIndex([0, 1, 2, 1, 3, 2]); this.sp = new Float32Array(m * 4); h.setAttribute('s', new THREE.InstancedBufferAttribute(this.sp, 4).setUsage(THREE.DynamicDrawUsage)); h.instanceCount = 0; this.sl = Float32Array.from({ length: m }, () => Math.random());
    this.splash = new THREE.Mesh(h, new THREE.ShaderMaterial({ ...KEEP, transparent: true, depthWrite: false, uniforms: this.u, vertexShader: `attribute vec4 s; varying vec2 q; varying float a; void main(){ q=position.xy; a=s.w; vec4 p=viewMatrix*vec4(s.xyz,1.); float k=.008+.030*s.w; p.xy+=vec2(position.x*k,position.y*k*1.15*(1.-s.w*.4)); gl_Position=projectionMatrix*p; }`, fragmentShader: `precision highp float; varying vec2 q; varying float a; uniform vec3 uLit; void main(){ float k=(1.-q.y)*(1.-q.x*q.x)*(.45+.55*sin(q.x*11.+q.y*4.)*sin(q.x*5.)); k+=.5*smoothstep(.2,0.,q.y)*(1.-abs(q.x)); k*=(1.-a); if(k<.03) discard; gl_FragColor=vec4(uLit*1.05,k*.34); }` })); this.splash.frustumCulled = false; this.splash.renderOrder = 65; scene.add(this.splash); this.o = {};
  }
  seed() { const wet = KINDS[this.kind][1] > 0; this.hold = (wet ? 40 : 55) + Math.random() * (wet ? 40 : 65); }
  set(mode, now = false) { // 'dynamic' or one of KINDS
    this.changed = false; this.auto = mode === 'dynamic'; if (this.auto) { if (now) this.kind = ['clear', 'cloudy', 'cloudy', 'overcast', 'drizzle'][Math.random() * 5 | 0]; this.seed(); if (!now) this.hold = 12; } else this.kind = mode; if (now) { this.v = [...KINDS[this.kind]]; this.wet = this.v[1] > 0 ? clamp(.35 + this.v[1], 0, 1) : 0; this.dry = 0; this.apply(0); }
  }
  get label() { return NAMES[this.kind]; }
  get grip() { return 1 - .20 * Math.min(1, this.wet * 1.4); }
  get pace() { const g = this.grip; return Math.sqrt(g) * (1 - .3 * (1 - g)); }
  step(dt, fast = 1) {
    this.t += dt; if (this.auto && (this.hold -= fast > 1 ? dt * 7 : dt) < 0) { const n = NEXT[this.kind]; this.kind = n[Math.random() * n.length | 0]; this.seed(); this.changed = true; }
    const T = KINDS[this.kind], v = this.v, k = Math.min(1, dt * fast / 9); for (let i = 0; i < 5; i++) v[i] += (T[i] - v[i]) * (i === 1 ? k * (v[0] > .8 ? 1 : .15) : k);
    const r = v[1]; this.wet = clamp(this.wet + dt * fast * (r > .03 ? r * .030 * (1.05 - this.wet) + .002 : -.0105 * (1.2 - v[0] * .7)), 0, 1); this.dry += ((r < .06 ? 1 : 0) - this.dry) * dt * .02; if (r > .1) this.dry = Math.max(0, this.dry - dt * .1);
    // lightning: one soft double flash, thunder follows by distance
    this.flash *= Math.exp(-dt * 6.5); if (v[4] > .45 && (this.bolt -= dt) < 0) { this.bolt = 9 + Math.random() * 17; this.flash = .55 + .35 * Math.random(); this.again = .13; const d = .5 + Math.random() * 3.6; this.thunder.push([d, 1 - d / 5.2]); } if (this.again > 0 && (this.again -= dt) <= 0) this.flash = Math.max(this.flash, .5);
    this.apply(dt);
  }
  due(dt) { let out = null; this.thunder = this.thunder.filter(q => { if ((q[0] -= dt) > 0) return true; out = q[1]; return false; }); return out; }
  apply(dt) {
    const [cl, r, fog, wind, dark] = this.v, o = clamp((cl - .35) / .6, 0, 1), dim = 1 - .70 * dark, fl = this.flash; this.over = o; this.sunK = (1 - o) ** 1.6;
    U.uSunCol.value.copy(SUNC).multiplyScalar(this.sunK); U.uSky.value.lerpColors(SKY[0], SKY[1], o).multiplyScalar(mix(1, .92, o) * dim + fl * .9); U.uGnd.value.setRGB(.17, .165, .115).multiplyScalar(mix(1, .8, o) * dim); U.uHaze.value.lerpColors(HAZE[0], HAZE[1], Math.max(o, fog)).multiplyScalar(dim * (1 - .12 * r) + fl * .7); U.uZen.value.lerpColors(ZEN[0], ZEN[1], o).multiplyScalar(dim + fl); U.uGlow.value.copy(GLOW).multiplyScalar(this.sunK);
    U.uFog.value.set((.000155 + fog * fog * .0052 + r * .00115 + o * .00012) * (this.haze ?? 1), mix(.0035, .0008, fog)); this.drift += dt * wind * .00016; U.uCloud.value.set(clamp(cl * 1.7 - .05, 0, .82) * (1 - o), this.drift * 21, this.drift * 9, 0); U.uSky2.value.set(clamp((cl - .28) / .62, 0, 1), dim, this.drift, 0); U.uFlash.value = fl * .8; U.uWind.value = wind; U.uTime2.value += dt * (.7 + wind * .45);
    U.uWet.value = this.wet; U.uDull.value = 1 - this.sunK; U.uRain.value = r; U.uPud.value.set(mix(1.05, .30, this.wet), 0, this.dry * .85);
  }
  // cam velocity makes the streaks lean into the windscreen
  draw(cam, vel, T, s, dt, inside) {
    const r = this.v[1], w = this.v[3]; this.rain.visible = this.splash.visible = r > .02; if (r <= .02) return; const fall = 8.5, u = this.u; u.uRel.value.set(vel[0] - 1.6 * w, vel[1] + fall, vel[2] - 1. * w).multiplyScalar(-1); const o = u.uOff.value; o.x += (vel[0] - 1.6 * w) * dt; o.y += (vel[1] + fall) * dt; o.z += (vel[2] - w) * dt; o.set(o.x % 22, o.y % 13, o.z % 22); this.rain.geometry.instanceCount = Math.round(this.n * Math.min(1, r * 1.15)); u.uLit.value.copy(U.uHaze.value).multiplyScalar(.95).addScalar(.05);
    const m = Math.round(this.m * r), p = this.o, S = this.sp; for (let i = 0; i < m; i++) { this.sl[i] += dt * 6.5; if (this.sl[i] >= 1) { this.sl[i] = Math.random() * .3; const d = (Math.random() - .5) * 11, a = 2.5 + Math.random() * Math.random() * 24; if (T.from) { const e = cam.matrixWorld.elements; T.from(cam.position.x, cam.position.z, -e[8], -e[10], a, d, p); } else T.pos(s + a, d, p); S[i * 4] = p.x; S[i * 4 + 1] = p.y + .005; S[i * 4 + 2] = p.z; } S[i * 4 + 3] = this.sl[i]; } this.splash.geometry.instanceCount = m; this.splash.geometry.attributes.s.needsUpdate = true;
  }
}
