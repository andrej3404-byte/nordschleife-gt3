// Motion blur from real movement. Every spot of the picture knows how far away it is (1/distance sits in the picture's alpha, see light.js), so
// the movement of road, barriers and trees follows from where the camera was one picture ago. Only things that move by themselves need more:
// rivals bring their own displacement, the player's wheels their rotation. Then, after McGuire et al.: the strongest movement per tile of 20 x 20,
// its neighbourhood, and a gather along it at half resolution that minds what is in front of what.
import * as THREE from 'three';
export const TILE = 20; // in half-resolution pixels: 40 on screen. No streak may reach further than one tile
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, smooth = k => k * k * (3 - 2 * k);

// the part that runs while the picture is halved for the depth of field: it reads the same four spots, so movement costs no extra look-ups
export const VELOCITY = /* glsl */`
uniform mat3 M; uniform vec3 T,obj[8]; uniform vec4 tv,vk,wc[4]; uniform vec2 tv_half; uniform vec3 wa[4]; uniform int wn; uniform float keep;
// n: place on screen -1..1, iz: 1/distance, o: the thing's own displacement. Where was this point one picture ago?
vec2 flow(vec2 n,float iz,vec3 o){ vec3 p=M*vec3(n*tv.xy,-1.)+(T-o)*iz; p.z=min(p.z,-.03); vec2 w=(n-p.xy/(-p.z)/tv.zw)*vk.xy; return w*min(1.,vk.z/max(length(w),1e-4)); }
// lo, hi: lowest and highest alpha of the four spots. Result: streak in pixels, distance, and 0 world or rival, 1 own car (stays sharp), 2 own wheel
vec4 moving(vec2 v,float lo,float hi){ vec2 n=v*2.-1.; if(lo>=.5){ float iz=max(hi-1.,0.)*.015625; return vec4(flow(n,iz,vec3(0.)),1./max(iz,1e-4),0.); }
 float u=-lo; if(u>=128.){ float id=floor(u/4096.),k=(u-id*4096.)*.015625; if(id>.5&&k<8.){ float z=exp2(k); return vec4(flow(n,1./z,obj[int(min(id,7.))]),z,0.); } // a rival
  float iz=hi>=1.?(hi-1.)*.015625:.07; return vec4(flow(n,iz,vec3(0.)),1./max(iz,1e-4),0.); } // the edge of one: goes with what is behind
 if(u<64.) return vec4(0.,0.,5.,1.); float z=max(.5,2.*(u-64.));
 vec3 P=vec3(n*tv.xy,-1.)*z; for(int i=0;i<4;i++){ if(i>=wn) break; vec3 q=P-wc[i].xyz; float h=dot(q,wa[i]); vec3 r=q-wa[i]*h; float L=length(r); if(abs(h)<.155&&L<wc[i].w+.004&&L>.03){ vec3 U=cross(wa[i],r)*vk.w; vec2 w=(U.xy+P.xy/z*U.z)/z/tv.xy*tv_half; return vec4(w*min(1.,vk.z/max(length(w),1e-4)),z,2.); } }
 return keep>.5?vec4(0.,0.,z,1.):vec4(flow(n,1./z,obj[0]),z,0.); }
`;
const TILES = /* glsl */`precision highp sampler2D; uniform sampler2D t; void main(){ ivec2 b=ivec2(gl_FragCoord.xy)*ivec2(ACROSS?${TILE}:1,ACROSS?1:${TILE}),e=textureSize(t,0)-1; vec2 V=vec2(0.); float m=0.,lo=1e3,c=0.;
 for(int i=0;i<${TILE};i++){ vec4 q=texelFetch(t,min(b+(ACROSS?ivec2(i,0):ivec2(0,i)),e),0); float l=length(q.xy); if(ACROSS){ c=max(c,q.w); if(q.w>.5) continue; lo=min(lo,l); } else { c=max(c,q.w); lo=min(lo,q.z); } if(l>m){ m=l; V=q.xy; } } gl_FragColor=vec4(V,lo,c); }`;
const AROUND = /* glsl */`precision highp sampler2D; uniform sampler2D t; void main(){ ivec2 p=ivec2(gl_FragCoord.xy),e=textureSize(t,0)-1; vec2 V=vec2(0.); float m=0.,lo=1e3,c=0.; for(int y=-1;y<2;y++) for(int x=-1;x<2;x++){ vec4 q=texelFetch(t,clamp(p+ivec2(x,y),ivec2(0),e),0); float l=length(q.xy); lo=min(lo,q.z); c=max(c,q.w); if(l>m){ m=l; V=q.xy; } } gl_FragColor=vec4(V,lo,c); }`;
// alpha of the result: 0 nothing moves; 1 + distance step + share for the world; 30 + share where the own car is in front (only the world behind it
// is gathered there); minus share for a wheel. The last pass uses this to put the streaks back without spilling over edges.
// No noise here: without temporal anti-aliasing it stays fixed to the screen, and a world sliding through a fixed pattern looks like hot air. Instead two
// passes with even steps, the second one filling exactly the gaps of the first: 6 and 4 looks do the work of 24.
const ALONG = /* glsl */`precision highp sampler2D; uniform sampler2D c,vel,tile; uniform vec2 px;
// which way the streak runs here: a spot's own way, or that of something faster sweeping over it
vec2 way(vec4 q,vec2 T){ return q.w<1.5&&(q.w>.5||dot(q.xy,q.xy)<.2*dot(T,T))?T:q.xy; }
vec4 around(ivec2 f){ return texelFetch(tile,clamp(f/${TILE},ivec2(0),textureSize(tile,0)-1),0); }
`;
const GATHER = ALONG + /* glsl */`float cone(float s,float l){ return clamp(1.-s/max(l,.01),0.,1.); } float cyl(float s,float l){ return 1.-smoothstep(.95*l,1.05*l+.01,s); }
void main(){ ivec2 f=ivec2(gl_FragCoord.xy); vec4 q=texelFetch(vel,f,0); ivec2 e=textureSize(vel,0)-1;
 if(q.w>1.5){ float L=length(q.xy); if(L<.5){ gl_FragColor=vec4(0.); return; } vec3 S=vec3(0.); float W=0.; for(int i=0;i<N;i++){ ivec2 p=clamp(f+ivec2(round(q.xy*((float(i)+.5)/float(N)*2.-1.))),ivec2(0),e); if(texelFetch(vel,p,0).w<1.5) continue; S+=texelFetch(c,p,0).rgb; W+=1.; } gl_FragColor=W>0.?vec4(S/W,-smoothstep(.5,1.5,L)):vec4(0.); return; }
 vec4 T=around(f); float L=length(T.xy); if(L<.5){ gl_FragColor=vec4(0.); return; }
 vec2 d=way(q,T.xy); float lc=length(q.xy),key=1.+clamp(floor(log2(max(q.z,1.))*1.5),0.,20.); vec3 S=vec3(0.);
 // everything around moves alike and nothing of the own car is near: a plain average along the way, without looking at distances
 if(T.w<.5&&T.z>.7*L){ for(int i=0;i<N;i++) S+=texture2D(c,v+d*((float(i)+.5)/float(N)*2.-1.)*px).rgb; gl_FragColor=vec4(S/float(N),key+.96*smoothstep(.6,1.8,lc)); return; }
 bool fill=q.w>.5; float W=0.,spill=0.; if(!fill){ W=1.; S=texelFetch(c,f,0).rgb; }
 for(int i=0;i<N;i++){ vec2 o=d*((float(i)+.5)/float(N)*2.-1.),u=v+o*px; vec4 r=texelFetch(vel,clamp(f+ivec2(round(o)),ivec2(0),e),0); if(r.w>.5) continue; float a=1.;
  if(!fill){ float s=length(o),ls=length(r.xy),x=.1*min(q.z,r.z)+.2,fg=clamp(1.+(q.z-r.z)/x,0.,1.),bg=clamp(1.+(r.z-q.z)/x,0.,1.),sp=fg*cone(s,ls); a=sp+bg*cone(s,lc)+2.*cyl(s,min(ls,lc)); spill+=sp*(1.-bg); }
  S+=texelFetch(c,clamp(f+ivec2(round(o)),ivec2(0),e),0).rgb*a; W+=a; }
 gl_FragColor=W<=0.?vec4(0.):fill?vec4(S/W,30.+.96*smoothstep(.6,1.8,L)):vec4(S/W,key+.96*max(smoothstep(.6,1.8,lc),clamp(spill*3./float(N),0.,1.))); }`;
// c is now the result of the first pass
const SMOOTH = ALONG + /* glsl */`void main(){ ivec2 f=ivec2(gl_FragCoord.xy); vec4 m=texelFetch(c,f,0); gl_FragColor=m; if(m.a==0.) return; vec4 T=around(f),q=texelFetch(vel,f,0); vec2 d=way(q,T.xy)*2./float(N); if(dot(d,d)<.8) return;
 if(T.w<.5&&T.z>.7*length(T.xy)){ vec3 S=vec3(0.); for(int i=0;i<4;i++) S+=texture2D(c,v+d*(float(i)-1.5)*.25*px).rgb; gl_FragColor.rgb=S*.25; return; }
 // at edges only among spots of the same kind and distance
 vec3 S=m.rgb; float W=1.,k=floor(m.a); ivec2 e=textureSize(c,0)-1; for(int i=0;i<4;i++){ vec4 r=texelFetch(c,clamp(f+ivec2(round(d*(float(i)-1.5)*.4)),ivec2(0),e),0); if(r.a==0.||abs(floor(r.a)-k)>1.5) continue; S+=r.rgb; W+=1.; } gl_FragColor.rgb=S/W; }`;
// for the last pass: the four nearest half-resolution spots, weighted by place and by whether they lie at the same distance
export const PUTBACK = /* glsl */`uniform highp sampler2D mb,mt; uniform float mbk,keep;
vec4 streaks(float a){ vec2 z=vec2(textureSize(mb,0)),g=v*z-.5; vec4 T=texelFetch(mt,clamp(ivec2(v*z)/${TILE},ivec2(0),textureSize(mt,0)-1),0); bool car=a<.5&&a>-128.&&keep>.5; float u=mod(-a,4096.)*.015625; bool mixed=a<=-128.&&(u>8.||a>-4096.); if(car?T.w<1.5:dot(T.xy,T.xy)<.25) return vec4(0.);
 if(T.w<.5&&T.z>1.9&&T.z*T.z>.49*dot(T.xy,T.xy)) return vec4(texture2D(mb,v).rgb,1.); // everything around streaks alike: one look will do
 float d=a>=.5?64./max(a-1.,.004):a>-128.?max(1.,2.*(-a-64.)):exp2(u),key=clamp(floor(log2(max(d,1.))*1.5),0.,20.); ivec2 i=ivec2(floor(g)),e=ivec2(z)-1; vec2 f=g-vec2(i); vec3 S=vec3(0.); float A=0.,W=1e-6;
 for(int n=0;n<4;n++){ ivec2 o=ivec2(n&1,n>>1); vec4 m=texelFetch(mb,clamp(i+o,ivec2(0),e),0); float w=(o.x==1?f.x:1.-f.x)*(o.y==1?f.y:1.-f.y)+.02,s=0.; if(car){ if(m.a>=0.){ W+=w; continue; } s=-m.a; } else if(m.a<0.) continue; else if(m.a>=29.5){ w*=.4; s=(m.a-30.)/.96; } else if(m.a>=1.){ float k=floor(m.a+.004); s=clamp((m.a-k)/.96,0.,1.); if(!mixed) w*=exp2(-min(4.,abs(k-1.-key))*1.3); }
  S+=m.rgb*w*s; A+=w*s; W+=w; } return A>0.?vec4(S/A,min(1.,A/W)):vec4(0.); }
`;

export class Motion {
  constructor(make) {
    // what can be tuned. MaxBlurRadius: longest reach to either side in pixels of a 1080 line picture. SampleCount: looks per spot. SpeedIntensity: overall
    // strength. ExcludePlayerCarMask: keep the own car and cockpit razor-sharp; off, they blur by their own small movement against the camera
    this.MaxBlurRadius = 32; this.SampleCount = 6; this.SpeedIntensity = 1; this.ExcludePlayerCarMask = true;
    const V3 = () => new THREE.Vector3(), V4 = () => new THREE.Vector4(), list = (n, f) => Array.from({ length: n }, f); this.u = { M: { value: new THREE.Matrix3() }, T: { value: V3() }, obj: { value: list(8, V3) }, tv: { value: V4() }, tv_half: { value: new THREE.Vector2() }, vk: { value: V4() }, wc: { value: list(4, V4) }, wa: { value: list(4, V3) }, wn: { value: 0 }, keep: { value: 1 } };
    const tile = a => { const m = make(TILES, { t: { value: null } }); m.defines = { ACROSS: a }; return m; }; this.h = tile('true'); this.v = tile('false'); this.n = make(AROUND, { t: { value: null } }); this.g = make(GATHER, { c: { value: null }, vel: { value: null }, tile: { value: null }, px: { value: new THREE.Vector2() } }); this.g.defines = { N: 6 }; this.f = make(SMOOTH, { c: { value: null }, vel: { value: null }, tile: { value: null }, px: this.g.uniforms.px }); this.f.defines = { N: 6 };
    this.stretch = 1; /* films with fewer pictures a second keep the shutter open longer, as cameras do */ this.prev = null; this.at = V3(); this.R = new Float64Array(9); this.tan = [1, 1]; this.cars = new Map(); this.reach = 0;
  }
  size(w, h, o) { for (const k of ['a', 'b', 'c', 'raw', 'out']) this[k]?.dispose(); const W = Math.ceil(w / TILE), H = Math.ceil(h / TILE), n = { ...o, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }; this.a = new THREE.WebGLRenderTarget(W, h, n); this.b = new THREE.WebGLRenderTarget(W, H, n); this.c = new THREE.WebGLRenderTarget(W, H, n); this.raw = new THREE.WebGLRenderTarget(w, h, o); this.out = new THREE.WebGLRenderTarget(w, h, o); this.w = w; this.hh = h; }
  dispose() { for (const k of ['a', 'b', 'c', 'raw', 'out']) { this[k]?.dispose(); this[k] = null; } }
  // how long the shutter stays open, in seconds: nothing at walking pace, little in slow corners, the full streak on the straights
  shutter(kmh) { return this.SpeedIntensity * (smooth(clamp((kmh - 30) / 190, 0, 1)) + .25 * clamp((kmh - 220) / 80, 0, 1)) / 95 * this.stretch; }
  // once per picture, before it is finished. cam: the camera, dt: seconds since the last picture, car: the player's, others: rivals with their ids,
  // rim(i, out): centre of a wheel in the world, still: a camera on a tripod. lines: height of the picture in pixels
  track(cam, dt, car, others, rim, still, lines) {
    const u = this.u, e = cam.matrixWorld.elements, p = cam.position, ty = Math.tan(cam.fov * Math.PI / 360), tx = ty * cam.aspect; if (dt < .002) { this.fit(lines); return; } // paused: the streaks stay as they were
    const R = [e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10]], Q = this.R, dx = p.x - this.at.x, dy = p.y - this.at.y, dz = p.z - this.at.z, sp = car.speed;
    // after a cut there is no last picture to compare with: then the car's own speed stands in, which gives the classic streaks away from the centre
    const cut = !this.prev || Math.hypot(dx, dy, dz) > sp * dt * 3 + 1.5 || R[6] * Q[6] + R[7] * Q[7] + R[8] * Q[8] < .95, K = cut ? R : Q, D = cut ? still ? [0, 0, 0] : [car.v[0] * dt, car.v[1] * dt, car.v[2] * dt] : [dx, dy, dz], rot = (o, x, y, z) => o.set(K[0] * x + K[1] * y + K[2] * z, K[3] * x + K[4] * y + K[5] * z, K[6] * x + K[7] * y + K[8] * z);
    // turning the head smears everything alike and hides the apex, so only part of it counts
    for (let i = 0; i < 9; i++) N[i] = K[i] + (R[i] - K[i]) * (1 - TURN); for (const i of [0, 3, 6]) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]); N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
    const d = (i, j) => N[i * 3] * R[j * 3] + N[i * 3 + 1] * R[j * 3 + 1] + N[i * 3 + 2] * R[j * 3 + 2]; u.M.value.set(d(0, 0), d(0, 1), d(0, 2), d(1, 0), d(1, 1), d(1, 2), d(2, 0), d(2, 1), d(2, 2)); rot(u.T.value, ...D); u.tv.value.set(tx, ty, cut ? tx : this.tan[0], cut ? ty : this.tan[1]);
    const own = (c, i) => { const q = this.cars.get(c), o = u.obj.value[i], P = c.p; if (!q) { this.cars.set(c, [...P]); rot(o, c.v[0] * dt, c.v[1] * dt, c.v[2] * dt); return; } const x = P[0] - q[0], y = P[1] - q[1], z = P[2] - q[2]; if (cut || Math.hypot(x, y, z) > c.speed * dt * 3 + 1.5) rot(o, c.v[0] * dt, c.v[1] * dt, c.v[2] * dt); else rot(o, x, y, z); q[0] = P[0]; q[1] = P[1]; q[2] = P[2]; }; if (this.cars.size > 24) this.cars.clear(); own(car, 0); for (const c of others) own(c, c.id + 1);
    const kmh = Math.abs(car.vx) * 3.6, open = this.open = this.shutter(Math.max(kmh, sp * 3.6 * .9)); this.rate = open / dt; u.keep.value = this.ExcludePlayerCarMask ? 1 : 0;
    // the wheels: where they are in front of the camera and how far they turn while the shutter is open
    let n = 0; const turn = Math.min(.5, Math.abs(car.vx) / .345 * Math.max(open, kmh > 15 ? .0035 * Math.min(1, this.SpeedIntensity) : 0)) * .5 * Math.sign(car.vx); if (rim) for (let i = 0; i < 4; i++) { const w = rim(i, V), x = w.x - p.x, y = w.y - p.y, z = w.z - p.z, c = u.wc.value[n], r = car.wheels[i].r; c.set(R[0] * x + R[1] * y + R[2] * z, R[3] * x + R[4] * y + R[5] * z, R[6] * x + R[7] * y + R[8] * z, r); if (c.z > -.5 || r / -c.z / ty * lines * .25 < 4) continue; const C = car.R, s = car.wheels[i].steer, a = Math.cos(s), b = -Math.sin(s), ax = C[0] * a + C[2] * b, ay = C[3] * a + C[5] * b, az = C[6] * a + C[8] * b; u.wa.value[n].set(R[0] * ax + R[1] * ay + R[2] * az, R[3] * ax + R[4] * ay + R[5] * az, R[6] * ax + R[7] * ay + R[8] * az); n++; } u.wn.value = n; u.vk.value.w = turn; this.spin = n && Math.abs(turn) > .01;
    this.prev = true; this.at.copy(p); for (let i = 0; i < 9; i++) Q[i] = R[i]; this.tan[0] = tx; this.tan[1] = ty; this.fit(lines);
  }
  fit(lines) { const u = this.u; if (!this.out) return; u.tv_half.value.set(this.w * .5, this.hh * .5); this.reach = Math.min(TILE, this.MaxBlurRadius * lines / 1080 * .5); u.vk.value.x = this.w * .25 * (this.rate || 0); u.vk.value.y = this.hh * .25 * (this.rate || 0); u.vk.value.z = this.reach; this.on = this.reach >= .6 && ((this.open || 0) > 2e-5 || this.spin); }
  // vel: movement at half resolution, col: the half picture, already out of focus where it should be
  run(pass, vel, col) { if (this.g.defines.N !== this.SampleCount) for (const m of [this.g, this.f]) { m.defines.N = this.SampleCount; m.needsUpdate = true; } this.h.uniforms.t.value = vel; pass(this.h, this.a); this.v.uniforms.t.value = this.a.texture; pass(this.v, this.b); this.n.uniforms.t.value = this.b.texture; pass(this.n, this.c); const g = this.g.uniforms; g.c.value = col; g.vel.value = vel; g.tile.value = this.c.texture; g.px.value.set(1 / this.w, 1 / this.hh); pass(this.g, this.raw); const f = this.f.uniforms; f.c.value = this.raw.texture; f.vel.value = vel; f.tile.value = this.c.texture; pass(this.f, this.out); }
}
const V = new THREE.Vector3(), N = new Float64Array(9), TURN = .5;
