// The sun, the shared shader uniforms and the lighting functions every surface uses.
import * as THREE from 'three';

const EL = 30.45 * Math.PI / 180, AZ = 240 * Math.PI / 180;
export const SUN = new THREE.Vector3(Math.sin(AZ) * Math.cos(EL), Math.sin(EL), -Math.cos(AZ) * Math.cos(EL));
export const NT = 26;

// shared by every world shader
export const U = {
  uSun: { value: SUN }, uSunCol: { value: new THREE.Color(3.9, 3.35, 2.62) }, uSky: { value: new THREE.Color(.50, .66, .92) }, uGnd: { value: new THREE.Color(.17, .165, .115) },
  uCam: { value: new THREE.Vector3() }, uTime: { value: 0 }, uFog: { value: new THREE.Vector2(.000155, .0035) }, uHaze: { value: new THREE.Color(.62, .74, .88) }, uGlow: { value: new THREE.Color(1.5, 1.24, .92) },
  uAtlas: { value: null }, uSunA: { value: null }, uSunAM: { value: new THREE.Matrix4().makeScale(0, 0, 0) }, uSunAS: { value: 0 }, uCarSh: { value: null }, uCarShM: { value: new THREE.Matrix4() }, uCars: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, -999, 0, 1)) }, uCarY: { value: new Float32Array(6) }, uCarN: { value: 6 }, uCarAO: { value: null }, uLens: { value: new THREE.Vector4(3, 80, 0, 0) }, uSunT: { value: null }, uSunM: { value: new THREE.Matrix4() }, uSunS: { value: new THREE.Vector2(1, 1) }, uShK: { value: new THREE.Vector2() }, uWet: { value: 0 }, uDull: { value: 0 }, uRain: { value: 0 }, uCloud: { value: new THREE.Vector4(.75, 0, 0, 0) }, uZen: { value: new THREE.Color(.10, .24, .50) }, uPud: { value: new THREE.Vector3(.62, 0, 0) }, uWind: { value: .5 }, uTime2: { value: 0 }, uTurfA: { value: null }, uScene: { value: null }, uPV: { value: new THREE.Matrix4() }, uFlash: { value: 0 }, uHeadP: { value: new THREE.Vector4() }, uHeadD: { value: new THREE.Vector3(0, 0, 1) }, uSky2: { value: new THREE.Vector4(0, 1, 0, 0) }
};
// see-through things leave the picture's alpha alone: it holds how far away that spot is
export const KEEP = { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
// leaves and grass need alpha to cut their shape as well: below 1 it is how much of the spot they cover, whole spots carry their distance
export const LEAF = { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendEquationAlpha: THREE.MaxEquation, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor };
export const LIGHT = /* glsl */`
// alpha: how near a spot is, 1 + 64/distance. The sky is 1, leaves in front of it win because nearer is bigger, and depth of field and motion blur
// both work from it, so the depth buffer never has to be stored for all samples and read back. Cars count below zero, see cars.js
#define NEARNESS (1.+64.*min(gl_FragCoord.w,1.))
uniform vec3 uSun,uSunCol,uSky,uGnd,uCam,uHaze,uGlow; uniform vec2 uFog; uniform float uTime,uWet,uRain,uDull; uniform vec4 uCloud;
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
// shadows of drifting clouds
float cloudShade(vec2 p){ if(uCloud.x<.01) return 1.; p=p*.0031+uCloud.yz; float n=vn(p)*.65+vn(p*2.7)*.35; return 1.-uCloud.x*smoothstep(.44,.62,n); }
// Small shadows: o is how open a spot is, lit how much sun it gets. Sunlight draws its own shadows; where there is none (rain, clouds,
// forest) the sky is the only light, and what hides the sky has to do all the drawing.
float dullOf(float lit){ return (1.-clamp(lit,0.,1.)*(1.-uDull))*mix(.45,1.,uDull); }
float hidden(float o,float dull){ return o*mix(1.,.52+.48*o,dull); }
vec3 ambient(vec3 n){ float t=n.y*.5+.5; vec3 side=mix(uGnd,uSky,t); return side+uGlow*.10*max(0.,dot(n,vec3(uSun.x,.25,uSun.z))); }
uniform vec3 uZen; vec3 skyRef(vec3 r){ vec3 c=mix(uHaze*1.05,uZen,sqrt(max(r.y,0.))); float s=max(dot(r,uSun),0.),s2=s*s,s4=s2*s2,s8=s4*s4,s16=s8*s8; return c+uGlow*(.35*s4*s2+1.2*s16*s16*s16*s8*s4); }
// the landscape's shadow, and how much of the air on the way to a point is lit. Without sun no part of the air is brighter than another.
float gLit=1.;
#ifdef LAND
uniform highp sampler2DShadow uSunA; uniform mat4 uSunAM; uniform float uSunAS;
// close by, in the country: a finer picture from the sun that travels with the player
float sunA(vec3 p,float o){ vec3 q=(uSunAM*vec4(p,1.)).xyz; vec2 e=min(q.xy,1.-q.xy); float k=clamp(min(e.x,e.y)*16.,0.,1.); if(k<=0.||q.z>1.) return o; vec2 h=uSunAS*vec2(1.,-1.); float s=.25*(textureLod(uSunA,vec3(q.xy+h*vec2(.3,.9),q.z),0.)+textureLod(uSunA,vec3(q.xy+h*vec2(-.9,.35),q.z),0.)+textureLod(uSunA,vec3(q.xy+h*vec2(-.35,-.9),q.z),0.)+textureLod(uSunA,vec3(q.xy+h*vec2(.9,-.3),q.z),0.)); vec3 c=p-uCam; if(dot(c,c)<1600.) s=.5*s+.125*(textureLod(uSunA,vec3(q.xy+h*vec2(1.6,1.3),q.z),0.)+textureLod(uSunA,vec3(q.xy+h*vec2(-1.4,1.7),q.z),0.)+textureLod(uSunA,vec3(q.xy+h*vec2(-1.7,-1.4),q.z),0.)+textureLod(uSunA,vec3(q.xy+h*vec2(1.3,-1.6),q.z),0.)); return mix(o,s,k); }
#endif
#ifdef SUNMAP
uniform highp sampler2DShadow uSunT; uniform mat4 uSunM; uniform vec2 uSunS;
float sunTap(vec3 p){ vec3 q=(uSunM*vec4(p,1.)).xyz; return any(lessThan(q.xy,vec2(.002)))||any(greaterThan(q.xy,vec2(.998)))?1.:textureLod(uSunT,q,0.); }
float sunFar(vec3 p){ vec3 q=(uSunM*vec4(p,1.)).xyz; if(any(lessThan(q.xy,vec2(.002)))||any(greaterThan(q.xy,vec2(.998)))) return 1.; vec2 e=uSunS*.8; return .25*(textureLod(uSunT,vec3(q.xy+e*vec2(-1.,-.4),q.z),0.)+textureLod(uSunT,vec3(q.xy+e*vec2(.4,-1.),q.z),0.)+textureLod(uSunT,vec3(q.xy+e*vec2(1.,.4),q.z),0.)+textureLod(uSunT,vec3(q.xy+e*vec2(-.4,1.),q.z),0.)); }
#endif
vec4 fogA(vec3 p){ vec3 d=p-uCam; float l=length(d); vec3 v=d/l; float dh=v.y*l*uFog.y; float k=abs(dh)>1e-3?(1.-exp(-dh))/dh:1.; float a=1.-exp(-l*uFog.x*k*exp(-(uCam.y-150.)*uFog.y*.35)); float s=max(dot(v,uSun),0.),s2=s*s,s4=s2*s2,s8=s4*s4,s16=s8*s8; return vec4(uHaze*(.70+.30*mix(gLit,.35,uDull))+uGlow*(.22*s4+.35*s16*s16)*gLit,clamp(a,0.,1.)); }
vec3 fog(vec3 c,vec3 p){ vec4 f=fogA(p); return mix(c,f.rgb,f.a); }
`;
