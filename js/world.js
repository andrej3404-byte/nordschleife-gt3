// The circuit and everything around it: streamed tiles, far view, terrain, forest, sky.
import * as THREE from 'three';
import { SUN, U, NT, LIGHT, KEEP, LEAF } from './light.js';
import { Flora } from './flora.js';
import { frames } from './signs.js';
import { b64, block, blocks } from './unpack.js';
import { json, tilePack, shadePack, scenery, texture, fetchBuf } from './assets.js';

export { SUN, U, NT };
// Which ground grows where: shares of worn, dry and damp ground at a spot, the rest is lush. e: metres from the tarmac, u: metres from
// the rail, sh: how shady. Worn by wheels and mowers along the kerbs and posts, full further out, damp under trees.
// The shader and the tufts (flora.js) use the same numbers, so what grows always matches the soil below it.
const MS = 256; let patch; // one texel a metre: r patchiness, g wide dry or damp areas; b and a: fine wobble for the borders of the patches
function patches() {
  if (patch) return patch; let sd = 20832; const rnd = () => { sd = sd + 0x6D2B79F5 | 0; let t = Math.imul(sd ^ sd >>> 15, 1 | sd); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const lay = n => { const g = Float32Array.from({ length: n * n }, rnd), k = n / MS, S = f => f * f * (3 - 2 * f), o = new Float32Array(MS * MS); for (let y = 0; y < MS; y++) for (let x = 0; x < MS; x++) { const a = x * k, b = y * k, i = a | 0, j = b | 0, u = S(a - i), v = S(b - j), I = (i + 1) % n, J = (j + 1) % n; o[y * MS + x] = (g[j * n + i] * (1 - u) + g[j * n + I] * u) * (1 - v) + (g[J * n + i] * (1 - u) + g[J * n + I] * u) * v; } return o; };
  const a = lay(20), b = lay(64), c = lay(9), d = lay(28), e = lay(64), f = lay(64), o = new Uint8Array(MS * MS * 4), t = v => Math.max(0, Math.min(255, (.5 + (v - .5) * 1.35) * 255)); for (let i = 0; i < MS * MS; i++) { o[i * 4] = t(a[i] * .6 + b[i] * .4); o[i * 4 + 1] = t(c[i] * .7 + d[i] * .3); o[i * 4 + 2] = e[i] * 255; o[i * 4 + 3] = f[i] * 255; }
  patch = new THREE.DataTexture(o, MS, MS, THREE.RGBAFormat); patch.wrapS = patch.wrapT = THREE.RepeatWrapping; patch.magFilter = patch.minFilter = THREE.LinearFilter; patch.needsUpdate = true; return patch;
}
export function turf(x, z, e, u, sh) {
  const o = patches().image.data, X = x - .5, Z = z - .5, i = Math.floor(X), j = Math.floor(Z), f = X - i, g = Z - j, M = MS - 1, A = ((j & M) * MS + (i & M)) * 4, B = ((j & M) * MS + (i + 1 & M)) * 4, C = ((j + 1 & M) * MS + (i & M)) * 4, D = ((j + 1 & M) * MS + (i + 1 & M)) * 4, at = k => ((o[A + k] * (1 - f) + o[B + k] * f) * (1 - g) + (o[C + k] * (1 - f) + o[D + k] * f) * g) / 255;
  const c = v => v < 0 ? 0 : v > 1 ? 1 : v, st = (a, b, v) => { v = c((v - a) / (b - a)); return v * v * (3 - 2 * v); }, n = at(0), q = at(1), a = c(1 - Math.max(e, 0) * .25), b = c(1 - Math.abs(u) * .42);
  const worn = Math.min(.95, c((.85 * a * a * a + .55 * b * b * b) * (.30 + 1.4 * n) + .42 * st(.72, .90, n))), dry = worn * st(.40, .66, q) * (1 - sh) * .8; return [worn - dry, dry, (1 - worn) * Math.min(.85, c(sh * .8 + .6 * st(.62, .84, q)))];
}
const TURF = `uniform sampler2D uPatch; vec3 turf(vec2 p,float e,float u,float sh){ vec2 m=textureLod(uPatch,p/256.,0.).rg; float a=clamp(1.-max(e,0.)*.25,0.,1.),b=clamp(1.-abs(u)*.42,0.,1.),worn=min(.95,clamp((.85*a*a*a+.55*b*b*b)*(.30+1.4*m.r)+.42*smoothstep(.72,.90,m.r),0.,1.)),dry=worn*smoothstep(.40,.66,m.g)*(1.-sh)*.8; return vec3(worn-dry,dry,(1.-worn)*min(.85,clamp(sh*.8+.6*smoothstep(.62,.84,m.g),0.,1.))); }`;
// cloud shadows are hundreds of metres wide, so near geometry works them out per corner
const CLOUDV = 'varying float vCl; uniform vec4 uCloud;' + LIGHT.match(/float h21[\s\S]*?float cloudShade.*/)[0];
const VERT = /* glsl */`
attribute uvec4 a0,a1; varying vec3 vP,vN;
#ifdef INST
attribute vec4 iA,iB; uniform vec3 uPal[14];
#endif
 varying vec2 vUv,vSD; varying vec4 vC;
#ifdef LAWN
varying vec4 vEd; varying float vShd; uniform sampler2D uLine; uniform float uLen;
#endif
#ifndef PHOTO
${CLOUDV}
#endif
void main(){ ivec4 k=ivec4(a0.w<<24,a0.w<<16,a0.w<<8,0)>>24; ivec2 q=ivec2(a1.z<<16,a1.z)>>16; vec4 tone=vec4((uvec4(a1.w)>>uvec4(0u,8u,16u,24u))&255u)/255.;
 vec4 w=modelMatrix*vec4(uintBitsToFloat(a0.xyz),1.); vP=w.xyz; vN=max(vec3(k.xyz)/127.,-1.); vUv=uintBitsToFloat(a1.xy); vSD=vec2(q)/vec2(32.,256.); vC=vec4(tone.rgb*tone.rgb,tone.a);
#ifdef INST
 { vec3 l=uintBitsToFloat(a0.xyz),U=normalize(vec3(iB.x,1.,iB.y)),F=vec3(sin(iA.w),0.,cos(iA.w)); F=normalize(F-U*dot(F,U)); vec3 X=cross(U,F); w=vec4(iA.xyz+X*l.x+U*l.y+F*l.z,1.); vP=w.xyz; vN=X*vN.x+U*vN.y+F*vN.z; if(vSD.x>.5) vC.rgb=uPal[int(iB.z+.5)]; }
#endif
#ifndef PHOTO
 vCl=cloudShade(w.xz);
#endif
#ifdef LAWN
 {
#ifdef LAND
  vEd=vec4(vSD.x,9.,0.,0.); vShd=1.-vC.a; }
#else
  float o=abs(vSD.y); vec4 a=textureLod(uLine,vec2(vSD.x/uLen,.75),0.); bool l=vSD.y<0.; vEd=vec4(o-a.x,(l?a.y:a.z)-o,vec2(cos(a.w),sin(a.w))*(l?-1.:1.)); vShd=1.-vC.a; }
#endif
#endif
 gl_Position=projectionMatrix*viewMatrix*w; }`;
const FRAG = /* glsl */`
precision highp float;
#ifdef SUNMAP
precision highp sampler2DShadow;
#endif
${LIGHT}
#ifndef PHOTO
varying float vCl;
#endif
varying vec3 vP,vN; varying vec2 vUv,vSD; varying vec4 vC; uniform sampler2D uMap,uNR,uDet; uniform vec3 uTint,uMean; uniform float uTile,uRough,uMetal,uBump,uNTile,uLen,uAlpha; uniform sampler2D uScene; uniform mat4 uPV; uniform vec3 uPud; uniform vec4 uHeadP; uniform vec3 uHeadD; uniform sampler2D uShade,uLine;
#ifdef CARSH
uniform highp sampler2DShadow uCarSh; uniform sampler2D uCarAO; uniform mat4 uCarShM; uniform vec4 uCars[6]; uniform float uCarN; uniform float uCarY[6]; uniform vec2 uShK;
#endif
 uniform sampler2D uNoise; uniform float uRV;
#ifdef LAND
uniform sampler2D uAtlas; const vec4 ORG=vec4(-7050.,-6230.,13824.,11776.);
#endif
// smooth noise from a small tiling sheet: one look-up instead of four hashes, and it filters itself in the distance
#define ns(p) texture2D(uNoise,(p)*.015625).r
#ifdef LAWN
varying vec4 vEd; varying float vShd; uniform sampler2D uTurfA;
${TURF}
// One cell of ground, about a metre across: picks one of the four scans by its share here, a random spot in it and a random direction.
// Neighbouring cells melt into each other by height, so there is no tile that could repeat and no row to line up.
const float CELL=.62; float gLod;
vec4 cell(vec2 id,vec2 P,out float gloss){ vec2 c=vec2(id.x+.5*id.y,.8660254*id.y)*CELL; vec4 h=fract(id.xyxy*vec4(.1031,.1030,.0973,.1099)); h+=dot(h,h.wzxy+33.33); h=fract((h.xxyz+h.yzzw)*h.zywx); float o=dot(c-P,vEd.zw); vec3 t=turf(c,vEd.x+o,vEd.y-o,vShd); float y=fract(h.x*7.13+h.w*3.7);
 vec3 q=y<t.x?vec3(1.,0.,.94):y<t.x+t.y?vec3(1.,1.,.81):y>1.-t.z?vec3(0.,1.,.76):vec3(0.,0.,.80); gloss=q.z; vec2 k=normalize(h.xy-.5+1e-4); mat2 R=mat2(k.x,k.y,-k.y,k.x); return textureLod(uTurfA,(q.xy+.5+(h.zw-.5)*.28+R*(P-c)*.5)*.5,gLod); }
#endif
// rings from raindrops landing in standing water
#if defined(GROUND)||defined(LAWN)
#define RINGS 0.
#else
#define RINGS .10
#endif
// rings of raindrops: on tarmac everywhere, on soil and grass only where water stands
vec2 rings(vec2 p,float t){ vec2 n=vec2(0.); for(int k=0;k<2;k++){ vec2 c=floor(p),f=fract(p)-.5; float h=h21(c+float(k)*17.); float a=fract(t*1.4+h); vec2 o=(vec2(h21(c+3.1),h21(c+7.7))-.5)*.5; vec2 d=f-o; float r=length(d); float w=sin((r-a*.45)*52.)*smoothstep(.09,0.,abs(r-a*.45))*(1.-a); n+=d/max(r,.01)*w; p=p*1.31+5.7; t+=.37; } return n; }
// mirror image for wet tarmac: look the reflected ray up in the last frame
vec3 mirrored(vec3 P,vec3 R){ vec3 base=skyRef(R)*mix(vec3(.30,.34,.30),vec3(1.),smoothstep(.10,.55,R.y)); vec3 col=base; vec4 q0=uPV*vec4(P,1.),q1=uPV*vec4(R,0.),q=q0+q1*55.; vec2 u=q.xy/q.w*.5+.5; if(q.w>0.){ vec2 e=smoothstep(vec2(0.),vec2(.06),u)*smoothstep(vec2(1.),vec2(.94),u); vec4 s=texture2D(uScene,u); col=mix(base,s.rgb,e.x*e.y*step(.5,s.a)); }
 for(int i=0;i<3;i++){ float L=i==0?3.:i==1?8.:18.; q=q0+q1*L; if(q.w<=0.) continue; u=q.xy/q.w*.5+.5; if(u.x<0.||u.x>1.||u.y<0.||u.y>1.) continue; vec4 s=texture2D(uScene,u); col=mix(col,s.rgb,1.-s.a); } return col; }
void main(){
  vec3 N=normalize(vN); vec3 V=uCam-vP; float dist=length(V); V/=dist;
#ifdef DOUBLE
  if(!gl_FrontFacing) N=-N; if(dot(N,V)<-.2) N=-N;
#endif
  vec2 sq=vP.xz; vec3 sT=vec3(1.,0.,0.),sB=vec3(0.,0.,-1.);
#ifdef UPRIGHT
  { vec3 an=abs(N); if(an.y<UPRIGHT){ sB=vec3(0.,1.,0.); if(an.x>an.z){ sq=vec2(vP.z,-vP.y); sT=vec3(0.,0.,1.); } else sq=vec2(vP.x,-vP.y); } }
#endif
#ifdef WALL
  // walls and roofs carry their own measure in metres along and up
  { sq=vec2(vUv.x,-vUv.y); vec3 a=dFdx(vP),b=dFdy(vP),c=cross(b,N),d=cross(N,a); vec2 e=dFdx(sq),f=dFdy(sq); sT=c*e.x+d*f.x; sB=-(c*e.y+d*f.y); float m=1./sqrt(max(max(dot(sT,sT),dot(sB,sB)),1e-20)); sT*=m; sB*=m; }
#endif
  sq/=uNTile;
  vec4 alb=vec4(uTint,1.)*vec4(vC.rgb,1.);
#ifdef MAP
#ifdef FACADE
  { vec4 f=texture2D(uMap,vUv); alb.rgb=f.rgb*mix(vec3(1.),vC.rgb*uTint,clamp((f.a-.08)*1.087,0.,1.)); }
#elif defined(SCAN)
  alb*=texture2D(uMap,sq);
#else
  alb*=texture2D(uMap,vUv);
#endif
#endif
#ifdef PHOTO
  { vec3 d=texture2D(uDet,vP.xz/uTile).rgb/uMean; vec3 d2=texture2D(uDet,vP.zx/(uTile*7.3)+.37).rgb/uMean; float f=exp(-dist/(uTile*60.)); alb.rgb*=mix(vec3(1.),d,f*.9)*mix(vec3(1.),d2,.45); }
#endif
#ifdef LAWN
  float turfR=.84,turfO=.74; vec3 turfN=vec3(0.);
  { vec2 P=vP.xz; float f=1.-smoothstep(17.,34.,dist); if(f<1.){ vec3 t=turf(P,vEd.x,vEd.y,vShd); float lush=1.-t.x-t.y-t.z; alb.rgb=lush*vec3(0.0673,0.0980,0.0148)+t.x*vec3(0.1091,0.1077,0.0221)+t.y*vec3(0.1764,0.1434,0.0620)+t.z*vec3(0.0600,0.0700,0.0180); turfR=lush*.80+t.x*.94+t.y*.81+t.z*.76; }
   vec3 pX=dFdx(vP),pY=dFdy(vP);
   if(f>0.){ float l1=dot(pX,pX),l2=dot(pY,pY); gLod=clamp(.5*log2(512.*512.*pow(max(l1,l2),.42)*pow(min(l1,l2),.58)+1e-9),0.,5.); vec2 g=(P+(textureLod(uPatch,P*.0625,0.).ba-.5)*.26)/CELL,k=vec2(g.x-.57735027*g.y,1.15470054*g.y),b=floor(k),r=k-b; float z=1.-r.x-r.y,s=step(0.,-z),s2=2.*s-1.; vec3 w=vec3(-z*s2,s-r.y*s2,s-r.x*s2); vec2 v1=b+s,v2=b+vec2(s,1.-s),v3=b+vec2(1.-s,s),ia,ib; float wa,wb;
    if(w.x<=w.y&&w.x<=w.z){ ia=v2; ib=v3; wa=w.y-w.x; wb=w.z-w.x; } else if(w.y<=w.z){ ia=v1; ib=v3; wa=w.x-w.y; wb=w.z-w.y; } else { ia=v1; ib=v2; wa=w.x-w.z; wb=w.y-w.z; }
    if(wb>wa){ vec2 q=ia; ia=ib; ib=q; float e=wa; wa=wb; wb=e; }
    float ra,rb; vec4 A=cell(ia,P,ra); if(wb>wa*.16){ vec4 C=cell(ib,P,rb); wa*=.4+A.a; wb*=.4+C.a; wa*=wa*wa; wb*=wb*wb; float m=wb/(wa+wb+1e-6); A=mix(A,C,m); ra=mix(ra,rb,m); }
    alb.rgb=mix(alb.rgb,A.rgb,f); turfO=mix(turfO,A.a,f); turfR=mix(turfR,ra+(.74-A.a)*.18,f); }
   // relief from the shade of the scan: what is deeper lies darker
   if(dist<16.){ float hx=dFdx(turfO),hy=dFdy(turfO); vec3 a=cross(pY,N),b=cross(N,pX); float d=dot(pX,a); turfN=-sign(d)*(hx*a+hy*b)/max(abs(d),1e-7)*.011*(1.-dist/16.); turfN*=min(1.,.9/(length(turfN)+1e-5)); }
   float lum=dot(vC.rgb,vec3(.35,.5,.15)); alb.rgb*=clamp(.70+lum*1.05,.75,1.35); }
#endif
#ifdef LAND
  vec3 mc=texture2D(uAtlas,(vP.xz-ORG.xy)/ORG.zw).rgb; float mf=smoothstep(30.,230.,dist);
#ifdef LAWN
  alb.rgb*=clamp(dot(mc,vec3(3.,6.,1.)),.74,1.35); alb.rgb=mix(alb.rgb,mc,mf*.9);
#elif defined(NATURE)
  alb.rgb=mix(alb.rgb*clamp(dot(mc,vec3(.3,.6,.1))/dot(uMean,vec3(.3,.6,.1)),.7,1.4),mc,mf);
#elif defined(RING)
  alb.rgb*=(.80+.40*ns(vP.xz*.045))*(.80+.40*ns(vP.zx*.011));
#elif defined(FARLAND)
  alb.rgb=mc*(.80+.40*ns(vP.xz*.045))*(.86+.28*ns(vP.zx*.21));
#endif
#ifdef LANE
  if(vSD.x>1.5){ float m=1.35-vSD.y,g=ns(vP.xz*1.3)*.6+ns(vP.zx*3.1)*.4,e=clamp(smoothstep(.62,.30,m+g*.35)+smoothstep(1.02,1.35,m+g*.25),0.,1.); alb.rgb=mix(alb.rgb,vec3(.095,.115,.032)*(.7+.6*g),e*.92); }
#endif
#endif
#ifdef GROUND
  { vec3 d=texture2D(uDet,vP.xz/uTile).rgb/uMean; vec3 d2=texture2D(uDet,vP.zx/(uTile*5.7)+.31).rgb/uMean; float f=exp(-dist/90.); float g=ns(vP.xz*.09)*.6+ns(vP.xz*.55)*.4; alb.rgb*=mix(vec3(1.),d,.2+.6*f)*mix(vec3(1.),d2,.3)*mix(vec3(.80,.86,.78),vec3(1.12,1.08,1.06),g); }
#endif
  float rough=uRough; float ao=1.;
#ifdef OPEN
  // A window, door or shop front is one flat piece. Where the line of sight meets the sides of the opening, the frame set back in the wall, or the room
  // behind the glass is worked out here, so it has true depth from every angle and throws its own shadow on itself.
  float pane=0.,shut=1.,lampl=0.; { float ty=floor(vUv.x*.5),e=floor(vUv.y*.5); vec2 q=clamp(vec2(vUv.x-2.*ty,vUv.y-2.*e)-.5,0.,1.),sz=vSD; /* half a unit of room on every side: a pixel on the very edge reads a little past it */ float room=floor(ty/16.); ty-=room*16.; vec3 U=normalize(vec3(0.,1.,0.)-N*N.y),R=cross(U,N); float Dp=e<.5?.15:e<1.5?.11:e<2.5?.07:0.; vec3 L=vec3(dot(V,R),dot(V,U),max(dot(V,N),.04)); vec2 p=q*sz,sl=vec2(-L.x,L.y)/L.z,b=p+sl*Dp; vec2 gx=dFdx(q)*.25,gy=dFdy(q)*.25; float near2=1.-smoothstep(40.,90.,dist); b=mix(p,b,near2);
   vec3 sn=vec3(dot(uSun,R),dot(uSun,U),dot(uSun,N)); vec3 N0=N;
   if(b.x>=0.&&b.y>=0.&&b.x<=sz.x&&b.y<=sz.y){ vec2 at=(vec2(mod(ty,4.),floor(ty*.25))+clamp(b/sz,.006,.994))*.25; vec4 f=textureGrad(uMap,at,gx,gy),g=textureGrad(uNR,at,gx,gy); pane=f.a; vec2 n=(g.xy-.5)*2.; N=normalize(N0*sqrt(max(.05,1.-dot(n,n)))+R*n.x+U*n.y); rough=g.b; ao=g.a; alb.rgb=f.rgb; if(ty>10.5&&ty<11.5&&e>2.5) alb.rgb=f.rgb*vC.rgb*9.;
     if(pane>.02){ vec2 c=clamp((b+sl*(room>7.5?.55:.22))/sz,.01,.99); vec3 i=textureGrad(uDet,(vec2(mod(room,4.),floor(room*.25))+c)*.25,gx,gy).rgb; lampl=pane*(room>7.5?1.:.35); alb.rgb=mix(alb.rgb,i,pane); N=normalize(mix(N,N0+(vec3(h21(floor(vP.xz*.7)+ty),0.,h21(floor(vP.zx*.7)))-.5)*.02,pane)); rough=mix(rough,.04,pane); }
     if(sn.z>.02&&Dp>0.){ vec2 h=b+vec2(sn.x,-sn.y)/sn.z*Dp,k=smoothstep(vec2(-.02),vec2(.02),h)*smoothstep(vec2(-.02),vec2(.02),sz-h); shut=mix(1.,k.x*k.y,near2); } vec2 m=min(b,sz-b); ao*=mix(1.,mix(.55,1.,smoothstep(0.,.16,min(m.x,m.y))),step(.001,Dp)); }
   else { vec2 d=vec2(sl.x>0.?(sz.x-p.x)/sl.x:-p.x/min(sl.x,-1e-4),sl.y>0.?(sz.y-p.y)/sl.y:-p.y/min(sl.y,-1e-4)); float t=min(d.x,d.y); N=d.x<d.y?(sl.x>0.?-R:R):(sl.y>0.?U:-U); alb.rgb=vC.rgb*.8; rough=.9; ao=mix(1.,.5,t/max(Dp,.01)); shut=sn.z>.02?step(.0,dot(N,uSun))*step(t,Dp):0.; } }
#endif
#ifdef LAWN
  // blades and bare soil take the rain differently: soil goes dark and shiny, blades hardly change
  rough=turfR; ao=turfO; N=normalize(N+turfN); float green=clamp((alb.g-alb.r)*2.6/(alb.g+.004),0.,1.),soil=1.-green; alb.rgb*=1.-uWet*mix(.20,.58,soil); rough=mix(rough,max(.24,rough*.42),uWet*(.30+.70*soil)*(.55+.45*ao));
#endif
  float glass=0.,met=uMetal,coat=0.;
#ifdef AUTO
  // car paint under clear lacquer, chrome, rubber, lamps: every corner of the model knows what it is made of
  rough=vUv.x; met=vUv.y; { float pt=step(.5,vSD.x); coat=pt; rough*=mix(1.,.62,pt); float fl=h21(floor(vP.xz*420.)+floor(vP.y*420.)); alb.rgb*=mix(1.,.86+.28*fl,pt*(1.-smoothstep(2.5,7.,dist))); float lum=dot(vC.rgb,vec3(.33)); glass=(1.-step(.07,rough))*(1.-step(.1,lum)); float du=smoothstep(.55,.05,vSD.y); } alb.rgb=mix(alb.rgb,vec3(.13,.12,.10),.10*smoothstep(.2,.9,ns(vP.xz*.9+vP.y*2.)));
#endif
#ifdef OPEN
  glass=pane;
#endif
#ifdef WALL
  // rain streaks from above, splashed soil at the foot, shade under the eaves
  { float st=ns(vec2(vUv.x*1.9,vUv.y*.13))*.65+ns(vec2(vUv.x*6.3,vUv.y*.27+3.))*.35,bl=ns(vUv*.35+vP.xz*.02); alb.rgb*=(.84+.30*bl)*mix(1.,.74+.40*st,.55); alb.rgb*=mix(vec3(.60,.55,.47),vec3(1.),smoothstep(0.,.75,vSD.x+st*.55-.16)); ao*=mix(.58,1.,smoothstep(-.05,1.5,vSD.x))*mix(.52,1.,smoothstep(-.1,.95,vSD.y)); }
#endif
#ifdef FACADE
  // a building: relief, gloss and shade of the scanned parts; window panes are the parts smoother than anything else
  { vec4 f=texture2D(uNR,vUv); glass=1.-smoothstep(.08,.16,f.b); sT=normalize(vec3(N.z,0.,-N.x)+1e-4); sB=cross(N,sT); vec2 n=(f.xy-.5)*2.; vec2 c=floor(vUv*vec2(8.,4.)); n+=(vec2(h21(c),h21(c+7.3))-.5)*.05*glass; N=normalize(N+(sT*n.x+sB*n.y)*uBump); rough=mix(f.b,.06,glass); ao*=f.a*mix(.62,1.,smoothstep(0.,2.2,vSD.x)); alb.rgb*=mix(.80+.28*ns(vec2(vP.x+vP.z,vP.y*.35)*.55),1.,glass)*mix(vec3(.80,.77,.72),vec3(1.),smoothstep(0.,1.4,vSD.x+ns(vP.xz*.9)*.7)); alb.rgb*=mix(1.,.45,glass);
#ifdef ROOFY
   // old tiles: lichen and moss in patches, more of it low down where it stays wet
   float mo=ns(vP.xz*.21+vP.y*.13)*.6+ns(vP.xz*1.7)*.4; alb.rgb=mix(alb.rgb,vec3(.085,.10,.040)*(.5+mo),smoothstep(.56,.80,mo)*.55); alb.rgb*=.80+.34*ns(vec2(vUv.x*9.,vUv.y*.7)); rough=mix(rough,.95,smoothstep(.5,.8,mo)*.5);
#else
   // rain leaves streaks down a wall, and splashes soil up its foot
   float side=dot(vP.xz,vec2(sT.x,sT.z)),st=ns(vec2(side*1.9,vP.y*.11))*.65+ns(vec2(side*6.3,vP.y*.23+3.))*.35; alb.rgb*=mix(1.,.70+.42*st,1.-glass)*mix(mix(vec3(.62,.56,.47),vec3(1.),smoothstep(.0,.55,vSD.x+st*.5-.12)),vec3(1.),glass);
#endif
  }
#endif
#ifdef NR
  // relief (rg), gloss (b) and cavities (a) of the same scan, in one look-up
  { vec4 a=texture2D(uNR,sq); float f=exp(-dist/45.); vec2 n=(a.xy-.5)*f; rough=clamp(rough+(a.z-.5)*uRV*(.35+.65*f),.05,1.); ao*=mix(1.,a.a,.35+.65*f);
#ifdef TWICE
   vec4 b=texture2D(uNR,sq.yx*.231+.17); n+=(b.yx-.5)*.6*exp(-dist/110.); alb.rgb*=.90+.11*b.a; rough=clamp(rough+(b.z-.5)*uRV*.5,.05,1.);
#endif
#ifdef PAINT
   float gone=1.-smoothstep(.42,.72,a.a); alb.rgb=mix(alb.rgb,vec3(.20,.19,.17)*vC.rgb,gone*.8); rough=mix(rough,.92,gone);
#endif
   N=normalize(N+(sT*n.x+sB*n.y)*uBump); }
#endif
#ifdef GRIME
  // printed sheet metal that has stood outside for years: rain streaks, road dust settling on dark print, a little algae low down
  { float sd=dot(vP.xz,vec2(sT.x,sT.z)),a=ns(vec2(sd*2.7,vP.y*.22)),b=ns(vec2(sd*9.,vP.y*.6+5.)),c=ns(vec2(sd*.9,vP.y*1.1)); float st=a*.6+b*.4; alb.rgb=mix(alb.rgb,vec3(.155,.14,.115),.05+.20*smoothstep(.35,.85,c*.5+st*.5)); alb.rgb*=mix(1.,.62,smoothstep(.56,.80,st)*.8); rough=clamp(rough+.22*(c-.3),.1,1.); }
#endif
  float sun=vC.a,near_=0.,foot=1.;
#ifdef TRACK
  { float s=vSD.x/uLen,d=clamp((vSD.y+24.)*4.,.5,191.)/256.; vec2 t2=texture2D(uShade,vec2(s,d)).rg; float t=t2.x; float e=smoothstep(24.,21.5,abs(vSD.y))*step(0.,s)*step(s,1.); float b=4.*t*(1.-t); if(b>.05&&dist<70.){ float n=ns(vP.xz*4.3+7.)*.6+ns(vP.zx*9.7)*.4; t=clamp(t+(n-.5)*b*1.1*(1.-dist/70.),0.,1.); } sun=mix(sun,t,e); near_=e; foot=mix(1.,t2.y,e); }
#endif
#ifdef ROAD
  vec2 ln=texture2D(uLine,vec2(vSD.x/uLen,.25)).rg; float fineK=1.-smoothstep(45.,80.,dist);
  { float o=abs(vSD.y-ln.x); float w=exp(-o*o/(1.5*1.5)); float two=exp(-(o-.78)*(o-.78)/.07); float br=fineK>0.&&w>.05?mix(.5,ns(vec2(vSD.y*9.,vSD.x*.18)),fineK):.5; float wear=(.30*w+.16*two*w*1.3)*(.55+.45*br)*(.6+.9*ln.y);
    float patch_=ns(vec2(vSD.x*.045,vSD.y*.35)); float fine=fineK>0.&&uWet<.5?mix(.5,ns(vP.xz*2.3),fineK*(1.-2.*uWet)):.5; alb.rgb*=(1.-wear)*(.88+.2*patch_)*(.94+.12*fine); rough-=wear*.38; }
#endif
#ifdef SOFT
  // where something stands on the ground less sky reaches it
  alb=vec4(0.,0.,0.,vC.r*.78*(1.-vUv.y)*(1.-vUv.y)*(1.-smoothstep(90.,160.,dist))); rough=1.;
#endif
#ifdef TARRED
  // a public road: lanes polished by wheels, patched here and there, grit and soil gathering at its edges
  { float a=abs(vSD.y),k=vSD.x*(1.-smoothstep(70.,140.,dist)),w=exp(-(a-.85)*(a-.85)*9.)+exp(-(a-2.3)*(a-2.3)*9.),n=ns(vP.xz*.11)*.6+ns(vP.zx*.37)*.4,c=smoothstep(.60,.64,ns(vP.xz*.065+9.)),h=ns(vP.xz*2.3); alb.rgb*=(1.-.085*w*k)*(.86+.26*n)*(1.-.13*c)*(.95+.10*h); rough-=.07*w*k; }
#endif
#ifdef GLINT
  rough*=.9+.25*ns(vP.xz*3.+vP.y*4.);
#endif
  // the cars. Without sun: how much sky the real body hides from this spot (baked from the model). With sun: its silhouette,
  // crisp where it touches the road and softer the further the shadow falls.
  float roof=1.;
#ifdef CARSH
  { float gap=99.,box=1.; vec2 sh=normalize(uSun.xz); float tn=uSun.y/length(uSun.xz);
    for(int i=0;i<6;i++){ if(float(i)>=uCarN) break; vec4 k=uCars[i]; vec3 r=vP-vec3(k.x,uCarY[i],k.y); if(dot(r.xz,r.xz)<34.&&abs(r.y)<1.6){
      vec2 l=vec2(r.x*k.w-r.z*k.z,r.x*k.z+r.z*k.w); vec2 u=l/vec2(6.,10.)+.5;
      if(all(greaterThan(u,vec2(0.)))&&all(lessThan(u,vec2(1.)))){ float o=textureLod(uCarAO,u,0.).r; roof*=mix(o*o,1.,smoothstep(.12,.9,abs(r.y))); }
      if(uShK.x>0.){ vec2 q=vec2(sh.x*k.w-sh.y*k.z,sh.x*k.z+sh.y*k.w); q+=vec2(q.x<0.?-1e-4:1e-4,q.y<0.?-1e-4:1e-4); vec2 a=(-vec2(1.12,2.5)-l)/q,b=(vec2(1.12,2.5)-l)/q; vec2 lo=min(a,b),hi=max(a,b); float t0=max(max(lo.x,lo.y),0.),t1=min(hi.x,hi.y); if(t1>t0&&r.y+t0*tn<1.35){ gap=min(gap,t0); box=min(box,1.-smoothstep(0.,.35,min(t1,(1.-r.y)/tn)-t0)); } } } }
    if(gap<9.){ vec3 q=(uCarShM*vec4(vP+N*.012,1.)).xyz*.5+.5; vec2 e=min(q.xy,1.-q.xy); float in_=smoothstep(.0,.04,min(e.x,e.y)); float s=0.; if(in_>0.){ q.z-=.0004; float w=uShK.y*(.55+gap*1.5); for(int i=0;i<9;i++){ float f=float(i),a=f*2.39996; s+=texture(uCarSh,vec3(q.xy+vec2(cos(a),sin(a))*sqrt(f*.125)*w,q.z)); } s/=9.; } sun*=mix(box,s,in_); } }
#endif
#ifdef PHOTO
  sun*=cloudShade(vP.xz);
#else
  sun*=vCl;
#endif
#ifdef SUNMAP
  if(near_<1.&&uDull<.98){ vec3 g=normalize(vN); vec3 q=vP+g*1.6+uSun*(1.4+2.2*(1.-max(dot(g,uSun),0.))); sun*=mix(dist>260.?sunTap(q):sunFar(q),1.,near_);
#ifdef LAND
    { float fa=sun; sun=sunA(vP+g*(.10+.10*(1.-max(dot(g,uSun),0.))),fa); }
#endif
  }
  if(uDull<.98&&dist>25.){ float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); gLit=mix(1.,.5*(sunTap(mix(uCam,vP,(.05+j)*.48))+sunTap(mix(uCam,vP,(1.05+j)*.48))),smoothstep(25.,120.,dist)); }
#endif
#ifdef OPEN
  sun*=shut;
#endif
  float film=0.,pud=0.;
  float nl=max(dot(N,uSun),0.); vec3 H=normalize(V+uSun); float nh=max(dot(N,H),0.),nv=max(dot(N,V),.03),vh=max(dot(V,H),0.);
#ifdef WETTABLE
  if(uWet>.004){ float p=0.;
#ifdef TRACK
   p=texture2D(uShade,vec2(vSD.x/uLen,(192.+clamp((vSD.y+8.)*4.,.5,63.5))/256.)).r*step(abs(vSD.y),8.);
#endif
   float n=ns(vP.xz*.31)*.6+(dist<90.?ns(vP.xz*1.3):.5)*.4; float line=0.;
#ifdef ROAD
   { float o=vSD.y-ln.x; line=uPud.z>.001?exp(-o*o/2.4):0.; }
#endif
   film=clamp(uWet*1.25-line*uPud.z-.25*n*(1.-uWet),0.,1.); pud=smoothstep(uPud.x,uPud.x+.22,p+n*.42)*film*max(0.,vN.y);
   alb.rgb*=mix(1.,.46,film*(1.-met)); rough=mix(rough,mix(.30,.03,pud),film); vec3 up=normalize(vN); N=normalize(mix(N,up,film*.55+pud*.45)); if(uRain>.02&&dist<26.&&RINGS+pud>.03){ vec2 r=rings(vP.xz*5.5,uTime)*uRain*(1.-dist/26.); N=normalize(N+vec3(r.x,0.,r.y)*(RINGS+.30*pud)); } nv=max(dot(N,V),.03); nl=max(dot(N,uSun),0.); H=normalize(V+uSun); nh=max(dot(N,H),0.); }
#endif
  float mic=clamp(nl*1.15+2.*ao*ao-.92,0.,1.); ao*=foot; sun*=mix(1.,foot,.6); float dull=dullOf(sun*nl*3.),hid=hidden(ao*roof,dull);
  float a=rough*rough,a2=a*a,dn=nh*nh*(a2-1.)+1.; float k=(rough+1.)*(rough+1.)*.125; float D=a2/(3.14159*dn*dn); float G=1./(4.*(nl*(1.-k)+k)*(nv*(1.-k)+k));
  vec3 f0=mix(mix(vec3(.04),vec3(.12),glass),alb.rgb,met); float vh2=(1.-vh)*(1.-vh),nv2=(1.-nv)*(1.-nv),nv5=nv2*nv2*(1.-nv); vec3 F=f0+(1.-f0)*vh2*vh2*(1.-vh);
  vec3 dif=alb.rgb*(1.-met)*.3183; vec3 occ=vec3(mix(.42,1.,max(sun,1.-roof))*hid);
  float top=8.;
#ifdef OPEN
  top=mix(8.,.25,pane*smoothstep(20.,80.,dist)); // a pane is never quite flat: from afar its glint is spread thin
#endif
  vec3 col=dif*(uSunCol*nl*sun*mic+ambient(N)*occ*3.14159*.62)+min(D*G*nl,top)*F*uSunCol*sun*mic;
#ifdef LAWN
  { float gz=1.-nv,side=1.+.75*gz*green,op=min(1.,hid*.80*(1.+.35*gz*green)); col=alb.rgb*.3183*(uSunCol*sun*mic*side*(nl*mix(.88,.74,green)+green*.12*vec3(1.05,1.12,.42))+(uSky*(.35+.65*op)+uGnd*.35)*3.14159*.75*(op*.92+.08)*mix(1.,mix(.50,1.,max(sun,1.-roof)),mix(.6,1.,uDull)))+min(D*G*nl,4.)*F*uSunCol*sun*mic*(.25+.75*soil); }
#endif
  { vec3 R=reflect(-V,N); vec3 Fe=f0+(max(vec3(1.-rough),f0)-f0)*nv5; float gl=1.-rough*.72; vec3 env=skyRef(R)*occ;
#if defined(FACADE)||defined(OPEN)||defined(AUTO)
   glass=max(glass,coat); if(glass>.01){ float up=smoothstep(-.02,.16,R.y+.10*(ns(vec2(atan(R.x,R.z)*22.,3.))-.5)); env=mix(env,mix(vec3(.035,.045,.03)*(uSky+uSunCol*.25),skyRef(vec3(R.x,max(R.y,.02),R.z))*1.05,up)*mix(.75,1.,sun),glass); }
#endif

#ifdef WETTABLE
   if(film>.01&&dist<160.){ vec3 W=reflect(-V,normalize(mix(vec3(0.,1.,0.),N,.35+.65*pud))); W.y=max(W.y,.01); float fr=.02+.98*nv5; W=normalize(W); vec3 m=fr<.03&&pud<.04?skyRef(W)*mix(vec3(.30,.34,.30),vec3(1.),smoothstep(.10,.55,W.y)):mirrored(vP,W); col+=m*fr*film*mix(.55,1.,pud)*hid*(.65+.35*hid); Fe*=1.-film; }
#endif
#ifdef LAWN
   Fe*=mix(.14,.55,soil)*mix(1.,1.25,uWet*soil);
#endif
#ifdef OPEN
   env=min(env,mix(vec3(9.),vec3(.8),smoothstep(12.,60.,dist)));
#endif
   col+=env*Fe*gl*gl*smoothstep(-.25,.15,R.y); }
#ifdef OPEN
  col+=alb.rgb*lampl*(.10+.16*uDull); // lamps inside
#endif
#ifndef PHOTO
  // our headlights, once the weather turns dark
  if(uHeadP.w>0.){ vec3 l=uHeadP.xyz-vP; float d2=dot(l,l); if(d2<4900.){ l*=inversesqrt(d2); float c=dot(-l,uHeadD); float b=smoothstep(.86,.992,c)*smoothstep(4900.,900.,d2)*uHeadP.w/(1.+d2*.006); vec3 hh=normalize(l+V); col+=vec3(1.,.95,.84)*b*(dif*(max(dot(N,l),0.)+.12)*3.+f0*pow(max(dot(N,hh),0.),24.)*1.6); } }
#endif
#ifdef LEAFY
  float lf=clamp((alb.a-.42)/max(fwidth(alb.a),.05)+.5,0.,1.)*smoothstep(0.,.5,1.-vSD.y*0.); if(lf<.06) discard;
#endif
  gl_FragColor=vec4(max(fog(col,vP),0.), /* light can come out below zero at the very edge of a triangle; any blur would spread that into a stain */
#ifdef BLEND
  alb.a*uAlpha
#elif defined(LEAFY)
  lf>.99?NEARNESS:lf
#else
  NEARNESS
#endif
  );
}`;

// what people really buy: silver, greys, black, white, dark blue, a few reds and the odd bright one
const PALETTE = [[.42, .43, .44], [.20, .205, .21], [.075, .078, .083], [.018, .018, .019], [.010, .010, .011], [.66, .66, .64], [.72, .72, .71], [.018, .032, .085], [.030, .065, .16], [.24, .012, .014], [.11, .010, .014], [.055, .075, .060], [.50, .27, .02], [.16, .13, .10]].map(c => new THREE.Vector3(...c));
const DEF = { rough: .9, tint: [1, 1, 1] };
const MATS = {
  road_asphalt: { map: 'asphalt', nr: 'p_asphalt', scan: 1, twice: 1, nt: 3, bump: 2.6, rv: 1.3, rough: .78, tint: [1.12, 1.13, 1.16], road: 1, track: 1, car: 1, wet: 1 }, runoff_asphalt: { map: 'asphalt', nr: 'p_asphalt', scan: 1, twice: 1, nt: 3, bump: 2.6, rv: 1.3, rough: .9, track: 1, car: 1, wet: 1 },
  road_concrete: { map: 'slab3', nr: 'p_concrete', nt: 2.2, bump: 1.6, rv: .8, rough: .8, track: 1, car: 1, wet: 1, road: 1 }, road_brick: { map: 'strips', nr: 'p_concrete', nt: 1.4, bump: 2, rv: .8, rough: .85, track: 1, car: 1, wet: 1 }, road_line_paint: { map: 'paint', nr: 'p_paint', paint: 1, nt: 1.6, bump: 2.2, rv: 1.2, rough: .55, track: 1, car: 1, off: -2, tint: [.86, .86, .84], wet: 1 },
  kerb_paint: { map: 'kerb3', nr: 'p_paint', paint: 1, nt: 1.5, bump: 2.4, rv: 1.4, rough: .62, track: 1, car: 1, wet: 1 }, kerb_concrete: { map: 'c_concrete', tint: [2.05, 2.15, 2.4], nr: 'p_concrete', scan: 1, nt: 1.8, bump: 2, rv: .8, rough: .9, track: 1, car: 1, wet: 1 }, kerb_rows: { map: 'strips', nr: 'p_concrete', nt: 1.4, bump: 2, rv: .8, rough: .9, track: 1, car: 1, wet: 1 },
  // the country around the circuit, see land.js
  l_asph: { map: 'asphalt', nr: 'p_asphalt', scan: 1, twice: 1, nt: 3, bump: 2.6, rv: 1.3, rough: .84, tint: [1.34, 1.34, 1.36], land: 1, tar: 1, car: 1, wet: 1 }, l_slab: { map: 'l_slab', nr: 'l_slab_n', scan: 1, nt: 2.3, bump: 1.6, tint: [1.08, 1.08, 1.1], rv: .8, rough: .86, land: 1, car: 1, wet: 1 }, l_court: { map: 'l_court', nr: 'l_court_n', scan: 1, nt: 2.1, bump: 2.2, rv: .8, rough: .88, land: 1, car: 1, wet: 1 }, l_cobble: { map: 'l_cobble', nr: 'l_cobble_n', scan: 1, nt: 1.5, bump: 2.6, rv: .8, rough: .8, land: 1, car: 1, wet: 1 },
  l_kerb: { map: 'c_concrete', tint: [2.2, 2.3, 2.5], nr: 'p_concrete', scan: 1, nt: 1.1, bump: 2, rv: .8, rough: .9, land: 1, car: 1, wet: 1 }, l_track: { map: 'l_track', nr: 'l_track_n', scan: 1, twice: 1, nt: 2.6, bump: 2, rv: .8, rough: .95, land: 1, lane: 1, car: 1 }, l_grass: { lawn: 1, rough: .95, land: 1, car: 1 }, l_forest: { det: 'forest', tile: 2.6, nr: 'p_forest', nt: 2.6, bump: 2, rv: .8, mean: [.0743, .0635, .0301], tint: [.098, .086, .046], rough: .97, land: 1, nature: [.034, .050, .016] },
  l_soil: { map: 'l_soil', nr: 'l_soil_n', scan: 1, nt: 3, bump: 2.6, rv: .8, rough: .97, land: 1, nature: [.110, .077, .050], car: 1 }, l_stub: { map: 'l_stub', nr: 'l_stub_n', scan: 1, nt: 2.6, bump: 2.2, rv: .8, rough: .95, land: 1, nature: [.26, .205, .105], car: 1 }, l_water: { rough: .05, tint: [.020, .028, .024], land: 1 }, l_far: { rough: .97, land: 1, far: 1 }, l_ring: { map: 'l_ring', rough: .97, land: 1, ring: 1 }, l_line: { map: 'paint', nr: 'p_paint', paint: 1, nt: 1.6, bump: 2.2, rv: 1.2, rough: .55, land: 1, car: 1, off: -2, tint: [.80, .80, .78], wet: 1 },
  // houses, built in town.js
  w_plaster: { map: 'b_plaster', nr: 'b_plaster_n', scan: 1, wall: 1, nt: 2.4, bump: 1.5, rv: .6, rough: .92, tint: [2, 2, 2], land: 1 }, w_stone: { map: 'w_stone', nr: 'w_stone_n', scan: 1, wall: 1, nt: 1.9, bump: 2.6, rv: .8, rough: .92, land: 1 }, w_wood: { map: 'w_wood', nr: 'w_wood_n', scan: 1, wall: 1, nt: 1.5, bump: 2, rv: .8, rough: .85, land: 1 }, w_slate: { map: 'r_slate', nr: 'r_slate_n', scan: 1, wall: 1, nt: 1.7, bump: 2.2, rv: .8, rough: .55, tint: [1.7, 1.7, 1.68], land: 1 }, w_metal: { map: 'b_metal', nr: 'b_metal_n', scan: 1, wall: 1, nt: 2, bump: 1.6, rv: .6, rough: .45, tint: [2, 2, 2], land: 1 },
  r_slate: { map: 'r_slate', nr: 'r_slate_n', scan: 1, wall: 1, nt: 2.1, bump: 2.4, rv: .8, rough: .5, land: 1, tint: [1.75, 1.75, 1.72] }, r_grey: { map: 'r_grey', nr: 'r_grey_n', scan: 1, wall: 1, nt: 6.2, bump: 2.2, rv: .8, rough: .72, land: 1, tint: [1.55, 1.5, 1.45] }, r_clay: { map: 'r_clay', nr: 'r_clay_n', scan: 1, wall: 1, nt: 4.1, bump: 2.4, rv: .8, rough: .8, land: 1, tint: [1.6, 1.45, 1.35] }, r_red: { map: 'r_red', nr: 'r_red_n', scan: 1, wall: 1, nt: 3.4, bump: 2.2, rv: .8, rough: .78, land: 1 },
  w_far: { rough: .9, land: 1 }, w_open: { map: 'w_open', nr: 'w_open_n', open: 'w_room', land: 1, rough: .6, off: -3 }, w_cloth: { nr: 'b_plaster_n', nt: 3.5, bump: .35, rv: .25, rough: .92, land: 1 }, w_band: { map: 'b_plaster', nr: 'b_plaster_n', scan: 1, wall: 1, nt: 2.4, bump: 1, rv: .6, rough: .88, tint: [2, 2, 2], land: 1, off: -1.5 }, p_ao: { soft: 1, blend: 1, rough: 1, off: -1, land: 1 }, l_patch: { map: 'asphalt', nr: 'p_asphalt', scan: 1, twice: 1, nt: 2.1, bump: 3, rv: 1.3, rough: .88, tint: [1, 1, 1.02], land: 1, car: 1, wet: 1, off: -1 }, l_tar: { rough: .34, tint: [.022, .022, .023], land: 1, car: 1, wet: 1, off: -2 }, l_iron: { map: 'l_iron', nr: 'l_iron_n', scan: 1, nt: .55, bump: 2.2, rv: .8, rough: .5, metal: .55, land: 1, car: 1, wet: 1, off: -2 }, w_trim: { nr: 'p_paint', up: .7, nt: .9, bump: .7, rv: .8, rough: .5, land: 1 }, w_solar: { rough: .10, tint: [.011, .015, .032], land: 1 }, w_sign: { map: 'w_sign', blend: 1, rough: .5, off: -2, land: 1 },
  // along the streets, built in props.js
  p_hedge: { map: 'p_hedge', nr: 'p_hedge_n', scan: 1, wall: 1, nt: 1.15, bump: 1.5, rough: .8, land: 1 }, p_leaf: { map: 'p_hedge', nr: 'p_hedge_n', scan: 1, wall: 1, nt: 1.15, bump: 1, rough: .8, land: 1, dbl: 1, leafy: 1, tint: [1.15, 1.2, 1.05] }, p_steel: { nr: 'p_metal', up: .7, nt: .6, bump: 1.4, rv: 2.2, rough: .42, metal: .5, land: 1 }, p_rail: { nr: 'p_metal', up: .7, nt: .9, bump: 2, rv: 2.6, rough: .42, metal: .55, land: 1, car: 1, dbl: 1 },
  p_conc: { map: 'l_conc', nr: 'l_conc_n', scan: 1, up: .7, nt: 3.2, bump: 1.8, rv: .8, rough: .9, land: 1 }, l_deck: { map: 'asphalt', nr: 'p_asphalt', scan: 1, twice: 1, nt: 3, bump: 2.6, rv: 1.3, rough: .84, tint: [1.34, 1.34, 1.36], land: 1, car: 1, wet: 1 },
  p_sign: { map: 'p_sign', nr: 'p_metal', up: .7, nt: 1.1, bump: .5, rv: 1.2, rough: .42, land: 1 }, p_text: { map: 'p_text', nr: 'p_metal', up: .7, nt: 1.1, bump: .5, rv: 1.2, rough: .42, land: 1 }, p_mesh: { map: 'fence2', dbl: 1, blend: 1, rough: .5, land: 1 }, p_fleet: { inst: 1, auto: 1, rough: .3, land: 1 },
  ground_grass: { lawn: 1, rough: .95, track: 1, car: 1 }, ground_bank: { lawn: 1, rough: .95, track: 1 }, ground_forest: { det: 'forest', tile: 2.6, nr: 'p_forest', nt: 2.6, bump: 2, rv: .8, mean: [.0743, .0635, .0301], tint: [.62, .66, .55], rough: .97, track: 1 },
  gravel_trap: { map: 'gravel', nr: 'p_gravel', scan: 1, twice: 1, nt: 2.2, bump: 2, rv: .8, rough: .95, track: 1, car: 1 }, armco_steel: { car: 1, map: 'armco_zn2', nr: 'p_metal', up: 1.1, nt: 1.6, bump: 2.4, rv: 2.6, rough: .42, metal: .55, dbl: 1, glint: 1, tint: [1.25, 1.27, 1.3] }, armco_painted: { car: 1, map: 'armco_rww2', nr: 'p_metal', up: 1.1, nt: 1.6, bump: 2.4, rv: 2.2, rough: .5, dbl: 1 }, armco_graffiti: { car: 1, map: 'armco_gz3', nr: 'p_metal', up: 1.1, nt: 1.6, bump: 2.4, rv: 2.2, rough: .5, dbl: 1 },
  fence_cloth: { map: 'cloth', dbl: 1 }, wall_planks: { map: 'planks', dbl: 1 }, wall_parapet: { car: 1, map: 'parapet', dbl: 1, nr: 'p_concrete', up: .7, nt: 2, bump: 2, rv: .8 }, post_steel: { car: 1, nr: 'p_metal', up: .7, nt: .8, bump: 2.4, rv: 2.6, rough: .5, metal: .4, tint: [.38, .4, .41] }, post_concrete: { map: 'c_concrete', scan: 1, nr: 'p_concrete', up: .7, nt: 1.5, bump: 2, rv: .8, rough: .9, tint: [1.96, 2.09, 2.37] }, truss_steel: { nr: 'p_metal', up: .7, nt: .8, bump: 2.4, rv: 2.6, rough: .5, metal: .15, tint: [.6, .61, .6] },
  catch_fence_mesh: { map: 'fence2', dbl: 1, blend: 1, rough: .6 }, pit_blocks: { map: 'pitblocks2', nr: 'p_paint', up: .7, nt: 1.8, bump: 2, rv: 1.2, rough: .7 }, wall_white: { car: 1, map: 'noisewhite', dbl: 1, nr: 'p_concrete', up: .7, nt: 2.4, bump: 1.4, rv: .8 }, wall_boards: { map: 'wallboards2', dbl: 1, nr: 'p_concrete', up: .7, nt: 1.8, bump: .9, rv: .7, grime: 1 }, board_strip: { map: 'boards2', rough: .6, nr: 'p_concrete', up: .7, nt: 1.8, bump: .9, rv: .7, grime: 1 }, seal_decal: { rough: .5, tint: [.03, .03, .031], off: -3, track: 1, car: 1 }, skid_decal: { map: 'skid', blend: 1, off: -4, track: 1, car: 1, rough: .7 },
  tyre_wall: { map: 'tyrewall2' }, wall_concrete: { car: 1, map: 'c_concrete', tint: [2.05, 2.15, 2.4], dbl: 1, scan: 1, nr: 'p_concrete', up: .7, nt: 2.4, bump: 2, rv: .8 }, wall_noise: { map: 'noise2', dbl: 1, nr: 'p_concrete', up: .7, nt: 2.4, bump: 1.6, rv: .8 }, wall_graffiti: { car: 1, map: 'graffiti3', dbl: 1, nr: 'p_concrete', up: .7, nt: 2.4, bump: 1.6, rv: .8 }, board_print: { map: 'boards', rough: .5, nr: 'p_metal', up: .7, nt: 1.3, bump: .8, rv: 1.6, grime: 1 }, sign_print: { map: 'signs', rough: .45, nr: 'p_metal', up: .7, nt: .9, bump: .7, rv: 1.6, grime: 1 }, sign_steel: { nr: 'p_metal', up: .7, nt: .6, bump: 1.8, rv: 2.2, rough: .42, metal: .55, tint: [.50, .51, .52] }, graffiti_decal: { map: 'scrawl', blend: 1, off: -4, track: 1, car: 1, rough: .75 },
  house_wall: { nr: 'p_concrete', up: .7, nt: 3, bump: 1.6, rv: .8, rough: .92 }, house_roof: { rough: .85 }, dark_plastic: { rough: .45, tint: [.02, .021, .024] }, post_numbers: { map: 'posts', rough: .5, nr: 'p_metal', up: .7, nt: .7, bump: .7, rv: 1.6, grime: 1 }
};
for (const q of ['00', '01', '10', '11', 'far']) { MATS['terrain_photo_' + q] = { map: 'terrain_photo_' + q, det: 'forest', photo: 1, tile: 5, mean: [.0743, .0635, .0301], rough: .97, tint: [.62, .80, .46] }; MATS['terrain_woods_' + q] = { map: 'terrain_photo_' + q, det: 'canopy', photo: 1, tile: 48, mean: [.0324, .0554, .0137], rough: .97, tint: [.42, .54, .36] }; }

// value noise, 64 x 64 cells, four steps a cell, already smoothed
let sheet; function noise() { if (sheet) return sheet; const n = 64, k = 4, N = n * k, g = new Float32Array(n * n).map(() => Math.random()), o = new Uint8Array(N * N * 4), S = f => f * f * (3 - 2 * f); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = x / k | 0, j = y / k | 0, u = S((x % k + .5) / k), v = S((y % k + .5) / k), a = g[j * n + i], b = g[j * n + (i + 1) % n], c = g[(j + 1) % n * n + i], d = g[(j + 1) % n * n + (i + 1) % n]; const p = (y * N + x) * 4; o[p] = o[p + 1] = o[p + 2] = 255 * ((a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v); o[p + 3] = 255; }
  sheet = new THREE.DataTexture(o, N, N); sheet.wrapS = sheet.wrapT = THREE.RepeatWrapping; sheet.magFilter = THREE.LinearFilter; sheet.minFilter = THREE.LinearMipmapLinearFilter; sheet.generateMipmaps = true; sheet.needsUpdate = true; return sheet; }

// buildings: every wall is mapped to whole windows and whole floors. The tint is divided by the colour of the scanned plaster or cladding.
const wallsOf = (map, k, o) => ({ map, nr: map + '_n', facade: 1, bump: 1, rough: .8, tint: k, ...o });
Object.assign(MATS, { b_house: wallsOf('b_house', [1.02, 1.05, 1.09]), b_comm: wallsOf('b_comm', [1.55, 1.58, 1.55]), b_metal: wallsOf('b_metal', [1.7, 1.7, 1.7]), b_hall: wallsOf('b_hall', [1.75, 1.72, 1.66]), b_plaster: wallsOf('b_plaster', [1.45, 1.45, 1.45]), b_roof: wallsOf('b_roof', [2, 2, 2]), b_flat: { map: 'c_concrete', scan: 1, nr: 'p_concrete', nt: 3, bump: 2, rv: .8, rough: .9, tint: [2.6, 2.8, 3.2] } });
for (const n of ['house', 'comm', 'metal', 'plaster', 'roof', 'flat', 'hall']) MATS['h_' + n] = { ...MATS['b_' + n], land: 1 }; // the same for buildings out in the country

export class World {
  constructor(track, quality) {
    this.T = track; this.Q = quality; this.scene = new THREE.Scene(); this.scene.matrixAutoUpdate = this.scene.matrixWorldAutoUpdate = false; // almost nothing out here moves; what does is updated by hand
     this.tex = {}; this.mats = {}; this.idle = {}; this.tiles = new Map(); this.far = []; this.queue = []; this.blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this.blank.needsUpdate = true; this.shadeData = new Map(); this.busy = new Set(); this.look = 0; this.lookS = 1e9; this.sight = 4000; 
  }
  async init() {
    const names = new Set(), nr = new Set(); for (const m of Object.values(MATS)) { if (m.map) names.add(m.map); if (m.det) names.add(m.det); if (m.nr) nr.add(m.nr); }
    const big = this.Q.aniso, ground = new Set(['asphalt', 'slab3', 'paint', 'kerb3', 'strips', 'scrawl', 'gravel', 'c_concrete']); const jobs = [];
    for (const n of names) if (!/^[lrw]_|^p_(hedge|sign|text)/.test(n)) jobs.push(texture(`tex/${n}.webp`, { aniso: ground.has(n) ? big : 2 }).then(t => this.tex[n] = t)); for (const n of nr) if (!/^[lrw]_|^p_hedge/.test(n)) jobs.push(texture(`tex/${n}.webp`, { srgb: false, aniso: /asph|paint|grav/.test(n) ? 4 : 2 }).then(t => this.tex[n] = t));
    let far, terr, town; jobs.push(json('far.json').then(b => far = b), json('terrain.json').then(b => terr = b), json('houses.json').then(b => town = b), texture('sky.webp', { mips: false, repeat: true }).then(t => this.skyTex = t), texture('sky2.webp', { mips: false, repeat: true }).then(t => this.sky2 = t), texture('veg/turf_a.webp', { aniso: big }).then(t => U.uTurfA.value = t), (this.flora = new Flora(this)).init(this.scene)); await Promise.all(jobs);
    this._sky(); this._terrain(terr); this._far(far); this._town(town);
  }
  material(name, tile) {
    const m = { ...DEF, ...(MATS[name] || {}) }, D = {}, map = m.map && this.tex[m.map]; if (map) D.MAP = 1; if (m.det) D[m.photo ? 'PHOTO' : 'GROUND'] = 1; if (m.nr && this.Q.detail) { D.NR = 1; if (m.twice) D.TWICE = 1; if (m.paint) D.PAINT = 1; } if (m.scan) D.SCAN = 1; if (m.grime) D.GRIME = 1; if (m.facade) { D.FACADE = 1; delete D.NR; if (/^[bh]_roof$/.test(name)) D.ROOFY = 1; } if (/^(ground_|terrain_|b_)/.test(name) || m.land) D.SUNMAP = 1; if (m.land) { D.LAND = 1; if (m.tar) D.TARRED = 1; if (m.lane) D.LANE = 1; if (m.far) D.FARLAND = 1; if (m.ring) D.RING = 1; if (m.nature) D.NATURE = 1; if (m.inst) D.INST = 1; if (m.auto) D.AUTO = 1; if (m.leafy) D.LEAFY = 1; if (m.soft) D.SOFT = 1; if (m.wall) D.WALL = 1; if (m.open) { D.OPEN = 1; delete D.NR; delete D.MAP; } } if (m.up) D.UPRIGHT = m.up.toFixed(2); if (m.track && tile) D.TRACK = 1; if (m.road && tile) D.ROAD = 1; if (m.dbl) D.DOUBLE = 1; if (m.car) D.CARSH = 1; if (m.glint) D.GLINT = 1; if (m.wet) D.WETTABLE = 1; if (m.lawn) D.LAWN = 1; if (m.blend) D.BLEND = 1;
    const M = new THREE.ShaderMaterial({ defines: D, vertexShader: VERT, fragmentShader: FRAG, side: m.dbl ? THREE.DoubleSide : THREE.FrontSide, transparent: !!m.blend, depthWrite: !m.blend, ...(m.blend ? KEEP : m.leafy ? { alphaToCoverage: true, ...LEAF } : {}), uniforms: { ...U, uMap: { value: map || this.blank }, uDet: { value: m.det ? this.tex[m.det] : m.open ? this.tex[m.open] : this.blank }, uNR: { value: m.nr ? this.tex[m.nr] : this.blank }, uTint: { value: new THREE.Vector3(...m.tint) }, uMean: { value: new THREE.Vector3(...(m.mean || m.nature || [1, 1, 1])) }, uTile: { value: m.tile || 1 }, uRough: { value: m.rough }, uMetal: { value: m.metal || 0 }, uBump: { value: m.bump || 0 }, uNTile: { value: m.nt || 1 }, uRV: { value: m.rv || 0 }, uPal: { value: PALETTE }, uNoise: { value: noise() }, uPatch: { value: patches() }, uLen: { value: tile ? tile.len : 1 }, uAlpha: { value: 1 }, uShade: { value: tile ? tile.shade : this.blank }, uLine: { value: tile ? tile.line : this.blank } } });
    if (m.off) { M.polygonOffset = true; M.polygonOffsetFactor = m.off * .5; M.polygonOffsetUnits = m.off * 2; } return M;
  }
  // a material for a stretch of track. Used ones wait here for the next stretch, so no shader is ever built while driving
  borrow(name, tile) { const m = (this.idle[name] ||= []).pop(); if (!m) return this.material(name, tile); m.uniforms.uLen.value = tile.len; m.uniforms.uShade.value = tile.shade; m.uniforms.uLine.value = tile.line; m.uniformsNeedUpdate = true; return m; }
  // one of everything the circuit can show, in the vertex layout the real meshes have
  samples(tile) { const o = [], g = scenery({ v: new Uint32Array(24), idx: new Uint16Array([0, 1, 2]), b: [0, 0, 0, 0, 0, 0] }); for (const n in MATS) { const m = MATS[n], own = m.track || m.car; if (m.land) continue; const L = own ? [this.shared(n), this.material(n, tile)] : [this.shared(n)]; if (own) (this.idle[n] ||= []).push(L[1]); for (const q of L) { const e = this._cells(this._mesh(g, q, [0, 0, 0])); e.frustumCulled = false; if (/^(road_|ground_|kerb_paint|armco_steel|runoff)/.test(n)) e.layers.enable(1); o.push(e); } } return o; }
  shared(name) { return this.mats[name] || (this.mats[name] = this.material(name)); }
  // A mesh is a row of cells, each in full and in a simplified version whose error is far below a pixel where it is used.
  // Every frame only the cells in view are drawn, all in one call. k comes from the file: cells, then x, y, z, radius (dm), triangles full, far.
  _cells(me, k, lv) {
    me.isBatchedMesh = true; me._multiDrawInstances = me._colorsTexture = me.colorTexture = me._matricesTexture = me._indirectTexture = null; const n = k ? k[0] : 1, p = me.position, B = me.geometry.index.array.BYTES_PER_ELEMENT * 3; me._multiDrawStarts = new Int32Array(n); me._multiDrawCounts = new Int32Array(n); me._multiDrawCount = 1; if (!k) { me._multiDrawCounts[0] = me.geometry.index.count; return me; }
    const c = new Float32Array(n * 4), d = new Int32Array(n * 4); let a = 0; for (let i = 0; i < n; i++) { const o = 1 + i * 6; c[i * 4] = k[o] * .1 + p.x; c[i * 4 + 1] = k[o + 1] * .1 + p.y; c[i * 4 + 2] = k[o + 2] * .1 + p.z; c[i * 4 + 3] = k[o + 3] * .1; d[i * 4] = a * B; d[i * 4 + 1] = k[o + 4] * 3; a += k[o + 4]; } const full = a; for (let i = 0; i < n; i++) { const t = k[1 + i * 6 + 5]; d[i * 4 + 2] = t ? a * B : d[i * 4]; d[i * 4 + 3] = t ? t * 3 : d[i * 4 + 1]; a += t; }
    me._multiDrawCounts[0] = full * 3; me.geometry.setDrawRange(0, full * 3); me.cell = { n, c, d, b: me.geometry.index.array.BYTES_PER_ELEMENT, lv: lv && Int32Array.from(lv, v => v * 3) }; me.frustumCulled = false; return me;
  }
  // f: what the camera sees, p: where it is, near: up to where the full version is needed
  cull(f, p, near, layer) {
    const ld = (this.Q.lod || 1) * near / 120, l0 = 20 * ld, l1 = 45 * ld, l2 = 120 * ld, l3 = 300 * ld; near *= this.land?.on ? this.Q.lod || 1 : 1; const P = f.planes, x = p.x, y = p.y, z = p.z, go = G => { for (const me of G.children) { const q = me.cell; if (!q || layer && !(me.layers.mask & layer)) continue; const c = q.c, d = q.d, S = me._multiDrawStarts, N = me._multiDrawCounts; let m = 0, end = -1; const off = q.off; cells: for (let i = 0, o = 0; i < q.n; i++, o += 4) { if (off && off[i]) continue; const X = c[o], Y = c[o + 1], Z = c[o + 2], r = -c[o + 3]; for (let k = 0; k < 6; k++) { const e = P[k], v = e.normal; if (v.x * X + v.y * Y + v.z * Z + e.constant < r) continue cells; } const dx = X - x, dy = Y - y, dz = Z - z; if (q.lv) { const e = Math.sqrt(dx * dx + dy * dy + dz * dz) + r * .5 /* r is negative here */, t = q.lv[i * 5 + (e < l0 ? 0 : e < l1 ? 1 : e < l2 ? 2 : e < l3 ? 3 : 4)]; if (!t) continue; S[m] = d[o]; N[m++] = t; end = -1; continue; } const l = near - r, far = dx * dx + dy * dy + dz * dz > l * l ? 2 : 0, a = d[o + far], t = d[o + far + 1]; if (a === end) N[m - 1] += t; else { S[m] = a; N[m++] = t; } end = a + t * q.b; } me._multiDrawCount = m; me.visible = m > 0; } };
    if (this.land?.on) for (const G of this.land.groups) if (G.visible) go(G); for (const t of this.tiles.values()) if (t.G.visible) go(t.G); for (const G of this.far) if (G.visible) go(G); if (!layer) { if (this.terrain.visible) go(this.terrain); for (const G of this.houses) if (G.visible) go(G); }
  }
  _mesh(g, mat, c, order = 0) { const m = new THREE.Mesh(g, mat); m.position.set(c[0], c[1], c[2]); m.updateMatrix(); m.updateMatrixWorld(true); m.matrixAutoUpdate = false; m.matrixWorldAutoUpdate = false; m.renderOrder = order; return m; }
  _terrain(j) { const C = blocks(j); this.terrain = new THREE.Group(); for (const g of C.g) this.terrain.add(this._cells(this._mesh(scenery(g), this.shared(g.m), C.c, 5), g.k)); this.scene.add(this.terrain); }
  _far(j) { for (const t of j.tiles) { const C = blocks(t), G = new THREE.Group(); for (const g of C.g) G.add(this._cells(this._mesh(scenery(g), this.shared(g.m), C.c, 4), g.k)); G.c = new THREE.Vector3(...C.c); this.far.push(G); this.scene.add(G); } }
  _town(j) { const d = b64(j.data); this.houses = j.tiles.map(t => { const G = new THREE.Group(); for (const g of t.g) { const q = block(d, g); G.add(this._cells(this._mesh(scenery(q), this.shared(g.m), t.c, 4), q.k)); } G.c = new THREE.Vector3(...t.c); this.scene.add(G); return G; }); }
  _sky() {
    const g = new THREE.SphereGeometry(1, 48, 24, 0, Math.PI * 2, 0, Math.PI * .56);
    this.sky = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: true, uniforms: { ...U, uTex: { value: this.skyTex }, uTex2: { value: this.sky2 } }, vertexShader: `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }`,
      defines: { SUNMAP: 1 }, fragmentShader: `precision highp float; precision highp sampler2DShadow; ${LIGHT} varying vec3 vD; uniform sampler2D uTex,uTex2; uniform vec4 uSky2; uniform float uFlash; void main(){ vec3 d=normalize(vD); float az=atan(d.x,-d.z); float sa=atan(uSun.x,-uSun.z); float u=fract((az-sa)/6.2831853+.4993); float e=asin(clamp(d.y,-1.,1.))/1.5707963; vec2 q=vec2(u,1.-max(e,.004)); vec2 dx=dFdx(q),dy=dFdy(q); if(abs(dx.x)>.5)dx.x=0.; if(abs(dy.x)>.5)dy.x=0.; vec3 c=vec3(.5); float l,s=max(dot(d,uSun),0.),s2=s*s,s4=s2*s2,s8=s4*s4,s16=s8*s8,s32=s16*s16; if(uSky2.x<.999){ c=textureGrad(uTex,q,dx,dy).rgb; l=dot(c,vec3(.3,.6,.1)); c=mix(vec3(l),c,1.12)*(.92+1.1*smoothstep(.55,1.,l)); } if(uGlow.r>.001){ c+=uGlow*.05*s8; if(s>.98) c+=uGlow*.9*pow(s,700.)+vec3(28.,25.,20.)*smoothstep(.99992,.99998,s)*(1.-uSky2.x); } c*=1.-.35*uSky2.x; if(uSky2.x>.003){ vec2 q2=vec2(fract(q.x+uSky2.z),q.y); vec2 ex=dFdx(q2),ey=dFdy(q2); if(abs(ex.x)>.5)ex.x=0.; if(abs(ey.x)>.5)ey.x=0.; vec3 o=textureGrad(uTex2,q2,ex,ey).rgb; o=mix(vec3(dot(o,vec3(.3,.6,.1))),o,.8)*vec3(1.65,1.72,1.8)*uSky2.y; c=mix(c,o,smoothstep(0.,1.,uSky2.x*1.5-.5*dot(c,vec3(.3))/(1.+uSky2.x))); } if(uFlash>.001) c+=uFlash*vec3(.75,.85,1.1)*(.35+.65*vn(d.xz*3.+uTime)); vec3 h=uHaze+uGlow*(.22*s4+.35*s32); c=mix(h,c,smoothstep(-.005,.13,d.y)); c=mix(uHaze,c,exp(-max(0.,uFog.x-.0003)*230./max(d.y+.02,.02)));
 // the haze between us and the sky is only bright where the sun reaches it: shafts beside buildings, trees and hills

#ifdef SUNMAP
 if(d.y<.42&&uGlow.r>.02){ float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))),l=0.,L=min(1500.,230./max(d.y+.05,.05)); for(int i=0;i<6;i++) l+=sunTap(uCam+d*(15.+L*(float(i)+j)/6.)); l=1.-l/6.; c-=min(c*.55,(uHaze*.30+uGlow*(.05+.30*s4+.35*s16*s8))*l*(1.-exp(-L*(uFog.x*3.2+.0004)))); }
#endif
 gl_FragColor=vec4(c,1.); }` }));
    this.sky.frustumCulled = false; this.sky.renderOrder = 50; this.sky.layers.enable(1); this.scene.add(this.sky);
  }

  // ---- streaming
  tileAt(s) { return Math.min(NT - 1, Math.floor(s * NT / this.T.N)); }
  span(t) { const N = this.T.N; return [Math.round(t * N / NT), Math.round((t + 1) * N / NT)]; }
  wantTiles(s, dir = 1) { const T = this.T, o = []; for (let t = 0; t < NT; t++) { const [a, b] = this.span(t), ga = T.gap(s, a), gb = T.gap(s, b); const inside = this.tileAt(T.wrap(s)) === t; const ahead = ga >= 0 && ga < (this.Q.half ? 620 : 900), behind = gb <= 0 && gb > -170; if (inside || ahead || behind) o.push([inside ? 0 : ahead ? 1 + ga / 1000 : 2, t]); } return o.sort((a, b) => a[0] - b[0]).map(x => x[1]); }
  async prefetch(s) { await Promise.all(this.wantTiles(s).map(t => this._loadTile(t))); while (this.queue.length) this.pump(1e9); }
  async _loadTile(t) {
    if (this.tiles.has(t) || this.busy.has(t)) return; this.busy.add(t); const nm = String(t).padStart(2, '0');
    try {
      const [C, sw] = await Promise.all([tilePack(`tiles/${nm}.json`), shadePack(`shade/${nm}.webp`)]); let g = sw?.g, rg = sw?.rg; if (!g) { const sh = await fetchBuf(`shade/${nm}.webp`, false), blob = new Blob([sh], { type: 'image/webp' }); const im = await createImageBitmap(blob, { colorSpaceConversion: 'none' });
      const cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height; const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(im, 0, 0); const px = cx.getImageData(0, 0, im.width, im.height).data; g = new Uint8Array(im.width * im.height); for (let i = 0; i < g.length; i++) g[i] = px[i * 4]; cv.width = cv.height = 0; im.close?.(); }
      if (!rg) { rg = new Uint8Array(g.length * 2).fill(255); for (let i = 0; i < g.length; i++) rg[i * 2] = g[i]; } const W = g.length / 256, shade = new THREE.DataTexture(rg, W, 256, THREE.RGFormat); shade.onUpdate = () => { shade.image = { width: W, height: 256 }; shade.onUpdate = null; }; shade.magFilter = THREE.LinearFilter; shade.minFilter = THREE.LinearMipmapLinearFilter; shade.generateMipmaps = true; shade.anisotropy = 4; shade.unpackAlignment = 1; shade.wrapS = shade.wrapT = THREE.ClampToEdgeWrapping; shade.needsUpdate = true;
      const ao = new Uint8Array(W * 192); for (let i = 0; i < ao.length; i++) ao[i] = rg[i * 2 + 1]; const [a, b] = this.span(t), len = b - a, T = this.T, L = new Uint16Array(512 * 4), p0 = {}, p1 = {}, H = THREE.DataUtils.toHalfFloat; let turn = 0; for (let i = 0; i < 256; i++) { const s = a + (i + .5) / 256 * len; const k = Math.abs(T.at(T.lineK, s)); const dv = T.plan ? T.at(T.plan.v, s - 12) - T.at(T.plan.v, s + 12) : 0; L[i * 4] = H(T.at(T.lineS, s)); L[i * 4 + 1] = H(Math.min(1, k * 55 + Math.max(0, dv) * .14)); T.pos(s, 0, p0); T.pos(s, 1, p1); let an = Math.atan2(p1.z - p0.z, p1.x - p0.x); if (i) an += Math.round((turn - an) / 6.2831853) * 6.2831853; turn = an; L.set([H(T.at(T.width, s) / 2), H(T.at(T.wallL, s)), H(T.at(T.wallR, s)), H(an)], 1024 + i * 4); }
      const line = new THREE.DataTexture(L, 256, 2, THREE.RGBAFormat, THREE.HalfFloatType); line.magFilter = line.minFilter = THREE.LinearFilter; line.needsUpdate = true;
      const tile = { t, len, shade, line, G: new THREE.Group(), g, ao, W, a, mats: {}, left: C.g.length, ready: false }; tile.G.visible = false; this.tiles.set(t, tile); this.scene.add(tile.G); for (const q of C.g) this.queue.push([tile, C, q]);
    } finally { this.busy.delete(t); }
  }
  // hand one mesh to the GPU now by drawing it into a single pixel; otherwise a whole tile would arrive in the frame it first shows
  _upload(me) { const r = this.r; if (!r) return; const U1 = this.u1 || (this.u1 = { s: new THREE.Scene(), t: new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: this.Q.msaa, depthBuffer: true, resolveDepthBuffer: false }), c: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) }); U1.s.matrixWorldAutoUpdate = false; me.frustumCulled = false; U1.s.children[0] = me; const was = r.getRenderTarget(); r.setRenderTarget(U1.t); r.render(U1.s, U1.c); r.setRenderTarget(was); U1.s.children.length = 0; me.frustumCulled = true; }
  // turn waiting groups into meshes, a few milliseconds a frame
  pump(ms = 1.2) { const t0 = performance.now(), most = ms > 100 ? 1e12 : 220e3; let sent = 0; while (this.queue.length && sent < most && performance.now() - t0 < ms) { const [tile, C, q] = this.queue.shift(); if (tile.dead) continue; if (this.clip && !tile.land) { this.clip(q, tile, C.c); if (!q.idx.length) { if (--tile.left === 0) { tile.ready = true; tile.G.visible = true; } continue; } } const m = MATS[q.m] || {}; const mat = (m.track || m.car) && !m.land ? tile.mats[q.m] || (tile.mats[q.m] = this.borrow(q.m, tile)) : this.shared(q.m); sent += q.v.byteLength + q.idx.byteLength; const me = this._cells(this._mesh(scenery(q), mat, C.c, m.blend ? 60 : m.off ? 3 : m.track ? 2 : 1), q.k, q.lv); this._upload(me); me.frustumCulled = false; me.name = q.m; if (/^(road_|ground_|kerb_paint|armco_steel|runoff)/.test(q.m)) me.layers.enable(1); tile.G.add(me); if (/^(sign_print|board_print|post_numbers)$/.test(q.m)) { const fr = frames(q); if (fr) { const e = this._cells(this._mesh(scenery(fr), this.shared('sign_steel'), C.c, 1), fr.k); this._upload(e); e.frustumCulled = false; tile.G.add(e); } } if (--tile.left === 0) { tile.ready = true; tile.G.visible = true; this.onTile?.(tile); } } }
  update(s, cam, dt, busy, mirror) {
    if (!busy) this.pump(); if (--this.look < 0 || Math.abs(this.T.gap(s, this.lookS)) > 12) { this.look = this.land ? 24 : 10; this.lookS = s; const want = this.wantTiles(s); for (const t of want) if (!this.tiles.has(t)) this._loadTile(t).catch(() => {});
      for (const [t, o] of this.tiles) if (!want.includes(t)) { const [a, b] = this.span(t); if (this.land || this.T.gap(s, a) > 900 || this.T.gap(s, b) < -420) { o.dead = true; this.scene.remove(o.G); for (const m of o.G.children) m.geometry.dispose(); for (const [n, m] of Object.entries(o.mats)) (this.idle[n] ||= []).push(m); o.shade.dispose(); o.line.dispose(); this.tiles.delete(t); } } }
    // how far you can see: where the haze lets less than 2% through, nothing needs to be drawn. Landscape shapes stay, they end in the same haze as the sky
    const p = cam.position, F = this.far, far = this.sight = Math.min(4000, 4 / U.uFog.value.x), a2 = Math.min(3600, far + 700) ** 2, b2 = Math.min(2600, far + 700) ** 2; if (!this.land) for (const h of this.houses) h.visible = h.c.distanceToSquared(p) < a2; for (let i = 0; i < F.length; i++) { const n = this.tiles.get(i); F[i].visible = !this.land && !(n && n.ready) && F[i].c.distanceToSquared(p) < b2; }
    U.uCam.value.copy(p); U.uTime.value += dt; this.flora.update(cam, busy, mirror);
  }
  // standing water under a tyre, 0-1, from the hollows of the scanned surface
  wetAt(s, d) { if (d < -7.9 || d > 7.9) return 0; s = this.T.wrap(s); const o = this.tiles.get(this.tileAt(s)); if (!o) return 0; const x = Math.min(o.W - 1, Math.max(0, ((s - o.a) * o.W / o.len) | 0)); return o.g[(192 + ((d + 8) * 4 | 0)) * o.W + x] / 255; }
  // the small shadow at the foot of rails, posts and trunks, 1 where there is none
  footAt(s, d) { s = this.T.wrap(s); const o = this.tiles.get(this.tileAt(s)); if (!o || !o.ao) return 1; const x = Math.min(o.W - 1, Math.max(0, ((s - o.a) * o.W / o.len) | 0)), y = Math.min(191, Math.max(0, ((d + 24) * 4) | 0)); return o.ao[y * o.W + x] / 255; }
  // how sunlit is the road at (s, d); used for car light and exposure
  sunAt(s, d) { s = this.T.wrap(s); const o = this.tiles.get(this.tileAt(s)); if (!o) return 1; const x = Math.min(o.W - 1, Math.max(0, ((s - o.a) * o.W / o.len) | 0)), y = Math.min(191, Math.max(0, ((d + 24) * 4) | 0)); return o.g[y * o.W + x] / 255; }

}
