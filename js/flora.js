// Trees and grass. Every plant was photographed-in-3D (Poly Haven scans) and pre-rendered from
// eight sides with the sun shining through its real leaves. Close by, trees are branch cards
// around a real trunk; further out, one card that always shows the side you are looking at.
import * as THREE from 'three';
import { json, texture } from './assets.js';
import { b64 } from './unpack.js';
import { U, SUN, LIGHT, NT, LEAF } from './light.js';
import { turf } from './world.js';

const PH = Math.atan2(SUN.x, SUN.z), SH = Math.hypot(SUN.x, SUN.z), QX = SUN.z / SH, QZ = -SUN.x / SH; // QX,QZ: across the sun
const VEG = /* glsl */`
uniform sampler2D uA,uB; uniform float uSize;
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
vec3 leafLight(vec3 alb,vec3 b,float sun,float wetk){ alb*=1.-.22*wetk; b.g=hidden(b.g,dullOf(sun))*(1.+.10*uDull); return alb*.3183*(uSunCol*sun*(b.r*1.12+b.b*vec3(1.05,1.12,.42)*1.05)+(uSky*(.35+.65*b.g)+uGnd*.35)*3.14159*.66*(b.g*.92+.08)); }
float cover(float a,vec2 uv){ vec2 w=fwidth(uv)*uSize; float lod=max(0.,.5*log2(max(dot(w,w),1e-6))); a*=1.+lod*.20; return clamp((a-.42)/max(fwidth(a),.06)+.5,0.,1.); }`;

function material(vs, fs, uniforms, o = {}) { return new THREE.ShaderMaterial({ defines: { SUNMAP: 1 }, vertexShader: 'precision highp sampler2DShadow;' + LIGHT + vs, fragmentShader: 'precision highp float; precision highp sampler2DShadow;' + LIGHT + VEG + fs, uniforms: { ...U, ...uniforms }, side: THREE.DoubleSide, alphaToCoverage: true, ...LEAF, ...o }); }
// One instanced draw whose list is rewritten as the camera moves. Eight numbers a plant:
// x, y, z, sun, then kind + 16 if mirrored, width, height, tint. Fading is worked out on the GPU.
class Batch {
  constructor(geo, mats, cap, scene, order, mirror) { this.cap = cap; this.n = 0; this.A = new Float32Array(cap * 4); this.B = new Float32Array(cap * 4); this.a = [this.A, this.B].map(x => new THREE.InstancedBufferAttribute(x, 4).setUsage(THREE.DynamicDrawUsage)); this.m = geo.map((g, i) => { g.setAttribute('iA', this.a[0]); g.setAttribute('iB', this.a[1]); g.instanceCount = 0; const m = new THREE.Mesh(g, mats[i]); m.frustumCulled = false; m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false; m.renderOrder = order; if (mirror) m.layers.enable(1); scene.add(m); return m; }); }
  flush() { if (this.n) for (const a of this.a) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4); a.needsUpdate = true; } for (const m of this.m) { m.geometry.instanceCount = this.n; m.visible = this.n > 0; } }
}
// A card is cut to an eight-cornered outline of what is painted on it, so its empty corners cost nothing. The corners come from veg.json, here are only their numbers.
const FAN = [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7], card = (n = 8) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => i % 3 ? 0 : i / 3), 3)); g.setIndex(FAN.slice(0, (n - 2) * 3)); return g; };

// Thinning with distance, without steps: the further away, the fewer plants stand in for all of them and the wider each is drawn.
// A plant's own random number decides how far it is seen; near that distance it fades, always at its full height, so nothing switches on or grows.
const hash = i => (i * 2654435761 >>> 0) / 4294967296, KIND = [1, 1, 1, 1, 1, 1, .55, .3, .55], keep = (h, k) => Math.min(60, 1 / Math.max(h, .004)) * (KIND[k] || 1);
const clamp1 = v => v < -1 ? -1 : v > 1 ? 1 : v, STEP = .50, CAP = 26000, LOD = 'uniform vec4 uLod; ';

// Which plants may be left out far away: only those deep inside a wood, where one more or less is never noticed. A tree standing free, the edge of a
// wood and every bush beside a meadow is there from the haze on, so nothing ever fades in where you could see it happen.
function crowd(sets) {
  const C = 18, M = new Map(), key = (x, z) => (Math.floor(x / C) + 4096) * 8192 + Math.floor(z / C) + 4096; for (const X of sets) for (let o = 0; o < X.length; o += 8) { const k = key(X[o], X[o + 2]); let q = M.get(k); if (!q) M.set(k, q = []); q.push(X[o], X[o + 2], X[o + 1 + 5]); }
  return (x, z, tall) => { let n = 0, sx = 0, sz = 0; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const q = M.get(key(x + i * C, z + j * C)); if (q) for (let a = 0; a < q.length; a += 3) { const dx = q[a] - x, dz = q[a + 1] - z, d = dx * dx + dz * dz; if (d < 324 && d > .01 && q[a + 2] > tall * .5) { n++; sx += dx; sz += dz; } } } const side = n ? Math.sqrt(sx * sx + sz * sz) / n / 18 : 1; return Math.min(1, n * .085) * Math.min(1, 1.15 - side * 1.1); }; // 0 standing alone, 1 in the middle of a dense wood, about half at its edge
}
// how much of the sun and of the sky the other branches of the same tree take away from each branch
function crown(K, n) {
  const L = new Float32Array(n * 16), a = new Float32Array(n), b = new Float32Array(n); let ma = 0, mb = 0;
  for (let i = 0; i < n; i++) { const x = K[i * 18], y = K[i * 18 + 1], z = K[i * 18 + 2]; let u = 0, v = 0; for (let j = 0; j < n; j++) if (j !== i) { const o = j * 18, X = K[o] - x, Y = K[o + 1] - y, Z = K[o + 2] - z, R = (K[o + 12] + K[o + 13]) * .27, t = X * SUN.x + Y * SUN.y + Z * SUN.z, d2 = X * X + Y * Y + Z * Z; if (t > .15) { const p = Math.sqrt(Math.max(0, d2 - t * t)); if (p < R) u += 1 - p / R; } if (Y > .1) { const d = Math.sqrt(d2); v += Y / d * R * R / (d2 + R * R); } } ma += a[i] = Math.exp(-u * .42); mb += b[i] = Math.exp(-v * .34); }
  ma /= n; mb /= n; for (let i = 0; i < n; i++) for (let e = 0; e < 8; e++) { L[(i * 8 + e) * 2] = Math.min(1.4, .42 + .66 * a[i] / ma); L[(i * 8 + e) * 2 + 1] = Math.min(1.25, .45 + .58 * b[i] / mb); } return L; // the tree as a whole stays as bright as it was
}
export class Flora {
  constructor(world) { this.W = world; this.T = world.T; this.Q = world.Q; this.p = new THREE.Vector3(1e9, 0, 0); this.gp = new THREE.Vector3(1e9, 0, 0); this.d = [0, 0]; this.gd = [0, 0]; this.o = {}; }
  async init(scene) {
    const T = {}, tx = (n, o) => texture(`veg/${n}.webp`, { aniso: 2, repeat: false, ...o }).then(t => T[n] = t), lin = { srgb: false, squeeze: true }; let V, F; await Promise.all([json('veg.json').then(j => V = j), json('forest.json').then(j => F = j), json('verge.json').then(j => { const b = b64(j.data); this.vg = new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); this.vn = j.n; }), tx('imp_a'), tx('imp_b', lin), tx('near_a'), tx('near_b', lin), tx('grass_a'), tx('grass_b', lin), tx('bark')]);
    this.V = V; this.pics = Object.values(T); this.uF = { value: new THREE.Vector4(1, 1, 1, 1) }; this.uL = { value: new THREE.Vector4(1, 1, 1, 1) }; const n = F.n, u16 = s => { const b = b64(s); return new Uint16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); }, xz = u16(F.xz), u = b64(F.u); const c = k => u.subarray(k * n, k * n + n); const X = new Float32Array(n * 8), D = new Float32Array(n), k = c(0), sw = c(1), sh = c(2), tn = c(3), sn = c(4); for (let i = 0; i < n; i++) { const o = i * 8; X[o] = xz[i] * .1 - 3276; X[o + 1] = xz[2 * n + i] * .01 - 50; X[o + 2] = xz[n + i] * .1 - 3276; X[o + 3] = sn[i] / 255; const h = hash(i); X[o + 4] = (k[i] & 127) + (k[i] >> 7) * 16 + h * .499; D[i] = keep(h, k[i] & 127); X[o + 5] = sw[i] / 120; X[o + 6] = sh[i] / 120; X[o + 7] = tn[i] / 120; } this.F = { n, tiles: F.tiles, X, D };
    const m = F.m, wx = u16(F.wx), wu = b64(F.wu), Y = new Float32Array(m * 8), DY = new Float32Array(m); for (let i = 0; i < m; i++) { const o = i * 8, sc = wu[m + i] / 120; Y[o] = wx[i] * .2 - 6500; Y[o + 1] = wx[2 * m + i] * .02 - 50; Y[o + 2] = wx[m + i] * .2 - 6500; Y[o + 3] = 1; const h = hash(i + 77777); Y[o + 4] = (wu[i] & 127) + (wu[i] >> 7) * 16 + h * .499; DY[i] = keep(h, wu[i] & 127); Y[o + 5] = sc; Y[o + 6] = sc; Y[o + 7] = wu[2 * m + i] / 120; } this.Wd = { m, cells: F.cells, X: Y, D: DY };
    { const c = crowd([X, Y]), A0 = new Float32Array(n), A1 = new Float32Array(m); for (const [S, L, N, salt, N2] of [[X, D, n, 0, A0], [Y, DY, m, 77777, A1]]) for (let i = 0; i < N; i++) { const o = i * 8, kd = Math.floor(S[o + 4]), tall = V.models[kd & 15].h * S[o + 6], q = clamp1((c(S[o], S[o + 2], S[o + 6]) - .5) * 2.2), open = 1 - Math.max(0, q), h = hash(i + salt) * Math.min(1, 184 * (KIND[kd & 15] || 1) / Math.max(1, tall * 73 * open)); /* out in the open a plant must be this small before it may appear: 14 dots of 1182 */ S[o + 4] = kd + h * .499; L[i] = keep(h, kd & 15); N2[i] = tall * 260; } this.F.L = A0; this.Wd.L = A1; }
    // ---- far cards, used for trees and for grass
    const IMP = (extra, fade) => LOD + `attribute vec4 iA,iB; uniform vec4 uDim[9],uTil[9],uFade; uniform vec2 uOut[72]; uniform float uWind,uTime2; varying vec2 vA,vB; varying float vW,vSun,vT,vFade,vY; varying vec4 vF;
void main(){ int e=int(iB.x+.5),k=e&15; float mir=float(e>>4); vec2 at=uOut[k*8+int(position.x+.5)]; at.y=1.-at.y; vec4 D=uDim[k],T=uTil[k]; vec3 c=uCam-iA.xyz; float dst=length(c.xz),hk=1.,h0=fract(iB.x)*2.004,wide=1.; ${fade}
 if(vFade<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
 float ph=atan(c.x,c.z)-(${PH.toFixed(5)}); if(mir>.5) ph=-ph; float f=ph/.78539816; float k0=floor(f); vW=smoothstep(.37,.63,f-k0); float v0=mod(k0+16.,8.),v1=mod(k0+17.,8.);
 vec2 r=normalize(vec2(c.z,-c.x)); float uu=mix(.004,.996,at.x),uo=mir>.5?1.-uu:uu; float h=at.y; vec3 p=iA.xyz; p.xz+=r*(at.x-.5)*2.*D.x*iB.y*wide; p.y+=(D.z*hk+h*D.y*hk)*iB.z; ${extra}
 vA=T.xy+vec2((v0+uo)*T.z,(1.-h)*T.w); vB=T.xy+vec2((v1+uo)*T.z,(1.-h)*T.w); vSun=iA.w*cloudShade(p.xz); vT=iB.w; vY=h; 
#ifdef SUNMAP
 if(uDull<.98&&dst>25.) gLit=mix(1.,.25*(sunTap(mix(uCam,p,.12))+sunTap(mix(uCam,p,.37))+sunTap(mix(uCam,p,.62))+sunTap(mix(uCam,p,.87))),smoothstep(25.,120.,dst));
#endif
 vF=fogA(p); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
    const IFS = (foot) => `varying vec2 vA,vB; varying float vW,vSun,vT,vFade,vY; varying vec4 vF; void main(){ bool one=vW<.002,two=vW>.998; vec4 a=two?vec4(0.):texture2D(uA,vA),b=one?vec4(0.):texture2D(uA,vB); vec4 t=mix(a,b,vW); float al=cover(t.a,vA); if(vFade<.99) al*=clamp(vFade*1.3-.3*ign(gl_FragCoord.xy),0.,1.); ${foot} if(al<.06) discard; float base=FOOT; vec3 col=mix(a.rgb*a.a,b.rgb*b.a,vW)/max(t.a,.02); vec3 l=two?texture2D(uB,vB).rgb:one?texture2D(uB,vA).rgb:mix(texture2D(uB,vA).rgb,texture2D(uB,vB).rgb,vW); l.g*=base; vec3 c=leafLight(col*vT,l,vSun*mix(.35,1.,min(base,1.)),uWet); gl_FragColor=vec4(max(mix(c,vF.rgb,vF.a),0.),al>.996?NEARNESS:al); }`.replace('FOOT', foot ? 'mix(.46,1.12,smoothstep(.10,.80,vY))' : 'mix(.52,1.05,smoothstep(.0,.66,vY))'); // darker towards the ground: grass at its roots, trees under their crown
    const dims = (L) => { const d = [], t = []; for (let i = 0; i < 9; i++) { const q = L[i] || L[0]; d.push(new THREE.Vector4(q.hw, q.h, q.y0, KIND[i] || 1)); t.push(new THREE.Vector4(...q.t)); } const o = []; for (let i = 0; i < 9; i++) { const q = (L[i] || L[0]).ih; for (let e = 0; e < 8; e++) o.push(new THREE.Vector2(q[e * 2], q[e * 2 + 1])); } return { uDim: { value: d }, uTil: { value: t }, uOut: { value: o } }; };
    // the same swaying as the close trees have, so nothing shifts when one takes over from the other
    const sway = 'float hh=h*D.y*iB.z; p.xz+=vec2(sin(uTime2*1.15+iA.x*.11+hh*.12),cos(uTime2*.9+iA.z*.13))*uWind*hh*.0065;';
    // grass: gusts travel over the meadow and press it down the wind. A card can only lean as a whole; the curve, bent at the tips and upright at the foot, is
    // made in the texture (vBend). Roots never move, the tips most, and never further than a third of a tuft's height
    const ground = 'float H2=h*h*D.y*iB.z,gu=.5+.5*sin(uTime2*1.5-dot(iA.xz,vec2(.20,.15))+.8*sin(uTime2*.43+iA.x*.05)),le=min(.30,uWind*(.025+.10*gu*gu))+uWind*.014*sin(uTime2*5.7+iA.x*3.1+iA.z*2.3); p.xz+=vec2(.8,.6)*H2*le; p.y-=H2*le*le*.6; vBend=dot(vec2(.8,.6),r)*D.y*iB.z*le*.4545*T.z/(D.x*iB.y*wide)*(mir>.5?-1.:1.);';
    const Q = this.Q; this.far = new Batch([card()], [material(IMP(sway, 'float lim=min(uLod.x*D.w/max(h0,.004),min(uLod.y*(.93+.07*h0),260.*D.y*iB.z)); wide=pow(max(1.,dst/(uLod.x*D.w)),.3); vFade=clamp((dst-uFade.x)*.2,0.,1.); float gr=clamp((lim-dst)/(lim*.2),0.,1.); vFade*=gr*gr*(3.-2.*gr);'), IFS(''), { uFade: this.uF, uLod: this.uL, uA: { value: T.imp_a }, uB: { value: T.imp_b }, uSize: { value: 4096 }, ...dims(V.models) })], CAP, scene, 3.5, true); // before hills and houses: what trees hide out there need not be drawn
    // a tuft is a rounded clump cut from a random part of a scan and turned a little its own way. Whole scans facing the camera stood shoulder to shoulder and drew lines across the meadow.
    const tuftV = IMP('{ float el=atan(c.y/max(dst,.05)),th=min(el*.85,.28+.6*max(0.,el-.75)),H=h*D.y*hk*iB.z; p.y-=H*(1.-cos(th)); p.xz-=c.xz/max(dst,.05)*H*sin(th); } ' + ground, 'float lim=min(uLod.z/max(h0,.004),min(uLod.w*(.75+.25*h0),170.*D.y*iB.z)); float gr=clamp((lim-dst)/(lim*.3),0.,1.); vFade=gr*gr*(3.-2.*gr); wide=pow(max(1.,dst/uLod.z),.36);')
      .replace('varying vec4 vF;', 'varying vec4 vF; varying float vBend; varying vec3 vQ; varying vec3 vC;').replace('vF=fogA(p);', 'vF=fogA(p); vQ=vec3(at.x*.88*D.x*iB.y*wide*21.+h0*191.,k==5?1.:0.,at.x*2.-1.);').replace('float uu=mix(.004,.996,at.x)', 'float cut=fract(h0*37.7),yaw=(fract(h0*91.3)-.5)*1.5; r=mat2(cos(yaw),sin(yaw),-sin(yaw),cos(yaw))*r; float uu=mix(.004,.996,cut*.60+at.x*.40)').replace('(at.x-.5)*2.*D.x', '(at.x-.5)*.88*D.x')
      .replace('vSun=iA.w*cloudShade(p.xz);', 'float lt_=sunA(iA.xyz+vec3(0.,.25,0.),1.); vSun=iA.w*cloudShade(p.xz)*lt_;').replace('vT=iB.w;', 'vT=mod(iB.w,4.)*mix(.46,1.,max(lt_,uDull)); { float y=floor(iB.w*.25)/7.5-1.; vC=y>0.?mix(vec3(1.),vec3(1.55,1.24,1.7),y):mix(vec3(1.),vec3(.74,.80,.88),-y); }');
    const tuftF = IFS('float n_=n1(vQ.x),m_=n1(vY*7.+vQ.x*.13),e_=vQ.z*vQ.z; /* a shrub is round, a tuft open at the top */ float q_=vQ.y>.5?1.12-e_*1.7-3.1*(vY-.44)*(vY-.44)+.75*(m_-.5)+.55*(n_-.5):1.-e_*(.92+.42*m_)-.62*vY*vY+.5*(n_-.5); al*=smoothstep(.10,.40,vY+.16*n_-.08-.17*e_)*smoothstep(.0,.30,q_);').replace('varying vec4 vF;', 'varying vec4 vF; varying float vBend; varying vec3 vQ; varying vec3 vC;').replace('void main(){', 'void main(){ vec2 bd=vec2(vBend*(vY-vY*vY),0.);').replace(/,vA\)/g, ',vA+bd)').replace(/,vB\)/g, ',vB+bd)').replace('leafLight(col*vT,', 'leafLight(col*vT*vC,').replace('void main(){', 'float n1(float x){ float i=floor(x),f=x-i; f=f*f*(3.-2.*f); return mix(fract(sin(i*12.9898)*43758.547),fract(sin((i+1.)*12.9898)*43758.547),f); } void main(){');
    this.gh_ = V.grass.map(q => q.h); this.grass = new Batch([card(4)], [material(tuftV, tuftF, { uFade: this.uF, uLod: this.uL, uA: { value: T.grass_a }, uB: { value: T.grass_b }, uSize: { value: 2048 }, ...dims(V.grass) }, { defines: { SUNMAP: 1, LAND: 1 } })], 24000, scene, 7, false);
    // ---- close trees: branch cards and trunk
    const NVS = (trunk) => `attribute vec4 iA,iB; attribute vec2 light; uniform vec4 uFade; uniform float uWind,uTime2; varying vec4 vF; varying vec2 vU,vL; varying float vSun,vT,vFade; varying vec3 vP,vN; void main(){ int e=int(iB.x+.5); vFade=clamp((uFade.y-length(uCam.xz-iA.xz))*.2,0.,1.); if(vFade<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; } vec3 p=position,n=normal; vec2 q=vec2(${QX.toFixed(6)},${QZ.toFixed(6)}); if((e>>4)==1){ p.xz-=2.*dot(p.xz,q)*q; n.xz-=2.*dot(n.xz,q)*q; } p*=vec3(iB.y,iB.z,iB.y); float hh=p.y; vec3 w=p+iA.xyz; float a=uWind*hh*.0065; w.xz+=vec2(sin(uTime2*1.15+iA.x*.11+hh*.12),cos(uTime2*.9+iA.z*.13))*a; ${trunk ? '' : 'w+=vec3(sin(uTime2*3.3+position.x*2.+position.y),sin(uTime2*2.7+position.z*2.),cos(uTime2*3.7+position.y*1.7))*uWind*.035;'} vP=w; vN=n; vU=uv; vL=light; vSun=mix(iA.w,1.,smoothstep(3.,11.,hh)*.9)*cloudShade(w.xz); vT=iB.w; vF=fogA(w); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`;
    const CFS = `varying vec4 vF; varying vec2 vU,vL; varying float vSun,vT,vFade; varying vec3 vP,vN; void main(){ vec4 t=texture2D(uA,vU); vec3 V=uCam-vP; float d=length(V); V/=d; float e=abs(dot(V,vN)); float al=cover(t.a*smoothstep(.05,.30,e),vU); if(vFade<.99) al*=clamp(vFade*1.3-.3*ign(gl_FragCoord.xy),0.,1.); al*=smoothstep(.6,2.2,d); if(al<.06) discard; vec3 b=texture2D(uB,vU).rgb; b.g*=vL.y; float side=smoothstep(-.12,.12,dot(V,vN)*dot(uSun,vN)); vec3 l=vec3(mix(b.b*.4+b.r*.16,b.r+b.b*.25,side),b.g,mix(b.r*.75,b.b*.5,side)); gl_FragColor=vec4(max(mix(leafLight(t.rgb*vT,l,vSun*vL.x,uWet),vF.rgb,vF.a),0.),al>.996?NEARNESS:al); }`;
    const TFS = `varying vec4 vF; varying vec2 vU,vL; varying float vSun,vT,vFade; varying vec3 vP,vN; uniform vec2 uBark; void main(){ if(vFade<.99&&1.-ign(gl_FragCoord.xy)>vFade) discard; vec3 a=texture2D(uA,vU).rgb; float g=dot(a,vec3(.33)); a=mix(a,vec3(g,g*.97,g*.9),uBark.y)*uBark.x; a=min(a,vec3(.62))*(1.-.38*uWet); vec3 N=normalize(vN); float nl=max(0.,dot(N,uSun)); vec3 c=a*.3183*(uSunCol*nl*vL.x*vSun+ambient(N)*vL.y*3.14159*.62); gl_FragColor=vec4(max(mix(c,vF.rgb,vF.a),0.),NEARNESS); }`;
    const f32 = s => { const b = b64(s); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
    const cm = material(NVS(false), CFS, { uFade: this.uF, uA: { value: T.near_a }, uB: { value: T.near_b }, uSize: { value: 4096 } });
    this.near = V.models.map(M => {
      const K = f32(M.cards), nc = M.nc, P = new Float32Array(nc * 24), N = new Float32Array(nc * 24), UV = new Float32Array(nc * 16), I = new Uint16Array(nc * 18), O = b64(M.hull); for (let i = 0; i < nc; i++) { const c = K.subarray(i * 18, i * 18 + 18); for (let e = 0; e < 8; e++) { const u = O[(i * 8 + e) * 2] / 255, v = O[(i * 8 + e) * 2 + 1] / 255, a = (u - .5) * c[12], b = (.5 - v) * c[13]; for (let q = 0; q < 3; q++) { P[(i * 8 + e) * 3 + q] = c[q] + c[3 + q] * a + c[6 + q] * b; N[(i * 8 + e) * 3 + q] = c[9 + q]; } UV[(i * 8 + e) * 2] = c[14] + u * c[16]; UV[(i * 8 + e) * 2 + 1] = c[15] + v * c[17]; } I.set(FAN.map(q => q + i * 8), i * 18); }
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(UV, 2)); g.setAttribute('light', new THREE.BufferAttribute(crown(K, nc), 2)); 
      // The branches in eight orders, nearest first as seen from eight sides: what is in front hides the rest before its light is worked out.
      const at = q => Array.from({ length: nc }, (_, i) => i).sort((a, b) => far(a, q) - far(b, q)), far = (i, q) => { const o = i * 18; return Math.hypot(K[o] - Math.sin(q) * 15, K[o + 1] - 2, K[o + 2] - Math.cos(q) * 15); };
      const sides = Array.from({ length: 8 }, (_, q) => { const L = at(q * Math.PI / 4), J = new Uint16Array(nc * 18), h = new THREE.InstancedBufferGeometry(); L.forEach((c, i) => J.set(I.subarray(c * 18, c * 18 + 18), i * 18)); for (const a of ['position', 'normal', 'uv', 'light']) h.setAttribute(a, g.attributes[a]); h.setIndex(new THREE.BufferAttribute(J, 1)); return new Batch([h], [cm], 64, scene, 6, false); }); const gs = [], ms = [];
      if (M.trunk) { const v = f32(M.trunk.v), n = v.length / 10, ib = b64(M.trunk.i), t = new THREE.InstancedBufferGeometry(); const at = (o, k) => { const a = new Float32Array(n * k); for (let i = 0; i < n; i++) for (let q = 0; q < k; q++) a[i * k + q] = v[i * 10 + o + q]; return new THREE.BufferAttribute(a, k); }; t.setAttribute('position', at(0, 3)); t.setAttribute('normal', at(3, 3)); t.setAttribute('uv', at(6, 2)); t.setAttribute('light', at(8, 2)); t.setIndex(new THREE.BufferAttribute(new Uint16Array(ib.buffer.slice(ib.byteOffset, ib.byteOffset + ib.byteLength)), 1)); gs.push(t); ms.push(material(NVS(true), TFS, { uFade: this.uF, uA: { value: T.bark }, uB: { value: T.bark }, uSize: { value: 1536 }, uBark: { value: new THREE.Vector2(M.trunk.gain, M.trunk.grey) } }, { alphaToCoverage: false, blending: THREE.NormalBlending })); }
      const b = gs.length ? new Batch(gs, ms, 110, scene, 6, false) : { m: [], n: 0, cap: 0, flush() { } }; b.sides = sides; return b;
    });
    const cap = CAP; this.cI = new Int32Array(cap); this.cB = new Uint16Array(cap); this.cN = new Uint32Array(513); this.nI = new Int32Array(1200); this.nD = new Float32Array(1200); this.rows = new Map(); this.rb = new Float32Array(200 * 8);
  }
  // a list of trees out in the country: same eight numbers as everywhere, and how far off each may be left out
  stand(V, x0, z0, size) {
    const n = V.length / 12, u = new Uint16Array(V.buffer, V.byteOffset, n * 6), X = new Float32Array(n * 8), L = new Float32Array(n); for (let i = 0; i < n; i++) { const o = i * 8, a = i * 6, b = i * 12, k = V[b + 8], kd = k & 15, h = u[a + 3] / 65535; X[o] = x0 + u[a] * .05; X[o + 2] = z0 + u[a + 1] * .05; X[o + 1] = u[a + 2] * .05 - 100; X[o + 3] = 1; X[o + 4] = k + h * .499; X[o + 5] = V[b + 9] / 120; X[o + 6] = V[b + 10] / 120; X[o + 7] = V[b + 11] / 120; L[i] = Math.min(keep(h, kd) * 200, this.V.models[kd].h * X[o + 6] * 260); }
    return { x: x0 + size / 2, z: z0 + size / 2, r: size * .71, X, L, n };
  }
  reset() { this.sq?.clear(); this.p.set(1e9, 0, 0); this.gp.set(1e9, 0, 0); this.rows?.clear(); }
  // lists are padded, so they stay right for the next few metres and degrees; one kind of plant per frame, never on a mirror frame
  update(cam, busy, mirror) {
    const p = cam.position, e = cam.matrixWorld.elements, l = Math.sqrt(e[8] * e[8] + e[10] * e[10]) || 1, dx = -e[8] / l, dz = -e[10] / l, hf = Math.atan(Math.tan(cam.fov * .00872665) * cam.aspect), far = this.p.x > 1e8; if (busy && !far) return;
const Q = this.Q, z = this.kq ||= { t: Q.trees, f: Q.forest, g: Q.grass }, e2 = .03; z.t += (Q.trees - z.t) * e2; z.f += (Q.forest - z.f) * e2; z.g += (Q.grass - z.g) * e2; // a change of quality eases in as well
    const NR = this.NR = (Q.close || 33) * Math.min(1, z.t), R = z.g; this.uF.value.set(NR - 9, NR, R, 1); this.uL.value.set(200 * z.t, Math.min(z.f, this.W.sight), (Q.near ?? 26) * .72, R); if (R < 1) this.grass.m[0].visible = false;
    if (far || this.p.distanceToSquared(p) > 30 || this.d[0] * dx + this.d[1] * dz < .985 || hf > this.hf + .03 || mirror && !this.mir) { this.p.copy(p); this.d[0] = dx; this.d[1] = dz; this.hf = hf; this.mir = mirror; this._trees(p, dx, dz, hf, mirror); }
    else if (R > 0 && (this.gp.distanceToSquared(p) > 18 || this.gd[0] * dx + this.gd[1] * dz < .985 || hf > this.gh + .03)) { this.gp.copy(p); this.gd[0] = dx; this.gd[1] = dz; this.gh = hf; this._grass(p, dx, dz, hf); }
  }
  _trees(p, dx, dz, hf, mirror) {
    const F = this.F, X = F.X, D = F.D, TL = F.L, R = this.uL.value.y, K = this.uL.value.x, r2 = R * R, NR = this.NR, nMax = NR + 6, fMin = NR - 9 - 6, th = Math.min(1.45, hf + .19), ct = Math.cos(th), st = Math.sin(th), px = p.x, pz = p.z, I = this.cI, Bn = this.cB, N = this.cN, cap = I.length, nI = this.nI, nD = this.nD; let n = 0, nn = 0; N.fill(0);
    if (this.woods) { // free roam: squares of 512 m, each with its own list, those of the blocks close by included
      for (let w = 0; w < this.woods.length; w++) { const C = this.woods[w], cx = C.x - px, cz = C.z - pz, cd = Math.sqrt(cx * cx + cz * cz); if (cd > R + C.r || cd > C.r + 20 && Math.abs(cx * dz - cz * dx) * ct - (cx * dx + cz * dz) * st > C.r + 15) continue; const S = C.X, m = S.length, L = C.L;
        for (let i = 0, o = 0; o < m; i++, o += 8) { const ex = S[o] - px, ez = S[o + 2] - pz, d2 = ex * ex + ez * ez, lm = L[i] + 7; if (d2 > lm * lm || d2 > r2) continue; const al = ex * dx + ez * dz, d = Math.sqrt(d2); if (d > 14) { const la = Math.abs(ex * dz - ez * dx); if (la * ct - al * st > 15 && !(mirror && d < 260 && al < -d * .8)) continue; }
          if (d < nMax && nn < 1200) { nI[nn] = w * 65536 + i; nD[nn++] = d; } if (d > fMin && n < cap) { const b = d * .22 | 0, q = b > 511 ? 511 : b; I[n] = w * 65536 + i; Bn[n++] = q; N[q + 1]++; } } }
    } else for (let t = 0; t < NT; t++) { const c = this.W.far[t].c, qx = c.x - px, qz = c.z - pz, lim = R + 520; if (qx * qx + qz * qz > lim * lim) continue;
      for (let i = F.tiles[t], e = F.tiles[t + 1]; i < e; i++) { const o = i * 8, ex = X[o] - px, ez = X[o + 2] - pz, d2 = ex * ex + ez * ez; const lm = Math.min(D[i] * K, TL[i]) + 7; if (d2 > lm * lm || d2 > r2) continue; const al = ex * dx + ez * dz, d = Math.sqrt(d2);
        if (d > 14) { const la = Math.abs(ex * dz - ez * dx); if (la * ct - al * st > 15 && !(mirror && d < 260 && al < -d * .8)) continue; }
        if (d < nMax && nn < 1200) { nI[nn] = i; nD[nn++] = d; } if (d > fMin && n < cap) { const b = d * .22 | 0, q = b > 511 ? 511 : b; I[n] = i; Bn[n++] = q; N[q + 1]++; } } }
    const Wo = this.Wd, Y = Wo.X, DY = Wo.D, TY = Wo.L, R2 = R, wd = this.woods; if (!wd) for (const c of Wo.cells) { const cx = c[0] - px, cz = c[1] - pz, cd = Math.sqrt(cx * cx + cz * cz); if (cd > R2 + 180 || cd > 200 && Math.abs(cx * dz - cz * dx) * ct - (cx * dx + cz * dz) * st > 195) continue;
      for (let i = c[2]; i < c[3]; i++) { const o = i * 8, ex = Y[o] - px, ez = Y[o + 2] - pz, d = Math.sqrt(ex * ex + ez * ez); if (d > R2 || d > Math.min(DY[i] * K, TY[i]) + 7 || d > 14 && Math.abs(ex * dz - ez * dx) * ct - (ex * dx + ez * dz) * st > 15) continue; if (n < cap) { const b = d * .22 | 0, q = b > 511 ? 511 : b; I[n] = -i - 1; Bn[n++] = q; N[q + 1]++; } } }
    // nearest first, so leaves in front hide the ones behind before those are shaded
    for (let i = 1; i < 513; i++) N[i] += N[i - 1]; const fa = this.far, A = fa.A, B = fa.B; for (let j = 0; j < n; j++) { const v = I[j], near = v >= 0, S = wd ? wd[v >> 16].X : near ? X : Y, o = (wd ? v & 65535 : near ? v : -v - 1) * 8, w = N[Bn[j]]++ * 4; A[w] = S[o]; A[w + 1] = S[o + 1]; A[w + 2] = S[o + 2]; A[w + 3] = near ? .35 + .65 * S[o + 3] : 1; B[w] = S[o + 4]; B[w + 1] = S[o + 5]; B[w + 2] = S[o + 6]; B[w + 3] = S[o + 7]; } fa.n = n; fa.flush();
    for (let i = 1; i < nn; i++) { const d = nD[i], v = nI[i]; let j = i - 1; while (j >= 0 && nD[j] > d) { nD[j + 1] = nD[j]; nI[j + 1] = nI[j]; j--; } nD[j + 1] = d; nI[j + 1] = v; }
    for (const b of this.near) { b.n = 0; for (const q of b.sides) q.n = 0; } let rank = 0; const put = (b, o, X) => { const w = b.n++ * 4; for (let i = 0; i < 4; i++) { b.A[w + i] = X[o + i]; b.B[w + i] = X[o + 4 + i]; } };
    for (let j = 0; j < nn; j++) { const S = wd ? wd[nI[j] >> 16].X : X, o = (wd ? nI[j] & 65535 : nI[j]) * 8, b = this.near[S[o + 4] & 15]; let x = px - S[o], z = pz - S[o + 2]; if ((S[o + 4] | 0) >> 4) { const k = 2 * (x * QX + z * QZ); x -= k * QX; z -= k * QZ; } const q = b.sides[Math.round(Math.atan2(x, z) * 1.2732395) & 7]; if (q.n < q.cap) { if (!q.n) q.m[0].renderOrder = 6 + ++rank * .001; put(q, o, S); } if (b.n < b.cap) put(b, o, S); } for (const b of this.near) { b.flush(); for (const q of b.sides) q.flush(); }
  }
  // ground beyond the rails, from the scanned banks: height above the road, or null where nothing grows
  bank(s, d) { const V = this.vg, n = this.vn, c = d < 0 ? d + 28.5 : d - 3.5 + 26, k = Math.floor(c); if (d < 0 ? k < 0 || k > 24 : k < 26 || k > 50) return null; const q = this.T.wrap(s) / 2, a = Math.floor(q) % n, b = (a + 1) % n, f = q - Math.floor(q), g = c - k, v0 = V[a * 52 + k], v1 = V[a * 52 + k + 1], v2 = V[b * 52 + k], v3 = V[b * 52 + k + 1]; if (v0 === 32767 || v1 === 32767 || v2 === 32767 || v3 === 32767) return null; this.wood = ((v0 & 1) + (v1 & 1) + (v2 & 1) + (v3 & 1)) > 1; const h0 = v0 >> 1, h1 = v1 >> 1, h2 = v2 >> 1, h3 = v3 >> 1; if (Math.max(h0, h1, h2, h3) - Math.min(h0, h1, h2, h3) > 150) return null; return ((h0 * (1 - g) + h1 * g) * (1 - f) + (h2 * (1 - g) + h3 * g) * f) * .02; }
  // grass grows on the scanned verge: short and mown by the road, long under the rails and up the banks.
  // Where each tuft stands never changes, so a row across the track is worked out once and kept.
  _row(i) {
    const T = this.T, W = this.W.lap || this.W, seam = this.W.land, o = this.o, b = this.rb, st = STEP, s0 = i * st, hw = T.at(T.width, s0) / 2, wl = T.at(T.wallL, s0), wr = T.at(T.wallR, s0); let n = 0;
    for (let j = -55; j <= 55; j++) {
      let h = Math.sin(i * 127.1 + j * 311.7) * 43758.547; h -= Math.floor(h); let g = h * 91.7; g -= Math.floor(g); let q = h * 453.3; q -= Math.floor(q);
      const d = (j + (g - .5) * .95) * st, ab = Math.abs(d); if (ab < hw - .3 || ab > 27.5 || seam && ab > seam.edge(s0, d)) continue; const s = s0 + (q - .5) * 2.1, wall = d < 0 ? wl : wr, e = ab - hw, u = wall - ab; let k, H, y = null, wd = 1;
      if (T.surface(s, d) !== 4 && u > -.35) continue; T.pos(s, d, o); const side = Math.abs(d) > 4 ? .5 : 1, sh = 1 - .5 * (W.sunAt(s - 5, d * .95) + W.sunAt(s + 5, d * .95)), [worn, dry, damp] = turf(o.x, o.z, e, u, sh), bare = worn + dry; { let z = h * 7919.3; z -= Math.floor(z); if (z < bare * .62 * side) continue; } // thin where the ground is worn
      const pt = Math.sin(s * .041 + (d < 0 ? 3 : 0)) + Math.sin(s * .017 + d * .3), sn = W.sunAt(s, d);
      if (u > -.35) { // inside the rail: mown, longer against the posts where the mower cannot reach
        if (T.surface(s, d - Math.sign(d) * .7) !== 4) { if (T.surface(s, d - Math.sign(d) * .3) !== 4) continue; wd = .45; }
        if (u > .6) { k = e < 2.2 || pt < .4 ? 0 : 1; H = e < 1 ? .55 + .3 * h : .75 + .4 * h; if (h > .988) k = 4; } else { k = h < .5 ? 2 : 1; H = .8 + .55 * g; }
      } else { // banks and wood edge
        const bk = this.bank(s, d); if (bk == null) continue; y = bk;
        if (this.wood) { if (h > .34) continue; k = h < .13 ? 5 : h < .2 ? 3 : 2; H = .7 + .5 * g; } else { k = pt > 1.1 ? (h < .5 ? 3 : 2) : pt > .2 ? (h < .25 ? 3 : h < .7 ? 2 : 1) : (h < .5 ? 1 : 2); if (h > .94 && pt > -.3) k = 4; if (sn < .3 && g < .16) k = 5; H = .85 + .55 * g; }
      }
      H *= 1 - .42 * bare + .18 * damp; const tone_ = Math.round((clamp1((dry * 1.15 + worn * .45) * (u > -.35 ? 1 : .45) - damp * .9) + 1) * 7.5); if (y != null) o.y = y + T.at(T.y, s); const w = n++ * 8; b[w] = o.x; b[w + 1] = o.y - .02; b[w + 2] = o.z; b[w + 3] = sn; { let u = Math.sin(i * 269.5 + j * 183.3) * 24634.63; u -= Math.floor(u); b[w + 4] = k + (g > .5 ? 16 : 0) + u * Math.min(1, .27 / (this.gh_[k] * H)) * .499; } /* ten dots tall at most when it comes in */ b[w + 5] = wd * (1 + .35 * q); b[w + 6] = H; b[w + 7] = (.86 + .30 * q) * (.52 + .48 * W.footAt(s, d)) + 4 * tone_;
    }
    const m = n, ord = new Uint16Array(m).map((_, i) => i).sort((a, c) => (b[a * 8 + 4] % 1) - (b[c * 8 + 4] % 1)), out = new Float32Array(m * 8); for (let i = 0; i < m; i++) out.set(b.subarray(ord[i] * 8, ord[i] * 8 + 8), i * 8); return out;
  }
  _grass(p, dx, dz, hf) {
    if (this.W.land) return this._meadow(p, dx, dz, hf); this._along(p, dx, dz, hf, 0); }
  _along(p, dx, dz, hf, n0) {
    const T = this.T, G = this.grass, R = this.uL.value.w, K = this.uL.value.z, L = this.lo || (this.lo = { s: 0 }), A = G.A, B = G.B, cap = G.cap, rows = this.rows; if (this.jump) { L.s = T.find(p.x, p.z); this.jump = false; } T.locate(p.x, p.z, L.s, L); if (Math.abs(L.d) > 60) { L.s = T.find(p.x, p.z); T.locate(p.x, p.z, L.s, L); }
    const st = STEP, fw = (L.tx * dx + L.tz * dz) >= 0 ? 1 : -1, pad = 4.5, c0 = Math.round(L.s / st), nF = Math.ceil((R + pad) / st), nB = Math.ceil((9 + pad) / st), th = Math.min(1.45, hf + .19), ct = Math.cos(th), sn = Math.sin(th), RR = (R + pad) * (R + pad), px = p.x, pz = p.z; let n = n0;
    if (rows.size > nF + 260) for (const k of rows.keys()) if (Math.abs(k - c0) > nF + 40) rows.delete(k);
    for (let q = 0; q <= nF + nB && n < cap; q++) { // outwards from the camera: near rows first
      const i = c0 + (q <= nF ? q : nF - q) * fw, ad = Math.abs(i * st - L.s), far = Math.max(0, ad - pad); let r = rows.get(i); if (!r) rows.set(i, r = this._row(i)); const m = r.length;
      for (let w = 0; w < m && n < cap; w += 8) { if (far * (r[w + 4] % 1) * 2.004 > K) break; const ex = r[w] - px, ez = r[w + 2] - pz, e2 = ex * ex + ez * ez, mx = this.gh_[r[w + 4] & 15] * r[w + 6] * 170 + 5; if (e2 > RR || e2 > mx * mx || Math.abs(ex * dz - ez * dx) * ct - (ex * dx + ez * dz) * sn > 6) continue; const a = n++ * 4; A[a] = r[w]; A[a + 1] = r[w + 1]; A[a + 2] = r[w + 2]; A[a + 3] = r[w + 3]; B[a] = r[w + 4]; B[a + 1] = r[w + 5]; B[a + 2] = r[w + 6]; B[a + 3] = r[w + 7]; }
    }
    G.n = n; G.flush();
  }
  // Open country: every square of six metres has its tufts in a fixed order, and each further square shows only the first few of them. They are worked
  // out when a square comes that close, and kept.
  _meadow(p, dx, dz, hf) {
    const L = this.W.land, D = L.ground, G = this.grass, R = this.uL.value.w, K = this.uL.value.z, A = G.A, B = G.B, cap = G.cap, C = 6, sq = this.sq || (this.sq = new Map()), th = Math.min(1.45, hf + .19), ct = Math.cos(th), sn = Math.sin(th), px = p.x, pz = p.z, pad = 4.5, m = Math.ceil((R + pad) / C), cx = Math.floor(px / C), cz = Math.floor(pz / C); let n = 0;
    if (!this.ring || this.ring.m !== m) { const o = []; for (let i = -m; i <= m; i++) for (let j = -m; j <= m; j++) { const d = Math.sqrt(i * i + j * j); if (d <= m) o.push([d, i, j]); } o.sort((a, b) => a[0] - b[0]); this.ring = { m, o }; }
    for (const [d, i, j] of this.ring.o) {
      const x0 = (cx + i) * C, z0 = (cz + j) * C, ex = x0 + 3 - px, ez = z0 + 3 - pz; if (d > 2 && Math.abs(ex * dz - ez * dx) * ct - (ex * dx + ez * dz) * sn > 10) continue; const near = Math.max(0, Math.sqrt(ex * ex + ez * ez) - 4.3 - pad), want = Math.ceil(76 * Math.min(1, K / Math.max(near, .01))); const key = (cx + i + 8192) * 16384 + cz + j + 8192; let q = sq.get(key); if (!q || q.n < want) sq.set(key, q = this._square(x0, z0, want, D, q)); const r = q.r;
      for (let w = 0, e = q.m * 8; w < e; w += 8) { if (near * (r[w + 4] % 1) * 2.004 > K) break; if (n >= cap * .96) break; const a = n++ * 4; A[a] = r[w]; A[a + 1] = r[w + 1]; A[a + 2] = r[w + 2]; A[a + 3] = r[w + 3]; B[a] = r[w + 4]; B[a + 1] = r[w + 5]; B[a + 2] = r[w + 6]; B[a + 3] = r[w + 7]; }
    }
    if (sq.size > 9000) { let k = sq.size - 7000; for (const key of sq.keys()) { if (k-- <= 0) break; sq.delete(key); } }
    if (D.near) this._along(p, dx, dz, hf, n); else { G.n = n; G.flush(); }
  }
  _square(x0, z0, want, D, old) {
    const N = 76, r = new Float32Array(want * 8), y0 = D.y; let m = 0, sd = Math.imul(x0 | 0, 73856093) ^ Math.imul(z0 | 0, 19349663); const rnd = () => { sd = sd + 0x6D2B79F5 | 0; let t = Math.imul(sd ^ sd >>> 15, 1 | sd); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    for (let i = 0; i < want; i++) {
      const x = x0 + rnd() * 6, z = z0 + rnd() * 6, h = rnd(), g = rnd(), q = rnd(), rank = (i + .5) / N; if (D.surface(x, z) !== 4 || D.kind === 2 || D.hole || D.built(x, z)) continue; const y = D.h, kd = D.kind; if (D.near) { const o = D.q; if (o && Math.abs(o.d) < this.W.land.edge(o.s, o.d) + .1) continue; }
      const [worn, dry, damp] = turf(x, z, 9, 9, kd === 1 ? .6 : 0), bare = worn + dry; if (h * 7.13 % 1 < bare * .6) continue; const pt = Math.sin(x * .031 + 2) + Math.sin(z * .027) + .7 * Math.sin((x + z) * .083); let k, H, wd = 1;
      if (kd === 1) { if (h > .36) continue; k = h < .15 ? 5 : h < .23 ? 3 : 2; H = .7 + .5 * g; } else if (kd === 3) { k = h > .985 ? 4 : 0; H = .42 + .22 * g; wd = .36; } else { k = pt > 1.4 ? (h < .45 ? 3 : 2) : pt > .1 ? (h < .15 ? 3 : h < .6 ? 2 : 1) : h < .55 ? 1 : 2; if (h > .955) k = 4; H = .72 + .5 * g; }
      H *= 1 - .42 * bare + .18 * damp; const tone_ = Math.round((clamp1(dry * 1.15 + worn * .45 - damp * .9) + 1) * 7.5), w = m++ * 8; r[w] = x; r[w + 1] = y - .03; r[w + 2] = z; r[w + 3] = kd === 1 ? .75 : 1; r[w + 4] = k + (g > .5 ? 16 : 0) + rank * Math.min(1, .27 / (this.gh_[k] * H)) * .499; r[w + 5] = wd * (1.05 + .4 * q); r[w + 6] = H; r[w + 7] = (.86 + .30 * q) * (kd === 3 ? .70 : kd === 1 ? .8 : .92) + 4 * tone_;
    }
    return { n: want, m, r };
  }
}
