// The GT3 car: full cockpit for the player, two lighter versions for rivals.
import * as THREE from 'three';
import { json, pack, geometry, texture } from './assets.js';
import { KEEP, SUN, U } from './light.js';
import { SPEC } from './physics.js';
import { Arms } from './arms.js';
import { Driver, person } from './person.js';
import { b64 } from './unpack.js';

export const LIVERIES = [['roscorvo', 'Roscorvo #28'], ['alp_green', 'Alp Green'], ['crest', 'Crest'], ['halvorn', 'Halvorn'], ['echo', 'Echo'], ['keldberg', 'Keldberg'], ['dornvek_violet', 'Dornvek Violet'], ['svalbrik', 'Svalbrik'], ['handover', 'Handover'], ['alp_dark', 'Alp Dark']];
const CABIN = 3.6; // eyes adapt to the dark of a cockpit more than a camera would
const NOCOL = [0x8CE0]; // colour that nobody reads need not be saved
const HC = .455, ZO = -.068; // model origin relative to the centre of gravity
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

export class Garage {
  async init(renderer, world, Q) {
    this.world = world; this.Q = Q; this.spare = []; const T = this.t = {}, J = []; const tx = (n, o) => J.push(texture(`car/${n}`, o).then(t => T[n.replace(/\..*/, '')] = t)), lin = { srgb: false };
    for (const n of ['lc_weave_colour', 'lc_details_colour', 'lc_print_colour', 'lc_exterior_colour', 'lc_twill_colour', 'lc_wheel_colour', 'lc_suede_colour', 'lc_knit_colour', 'lc_flock_colour', 'lc_tyre_colour', 'lc_exterior_disc_colour', 'lc_bay_colour', 'honeycomb']) tx(n + '.webp', { aniso: 4, keep: n === 'lc_wheel_colour' });
    for (const n of ['lc_weave_normal', 'lc_details_normal', 'lc_details_rough', 'lc_exterior_normal', 'lc_exterior_rough', 'lc_twill_normal', 'lc_wheel_normal', 'lc_wheel_rough', 'lc_suede_normal', 'lc_tyre_normal', 'lc_exterior_disc_normal', 'lc_exterior_disc_rough', 'lc_bay_normal', 'lc_bay_rough']) tx(n + '.webp', lin);
    tx('paint_shade.webp', { srgb: false, one: true }); tx('water.webp', { srgb: false, squeeze: true, aniso: 4 }); tx('ground.webp', { srgb: false, repeat: false, mips: false }); tx('plain_colours.png', { mips: false }); tx('plain_finish.png', { mips: false, srgb: false }); for (const n of ['suit_l', 'suit_r', 'glove_c', 'driver', 'helmet']) tx(n + '.webp', { aniso: 4 }); for (const n of ['suit_n', 'glove_n', 'helmet_n', 'helmet_r']) tx(n + '.webp', lin); let pb, rb; J.push(json('car/driver.json').then(b => this.man = person(b)), json('car/arms.json').then(b => this.armData = b), json('car/cabin.json').then(b => this.airData = b), json('car/player.json').then(b => pb = b), json('car/rival.json').then(b => rb = b)); await Promise.all(J);
    for (const n of ['plain_colours', 'plain_finish']) { T[n].magFilter = T[n].minFilter = THREE.NearestFilter; }
    // eight baked bytes a vertex: light from the sky, from the road, how much sky is mirrored towards the driver, and sunlight bounced inside
    const car = b => pack(b, false).g.map(g => { const G = geometry(g, true); G.deleteAttribute('tone'); G.setAttribute('bk0', new THREE.BufferAttribute(g.ex, 4, true)); G.setAttribute('bk1', new THREE.BufferAttribute(new Int8Array(g.col.buffer), 4, true)); G.lists = g.x; return [g.m, G]; });
    this.pg = car(pb); this.rg = car(rb); const take = (L, n) => { const i = L.findIndex(q => q[0] === n), g = L.splice(i, 1)[0][1]; for (const k of ['normal', 'uv', 'bk0', 'bk1']) g.deleteAttribute(k); return g; }; this.shade = { car: take(this.rg, '2|body|shadow'), shell: take(this.pg, 'SHADE|static'), wheel: take(this.pg, 'SHADE|wheel') };
    // the light in the cabin air, on a grid of 16 x 10 x 12 points
    { const a = this.airData, n = a.n; this.air = a.g.map(x => { const t = new THREE.Data3DTexture(b64(x), ...n); t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t; }); }
    for (const [, g] of [...this.pg, ...this.rg]) { g.setAttribute('normal', new THREE.BufferAttribute(three4(g.attributes.normal.array), 3, true)); }
    this.livery = {}; this.white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this.white.needsUpdate = true;
  }
  // reflections on paint and glass: the current sky above a dark tree line
  _env(renderer) {
    if (!this.pm) {
      this.pm = new THREE.PMREMGenerator(renderer); const s = this.es = new THREE.Scene(), W = this.world, src = W.sky.material; const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: src.uniforms, vertexShader: `varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`, fragmentShader: src.fragmentShader.replace('vec3(28.,25.,20.)', 'vec3(5.,4.4,3.6)') }), sky = new THREE.Mesh(W.sky.geometry, m); sky.scale.setScalar(50); s.add(sky);
      s.add(new THREE.Mesh(new THREE.SphereGeometry(40, 64, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, uniforms: U, vertexShader: `varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`, fragmentShader: `precision highp float; varying vec3 d; uniform vec3 uSky,uSunCol; uniform float uWet; float h(float x){return fract(sin(x*91.7)*437.5);} float n(float x){float i=floor(x),f=fract(x);return mix(h(i),h(i+1.),f*f*(3.-2.*f));} void main(){ vec3 v=normalize(d); float a=atan(v.x,v.z)*9.; float t=.12+.16*n(a)+.06*n(a*4.1)+.03*n(a*13.); float w=smoothstep(t+.012,t-.012,v.y); float k=(uSky.g*.75+uSunCol.g*.17); vec3 c=mix(vec3(.16,.165,.15),vec3(.040,.060,.022),smoothstep(-.12,.0,v.y)); c=mix(vec3(.17,.17,.165)*(1.-.4*uWet),c,smoothstep(-.75,-.35,v.y)); gl_FragColor=vec4(c*k,w); }` })));
    }
    return this.pm.fromScene(this.es, 0, .1, 100).texture;
  }
  // one set of reflections for each kind of sky, all made while loading: making them during a lap cost a stutter every time the weather moved
  skies(renderer, wx) { const v = wx.v, keep = v.slice(), fl = wx.flash; wx.flash = 0; this.sets = [[.10, 0], [.56, 0], [.77, 0], [.96, 0], [.92, 1]].map(([c, f]) => { v[0] = c; v[1] = v[4] = 0; v[2] = f; wx.apply(0); return this._env(renderer); }); keep.forEach((x, i) => v[i] = x); wx.flash = fl; wx.apply(0); this.pick(wx); }
  pick(wx) { const o = wx.over, k = wx.v[2] > .55 ? 4 : o < .17 ? 0 : o < .52 ? 1 : o < .85 ? 2 : 3; this.dim = 1 - .7 * wx.v[4]; if (this.sets[k] === this.env) return; this.env = this.sets[k]; for (const m of this.all || []) m.envMap = this.env; }
  // every car material shares: baked tree shade projected onto the body, haze, and a mask bit in alpha for the blur pass
  patch(m, cu, glass) {
    const kind = glass ? '' : m.userData.grid ? 'GRID' : m.userData.cab ? 'CAB' : 'OUT'; if (kind) m.defines = { ...(m.defines || {}), [kind]: 1, ...(kind === 'GRID' ? { CAB: 1 } : {}) };
    if (glass) Object.assign(m, KEEP); (this.all ||= new Set()).add(m); m.addEventListener('dispose', () => this.all.delete(m)); m.envMap = this.env; m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, cu, { uG0: { value: this.air[0] }, uG1: { value: this.air[1] }, uG2: { value: this.air[2] }, uCarSh: U.uCarSh, uCarShM: U.uCarShM, uShK: U.uShK, uSunV: { value: SUN }, uCam2: U.uCam, uFog2: U.uFog, uHaze2: U.uHaze, uWet: U.uWet, uDull: U.uDull, uPao: { value: this.t.paint_shade }, uDrops: { value: this.t.water } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP;
#ifdef CAB
varying vec3 vE; varying float vRo; uniform vec3 uSkyE,uRoadE,uSunE; uniform vec2 uSunC;
float bounced(float c0,vec4 k){ return max(0.,c0*c0+dot(k,vec4(uSunC.y,uSunC.x,uSunC.y*uSunC.y-uSunC.x*uSunC.x,2.*uSunC.x*uSunC.y)))*${this.airData.scale.toFixed(3)}; }
#endif
#ifdef GRID
precision highp sampler3D; uniform sampler3D uG0,uG1,uG2; uniform mat4 uToCar;
#endif
#if defined(OUT)||defined(CAB)
attribute vec4 bk0,bk1;
#endif
#ifdef OUT
varying float vAO;
#endif
#ifdef PAO
varying vec3 vOP,vON;
#endif`).replace('#include <fog_vertex>', `{ vec4 wp=vec4(transformed,1.);
#ifdef USE_INSTANCING
 wp=instanceMatrix*wp;
#endif
 vWP=(modelMatrix*wp).xyz; }
#ifdef GRID
 { vec3 n=normalize(mat3(uToCar)*inverseTransformDirection(transformedNormal,viewMatrix)); vec3 g=((uToCar*vec4(vWP,1.)).xyz+n*.05-vec3(${this.airData.lo}))/vec3(${this.airData.size.map(x => x.toFixed(2))}); vec4 a=textureLod(uG0,g,0.),b=textureLod(uG1,g,0.),c=textureLod(uG2,g,0.); float s=a.x*a.x*max(.12,1.+2.*dot(a.yzw*2.-1.,n))+.010; float own=SELF; vE=(uSkyE*s+uRoadE*b.x*b.x*(1.-.6*n.y)+uSunE*bounced(b.z,c*2.-1.))*own; vRo=min(1.,s*2.2)*own; }
#elif defined(CAB)
 vE=uSkyE*(bk0.x*bk0.x+.010*step(.004,bk0.x))+uRoadE*bk0.y*bk0.y+uSunE*bounced(bk0.w,bk1); vRo=bk0.z;
#endif
#ifdef OUT
 vAO=(bk0.x*bk0.x+bk0.y*bk0.y)*1.18;
 // a wheel turns, its arch does not: the baked light of each ring is brighter at the road and darker under the wing
 if(bk1.w>.5){ vec3 r=transformed;
#ifdef USE_INSTANCING
  r=mat3(instanceMatrix)*r;
#endif
  vAO+=bk1.x*1.18*(mat3(modelMatrix)*r).y*2.9; }
 vAO=clamp(vAO,0.,1.);
#ifdef PAO
 vOP=position; vON=normal;
 if(bk1.z<.5) vAO=2.; // this corner reads the shading map
#endif
#endif
`.replace('SELF', m.userData.grid === 2 ? '1.' : 'bk0.x*bk0.x'));
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP;
#ifdef CAB
varying vec3 vE; varying float vRo; uniform vec3 uWin;
#endif
#ifdef OUT
varying float vAO;
#endif
uniform float uDull; float gOcc=1.,gSun=1.;
uniform vec3 uSunV,uCam2,uHaze2; uniform vec2 uFog2; uniform sampler2D uShd; uniform vec4 uCP,uCT; uniform vec2 uCL; uniform float uEnvK,uWet,uWho;
#ifdef PAO
uniform sampler2D uPao,uDrops; uniform vec4 uSkin; uniform mat4 uToCar; varying vec3 vOP,vON; float gDirt=0.;
// what the weather and the road leave on the paint. uSkin: water, dirt, how far water has run back and down
void skin(inout vec3 n,inout vec3 cn,inout vec3 col,inout float rough,inout float metal){
 vec3 an=abs(vON); bool top=an.y>.55,side=!top&&an.x>an.z; vec2 u=top?vOP.xz:side?vOP.zy:vOP.xy; vec4 a=texture2D(uDrops,u*3.7);
 if(uSkin.y>.01){ // dust and brake dirt: low down, behind the wheels, at the tail; rain turns it into a dark film
  vec2 f=vec2(vOP.z-.78,vOP.y-.30),b=vec2(vOP.z+1.86,vOP.y-.34); float m=.10+.85*(1.-smoothstep(.22,.82,vOP.y))+.55*smoothstep(-1.5,-2.2,vOP.z)+.9*step(.6,abs(vOP.x))*(exp(-dot(f,f)*9.)+exp(-dot(b,b)*9.)); vec2 sp=side?vec2(vOP.z*.55+vOP.y*.9,vOP.y*1.9):u*.8; float big=smoothstep(.28,.72,texture2D(uDrops,sp*.23).a*.45+texture2D(uDrops,sp*.07+.31).a*.55),fleck=smoothstep(.55,.95,texture2D(uDrops,sp*.9).b*texture2D(uDrops,sp*.31+.5).a*1.6); m*=.30+.75*big+.55*a.a*a.a; m+=fleck*.55*(1.-smoothstep(.25,.95,vOP.y)); m=clamp(m*uSkin.y,0.,.86); gDirt=m; float near=step(.6,abs(vOP.x))*min(1.,exp(-dot(f,f)*7.)+exp(-dot(b,b)*7.)); col=mix(col,mix(mix(vec3(.088,.071,.050),vec3(.030,.027,.024),near*.8),vec3(.034,.029,.023),uWet),m); rough=mix(rough,mix(.92,.55,uWet),m); metal*=1.-m; }
 if(uSkin.x>.01){ vec2 q=top?vec2(vOP.x*9.5,vOP.z*1.25+uSkin.z):side?vec2(vOP.y*9.5+vOP.z*1.1,vOP.z*1.25+uSkin.z):vec2(vOP.x*9.5,vOP.y*1.25+uSkin.w); vec4 s=texture2D(uDrops,q); float w=uSkin.x,run=s.b*smoothstep(.35,.9,w)*(top?.45:.9),bead=a.b*(1.-run)*min(1.,w*1.4);
  vec2 g=(a.rg*2.-1.)*bead*1.5+vec2((s.r*2.-1.)*1.5,(s.g*2.-1.)*.35)*run; vec3 o=top?vec3(g.x,0.,g.y):side?vec3(0.,g.y,g.x):vec3(g,0.); if(side) o=vec3(0.,(a.g*2.-1.)*bead*1.5+(s.r*2.-1.)*1.5*run,(a.r*2.-1.)*bead*1.5+(s.g*2.-1.)*.35*run); vec3 v=(viewMatrix*vec4(o*mat3(uToCar),0.)).xyz; cn=normalize(cn+v); n=normalize(n+v*.4); float wet=max(bead,run); col*=1.-.22*wet; rough=mix(rough,.16,wet*.6); gDirt*=1.-.7*wet; } }
#endif
#if defined(CAST)||defined(CAB)
uniform highp sampler2DShadow uCarSh; uniform mat4 uCarShM; uniform vec2 uShK;
float carCast(vec3 n){ if(uShK.x<.5) return 1.; vec3 q=(uCarShM*vec4(vWP+n*.028,1.)).xyz*.5+.5; if(q.x<.01||q.x>.99||q.y<.01||q.y>.99) return 1.; q.z-=.0007; float s=0.; for(int i=0;i<5;i++){ float f=float(i),a=f*2.39996; s+=texture(uCarSh,vec3(q.xy+vec2(cos(a),sin(a))*sqrt(f*.25)*uShK.y*1.1,q.z)); } return s*.2; }
#endif
#ifdef CAB
uniform highp sampler2DShadow uCab; uniform mat4 uCabM; uniform float uCabK;
// sunlight that really gets in through the windows, past the roof, pillars and cage
float cabin(vec3 n){ if(uCabK<.01) return carCast(n); // from outside: the shadow of roof and cage that the car throws on the road as well
 vec3 q=(uCabM*vec4(vWP+n*.004,1.)).xyz*.5+.5; if(q.x<.01||q.x>.99||q.y<.01||q.y>.99) return 1.; q.z-=.0011; float s=0.; for(int i=0;i<7;i++){ float f=float(i),a=f*2.39996; s+=texture(uCab,vec3(q.xy+vec2(cos(a),sin(a))*sqrt(f/6.)*.0021,q.z)); } return mix(1.,s/7.,uCabK); }
#endif
float carSun(){ float h=max(0.,vWP.y-uCP.y); vec2 q=vWP.xz-uSunV.xz/uSunV.y*h-uCP.xz; float s=uCT.z+dot(q,uCT.xy), d=uCT.w+dot(q,vec2(-uCT.y,uCT.x)); return textureLod(uShd,vec2((s-uCL.x)/uCL.y,clamp((d+24.)*4.,.5,191.)/256.),1.).r; }`)
        .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); gSun=carSun(); directLight.color*=gSun;\n#ifdef OUT\n directLight.color*=clamp(dot(geometryNormal,directLight.direction)*1.1+2.*gOcc*gOcc-.85,0.,1.);\n#endif\n#ifdef CAST\n if(dot(directLight.color,vec3(1.))>.01){ float c=carCast(normalize(cross(dFdx(vWP),dFdy(vWP)))); directLight.color*=c; gSun*=c; }\n#endif\n#ifdef OUT\n gSun*=clamp(dot(geometryNormal,directLight.direction)*3.,0.,1.);\n#endif\n#ifdef CAB\n directLight.color*=cabin(normalize(cross(dFdx(vWP),dFdy(vWP))));\n#endif\n'))
        .replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace('iblIrradiance += getIBLIrradiance( geometryNormal );', `
#ifdef CAB
 // baked light; the grain of cloth and carbon still catches what comes in through the windscreen
 iblIrradiance += vE*max(.3,1.+1.2*dot(normal-nonPerturbedNormal,(viewMatrix*vec4(uWin,0.)).xyz));
#else
 iblIrradiance += getIBLIrradiance( geometryNormal );
#endif`) + `
#ifdef CAB
 radiance=radiance*uEnvK*vRo+vE*.10*(1.-vRo);
#else
 iblIrradiance*=uEnvK; radiance*=uEnvK;
#endif
#ifdef USE_CLEARCOAT
 clearcoatRadiance*=uEnvK;
#endif
#ifdef OUT
 // what hides the sky from a gap, a vent or the inside of an arch hides it from the light there and from the reflections, wet ones too
 { float dull=(1.-gSun*(1.-uDull))*mix(.45,1.,uDull), o=max(gOcc*mix(1.,.52+.48*gOcc,dull),.035), nv=clamp(dot(geometryNormal,geometryViewDir),0.,1.), so=clamp(sqrt(nv+o)-1.+o,0.,1.), was=min(1.,gOcc*1.15+.12), k=.35+.65*dull;
  iblIrradiance*=o; radiance*=mix(was,mix(so,o,min(1.,material.roughness*3.)),k);
#ifdef USE_CLEARCOAT
  clearcoatRadiance*=mix(was,so,k)*mix(1.,.6+.4*gOcc,uWet);
#endif
 }
#endif`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor*=1.-.45*uWet;\n#ifdef PAO\n gOcc=vAO>1.5?texture2D(uPao,vMapUv).r:min(vAO,1.);\n#elif defined(OUT)\n gOcc=vAO;\n#endif')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef PAO\n if(uSkin.x+uSkin.y>.01) skin(normal,clearcoatNormal,diffuseColor.rgb,roughnessFactor,metalnessFactor);\n#endif')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef PAO\n material.clearcoat*=1.-gDirt*.9; material.clearcoatRoughness=mix(material.clearcoatRoughness,.6,gDirt);\n#endif')
        .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n { float l=length(vWP-uCam2); gl_FragColor.rgb=mix(gl_FragColor.rgb,uHaze2,1.-exp(-l*uFog2.x*.9)); ${glass ? '' : 'gl_FragColor.a=uWho<.5?-(64.+min(.5/gl_FragCoord.w,63.)):-(4096.*uWho+64.*clamp(log2(1./gl_FragCoord.w),0.,7.9));'} }`);
    }; if (m.userData.cab) m.defines = { ...(m.defines || {}), CAB: 1 }; else if (!glass) m.defines = { ...(m.defines || {}), CAST: 1 }; m.customProgramCacheKey = () => 'car' + (glass ? 'g' : '') + (m.userData.cab ? 'c' : '') + (m.userData.grid || ''); return m;
  }
  // uWho: 0 your own car, 1 to 7 the rivals. With it and the distance, the motion blur knows which car it is looking at
  uniforms() { return { uWho: { value: 0 }, uSkin: { value: new THREE.Vector4() }, uShd: { value: this.white }, uCP: { value: new THREE.Vector4() }, uCT: { value: new THREE.Vector4(1, 0, 0, 0) }, uCL: { value: new THREE.Vector2(0, 1) }, uEnvK: { value: 1 }, uCab: { value: null }, uCabM: { value: new THREE.Matrix4() }, uCabK: { value: 0 }, uSkyE: { value: new THREE.Vector3() }, uRoadE: { value: new THREE.Vector3() }, uSunE: { value: new THREE.Vector3() }, uSunC: { value: new THREE.Vector2(0, 1) }, uWin: { value: new THREE.Vector3(0, 1, 0) }, uToCar: { value: new THREE.Matrix4() } }; }
  async paint(name, big) { const k = (big ? 'L_' : 'l_') + name; return this.livery[k] ||= Promise.all([texture(`car/${k}.webp`, { aniso: big ? 6 : 2, keep: true }), texture(`car/f_${name}.webp`, { srgb: false })]); }
  mats(cu, paint, rival) {
    const T = this.t, S = o => this.patch(new THREE.MeshStandardMaterial(o), cu), I = o => { const m = new THREE.MeshStandardMaterial(o); m.userData.cab = !rival; return this.patch(m, cu); }, P = (o, g) => this.patch(new THREE.MeshPhysicalMaterial(o), cu, g), n2 = (x) => new THREE.Vector2(x, x); const M = {};
    const body = o => { const m = new THREE.MeshPhysicalMaterial(o); m.defines = { ...m.defines, PAO: 1 }; return this.patch(m, cu); }; M.body_paint_primary = body({ map: paint[0], roughnessMap: paint[1], metalnessMap: paint[1], clearcoatMap: paint[1], roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: .035, envMapIntensity: 1 });
    const plain = { map: T.plain_colours, roughnessMap: T.plain_finish, metalnessMap: T.plain_finish, roughness: 1, metalness: 1 }; M.plain_colours = S(plain); M.interior_plain_colours = rival ? M.plain_colours : I(plain);
    M.carbon_fibre = S({ map: T.lc_weave_colour, normalMap: T.lc_weave_normal, normalScale: n2(.5), roughness: .34, metalness: 0 }); M.tyre_rubber = S({ map: T.lc_tyre_colour, normalMap: T.lc_tyre_normal, roughness: .86, metalness: 0 });
    M.dark = S({ color: 0x0b0b0c, roughness: .7, metalness: 0 }); const lens = o => P({ clearcoat: 1, clearcoatRoughness: .02, metalness: 0, ...o });
    M.lc_headlight_lens = lens({ color: new THREE.Color(.13, .15, .17), roughness: .04, emissive: new THREE.Color(1, .97, .9), emissiveIntensity: 5 }); M.lc_headlight_ring = lens({ color: new THREE.Color(.62, .65, .68), roughness: .28 }); M.lc_side_marker = lens({ color: new THREE.Color(.62, .2, .01), roughness: .15 }); M.lc_hazard_ends = lens({ color: new THREE.Color(.6, .19, .01), roughness: .14 });
    M.lc_brakelight_blocks = lens({ color: new THREE.Color(.3, .007, .006), roughness: .14, emissive: new THREE.Color(1, .05, .03), emissiveIntensity: .5 }); M.lc_taillight_ring = lens({ color: new THREE.Color(.46, .01, .008), roughness: .16, emissive: new THREE.Color(1, .04, .03), emissiveIntensity: 1.1 }); M.lc_rain_light_lens = lens({ color: new THREE.Color(.2, .006, .005), roughness: .12, emissive: new THREE.Color(1, .05, .03), emissiveIntensity: 0 });
    M.lamp_cover_glass = this.patch(new THREE.MeshStandardMaterial({ color: new THREE.Color(.02, .022, .025), roughness: .03, metalness: 0, transparent: true, opacity: .2, depthWrite: false }), cu, true);
    M.glass = rival ? this.patch(new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: .04, metalness: 0, transparent: true, opacity: .34, depthWrite: false }), cu, true) : null; if (rival) { M.glassFar = S({ color: 0x07090c, roughness: .06, metalness: 0 }); return M; }
    M.glass_window_tint = this.patch(new THREE.MeshStandardMaterial({ color: 0x06080a, roughness: .03, metalness: 0, transparent: true, opacity: .34, depthWrite: false }), cu, true); M.glass_window_clear = this.patch(new THREE.MeshStandardMaterial({ color: 0x06080a, roughness: .03, metalness: 0, transparent: true, opacity: .07, depthWrite: false }), cu, true);
    M.exterior_details = S({ map: T.lc_exterior_colour, normalMap: T.lc_exterior_normal, roughnessMap: T.lc_exterior_rough, metalnessMap: T.lc_exterior_rough, roughness: 1, metalness: 1, alphaTest: .5 }); M.grille_mesh_sheet = M.interior_grille_mesh_sheet = S({ map: T.honeycomb, alphaTest: .4, roughness: .6, side: THREE.DoubleSide }); M.brake_disc_iron = S({ map: T.lc_exterior_disc_colour, normalMap: T.lc_exterior_disc_normal, roughnessMap: T.lc_exterior_disc_rough, metalnessMap: T.lc_exterior_disc_rough, roughness: 1, metalness: 1, emissive: new THREE.Color(1, .16, .02), emissiveIntensity: 0 });
    M.interior_details = I({ map: T.lc_details_colour, normalMap: T.lc_details_normal, roughnessMap: T.lc_details_rough, metalnessMap: T.lc_details_rough, roughness: 1, metalness: 1 }); M.bay_details = S({ map: T.lc_bay_colour, normalMap: T.lc_bay_normal, roughnessMap: T.lc_bay_rough, metalnessMap: T.lc_bay_rough, roughness: 1, metalness: 1 }); M.interior_print = I({ map: T.lc_print_colour, roughness: .6, metalness: 0 }); M.interior_flock = I({ map: T.lc_flock_colour, roughness: .97, metalness: 0 }); M.seat_cloth = I({ map: T.lc_knit_colour, roughness: .95, metalness: 0 }); M.interior_carbon = I({ map: T.lc_twill_colour, normalMap: T.lc_twill_normal, normalScale: n2(.5), roughness: .42, metalness: 0 });
    M.interior_steer_print = I({ map: T.lc_wheel_colour, normalMap: T.lc_wheel_normal, roughnessMap: T.lc_wheel_rough, roughness: 1, metalness: 0 }); M.interior_grip_suede = I({ map: T.lc_suede_colour, normalMap: T.lc_suede_normal, roughness: .93, metalness: 0 });
    return M;
  }
  async player(name) { const c = new PlayerCar(this, await this.paint(name, true)); return c; }
  // rivals are built once and repainted for every race
  async rival(name) { const p = await this.paint(name, false), c = this.spare.pop(); if (!c) return new RivalCar(this, p); const M = c.M.body_paint_primary; if (M.map !== p[0]) { M.map = p[0]; M.roughnessMap = M.metalnessMap = M.clearcoatMap = p[1]; } return c; }
  async repaint(v, name) { const p = await this.paint(name, false), M = v.M.body_paint_primary; if (M.map !== p[0]) { M.map = p[0]; M.roughnessMap = M.metalnessMap = M.clearcoatMap = p[1]; } }
  // the big paint of cars no longer shown
  forget(name) { for (const k in this.livery) if (k[1] === '_' && k[0] === 'L' && k !== 'L_' + name) { this.livery[k].then(p => p.forEach(t => t.dispose())); delete this.livery[k]; } }
}
function three4(a) { const n = a.length / 4, o = new Int8Array(n * 3); for (let i = 0; i < n; i++) { o[i * 3] = a[i * 4]; o[i * 3 + 1] = a[i * 4 + 1]; o[i * 3 + 2] = a[i * 4 + 2]; } return o; }

// several copies of a mesh baked into one, so they cost one draw call
function merged(parts) {
  let nv = 0, ni = 0; for (const [g] of parts) { nv += g.attributes.position.count; ni += g.index.count; } const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), UV = new Float32Array(nv * 2), I = new Uint32Array(ni), v = V3(0, 0, 0), m3 = new THREE.Matrix3(); let a = 0, b = 0;
  for (const [g, m] of parts) { const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, ix = g.index; m3.setFromMatrix4(m); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m).toArray(P, (a + i) * 3); v.fromBufferAttribute(n, i).applyMatrix3(m3).toArray(N, (a + i) * 3); if (u) { UV[(a + i) * 2] = u.getX(i); UV[(a + i) * 2 + 1] = u.getY(i); } } for (let i = 0; i < ix.count; i++) I[b + i] = ix.getX(i) + a; a += p.count; b += ix.count; }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.BufferAttribute(N, 3)); G.setAttribute('uv', new THREE.BufferAttribute(UV, 2)); const k0 = new Uint8Array(nv * 4), k1 = new Int8Array(nv * 4); for (let i = 0; i < nv; i++) k0[i * 4] = 170; G.setAttribute('bk0', new THREE.BufferAttribute(k0, 4, true)); G.setAttribute('bk1', new THREE.BufferAttribute(k1, 4, true)); G.setIndex(new THREE.BufferAttribute(I, 1)); return G;
}
const wheelAt = (s) => new THREE.Matrix4().compose(V3(...s), new THREE.Quaternion().setFromAxisAngle(V3(0, 1, 0), s[0] < 0 ? Math.PI : 0), V3(1, 1, 1));

// The same mesh with a shorter list of triangles, sharing everything else. Empty lists are not drawn at all.
function views(me, names) {
  const G = me.geometry, L = G.lists; me.views = { all: G }; if (!L) return; for (const k of names) { if (!L[k]) continue; if (!L[k].length) { me.views[k] = null; continue; } const g = new THREE.BufferGeometry(); for (const a in G.attributes) g.setAttribute(a, G.attributes[a]); g.setIndex(new THREE.BufferAttribute(L[k], 1)); g.boundingSphere = G.boundingSphere; me.views[k] = g; }
}
function look(list, k) { for (const me of list) { const g = k in me.views ? me.views[k] : me.views.all; me.visible = !!g; if (g) me.geometry = g; } }
class CarView {
  base(gar) { this.gar = gar; this.cu = gar.uniforms(); this.cu.uCab.value = gar.cab; /* a shadow sampler must never be without a shadow map, or the driver refuses the whole draw call */ this.root = new THREE.Group(); this.root.matrixAutoUpdate = false; this.model = new THREE.Group(); this.model.position.set(0, -HC, ZO); this.root.add(this.model); this.sunK = 1; this.brakeK = 0; this.p0 = V3(0, 0, 0); this.q = new THREE.Quaternion(); }
  // world matrices for the groups given, parents first
  settle(...groups) { const r = this.root, m = this.model; r.matrixWorld.copy(r.matrix); m.matrixWorld.multiplyMatrices(r.matrix, m.matrix); for (const g of groups) g.updateMatrixWorld(true); }
  light(car, dt) { // tell the shaders where on the lap this car is
    const w = this.gar.world, T = car.T, t = w.tiles.get(w.tileAt(car.s)), u = this.cu; const s = w.sunAt(car.s, car.d); this.sunK += (s - this.sunK) * Math.min(1, dt * 7); { const k = U.uSky.value, sc = U.uSunCol.value, open = (.72 + .28 * this.sunK) * (1 + .3 * (this.gar.over || 0)) * 1.9478 * CABIN, su = this.sunK * (1 - U.uCloud.value.x * .5) * CABIN, R = car.R, x = SUN.x * R[0] + SUN.y * R[3] + SUN.z * R[6], z = SUN.x * R[2] + SUN.y * R[5] + SUN.z * R[8], l = Math.hypot(x, z) || 1; u.uSkyE.value.set(k.r * open, k.g * open, k.b * open); u.uRoadE.value.set((k.r * open + sc.r * su * .5) * .11, (k.g * open + sc.g * su * .5) * .115, (k.b * open + sc.b * su * .5) * .10); u.uSunE.value.set(sc.r * su, sc.g * su, sc.b * su); u.uSunC.value.set(x / l, z / l); u.uWin.value.set(R[2] * .75 + R[1] * .66, R[5] * .75 + R[4] * .66, R[8] * .75 + R[7] * .66); }
    u.uEnvK.value = (.50 + .55 * this.sunK) * (1 + .55 * (this.gar.over || 0)) * (this.gar.dim ?? 1); if (t) { u.uShd.value = t.shade; u.uCL.value.set(t.a, t.len); } u.uCP.value.set(car.p[0], car.p[1] - HC, car.p[2], 0); u.uCT.value.set(car.lap.tx, car.lap.tz, car.s, car.d);
    { const k = u.uSkin.value, wet = this.gar.wetness || 0, v = Math.max(0, car.vx); k.x = wet; k.y = car.dirt || 0; k.z = (k.z + dt * (.06 + v * .016)) % 1; k.w = (k.w + dt * (.16 + v * .002)) % 1; }
    const p = car.p, q = car.q; this.root.matrix.compose(this.p0.set(p[0], p[1], p[2]), this.q.set(q[0], q[1], q[2], q[3]), ONE); u.uToCar.value.multiplyMatrices(this.root.matrix, this.model.matrix).invert();
    this.brakeK += ((car.inp.brake > .05 ? 1 : 0) - this.brakeK) * Math.min(1, dt * 22); this.M.lc_brakelight_blocks.emissiveIntensity = .5 + this.brakeK * 9;
  }
}
const ONE = V3(1, 1, 1);
// parts that never move inside the car keep the matrix they were built with
function still(root, moving) { root.traverse(o => { if (o === root) return; o.updateMatrix(); if (!moving.includes(o)) o.matrixAutoUpdate = false; }); }

export class PlayerCar extends CarView {
  constructor(gar, paint) {
    super(); this.base(gar); this.isPlayer = true; const M = this.M = gar.mats(this.cu, paint, false); this.ext = new THREE.Group(); this.int = new THREE.Group(); this.steer = new THREE.Group(); this.steer.position.set(.37, .765, -.03); this.steer.quaternion.set(.1305, 0, 0, .9914); this.sq = this.steer.quaternion.clone(); this.hub = {}; this.wheel = {}; this.wiper = new THREE.Group(); this.wiper.position.set(.045, .8556, .7159); this.wq = new THREE.Quaternion(.2143, -.0851, -.0188, .9729); this.wiper.quaternion.copy(this.wq); this.model.add(this.wiper); this.model.add(this.ext, this.int, this.steer);
    // live screens, kept in ordinary memory: reading a canvas back from the GPU stalls it
    const scr = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true, alpha: false }), t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return [x, t]; }; [this.dashC, this.dashT] = scr(640, 480);[this.whC, this.whT] = scr(512, 298); const em = t => gar.patch(new THREE.MeshStandardMaterial({ color: 0x010101, roughness: .22, metalness: 0, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 1.5 }), this.cu); M.dash_lcd_page = em(this.dashT); M.INT_DISPLAY = em(this.whT);
    this.led = new Uint8Array(20 * 4).fill(255); this.ledT = new THREE.DataTexture(this.led, 20, 1); this.ledT.colorSpace = THREE.NoColorSpace; M.lc_rev_led = gar.patch(new THREE.MeshStandardMaterial({ color: 0x0c0c0c, roughness: .25, emissive: 0xffffff, emissiveMap: this.ledT, emissiveIntensity: 5 }), this.cu);
    this.mirrorT = new THREE.WebGLRenderTarget(512, 192, { type: THREE.HalfFloatType, samples: 0 }); this.mirMats = [];
    for (const [k, g] of gar.pg) {
      const [part, mat] = k.split('|'); let m = M[mat] || M.dark;
      if (/^MIRROR/.test(part)) { m = this._mirror(g, +part.slice(-1)); } const me = new THREE.Mesh(g, m); me.name = k; if (m.transparent) { me.renderOrder = 70; me.layers.set(2); } // layer 2: glass, drawn after the world
      if (part === 'body') this.ext.add(me); else if (part === 'int' || part === 'REVLED_COWL') this.int.add(me); else if (/^MIRROR_0/.test(part)) this.int.add(me); else if (/^MIRROR/.test(part)) { this.ext.add(me); (this.outer ||= []).push([me, m]); } else if (part === 'WIPER') this.wiper.add(me); else if (part === 'STEER' || part === 'REVLED_WHEEL') this.steer.add(me);
      else { const id = part.slice(-2), kind = part.startsWith('HUB') ? 'hub' : 'wheel'; let G = this[kind][id]; if (!G) { G = this[kind][id] = new THREE.Group(); this.model.add(G); } G.add(me); }
    }
    for (const id of ['LF', 'RF', 'LR', 'RR']) { const x = (id[0] === 'L' ? 1 : -1) * (id[1] === 'F' ? .85 : .845), z = id[1] === 'F' ? 1.35 : -1.35; for (const k of ['hub', 'wheel']) if (this[k][id]) { this[k][id].position.set(x, id[1] === 'F' ? .34 : .3525, z); this[k][id].rotation.order = 'YXZ'; } }
    this.silver = gar.patch(new THREE.MeshStandardMaterial({ color: 0xd8dde2, roughness: .03, metalness: 1 }), this.cu); // door mirrors seen from outside: the camera picture is only drawn for the driver
    // the hands darken the rim they hold: worked out beforehand, one value a corner
    for (const me of this.steer.children) { const a = gar.armData.wheel[me.name.replace(/\W/g, '_')]; if (!a) { if (me.material.userData.cab) { const m2 = me.material.clone(); m2.userData = { cab: true, grid: 1 }; me.material = gar.patch(m2, this.cu); } continue; } const v = b64(a), c = new Uint8Array(v.length * 3); for (let i = 0; i < v.length; i++) c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = v[i]; if (v.length !== me.geometry.attributes.position.count) continue; me.geometry.setAttribute('color', new THREE.BufferAttribute(c, 3, true)); const m2 = me.material.clone(); m2.userData = { cab: true, grid: 1 }; m2.vertexColors = true; me.material = gar.patch(m2, this.cu); }
    this.parts = [...this.ext.children, ...this.int.children, ...this.steer.children]; for (const k of ['hub', 'wheel']) for (const id in this[k]) this.parts.push(...this[k][id].children); this.parts = this.parts.filter(m => m.isMesh); for (const me of this.parts) views(me, ['in', 'out']);
    this.arms = new Arms(gar.armData, gar, this.cu, this.steer, this.model, gar.t); this.man = new Driver(gar, this.cu, false); this.model.add(this.man.g);
    still(this.root, [this.man.head, this.steer, this.wiper, ...Object.values(this.hub), ...Object.values(this.wheel)]);
  }
  _mirror(g, i) { // planar coordinates across the glass
    const p = g.attributes.position, n = p.count, uv = new Float32Array(n * 2); g.computeBoundingBox(); const b = g.boundingBox; for (let j = 0; j < n; j++) { uv[j * 2] = (p.getX(j) - b.min.x) / (b.max.x - b.min.x); uv[j * 2 + 1] = (p.getY(j) - b.min.y) / (b.max.y - b.min.y); } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { t: { value: this.mirrorT.texture }, r: { value: new THREE.Vector4(...(i === 0 ? [0, 0, 1, 1] : i === 1 ? [.55, .1, .42, .85] : [.03, .1, .42, .85])) }, k: { value: i ? .8 : 1 } }, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 v; uniform sampler2D t; uniform vec4 r; uniform float k; void main(){ gl_FragColor=vec4(texture2D(t,r.xy+v*r.zw).rgb*k,0.); }' }); return m;
  }
  // 'all': everything, for the garage. 'in': what the driver can see. 'out': what is seen from a few metres away, without details smaller than 2 mm
  detail(k) { if (this.shown !== k) { this.shown = k; look(this.parts, k); this.arms.look(k); this.man.g.visible = k !== 'in'; } }
  update(car, dt, cockpit) { if (this.wasIn !== cockpit) { this.wasIn = cockpit; for (const [me, own] of this.outer) me.material = cockpit ? own : this.silver; }
    this.light(car, dt); const turn = -1.85 * Math.tanh(car.steer * SPEC.steerRatio * .62 / 1.85) + (car.buzz || 0); this.steer.quaternion.copy(this.sq).multiply(TQ.setFromAxisAngle(ZA, turn)); this.arms.update(car, turn, dt); if (!cockpit) this.man.update(car, dt);
    for (let i = 0; i < 4; i++) { const w = car.wheels[i], y = w.r + THREE.MathUtils.clamp(w.c - .02, -.05, .06), h = this.hub[IDS[i]], q = this.wheel[IDS[i]]; if (h) { h.position.y = y; h.rotation.y = w.steer; } q.position.y = y; q.rotation.y = w.steer; q.rotation.x = w.rot; }
    const heat = Math.min(1, (this.heat = Math.max(0, (this.heat || 0) + (car.inp.brake * car.vx * .00042 - (this.heat || 0) * .16) * dt * 6))); this.M.brake_disc_iron.emissiveIntensity = heat * heat * 3.2;
    this.ext.visible = true;
  }
  wipe(deg) { this.deg = deg; this.wiper.quaternion.copy(this.wq).multiply(TQ.setFromAxisAngle(YA, deg * Math.PI / 180)); }
  // the wheel display and shift lights; the dash page is drawn on other frames, and neither is sent again unchanged
  screens(info) {
    const r = info.rpm, A = [6464, 6591, 6718, 6845, 6973, 7100, 7227, 7355, 7482, 7609, 7736, 6478, 6633, 6789, 6944, 7100, 7256, 7411, 7567, 7722], blink = r > 7760 && (performance.now() / 90 | 0) & 1; for (let i = 0; i < 20; i++) { const j = i < 11 ? i : i - 11, c = (i < 11 ? j < 4 : j < 3) ? [4, 255, 24] : (i < 11 ? j < 8 : j < 6) ? [255, 150, 4] : (i < 11 ? j < 10 : j < 8) ? [255, 6, 6] : [8, 50, 255]; const on = r > A[i] && !blink; for (let k = 0; k < 3; k++) this.led[i * 4 + k] = on ? c[k] : 0; } this.ledT.needsUpdate = true;
    const key = `${info.gear}|${info.kmh}|${info.delta}|${info.lap}|${r / 40 | 0}`; if (key === this.wk) return; this.wk = key; const c = this.whC; const F = (s, w = 700) => `${w} ${s}px BSC,"Barlow Semi Condensed","Arial Narrow",Arial,sans-serif`; c.fillStyle = '#04060a'; c.fillRect(0, 0, 512, 298); c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = F(230, 800); c.fillText(info.gear, 104, 218); c.textAlign = 'right'; c.font = F(104); c.fillText(info.kmh, 440, 98); c.font = F(26, 600); c.fillStyle = '#5fe3d0'; c.fillText('km/h', 500, 98); c.font = F(48, 600); c.fillStyle = info.delta < 0 ? '#58ea7b' : info.delta > 0 ? '#ff6a52' : '#aab'; c.fillText(info.delta == null ? '--.--' : (info.delta > 0 ? '+' : '') + info.delta.toFixed(2), 500, 168); c.fillStyle = '#fff'; c.font = F(54, 600); c.fillText(info.lap, 500, 236); c.fillStyle = '#1a2028'; c.fillRect(12, 262, 488, 22); c.fillStyle = r > 7600 ? '#ff4030' : r > 6900 ? '#ffb020' : '#46d97a'; c.fillRect(12, 262, 488 * Math.min(1, r / 8000), 22); this.whT.needsUpdate = true;
  }
  page(info) {
    const c = this.dashC, F = (s, w = 700) => `${w} ${s}px BSC,"Barlow Semi Condensed","Arial Narrow",Arial,sans-serif`; const key = info.fuel.toFixed(1) + info.pos + info.temps.map(Math.round) + info.tc + info.abs + info.corner + info.last + info.best + (info.brake * 40 | 0) + '|' + (info.throttle * 40 | 0); if (key === this.dk) return; this.dk = key; c.fillStyle = '#04060a'; c.fillRect(0, 0, 640, 480); c.textAlign = 'center'; c.font = F(30, 600); c.fillStyle = '#8fa'; c.fillText('FUEL', 90, 52); c.fillStyle = '#fff'; c.font = F(62); c.fillText(info.fuel.toFixed(1), 200, 62); c.font = F(30, 600); c.fillStyle = '#8fa'; c.fillText('POS', 420, 52); c.fillStyle = '#fff'; c.font = F(62); c.fillText(info.pos, 530, 62);
    info.temps.forEach((t, i) => { const x = i % 2 ? 200 : 40, y = i < 2 ? 100 : 220; c.fillStyle = t < 60 ? '#2b6cb8' : t < 105 ? '#2fae55' : t < 125 ? '#d99a1c' : '#d23a2a'; c.fillRect(x, y, 130, 104); c.fillStyle = '#fff'; c.font = F(60); c.fillText(Math.round(t), x + 65, y + 74); });
    [['TC', info.tc, '#2f6be0'], ['ABS', info.abs, '#e0a020']].forEach(([k, on, q], i) => { c.fillStyle = on ? q : '#1a2028'; c.fillRect(380 + i * 120, 100, 104, 104); c.fillStyle = on ? '#fff' : '#889'; c.font = F(36); c.fillText(k, 432 + i * 120, 164); }); c.fillStyle = '#fff'; c.font = F(34, 600); c.textAlign = 'left'; c.fillText(info.corner || '', 380, 262); c.fillStyle = '#8fa'; c.fillText('LAST', 40, 392); c.fillText('BEST', 40, 446); c.fillStyle = '#fff'; c.font = F(46, 600); c.fillText(info.last, 140, 394); c.fillText(info.best, 140, 448); c.fillStyle = '#8fa'; c.font = F(30, 600); c.fillText('BRAKE', 380, 392); c.fillStyle = '#d23a2a'; c.fillRect(380, 408, 220 * info.brake, 14); c.fillStyle = '#46d97a'; c.fillRect(380, 434, 220 * info.throttle, 14); this.dashT.needsUpdate = true;
  }
}
const TM = new THREE.Matrix4(), IDS = ['LF', 'RF', 'LR', 'RR'], TQ = new THREE.Quaternion(), ZA = V3(0, 0, 1), YA = V3(0, 1, 0);

export class RivalCar extends CarView {
  constructor(gar, paint) {
    super(); this.base(gar); const M = this.M = gar.mats(this.cu, paint, true); this.l0 = new THREE.Group(); this.l1 = new THREE.Group(); this.model.add(this.l0, this.l1); this.w0 = []; const wg = [], W = gar.mats(this.cu, paint, true), used = new Set(); // the wheels are drawn four at a time, which needs materials of their own
    for (const [k, g] of gar.rg) { const [lod, part, mat] = k.split('|'); if (part === 'wheel') { if (lod === '0') { wg.push([g, W[mat]]); used.add(W[mat]); } else { const me = new THREE.Mesh(gar.w4 || (gar.w4 = merged(WP.map(s => [g, wheelAt(s)]))), M.dark); me.frustumCulled = false; this.l1.add(me); } continue; } const m = lod === '1' && mat === 'glass' ? M.glassFar : M[mat]; const me = new THREE.Mesh(g, m); me.frustumCulled = false; if (m.transparent) me.renderOrder = 70; if (lod === '0') { views(me, ['out']); look([me], 'out'); } this['l' + lod].add(me); }
    for (const s of WP) { const G = new THREE.Object3D(), I = new THREE.Object3D(); G.position.set(...s); if (s[0] < 0) I.rotation.y = Math.PI; I.updateMatrix(); G.rotation.order = 'YXZ'; this.w0.push([G, I.matrix]); }
    this.w3 = new THREE.InstancedBufferAttribute(new Float32Array(64), 16).setUsage(THREE.DynamicDrawUsage); for (const [g, m] of wg) { const pr = new THREE.Mesh(g, m); views(pr, ['out']); look([pr], 'out'); const me = new THREE.InstancedMesh(pr.geometry, m, 4); me.instanceMatrix = this.w3; me.frustumCulled = false; this.l0.add(me); }
    this.W = W; for (const k in W) if (W[k] && !used.has(W[k])) { W[k].dispose?.(); delete W[k]; } this.man = new Driver(gar, this.cu, true, HATS[gar.hats = ((gar.hats ?? -1) + 1) % HATS.length]); this.l0.add(this.man.g); still(this.root, [this.man.head]); this.ball = new THREE.Sphere(this.p0, 3.4);
  }
  // front: what the driver sees, back: what the mirror sees this frame, or null
  update(car, dt, cam, front, back) {
    this.cu.uWho.value = Math.min(7, car.id + 1); this.light(car, dt); const d2 = cam.distanceToSquared(this.p0), a = d2 < 1600 * 1600 && front.intersectsSphere(this.ball), b = !!back && d2 < 400 * 400 && back.intersectsSphere(this.ball); this.front = a; this.back = b; this.root.visible = a; if (!a && !b) return;
    const near = d2 < 45 * 45; this.l0.visible = near; this.l1.visible = !near; if (near) this.man.update(car, dt); if (near) for (let i = 0; i < 4; i++) { const w = car.wheels[i], G = this.w0[i][0]; G.position.y = w.r + THREE.MathUtils.clamp(w.c - .02, -.05, .06); G.rotation.set(w.rot, w.steer, 0); G.updateMatrix(); TM.multiplyMatrices(G.matrix, this.w0[i][1]).toArray(this.w3.array, i * 16); } if (near) this.w3.needsUpdate = true; this.settle(near ? this.l0 : this.l1);
  }
}
const HATS = [0xffffff, 0xf2c230, 0x3f7fd6, 0xff6a2a, 0x49b86a, 0xd83a3a, 0xb9c2cc, 0x38c5c9];
const WP = [[.85, .34, 1.35], [-.85, .34, 1.35], [.845, .3525, -1.35], [-.845, .3525, -1.35]];

// the shape that throws the shadow: the car with somebody in it
function joined(car, man) {
  if (car.userData.full) return car; const L = [[car, [0, 0, 0]], [man.rest, [0, 0, 0]]]; if (man.helmetFar) L.push([man.helmetFar, man.at]); let n = 0, k = 0; for (const [g] of L) { n += g.attributes.position.count; k += g.index.count; } const P = new Float32Array(n * 3), I = new (n > 65535 ? Uint32Array : Uint16Array)(k); n = k = 0;
  for (const [g, o] of L) { const p = g.attributes.position, ix = g.index; for (let i = 0; i < p.count; i++) { P[(n + i) * 3] = p.getX(i) + o[0]; P[(n + i) * 3 + 1] = p.getY(i) + o[1]; P[(n + i) * 3 + 2] = p.getZ(i) + o[2]; } for (let i = 0; i < ix.count; i++) I[k + i] = ix.getX(i) + n; n += p.count; k += ix.count; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.userData.full = true; return g;
}
// silhouettes of the nearby cars seen from the sun
export class CarShadow {
  constructor(gar, size = 2048) {
    this.S = new THREE.Scene(); this.S.matrixWorldAutoUpdate = false; this.near = []; this.by = (a, b) => a.dd - b.dd; const d = new THREE.DepthTexture(size, size, THREE.UnsignedShortType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; this.rt = new THREE.WebGLRenderTarget(size, size, { depthTexture: d, format: THREE.RedFormat, type: THREE.UnsignedByteType }); this.half = 18; this.texel = 1 / size; this.cam = new THREE.OrthographicCamera(-18, 18, 18, -18, 35, 85); this.f = new THREE.Vector3(); U.uCarAO.value = gar.t.ground; this.mat = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }); const I = new THREE.Matrix4(); this.geo = gar.shade.car = joined(gar.shade.car, gar.man); this.cars = []; U.uCarSh.value = this.rt.depthTexture;
  }
  add(view) { const g = new THREE.Group(); g.matrixAutoUpdate = false; const m = new THREE.Group(); m.position.set(0, -HC, ZO); const me = new THREE.Mesh(this.geo, this.mat); me.frustumCulled = false; m.add(me); g.add(m); m.updateMatrix(); m.traverse(o => o.matrixAutoUpdate = false); this.S.add(g); this.cars.push([g, view]); this.near.push(view); }
  remove() { for (const [g] of this.cars) this.S.remove(g); this.cars = []; this.near = []; }
  render(r, eye, sunny, ahead) {
    const focus = this.f.copy(eye); if (ahead) { focus.x += ahead[2] * 11; focus.y += ahead[5] * 11; focus.z += ahead[8] * 11; } // most of the map lies where the driver looks
    U.uShK.value.set(sunny ? 1 : 0, this.texel * 1.35);
    const C = this.cars; for (let i = 0; i < C.length; i++) { const g = C[i][0], v = C[i][1], d = v.dd = v.p0.distanceToSquared(focus); g.visible = d < 820; if (g.visible && sunny) { g.matrixWorld.copy(v.root.matrix); g.children[0].updateMatrixWorld(true); } }
    const near = this.near.sort(this.by); let n = 0; while (n < 6 && n < near.length && near[n].dd < 48400) n++; U.uCarN.value = n; /* nobody beyond 220 m leaves a shadow you could see */ for (let i = 0; i < 6; i++) { const v = near[i], u = U.uCars.value[i]; if (v) { const e = v.root.matrix.elements, l = Math.sqrt(e[8] * e[8] + e[10] * e[10]) || 1; u.set(v.p0.x, v.p0.z, e[8] / l, e[10] / l); U.uCarY.value[i] = v.p0.y - HC; } else u.set(0, -9999, 0, 1); }
    if (this.guests) { const G = this.guests(focus); for (let i = 0; i < G.length && n < 6; i++) { const g = G[i]; U.uCars.value[n].set(g.x, g.z, Math.sin(g.h), Math.cos(g.h)); U.uCarY.value[n++] = g.y; } U.uCarN.value = n; } // parked cars and traffic in the country
    if (!sunny) { if (!this.off) { this.off = true; r.setRenderTarget(this.rt); r.clear(true, true, false); r.setRenderTarget(null); } return; } this.off = false; // no sun, no sharp shadows to draw
    const c = this.cam; c.position.copy(focus).addScaledVector(SUN, 60); c.lookAt(focus); c.updateMatrixWorld(); U.uCarShM.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); r.setRenderTarget(this.rt); r.clear(true, true, false); r.render(this.S, c); { const gl = r.getContext(); gl.invalidateFramebuffer(gl.FRAMEBUFFER, NOCOL); } r.setRenderTarget(null);
  }
}


// the car's own shell seen from the sun: which parts of the cockpit are lit right now
export class CabinShadow {
  constructor(gar) {
    const d = new THREE.DepthTexture(1024, 1024, THREE.UnsignedShortType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; this.rt = new THREE.WebGLRenderTarget(1024, 1024, { depthTexture: d, type: THREE.UnsignedByteType }); gar.cab = d; this.S = new THREE.Scene(); this.S.matrixWorldAutoUpdate = false; const dark = this.dark = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }); this.put = (g, m = dark) => { const e = new THREE.Mesh(g, m); e.frustumCulled = false; e.matrixAutoUpdate = e.matrixWorldAutoUpdate = false; this.S.add(e); return e; }; this.shell = this.put(gar.shade.shell); this.wheel = this.put(gar.shade.wheel); if (gar.man.helmetFar) { this.hat = this.put(gar.man.helmetFar); this.hatM = new THREE.Matrix4().makeTranslation(...gar.man.at); } // roof, pillars, cage and dash; then the wheel, and the driver's hands and sleeves once they exist
    this.cam = new THREE.OrthographicCamera(-1.35, 1.35, 1.35, -1.35, .5, 8); this.c = new THREE.Vector3();
  }
  render(r, view, on) {
    const u = view.cu; u.uToCar.value.copy(view.model.matrixWorld).invert(); u.uCab.value = this.rt.depthTexture; u.uCabK.value += ((on ? 1 : 0) - u.uCabK.value) * .2; this.on = on; if (!on) return; if (!this.arm) this.arm = [view.arms.L, view.arms.R].flatMap(a => [[this.put(a.hand.geometry), a.hand], [this.put(a.sleeve.views.all, a.dark), a.sleeve]]); for (const [e, o] of this.arm) e.matrixWorld.copy(o.matrixWorld); if (this.hat) this.hat.matrixWorld.copy(view.model.matrixWorld).multiply(this.hatM); this.shell.matrixWorld.copy(view.model.matrixWorld); this.wheel.matrixWorld.copy(view.steer.matrixWorld); this.c.set(.12, .82, .02).applyMatrix4(view.model.matrixWorld); const c = this.cam; c.position.copy(this.c).addScaledVector(SUN, 4); c.lookAt(this.c); c.updateMatrixWorld(); u.uCabM.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); r.setRenderTarget(this.rt); r.clear(true, true, false); r.render(this.S, c); { const gl = r.getContext(); gl.invalidateFramebuffer(gl.FRAMEBUFFER, NOCOL); } r.setRenderTarget(null);
  }
}
