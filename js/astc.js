// Squeezes textures to ASTC 4x4 on the graphics chip while loading: a quarter of the memory, and the chip reads them faster.
// iPads, and every phone since 2015, sample this format natively. Each 4x4 block keeps two 8-bit end colours and a position between
// them for every pixel: 8 steps for solid blocks; where transparency varies, 3 for the colour and 3 for the transparency.
const FS = `#version 300 es
precision highp float; precision highp int; uniform highp sampler2D src; uniform int lod,gamma; uniform ivec2 size; out uvec4 o;
vec3 enc(vec3 c){ return mix(c*12.92,1.055*pow(max(c,vec3(1e-6)),vec3(1./2.4))-.055,step(vec3(.0031308),c)); }
uint trits(uint a,uint b,uint c,uint d,uint e){ uint C=c==2u?(b==2u?12u|a:3u|a<<2|b<<4):a|b<<2|c<<4; return d==2u&&e==2u?28u|(C&3u)|((C>>2)<<5):e==2u?C|96u|d<<7:C|d<<5|e<<7; }
void main(){
  ivec2 b=ivec2(gl_FragCoord.xy)*4; vec4 p[16]; float g[16]; vec3 lo=vec3(9.),hi=vec3(-9.),m=vec3(0.); float al=9.,ah=-9.,gs=0.;
  for(int i=0;i<16;i++){ vec4 c=texelFetch(src,min(b+ivec2(i&3,i>>2),size-1),lod); if(gamma==1) c.rgb=enc(c.rgb); p[i]=c; al=min(al,c.a); ah=max(ah,c.a); }
  // what cannot be seen has no say in the colours
  bool solid=al>.998; for(int i=0;i<16;i++){ g[i]=solid?1.:p[i].a*p[i].a+.0005; gs+=g[i]; m+=p[i].rgb*g[i]; } m/=gs; for(int i=0;i<16;i++) if(g[i]>.02){ lo=min(lo,p[i].rgb); hi=max(hi,p[i].rgb); }
  mat3 C=mat3(0.); for(int i=0;i<16;i++){ vec3 d=p[i].rgb-m; C+=outerProduct(d,d)*g[i]; } vec3 v=max(hi-lo,0.)+1e-5; { vec3 q=C[0]; if(C[1][1]>C[0][0]&&C[1][1]>=C[2][2]) q=C[1]; else if(C[2][2]>C[0][0]) q=C[2]; if(dot(q,q)>1e-12) v=q; } for(int k=0;k<4;k++){ vec3 n=C*v; float l=length(n); if(l<1e-9) break; v=n/l; } v/=max(length(v),1e-9);
  float t0=1e9,t1=-1e9; for(int i=0;i<16;i++) if(g[i]>.02||gs<.05){ float t=dot(p[i].rgb-m,v); t0=min(t0,t); t1=max(t1,t); } if(t0>t1){ t0=0.; t1=0.; } vec3 A=m+v*t0,B=m+v*t1; float n=solid?7.:2.,E=solid?255.:127.; float w[16];
  // place the pixels, then move the end colours to where they fit those places best; twice
  for(int r=0;r<3;r++){ A=clamp(floor(A*E+.5)/E,0.,1.); B=clamp(floor(B*E+.5)/E,0.,1.); vec3 d=B-A; float l=dot(d,d); float aa=0.,ab=0.,bb=0.; vec3 x=vec3(0.),y=vec3(0.);
    for(int i=0;i<16;i++){ w[i]=l<1e-9?0.:clamp(floor(dot(p[i].rgb-A,d)/l*n+.5),0.,n); float s=w[i]/n; aa+=(1.-s)*(1.-s)*g[i]; ab+=s*(1.-s)*g[i]; bb+=s*s*g[i]; x+=p[i].rgb*(1.-s)*g[i]; y+=p[i].rgb*s*g[i]; }
    float D=aa*bb-ab*ab; if(r==2||l<4e-5||abs(D)<1e-5*gs*gs) break; A=(x*bb-y*ab)/D; B=(y*aa-x*ab)/D; }
  uvec3 a=uvec3(A*E+.5),c=uvec3(B*E+.5); bool sw=c.r+c.g+c.b<a.r+a.g+a.b; if(sw){ uvec3 q=a; a=c; c=q; } uint N=uint(n); uvec4 z=uvec4(0u);
  if(solid){ // one direction, 8 steps, end colours of 8 bits a channel from bit 17 up
    z.x=0x53u|(8u<<13)|a.r<<17|c.r<<25; z.y=c.r>>7|a.g<<1|c.g<<9|a.b<<17|c.b<<25; z.z=c.b>>7;
    for(int i=0;i<16;i++){ uint q=uint(w[i]); if(sw) q=N-q; q=(q&1u)<<2|(q&2u)|q>>2; int k=125-i*3,h=k&31; if(k>95) z.w|=q<<h; else { z.z|=q<<h; if(h>29) z.w|=q>>(32-h); } } // written backwards from the last bit
  } else { // see-through edges: colour and cover each get their own three steps, end colours of 7 bits
    float da=max(ah-al,1e-5); uint a0=uint(al*127.+.5),a1=uint(ah*127.+.5); uint V[8]=uint[8](a.r,c.r,a.g,c.g,a.b,c.b,a0,a1); z.x=0x451u|(12u<<13); for(int i=0;i<8;i++){ int k=17+i*7; z[k>>5]|=V[i]<<(k&31); if((k&31)>25) z[(k>>5)+1]|=V[i]>>(32-(k&31)); }
    z.z|=3u<<10; // the second set of steps belongs to transparency (bits 74 and 75)
    uint t[35]; for(int i=0;i<35;i++) t[i]=0u; for(int i=0;i<16;i++){ uint q=uint(w[i]); t[i*2]=sw?N-q:q; t[i*2+1]=uint(clamp(floor((p[i].a-al)/da*2.+.5),0.,2.)); }
    for(int i=0;i<7;i++){ uint T=trits(t[i*5],t[i*5+1],t[i*5+2],t[i*5+3],t[i*5+4]); T=(T&0x55u)<<1|(T>>1)&0x55u; T=(T&0x33u)<<2|(T>>2)&0x33u; T=(T&15u)<<4|T>>4; int h=(120-i*8)&31; if(i<4) z.w|=T<<h; else z.z|=T<<h; }
  }
  o=z;
}`;
const VS = '#version 300 es\nvoid main(){ vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.; gl_Position=vec4(p,0.,1.); }';
export class Squeezer {
  constructor(renderer) {
    this.r = renderer; const gl = this.gl = renderer.getContext(), x = this.x = gl.getExtension('WEBGL_compressed_texture_astc'); this.ok = false; if (!x) return; this.an = gl.getExtension('EXT_texture_filter_anisotropic'); this.most = this.an ? gl.getParameter(this.an.MAX_TEXTURE_MAX_ANISOTROPY_EXT) : 1; // asked once: every question makes the driver wait for the chip
    try { const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; }, p = this.p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link'); this.u = Object.fromEntries(['src', 'lod', 'gamma', 'size'].map(n => [n, gl.getUniformLocation(p, n)])); this.va = gl.createVertexArray(); this.fb = gl.createFramebuffer(); this.pbo = gl.createBuffer(); this.have = 0; this.ok = true; this.ok = this.trust(); } catch (e) { console.warn('texture squeezing off:', e.message); this.ok = false; } renderer.resetState();
  }
  // is what comes back what went in? Checked once on the device itself, so a browser that gets this wrong falls back to plain textures
  trust() {
    const gl = this.gl, n = 16, d = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { const x = i % n, y = i / n | 0; d.set([40 + x * 9, 200 - y * 8, 90 + x * 3 + y * 2, y < 8 ? 255 : x < 8 ? 0 : 255], i * 4); } while (gl.getError()); const t = this.encode(d, n, n, false, false); if (gl.getError()) return false;
    const c = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, c); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, n, n); const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, c, 0);
    const p = gl.createProgram(); for (const [k, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float; uniform sampler2D s; out vec4 o; void main(){ o=texelFetch(s,ivec2(gl_FragCoord.xy),0); }']]) { const h = gl.createShader(k); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); } gl.linkProgram(p); gl.useProgram(p); gl.bindVertexArray(this.va); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.viewport(0, 0, n, n); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.SCISSOR_TEST); gl.drawArrays(gl.TRIANGLES, 0, 3); const b = new Uint8Array(n * n * 4); gl.readPixels(0, 0, n, n, gl.RGBA, gl.UNSIGNED_BYTE, b); gl.deleteProgram(p); gl.deleteFramebuffer(f); gl.deleteTexture(c); gl.deleteTexture(t); let w = 0; for (let i = 0; i < b.length; i++) if (d[i | 3] > 0) w = Math.max(w, Math.abs(b[i] - d[i])); this.worst = w; return w < 30 && !gl.getError();
  }
  // img: something texSubImage2D takes, or raw bytes. Returns a finished WebGL texture.
  encode(img, w, h, srgb, mips) {
    const gl = this.gl, L = mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, F = srgb ? this.x.COMPRESSED_SRGB8_ALPHA8_ASTC_4x4_KHR : this.x.COMPRESSED_RGBA_ASTC_4x4_KHR; gl.activeTexture(gl.TEXTURE0); for (const [k, v] of [[gl.UNPACK_FLIP_Y_WEBGL, false], [gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false], [gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE], [gl.UNPACK_ALIGNMENT, 4]]) gl.pixelStorei(k, v);
    const s = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, s); gl.texStorage2D(gl.TEXTURE_2D, L, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, w, h); if (img.buffer) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, img); else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, img); if (mips) gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.NEAREST_MIPMAP_NEAREST : gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const bw = Math.ceil(w / 4), bh = Math.ceil(h / 4), o = gl.createTexture(), t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, o); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32UI, bw, bh); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, L, F, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, o, 0); gl.useProgram(this.p); gl.bindVertexArray(this.va); for (const c of [gl.BLEND, gl.DEPTH_TEST, gl.SCISSOR_TEST, gl.CULL_FACE, gl.STENCIL_TEST, gl.SAMPLE_ALPHA_TO_COVERAGE]) gl.disable(c); gl.colorMask(true, true, true, true); gl.uniform1i(this.u.src, 0); gl.uniform1i(this.u.gamma, srgb ? 1 : 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo); if (this.have < bw * bh * 16) gl.bufferData(gl.PIXEL_PACK_BUFFER, this.have = bw * bh * 16, gl.STREAM_COPY);
    for (let l = 0; l < L; l++) { const x = Math.max(1, w >> l), y = Math.max(1, h >> l), a = Math.ceil(x / 4), b = Math.ceil(y / 4); gl.bindTexture(gl.TEXTURE_2D, s); gl.uniform1i(this.u.lod, l); gl.uniform2i(this.u.size, x, y); gl.viewport(0, 0, a, b); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo); gl.readPixels(0, 0, a, b, gl.RGBA_INTEGER, gl.UNSIGNED_INT, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, this.pbo); gl.bindTexture(gl.TEXTURE_2D, t); gl.compressedTexSubImage2D(gl.TEXTURE_2D, l, 0, 0, x, y, F, a * b * 16, 0); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null); }
    gl.deleteTexture(s); gl.deleteTexture(o); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); return t;
  }
  // fills a three.js texture that was never given an image: three.js then simply uses what it finds
  into(T, img, w, h, srgb, mips, repeat, aniso) {
    const gl = this.gl, t = this.encode(img, w, h, srgb, mips), W = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, W); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, W); if (this.an && aniso > 1) gl.texParameterf(gl.TEXTURE_2D, this.an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(aniso, this.most)); this.r.resetState();
    const p = this.r.properties.get(T); p.__webglTexture = t; p.__webglInit = true; T.addEventListener('dispose', () => gl.deleteTexture(t)); T.squeezed = true; return T;
  }
  done() { const gl = this.gl; if (this.pbo) { gl.deleteBuffer(this.pbo); this.pbo = gl.createBuffer(); this.have = 0; } } // give the scratch memory back
}
