// The driver's arms. Hands: Valve's sculpted gloves, fingers closed round this car's own wheel. Sleeves: suit cloth draped over
// an arm in the driving position by a cloth simulation. Here they are bent live: shoulder fixed, hand on the wheel, elbow in between.
import * as THREE from 'three';
import { b64 } from './unpack.js';
const V = (a = 0, b = 0, c = 0) => new THREE.Vector3(a, b, c), buf = (T, s) => { const b = b64(s); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const flip = ix => { const o = ix.slice(); for (let i = 0; i < o.length; i += 3) { const t = o[i]; o[i] = o[i + 1]; o[i + 1] = t; } return o; };
const wrap = a => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;

function geo(j, off, left, mirror, k) { // left arm: the right one seen in a mirror
  const p = buf(Int16Array, j.pos), n = buf(Int8Array, j.nor), N = j.n, P = new Float32Array(N * 3), M = new Float32Array(N * 3), ao = b64(j.ao), C = new Uint8Array(N * 3), s = left ? -1 : 1;
  for (let i = 0; i < N; i++) { const x = p[i * 3] / k + off[0]; P[i * 3] = left ? mirror - x : x; P[i * 3 + 1] = p[i * 3 + 1] / k + off[1]; P[i * 3 + 2] = p[i * 3 + 2] / k + off[2]; M[i * 3] = n[i * 3] / 127 * s; M[i * 3 + 1] = n[i * 3 + 1] / 127; M[i * 3 + 2] = n[i * 3 + 2] / 127; C[i * 3] = C[i * 3 + 1] = C[i * 3 + 2] = ao[i]; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(M, 3)); g.setAttribute('uv', new THREE.BufferAttribute(buf(Float32Array, j.uv), 2)); g.setAttribute('color', new THREE.BufferAttribute(C, 3, true)); const ix = buf(Uint16Array, j.idx); g.setIndex(new THREE.BufferAttribute(left ? flip(ix) : ix, 1));
  if (j.dp) { const d = buf(Int16Array, j.dp), e = buf(Int8Array, j.dn), D = new Float32Array(N * 3), E = new Float32Array(N * 3); for (let i = 0; i < N * 3; i++) { const q = i % 3 ? 1 : s; D[i] = d[i] / k * q; E[i] = e[i] / 127 * q; } g.morphAttributes.position = [new THREE.BufferAttribute(D, 3)]; g.morphAttributes.normal = [new THREE.BufferAttribute(E, 3)]; g.morphTargetsRelative = true; }
  if (j.lo) { const l = buf(Uint16Array, j.lo); g.userData.lo = left ? flip(l) : l; }
  if (j.wt) g.setAttribute('wt', new THREE.BufferAttribute(b64(j.wt), 4, true)); return g;
}

const BEND = `
attribute vec4 wt; uniform mat4 uB[3]; uniform vec4 uAx; uniform vec3 uEl;
vec3 turn(vec3 v){ float t=wt.z/max(wt.y+wt.z,.001)*uAx.w,c=cos(t),s=sin(t); return v*c+cross(uAx.xyz,v)*s+uAx.xyz*dot(uAx.xyz,v)*(1.-c); }`, BENT = '\n { vec4 q=vec4(transformed,1.); transformed=(uB[0]*q).xyz*wt.x+(uEl+turn((uB[1]*q).xyz-uEl))*(wt.y+wt.z)+(uB[2]*q).xyz*wt.w; }';
class Arm {
  constructor(j, left, gar, cu, steer, tex) {
    const B = j.bind, m = B.mirror, X = a => V(left ? m - a[0] : a[0], a[1], a[2]); this.side = left ? 1 : -1; this.sh = X(B.sh); this.el = X(B.el); this.wr = X(B.wr); this.ub = this.el.clone().sub(this.sh); this.fb = this.wr.clone().sub(this.el); this.U = this.ub.length(); this.F = this.fb.length(); this.phi = 0; this.pull = 0;
    const d = this.wr.clone().sub(this.sh).normalize(); this.pole = this.el.clone().sub(this.sh); this.pole.addScaledVector(d, -this.pole.dot(d)).normalize();
    this.hand = new THREE.Mesh(geo(j.glove, [0, 0, 0], left, 0, B.scale), gar.patch(new THREE.MeshStandardMaterial({ map: tex.glove_c, normalMap: tex.glove_n, normalScale: new THREE.Vector2(1.1, -1.1), roughness: .74, metalness: 0, vertexColors: true, userData: { cab: true, grid: 2 } }), cu)); this.hand.frustumCulled = false; this.hand.morphTargetInfluences = [0]; steer.add(this.hand);
    this.u = { uB: { value: [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()] }, uAx: { value: new THREE.Vector4(0, 0, 1, 0) }, uEl: { value: V() } }; const M = gar.patch(new THREE.MeshStandardMaterial({ map: left ? tex.suit_l : tex.suit_r, normalMap: tex.suit_n, normalScale: new THREE.Vector2(1, 1), roughness: .93, metalness: 0, vertexColors: true, userData: { cab: true, grid: 2 } }), cu), f = M.onBeforeCompile;
    M.onBeforeCompile = sh => { f(sh); Object.assign(sh.uniforms, this.u); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + BEND)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n objectNormal=normalize(mat3(uB[0])*objectNormal*wt.x+turn(mat3(uB[1])*objectNormal)*(wt.y+wt.z)+mat3(uB[2])*objectNormal*wt.w);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>' + BENT); }; M.customProgramCacheKey = () => 'sleeve';
    // the same bending, for the shadow the arm throws on wheel, dash and legs
    this.dark = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }); this.dark.onBeforeCompile = sh => { Object.assign(sh.uniforms, this.u); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + BEND).replace('#include <begin_vertex>', '#include <begin_vertex>' + BENT); }; this.dark.customProgramCacheKey = () => 'sleeve dark';
    this.sleeve = new THREE.Mesh(geo(j.sleeve, j.sleeve.off, left, m, B.scale), M); this.sleeve.frustumCulled = false; this.mats = [this.hand.material, M];
  }
  // H: how the wheel has moved the hand since the bind pose; turn: wheel angle; sway: body leaning in the seat
  update(H, turn, sway) {
    const s = T.a.copy(this.sh).add(sway), w = T.b.copy(this.wr).applyMatrix4(H), d = T.c.copy(w).sub(s), L = Math.min(d.length(), this.U + this.F - .004); d.normalize(); const a = (this.U * this.U - this.F * this.F + L * L) / (2 * L), h = Math.sqrt(Math.max(1e-6, this.U * this.U - a * a));
    // the elbow swings out as that hand rises, and tucks in as it drops
    const p = T.d.copy(this.pole).applyAxisAngle(d, turn * .30); p.addScaledVector(d, -p.dot(d)).normalize(); const e = T.e.copy(s).addScaledVector(d, a).addScaledVector(p, h), [B0, B1, B2] = this.u.uB.value;
    const q0 = T.q0.setFromUnitVectors(T.f.copy(this.ub).normalize(), T.g.copy(e).sub(s).normalize()); B0.makeRotationFromQuaternion(q0); T.f.copy(this.sh).applyMatrix4(B0); B0.setPosition(s.x - T.f.x, s.y - T.f.y, s.z - T.f.z);
    const fd = T.g.copy(w).sub(e).normalize(), q1 = T.q1.setFromUnitVectors(T.f.copy(this.fb).normalize().applyQuaternion(q0), fd).multiply(q0); B1.makeRotationFromQuaternion(q1); T.f.copy(this.el).applyMatrix4(B1); B1.setPosition(e.x - T.f.x, e.y - T.f.y, e.z - T.f.z); B2.copy(H);
    // whatever roll is left between elbow and hand is spread along the forearm, as the two bones in it do
    const qh = T.q2.setFromRotationMatrix(H), q2 = T.q3.setFromUnitVectors(T.f.copy(this.fb).normalize().applyQuaternion(qh), fd).multiply(qh), r = T.q0.copy(q1).invert().premultiply(q2), t = 2 * Math.atan2(r.x * fd.x + r.y * fd.y + r.z * fd.z, r.w); this.phi += wrap(t - this.phi); this.u.uAx.value.set(fd.x, fd.y, fd.z, this.phi); this.u.uEl.value.copy(e);
  }
}
const T = { a: V(), b: V(), c: V(), d: V(), e: V(), f: V(), g: V(), q0: new THREE.Quaternion(), q1: new THREE.Quaternion(), q2: new THREE.Quaternion(), q3: new THREE.Quaternion() };

export class Arms {
  constructor(j, gar, cu, steer, model, tex) {
    this.steer = steer; steer.updateMatrix(); this.inv = steer.matrix.clone().invert(); this.H = new THREE.Matrix4(); this.sway = V(); this.g = new THREE.Group(); this.L = new Arm(j, true, gar, cu, steer, tex); this.R = new Arm(j, false, gar, cu, steer, tex); this.g.add(this.L.sleeve, this.R.sleeve); this.g.matrixAutoUpdate = false; for (const a of [this.L, this.R]) for (const m of [a.hand, a.sleeve]) { m.updateMatrix(); m.matrixAutoUpdate = false; const G = m.geometry, g = new THREE.BufferGeometry(); for (const q in G.attributes) g.setAttribute(q, G.attributes[q]); g.morphAttributes = G.morphAttributes; g.morphTargetsRelative = G.morphTargetsRelative; g.setIndex(new THREE.BufferAttribute(G.userData.lo, 1)); m.views = { all: G, out: g }; } model.add(this.g);
  }
  // full detail for the driver's own eyes and the garage, a shorter list of triangles from a few metres away
  look(k) { for (const a of [this.L, this.R]) for (const m of [a.hand, a.sleeve]) m.geometry = k === 'out' ? m.views.out : m.views.all; }
  show(on) { this.g.visible = this.L.hand.visible = this.R.hand.visible = on; }
  // angle: wheel rotation shown; shifted: +1 up, -1 down this frame
  update(car, angle, dt) {
    if (car.shifted > 0) this.R.pull = 1; else if (car.shifted < 0) this.L.pull = 1; const k = Math.min(1, dt * 6); this.sway.x += (Math.max(-.03, Math.min(.03, -car.ay * .0014)) - this.sway.x) * k; this.sway.z += (Math.max(-.02, Math.min(.03, -car.ax * .0016)) - this.sway.z) * k; this.steer.updateMatrix(); this.H.multiplyMatrices(this.steer.matrix, this.inv);
    for (const a of [this.L, this.R]) { a.pull = Math.max(0, a.pull - dt * 5.5); a.hand.morphTargetInfluences[0] = Math.sin(Math.min(1, a.pull * 1.15) * Math.PI); a.update(this.H, angle * a.side, this.sway); }
  }
}
