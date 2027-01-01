// The driver as everybody else sees them: a person from Microsoft's Rocketbox library, sat down in this car's seat with shoulders where the
// sleeves begin. The head has some weight: it leans with the car and looks into the corner.
import * as THREE from 'three';
import { b64 } from './unpack.js';
const buf = (T, s) => { const b = b64(s); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); }, lim = (v, m) => Math.max(-m, Math.min(m, v));
function geo(j, K) {
  const p = buf(Int16Array, j.pos), c = buf(Uint8Array, j.col), P = new Float32Array(p.length), C = new Float32Array(c.length), g = new THREE.BufferGeometry(); for (let i = 0; i < p.length; i++) { P[i] = p[i] / K; C[i] = (c[i] / 255) ** 2; }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(buf(Int8Array, j.nor), 3, true)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); if (j.uv) g.setAttribute('uv', new THREE.BufferAttribute(buf(Uint16Array, j.uv), 2, true)); g.setIndex(new THREE.BufferAttribute(buf(Uint16Array, j.idx), 1)); return g;
}
export function person(j) { const o = { at: j.at || [.37, .9, -.56] }; for (const k of ['body', 'rest', 'helmet', 'helmetFar']) if (j[k]) o[k] = geo(j[k], j.scale); return o; }
export class Driver {
  constructor(gar, cu, far, tint) {
    const J = gar.man, M = o => { const m = new THREE.MeshStandardMaterial({ metalness: 0, vertexColors: true, ...o }); m.userData = { cab: true, grid: 2 }; return gar.patch(m, cu); }, put = (g, m, to) => { const e = new THREE.Mesh(g, m); e.frustumCulled = false; to.add(e); return e; };
    this.g = new THREE.Group(); this.head = new THREE.Group(); this.at = J.at; this.head.position.set(...J.at); this.head.rotation.order = 'YXZ'; this.g.add(this.head); put(far ? J.rest : J.body, M({ roughness: .92, map: far ? null : gar.t.driver }), this.g); this.x = this.y = this.z = 0;
    if (J.helmet) { const T = gar.t; this.hat = put(far ? J.helmetFar : J.helmet, M({ map: T.helmet, roughnessMap: T.helmet_r, metalnessMap: T.helmet_r, normalMap: far ? null : T.helmet_n, roughness: 1, metalness: 1, color: tint ?? 0xffffff }), this.head); }
  }
  update(car, dt) {
    const k = Math.min(1, dt * 7), h = this.head, a = this.at; this.y += (Math.tanh(car.wheels[0].steer * 5) * .42 - this.y) * k * .6; this.z += (lim(car.ay * .007, .11) - this.z) * k; this.x += (lim(-car.ax * .006, .09) - this.x) * k; h.rotation.set(this.x, this.y, this.z); h.position.set(a[0] - this.z * .16, a[1], a[2] + this.x * .16);
  }
}
