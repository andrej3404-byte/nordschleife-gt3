// HDR frame -> screen: depth of field, motion blur (see motion.js), bloom, exposure, film curve, sharpening.
import * as THREE from 'three';
import { Motion, VELOCITY, PUTBACK } from './motion.js';
const VS = 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }';
// The picture's alpha says how far away a spot is: 1 + 64/distance for the world, -(64 + distance/2) for your own car and -(4096 who + 64 log2 distance) for
// rivals, so far apart that the mixed spots along an edge cannot be taken for another car. That way the depth never has to be stored for all samples and read back, which is what costs most on a tile-based chip. lz: sharp from, sharp to, widest blur behind, in front.
const LENS = `uniform vec4 lz; float inv(float a){ return max(a-1.,0.)*.015625; }
float coc(float a){ if(a>=.99){ float i=inv(a); return i*lz.y<1.?lz.z*(1.-lz.y*i):lz.w>0.&&i*lz.x>1.?-min(lz.w,lz.w*(lz.x*i-1.)*.8):0.; } if(a>-64.||lz.w<=0.) return 0.; float d=a>-128.?2.*(-a-64.):exp2(mod(-a,4096.)*.015625); return d>.3&&d<lz.x?-min(lz.w,lz.w*(lz.x/d-1.)*.8):0.; }
`;
export class Post {
  constructor(r, Q) {
    this.r = r; this.Q = Q; this.scale = 1; this.uv = [1, 1]; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.S = new THREE.Scene(); this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.q.frustumCulled = false; this.S.add(this.q); const m = (f, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'precision highp float; varying vec2 v; ' + f, uniforms: u, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
    this.down = m('uniform sampler2D t; uniform vec2 px,uvs; uniform float k; void main(){ vec3 c=vec3(0.); float m=0.; for(int i=0;i<4;i++){ vec2 o=vec2(i&1,i>>1)*2.-1.; vec4 q=texture2D(t,min((v+o*px)*uvs,uvs-px)); vec3 a=clamp(q.rgb,0.,12.); m+=clamp(q.a,0.,1.); if(k>0.){ float l=max(a.r,max(a.g,a.b)); a*=max(0.,l-k)/(l+.6); } c+=a; } gl_FragColor=vec4(c*.25,clamp(m*.25,0.,1.)); }', { t: { value: null }, px: { value: new THREE.Vector2() }, uvs: { value: new THREE.Vector2(1, 1) }, k: { value: 0 } });
    this.blur = m('uniform sampler2D t; uniform vec2 d; void main(){ vec4 c=texture2D(t,v)*.227; c+=(texture2D(t,v+d*1.385)+texture2D(t,v-d*1.385))*.3162; c+=(texture2D(t,v+d*3.23)+texture2D(t,v-d*3.23))*.0703; gl_FragColor=c; }', { t: { value: null }, d: { value: new THREE.Vector2() } });
    this.lens = new THREE.Vector4(3, 80, 0, 0);
    this.motion = new Motion(m); const lz = { value: this.lens };
    // the picture halved, with how blurred each spot is; and into a second target, from the same four looks, how it moves
    this.half = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: VS, uniforms: { ...this.motion.u, lz, t: { value: null }, px: { value: new THREE.Vector2() }, uvs: { value: new THREE.Vector2(1, 1) } }, fragmentShader: `precision highp float; precision highp sampler2D; varying vec2 v; layout(location=0) out highp vec4 o0;
#ifdef MOVING
layout(location=1) out highp vec4 o1;
${VELOCITY}
#endif
${LENS} uniform sampler2D t; uniform vec2 px,uvs; void main(){ vec3 c=vec3(0.); float z=1e9,lo=1e9,hi=-1e9; for(int i=0;i<4;i++){ vec2 o=vec2(i&1,i>>1)-.5; vec4 q=texture(t,min((v+o*px*2.)*uvs,uvs-px)); c+=clamp(q.rgb,0.,14.); z=min(z,coc(q.a)); lo=min(lo,q.a); hi=max(hi,q.a); } o0=vec4(c*.25,z);
#ifdef MOVING
 o1=moving(v,lo,hi);
#endif
}` });
    // a round aperture: 28 looks spread evenly over the disc. What is behind never spills over what is sharp; what is in front does.
    this.bokeh = m('uniform sampler2D t; uniform vec2 px; uniform float rm,cnt,nm; uniform vec3 at[28]; void main(){ vec4 c=texture2D(t,v); vec3 F=c.rgb,n=vec3(0.); float cf=max(c.a,0.),fw=1.,nw=0.,mx=.6,mm=max(0.,-c.a); if(c.a<0.){ n=c.rgb; nw=1.; mx=max(mx,-c.a); } float far=max(cf,nm)+1.; for(int i=0;i<28;i++){ float r=at[i].z; if(float(i)>=cnt||r>=far) break; vec4 s=texture2D(t,v+at[i].xy); float wf=clamp(min(s.a,cf)-r+1.,0.,1.),wn=clamp(-s.a-r+1.,0.,1.); F+=s.rgb*wf; fw+=wf; n+=s.rgb*wn; nw+=wn; mm=max(mm,-s.a*step(.01,wn)); } mx=max(mx,mm); F/=fw; float na=clamp(nw/((cnt+1.)*min(1.,(mx+.5)*(mx+.5)/(rm*rm)))*1.15,0.,1.)*smoothstep(.15,1.4,mm); gl_FragColor=vec4(nw>0.?mix(F,n/nw,na):F,na); }', { t: { value: null }, px: { value: new THREE.Vector2() }, rm: { value: 3 }, cnt: { value: 28 }, nm: { value: 9 }, at: { value: Array.from({ length: 28 }, () => new THREE.Vector3()) } }); // the places to look at are worked out once, from the inside out: beyond the widest blur that can reach a pixel nothing counts any more
    this.fin = m(LENS + `uniform vec3 dustC; uniform vec4 heat,glare; uniform vec3 sunE; uniform vec2 tanv; uniform sampler2D dirt; uniform highp sampler2D drops; uniform sampler2D dof; uniform vec4 grade; uniform vec3 look; uniform sampler2D t,b1,b2,air; uniform float airK; uniform vec4 drop,wipe; uniform vec3 wip2; uniform vec2 uvs,px; uniform float exp_,time,fade,sat,asp,fl; 
#ifdef BLUR
${PUTBACK}
#endif
float h(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
vec3 film(vec3 x){ x*=exp_; const mat3 A=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777); const mat3 B=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); x=A*x; x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081); return clamp(B*x,0.,1.); }
// one layer of beads: xy = lens offset, z = amount. Place, size and age of every bead come from a small sheet (see cells), one texel a bead
vec3 beads(vec2 u,ivec2 o,float am){ vec2 g=floor(u),f=fract(u)-.5; ivec2 c=ivec2(g)+o; vec4 k=texelFetch(drops,c,0); if(k.z<.004) return vec3(0.); vec2 d=(f-k.xy)*vec2(1.,k.w); float r=length(d); if(r>=k.z||texelFetch(drops,c+ivec2(0,110),0).x>am) return vec3(0.); float m=smoothstep(k.z,k.z*.55,r); return vec3(d/max(k.z,.01)*m,m); }
void main(){ vec2 p=v*uvs; vec4 c0=texture2D(t,p);
 // hot air over the tarmac: what is far away and near the horizon trembles a little
 if(heat.x>0.&&c0.a>=1.){ float b=(v.y-heat.y)*11.,k=heat.x*exp(-b*b)*smoothstep(.28,.85,1.-lz.y*inv(c0.a)); if(k>.02){ vec2 o=vec2(sin(v.y*330.+time*10.053+v.x*9.)+.6*sin(v.y*610.-time*14.451+v.x*31.),.7*sin(v.y*270.+time*12.566+v.x*47.))*k*px*heat.w; vec4 z=texture2D(t,p+o); if(z.a>=1.&&inv(z.a)*lz.y<1.) c0=z; } }
 vec3 c=c0.rgb; float wetg=0.;
 if(drop.x>.01&&(c0.a>.5||drop.w>.5)){ vec2 q=(v-.5)*vec2(asp,1.); float am=drop.x; vec2 w=q-wipe.xy; float r=length(w),an=atan(w.x,w.y); if(r<wip2.x&&r>.05&&an>wipe.z&&an<wipe.w){ float ph=(an-wipe.z)/(wipe.w-wipe.z); float a1=mod(time*0.+wip2.y-ph,2.),a2=mod(wip2.y+ph,2.); float since=min(a1,a2)*wip2.z; am*=smoothstep(.02,1.5,since); }
  vec3 d=beads(q*15.,ivec2(18,9),am*.85)+beads(q*27.+4.3,ivec2(27,30),am*.8)*.75+beads(q*48.+9.1,ivec2(45,65),am*.9)*.5; vec2 s=clamp(v-d.xy*.055,vec2(.002),vec2(.998)); vec4 z=texture2D(t,s*uvs); if(z.a>.5||drop.w>.5) c=mix(c,z.rgb*(1.02+.25*d.y),min(1.,d.z*1.2)); wetg=d.z; }
 // no point in sharpening or streaking what the lens, further down, replaces altogether
 #ifdef DOF
 float dk=wetg>0.?0.:smoothstep(.2,1.25,coc(c0.a));
 #else
 float dk=0.;
 #endif
 vec4 mv=vec4(0.);
 #ifdef BLUR
 if(mbk>.5&&wetg<.5) mv=streaks(c0.a);
 #endif
 #ifdef SHARP
 if(dk<.985&&mv.a<.8){ vec3 n=texture2D(t,p+vec2(0.,px.y)).rgb,s=texture2D(t,p-vec2(0.,px.y)).rgb,e=texture2D(t,p+vec2(px.x,0.)).rgb,w=texture2D(t,p-vec2(px.x,0.)).rgb; vec3 mn=min(c,min(min(n,s),min(e,w))),mx=max(c,max(max(n,s),max(e,w))); c=clamp(c+(c-(n+s+e+w)*.25)*.42*look.x,mn,mx); }
 #endif
#ifdef DOF
 if(mv.a<.995||wetg>0.){ vec4 d=texture2D(dof,v); float k=max(smoothstep(.2,1.25,coc(c0.a)),1.-(1.-d.a)*(1.-d.a)); c=mix(c,d.rgb,k*(1.-min(1.,wetg*1.5))); }
#endif
#ifdef BLUR
 c=mix(c,mv.rgb,mv.a*(1.-min(1.,wetg*2.)));
#endif
 // the sun on the windscreen: dust and wiper haze light up towards it
 if(glare.x>0.&&c0.a>.5){ float mu=max(0.,dot(normalize(vec3((v*2.-1.)*tanv,-1.)),glare.yzw)),m2=mu*mu,m8=m2*m2*m2*m2,g=texture2D(dirt,v*vec2(asp,1.)*1.35).a; c+=sunE*glare.x*(.10*m2+.55*m8+1.5*m8*m8*m8)*(.30+1.5*g*g); }
 if(airK>0.){ vec4 a=texture2D(air,v); c+=a.rgb*clamp(c0.a,0.,1.)+a.a*dustC; }
 c+=(texture2D(b1,v).rgb*.055+texture2D(b2,v).rgb*.075)*look.y; c=film(c); float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,sat); c=pow(c,vec3(.98,1.,1.025)); vec2 g=(v-.5)*vec2(asp,1.)*.9; c*=max(0.,1.-dot(g,g)*.30*grade.x); c*=vec3(1.+.10*grade.w,1.,1.-.13*grade.w); c=pow(max(c,0.),vec3(1./2.2)); c=(c-.45)*grade.z+.45; c+=(h(gl_FragCoord.xy+time*61.)-.5)*.014*grade.y; gl_FragColor=vec4(c*fade+fl,1.); }`, { heat: { value: new THREE.Vector4() }, glare: { value: new THREE.Vector4() }, sunE: { value: new THREE.Vector3() }, tanv: { value: new THREE.Vector2() }, dirt: { value: null }, dustC: { value: new THREE.Vector3() }, drops: { value: null }, dof: { value: null }, grade: { value: new THREE.Vector4(1, 1, 1, 0) }, look: { value: new THREE.Vector3(1, 1, 1) }, air: { value: null }, airK: { value: 0 }, t: { value: null }, b1: { value: null }, b2: { value: null }, uvs: { value: new THREE.Vector2(1, 1) }, px: { value: new THREE.Vector2() }, lz, mb: { value: null }, mt: { value: null }, mbk: { value: 0 }, keep: this.motion.u.keep, exp_: { value: 1 }, time: { value: 0 }, fade: { value: 1 }, sat: { value: 1.08 }, asp: { value: 1.4 }, fl: { value: 0 }, drop: { value: new THREE.Vector4() }, wipe: { value: new THREE.Vector4(0, -.3, -1, 1) }, wip2: { value: new THREE.Vector3(.6, 0, 1) } });
    // The look is finished at the picture's own size, then enlarged to the screen with a cubic filter, which keeps edges crisper than plain
    // stretching. Film grain comes last, or it would be enlarged too.
    this.grow = m(`uniform sampler2D t; uniform vec2 size,part; uniform float time,grain;
void main(){ vec2 p=v*part*size-.5,i=floor(p),f=p-i,a=f*(-.5+f*(1.-.5*f)),d=f*f*(-.5+.5*f),b=1.-a-d,w2=f*(.5+f*(2.-1.5*f)),lo=vec2(.5)/size,hi=part-lo; vec2 q=clamp((i+.5+w2/b)/size,lo,hi),q0=clamp((i-.5)/size,lo,hi),q3=clamp((i+2.5)/size,lo,hi);
 vec3 m=texture2D(t,q).rgb; float wm=b.x*b.y; vec4 c=vec4(m,1.)*wm; c+=vec4(texture2D(t,vec2(q.x,q0.y)).rgb,1.)*b.x*a.y; c+=vec4(texture2D(t,vec2(q0.x,q.y)).rgb,1.)*a.x*b.y; c+=vec4(texture2D(t,vec2(q3.x,q.y)).rgb,1.)*d.x*b.y; c+=vec4(texture2D(t,vec2(q.x,q3.y)).rgb,1.)*b.x*d.y;
 gl_FragColor=vec4(c.rgb/c.a+(fract(52.9829189*fract(dot(gl_FragCoord.xy+time*61.,vec2(.06711056,.00583715))))-.5)*.014*grain,1.); }`, { t: { value: null }, size: { value: new THREE.Vector2(1, 1) }, part: { value: new THREE.Vector2(1, 1) }, time: { value: 0 }, grain: { value: 1 } });
    // the raindrops' own numbers: three layers of cells below one another; the upper half of the sheet holds how easily each drop appears
    this.cells = m(`uniform float time,run; vec3 hh3(vec2 p){ vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973)); q+=dot(q,q.yxz+33.33); return fract((q.xxy+q.yzz)*q.zyx); }
void main(){ ivec2 p=ivec2(gl_FragCoord.xy); bool up=p.y>=110; if(up) p.y-=110; ivec2 o=p.y<20?ivec2(18,9):p.y<50?ivec2(27,30):ivec2(45,65); float t=p.y<20?time:p.y<50?time*1.3+3.:time*.7+7.,rn=p.y<20?run:p.y<50?run*.7:0.; vec3 h=hh3(vec2(p-o)); if(up){ gl_FragColor=vec4(h.x); return; }
 float life=fract(t*(.05+.09*h.z)+h.x*7.); vec2 c=(h.xy-.5)*.62; c.y+=rn*life*life*.5; gl_FragColor=vec4(c,(.10+.26*h.z*h.z)*smoothstep(0.,.08,life)*smoothstep(1.,.75,life),1.-rn*.35*life); }`, { time: { value: 0 }, run: { value: 0 } });
    this.dt = new THREE.WebGLRenderTarget(112, 220, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.fin.uniforms.drops.value = this.dt.texture;
    // Light in the air, at a quarter of the resolution. Two parts: beams between the trees, found by walking along each line of sight
    // and asking the baked sunlight map whether that spot of air is lit; and rays fanning out from the bright sky around the sun.
    // In the cockpit a third part: the air in the cabin itself, lit by the sky through the windows and cut into shafts by roof, cage and arms.
    this.air = m(`precision highp sampler2DShadow; precision highp sampler3D; uniform sampler2DShadow cab; uniform sampler3D g1; uniform mat4 cabM,toCar; uniform vec4 ck; uniform vec3 glo,gsz; uniform sampler2D t,shd; uniform mat4 inv; uniform vec3 cam,sun,col; uniform vec4 cp,ct,k; uniform vec3 cl; uniform vec3 sp;
float h(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
void main(){ float world=texture2D(t,v).a; if(world<.02&&ck.x<=0.){ gl_FragColor=vec4(0.); return; } vec4 q=inv*vec4(v*2.-1.,1.,1.); vec3 d=normalize(q.xyz/q.w-cam); float mu=dot(d,sun),j=h(gl_FragCoord.xy); float g=.62,ph=(1.-g*g)/pow(1.+g*g-2.*g*mu,1.5)*.16;
 float dust=0.; if(ck.x>0.){ vec3 o=((toCar*vec4(cam,1.)).xyz-glo)/gsz,e=(mat3(toCar)*d)/gsz; for(int i=0;i<12;i++){ float a=.08+1.2*(float(i)+j)/12.; vec3 u=o+e*a; if(any(lessThan(u,vec3(0.)))||any(greaterThan(u,vec3(1.)))) break; vec4 c=textureLod(g1,u,0.); float s=c.w*c.w*ck.x; if(ck.y>0.){ vec3 q=(cabM*vec4(cam+d*a,1.)).xyz*.5+.5; s+=texture(cab,vec3(q.xy,q.z-.0008))*ck.y*(.35+ph); } dust+=s*c.y; } dust/=12.; if(world<.02||k.w<=0.){ gl_FragColor=vec4(0.,0.,0.,dust); return; } } float far=48.; if(d.y<-.004) far=min(far,(cam.y-cp.y)/-d.y);
 float lit=0.; for(int i=0;i<10;i++){ float a=(float(i)+j)/10.; vec3 p=cam+d*far*a*a; vec2 w=p.xz-sun.xz/sun.y*max(0.,p.y-cp.y)-cp.xz; float x=dot(w,ct.xy); vec2 u=vec2((ct.z+x-cl.x)/cl.y,clamp((ct.w+dot(w,vec2(-ct.y,ct.x))-.5*cl.z*x*x+24.)*4.,.5,191.)/256.); lit+=textureLod(shd,u,1.5).r*a; }
 lit*=.2; float beams=lit*(1.45-lit)*far/48.*k.x*ph; float rays=0.; if(k.y>0.){ vec2 e=sp.xy-v; float L=length(e); e*=min(1.,.75/max(L,.001))/14.; vec2 u=v+e*j; float w=1.; for(int i=0;i<14;i++){ vec4 z=texture2D(t,clamp(u,vec2(.004),vec2(.996))); rays+=clamp(dot(z.rgb,vec3(.3,.5,.2))-.95,0.,2.5)*z.a*w; w*=.92; u+=e; } rays*=k.y*smoothstep(-.1,.9,mu)*.07; }
 gl_FragColor=vec4(col*(beams+rays)*world,dust); }`, { cab: { value: null }, g1: { value: null }, cabM: { value: new THREE.Matrix4() }, toCar: { value: new THREE.Matrix4() }, ck: { value: new THREE.Vector4() }, glo: { value: new THREE.Vector3() }, gsz: { value: new THREE.Vector3(1, 1, 1) }, t: { value: null }, shd: { value: null }, inv: { value: new THREE.Matrix4() }, cam: { value: new THREE.Vector3() }, sun: { value: new THREE.Vector3() }, col: { value: new THREE.Color() }, cp: { value: new THREE.Vector4() }, ct: { value: new THREE.Vector4() }, cl: { value: new THREE.Vector3() }, k: { value: new THREE.Vector4() }, sp: { value: new THREE.Vector3() } }); this.airOn = false;
    this.tune();
  }
  // settings that only change numbers, and which parts of the last pass are needed at all
  get wants() { return (this.Q.dof > 0 ? 1 : 0) | (this.Q.blur && this.Q.mb > 0 ? 2 : 0); } // which extra pictures the settings call for
  tune() { const Q = this.Q, F = this.fin.uniforms, K = this.motion; K.SpeedIntensity = Q.mb; K.MaxBlurRadius = Q.mbR; K.SampleCount = Q.mbN; K.ExcludePlayerCarMask = !!Q.mbCar; const d = (Q.blur && Q.mb > 0 ? 'b' : '') + (Q.sharp > 0 ? 's' : '') + (Q.dof > 0 ? 'd' : ''); F.grade.value.set(Q.vig, Q.grain, Q.con, Q.warm); F.look.value.set(Q.sharp, Q.bloom, 1); F.sat.value = 1.08 * Q.sat; if (d === this.has) return; this.has = d; this.fin.defines = { ...(d.includes('b') ? { BLUR: 1 } : {}), ...(d.includes('s') ? { SHARP: 1 } : {}), ...(d.includes('d') ? { DOF: 1 } : {}) }; this.fin.needsUpdate = true; }
  // w, h: the picture. bw, bh: the biggest it may get; the glow keeps that size, so it looks the same at every resolution
  size(w, h, bw = w, bh = h) {
    this.lit_ = false; this.w = w; this.h = h; const glow = this.gw !== bw || this.gh !== bh; this.gw = bw; this.gh = bh; for (const k of ['rt', 'v', 'h1', 'h2', 'ld', ...(glow ? ['a', 'b', 'c', 'd'] : [])]) this[k]?.dispose(); this.old?.dispose(); this.old = this.s; /* the last picture is still needed once, for the reflections on a wet road */ const deep = (this.has_ = this.wants) > 0, moves = !!(this.has_ & 2); this.deep = this.Q.dof > 0; const o = { type: THREE.HalfFloatType, depthBuffer: false }; this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.Q.msaa, depthBuffer: true, resolveDepthBuffer: false }); const b = (k, w_ = w, h_ = h) => new THREE.WebGLRenderTarget(Math.max(4, w_ / k | 0), Math.max(4, h_ / k | 0), o); this.s = b(4); this.v = b(4); this.v2?.dispose(); this.v2 = b(4); if (deep) { const W = Math.max(4, w / 2 | 0), H = Math.max(4, h / 2 | 0); this.h1 = new THREE.WebGLRenderTarget(W, H, { ...o, count: moves ? 2 : 1 }); this.h2 = this.deep ? b(2) : null; if (moves) { const q = this.h1.textures[1]; q.minFilter = q.magFilter = THREE.NearestFilter; this.motion.size(W, H, o); } else this.motion.dispose(); if (!!this.half.defines?.MOVING !== moves) { this.half.defines = moves ? { MOVING: 1 } : {}; this.half.needsUpdate = true; } } else { this.h1 = this.h2 = null; this.motion.dispose(); } this.ld = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false }); this.grow.uniforms.size.value.set(w, h); if (glow) { this.a = b(4, bw, bh); this.b = b(4, bw, bh); this.c = b(12, bw, bh); this.d = b(12, bw, bh); } this.fin.uniforms.asp.value = w / h;
  }
  begin() { const s = this.scale, w = Math.round(this.w * s), h = Math.round(this.h * s); this.rw = w; this.rh = h; this.rt.viewport.set(0, 0, w, h); this.rt.scissor.set(0, 0, w, h); this.rt.scissorTest = s < 1; this.uv[0] = w / this.w; this.uv[1] = h / this.h; this.r.setRenderTarget(this.rt); this.r.setClearColor(0, 1); this.r.clear(true, true, false); this.r.setClearColor(0, 1); this.ms = this.rt.samples; this.rt.samples = 0; } // hides the target's samples from three.js, which would otherwise average them after every render() call
  // average the samples once, only the part of the picture in use, and tell the GPU not to save the rest
  resolve() {
    const rt = this.rt, r = this.r, gl = r.getContext(), p = r.properties.get(rt), st = r.state; rt.samples = this.ms; if (!this.ms || !p.__webglMultisampledFramebuffer) return; gl.invalidateFramebuffer(gl.DRAW_FRAMEBUFFER, this.dz || (this.dz = [gl.DEPTH_ATTACHMENT]));
    st.bindFramebuffer(gl.READ_FRAMEBUFFER, p.__webglMultisampledFramebuffer); st.bindFramebuffer(gl.DRAW_FRAMEBUFFER, p.__webglFramebuffer); gl.blitFramebuffer(0, 0, this.rw, this.rh, 0, 0, this.rw, this.rh, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, this.cz || (this.cz = [gl.COLOR_ATTACHMENT0])); st.bindFramebuffer(gl.READ_FRAMEBUFFER, null); st.bindFramebuffer(gl.DRAW_FRAMEBUFFER, p.__webglMultisampledFramebuffer);
  }
  get last() { return (this.old || this.s).texture; }
  pass(m, to) { this.q.material = m; this.r.setRenderTarget(to); this.r.render(this.S, this.cam); }
  end() {
    this.resolve(); if (this.old) { this.old.dispose(); this.old = null; }
    const D = this.down.uniforms, B = this.blur.uniforms, F = this.fin.uniforms; const go = (src, a, b, k, uv, w, h) => { D.t.value = src.texture; D.k.value = k; D.uvs.value.set(...uv); D.px.value.set(1 / w, 1 / h); this.pass(this.down, a); for (let i = 0; i < 2; i++) { B.t.value = a.texture; B.d.value.set((1 + i) / a.width, 0); this.pass(this.blur, b); B.t.value = b.texture; B.d.value.set(0, (1 + i) / a.height); this.pass(this.blur, a); } };
    D.t.value = this.rt.texture; D.k.value = 0; D.uvs.value.set(...this.uv); D.px.value.set(1 / this.w, 1 / this.h); this.pass(this.down, this.s); /* glow and light shafts are so soft that every second frame is enough; films get them every time */ const soft = this.exact || (this.odd_ = !this.odd_) || !this.lit_; this.lit_ = true; if (soft) { go(this.s, this.a, this.b, 1.15, [1, 1], this.s.width * 2, this.s.height * 2); go(this.a, this.c, this.d, 0, [1, 1], this.a.width, this.a.height); } F.airK.value = 0; if (this.airOn && !soft) F.airK.value = 1; else if (this.airOn) { const a = this.air.uniforms; a.t.value = this.s.texture; this.pass(this.air, this.v); B.t.value = this.v.texture; B.d.value.set(1 / this.v.width, 0); this.pass(this.blur, this.v2); B.t.value = this.v2.texture; B.d.value.set(0, 1 / this.v.height); this.pass(this.blur, this.v); F.air.value = this.v.texture; F.airK.value = 1; } if (this.h1) { const f = this.lens, H = this.half.uniforms, K = this.bokeh.uniforms; H.t.value = this.rt.texture; H.uvs.value.set(...this.uv); H.px.value.set(1 / this.w, 1 / this.h); this.pass(this.half, this.h1); if (this.h2) { K.t.value = this.h1.texture; K.px.value.set(1 / this.h1.width, 1 / this.h1.height); K.rm.value = Math.max(1, f.z, f.w); K.cnt.value = Math.max(5, Math.min(28, Math.round(K.rm.value ** 2 * 2.4))); K.nm.value = Math.max(0, f.w) + .1; { const n = K.cnt.value, R = K.rm.value, x = K.px.value.x, y = K.px.value.y, q = this.spots || (this.spots = {}); if (q.n !== n || q.R !== R || q.x !== x || q.y !== y) { Object.assign(q, { n, R, x, y }); for (let i = 0; i < n; i++) { const r = Math.sqrt((i + .7) / n) * R, w = i * 2.39996; K.at.value[i].set(Math.cos(w) * r * x, Math.sin(w) * r * y, r); } } } this.pass(this.bokeh, this.h2); F.dof.value = this.h2.texture; } const mo = this.motion, go_ = !!(this.has_ & 2) && this.Q.blur && this.Q.mb > 0 && mo.on; F.mbk.value = go_ ? 1 : 0; if (go_) { mo.run(this.go ||= (m, t) => this.pass(m, t), this.h1.textures[1], (this.h2 || this.h1).texture); F.mb.value = mo.out.texture; F.mt.value = mo.c.texture; } } F.t.value = this.rt.texture; F.b1.value = this.a.texture; F.b2.value = this.c.texture; F.uvs.value.set(...this.uv); F.px.value.set(1 / this.w, 1 / this.h); if (F.drop.value.x > .01) { this.cells.uniforms.time.value = F.time.value; this.cells.uniforms.run.value = -F.drop.value.y; this.pass(this.cells, this.dt); } const cv = this.r.domElement, G = this.grow.uniforms, g = F.grade.value, grain = g.y; if (this.rw >= cv.width - 1) { this.pass(this.fin, null); return; }
    g.y = 0; this.ld.viewport.set(0, 0, this.rw, this.rh); this.ld.scissor.set(0, 0, this.rw, this.rh); this.ld.scissorTest = true; this.pass(this.fin, this.ld); g.y = grain; G.t.value = this.ld.texture; G.part.value.set(this.uv[0], this.uv[1]); G.time.value = F.time.value; G.grain.value = grain; this.pass(this.grow, null);
  }
}
