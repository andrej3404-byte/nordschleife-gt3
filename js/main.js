import * as THREE from 'three';
import * as A from './assets.js';
import { Track } from './track.js';
import { World } from './world.js';
import { U, SUN } from './light.js';
import { Squeezer } from './astc.js';
import { Garage, CarShadow, CabinShadow, LIVERIES } from './cars.js';
import { Post } from './post.js';
import { Car, collide } from './physics.js';
import { planSpeed, Driver } from './driver.js';
import { Input } from './input.js';
import { Sound, TRACKS } from './audio.js';
import { Effects } from './fx.js';
import { BASE, KEYS, panel, resolution } from './gfx.js';
import { Governor } from './res.js';
import { SunMap } from './sunmap.js';
import { Particles } from './spray.js';
import { Weather, KINDS, NAMES } from './weather.js';
import { Menu } from './pad.js';
import { Recorder, Replay } from './replay.js';
import { Land } from './land.js';
import { Chart, X0, Z0, MX, MZ } from './roam.js';
import { film, keep, ready, bits } from './video.js';

const $ = id => document.getElementById(id), clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, k) => a + (b - a) * k;
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('ns.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('ns.' + k, JSON.stringify(v)); } catch { } } };
const time = (t, n, none) => { if (t == null || !isFinite(t)) return none; const k = 10 ** n; t = Math.floor(t * k) / k; return `${t / 60 | 0}:${(t % 60).toFixed(n).padStart(n + 3, '0')}`; }, fmt = t => time(t, 1, '--:--.-'), fmt3 = t => time(t, 3, '--:--.---');

const S = { session: 'race', level: 'racer', rivals: 'medium', steer: 'touch', qual: 'auto', weather: 'dynamic', unit: 'kmh', car: 'roscorvo', view: 'cockpit', fx: .9, mu: .4, music: true, size: 1, see: 1, hide: [], clean: false, padSize: 1, padSee: 1, side: 'right', dead: .08, soft: 1.6, vib: .8, ...store.get('set', {}) };
let stage = null; // what was going on before a replay took over the screen
S.film = { res: 'game', shape: 'screen', fps: 60, q: 'high', snd: 192, ...S.film }; S.lights ??= 'auto'; S.guide ??= 'auto';
const save = () => store.set('set', stage ? { ...S, view: stage.view } : S); if (!['cockpit', 'chase', 'bonnet', 'roof'].includes(S.view)) S.view = 'cockpit';
const QUALITY = {
  high: { aniso: 8, detail: 1, trees: 1, forest: 2300, grass: 260, near: 32, msaa: 4, blur: 1, sharp: 1, mirror: 1, px: 1.6, rain: 1700, air: 1, lod: 1.35 },
  auto: { aniso: 8, detail: 1, trees: .92, forest: 2000, grass: 220, near: 27, msaa: 4, blur: 1, sharp: 1, mirror: 1, px: 1.5, rain: 1300, air: 1 },
  light: { aniso: 3, detail: 0, trees: .6, forest: 1100, grass: 110, near: 13, msaa: 2, blur: 0, sharp: 1, mirror: 0, px: 1.1, half: 1, rain: 650, air: 0, fly: 300, cab: 0, close: 22, sh: 1024, map: 2048, dof: .7, lod: .65 }
};
// resolution: automatic or by hand, kept apart from the quality presets. Settings saved by earlier versions are carried over.
const DPR = devicePixelRatio || 1;
if (S.gfx && 'hold' in S.gfx) { const { hold, px, ...rest } = S.gfx; S.gfx = { ...rest, px: Math.max(1.5, px || 0) }; if (S.qual === 'custom' && !S.res) S.res = { man: !hold, pct: clamp((px || 1.5) / DPR, .3, 1), fps: clamp(hold || 40, 30, 60), low: false }; }
const Q = { ...BASE, ...QUALITY[S.qual === 'custom' ? 'auto' : S.qual], ...(S.qual === 'custom' ? S.gfx : {}) };
const PIC = S.res = { man: false, pct: clamp(Math.round(75 / DPR) / 100, .3, 1), fps: S.qual === 'high' || S.qual === 'custom' ? 40 : 60, low: false, ...S.res }, LEAST = clamp(Math.round(60 / DPR) / 100, .2, .6), MOST = Math.min(1, Q.px / DPR);
const LEVEL = { rookie: { line: 1, brake: 1, auto: 1, stab: .9, caster: .6 }, racer: { line: 1, brake: 0, auto: 1, stab: .5, caster: .5 }, pro: { line: 0, brake: 0, auto: 0, stab: .2, caster: .7 } };
const PACE = { easy: .70, medium: .81, hard: .93 }, BAND = { easy: .09, medium: .06, hard: .02 };
const VIEWS = ['cockpit', 'chase', 'bonnet', 'roof'];

let lapT, land = null, r, T, W, G, post, plan, input, snd = new Sound(), fx, shadow, carScene, cabin, wx, fly; const suns = [];
const cam = new THREE.PerspectiveCamera(58, 1.4, .5, 9000), cam2 = new THREE.PerspectiveCamera(58, 1.4, .04, 30), camM = new THREE.PerspectiveCamera(26, 512 / 192, .6, 4000); camM.layers.set(1); // the mirror sees a lighter world
const seen = new THREE.Frustum(), seenM = new THREE.Frustum(), PV = new THREE.Matrix4(); let all = [], riv = [], riviews = [];
let state = 'load', me, view, rivals = [], t = 0, exp_ = 1.7, frameN = 0, race = null;

// ---------- start-up
async function boot() {
  const msg = m => $('loadMsg').textContent = m;
  r = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' }); if (!r.capabilities.isWebGL2) throw new Error('WebGL 2 is missing'); r.autoClear = false; r.toneMapping = THREE.NoToneMapping; r.setPixelRatio(1); r.info.autoReset = false;
  $('gl').addEventListener('webglcontextlost', e => { e.preventDefault(); state = 'lost'; $('load').hidden = false; $('load').classList.remove('done'); msg('The iPad ran out of graphics memory. Reloading with a lighter picture.'); S.qual = 'light'; save(); setTimeout(() => location.reload(), 1800); });
  const total = 59.49e6, tick = setInterval(() => { const k = Math.min(.99, A.stats.got / total); $('loadBar').style.width = k * 100 + '%'; $('loadNum').textContent = `${(A.stats.got / 1e6).toFixed(0)} of about ${total / 1e6 | 0} MB`; }, 120);
  A.opts.half = !!Q.half; A.opts.r = r; A.opts.sq = new Squeezer(r); await A.ready; T = lapT = new Track(A.track(await A.json('track.json'))); plan = planSpeed(T, { mu: 1.38 }); T.plan = plan;
  msg('Growing 214,000 trees'); W = new World(T, Q); G = new Garage(); await Promise.all([W.init(), snd.fetch()]); U.uSky2.value.set(0, 1, 0, 0);
  msg('Rolling the car out'); await G.init(r, W, Q); fly = new Particles(W.scene, T, W, Q.fly); await fly.load(); fly.build(); fx = new Effects(W.scene, T, fly); wx = new Weather(W.scene, Q.rain); G.skies(r, wx); W.r = r; shadow = new CarShadow(G, Q.sh); cabin = new CabinShadow(G); r.initRenderTarget(shadow.rt); r.initRenderTarget(cabin.rt); // they must exist before the first piece of road is drawn
  const light = () => { const l = new THREE.DirectionalLight(new THREE.Color(3.9, 3.35, 2.62), 1); l.layers.enable(1); l.layers.enable(2); l.position.copy(SUN).multiplyScalar(100); suns.push(l); return l; }; W.scene.add(light()); carScene = new THREE.Scene(); carScene.matrixWorldAutoUpdate = false; carScene.add(light());
  new SunMap(Q.map < 4096).render(r, W); post = new Post(r, Q); gov.now = gov.goal = clamp(store.get('share', {})[S.qual] || MOST * (store.get('px', {})[S.qual] || (S.qual === 'auto' ? .85 : S.qual === 'high' ? .92 : 1)), LEAST, MOST); govern(); resize(); let rz = 0; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(resize, 150); }); me = new Car(T); me.id = 99; view = await G.player(S.car); G.spare.push(await G.rival(S.car === 'alp_dark' ? 'echo' : 'alp_dark')); carScene.add(view.root); shadow.add(view); all = [me]; W.scene.updateMatrixWorld(true); carScene.updateMatrixWorld(true); await upload([...fly.pics, ...Object.values(W.tex), ...W.flora.pics, W.skyTex, W.sky2, U.uTurfA.value, ...Object.values(G.t)]);
  msg('Laying the road'); await W.prefetch(MENU_S); warm(); toMenu(); clearInterval(tick); $('loadBar').style.width = '100%'; $('load').classList.add('done'); setTimeout(() => $('load').hidden = true, 800); document.body.classList.remove('loading');
  input = new Input(); input.on = ev; ui(); input.pad.onJoin = k => { padKeys(); toast(input.pad.name + ' connected'); }; input.pad.onLeave = () => { padMode(false); if (state === 'race' && input.last === 'pad') { input.last = 'touch'; ev('pause'); toast('Controller lost. The race is paused.', 6); } }; last = performance.now(); requestAnimationFrame(loop); W.prefetch(20700).catch(() => 0);
  if (document.querySelector('meta[name=web-app]')) setTimeout(() => offline().catch(e => console.warn(e)), 3000);
}
// As an app on the home screen the game keeps all its files on the iPad. They are fetched one by one, and only while nobody is driving.
async function offline() {
  if (!('serviceWorker' in navigator) || window.top !== window.self) return; const R = await navigator.serviceWorker.register('sw.js'); R.addEventListener('updatefound', () => { const w = R.installing, had = !!navigator.serviceWorker.controller; w?.addEventListener('statechange', () => { if (w.state === 'installed' && had) toast('A new version is ready. Close the app and open it again.', 7); }); });
  await navigator.serviceWorker.ready; if (!navigator.serviceWorker.controller) await new Promise(f => { navigator.serviceWorker.addEventListener('controllerchange', f, { once: true }); setTimeout(f, 4000); }); navigator.storage?.persist?.().catch(() => 0); const L = await (await fetch('files.json')).json(); if (store.get('kept', '') === L.ver) return;
  const one = async f => { const r = await fetch(f); if (!r.ok) throw new Error(f); await r.arrayBuffer(); }; for (let i = 0; i < L.files.length; i += 4) { while (state !== 'menu' && state !== 'pause' || document.hidden) await new Promise(f => setTimeout(f, 1500)); await Promise.all(L.files.slice(i, i + 4).map(one)); } store.set('kept', L.ver); toast('Everything is saved on this device. The game now works without internet.', 6);
}
// pictures go to the GPU while the loading screen is up; left to themselves they arrive in the frame that first shows them
async function upload(list) { let t0 = performance.now(); for (const t of new Set(list)) { if (!t || !t.image) continue; r.initTexture(t); if (performance.now() - t0 > 30) { await new Promise(f => setTimeout(f)); t0 = performance.now(); } } }
const MENU_S = 14990, MENU_YAW = .5;
// compile every shader now rather than on the first lap
function warm() { const g = new THREE.Group(); for (const m of W.samples([...W.tiles.values()][0])) g.add(m); W.scene.add(g); const q = G.spare[0]; if (q) { W.scene.add(q.root); q.root.visible = q.l0.visible = q.l1.visible = true; q.root.updateMatrixWorld(true); } try { compile(); rehearse(); } catch (e) { console.warn(e); } W.scene.remove(g); if (q) { W.scene.remove(q.root); } }
// shaders are built for the picture they will draw into, not for the screen, or three.js would build every one of them twice
function compile() { r.setRenderTarget(post.rt); r.compile(W.scene, cam); r.compile(carScene, cam); r.setRenderTarget(null); }
// Draw everything that can ever appear once, unseen. Compiling is not enough: browsers finish building a shader, and send its data
// to the GPU, on the first real draw, which used to be a stutter at the first skid, the first rain or the first rival to pull away.
function rehearse() {
  const back = [], show = o => { back.push([o, 'visible', o.visible]); o.visible = true; const g = o.geometry; if (g?.isInstancedBufferGeometry && !g.instanceCount) { back.push([g, 'instanceCount', 0]); g.instanceCount = 1; } }; for (const o of [fx.smoke, fx.halo, fx.paths, fx.marks, fx.line, wx.rain, wx.splash, ...W.flora.far.m, ...W.flora.grass.m, ...W.flora.near.flatMap(b => b.m)]) show(o); for (const q of rivals) for (const o of [q.view.root, q.view.l0, q.view.l1]) show(o);
  const cull = []; carScene.traverse(o => { if (o.isMesh && o.frustumCulled) { cull.push(o); o.frustumCulled = false; } }); const air = post.airOn, scale = post.scale; post.airOn = true; const a = post.air.uniforms; a.shd.value ||= W.blank; a.cab.value ||= cabin.rt.depthTexture; a.g1.value ||= G.air[1]; U.uScene.value = post.last;
  shadow.off = false; shadow.render(r, v1.set(me.p[0], me.p[1], me.p[2]), true); cabin.render(r, view, true); view.arms.show(true); post.begin(); for (const k of ['in', 'out', 'all']) { view.detail(k); r.render(carScene, cam); } r.render(W.scene, cam); cam.layers.set(2); r.render(carScene, cam); cam.layers.set(0); post.fin.uniforms.drop.value.x = .5; post.motion.on = true; post.end(); post.motion.on = false; post.fin.uniforms.drop.value.x = 0; mirrorCam(me); r.setRenderTarget(view.mirrorT); r.clear(true, true, false); r.render(W.scene, camM); r.clear(true, true, false); r.setRenderTarget(null); post.airOn = air; for (const o of cull) o.frustumCulled = true; for (const [o, k, v] of back) o[k] = v;
}
// the drawing surface is as big as the sharpest picture in use; less than that is drawn into a part of it, which costs nothing to change
let made = 0, calm = 0; const sharp = () => { post.scale = Math.min(1, gov.now / made); };
// buffers are made for the sharpness really in use, with a little room: everything that works on the whole picture then skips what nobody sees
const room = () => gov.on ? clamp(Math.ceil(Math.max(gov.now, gov.goal) * 1.05 * 50) / 50, LEAST, PIC.man ? PIC.pct : MOST) : gov.top;
function buffers() { made = room(); calm = 0; const w = innerWidth * DPR, h = innerHeight * DPR, b = Math.max(MOST, made), q = v => Math.round(v); post.size(q(w * made), q(h * made), q(w * b), q(h * b)); sharp(); }
function resize() { const w = innerWidth, h = innerHeight, k = DPR * Math.max(MOST, PIC.man ? PIC.pct : 0); r.setSize(Math.round(w * k), Math.round(h * k), false); buffers(); for (const c of [cam, cam2]) c.aspect = w / h; W.flora.p.set(1e9, 0, 0); }

// ---------- garage
const WX = [['dynamic', 'Changing'], ['clear', 'Sunny'], ['cloudy', 'Clouds'], ['rain', 'Rain'], ['storm', 'Storm'], ['fog', 'Fog']];
const icon = (n) => { const NS = 'http://www.w3.org/2000/svg', v = document.createElementNS(NS, 'svg'), u = document.createElementNS(NS, 'use'); v.setAttribute('class', 'i'); v.setAttribute('aria-hidden', 'true'); u.setAttribute('href', '#i-' + n); v.append(u); return v; };
// the circuit outline, with the part you will drive picked out
const ROADS = 'M15 2L10 11L6 15L2 17M7 78L11 71L12 68L20 67L21 64L20 61L21 58L19 57L25 50L23 46L27 41L30 31L40 27L40 22M37 70L31 77L26 76L24 78M41 19L38 12L35 6M35 6L47 2M37 70L36 75L37 77M52 61L50 62L46 62L43 63L38 67L37 70M38 76L45 68L60 59M40 22L42 25L44 26L43 25L43 24L50 32M41 19L41 19L41 19L41 20L44 22L51 23L55 25L56 30L55 30L54 28L50 32M50 32L52 38L51 42L52 45L55 46L59 50L58 54L69 52M69 52L55 61L53 61M61 59L60 63L62 66L61 71L55 77L56 78M72 53L68 54L63 57L61 58M61 58L72 53M77 52L77 61L84 68L84 71L85 73L84 75M84 48L86 46L91 32L98 25M84 75L85 75L86 75L88 75L98 77M84 49L98 45'; // the main roads around the circuit, to the same scale
function outline(a, b) { const NS = 'http://www.w3.org/2000/svg', v = document.createElementNS(NS, 'svg'); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < T.N; i += 40) { x0 = Math.min(x0, T.x[i]); x1 = Math.max(x1, T.x[i]); z0 = Math.min(z0, T.z[i]); z1 = Math.max(z1, T.z[i]); } const k = 92 / Math.max(x1 - x0, z1 - z0), P = (s) => { const i = Math.round(s) % T.N; return ((T.x[i] - x0) * k + 4).toFixed(1) + ' ' + ((T.z[i] - z0) * k + 4).toFixed(1); }; const line = (p, q) => { let d = 'M' + P(p); for (let s = p + 60; s < q; s += 60) d += 'L' + P(s); return d + 'L' + P(q); }; v.setAttribute('viewBox', `0 0 ${((x1 - x0) * k + 8).toFixed(0)} ${((z1 - z0) * k + 8).toFixed(0)}`); v.setAttribute('aria-hidden', 'true'); for (const d of [line(0, T.N), line(a, b)]) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); v.append(p); } return v; }
function ui() {
  const radios = (id, key, opts, cb, face, tag = '') => { const f = $(id); for (const [v, n] of opts) { const l = document.createElement('label'), i = document.createElement('input'), s = document.createElement('span'); i.type = 'radio'; i.name = key + tag; i.id = key + tag + '-' + v; i.checked = S[key] === v; if (face) face(s, v, n); else s.textContent = n; i.onchange = () => { S[key] = v; save(); cb?.(v); }; l.append(i, s); f.append(l); } };
  const note = (m, id = 'note') => { $(id).textContent = m; clearTimeout(note[id]); note[id] = setTimeout(() => $(id).textContent = '', 7000); };
  const info = { race: ['Full lap', '7 rivals, 20.8 km', 0, T.N], sprint: ['Sprint', '7 rivals, 8 km', 0, 7958], trial: ['Time trial', 'Flying lap, alone', 0, T.N], roam: ['Free roam', 'Towns, roads, countryside', 0, T.N] };
  radios('fSession', 'session', Object.keys(info).map(k => [k]), () => rv(), (s, v) => { const [n, d, a, b] = info[v], e = document.createElement('em'), t1 = document.createElement('b'), t2 = document.createElement('small'), t3 = document.createElement('small'); t1.textContent = n; t2.textContent = d; t3.id = 'best-' + v; e.append(t1, t2, t3); const o = outline(a, b); if (v === 'roam') { o.lastChild.setAttribute('d', ROADS); s.classList.add('country'); } s.append(o, e); });
  const rv = () => { $('fRivals').style.opacity = S.session === 'trial' || S.session === 'roam' ? .4 : 1; }; rv(); bests();
  radios('fLevel', 'level', [['rookie', 'Rookie'], ['racer', 'Racer'], ['pro', 'Pro']], v => note({ rookie: 'Rookie: brakes for you when you are too fast, automatic gears, strong stability control.', racer: 'Racer: automatic gears, ABS and traction control, coloured line on the road.', pro: 'Pro: you shift, no line, barely any stability control. ABS and traction control stay, as in a real GT3.' }[v]));
  radios('fRivals', 'rivals', [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']]);
  const sky = (s, v, n) => s.append(icon(v), n); radios('fWeather', 'weather', WX, () => { pickWeather(); note(S.weather === 'dynamic' ? 'The weather builds, breaks and dries as you drive. Wet tarmac has about a fifth less grip.' : ''); }, sky); radios('fWeather2', 'weather', WX, pickWeather, sky, '2');
  // display: every change shows at once on the real thing behind the sheet
  const parts = [['pos', 'Position'], ['board', 'Standings'], ['time', 'Lap time'], ['map', 'Map'], ['wx', 'Weather'], ['dial', 'Rev counter'], ['names', 'Corner names'], ['btns', 'Extra buttons'], ['more', 'Extra controls']], LITE = ['board', 'map', 'wx', 'names', 'btns'];
  const preset = () => S.hide.length === 0 ? 'all' : S.hide.length === parts.length ? 'none' : S.hide.length === LITE.length && LITE.every(k => S.hide.includes(k)) ? 'lite' : ''; S.show = preset(); radios('fShow', 'show', [['all', 'Everything'], ['lite', 'Essentials'], ['none', 'Nothing']], v => { S.clean = false; S.hide = v === 'all' ? [] : v === 'lite' ? [...LITE] : parts.map(q => q[0]); save(); sync(); display(); });
  for (const [k, n] of parts) { const l = document.createElement('label'), i = document.createElement('input'), t = document.createElement('span'); i.type = 'checkbox'; i.id = 'part-' + k; t.textContent = n; i.onchange = () => { S.clean = false; S.hide = i.checked ? S.hide.filter(q => q !== k) : [...S.hide, k]; S.show = preset(); save(); sync(); display(); }; l.append(i, t); $('parts').append(l); }
  const RANGE = [['vSize', 'size'], ['vSee', 'see'], ['vPad', 'padSize'], ['vPadSee', 'padSee'], ['vDead', 'dead'], ['vSoft', 'soft'], ['vVib', 'vib']]; const sync = () => { for (const [k] of parts) $('part-' + k).checked = !S.hide.includes(k); for (const v of ['all', 'lite', 'none']) $('show-' + v).checked = preset() === v; for (const v of ['right', 'left']) $('side-' + v).checked = S.side === v; for (const [id, k] of RANGE) $(id).value = S[k]; };
  for (const [id, k] of RANGE) $(id).oninput = e => { S[k] = +e.target.value; save(); display(); if (k === 'vib') input.pad.shake(.8, .8, performance.now(), S.vib); };
  radios('fSide', 'side', [['right', 'Right'], ['left', 'Left']], display); sync(); $('sReset').onclick = () => { Object.assign(S, { size: 1, see: 1, hide: [], clean: false, padSize: 1, padSee: 1, side: 'right' }); save(); sync(); display(); };
  const TABS = [['show', 'Display'], ['gfx', 'Graphics'], ['pad', 'Controller'], ['game', 'Game']]; S.tab = 'show'; radios('fTab', 'tab', TABS, tabTo); tabTo('show'); display(); $('bClean').onclick = () => ev('clean');
  radios('fSteer', 'steer', [['touch', 'Slide'], ['tilt', 'Tilt']], async v => { if (v === 'tilt') { const ok = await input.enableTilt(); if (!ok) { S.steer = 'touch'; save(); $('steer-touch').checked = true; note('No tilt data here. The Claude app does not pass it on; open this page in Safari to steer by tilting.', 'sNote'); } else note('Hold the iPad like a steering wheel. The angle you hold when you press Drive is straight ahead.', 'sNote'); } else input.disableTilt(); });
  if (S.steer === 'tilt') { S.steer = 'touch'; $('steer-touch').checked = true; }
  // graphics: a preset, or everything by hand. The first change by hand starts from whatever is on screen now.
  const again = () => { save(); setTimeout(() => location.reload(), 350); }, own = () => { S.gfx = Object.fromEntries([...KEYS, 'px'].map(k => [k, Q[k]])); if (S.qual !== 'custom') { S.qual = 'custom'; $('qual-custom').checked = true; if (!Q.blur) { Q.blur = 1; Q.mb = S.gfx.mb = 0; } } save(); };
  radios('fQual', 'qual', [['auto', 'Standard'], ['high', 'Best'], ['light', 'Light'], ['custom', 'My own']], v => { if (v === 'custom') { own(); $('gNote').textContent = 'Now every setting below is yours.'; return; } $('gNote').textContent = 'Reloading with the new picture setting'; again(); });
  let rt = 0; live = resolution($('gfx'), PIC, { least: LEAST, most: MOST, now: () => ({ share: gov.now, held: gov.held }) }, () => { save(); govern(); if (state === 'pause') gov.now = gov.goal; sharp(); clearTimeout(rt); if (Math.abs(made - room()) > .004 || r.domElement.width !== Math.round(innerWidth * DPR * Math.max(MOST, PIC.man ? PIC.pct : 0))) rt = setTimeout(() => { resize(); peek = 6; }, 220); peek = 6; live(); badge(); });
  const show = panel($('gfx'), Q, (k, re) => { own(); if (re) { $('gReload').hidden = false; return; } if (k === 'msaa' || (k === 'dof' || k === 'mb') && post.wants !== post.has_) resize(); wx.haze = Q.haze; post.tune(); if (/^(trees|forest|close|grass|near)$/.test(k)) { W.flora.kq = null; W.flora.reset(); } peek = 6; });
  $('gReload').onclick = again; $('gFps').checked = !!S.fps; $('gFps').onchange = e => { S.fps = e.target.checked; save(); badge(); }; badge(); wx.haze = Q.haze;
  radios('fGuide', 'guide', [['auto', 'By driving level'], ['on', 'On'], ['off', 'Off']]);
  radios('fUnit', 'unit', [['kmh', 'km/h'], ['mph', 'mph']], () => $('unit').textContent = S.unit === 'mph' ? 'mph' : 'km/h'); $('unit').textContent = S.unit === 'mph' ? 'mph' : 'km/h';
  // cars: tap a picture, or swipe across the car itself
  const C = $('cars'); const pick = async (n, scroll) => { const [id, name] = LIVERIES[n = (n + LIVERIES.length) % LIVERIES.length]; S.car = id; save(); $('carName').textContent = name; [...C.children].forEach((x, i) => x.setAttribute('aria-pressed', i === n)); if (scroll) { const b = C.children[n]; C.scrollTo({ left: b.offsetLeft - C.offsetLeft - C.clientWidth / 2 + 46, behavior: 'smooth' }); } const [c, f] = await G.paint(id, true); if (S.car !== id || stage) return; /* a replay shows the car that was recorded; leaving it puts the chosen one back */ const M = view.M.body_paint_primary; if (M.map === c) return; M.map = c; M.roughnessMap = M.metalnessMap = M.clearcoatMap = f; M.needsUpdate = true; G.forget(id); };
  cycle = d => pick(at() + d, true); LIVERIES.forEach(([id, name], i) => { const b = document.createElement('button'); b.style.backgroundImage = `url(assets/car/s_${id}.webp)`; b.setAttribute('aria-label', name); b.onclick = () => pick(i); C.append(b); }); const at = () => Math.max(0, LIVERIES.findIndex(l => l[0] === S.car)); pick(at(), true); let sx = null; const gl = $('gl'); gl.addEventListener('pointerdown', e => sx = state === 'menu' ? e.clientX : null); addEventListener('pointerup', e => { if (sx != null && state === 'menu' && Math.abs(e.clientX - sx) > 60) pick(at() + (e.clientX < sx ? 1 : -1), true); sx = null; });
  for (const [ids, k, s] of [[['vFx', 'vFx2'], 'fx', 'fx'], [['vMu', 'vMu2'], 'mu', 'music']]) { snd.vol[s] = S[k]; for (const id of ids) { $(id).value = S[k]; $(id).oninput = e => { S[k] = +e.target.value; snd.setVol(s, S[k]); for (const q of ids) $(q).value = S[k]; save(); }; } }
  $('go').onclick = async () => { snd.unlock(); if (S.full && !fullNow()) full(true); if (input.tiltOn) input.centre(); $('go').textContent = 'To the grid'; $('go').disabled = true; try { await start(); } finally { $('go').textContent = 'Drive'; $('go').disabled = false; } };
  $('bSet').onclick = $('pSet').onclick = () => settings(true); $('pMap').onclick = $('map').onclick = openMap; $('sBack').onclick = () => settings(false); $('bCredits').onclick = () => $('credits').hidden = false; $('cBack').onclick = () => $('credits').hidden = true; $('bPause').onclick = () => ev('pause'); $('bCam').onclick = () => ev('camera'); $('bReset').onclick = () => ev('reset'); fullUi(); orbitUi(); $('bRec').onclick = () => record(!rec.on); $('bLights').onclick = () => ev('lights'); $('bLimit').onclick = () => ev('limit'); $('bWipe').onclick = () => ev('wipers'); gadgets(); replayUi(); $('bMusic').onclick = () => ev('music'); $('wxNow').onclick = () => ev('weather'); $('pGo').onclick = () => ev('pause'); $('pAgain').onclick = $('rAgain').onclick = () => { snd.unlock(); start(); }; $('pMenu').onclick = $('rMenu').onclick = toMenu; $('sUp').onpointerdown = e => { e.preventDefault(); ev('up'); }; $('sDown').onpointerdown = e => { e.preventDefault(); ev('down'); };
  // first tap anywhere wakes the sound, as iPadOS requires
  addEventListener('pointerdown', () => { padMode(false); if (snd.ctx?.state === 'running') return; snd.unlock(); if (snd.playing) snd.el.play().catch(() => 0); else if (state === 'menu' && S.music) snd.play(0); }); snd.onTrack = ([, n, a]) => { if (state !== 'menu') say(`${n}, ${a}`, 'corner', 3); }; $('steerZone').addEventListener('pointerdown', () => $('pads').classList.add('used'));
  // Safari turns only the first finger on the glass into a click. With one finger holding the wheel or a pedal, every further tap is
  // recognised here, so view, pause, weather, menus and the rest all work while driving.
  const HIT = 'button,input,label,a[href]', taps = new Map(); let mine = null, mineT = 0; const hit = e => document.elementFromPoint(e.clientX, e.clientY)?.closest?.(HIT);
  addEventListener('pointerdown', e => { if (e.isPrimary) return; const b = e.target.closest?.(HIT); if (!b || b.classList.contains('shift') || b.type === 'range') return; taps.set(e.pointerId, { b, x: e.clientX, y: e.clientY }); b.classList.add('tap'); }, true);
  const lift = (e, go) => { const q = taps.get(e.pointerId); if (!q) return; taps.delete(e.pointerId); q.b.classList.remove('tap'); if (!go || q.b.disabled || Math.abs(e.clientX - q.x) + Math.abs(e.clientY - q.y) > 40 || hit(e) !== q.b) return; mine = q.b; mineT = performance.now(); q.b.click(); };
  addEventListener('pointerup', e => lift(e, true), true); addEventListener('pointercancel', e => lift(e, false), true);
  addEventListener('click', e => { if (e.isTrusted && mine && performance.now() - mineT < 700 && (mine === e.target || mine.contains(e.target))) { e.stopImmediatePropagation(); e.preventDefault(); } }, true); // a browser that does send its own click must not press the button twice
  document.addEventListener('gesturestart', e => e.preventDefault()); document.addEventListener('dblclick', e => e.preventDefault()); document.addEventListener('visibilitychange', () => { if (document.hidden) { if (state === 'race') ev('pause'); } });
}
// ---------- full screen: the only way a page can get rid of the iPad's clock. Needs a tap, and the browser has to allow it at all.
const fullNow = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
async function full(on) { const e = document.documentElement, d = document; try { if (on) await (e.requestFullscreen ? e.requestFullscreen({ navigationUI: 'hide' }) : e.webkitRequestFullscreen()); else await (d.exitFullscreen ? d.exitFullscreen() : d.webkitExitFullscreen()); return true; } catch { return false; } }
function fullUi() {
  const d = document, b = $('bFull'), show = () => { const on = fullNow(); d.body.classList.toggle('full', on); b.setAttribute('aria-pressed', on); }; if (!(d.fullscreenEnabled || d.webkitFullscreenEnabled)) return; b.hidden = false;
  b.onclick = async () => { const on = !fullNow(); S.full = on; save(); if (!await full(on) && on) { S.full = false; save(); toast('This device does not allow full screen here.'); } show(); }; for (const n of ['fullscreenchange', 'webkitfullscreenchange']) d.addEventListener(n, show);
}
// ---------- display settings and the controller
function display() { const b = document.body, st = document.documentElement.style; for (const k of ['pos', 'board', 'time', 'map', 'wx', 'dial', 'names', 'btns', 'more']) b.classList.toggle('h-' + k, S.hide.includes(k)); b.classList.toggle('clean', S.clean); b.classList.toggle('swap', S.side === 'left'); st.setProperty('--ui', S.size); st.setProperty('--see', S.see); st.setProperty('--ctl', S.padSize); st.setProperty('--pads', S.padSee); input.ctl = S.padSize; input.swap = S.side === 'left'; input.dead = S.dead; input.soft = S.soft; input.rest(); }
function tabTo(v) { S.tab = v; document.body.classList.toggle('gfxtab', v === 'gfx'); for (const e of document.querySelectorAll('[data-tab]')) e.hidden = e.dataset.tab !== v; $('sReset').hidden = v !== 'show'; $('bCredits').hidden = v !== 'game'; if (v === 'pad') padKeys(); }
function settings(open) { // from the garage, a stand-in race display fills the screen so size and strength can be judged
  $('settings').hidden = !open; document.body.classList.toggle('setting', open); if (state !== 'menu') { $('pause').hidden = open; return; } for (const i of ['hud', 'pads']) $(i).hidden = !open; if (!open) { for (const k in was) delete was[k]; return; }
  set('posN', '3'); set('posOf', 'of 8, 12.4 km to go'); set('tLap', '4:07.3'); set('gear', '4'); set('kmh', S.unit === 'mph' ? '116' : '187'); gauge({ rpm: 6200 }); drawMap([me]); $('board').replaceChildren(...['Crest', 'Halvorn', 'You', 'Echo', 'Keldberg'].map((n, i) => { const li = document.createElement('li'), a = document.createElement('b'), c = document.createElement('span'), g = document.createElement('i'); g.style.fontStyle = 'normal'; a.textContent = i + 1; c.textContent = n; g.textContent = ['−3.1', '−0.8', '', '+0.6', '+2.4'][i]; if (i === 2) li.className = 'me'; li.append(a, c, g); return li; })); $('wxNow').lastElementChild.textContent = wx.label; $('wxNow').dataset.k = '';
}
const SHAPE = { 0: 'M5 5 19 19M19 5 5 19', 1: 'M12 4a8 8 0 1 0 .01 0z', 2: 'M5 5h14v14H5z', 3: 'M12 4 21 19H3z' }, TINT = { ps: ['#8db4f2', '#ff8a8a', '#f0a6d8', '#6fdcc0'], xbox: ['#7ed957', '#ff6b5e', '#5fb0ff', '#ffd23c'] };
const NAME = { ps5: { 4: 'L1', 5: 'R1', 6: 'L2', 7: 'R2', 8: 'Create', 9: 'Options', 10: 'L3', 11: 'R3' }, ps4: { 4: 'L1', 5: 'R1', 6: 'L2', 7: 'R2', 8: 'Share', 9: 'Options', 10: 'L3', 11: 'R3' }, xbox: { 0: 'A', 1: 'B', 2: 'X', 3: 'Y', 4: 'LB', 5: 'RB', 6: 'LT', 7: 'RT', 8: 'View', 9: 'Menu', 10: 'LS', 11: 'RS' } };
// a button drawn the way it looks on the controller in your hands
function key(i) { const k = input.pad.kind, ps = k === 'ps5' || k === 'ps4', e = document.createElement('span'); e.className = 'kb'; if (typeof i === 'string') { e.textContent = i; return e; } if (i < 4) { e.classList.add('r'); e.style.color = (ps ? TINT.ps : TINT.xbox)[i]; if (ps) { const v = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); v.setAttribute('viewBox', '0 0 24 24'); p.setAttribute('d', SHAPE[i]); v.append(p); e.append(v); return e; } } e.textContent = (NAME[k] || NAME.xbox)[i]; return e; }
function padKeys() { const P = input.pad; $('padName').textContent = P.on ? P.name + ' connected' + (P.canShake ? '' : '. This browser does not pass on vibration.') : 'None yet. Pair it under Settings, Bluetooth on the iPad, then press any button on it.'; $('vVib').disabled = P.on && !P.canShake; const L = [['Left stick', 'Steer'], ['Right stick', 'Look around, turn the chase camera'], [7, 'Throttle'], [6, 'Brake, reverse when stopped'], [5, 'Gear up'], [4, 'Gear down'], [1, 'Handbrake'], [3, 'Change view'], [2, 'Back on the road'], [11, 'Look behind'], [10, '60 km/h limiter'], ['D-pad up', 'Headlights'], [8, 'Hide or show display'], ['D-pad down', 'Next weather'], ['D-pad right', 'Next song'], ['D-pad left', 'Music on or off'], [9, 'Pause']]; $('keys').replaceChildren(...L.map(([k, t]) => { const li = document.createElement('li'); li.append(key(k), t); return li; })); for (const e of document.querySelectorAll('.keys')) e.replaceChildren(key(0), 'Choose', key(1), 'Back'); }
let padOn = false; function padMode(on) { if (on === padOn) return; padOn = on; document.body.classList.toggle('padmode', on); if (!on) nav.mark(null); }
const nav = new Menu(['credits', 'film', 'filmSet', 'replay', 'settings', 'results', 'pause', 'menu']); let navTop = null, toastT = 0;
function toast(m, s = 4) { const e = $('toast'); e.textContent = m; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), s * 1000); }
function padMenu(dt) {
  const P = input.pad; if (!P.live) return; const top = nav.top(); if (!top) { navTop = null; return; } if (top !== navTop) { navTop = top; if (padOn) nav.start(); } const d = P.step(dt), id = top.id; if (d) { if (!padOn) { padMode(true); nav.start(); } else nav.go(d); }
  if (P.hit(0)) { if (!padOn) { padMode(true); nav.start(); } else nav.press(); } if (P.hit(1)) { padMode(true); if (id === 'credits') $('cBack').click(); else if (id === 'settings') settings(false); else if (id === 'pause') ev('pause'); else if (id === 'results') toMenu(); else if (id === 'replay') leave(); else if (id === 'filmSet') $('xNo').click(); } if (P.hit(9)) { if (id === 'pause') ev('pause'); else if (id === 'menu') $('go').click(); else if (id === 'settings') settings(false); }
  const l = P.hit(4), r = P.hit(5); if (l || r) { padMode(true); if (id === 'menu') cycle(r ? 1 : -1); else if (id === 'settings') { const T3 = ['show', 'pad', 'game'], v = T3[(T3.indexOf(S.tab) + (r ? 1 : 2)) % 3]; $('tab-' + v).click(); nav.mark($('tab-' + v)); } } if (P.hit(3) && id === 'menu') { S.weather = WX[(WX.findIndex(w => w[0] === S.weather) + 1) % WX.length][0]; save(); pickWeather(); } P.hit(2); P.hit(8);
}
let cycle = () => 0, awake = null;
// with only a controller in use nobody touches the screen, and the iPad would dim and lock
async function stayAwake(on) { try { if (on && !awake) { awake = await navigator.wakeLock.request('screen'); awake.addEventListener('release', () => awake = null); } else if (!on && awake) { await awake.release(); awake = null; } } catch { awake = null; } }
// kerbs, gravel, slides, ABS and knocks through the controller
function rumble() { const P = input.pad; if (!S.vib || input.last !== 'pad' || !P.canShake) return; const c = me, v = Math.min(1, c.speed / 30); let k = 0, g = 0, sl = 0, ab = 0; for (let i = 0; i < 4; i++) { const w = c.wheels[i]; if (w.Fz < 200) continue; if (w.surf === 1) k += .25; else if (w.surf >= 3) g += .25; sl = Math.max(sl, clamp((w.slip - 1) * .7, 0, 1) * clamp(w.slipSpeed / 4, 0, 1)); if (w.abs < .95) ab = 1; } P.shake(g * v * .55 + clamp(c.hit / 9, 0, 1) + (c.shifted ? .3 : 0), k * v * .8 + g * v * .3 + sl * .35 + ab * .25 + (c.rpm > 7700 ? .12 : 0), performance.now(), S.vib, ab * .5, clamp((1 - c.tc) * 1.2, 0, 1) * .4); }
function bests() { for (const k of ['race', 'sprint', 'trial']) { const b = store.get('best.' + k, null); const e = $('best-' + k); if (e) e.textContent = b ? 'Best ' + fmt3(b) : 'No time yet'; } }
function pickWeather() { wx.set(S.weather); for (const t of ['', '2']) $('weather' + t + '-' + S.weather).checked = true; }
function show(...ids) { for (const i of ['menu', 'hud', 'pads', 'pause', 'results', 'settings', 'replay', 'film', 'filmSet']) $(i).hidden = !ids.includes(i); }
// the same drifting cloud shadows the shaders draw, for the light on the cars
const fr = v => v - Math.floor(v), h21 = (x, y) => { x = fr(x * 123.34); y = fr(y * 456.21); const d = x * (x + 45.32) + y * (y + 45.32); x += d; y += d; return fr(x * y); }, vn = (x, y) => { const a = Math.floor(x), b = Math.floor(y); let f = x - a, g = y - b; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); return lerp(lerp(h21(a, b), h21(a + 1, b), f), lerp(h21(a, b + 1), h21(a + 1, b + 1), f), g); };
function cloudAt(x, z) { const c = U.uCloud.value; if (c.x < .01) return 1; const p = x * .0031 + c.y, q = z * .0031 + c.z, n = vn(p, q) * .65 + vn(p * 2.7, q * 2.7) * .35, k = clamp((n - .44) / .18, 0, 1); return 1 - c.x * k * k * (3 - 2 * k); }
function weather(dt) {
  if (rp) rp.weather(wx, dt); else wx.step(dt, state === 'menu' ? 9 : 1); const cs = cloudAt(me.p[0], me.p[2]); for (const l of suns) l.color.copy(U.uSunCol.value).multiplyScalar(cs); G.pick(wx);
  wx.lit = cs; G.over = wx.over; { const w = clamp(wx.v[1] * 1.7 + Math.max(0, wx.wet - .2) * .8, 0, 1), k = G.wetness || 0; G.wetness = rp ? rp.wetness : k + clamp(w - k, -dt * .02, dt * .30); } snd.wetK = wx.wet; if (state === 'race' && wx.changed) { wx.changed = false; say({ clear: 'Sun is coming out', cloudy: 'Clouds moving in', overcast: 'Clouding over', drizzle: 'Light rain on the way', rain: 'Rain on the way', storm: 'Storm on the way', fog: 'Fog rolling in' }[wx.kind], 'corner', 3.5); }
}
let sweep = 0, wash = 0, plume = 0, lens = 0; const wipeEnds = [0, 0];
// the blade goes back and forth whenever there is water, whoever is looking. Gives the seconds a stroke takes, 0 while it is parked
function blade(dt) {
  const rn = Math.min(1.15, wx.v[1] + plume * .8), per = lerp(1.5, .52, rn); if (rp) { sweep = rp.sweep; wash = rp.wash; return wash < .002 && sweep === 0 ? 0 : per; }
  if (!wipeOn && wx.v[1] < .001 && plume < .02 && wash < .002 && sweep === 0) return 0; wash += (clamp(rn * 1.35, 0, 1) - wash) * Math.min(1, dt * .8); const on = wipeOn || wash > .04; if (on || sweep > .02) sweep = (sweep + dt / per) % 2; if (!on && sweep < .04) sweep = 0; return per;
}
// wiper and the beads of water it clears, in screen space
function screenWater(dt, cockpit, F) {
  const per = blade(dt), A = 52, B = -40; if (!per) { F.drop.value.x = 0; view.wipe(A); return; } const on = wipeOn && !rp || wash > .04; const th = wipeEnds; for (let i = 0; i < 2; i++) { view.wipe(i ? B : A); view.settle(view.wiper); /* the car where it is now: with last frame's place the blade was a metre off at speed */ v1.set(0, .03, -.70).applyMatrix4(view.wiper.matrixWorld).project(cam2); v2.set(0, 0, 0).applyMatrix4(view.wiper.matrixWorld).project(cam2); const k = cam2.aspect, px = v2.x * .5 * k, py = v2.y * .5; F.wipe.value.x = px; F.wipe.value.y = py; const x = v1.x * .5 * k - px, y = v1.y * .5 - py; F.wip2.value.x = Math.sqrt(x * x + y * y) * 1.02; th[i] = Math.atan2(x, y); } const flip = th[0] > th[1]; F.wipe.value.z = Math.min(th[0], th[1]); F.wipe.value.w = Math.max(th[0], th[1]); let pos = sweep < 1 ? sweep : 2 - sweep; const deg = lerp(A, B, pos); view.wipe(!on && sweep === 0 ? A : deg); F.wip2.value.y = flip ? (sweep + 1) % 2 : sweep; F.wip2.value.z = per; F.drop.value.set(cockpit ? wash : 0, clamp(me.speed / 42, 0, 1.6) - .25, 0, 0);
}
function clearRivals() { for (const v of rivals) { W.scene.remove(v.view.root); G.spare.push(v.view); } rivals = []; riv = []; riviews = []; all = [me]; shadow.remove(); shadow.add(view); }
function toMenu() { if (rec.on) record(false); if (land?.on) { land.leave(); onto(lapT); W.prefetch(MENU_S); } state = 'menu'; race = null; wx.set(S.weather, true); bests(); clearRivals(); fx?.clear(); me.place(MENU_S, .8, 0, MENU_YAW); me.inp.brake = 1; for (let i = 0; i < 60; i++) me.step(1 / 60); me.steer = .22; me.wheels[0].steer = me.wheels[1].steer = .3; view.steerShow = 1; show('menu'); snd.idle?.(); snd.mute(false); if (snd.playing) snd.play(0); W.flora.reset(); document.body.classList.remove('cockpit'); }

// ---------- session
// ---------- the map: small in the corner, large with fast travel
let chart = null, here = '';
function atlas() {
  const c = new Chart(land.map, lapT, q => travel(q)), P = [['Adenau, market square', -2420, -2612, 1.9], ['Nürburg, below the castle', -850, 1900, .3], ['Nordschleife entrance', 190, 1395, -2], ['Breidscheid', -900, -1880, 0], ['Quiddelbach', -1825, 850, 0], ['Herschbroich', 431, -695, 0], ['Müllenbach', -3648, 4248, 0], ['Herresbach', 4062, 274, 0]]; $('wPlaces').replaceChildren(...P.map(([n, x, z, a]) => { const b = document.createElement('button'); b.textContent = n; b.onclick = () => { const q = land.map.snap(x, z, 300, 2); c.x = q.x - X0; c.y = q.z - Z0; c.choose(q.x, q.z, n, a); }; return b; })); c.closed = () => { if (state === 'pause' && $('pause').hidden) { $('pause').hidden = false; } }; return c;
}
function openMap() { if (!race?.roam || rp) return; if (state === 'race') ev('pause'); if (state !== 'pause') return; $('pause').hidden = true; chart.show(true, me); }
async function travel(q) { if (rec.on) record(false); $('pause').hidden = true; post.fin.uniforms.fade.value = 0; draw(.001); state = 'prep'; snd.quiet = true; land.traffic.cars.length = 0; T.ls = lapT.find(q[0], q[1]); T.y = 1e3; await W.prefetch(land.px = q[0], land.pz = q[1]); T.y = land.top(q[0], q[1]); T.n = 0; T.tell(q[0], T.y, q[1]); me.place(q[0], q[1], 0, q[2] - Math.PI / 2); cs.init = false; fx.clear(); fx.last = [null, null, null, null]; W.flora.reset(); for (let i = 0; i < 30; i++) me.step(1 / 60); last = performance.now(); state = 'race'; snd.quiet = false; snd.mute(false); stayAwake(true); }
// where we are: shown at the top, called out when a place begins
function whereabouts() { const w = land.map.where(me.p[0], me.p[2]), lap = T.onLap() && T.y > lapT.height(T.o.s, T.o.d) - 2; if (lap) { w.road = 'Nordschleife'; w.place = ''; let b = null; for (const c of lapT.meta.corners) { const g = lapT.gap(T.o.s, c[0]); if (g > -60 && g < 60) b = c[1]; } if (b) w.place = b; } set('posOf', [w.road, w.place].filter(Boolean).join(', ') || 'Eifel'); const h = lap ? 'Nordschleife' : w.place; if (h && h !== here) { here = h; if (race.t > 1) say(h, 'corner', 2.6); } else if (!h && here && !w.road) here = ''; }
// Free roam leaves the lap: the same car, weather and sound, but another ground under the wheels, and the country of land.js all around
function onto(G_) { if (G_ === lapT && shadow.guests) { shadow.S.remove(land.fleet.GG); shadow.guests = null; } T = G_; for (const o of [me, fx, fly]) o.T = T; document.body.classList.toggle('roam', T !== lapT); }
async function start(at) {
  const kind = S.session, L = LEVEL[S.level], roam = kind === 'roam'; if (rec.on) record(false); show(); state = 'prep'; clearRivals(); fx.clear(); if (!roam && land?.on) { land.leave(); onto(lapT); }
  if (roam) { if (!land) { toast('Loading the country around the Nürburgring', 9); land = new Land(W); } await land.init(); $('toast').classList.remove('on'); chart ||= atlas(); land.who = () => me; land.enter(); shadow.guests = f => land.fleet.guests(f); shadow.S.add(land.fleet.GG); onto(land.ground); const q = Array.isArray(at) ? at : land.home; T.ls = lapT.find(q[0], q[1]); T.y = 1e3; await W.prefetch(land.px = q[0], land.pz = q[1]); T.y = land.top(q[0], q[1]); T.n = 0; T.tell(q[0], T.y, q[1]); land.spot = q; } else await W.prefetch(kind === 'trial' ? 20250 : 20740); await snd.up;
  wx.set(S.weather, true); limiter = wipeOn = false; gadgets();
  race = { kind, roam, end: kind === 'sprint' ? 7958 : T.N, t: 0, go: false, done: false, cd: 0, fuel: 62, best: store.get('best.' + kind, null), prof: store.get('prof.' + kind, null), rec: [], n: 0, off: 0, wrong: 0, nc: 0 }; T.meta.corners.forEach(c => c[4] = 0); post.fin.uniforms.fade.value = 0;
  Object.assign(me.assist, { auto: !!L.auto, stability: L.stab, caster: L.caster, abs: true, tc: true, steerHelp: true }); document.body.classList.toggle('manual', !L.auto); me.inp = { steer: 0, throttle: 0, brake: 1, hand: 0 }; for (const w of me.wheels) w.temp = 78;
  if (roam) { const q = land.spot; me.place(q[0], q[1], 0, q[2] - Math.PI / 2); race.go = true; me.inp.brake = 1; } else if (kind === 'trial') { me.place(20250, T.at(T.lineS, 20250), 42); race.go = true; race.flying = true; me.inp.brake = 0; } else {
    const grid = T.meta.grid, n = 8, mine = 7; me.place(...grid[mine]); const names = LIVERIES.filter(l => l[0] !== S.car); const order = [0, 1, 2, 3, 4, 5, 6]; await Promise.all(order.map(async i => { const v = await G.rival(names[i][0]); const c = new Car(T); c.id = i; c.place(...grid[i]); c.assist.stability = .4; c.name = names[i][1]; const d = new Driver(c, plan, { pace: PACE[S.rivals] + .016 - i * .0045 + (Math.random() - .5) * .006 }); d.base = d.pace; rivals.push({ car: c, view: v, drv: d, id: names[i][0] }); })); rivals.sort((a, b) => a.car.id - b.car.id); for (const q of rivals) { W.scene.add(q.view.root); q.view.root.traverse(o => o.layers.enable(1)); shadow.add(q.view); q.view.root.updateMatrixWorld(true); }
    riv = rivals.map(q => q.car); riviews = rivals.map(q => q.view); all = [me, ...riv]; await upload(rivals.flatMap(q => [q.view.M.body_paint_primary.map, q.view.M.body_paint_primary.roughnessMap]));
  }
  for (const c of cars()) { c.last = c.s; c.prog = T.gap(0, c.s); c.fin = null; } me.name = 'You'; compile(); if (rivals.length) { for (const q of rivals) { q.view.light(q.car, .01); q.view.settle(q.view.l0, q.view.l1); } rehearse(); } show('hud', 'pads'); setView(S.view); state = 'race'; stayAwake(true); if (snd.ctx?.state !== 'running') toast('Tap the screen once to turn the sound on', 7); settle(); snd.quiet = false; snd.mute(false); if (S.music) snd.play(1 + Math.random() * (TRACKS.length - 1) | 0); else snd.stop(); if (kind !== 'trial' && !roam) snd.one('start', .8); W.flora.reset(); padsOff = input.last !== 'touch'; document.body.classList.toggle('nopads', padsOff);
}
const cars = () => all;
function settle() { for (const c of cars()) if (!race.flying) { c.inp.brake = 1; for (let i = 0; i < 40; i++) c.step(1 / 60); c.last = c.s; } }
function viewed(v) { const b = document.body.classList; b.toggle('cockpit', v === 'cockpit'); b.toggle('chase', v === 'chase'); } // what only makes sense in some views comes and goes with them
function setView(v) { S.view = v; save(); viewed(v); cs.init = false; }
const guide = () => race?.roam || S.guide === 'off' ? 0 : S.guide === 'on' ? 1 : LEVEL[S.level].line;
function ev(n) {
  if (rp) { if (rp.busy) return; if (n === 'pause') roll(!rp.playing); else if (n === 'camera') shot(SHOTS[(SHOTS.findIndex(q => q[0] === rp.cam) + 1) % SHOTS.length][0]); return; }
  if (n === 'pause') { if (state === 'race') { state = 'pause'; $('pause').hidden = false; snd.quiet = true; snd.mute(true); stayAwake(false); } else if (state === 'pause') { stayAwake(true); if (!$('settings').hidden) settings(false); state = 'race'; $('pause').hidden = true; snd.quiet = false; snd.mute(false); last = performance.now(); } return; }
  if (n === 'clean') { S.clean = !S.clean; save(); display(); return; }
  if (n === 'next') { S.music = true; save(); snd.play(1 + (snd.track % (TRACKS.length - 1))); return; }
  if (n === 'music') { if (snd.playing) { S.music = false; snd.stop(); say('Music off', 'corner', 1.5); } else { S.music = true; snd.play(1 + (snd.track % (TRACKS.length - 1))); } save(); return; }
  if (n === 'weather' && state === 'race') { const i = WX.findIndex(w => w[0] === S.weather); S.weather = WX[(i + 1) % WX.length][0]; save(); pickWeather(); say(S.weather === 'dynamic' ? 'Changing weather' : NAMES[S.weather], 'corner', 2.5); return; }
  if (state !== 'race') return; if (n === 'lights') { S.lights = LAMP[(LAMP.indexOf(S.lights) + 1) % 3]; save(); gadgets(); say({ auto: 'Lights automatic', on: 'Lights on', off: 'Lights off' }[S.lights], 'corner', 1.6); } if (n === 'limit') { limiter = !limiter; gadgets(); say(limiter ? '60 km/h limiter on' : 'Limiter off', 'corner', 1.6); } if (n === 'wipers') { wipeOn = !wipeOn; gadgets(); say(wipeOn ? 'Wipers on' : 'Wipers automatic', 'corner', 1.6); }
  if (n === 'camera') setView(VIEWS[(VIEWS.indexOf(S.view) + 1) % VIEWS.length]); if (n === 'reset') putBack(me); if (n === 'up' && !me.assist.auto) me.shift(1); if (n === 'down' && !me.assist.auto) me.shift(-1);
}
function putBack(c, v = 11) { if (race?.roam) { const q = land.nearest(c.p[0], c.p[2], Math.atan2(c.R[2], c.R[8])); c.place(q[0], q[1], 0, q[2] - Math.PI / 2); c.last = c.s; cs.init = false; fx.last = [null, null, null, null]; post.fin.uniforms.fade.value = 0; return; } const s = c.s; let d = T.at(T.lineS, s); for (const o of cars()) if (o !== c && Math.abs(T.gap(o.s, s)) < 7 && Math.abs(o.d - d) < 2.3) d += d > 0 ? -2.6 : 2.6; c.place(s, d, v); c.last = c.s; if (c === me) { cs.init = false; fx.last = [null, null, null, null]; post.fin.uniforms.fade.value = 0; } }
// what the extra buttons switch. Lights: by themselves in the dark, always, or never. The limiter holds pit lane speed, the wipers also run when it is dry
const LAMP = ['auto', 'on', 'off'], PIT = 60 / 3.6; let limiter = false, wipeOn = false;
function gadgets() { $('litN').textContent = { auto: 'Auto', on: 'On', off: 'Off' }[S.lights]; $('wipN').textContent = wipeOn ? 'On' : 'Auto'; $('bLights').classList.toggle('on', S.lights === 'on'); $('bLights').classList.toggle('dead', S.lights === 'off'); $('bLimit').classList.toggle('on', limiter); $('bWipe').classList.toggle('on', wipeOn); }
// a lamp or wiper that came on by itself lights its button up, like the symbol in a real dashboard
let lit = null; function tell(a, b) { const k = (a ? 1 : 0) + (b ? 2 : 0); if (k === lit) return; lit = k; $('bLights').classList.toggle('lit', a); $('bWipe').classList.toggle('lit', b); }
const timers = {}; function say(m, id = 'msg', secs = 2) { const e = $(id); e.textContent = m; e.classList.add('on'); clearTimeout(timers[id]); timers[id] = setTimeout(() => e.classList.remove('on'), secs * 1000); }

let padsOff = null;
function simulate(dt) {
  const R = race, L = LEVEL[S.level]; input.update(dt); const np = input.last !== 'touch'; if (np !== padsOff) { padsOff = np; document.body.classList.toggle('nopads', np); }
  if (!R.go) { // five red lights, then a random hold
    R.cd += dt; const n = Math.min(5, Math.floor((R.cd - 1.6) / .9)); const l = $('lights'); if (n !== R.lit || (R.cd > .6) !== R.lon) { R.lit = n; R.lon = R.cd > .6; l.classList.toggle('on', R.lon); [...l.children].forEach((e, i) => e.classList.toggle('r', i < n)); } R.hold ??= 6.6 + Math.random() * 1.8; if (R.cd > R.hold) { R.go = true; l.classList.remove('on'); say('Go', 'msg', 1); } }
  const I = me.inp; I.steer = input.steer; I.throttle = input.throttle; I.brake = R.go ? input.brake : 1; I.hand = input.hand; if (limiter) I.throttle = Math.min(I.throttle, clamp((PIT - me.vx) * .45 + .08, 0, 1)); rumble(); if (R.done) { R.drv ??= new Driver(me, plan, { pace: .7 }); R.drv.update(dt, all); }
  // automatic gearbox: brake at a standstill selects reverse
  if (me.assist.auto && R.go && !R.done) { if (me.gear > 0 && I.brake > .5 && Math.abs(me.vx) < .8) { R.rev = (R.rev || 0) + dt; if (R.rev > .35) { me.gear = me.nextGear = -1; } } else if (me.gear > 0) R.rev = 0; if (me.gear < 0) { if (input.throttle > .2 && me.vx > -2) { me.gear = me.nextGear = 1; R.rev = 0; } else { I.throttle = input.brake * .7; I.brake = input.throttle; } } }
  // rookie: brake in time for the next corner
  if (R.roam) { T.tell(me.p[0], me.p[1] - .45, me.p[2]); const e = 90, x = me.p[0], z = me.p[2]; if (x < X0 + e || x > MX - e || z < Z0 + e || z > MZ - e) { say('The map ends here', 'msg', 2.5); putBack(me); } land.traffic.update(dt, me); } if (L.brake && R.go && !R.roam && !R.done && me.gear > 0) { const v = me.vx; let need = 0; for (let x = 4; x < 30 + v * 3.2; x += 4) { const vp = T.at(plan.v, me.s + x) * .90 * wx.pace; if (vp < v) need = Math.max(need, (v * v - vp * vp) / (2 * x)); } if (need > 6.2) { I.brake = Math.max(I.brake, clamp((need - 5) / 7, 0, 1)); I.throttle = 0; } else if (need > 3.4) I.throttle = Math.min(I.throttle, clamp((6.2 - need) / 3, 0, 1)); }
  for (const q of rivals) { const c = q.car; if (!R.go) { c.inp.throttle = 0; c.inp.brake = 1; } else { const g = c.prog - me.prog; q.drv.pace = q.drv.base * (1 + clamp(-g * .00028, -BAND[S.rivals], BAND[S.rivals] * .5)) * (c.fin != null ? .75 : 1); q.drv.update(dt, all); } if (q.drv.stuck > 3.5 || c.R[4] < .3) { q.drv.stuck = 0; if (Math.abs(T.gap(c.s, me.s)) > 45 || q.drv.stuck2++ > 1) putBack(c, 14); } }
  for (const c of all) { c.gripScale = wx.grip; c.draft = 0; for (const o of all) if (o !== c) { const g = T.gap(c.s, o.s); if (g > 3 && g < 48 && Math.abs(o.d - c.d) < 1.9) c.draft = Math.max(c.draft, 1 - g / 48); } }
  const sub = Math.max(4, Math.ceil(dt * 480)); for (const c of all) c.step(dt, c === me ? sub : Math.max(3, Math.ceil(dt * 330))); for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) collide(all[i], all[j]);
  if (R.go && !R.flying) R.t += dt; if (R.roam) { me.last = me.s; me.prog = 0; } else for (const c of all) { c.prog += T.gap(c.last, c.s); c.last = c.s; if (R.go && c.fin == null && c.prog >= R.end) { c.fin = R.t; if (c === me) finish(); } }
  if (R.flying && me.prog >= 0) { R.flying = false; R.t = 0; say('Lap started', 'corner', 2); } R.fuel -= me.throttle * dt * .031;
  if (!R.done && !R.flying && me.prog > 0) { const k = Math.floor(me.prog / 100); if (k >= R.rec.length) R.rec[k] = +R.t.toFixed(2); if (R.prof && R.prof[k] != null) { const a = R.prof[k], b = R.prof[k + 1] ?? a, f = me.prog / 100 - k; R.delta = R.t - (a + (b - a) * f); } }
  // upside down or stranded
  if (me.R[4] < .25) { R.flip = (R.flip || 0) + dt; if (R.flip > 2.2) { R.flip = 0; putBack(me); } } else R.flip = 0; const dir = me.v[0] * me.lap.tx + me.v[2] * me.lap.tz; R.wrong = dir < -4 && !R.roam ? R.wrong + dt : 0; if (R.wrong > 1.5) say('Wrong way', 'msg', .6);
  for (const c of T.meta.corners) { const g = T.gap(me.s, c[0]); if (g > 0 && g < 40 + me.vx * 2.2 && !c[4] && me.prog > -50) { c[4] = 1; const base = c[1].replace(/ \d+$/, ''); if (base !== R.lastC) { R.lastC = base; say(base, 'corner', 2.8); } } }
}
function finish() {
  const R = race; R.done = true; const time = R.t, old = R.best; const rec = old == null || time < old; if (rec) { store.set('best.' + R.kind, time); store.set('prof.' + R.kind, R.rec); } say('Finish', 'msg', 2.5);
  setTimeout(() => { if (race !== R) return; state = 'done'; const list = R.kind === 'trial' ? [] : cars().map(c => ({ n: c.name, me: c === me, t: c.fin, p: c.prog })).sort((a, b) => (a.t ?? 1e9) - (b.t ?? 1e9) || b.p - a.p); const pos = list.findIndex(q => q.me) + 1; $('rTime').textContent = fmt3(time); $('rHead').textContent = R.kind === 'trial' ? 'Lap done' : pos === 1 ? 'You won' : `You finished ${pos}${pos === 2 ? 'nd' : pos === 3 ? 'rd' : 'th'}`; $('rSub').textContent = (old == null ? 'First time on the board.' : rec ? `New personal best, ${(old - time).toFixed(2)} s quicker.` : `Personal best ${fmt3(old)}.`); const ol = $('rList'); ol.replaceChildren(...list.map((q, i) => { const li = document.createElement('li'), b = document.createElement('b'), s = document.createElement('span'); b.textContent = i + 1; s.textContent = q.t != null ? (i === 0 ? fmt3(q.t) : '+' + (q.t - list[0].t).toFixed(1) + ' s') : `${((R.end - q.p) / 1000).toFixed(1)} km to go`; li.append(b, q.n, s); if (q.me) li.className = 'me'; return li; })); show('results'); }, 3200);
}

// ---------- cameras
const EYE = { cockpit: [.362, .995, -.47], roof: [0, 1.42, -.35], bonnet: [0, 1.17, .42] };
const cs = { init: false, p: new THREE.Vector3(), l: new THREE.Vector3(), u: new THREE.Vector3(0, 1, 0), yaw: 0, sh: 0, look: 0, roll: 0, ox: 0, oy: 0, oz: 0 }, v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), up = new THREE.Vector3();
function local(c, x, y, z, o) { const R = c.R; y -= .455; z -= .068; return o.set(c.p[0] + R[0] * x + R[1] * y + R[2] * z, c.p[1] + R[3] * x + R[4] * y + R[5] * z, c.p[2] + R[6] * x + R[7] * y + R[8] * z); }
// The driver's head: five kilos with the helmet, on a neck that gives and swings back. Cornering pushes it outwards and tips it, braking throws it
// forward, bumps come up through the seat. Two small steps a frame keep the spring stable.
function neck(c, dt) {
  const n = cs.n || (cs.n = { x: 0, y: 0, z: 0, r: 0, vx: 0, vy: 0, vz: 0, vr: 0, up: c.v[1] }), h = Math.min(dt, .05) / 2; if (!h) return; const g = clamp((c.v[1] - n.up) / dt, -25, 25); n.up = c.v[1];
  const tx = clamp(-c.ay * .0032, -.055, .055), tz = clamp(-c.ax * .0042, -.05, .085), tr = clamp(-c.ay * .0026, -.045, .045); for (let i = 0; i < 2; i++) { n.vx += ((tx - n.x) * 190 - n.vx * 15) * h; n.x += n.vx * h; n.vz += ((tz - n.z) * 210 - n.vz * 16) * h; n.z += n.vz * h; n.vr += ((tr - n.r) * 160 - n.vr * 14) * h; n.r += n.vr * h; n.vy += (-n.y * 900 - n.vy * 34 - g * .55) * h; n.y = clamp(n.y + n.vy * h, -.009, .009); }
  cs.ox = n.x; cs.oz = n.z;
}
// The chase camera turns around the car: drag a finger over any free part of the screen, or push the right stick. It stays where you leave it while you
// hold, and swings back behind the car a moment after you let go. a: round the car, e: up; ta, te: where it is heading
const orb = { a: 0, e: 0, ta: 0, te: 0, id: null, x: 0, y: 0, x0: 0, y0: 0, idle: 9, drag: false, o: {} }, BEHIND = 1.4;
const turnable = () => S.view === 'chase' && (state === 'race' || state === 'done' || !!rp && !rp.busy && rp.cam !== 'driven');
function orbitUi() {
  const z = $('gl'), tilt = v => clamp(v, -.32, 1.05); z.addEventListener('pointerdown', e => { orb.drag = false; if (orb.id !== null || !turnable() || e.button > 0) return; orb.id = e.pointerId; orb.x = orb.x0 = e.clientX; orb.y = orb.y0 = e.clientY; try { z.setPointerCapture(e.pointerId); } catch { } });
  z.addEventListener('pointermove', e => { if (orb.id !== e.pointerId) return; if (!orb.drag && Math.abs(e.clientX - orb.x0) + Math.abs(e.clientY - orb.y0) < 7) return; orb.drag = true; const w = Math.max(innerWidth, innerHeight); orb.ta -= (e.clientX - orb.x) * 5.6 / w; orb.te = tilt(orb.te + (e.clientY - orb.y) * 3.2 / w); orb.x = e.clientX; orb.y = e.clientY; orb.idle = 0; if (rp) peek = 30; });
  const up = e => { if (orb.id === e.pointerId) { orb.id = null; orb.idle = orb.drag ? 0 : 9; } }; for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) z.addEventListener(n, up); orb.tilt = tilt;
}
function orbit(c, dt) {
  const P = input.pad, on = P.live && (input.last === 'pad' || !!rp), push = v => { const q = Math.abs(v); return q < .16 ? 0 : Math.sign(v) * ((q - .16) / .84) ** 1.6; }, sx = on ? push(P.rx) : 0, sy = on ? push(P.ry) : 0, still = dt < .002;
  if (sx || sy) { const h = still ? 1 / 60 : dt; orb.ta -= sx * 3.1 * h; orb.te = orb.tilt(orb.te + sy * 1.5 * h); orb.idle = 0; if (rp) peek = 30; } else if (orb.id === null) orb.idle += dt;
  if (orb.ta > Math.PI) { orb.ta -= 2 * Math.PI; orb.a -= 2 * Math.PI; } else if (orb.ta < -Math.PI) { orb.ta += 2 * Math.PI; orb.a += 2 * Math.PI; }
  if (!rp && orb.id === null && orb.idle > BEHIND && c.speed > 3) { const k = Math.min(1, dt * 2.8 * Math.min(1, (orb.idle - BEHIND) * 2)); orb.ta -= orb.ta * k; orb.te -= orb.te * k; }
  const k = still ? .4 : Math.min(1, dt * 17); orb.a += (orb.ta + (!rp && input.back && S.view === 'chase' ? Math.PI : 0) - orb.a) * k; orb.e += (orb.te - orb.e) * k; if (Math.abs(orb.a) + Math.abs(orb.e) < .002) return;
  const x = cam.position.x - c.p[0], y = cam.position.y - c.p[1] - .5, z = cam.position.z - c.p[2], D = Math.hypot(x, z) || 1, r = Math.hypot(D, y), el = clamp(Math.atan2(y, D) + orb.e, -.05, 1.35), q = Math.cos(orb.a), w = Math.sin(orb.a), f = r * Math.cos(el) / D; let nx = (x * q + z * w) * f, nz = (z * q - x * w) * f;
  // closer to the car rather than through the barrier, and never under the road
  const o = T.locate(c.p[0] + nx, c.p[2] + nz, c.s, orb.o), L = o.d < 0 ? .5 - T.at(T.wallL, o.s) : T.at(T.wallR, o.s) - .5; if (Math.abs(o.d) > Math.abs(L) && Math.abs(o.d - c.d) > .5) { const g = clamp((L - c.d) / (o.d - c.d), .62, 1); nx *= g; nz *= g; T.locate(c.p[0] + nx, c.p[2] + nz, c.s, o); }
  cam.position.set(c.p[0] + nx, Math.max(c.p[1] + .5 + r * Math.sin(el), T.height(o.s, o.d) + .4), c.p[2] + nz); v2.lerp(up.set(c.p[0], c.p[1] + .45, c.p[2]), smoothly(Math.min(1, Math.abs(orb.a) * 1.1 + Math.abs(orb.e) * 1.4))); cam.up.set(0, 1, 0); cam.lookAt(v2);
}
const smoothly = k => k * k * (3 - 2 * k);
function camera(dt) {
  const c = me, sp = c.speed; let fov = 58; if (rp && (rp.cam === 'driven' || S.view === 'track')) { // as it was filmed while driving, or from the roadside
    c.buzz = 0; if (S.view === 'track') { fov = rp.trackside(cam, dt, !cs.init); cs.init = true; } else { cam.position.copy(rp.cp); cam.quaternion.copy(rp.cq); fov = rp.fov; } lensTo(fov); return; }
  if (state === 'menu') { const a = Math.atan2(SUN.x, SUN.z) - Math.atan2(c.R[2], c.R[8]) - .15 + .5 * Math.sin(t * .09 + .4); local(c, Math.sin(a) * 6.4, 1.0 + .3 * Math.sin(t * .11), Math.cos(a) * 6.4, cam.position); const gy = T.height(c.s, c.d); cam.position.y = Math.max(cam.position.y, gy + .5); local(c, 0, innerHeight < 600 ? .3 : -.15, 0, v1); cam.up.set(0, 1, 0); cam.lookAt(v1); fov = 40; }
  else {
    const V = S.view; const k = Math.min(1, dt * 10); neck(c, dt); let rough = 0; for (let i = 0; i < 4; i++) { const f = c.wheels[i].surf; rough += f >= 3 ? .5 : f === 1 ? .35 : 0; } rough *= Math.min(1, sp / 25); c.buzz = (Math.random() - .5) * (rough * .05 + c.hit * .03 + sp * .00006); cs.sh += (rough + sp * .0022 + c.hit * .4 - cs.sh) * Math.min(1, dt * 14); const j = () => (Math.random() - .5) * cs.sh * .011;
    if (V === 'cockpit' || V === 'roof' || V === 'bonnet') { const q = EYE[V]; const head = V === 'cockpit'; local(c, q[0] + cs.ox + j(), q[1] + j() * .8 + (head ? cs.n.y : 0), q[2] + cs.oz, cam.position); const k0 = clamp(T.at(T.lineK, c.s + 8 + sp * .55), -.02, .02); const look = V === 'cockpit' ? clamp(-k0 * 13, -.2, .2) + clamp(c.steer * .25, -.08, .08) : c.steer * .3; cs.yaw += (look - cs.yaw) * Math.min(1, dt * 3.2); local(c, q[0] + cs.ox * .6 + Math.sin(cs.yaw) * 10, q[1] - (V === 'cockpit' ? .62 : .9), q[2] + Math.cos(cs.yaw) * 10, v1); up.set(c.R[1], c.R[4], c.R[7]); cam.up.copy(up).lerp(v2.set(0, 1, 0), .35).normalize(); cam.lookAt(v1); if (head) { cam.rotateZ(cs.n.r); cam.rotateX(clamp(-cs.n.z * .22, -.02, .02)); } fov = V === 'cockpit' ? 60 : 62; }
    else { const vd = sp > 4 ? Math.atan2(c.v[0], c.v[2]) : Math.atan2(c.R[2], c.R[8]), hd = Math.atan2(c.R[2], c.R[8]); let e = vd - hd; e = Math.atan2(Math.sin(e), Math.cos(e)); const want = hd + clamp(e, -.5, .5) * .55; if (!cs.init) { cs.yaw = want; } let dy = want - cs.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); cs.yaw += dy * Math.min(1, dt * 7); const D = 5.5 + sp * .012 - clamp(c.ax, -12, 6) * -.02, h = 1.62; if (!cs.init) cs.sl = c.R[5]; cs.sl += (c.R[5] - cs.sl) * Math.min(1, dt * 4.5); const slope = cs.sl; cs.p.set(c.p[0] - Math.sin(cs.yaw) * D, c.p[1] + h - .1 - slope * D * .75, c.p[2] - Math.cos(cs.yaw) * D); /* the height is the car's own: following it with a delay made a heavy car float up and down on every slope */ const o = T.locate(cs.p.x, cs.p.z, c.s - D, cs.o || (cs.o = {})); cs.p.y = Math.max(cs.p.y, T.height(o.s, o.d) + .75); cam.position.copy(cs.p); cam.position.x += j() * 2; cam.position.y += j() * 2; v2.set(c.p[0] + Math.sin(cs.yaw) * 5, c.p[1] + .55 + slope * 4, c.p[2] + Math.cos(cs.yaw) * 5); cam.up.set(0, 1, 0); cam.lookAt(v2); if (!cs.init) orb.a = orb.e = orb.ta = orb.te = 0; orbit(c, dt); fov = 56 + sp * .09; }
    cs.init = true;
  }
  if (state !== 'menu') { cs.look += ((Math.abs(input.look) > 2 ? 0 : input.look) - cs.look) * Math.min(1, dt * 11); if (Math.abs(cs.look) > .004 && S.view !== 'chase') cam.rotateY(-cs.look); }
  if (game.free) { fov = game.free.fov || 58; cam.position.set(...game.free.p); cam.up.set(0, 1, 0); cam.lookAt(...game.free.at); }
  if (cam.aspect < 1) fov += 14; lensTo(fov);
}
function lensTo(fov) {
  if (cam.fov !== fov || cam.aspect !== cam.was) { cam.was = cam.aspect; cam.fov = cam2.fov = fov; cam.updateProjectionMatrix(); cam2.updateProjectionMatrix(); } cam.updateMatrixWorld(); cam2.position.copy(cam.position); cam2.quaternion.copy(cam.quaternion); cam2.updateMatrixWorld();
}

// ---------- frame
let last = 0, live = () => 0;
// The frame rate is held by resolution first (see res.js); scenery gives way only in the ready-made presets, before the picture gets really soft.
function trim() {
  if (S.qual === 'custom') return false; // chosen by hand: only the resolution may give way
  if (Q.mirror === 1) Q.mirror = .5; else if (Q.air) Q.air = 0; else if (Q.near > 14) { Q.near *= .65; Q.grass *= .75; wx.n = wx.n * .7 | 0; } else if (Q.trees > .55) { Q.trees *= .8; Q.forest *= .8; } else if (Q.blur) { Q.blur = 0; post.tune(); buffers(); } else return false; return true;
}
const gov = new Governor(trim);
function govern() { const m = PIC.man; gov.set({ on: !m || PIC.low, top: m ? PIC.pct : MOST, low: LEAST, soft: m || S.qual === 'custom' ? 0 : Math.max(LEAST, .83 / DPR), fps: PIC.fps }); }
function adapt(ms, dt) {
  gov.frame(ms); gov.glide(dt); const big = Math.max(gov.now, gov.goal); if (big > made + .001) buffers(); else if (gov.on && big < made * .86 && (calm += dt) > 5) buffers(); else { if (big >= made * .86) calm = 0; sharp(); }
  if (!PIC.man && state === 'race' && !(frameN & 127) && Math.abs((store.get('share', {})[S.qual] || 0) - gov.goal) > .015) store.set('share', { ...store.get('share', {}), [S.qual]: +gov.goal.toFixed(3) }); // start here next time
}
let peek = 0, fpsN = 0, fpsT = 0, fpsW = 0, fpsL = 0; // peek: frames still to draw while paused, after a setting changed
function count(now) { fpsN++; if (fpsL) fpsW = Math.max(fpsW, now - fpsL); fpsL = now; if (now - fpsT < 1000) return; rate = Math.round(fpsN * 1000 / (now - fpsT)); badge(Math.round(fpsW)); fpsN = fpsW = 0; fpsT = now; }
// top left: the resolution in use while it may change by itself, a warning below your limit, and everything else if you asked for it
let rate = 0; function badge(worst) {
  const o = [], pc = Math.round(gov.now * 100) + '%', warn = gov.under && rate && rate < PIC.fps, el = $('fps'); if (S.fps) { if (rate) o.push(`${rate} fps`); o.push(`${post.rw || 0} × ${post.rh || 0}`); } else if (warn) o.push(`${rate} fps`); if (warn) o.push(gov.held ? 'screen held at half speed' : `below your ${PIC.fps}`);
  if (!PIC.man) o.push('Auto ' + pc); else if (PIC.low && gov.now < PIC.pct - .004) o.push(`${pc} for now, set to ${Math.round(PIC.pct * 100)}%`); else if (S.fps) o.push(pc); if (S.fps && worst) o.push(`slowest ${worst} ms`); if (S.fps && !A.opts.sq?.ok) o.push('plain textures'); const t = o.join(', '); if (el.textContent !== t) el.textContent = t; el.classList.toggle('warn', warn); el.hidden = !t; document.body.classList.toggle('rate', !!t);
}
function loop(now) {
  requestAnimationFrame(loop); if (state === 'lost') return; const ms = now - last; last = now; let dt = clamp(ms / 1000, .001, .05); { const f = ms / (1000 / 60), n = Math.round(f); if (n > 0 && n < 4 && Math.abs(f - n) < .22) dt = n / 60; else if (Math.abs(f - .5) < .12) dt = 1 / 120; } /* the screen ticks evenly even when the clock does not */ input.pad.poll(); if (state !== 'race') padMenu(dt); if (state === 'pause' || document.hidden) { if (peek > 0 && !document.hidden) { peek--; draw(.001); } return; } if (!rp) t += dt; if (rp?.busy) return; if (ms < 140) adapt(ms, dt); frameN++; count(now); if (S.tab === 'gfx' && !(frameN & 15) && !$('settings').hidden) live();
  if (rp) { screen(dt); return; } weather(dt); if (state === 'race' || state === 'done') simulate(dt); draw(dt); if (rec.on && (state === 'race' || state === 'done')) note(dt);
}
const LITS = [0, 6, 13, 22, 32], STILL = [0, 0, 0], NONE = [], AHEAD = [0, 0, 0, 0, 0, 0, 0, 0, 1], PARKED = { speed: 0, vx: 0, v: STILL, p: STILL, R: null, wheels: [] }; let phase = 0;
const rim = (i, o) => { const w = me.wheels[i]; return local(me, w.x, w.r + clamp(w.c - .02, -.05, .06), i < 2 ? 1.35 : -1.35, o); }; // wheel centres, in the car's own coordinates
function draw(dt) {
  const c = me, F = post.fin.uniforms, menu = state === 'menu', track = S.view === 'track', racing = state === 'race' || state === 'done' || state === 'replay', wind = menu || track ? STILL : c.v; if (state === 'prep') return; if (rp && T.tell) T.tell(c.p[0], c.p[1] - .45, c.p[2]); camera(dt); U.uScene.value = post.s.texture;
  // heavy odd jobs take turns: mirror, wheel display, trees or grass, standings never share a frame
  const cockpit = !menu && S.view === 'cockpit', mir = cockpit && !!Q.mirror, slot = (phase = (phase + 1) & 7) & 3, mirNow = mir && (phase === 0 || phase === 4 && Q.mirror === 1); W.update(menu ? MENU_S : c.s, cam, dt, slot === 0 || slot === 2 && cockpit, mir);
  view.detail(menu || S.view === 'bonnet' || S.view === 'roof' ? 'all' : cockpit ? 'in' : 'out'); view.update(c, dt, cockpit); if (menu) { view.hub.LF.rotation.y = view.wheel.LF.rotation.y = view.hub.RF.rotation.y = view.wheel.RF.rotation.y = .32; }
  seen.setFromProjectionMatrix(PV.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); if (mirNow) { mirrorCam(c); seenM.setFromProjectionMatrix(PV.multiplyMatrices(camM.projectionMatrix, camM.matrixWorldInverse)); } for (const q of rivals) q.view.update(q.car, dt, cam.position, seen, mirNow ? seenM : null);
  if (racing) {
    const sun = W.sunAt(c.s + 10, c.d), H = U.uHaze.value, cp = cam.position; plume = 0;
    if (wx.wet > .07) for (const o of all) { const x = o.p[0] - cp.x, z = o.p[2] - cp.z, d2 = x * x + z * z; if (d2 < 32400) { fly.wet(o, dt, wx.wet, H, o === c ? 1 : d2 < 2500 ? .8 : .42); if (d2 < 8100) fx.path(o, clamp(wx.wet * 1.2, 0, 1) * .5); } if (o !== c) { const g = T.gap(c.s, o.s); if (g > 3 && g < 60 && Math.abs(o.d - c.d) < 4) plume = Math.max(plume, (1 - g / 60) * wx.wet * clamp(o.vx / 40, 0, 1)); } }
    // cars get dirty: a little with every kilometre, much more off the road, and heavy rain washes some of it off
    if (!rp) for (const o of all) { let off = 0; for (let i = 0; i < 4; i++) if (o.wheels[i].surf >= 3) off += .25; const v = Math.abs(o.vx), d = o.dirt || 0; o.dirt = clamp(d + dt * (v * (4.5e-5 + 2.5e-5 * wx.wet) + off * .06 * Math.min(1, v / 18)) - dt * wx.v[1] * .010 * Math.max(0, d - .15), 0, 1); }
    RS.splash = c.splash || 0; if (c.splash) { if (c.splash > .25) snd.splash(c.splash, S.view === 'cockpit'); c.splash = 0; }
    fly.leaves(c, dt, wx.v[3], 1 - W.sunAt(c.s + 25, c.d) * .75, (H.g * .5 + U.uSunCol.value.g * .12)); for (const o of all) if (o.shifted > 0 && o.rpm > 6200 && (o !== c || S.view !== 'cockpit') && Math.random() < .55) fly.flame(o, .6 + .5 * Math.random());
    fx.halos(riviews, riv, cp, clamp(wx.v[2] * 1.1 + wx.v[1] * .75 + wx.v[4] * .5, 0, 1)); if (!race.roam) fx.steam(c.s, dt, clamp(wx.wet * 1.6, 0, 1) * wx.sunK * (wx.v[1] < .05 ? 1 : 0), H); fx.update(c, dt, !rp && guide() && !race.done && race.go, plan, sun * (1 - wx.over * .5), wx.pace); if (!cockpit && slot & 1) gauge(c); if (slot === 2) hud(); else if (slot === 3) page(); snd.weather(wx, S.view, c, dt); snd.frame(c, cam, state === 'done' ? 'chase' : S.view, riv, dt);
  } else { fx.line.visible = fx.halo.visible = false; snd.weather(wx, 'chase', null, dt); }
  let lit = 0; for (let i = 0; i < 5; i++) lit += W.sunAt((menu ? MENU_S : c.s) + LITS[i], c.d) / 5; const want = lerp(2.75, 1.72, lit * (1 - .55 * wx.over) * (.45 + .55 * wx.lit)) * (cockpit ? 1.06 : 1) * lerp(1, .96, wx.over); exp_ += (want - exp_) * Math.min(1, dt * 1.6); F.exp_.value = exp_ * Q.bright; F.time.value = t % 10; if (F.fade.value < 1) F.fade.value = Math.min(1, F.fade.value + dt * 2.2);
  // what moves, and how far: the blur works it out from distance and camera (motion.js)
  if (post.has_ & 2) post.motion.track(cam, dt, menu ? PARKED : c, racing ? riv : NONE, !menu && (S.view === 'chase' || track) ? rim : null, track, post.rh);
  { const hot = Q.heat > 0 && !menu ? clamp(wx.sunK * 1.15 - .15, 0, 1) * (1 - clamp(wx.wet * 2, 0, 1)) * Q.heat * (track ? .7 : .6 * (1 - clamp((c.speed - 6) / 20, 0, 1))) : 0, e = cam.matrixWorld.elements, h = Math.hypot(e[8], e[10]) || 1; v1.set(cam.position.x - e[8] / h * 900, cam.position.y - 6, cam.position.z - e[10] / h * 900).project(cam); F.heat.value.set(hot, clamp(v1.y * .5 + .5, -1, 2), 1 / Math.max(.05, post.lens.z), post.rh / 480);
    const sg = cockpit ? view.sunK * wx.sunK * wx.lit * (1 - clamp(wash * 3, 0, 1)) : 0; if (sg > .02) { v1.copy(SUN).transformDirection(cam.matrixWorldInverse); F.glare.value.set(.046 * sg, v1.x, v1.y, v1.z); { const q = U.uSunCol.value; F.sunE.value.set(q.r, q.g, q.b); } const ty = Math.tan(cam.fov * Math.PI / 360); F.tanv.value.set(ty * cam.aspect, ty); F.dirt.value = G.t.water; } else F.glare.value.x = 0; }
  let aim = c.R; r.info.reset(); if (menu) v2.set(c.p[0], c.p[1], c.p[2]); else if (S.view === 'chase' && Math.abs(orb.a) > .35) { const e = cam.matrixWorld.elements, h = Math.hypot(e[8], e[10]) || 1; AHEAD[2] = -e[8] / h; AHEAD[8] = -e[10] / h; v2.set(c.p[0] + AHEAD[2] * 7, c.p[1], c.p[2] + AHEAD[8] * 7); aim = AHEAD; } else v2.set(c.p[0] + c.R[2] * 7, c.p[1], c.p[2] + c.R[8] * 7); wx.draw(cam, wind, T, menu ? MENU_S - 6 : c.s, dt, cockpit); if (cockpit) screenWater(dt, true, F); else { const L = menu ? 0 : clamp(wx.v[1] * .20 + plume * .5, 0, .5); lens += (L - lens) * Math.min(1, dt * .5); F.drop.value.set(lens * Q.lens < .02 ? 0 : Math.min(1, lens * Q.lens), (track ? 0 : clamp(c.speed / 60, 0, 1) * .8) - .15, 0, 1); F.wip2.value.x = 0; view.wipe(menu || !blade(dt) ? 52 : rp ? rp.wiper : lerp(52, -40, sweep < 1 ? sweep : 2 - sweep)); }
  view.settle(view.ext, view.int, view.arms.g, view.man.g, view.steer, view.wiper, view.hub.LF, view.hub.RF, view.hub.LR, view.hub.RR, view.wheel.LF, view.wheel.RF, view.wheel.LR, view.wheel.RR); const sunny = wx.sunK > .015 && wx.lit > .02; shadow.render(r, v2, sunny, menu ? null : aim); cabin.render(r, view, cockpit && sunny && Q.cab !== 0);
  fx.now.value = t; fly.update(dt, wind, t); if (mirNow) mirror(); lights(c, menu);
  // One pass, nearest things first: our own car, then the world behind it, then the car's glass. The cockpit gets its own thin slice
  // of the depth range, so whatever the dashboard hides is never shaded at all.
  focus(c, menu, cockpit); W.cull(seen, cam.position, 120 * clamp(post.rh / 640, 1, 2.4), 0); const gl = r.getContext(), cc = cockpit ? cam2 : cam; post.begin(); if (cockpit) gl.depthRange(0, .04); r.render(carScene, cc); if (cockpit) gl.depthRange(.04, 1); r.render(W.scene, cam); if (cockpit) gl.depthRange(0, .04); cc.layers.set(2); r.render(carScene, cc); cc.layers.set(0); if (cockpit) gl.depthRange(0, 1); post.end(); U.uPV.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
}
// where the lens is sharp: on the car in the garage, down the road when driving. The cockpit itself is only slightly soft, or its instruments could not be read.
function focus(c, menu, cockpit) {
  const L = post.lens, k = Q.dof * post.rt.height / 1312; if (menu) { const d = Math.hypot(cam.position.x - c.p[0], cam.position.y - c.p[1], cam.position.z - c.p[2]); L.set(d * .6, d * 1.45, 5.5 * k, 4 * k); } else if (S.view === 'track') { const d = rp.spot?.d || 20; L.set(d * .62, d * 1.9, 3.6 * k, 3 * k); } else L.set(cockpit ? 2.2 : 3.4, Q.dofF, 1.65 * k, (cockpit ? .6 * Q.dofC : 2.4) * k); U.uLens.value.copy(L);
}
// what the light-in-the-air pass needs to know, and our own headlights
function lights(c, menu) {
  const dark = clamp((wx.v[4] - .12) * 2.2 + wx.v[2] * .55 + wx.v[1] * .25, 0, 1), P = U.uHeadP.value, lamp = menu ? 0 : rp ? rp.lamp : LAMP.indexOf(S.lights), beam = lamp === 2 ? 0 : Math.max(dark < .05 ? 0 : dark * 1.9, lamp === 1 ? .9 : 0); view.M.lc_headlight_lens.emissiveIntensity = lamp === 2 ? .12 : lamp === 1 ? 9 : 5; if (!menu && !rp) tell(beam > .05, sweep > .02); if (menu || !beam) P.w = 0; else { local(c, 0, .62, 2.1, v1); P.set(v1.x, v1.y, v1.z, beam); U.uHeadD.value.set(c.R[2] - c.R[1] * .045, c.R[5] - c.R[4] * .045, c.R[8] - c.R[7] * .045).normalize(); }
  const t = W.tiles.get(W.tileAt(menu ? MENU_S : c.s)); const cock = !menu && S.view === 'cockpit', beams = wx.sunK > .04 && !!t; post.airOn = Q.air > 0 && (beams || cock); if (!post.airOn) return; const A = post.air.uniforms, damp = 1 + .9 * wx.wet + 1.6 * wx.v[2];
  // the cabin's own air: how strongly the sky and the sun show up in it
  { const u = view.cu, a = G.airData, s = u.uSkyE.value, q = u.uSunE.value, sky = (s.x + s.y + s.z) / 3, su = cabin.on ? (q.x + q.y + q.z) / 3 * cloudAt(c.p[0], c.p[2]) : 0; A.ck.value.set(cock ? .012 * sky * Q.air : 0, cock ? .017 * su * Q.air : 0, 0, 0); A.cab.value = cabin.rt.depthTexture; A.g1.value = G.air[1]; A.cabM.value.copy(u.uCabM.value); A.toCar.value.copy(u.uToCar.value); A.glo.value.fromArray(a.lo); A.gsz.value.fromArray(a.size); const m = Math.max(1e-4, sky * .05 + su * .03), D = post.fin.uniforms.dustC.value; D.set((s.x * .05 + q.x * .03) / m, (s.y * .05 + q.y * .03) / m, (s.z * .05 + q.z * .03) / m); }
  A.shd.value = t ? t.shade : W.blank; A.inv.value.copy(cam.matrixWorld).multiply(cam.projectionMatrixInverse); A.cam.value.copy(cam.position); A.sun.value.copy(SUN); A.col.value.copy(U.uSunCol.value).multiplyScalar(wx.lit); const L = c.lap; A.cp.value.set(c.p[0], c.p[1] - .45, c.p[2], 0); A.ct.value.set(L.tx, L.tz, c.s, c.d); if (t) A.cl.value.set(t.a, t.len, T.at(T.lineK, c.s + 12)); v1.copy(SUN).multiplyScalar(1e4).add(cam.position).project(cam); const ahead = cam.matrixWorld.elements, f = -(ahead[8] * SUN.x + ahead[9] * SUN.y + ahead[10] * SUN.z); A.sp.value.set(v1.x * .5 + .5, v1.y * .5 + .5, 0); A.k.value.set(.036 * damp * Q.air, f > .12 && beams ? .20 * clamp((f - .12) * 2.5, 0, 1) * Q.air : 0, 0, beams ? 1 : 0);
}
const keepCam = new THREE.Vector3();
function mirrorCam(c) { local(c, 0, 1.18, -1.9, camM.position); local(c, 0, .9, -12, v1); camM.up.set(0, 1, 0); camM.lookAt(v1); camM.updateMatrixWorld(); }
function mirror() { keepCam.copy(U.uCam.value); U.uCam.value.copy(camM.position); W.cull(seenM, camM.position, 60, 2); for (const q of rivals) q.view.root.visible = q.view.back; r.setRenderTarget(view.mirrorT); r.clear(true, true, false); r.render(W.scene, camM); r.setRenderTarget(null); U.uCam.value.copy(keepCam); for (const q of rivals) q.view.root.visible = q.view.front; }

// ---------- recording and replay
const rec = new Recorder(), RS = { splash: 0, sweep: 0, wash: 0, wiper: 52, view: 0, wetness: 0 }; let rp = null, recS = -1;
const SHOTS = [['driven', 'As driven'], ['cockpit', 'Cockpit'], ['chase', 'Chase'], ['bonnet', 'Hood'], ['track', 'Trackside']];
const clock = t => { t = Math.max(0, t); return `${t / 60 | 0}:${String(t % 60 | 0).padStart(2, '0')}`; };
function record(on) {
  if (on === rec.on) return; if (on) { if (state !== 'race') return; rec.start({ kind: race.kind, end: race.end, best: race.best, car: S.car, rivals: rivals.map(q => ({ id: q.id, name: q.car.name })) }); recS = -1; } else { const q = rec.stop(); if (q.n >= 60) toast(`${clock(q.len)} recorded.` + (state === 'race' ? ' Pause to play the replay.' : '')); }
  $('bRec').classList.toggle('on', on); $('bRec').setAttribute('aria-pressed', on); if (!on) $('recT').textContent = 'REC'; offer();
}
function offer() { const q = rec.tape, on = !!q && q.n >= 60; for (const e of document.querySelectorAll('.rep')) e.hidden = !on; }
// one row of numbers a frame, and the time on the button once a second
function note(dt) {
  RS.sweep = sweep; RS.wash = wash; RS.wiper = view.deg; RS.view = VIEWS.indexOf(S.view); RS.wetness = G.wetness || 0; RS.lamp = LAMP.indexOf(S.lights); if (!rec.snap(dt, me, riv, cam, RS, wx, race)) { record(false); toast('20 minutes is the most one replay can hold.'); return; } const q = rec.tape.len | 0; if (q !== recS) { recS = q; $('recT').textContent = clock(q); if (q === 1) offer(); }
}
const join = list => { for (const q of list) { W.scene.add(q.view.root); q.view.root.traverse(o => o.layers.enable(1)); shadow.add(q.view); } };
async function dress(id) { const [c, f] = await G.paint(id, true), M = view.M.body_paint_primary; M.map = c; M.roughnessMap = M.metalnessMap = M.clearcoatMap = f; }
async function replay() {
  const q = rec.tape; if (rp || stage || !q || q.n < 60) return; if (rec.on) record(false); ready(); snd.unlock();
  const keepWx = {}; for (const k of ['kind', 'auto', 'wet', 'dry', 'flash', 'drift', 'hold', 'again', 'bolt']) keepWx[k] = wx[k];
  stage = { state, me, rivals, riv, riviews, all, race, view: S.view, wx: keepWx, v: [...wx.v], wetness: G.wetness, sweep, wash, spare: [] }; state = 'prep'; show(); snd.quiet = true; snd.mute(true);
  for (const o of rivals) W.scene.remove(o.view.root); const P = new Replay(q, T);
  const cast = await Promise.all(P.riv.map(async (c, i) => { const id = q.rivals[i].id; let v = stage.rivals[i]?.view; if (v) await G.repaint(v, id); else { v = await G.rival(id); stage.spare.push(v); } return { car: c, view: v, id }; })); await dress(q.car);
  me = P.me; rivals = cast; riv = P.riv; riviews = cast.map(o => o.view); all = [me, ...riv]; race = P.race; rp = P; shadow.remove(); shadow.add(view); join(cast); P.at(0); await W.prefetch(me.s);
  if (stage.spare.length) { await upload(cast.flatMap(o => [o.view.M.body_paint_primary.map, o.view.M.body_paint_primary.roughnessMap])); compile(); for (const o of cast) { o.view.light(o.car, .01); o.view.settle(o.view.l0, o.view.l1); } rehearse(); }
  rp.a = 0; rp.b = rp.len; $('rpSeek').max = rp.len; $('rpLen').textContent = clock(rp.len); W.flora.reset(); fresh(); state = 'replay'; show('replay'); $('replay').classList.remove('off'); $('toast').classList.remove('on'); shot('driven'); range(); roll(true); stayAwake(true); last = performance.now();
}
async function leave() {
  if (!rp || rp.busy) return; state = 'prep'; show(); snd.quiet = true; snd.mute(true); const o = stage; for (const q of rivals) W.scene.remove(q.view.root); G.spare.push(...o.spare); await Promise.all(o.rivals.map(q => G.repaint(q.view, q.id))); await dress(S.car);
  ({ me, rivals, riv, riviews, all, race } = o); shadow.remove(); shadow.add(view); join(rivals); Object.assign(wx, o.wx); wx.v = o.v; wx.thunder = []; wx.apply(0); G.wetness = o.wetness; sweep = o.sweep; wash = o.wash; S.view = o.view; rp = null; stage = null; fresh(); viewed(S.view);
  if (o.state === 'menu') { await W.prefetch(MENU_S); toMenu(); stayAwake(false); return; } await W.prefetch(me.s); W.flora.reset(); last = performance.now(); if (o.state === 'pause') { state = 'pause'; show('hud', 'pads', 'pause'); stayAwake(false); peek = 20; } else { state = 'done'; show('results'); snd.quiet = false; snd.mute(false); }
}
// smoke, marks and the camera's own inertia belong to the moment before a jump
function fresh() { fx.clear(); cs.init = false; cs.n = null; if (rp) rp.spot = null; }
function shot(v) { rp.cam = v; cs.init = false; rp.spot = null; $('shot-' + v).checked = true; peek = 30; }
function roll(on) { if (on && rp.time >= rp.b - .02) { rp.at(rp.a, 0); fresh(); } rp.playing = on; snd.quiet = !on; snd.mute(!on); $('rpPlay').querySelector('use').setAttribute('href', on ? '#i-pause' : '#i-play'); }
// put everything where it was at this moment and draw it
function moment(time, dt) { t += dt; if (rp.at(time, dt)) fresh(); const v = rp.cam === 'driven' ? rp.view : rp.cam; if (v !== S.view) { S.view = v; cs.init = false; } weather(dt); draw(dt); }
function screen(dt) {
  if (rp.playing) { const d = dt * rp.rate, n = Math.min(rp.b, rp.time + d); moment(n, d); if (n >= rp.b) roll(false); peek = 3; } else if (peek > 0) { peek--; moment(rp.time, 1e-4); } if (!(frameN & 7) && !rp.drag) { $('rpSeek').value = rp.time; } const q = clock(rp.time); if (rp.shown !== q) { rp.shown = q; $('rpTime').textContent = q; }
}
function range() { const L = rp.len || 1; $('rpPart').style.left = rp.a / L * 100 + '%'; $('rpPart').style.width = (rp.b - rp.a) / L * 100 + '%'; $('rpSpan').textContent = `Video: ${clock(rp.b - rp.a + .5)}`; }
function replayUi() {
  for (const [v, n] of SHOTS) { const l = document.createElement('label'), i = document.createElement('input'), s = document.createElement('span'); i.type = 'radio'; i.name = 'shot'; i.id = 'shot-' + v; s.textContent = n; i.onchange = () => shot(v); l.append(i, s); $('fShot').append(l); }
  for (const e of document.querySelectorAll('.rep')) e.onclick = () => replay().catch(x => { console.error(x); location.reload(); });
  $('rpExit').onclick = () => leave(); $('rpPlay').onclick = () => roll(!rp.playing); $('rpRate').onclick = () => { rp.rate = { 1: .5, .5: .25, .25: 1 }[rp.rate]; $('rpRate').textContent = { 1: '1×', .5: '½×', .25: '¼×' }[rp.rate]; };
  let want = null, going = false; const seek = async () => { if (going) return; going = true; while (want !== null && rp) { const v = want, was = me.s; want = null; rp.at(v, 0); await W.prefetch(me.s); if (!rp) break; if (Math.abs(T.gap(was, me.s)) > 150) W.flora.reset(); fresh(); peek = 30; } going = false; };
  const S0 = $('rpSeek'); S0.oninput = () => { rp.drag = true; want = +S0.value; if (rp.playing) { rp.was = true; roll(false); } seek(); }; S0.onchange = () => { rp.drag = false; if (rp.was) { rp.was = false; roll(true); } };
  $('rpIn').onclick = () => { rp.a = Math.min(rp.time, rp.len - 1); if (rp.b < rp.a + 1) rp.b = rp.len; range(); }; $('rpOut').onclick = () => { rp.b = Math.max(rp.time, 1); if (rp.a > rp.b - 1) rp.a = 0; range(); }; $('rpFilm').onclick = () => filmSettings();
  $('gl').addEventListener('click', () => { if (rp && !rp.busy && !orb.drag) $('replay').classList.toggle('off'); });
}
// how the film should come out. Everything is remembered; size and length are worked out as you choose
function filmSize() { const c = r.domElement, o = S.film, game = PIC.man ? PIC.pct : MOST, a = o.shape === 'wide' ? 16 / 9 : innerWidth / innerHeight, h = o.res === 'game' ? innerHeight * DPR * game : +o.res; return [Math.round(h * a / 2) * 2, Math.round(h / 2) * 2]; }
const megs = mb => mb < 10 ? Math.max(.1, mb).toFixed(1) : String(Math.round(mb));
function filmSettings() {
  if (!rp || rp.busy) return; roll(false); const o = S.film, info = () => { const [w, h] = filmSize(), t = rp.b - rp.a, n = Math.round(t * o.fps), mb = (bits(w, h, o) + o.snd * 1000) * t / 8e6; $('xInfo').textContent = `${w} × ${h}, ${clock(t + .5)} long, ${n.toLocaleString('en')} pictures, up to ${megs(mb)} MB.` + (h > 1300 ? ' This size needs a lot of memory. If it stops, choose 1080p.' : ''); };
  const pick = (id, key, L) => { const f = $(id); for (const e of f.querySelectorAll('label')) e.remove(); for (const [v, n] of L) { const l = document.createElement('label'), i = document.createElement('input'), t = document.createElement('span'); i.type = 'radio'; i.name = id; i.id = id + '-' + v; i.checked = o[key] === v; t.textContent = n; i.onchange = () => { o[key] = v; save(); info(); }; l.append(i, t); f.append(l); } };
  pick('xRes', 'res', [['720', '720p'], ['1080', '1080p'], ['game', 'Game'], ['1440', '1440p']]); pick('xShape', 'shape', [['screen', 'This screen'], ['wide', '16:9']]); pick('xFps', 'fps', [[24, '24'], [30, '30'], [60, '60']]); pick('xQ', 'q', [['small', 'Small'], ['good', 'Good'], ['high', 'High'], ['best', 'Best']]); pick('xSnd', 'snd', [[0, 'Off'], [128, '128'], [192, '192'], [320, '320 kbit']]);
  info(); show('replay', 'filmSet'); $('xNo').onclick = () => show('replay'); $('xGo').onclick = () => shoot();
}
// The film: the replay drawn again in even steps, each picture as sharp as asked for, however long it takes.
async function shoot() {
  if (!rp || rp.busy) return; roll(false); const o = { ...S.film, size: filmSize() }, FPS = o.fps, a = rp.a, n = Math.max(1, Math.round((rp.b - a) * FPS)), D = 1 / FPS, gl = r.domElement, keepG = [gov.now, gov.goal], back = rp.time, live_ = snd; let f = null, stop = false, out = null; rp.busy = true; show('film'); ready(); stayAwake(true);
  const head = (h, x = '', m = '') => { $('fiHead').textContent = h; $('fiText').textContent = x; $('fiNote').textContent = m; }, bar = k => $('fiBar').style.width = k * 100 + '%'; head('Making the video', 'Getting ready', 'Keep this page open and the iPad awake until it is done.'); bar(0); $('fiSave').hidden = true; $('fiStop').textContent = 'Cancel'; $('fiStop').onclick = () => stop = true;
  const next = () => new Promise(f => { let d = false; const g = () => { if (!d) { d = true; f(); } }; requestAnimationFrame(g); setTimeout(g, 120); });
  try {
    { const [w, h] = filmSize(); document.body.classList.add('filming'); r.setSize(w, h, false); post.size(w, h, w, h); post.scale = made = 1; cam.aspect = cam2.aspect = w / h; post.motion.stretch = FPS < 50 ? 42 / FPS : 1; post.exact = true; } const from = Math.max(0, a - .8); rp.at(from, 0); await W.prefetch(me.s); W.flora.reset(); fresh(); let tile = W.tileAt(me.s); snd = { frame() { }, weather() { }, splash() { }, one() { }, mute() { }, set wetK(v) { } };
    for (let i = Math.round((a - from) * FPS); i > 0; i--) { moment(a - i * D, D); if (!(i & 3)) await next(); } moment(a, 1e-4); f = await film(gl, live_.ready ? live_ : null, o); if (!f) throw new Error('none'); if (f.tape) snd = f.tape;
    const t0 = performance.now(); let drawn = 0; for (let i = 0; i < n && !stop; i++) {
      if (document.hidden) { await next(); i--; continue; } f.tape?.at(i * D); moment(a + i * D, D); await f.frame(i); drawn++; if (!(i % 6)) { bar(i / n); const left = (performance.now() - t0) / drawn * (n - i) / 1000; $('fiText').textContent = `Picture ${(i + 1).toLocaleString('en')} of ${n.toLocaleString('en')}` + (i > 60 ? `, about ${left > 90 ? Math.round(left / 60) + ' min' : Math.max(1, Math.round(left)) + ' s'} left` : ''); }
      await next(); const k = W.tileAt(me.s); if (k !== tile) { tile = k; await W.prefetch(me.s); }
    }
    if (stop) f.close(); else { head('Making the video', 'Putting picture and sound together'); bar(1); out = await f.end(n * D); }
  } catch (e) { console.error(e); f?.close(); stop = true; head('That did not work', e.message === 'none' ? 'This browser cannot make videos. iPadOS 16.4 or newer can.' : 'The iPad stopped the recording. Try a shorter part of the replay.'); await new Promise(g => { $('fiStop').textContent = 'Close'; $('fiStop').onclick = g; }); }
  snd = live_; post.motion.stretch = 1; post.exact = false; document.body.classList.remove('filming'); [gov.now, gov.goal] = keepG; resize(); rp.at(back, 0); fresh(); W.prefetch(me.s).catch(() => 0);
  if (out && !stop) await hand(out, f, n * D, o); rp.busy = false; last = performance.now(); W.flora.reset(); show('replay'); $('replay').classList.remove('off'); peek = 30;
}
// done: saving needs a tap of its own, or the iPad refuses it
function hand(blob, f, secs, o) {
  const name = `nordschleife-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.${f.ext}`, mb = megs(blob.size / 1e6), no = f.exact ? !o.snd ? 'Without sound, as you chose.' : f.sound ? 'With car sound, without music.' : S.fx > 0 ? 'Without sound: this browser did not let the game compute it.' : 'Without sound, because Car sound is turned all the way down.' : 'This browser only has the simple recorder, so the speed may not be perfectly even.'; window.game.film = blob;
  $('fiHead').textContent = 'Your video is ready'; $('fiText').textContent = `${clock(secs + .5)}, ${o.size.join(' × ')}, ${o.fps} FPS, ${mb} MB`; $('fiNote').textContent = no; $('fiSave').hidden = false; $('fiStop').textContent = 'Back to the replay';
  return new Promise(go => { $("fiStop").onclick = () => { window.game.film = null; go(); }; $('fiSave').onclick = async () => { let q; try { q = await keep(blob, name); } catch (e) { console.warn(e); q = 'bad'; } $('fiNote').textContent = { saved: 'Saved.', no: 'Not saved. Tap Save video to try again.', again: 'One moment, then tap Save video again.', host: 'This app cannot save files. Open the page in a browser to save the video.', bad: 'Saving did not work here. Open the page in Safari and try again.' }[q]; }; });
}

// ---------- display
let mapBg = null;
const short = n => n.replace(/ .*/, '');
const el = {}, was = {}, E = id => el[id] || (el[id] = $(id)); // look each element up once, and touch it only when its text changes
const set = (id, v) => { if (was[id] !== v) { was[id] = v; E(id).textContent = v; } }, flag = (id, k, on) => { const q = id + k; if (was[q] !== on) { was[q] = on; E(id).classList.toggle(k, on); } };
function gauge(c) { const k = Math.round(clamp(c.rpm / 8500, 0, 1) * 250) * .4; if (k !== gauge.k) { gauge.k = k; E('revArc').setAttribute('stroke-dasharray', k.toFixed(1) + ' 200'); } const hot = c.rpm > 7450; if (hot !== gauge.h) { gauge.h = hot; E('dash').classList.toggle('hot', hot); } }
function hud() {
  const R = race, c = me; if (R.roam) whereabouts(); let pos = 0; if (R.kind !== 'trial') { pos = 1; for (const o of riv) if ((o.fin ?? 1e9) < (c.fin ?? 1e9) || c.fin == null && o.prog > c.prog) pos++; } const kmh = Math.round(Math.abs(c.vx) * 3.6), gear = c.gear < 0 ? 'R' : R.go || R.flying ? c.gear : 'N'; const left = Math.max(0, (R.end - Math.max(0, c.prog)) / 1000).toFixed(1) + ' km to go';
  if (R.roam) pos = 1; else if (R.kind === 'trial') { set('posN', ''); set('posOf', left); } else { set('posN', pos); set('posOf', `of ${all.length}, ${left}`); }
  set('tLap', R.flying ? 'Out lap' : fmt(R.done ? c.fin : R.t)); if (R.delta != null && !R.flying) { set('tDelta', (R.delta > 0 ? '+' : '−') + Math.abs(R.delta).toFixed(2)); flag('tDelta', 'dn', R.delta > 0); flag('tDelta', 'up', R.delta <= 0); } else set('tDelta', ''); set('tBest', R.best ? 'Best ' + fmt3(R.best) : ''); set('kmh', S.unit === 'mph' ? Math.round(kmh * .6214) : kmh); set('gear', gear); let ab = false; for (let i = 0; i < 4; i++) if (c.wheels[i].abs < .95) ab = true; flag('aTC', 'on', c.tc < .93 && c.speed > 3); flag('aABS', 'on', ab && c.speed > 3);
  if (S.view === 'cockpit') { const info = { rpm: c.rpm, gear, kmh, delta: R.delta ?? null, lap: fmt(R.t), fuel: Math.max(0, R.fuel), pos: R.roam ? 'P' : R.kind === 'trial' ? 'TT' : `${pos}/${all.length}`, temps: c.wheels.map(w => w.temp), tc: c.tc < .93, abs: ab, last: fmt3(c.fin), best: R.best ? fmt3(R.best) : '--:--.---', brake: c.inp.brake, throttle: c.throttle, corner: R.lastC || '' }; view.screens(info); page.info = info; }
}
// the slower half of the display, on its own frames: dash page, map, standings
function page() { const n = page.n = (page.n || 0) + 1; if (n & 1) { if (S.view === 'cockpit' && page.info) view.page(page.info); } else if (n & 2) drawMap(all); else if (race?.roam) drawMap(all); else standings(all); }
function standings(all) {
  const R = race, B = $('board'), P = $('prog'); const f = c => clamp(c.prog / R.end, 0, 1) * 100; P.firstElementChild.style.transform = `scaleX(${(f(me) / 100).toFixed(4)})`;
  while (P.children.length < rivals.length + 1) P.append(document.createElement('i')); while (P.children.length > rivals.length + 1) P.lastChild.remove(); rivals.forEach((q, i) => P.children[i + 1].style.transform = `translateX(${(f(q.car) * 3.2).toFixed(1)}px)`);
  const L = R.kind === 'trial' ? [] : [...all].sort((a, b) => (a.fin ?? 1e9) - (b.fin ?? 1e9) || b.prog - a.prog), m = L.indexOf(me), a = clamp(m - 2, 0, Math.max(0, L.length - 5)), rows = L.slice(a, a + 5); while (B.children.length < rows.length) { const li = document.createElement('li'); li.append(document.createElement('b'), document.createElement('span'), document.createElement('i')); li.lastChild.style.fontStyle = 'normal'; B.append(li); } while (B.children.length > rows.length) B.lastChild.remove();
  rows.forEach((c, i) => { const [p, n, g] = B.children[i].children, d = c.prog - me.prog; const cl = c === me ? 'me' : ''; if (B.children[i].className !== cl) B.children[i].className = cl; const put = (e, v) => { if (e.v !== v) { e.v = v; e.textContent = v; } }; put(p, a + i + 1); put(n, c === me ? 'You' : short(c.name)); put(g, c === me || !R.go ? '' : c.fin != null && me.fin != null ? '' : (d > 0 ? '−' : '+') + (Math.abs(d) / Math.max(14, (c.speed + me.speed) / 2)).toFixed(1)); });
  const w = $('wxNow'), st = wx.wet < .08 ? 'Dry track' : wx.wet < .4 ? 'Damp track' : wx.wet < .75 ? 'Wet track' : 'Soaked track', key = wx.kind + st + S.weather; if (w.dataset.k !== key) { w.dataset.k = key; w.firstElementChild.firstElementChild.setAttribute('href', '#i-' + wx.kind); const s = w.lastElementChild, q = document.createElement('small'); q.textContent = st; s.replaceChildren(wx.label, q); }
}
function drawMap(all) {
  const cv = $('map'), x = cv.getContext('2d'); if (race?.roam) { chart?.mini(me); return; } x.setTransform(1, 0, 0, 1, 0, 0); if (!mapBg) { let a = 1e9, b = 1e9, C = -1e9, d = -1e9; for (let i = 0; i < T.N; i += 20) { a = Math.min(a, T.x[i]); C = Math.max(C, T.x[i]); b = Math.min(b, T.z[i]); d = Math.max(d, T.z[i]); } const k = 280 / Math.max(C - a, d - b); mapBg = { k, ox: 10 - a * k + (280 - (C - a) * k) / 2, oz: 10 - b * k, p: new Path2D() }; for (let i = 0; i <= T.N; i += 20) { const j = i % T.N; mapBg.p[i ? 'lineTo' : 'moveTo'](T.x[j] * k + mapBg.ox, T.z[j] * k + mapBg.oz); } mapBg.p.closePath(); }
  const M = mapBg; if (!M.pic) { M.pic = document.createElement('canvas'); M.pic.width = M.pic.height = 300; const b = M.pic.getContext('2d'); b.lineJoin = 'round'; b.strokeStyle = '#0b0c10b0'; b.lineWidth = 12; b.stroke(M.p); b.strokeStyle = '#fff'; b.lineWidth = 5; b.stroke(M.p); } // the outline is drawn once
  x.clearRect(0, 0, 300, 300); x.drawImage(M.pic, 0, 0); for (let i = all.length - 1; i >= 0; i--) { const c = all[i]; x.beginPath(); x.arc(c.p[0] * M.k + M.ox, c.p[2] * M.k + M.oz, c === me ? 9 : 6, 0, 7); x.fillStyle = c === me ? '#e0142e' : '#ffc93c'; x.fill(); x.strokeStyle = '#000a'; x.lineWidth = 2; x.stroke(); }
}
window.game = { rec, orb, record, replay, leave, shot, roll, shoot, moment, get rp() { return rp; }, get fly() { return fly; }, get view() { return view; }, get shadow() { return shadow; }, adapt, gov, Q, get carScene() { return carScene; }, wx: () => wx, weather, get land() { return land; }, get s() { return { state, me, race, rivals, post, W, Q, plan, T, S, r, cam }; }, set input(o) { input.auto = o; }, start, toMenu, setView, simulate, draw, ev, snd, hud: () => { hud(); for (let i = 0; i < 4; i++) page(); gauge(me); }, get inp() { return input; } };
boot().catch(e => { console.error(e); $('loadMsg').textContent = 'This could not start: ' + e.message + '. Close other tabs and open the page again.'; });
