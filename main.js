// One strand of filament, eleven stops. Words are in index.html, objects in models.js.
import * as T from './three.module.min.js';
import * as O from './models.js';
import { BANK } from './data.js';
import { Strand } from './strand.js';
const { mix, clamp, ease } = O, $ = id => document.getElementById(id), PI = Math.PI;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const V = (x, y, z = 0) => new T.Vector3(x, y, z);

const PHOTOS = [
  ['corner', 'Corner at dusk', '20 mm, ƒ/4, 1/60 s, ISO 250', 1], ['parasail', 'Parasail', '50 mm, ƒ/6.3, 1/4000 s, ISO 100'], ['eagle', 'Carousel eagle', '36 mm, ƒ/7.1, 1/160 s, ISO 100'],
  ['waves', 'Low sun, breaking wave', '50 mm, ƒ/9, 1/4000 s, ISO 100'], ['centro', 'Streetlights, pink sky', '50 mm, ƒ/5.6, 1/80 s, ISO 1600', 1], ['tree', 'The big tree', '50 mm, ƒ/5.6, 1/80 s, ISO 125'],
  ['star', 'Sunstar', '32 mm, ƒ/16, 1/3200 s, ISO 100'], ['ride', 'Spinning ride', '36 mm, ƒ/5.6, 1/160 s, ISO 100', 1], ['bigfoot', 'Fair warning', '50 mm, ƒ/5.6, 1/640 s, ISO 100'],
];
let force = null; // the photo picked to light everything, if any
$('reel').innerHTML = PHOTOS.map(([k, t, s, w]) => `<figure class="${w ? 'wide' : ''}"><a href="photos/${k}.jpg" data-open="${k}" aria-label="Open ${t} large"><img src="photos/${k}.jpg" width="${w ? 1086 : 724}" height="${w ? 724 : 1086}" alt="${t}" loading="lazy" decoding="async" draggable="false"></a><figcaption><div><b>${t}</b><span>${s}</span></div><button data-light="${k}" aria-pressed="false">Use this light</button></figcaption></figure>`).join('');

{ // gallery: arrows, drag to scroll, and a large view
  const reel = $('reel'), box = $('big'), go = d => reel.scrollBy({ left: d * reel.clientWidth * .7, behavior: calm ? 'auto' : 'smooth' }); $('prev').onclick = () => go(-1); $('next').onclick = () => go(1);
  const ends = () => { $('prev').disabled = reel.scrollLeft < 8; $('next').disabled = reel.scrollLeft > reel.scrollWidth - reel.clientWidth - 8; }; reel.addEventListener('scroll', ends, { passive: true }); ends();
  let x = null, far = 0; reel.addEventListener('pointerdown', e => { far = 0; if (e.pointerType === 'mouse' && e.button === 0 && !e.target.closest('button')) x = e.clientX; }); addEventListener('pointermove', e => { if (x === null) return; const d = e.clientX - x; x = e.clientX; far += Math.abs(d); if (far > 5) reel.classList.add('drag'); reel.scrollLeft -= d; }); addEventListener('pointerup', () => { x = null; reel.classList.remove('drag'); });
  let i = 0; const show = n => { i = (n + PHOTOS.length) % PHOTOS.length; const [k, t, s] = PHOTOS[i]; $('bigimg').src = `photos/${k}.jpg`; $('bigimg').alt = t; $('bigcap').textContent = `${t}. ${s}`; };
  reel.addEventListener('click', e => { const a = e.target.closest('[data-open]'); if (!a) return; e.preventDefault(); if (far > 5) return; show(PHOTOS.findIndex(p => p[0] === a.dataset.open)); box.showModal(); });
  $('bigprev').onclick = () => show(i - 1); $('bignext').onclick = () => show(i + 1); box.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') show(i - 1); if (e.key === 'ArrowRight') show(i + 1); }); box.addEventListener('click', e => { if (e.target === box || e.target.id === 'bigclose') box.close(); });
}

let R; try { R = new T.WebGLRenderer({ canvas: $('gl'), antialias: true, powerPreference: 'high-performance' }); } catch { document.documentElement.classList.add('nogl'); }
if (R) boot();
async function boot() {
await Promise.race([document.fonts.load('700 40px "Familjen Grotesk"'), new Promise(r => setTimeout(r, 2500))]);
R.toneMapping = T.NeutralToneMapping; R.toneMappingExposure = 1.06; R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap; R.autoClear = false;
const scene = new T.Scene(), cam = new T.PerspectiveCamera(28, 1, .4, 80), VH = 10, DIST = VH / 2 / Math.tan(14 * PI / 180); cam.position.z = DIST;
const sun = new T.DirectionalLight(0xfff0e0, 2.1); sun.position.set(-5, 9, 11); sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536); sun.shadow.radius = 5; sun.shadow.normalBias = .035; sun.shadow.bias = -.0004; Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 7, bottom: -7, near: 1, far: 34 }); scene.add(sun);
let W = 1, H = 1, WW = 16, phone = false;

// ---------- backdrop and light, both made from the photographs ----------
const loader = new T.TextureLoader(), load = u => new Promise(r => loader.load(u, r, undefined, () => r(new T.Texture())));
const names = PHOTOS.map(p => p[0]), light = {}, env = {}, imgs = {};
await Promise.all(names.map(async n => { const t = await load(`light/${n}.jpg`); t.wrapS = T.MirroredRepeatWrapping; light[n] = t; }));
const pm = new T.PMREMGenerator(R);
const wrapMat = t => { const m = new T.MeshBasicMaterial({ map: t, side: T.BackSide }); m.onBeforeCompile = s => s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb=mix(vec3(dot(diffuseColor.rgb,vec3(.3,.5,.2))),diffuseColor.rgb,.5)*1.15;'); return m; };
const envOf = n => env[n] ??= (() => { // the photo wrapped around the object, plus two studio softboxes for shape
  const s = new T.Scene(), t = light[n].clone(); t.colorSpace = T.SRGBColorSpace; t.wrapS = T.MirroredRepeatWrapping; t.repeat.set(2, 1); t.needsUpdate = true;
  s.add(new T.Mesh(new T.SphereGeometry(20, 40, 20), wrapMat(t)));
  const soft = (w, h, x, y, z, k, c = 0xffffff) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  soft(9, 6, -7, 9, 6, 5.2, 0xfffaf4); soft(2.2, 13, 11, 1, 3, 4.2, 0xfff3e8); soft(1.4, 10, -12, 0, -3, 5); soft(14, 1, 0, -10, 6, 1.4);
  return pm.fromScene(s, .012).texture;
})();
const bg = { a: { value: null }, b: { value: null }, ra: { value: 1 }, rb: { value: 1 }, t: { value: 0 }, asp: { value: 1 }, da: { value: .6 }, db: { value: .6 }, sh: { value: 0 }, side: { value: 0 }, time: { value: 0 }, vg: { value: 1 } };
const bgScene = new T.Scene(), bgCam = new T.Camera(); { const m = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: bg, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader: `varying vec2 u;uniform sampler2D a,b;uniform float ra,rb,t,asp,da,db,sh,side,time,vg;
  vec3 s(sampler2D x,float r,float off){vec2 k=asp>r?vec2(1.,r/asp):vec2(asp/r,1.);return texture2D(x,(u-.5)*k+.5+vec2(0.,off*(1.-k.y))).rgb;}
  void main(){vec3 c=mix(s(a,ra,sh)*da,s(b,rb,sh)*db,t);float v=smoothstep(1.25,.25,length((u-.5)*vec2(1.15,1.05)));c*=mix(1.,mix(.62,1.,v),vg);
  if(side!=0.)c*=mix(1.,.6,smoothstep(.62,.05,side>0.?1.-u.x:u.x));
  float n=fract(sin(dot(gl_FragCoord.xy+fract(time)*61.,vec2(12.9898,78.233)))*43758.5453);c+=(n-.5)*.032;gl_FragColor=vec4(c,1.);}` })); m.frustumCulled = false; bgScene.add(m); }
const DIM = { corner: .8, parasail: .95, eagle: .72, waves: .56, centro: .62, tree: .8, star: .72, ride: .95, bigfoot: .42 }, ratio = t => t.image ? t.image.width / t.image.height : 1;
const setBg = (slot, name, sharp) => { const t = sharp ? imgs[name] || light[name] : light[name]; bg[slot].value = t; bg['r' + slot].value = ratio(t); bg['d' + slot].value = sharp ? 1 : DIM[name]; };

// ---------- the strand ----------
const strandMat = O.M.strand();
const strands = [], strand = (group, r = .085, n = 200, sides = 12) => { const s = new Strand(group, strandMat, r * (phone ? .78 : 1), n, sides); s.base = r; strands.push(s); return s; }, joined = s => { s.start = s.end = .085 * (phone ? .78 : 1); return s; };
// where the strand crosses from one section to the next, as a fraction of the width
const EDGE = { lens: .19, reel: -.335, frame: .19, forager: -.2, golf: .19, chips: -.335, care: .04, vocal: -.335, pad: -.335, city: .16 };
const WIDE = { ...EDGE }, SIDE = { lens: 1, reel: -1, frame: 1, forager: -1, golf: 1, chips: -1, care: 1, vocal: -1, pad: 1, city: 1 };
// on a phone the strand keeps to the edge of the screen below the object, clear of the words
let hy = 5; // half the height of a pinned section: strands stop exactly here, pointing straight down, so the next one carries on
const top5 = (k, dx = 0) => { const x = EDGE[k] * WW, a = [V(x, hy + .01), V(x, hy - .2), V(x, hy - .5, -.05)]; if (dx) a.push(V(x + dx, hy - 1.05, -.25)); return a; };
const bot = (k, dx = 0) => { const x = EDGE[k] * WW, a = [V(x, .5 - hy, -.05), V(x, .2 - hy), V(x, -hy - .01)]; if (dx) a.unshift(V(x + dx, 1.05 - hy, -.25)); return a; };
const side = (k, pts) => { if (!phone) return pts; const x = EDGE[k] * WW; return [...pts.filter(p => p.y > .45), V(x * .97, .05, -.4), V(x, -1.1, -.1), V(x, -2.6), V(x, .2 - hy), V(x, -hy - .01)]; };

const CH = {}, defs = {}, tip = V(0, 0), from = V(0, 0);
const chapter = (id, photo, make) => defs[id] = { photo, make };
const place = (o, x, y, s, px = 0, py = 1.9, ps = .6) => { if (phone) { o.position.set(px, py, 0); o.scale.setScalar(ps * clamp(WW / 4.7, .8, 1.7)); } else { const k = clamp(WW / 17, .62, 1.12); o.position.set(x * WW, y, 0); o.scale.setScalar(s * k); } };
const faded = {}, fade = (id, o) => { o = Math.round(o * 50) / 50; if (faded[id] !== o) { faded[id] = o; $(id).style.opacity = o; $(id).style.visibility = o ? '' : 'hidden'; } };
const pt = { x: 0, y: 0, vx: 0, vy: 0, on: false }; let vScroll = 0, time = 0;
const [rabbitGeo, rabbitSmall, photoTex] = await Promise.all([O.rabbitData('rabbit.bin'), O.rabbitData('rabbit-small.bin'), load('photos/corner.jpg')]); imgs.corner = photoTex;
photoTex.colorSpace = T.NoColorSpace;

// 0: the name, with things hanging off it
chapter('hero', 'corner', g => {
  const word = new T.Group(); g.add(word); const line = strand(word, .15, 460, 16), hang = [], ball = O.golfBall(.44); word.add(ball);
  // j, a, s, s in one stroke. z lifts the strand over itself where it crosses.
  const J = [[-9.5, 1.2, -.6], [-7.4, .5, -.4], [-5.9, .55, -.2], [-4.85, 1.35, 0], [-4.55, 1.86, .02], [-4.3, 1.83, .05], [-4.27, 1.35, .05], [-4.4, -.3, .05], [-4.75, -1.35, .1], [-5.4, -1.5, .2], [-5.6, -.95, .3], [-4.95, -.36, .34], [-4.1, -.04, .1], [-3.2, .02, -.2], [-2.4, .26, -.32], [-1.98, .95, -.32], [-2.1, 1.62, -.24], [-2.72, 1.93, -.1], [-3.42, 1.58, 0], [-3.62, .85, .02], [-3.28, .16, .06], [-2.62, .16, .12], [-2.12, .78, .2], [-1.96, 1.5, .26], [-1.77, 1.84, .28], [-1.62, 1.5, .3], [-1.7, .8, .3], [-1.64, .26, .28], [-1.3, .06, .2], [-.7, .55, .12], [.02, 1.5, .05], [.27, 2.0, .02], [.47, 2.08, 0], [.56, 1.8, 0], [.8, 1.12, .02], [.98, .32, .08], [.45, .02, .16], [-.02, .2, .24], [.2, .44, .32], [.95, .3, .34], [1.75, .75, .2], [2.42, 1.5, .06], [2.66, 2.0, .02], [2.86, 2.08, 0], [2.95, 1.8, 0], [3.18, 1.12, .02], [3.36, .32, .08], [2.83, .02, .16], [2.36, .2, .24], [2.6, .44, .32], [3.4, .28, .3]];
  const add = (obj, u, n, id, name, s = 1) => { const p = new T.Group(), l = O.links(n), body = new T.Group(); l.position.y = -.06; body.position.y = -.1 - l.userData.len + .02; body.add(obj); obj.scale.multiplyScalar(s); p.add(l, body); word.add(p); hang.push({ p, body, u, a: 0, v: 0, b: 0, w: 0, id, name }); return p; };
  const c = O.camera(photoTex); c.g.position.set(0, -.78, 0); c.g.rotation.set(.1, -.42, 0); c.iris.uOpen.value = .5; const cam1 = new T.Group(); cam1.add(c.g); add(cam1, .0, 3, 'photos', 'Photos', .5);
  const rb = O.rabbit(rabbitSmall); rb.position.set(0, -1.95, .1); rb.rotation.y = -.75; const rg = new T.Group(); rg.add(rb); const eye = O.links(1, .16); eye.position.set(0, .14, 0); rg.add(eye); add(rg, 0, 3, 'forager', 'The Forager', .84);
  const chip = O.chip(); chip.position.y = -.6; const cg = new T.Group(); cg.add(chip); add(cg, 0, 5, 'chips', 'Blackjack', 1.02);
  const key = O.keycap('{ }'); key.rotation.set(1.15, .35, 0); key.position.y = -.42; const kg = new T.Group(); kg.add(key); add(kg, 0, 3, 'pad', 'Work', .92);
  const XW = [-2.95, -.35, 1.55, 3.6], XP = [-2.95, -.35, 1.3, 2.95];
  return { resize() {
    const s = phone ? Math.min(WW / 10.2, .8) : clamp(WW / 15.4, .8, 1.3); line.end = .085 * (phone ? .78 : 1) / s; word.scale.setScalar(s); word.position.set(phone ? 1.05 * s : .1 * WW / 17, phone ? 1.7 : Math.min(.72, 4.7 - 3.32 * s), 0);
    const ex = (EDGE.lens * WW - word.position.x) / s, ey = (-hy - .01 - word.position.y) / s, ox = Math.min(7.1, (WW / 2 - word.position.x) / s - .5); const L = J.map(a => V(...a)); L[0].x = Math.min(-9.5, (-WW / 2 - word.position.x) / s - 1); L.push(...(phone ? [V(ex - .12, .1, -.2), V(ex, -.9, -.2)] : [V(mix(3.4, ox, .5), .62, 0), V(ox - .25, .5, -.4), V(ox, -.6, -.8), V(mix(ox, ex, .55), mix(-.6, ey, .55), -.8)]), V(ex, ey + .9 / s, -.1), V(ex, ey + .3 / s), V(ex, ey)); line.set(L, 12); const pts = []; for (let i = 0; i <= line.n; i++) pts.push(V(line.c[i * 3], line.c[i * 3 + 1], line.c[i * 3 + 2])); hang.forEach((h, i) => { let best = null; for (const p of pts) if (Math.abs(p.x - (phone ? XP : XW)[i]) < .1 && p.y < 1.2 && p.y > -.5 && (!best || p.y < best.y)) best = p; best && h.p.position.copy(best); }); ball.position.set(-4.36, 2.86, .1);
  }, step(dt, p) {
    ball.position.y = 2.86 + Math.sin(time * 1.3) * .05; ball.rotation.y = Math.sin(time * .6) * .7 - .1; ball.rotation.x = .25;
    let hot = null; if (this.loop != null) { const L = this.loop * 2 * PI; ball.position.y = 2.86 + Math.sin(L) * .05; ball.rotation.y = Math.sin(L) * .5; hang.forEach((h, i) => { h.p.rotation.z = Math.sin(L + i * 1.6) * .075; h.body.rotation.z = Math.sin(L + i * 1.6 - .7) * .04; h.body.rotation.y = Math.sin(L + i * 2.1) * .3; }); return; } hang.forEach((h, i) => { h.p.getWorldPosition(h.at ??= V(0, 0)); const s = word.scale.x, dx = pt.x * WW / 2 - h.at.x, dy = pt.y * 5 - (h.at.y - 1.3 * s), near = pt.on && Math.hypot(dx, dy) < 1.15 * s; if (near) { hot = h; h.v += clamp(pt.vx, -1, 1) * .055; h.w += pt.vx * .12; }
      h.v += (-h.a * 13 - h.v * .9 + vScroll * (i % 2 ? .5 : -.5)) * dt + Math.sin(time * .8 + i * 1.7) * .0009; h.a = clamp(h.a + h.v * dt * 3, -.7, .7); h.w += (-h.b * 7 - h.w * 1.1) * dt; h.b += h.w * dt * 2; h.p.rotation.z = h.a; h.body.rotation.z = h.a * .35; h.body.rotation.y = h.b + Math.sin(time * .5 + i) * .14; });
    if (hot !== this.hot) { this.hot = hot; $('pick').textContent = hot ? `Go to ${hot.name}` : 'Nudge something'; document.body.style.cursor = hot ? 'pointer' : ''; }
  }, hang };
});

// 1: into the lens
chapter('lens', 'corner', g => {
  const o = new T.Group(); g.add(o); const c = O.camera(photoTex); o.add(c.g); c.g.position.set(-.42, .1, -.96); const line = strand(g);
  return { res() { c.iris.uRes.value.set(W, H).multiplyScalar(R.getPixelRatio()); }, resize() { this.res(); c.iris.uImg.value = ratio(photoTex); line.set([...top5('lens', -.4), V(.14 * WW, 3.4, -3), V(-.12 * WW, 3.1, -4), V(-.36 * WW, 1.2, -3), V((phone ? -.487 : -.4) * WW, -1.6, -1.2), ...bot('reel', phone ? 0 : .3)]); },
    step(dt, p) { const z = ease(.32, .94, p), inn = ease(0, .3, p); place(o, -.13, 0, 1.36, 0, 2, .86); const s0 = o.scale.x; o.position.x = mix(o.position.x, 0, ease(.3, .62, p)); o.position.y = mix(o.position.y, 0, ease(.3, .62, p)); o.scale.setScalar(s0 * Math.pow(52, z * z * .55 + z * .45)); o.rotation.set(mix(.2, 0, ease(.1, .5, p)) - pt.y * .06 * (1 - z), mix(-.75, 0, ease(.02, .5, p)) + pt.x * .12 * (1 - z), 0); c.lens.rotation.z = inn * .5; c.glass.forEach((q, i) => { q.material.envMapIntensity = mix(.5, .05, ease(.1, .6, z)); q.visible = z < .78; }); c.iris.uOpen.value = mix(.16, .93, ease(.2, .75, p)); o.visible = p < .965; line.m.position.z = -z * 40; line.m.scale.setScalar(1 + z * 40 / DIST); line.m.visible = z < .56; this.sharp = p > .955; fade('lens1', 1 - ease(.3, .42, p)); fade('lens2', ease(.9, .97, p)); } };
});
chapter('reel', 'waves', g => { const line = strand(g); return { tall: true, resize(h) { const y = h / 2; line.set([V(-.62 * WW, y - 1.1, -.4), V(-.53 * WW, y - 1.3, -.3), V((phone ? -.487 : -.478) * WW, y - 2.6, -.2), V((phone ? -.487 : -.478) * WW, y - 3.6, -.4), V(-.3 * WW, .4, -2.2), V(.1 * WW, .9, -2.6), V(.4 * WW, -1.2, -2), V(.482 * WW, 3 - y, -.6), ...(phone ? [] : [V(.36 * WW, 1.5 - y, -.6)]), V(EDGE.frame * WW, .55 - y, -.05), V(EDGE.frame * WW, .2 - y), V(EDGE.frame * WW, -y - .01)]); }, step() { } }; });

// 2: the back of the camera, with film looks running on its screen
let look = 0; const LOOKS = [['As shot', [1, 1, 0, 0, 0, 0]], ['Warm negative', [1.22, 1.06, .05, .012, -.05, .02]], ['Cool chrome', [.66, 1.22, -.035, .0, .045, 0]], ['Faded', [.72, .8, .03, .0, -.01, .1]], ['Mono', [0, 1.28, 0, 0, 0, 0]]];
chapter('frame', 'parasail', g => {
  const o = new T.Group(); g.add(o); const c = O.camera(photoTex); o.add(c.g); c.g.rotation.y = PI; const line = strand(g), cur = [1, 1, 0, 0, 0, 0];
  const ui = O.tex(1008, 672, x => { x.strokeStyle = '#ffffffb0'; x.lineWidth = 3; x.setLineDash([16, 12]); x.strokeRect(236, 6, 536, 660); x.setLineDash([]); x.fillStyle = '#00000088'; x.fillRect(0, 0, 234, 672); x.fillRect(774, 0, 234, 672); x.fillStyle = '#fff'; x.font = `600 32px ${O.FONT}`; x.fillText('4:5 guide', 26, 48); x.fillText('ƒ/4   1/60   ISO 250', 26, 640); x.textAlign = 'right'; x.fillStyle = '#ff7a2e'; x.font = `700 40px ${O.FONT}`; x.fillText("'26 5 27", 750, 640); });
  const u = { img: { value: photoTex }, ui: { value: ui }, a: { value: new T.Vector3(1, 1, 0) }, b: { value: new T.Vector3() }, t: { value: 0 } };
  c.screen.material = new T.ShaderMaterial({ uniforms: u, toneMapped: false, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec2 v;uniform sampler2D img,ui;uniform vec3 a,b;uniform float t;void main(){vec3 c=texture2D(img,v).rgb*1.12;float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,a.x);c=(c-.42)*a.y+.42+vec3(a.z,b.x,b.y);c=mix(c,vec3(.62),b.z);float n=fract(sin(dot(floor(v*vec2(500.,333.))+t,vec2(12.9,78.2)))*43758.5);c+=(n-.5)*.05;vec4 w=texture2D(ui,v);gl_FragColor=vec4(mix(c,w.rgb,w.a),1.);}` });
  $('looks').innerHTML = LOOKS.map((l, i) => `<button data-look="${i}" aria-pressed="${!i}">${l[0]}</button>`).join(''); $('looks').onclick = e => { const b = e.target.closest('button'); if (!b) return; look = +b.dataset.look;[...$('looks').children].forEach(x => x.setAttribute('aria-pressed', x === b)); };
  return { resize() { line.set(side('forager', [...top5('frame', -.3), V(.4 * WW, 3, -1.8), V(.1 * WW, 2.6, -2.6), V(.02 * WW, 0, -2.6), V(.2 * WW, -2.7, -2), V(.02 * WW, -3.7, -1), ...bot('forager', .5)])); }, step(dt, p) { place(o, .2, 0, 1.34, 0, 2.15, .82); o.rotation.set(-.1 - pt.y * .07, mix(-1.5, .3, ease(0, .42, p)) - ease(.6, 1, p) * .45 + pt.x * .12, mix(.12, -.03, ease(0, .5, p))); const L = LOOKS[look][1]; L.forEach((x, i) => cur[i] = mix(cur[i], x, calm ? 1 : .12)); u.a.value.set(...cur.slice(0, 3)); u.b.value.set(...cur.slice(3)); u.t.value = Math.floor(time * 12) % 60; } };
});

// 3: a rabbit whose genes you can edit
chapter('forager', 'star', g => {
  const o = new T.Group(); g.add(o); const rb = O.rabbit(rabbitGeo); o.add(rb); rb.position.y = -1.1; const pr = O.printer(); pr.nozzle.scale.setScalar(.62); o.add(pr.nozzle); const line = strand(g), coat = [O.ORANGE, 0xe9dfcf, 0x7b5236, 0x2b2b30].map(c => new T.Color(c)); let dirty = false; const val = { e: 1, b: 1 };
  const read = () => { dirty = true; }; ['g1', 'g2', 'g3'].forEach(i => $(i).oninput = read);
  return { out: strand(g), resize() { this.out.set(phone ? [V(-.7 * WW, .02, -2.6), V(-.2 * WW, .2, -2.6), V(.25 * WW, .22, -2), V(.475 * WW, -.35, -.4), V(.487 * WW, -1.3, -.1), V(.487 * WW, -2.6), V(.487 * WW, .2 - hy), V(.487 * WW, -hy - .01)] : [V(-.62 * WW, -3.4, -2.4), V(-.3 * WW, -3.1, -2.2), V(.02 * WW, -3.5, -2), V(.13 * WW, -3.75, -1), ...bot('golf', -.12)]); }, step(dt, p) {
    const e = $('g1').value / 100, b = $('g2').value / 100; if (Math.abs(val.e - e) + Math.abs(val.b - b) > .002) { val.e = calm ? e : mix(val.e, e, .22); val.b = calm ? b : mix(val.b, b, .22); rb.userData.genes(val.e, val.b); }
    const k = $('g3').value / 100 * 3, i = Math.min(2, Math.floor(k)); rb.material.color.lerpColors(coat[i], coat[i + 1], k - i);
    place(o, -.17, -.25, 2.05, 0, 1.75, 1.22); o.rotation.set(.1 - pt.y * .04, .95 + time * .12 + pt.x * .2, 0); const pp = calm ? 1 : ease(.06, .46, p), top = rb.userData.top; rb.material.userData.u.uTop.value = pp > .995 ? 99 : pp * top;
    const y = pp * top - 1.1, a = time * 2.6, live = pp < .995, r = .34 * Math.sin(pp * PI) + .06; pr.nozzle.position.set(live ? Math.cos(a) * r : 0, y + (live ? 0 : ease(.46, .6, p) * 5), live ? Math.sin(a) * r * 1.4 : 0); pr.nozzle.rotation.y = -o.rotation.y; pr.nozzle.visible = p < .62;
    // the strand feeds the nozzle, then carries on past it
    if (line.m.visible = p < .61) { o.updateWorldMatrix(true, true); g.worldToLocal(pr.nozzle.localToWorld(tip.set(0, 1.86, 0))); line.m.visible = tip.y < hy - .3; if (line.m.visible) line.feed(from.set(EDGE.forager * WW, hy + .01, 0), tip); }
  } };
});

// 4: strobe photograph of a golf ball. Spacing and rotation follow the numbers.
const CLUBS = [['Driver', 62, 12, 2700], ['7 iron', 48, 17, 6500], ['Wedge', 36, 28, 9200]]; let club = 0;
chapter('golf', 'ride', g => {
  const o = new T.Group(); g.add(o); const balls = Array.from({ length: 5 }, () => { const b = O.golfBall(.5); o.add(b); return b; }), line = strand(g, .07); let sp = 2.9, an = 12, rp = 2700;
  $('clubs').innerHTML = CLUBS.map((c, i) => `<button aria-pressed="${!i}">${c[0]}</button>`).join('');[...$('clubs').children].forEach((b, i) => b.onclick = () => { club = i;[...$('clubs').children].forEach(x => x.setAttribute('aria-pressed', x === b)); read(); });
  const read = () => { const c = CLUBS[club]; $('shot').innerHTML = `<div><b>${Math.round(c[1] * 3.6)}</b>km/h ball speed</div><div><b>${c[2]}°</b>launch angle</div><div><b>${c[3].toLocaleString('en')}</b>rpm spin</div>`; }; read();
  return { resize() { joined(line); }, step(dt, p) {
    const c = CLUBS[club], k = calm ? 1 : .1; sp = mix(sp, c[1] * .002 / .0427, k); an = mix(an, c[2], k); rp = mix(rp, c[3], k); const S = phone ? .085 * WW : clamp(WW / 17, .7, 1.1) * .92, x0 = phone ? -.3 * WW : -.02 * WW, y0 = phone ? .75 : -1.7, t = calm ? 4 : ease(.05, .62, p) * 4, th = an * PI / 180; o.scale.setScalar(S); o.position.set(x0, y0, 0); const step = sp;
    balls.forEach((b, i) => { const on = i === 0 ? 1 : clamp((t - i + .75) * 1.6); b.visible = on > .02 && (i < 4 || !phone); const d = i * step; b.position.set(Math.cos(th) * d, Math.sin(th) * d, i * .12); b.scale.setScalar(mix(.6, 1, ease(0, 1, on))); b.rotation.set(0, 0, 0); b.rotateZ(i * rp / 60 * 360 * .002 * PI / 180 + th * .0); b.rotateY(.25); b.material.envMapIntensity = mix(.4, 1.15, on); });
    const dir = V(Math.cos(th), Math.sin(th)), s = S, A = V(x0, y0), key = [WW, an.toFixed(3), sp.toFixed(3)].join(); if (key !== this.key) { this.key = key; const at = d => A.clone().addScaledVector(dir, d * s).setZ(-.62 * s); line.set(side('chips', [...top5('golf', .1), at(step * 4 + 1.6).setY(Math.min(4.4, at(step * 4 + 1.6).y + .6)), at(step * 3), at(step * 1.5), at(0), at(-.9).setZ(-.9), V(x0 - 1.7 * s, y0 - 1.5 * s, -1.2), V(-.26 * WW, -4.15, -1.2), ...bot('chips', .5)])); }
  } };
});

// 5: fifteen million hands, in chips
chapter('chips', 'eagle', g => {
  const o = new T.Group(); g.add(o); const table = O.feltTable(13.4, 6.4); o.add(table); const [geo, mat] = O.chipParts(), N = 8 * 40, m = new T.InstancedMesh(geo, mat, N); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; o.add(m); const line = strand(g), jit = Array.from({ length: N }, (_, i) => [Math.sin(i * 91.7) * .035, Math.cos(i * 53.3) * .035, i * 2.4]), D = new T.Object3D(), gone = new Float32Array(N); let shown = -1, busy = true;
  $('towers').innerHTML = BANK.map(b => `<li><span>${b[0]}</span><b></b></li>`).join(''); const out = [...$('towers').querySelectorAll('b')];
  const tone = ['#ffffff', '#ffd9b0']; BANK.forEach((_, i) => { for (let j = 0; j < 40; j++) m.setColorAt(i * 40 + j, new T.Color(tone[0])); });
  return { resize() { line.set(side('care', [...top5('chips', .2), V(-.4 * WW, 2.8, -2.2), V(-.1 * WW, 3.5, -3.4), V(.055 * WW, 2.4, -3.6), V(.035 * WW, -1.5, -4), V(.04 * WW, -3.2, -2), ...bot('care')])); }, step(dt, p) {
    place(o, -.185, -2, .73, 0, .85, .335); o.rotation.set(.33 + pt.y * -.03, mix(.42, .1, ease(0, .8, p)) + pt.x * .06, 0); const h = calm ? 1000 : ease(.1, .8, p) * 1000, f = h / 50, a = Math.min(19, Math.floor(f)), u = f - a, n = Math.round(h); if (n === shown && !busy) return; busy = false;
    BANK.forEach(([, , y], i) => { const v = mix(y[a], y[a + 1], u), c = v / 25; for (let j = 0; j < 40; j++) { const q = i * 40 + j, want = j + .5 > c ? 1 : 0; const was = gone[q]; gone[q] = calm ? want : clamp(was + (want ? 1 : -1) * dt * 2.6); if (gone[q] !== was) busy = true; const e = gone[q], z = jit[q]; D.position.set((i % 4 - 1.5) * 2.75 + (i > 3 ? .5 : -.5) + z[0], O.CHIP.h * (j + .5) + e * e * 3.4, (i > 3 ? 1.35 : -1.35) + z[1] + e * .5); D.rotation.set(e * 3, z[2], e * 1.6); D.scale.setScalar(1.42 * (1 - ease(.55, 1, e)) + .0001); D.scale.y /= 1.42 / 1; D.updateMatrix(); m.setMatrixAt(q, D.matrix); } if (n !== shown) out[i].textContent = '$' + Math.round(v); });
    m.instanceMatrix.needsUpdate = true; if (n !== shown) { $('hand').textContent = `After hand ${n.toLocaleString('en')} of 1,000`; shown = n; }
  } };
});

// 6: three notes and the strand between the two that disagree
chapter('care', 'waves', g => {
  const o = new T.Group(); g.add(o); const A = O.note(['Nurse, 7:10', 'Short of breath walking', 'to the bathroom.', 'On 4 L of oxygen.'], 'On 4 L of oxygen.'), B = O.note(['Physiotherapist, 7:45', 'Walked 10 m with help.', 'Tires quickly.']), C = O.note(['Physician, 8:20', 'Feeling better today.', 'Stable on room air.', 'Plan to discharge.'], 'on room air.'); [A, B, C].forEach(n => o.add(n)); const pins = [0, 1, 2].map(() => { const q = O.pin(); o.add(q); return q; }), line = strand(g, .06), pos = [[-1.5, 2.35, .06], [2.25, .2, -.05], [-1.2, -2, .045]];
  return { resize() { joined(line); }, step(dt, p) {
    place(o, .2, .05, 1.02, 0, 2.25, .56); o.rotation.set(-.12 - pt.y * .03, -.2 + pt.x * .06, 0); [A, B, C].forEach((n, i) => { const e = calm ? 1 : ease(i * .08, .24 + i * .08, p), [x, y, r] = pos[i]; n.position.set(x, y - (1 - e) * 1.2, i * .05 + (1 - e) * 2); n.rotation.z = r + (1 - e) * .3; pins[i].position.set(x + 1.35, y + 1.02, n.position.z + .03 + (1 - e) * 3); }); A.userData.mark(calm ? 1 : ease(.38, .5, p)); C.userData.mark(calm ? 1 : ease(.5, .62, p));
    const t = calm ? 1 : ease(.5, .8, p); o.updateMatrixWorld(); const w = (q, dx, dy, z = .24) => g.worldToLocal(o.localToWorld(q.position.clone().add(V(dx, dy, z)))); const a = w(pins[0], 0, 0), c = w(pins[2], 0, 0), slack = (1 - t) * (phone ? 1 : 2.4);
    line.set(side('vocal', [...top5('care', .1), w(pins[0], phone ? .55 : -.2, phone ? .3 : .7), w(pins[0], .13, .1), w(pins[0], .08, -.12), V(mix(a.x, c.x, .5) + slack, mix(a.y, c.y, .5) - slack * .2, mix(a.z, c.z, .5) + .1), w(pins[2], .12, .12), w(pins[2], .02, -.13), w(pins[2], -.2, -.05, .3), w(pins[2], -1.2, -1.6, .5), V(-.1 * WW, -3.8, -.6), ...bot('vocal', .3)]), 2);
  } };
});

// 7: the strand becomes a voice
let talk = 0, amp = 0;
chapter('vocal', 'tree', g => { const line = strand(g, .1, 420); const N = 64; return { resize() { joined(line); }, step(dt, p) { amp = mix(amp, talk > 0 ? 1 : .16, .08); talk -= dt; const y0 = phone ? 2.3 : 1.55, P = [...top5('vocal'), V(-.462 * WW, y0 + 1.2, -.3), V(-.452 * WW, y0 + .3, -.2)]; for (let i = 0; i <= N; i++) { const u = i / N, e = Math.sin(u * PI) ** 1.4, syl = .45 + .55 * Math.abs(Math.sin(time * 3.1 + u * 4) * Math.sin(time * 5.3 - u * 9)); P.push(V(mix(-.4, .4, u) * WW, y0 + amp * e * syl * 1.7 * Math.sin(u * 46 - time * 9) * Math.cos(u * 13 + time * 2.2), Math.sin(u * 30 + time * 4) * .25 * amp)); } P.push(V((phone ? .475 : .447) * WW, y0 - .35, -.2), V((phone ? .487 : .462) * WW, y0 - 1.4, phone ? 0 : -.4), ...(phone ? [] : [V(.45 * WW, -3.4, -.4)]), ...(phone ? [V(.487 * WW, -3.2), V(.487 * WW, .2 - hy), V(.487 * WW, -hy - .01)] : [V(.36 * WW, 1 - hy, -.4), V(0, .9 - hy, -.4), V(-.27 * WW, .95 - hy, -.2), V(EDGE.pad * WW, .4 - hy), V(EDGE.pad * WW, .15 - hy), V(EDGE.pad * WW, -hy - .01)])); line.set(P, 3); } }; });
$('ring').onclick = () => { const lines = ['Thanks for calling the shop. Everyone is with a customer, so you have me.', 'I can do Friday at two or Saturday at eleven. Which works?', 'Friday at two it is. You will get a text to confirm.']; let i = 0; try { speechSynthesis.cancel(); } catch { /* text still plays */ } const go = () => { const t = lines[i++]; if (!t) { talk = 0; $('ring').disabled = false; $('ring').textContent = 'Play it again'; return; } $('say').textContent = t; const sec = 1 + t.length * .058; talk = sec; let done = false; const nx = () => { if (!done) { done = true; talk = 0; setTimeout(go, 420); } }; setTimeout(nx, sec * 1000 + 2600 * ('speechSynthesis' in window ? 1 : 0)); try { const u = new SpeechSynthesisUtterance(t); u.onend = nx; speechSynthesis.speak(u); } catch { setTimeout(nx, sec * 1000); } }; $('ring').textContent = 'Calling'; $('ring').disabled = true; go(); };

// 8: a macropad for a menu
const JOBS = [
  ['RBC', 'RBC Investor Services', 'AI Transformation Engineer', "An internship that began in September 2026. I sit with operations teams, find the slow parts of their day, and build AI agents and web apps that take them over.", '#ff5a22', '#2a0d04'],
  ['JK', 'JK Tech', 'My freelance studio', 'Full-stack web apps and AI products for small companies, mostly in Next.js, TypeScript and Supabase.', '#efe8d8', '#1b1c1f'],
  ['TMU', 'Toronto Metropolitan', 'Computer science, 2028', 'Haskell, Rust, C and assembly for class. Keyboard firmware and Arduino for fun.', '#efe8d8', '#1b1c1f'],
  ['Akal', 'Akal Academy', 'Lead coding instructor, 2025', 'A volunteer role. I wrote the programming curriculum and taught it to students aged 10 to 15.', '#efe8d8', '#1b1c1f'],
]; let job = 0;
chapter('pad', 'corner', g => {
  const o = new T.Group(); g.add(o); const pad = O.macropad(JOBS.map(j => [j[0], j[4], j[5]])); o.add(pad.g); const line = strand(g), press = [0, 0, 0, 0]; let kr = 0;
  $('keys').innerHTML = JOBS.map((j, i) => `<button aria-pressed="${!i}">${j[0]}</button>`).join(''); const set = i => { job = i; press[i] = 1; const j = JOBS[i]; $('job').innerHTML = `<h3 style="font-size:24px;line-height:1.15;letter-spacing:-.02em">${j[1]}</h3><b>${j[2]}</b><p>${j[3]}</p>`; pad.write(j[1], j[2]);[...$('keys').children].forEach((b, k) => b.setAttribute('aria-pressed', k === i)); };[...$('keys').children].forEach((b, i) => b.onclick = () => set(i)); set(0);
  return { set, pad, resize() { line.set(side('city', [...top5('pad', .2), V(-.38 * WW, 2.9, -2), V(-.1 * WW, 3.7, -3), V(.06 * WW, 2, -3.4), V(.045 * WW, -2, -3.2), V(.11 * WW, -3.4, -1.4), ...bot('city', -.2)])); }, step(dt, p) { place(o, -.19, .1, 1.42, 0, 2.2, .78); o.rotation.set(mix(1.25, .86, ease(0, .5, p)) - pt.y * .06, mix(-.7, -.28, ease(0, .55, p)) + pt.x * .12, mix(.3, .1, ease(0, .5, p))); pad.keys.forEach((k, i) => { press[i] = Math.max(0, press[i] - dt * 3.2); k.position.y = .3 - .16 * Math.sin(Math.min(1, press[i]) * PI) - (i === job ? .035 : 0); }); kr = mix(kr, job * .8, .1); pad.knob.rotation.y = -kr; } };
});

// 9: the strand is printed into Toronto
chapter('city', 'centro', g => {
  const o = new T.Group(); g.add(o); const pr = O.printer(), sky = O.skyline(); o.add(pr.g); sky.position.y = -.03; o.add(sky); const line = strand(g);
  return { resize() { }, step(dt, p) { place(o, .17, -2.35, 1.0, 0, .1, .44); if (!phone) o.scale.multiplyScalar(1.02); o.rotation.set(.2 - pt.y * .03, mix(-.62, -.26, ease(0, 1, p)) + pt.x * .07, 0); const pp = calm ? 1 : ease(.04, .82, p), top = pp * 4.62, live = pp < .998; sky.material.userData.u.uTop.value = live ? top : 99; const w = 3.2 * (1 - ease(1.2, 3.2, top)) + .02, cx = mix(.2, -1.45, ease(.8, 3.2, top)), n = pr.nozzle; n.position.set(live ? cx + Math.sin(time * .95) * w : -1.45, top - .03 + (live ? 0 : .25), live ? .35 + Math.sin(time * 2.3) * w * .22 : .35); n.rotation.y = -o.rotation.y * .5;
    o.updateWorldMatrix(true, true); g.worldToLocal(n.localToWorld(tip.set(0, 1.86, 0))); line.feed(from.set(EDGE.city * WW, hy + .01, 0), tip); } };
});

// ---------- layout ----------
const secs = [...document.querySelectorAll('[data-ch]')].map(el => ({ el, id: el.dataset.ch, stage: el.querySelector('.stage') }));
const relight = c => { strandMat.envMap = envOf(force || 'corner'); const e = envOf(force || c.photo); c.g.traverse(o => { if (o.material?.isMeshStandardMaterial && o.material !== strandMat) { o.material.envMap = e; o.material.envMapIntensity ??= 1; } }); };
const build = s => { const d = defs[s.id], g = new T.Group(), c = d.make(g); Object.assign(c, { g, photo: d.photo }); scene.add(g); CH[s.id] = s.c = c; relight(c); c.resize(s.h); return c; };

// Quality follows the device: a cap on how many pixels are drawn, lowered if frames start arriving late.
const PIXELS = [3.4e6, 2.2e6, 1.4e6, .85e6]; let level = matchMedia('(pointer: coarse)').matches ? 1 : 0;
const setRes = () => { R.setPixelRatio(Math.max(.6, Math.min(devicePixelRatio, 1.75, Math.sqrt(PIXELS[level] / (W * H))))); R.setSize(W, H, false); CH.lens?.res(); };
let sw = 0, sh = 0, sm = 0;
const size = () => {
  const w = innerWidth, h = $('gl').clientHeight || innerHeight, main = document.querySelector('main').offsetHeight; if (w === sw && h === sh && main === sm) return; const canvas = w !== sw || h !== sh; sw = w; sh = h; sm = main; // phones fire resize when the address bar slides away
  W = w; H = h; phone = W < 761; WW = VH * W / H; for (const k in EDGE) EDGE[k] = phone ? SIDE[k] * .487 : WIDE[k]; for (const s of strands) s.r = s.base * (phone ? .78 : 1);
  if (canvas) { cam.aspect = W / H; cam.updateProjectionMatrix(); bg.asp.value = W / H; setRes(); }
  hy = secs[0].stage.offsetHeight / H * VH / 2;
  for (const s of secs) { s.top = s.el.offsetTop; s.len = s.el.offsetHeight; s.sh = s.stage ? s.stage.offsetHeight : s.len; s.h = s.len / H * VH; s.fadeEl = s.stage || s.el.firstElementChild; if (s.c) { s.c.key = null; s.c.resize(s.h); } }
};
addEventListener('resize', size); new ResizeObserver(size).observe(document.querySelector('main')); size();

// ---------- light picker ----------
const setLight = n => { force = n; document.querySelectorAll('[data-light]').forEach(x => { const on = x.dataset.light === n; x.setAttribute('aria-pressed', on); x.textContent = on ? 'Lighting the site' : 'Use this light'; }); $('unlight').hidden = !n; if (n) $('unlight').textContent = `Reset light: ${PHOTOS.find(p => p[0] === n)[1]}`; try { n ? localStorage.setItem('light', n) : localStorage.removeItem('light'); } catch { /* not saved */ } secs.forEach(s => s.c && relight(s.c)); };
$('reel').addEventListener('click', e => { const b = e.target.closest('[data-light]'); if (b) setLight(force === b.dataset.light ? null : b.dataset.light); });
$('unlight').onclick = () => setLight(null);
try { const n = localStorage.getItem('light'); if (names.includes(n)) setLight(n); } catch { /* start with each section's own */ }

// ---------- pointer ----------
addEventListener('pointermove', e => { const x = e.clientX / W * 2 - 1, y = 1 - e.clientY / H * 2; pt.vx = (x - pt.x) * 14; pt.vy = (y - pt.y) * 14; pt.x = x; pt.y = y; pt.on = e.pointerType !== 'touch' || e.buttons > 0; stir(); }, { passive: true });
const ray = new T.Raycaster();
addEventListener('click', e => { if (e.target.closest('a,button,input,dialog,#reel,header')) return; const h = CH.hero?.hot; if (h && scrollY < H * .7) { jump(document.querySelector(h.id === 'photos' ? '#photos' : `[data-ch=${h.id}]`)); return; } const c = CH.pad; if (c?.g.visible) { ray.setFromCamera(new T.Vector2(e.clientX / W * 2 - 1, 1 - e.clientY / H * 2), cam); const i = c.pad.keys.findIndex(k => ray.intersectObject(k, true).length); if (i >= 0) c.set(i); } });

// ---------- frame ----------
let last = 0, sy = scrollY, tick = 0; const pose = { x: 0, y: 0 };
function frame(dt, test) {
  time += calm ? 0 : dt; const y = scrollY, moved = y !== sy; vScroll = mix(vScroll, clamp((y - sy) / H / Math.max(dt, .008), -4, 4), .3); sy = y; if (moved) stir(); pt.vx *= .8; const f = 1 - Math.exp(-dt * 4); pose.x = mix(pose.x, pt.x, f); pose.y = mix(pose.y, pt.y, f); const kx = pt.x, ky = pt.y;
  let cur = null, nxt = null, blend = 0;
  for (const s of secs) {
    // where the section sits, worked out from the scroll position rather than measured, so nothing forces a layout
    const top = s.top - y, pin = s.stage ? clamp(-top, 0, s.len - s.sh) : 0, a = top + pin, b = a + s.sh;
    if (b < -H * .06 || a > H * 1.06) { if (s.c) { s.c.g.visible = false; s.c.sp = null; } continue; }
    const c = s.c || build(s), p = s.stage ? pin / Math.max(1, s.len - s.sh) : 0; c.g.visible = true; c.g.position.y = -((a + b) / 2 - H / 2) / H * VH;
    if (a < 0 && !s.off) { const k = s.stage?.querySelector(s.id === 'lens' ? '.cap' : '.txt'); s.room = k ? k.getBoundingClientRect().top - s.stage.getBoundingClientRect().top - 78 : H * .13 - 78; } s.off = a < 0;
    const o = Math.round(clamp(1 + (a + Math.max(0, s.room || 0)) / 90) * 40) / 40; if (o !== s.op) { s.op = o; s.fadeEl.style.opacity = o; } // words bow out before they reach the menu
    c.sp = c.sp == null || calm || Math.abs(c.sp - p) > .6 ? p : Math.abs(c.sp - p) < .0004 ? p : mix(c.sp, p, 1 - Math.exp(-dt * 11)); // glide between wheel clicks
    if (s.id !== 'hero') { pt.x = pose.x; pt.y = pose.y; } c.g.updateMatrixWorld(); c.step(dt, c.sp); pt.x = kx; pt.y = ky;
    if (!cur) cur = s; else { nxt = s; blend = ease(H * .85, H * .15, top); }
  }
  if (!cur) return; const ph = s => force && !s.c.sharp ? force : s.c.photo; setBg('a', ph(cur), cur.c.sharp); if (nxt) setBg('b', ph(nxt), nxt.c.sharp); bg.t.value = nxt ? blend : 0; bg.vg.value = mix(cur.c.sharp ? 0 : 1, nxt?.c.sharp ? 0 : 1, bg.t.value);
  const m = blend > .5 && nxt ? nxt : cur; bg.side.value = phone || m.c.sharp || ['hero', 'reel', 'vocal'].includes(m.id) ? 0 : m.el.classList.contains('right') ? 1 : -1; bg.time.value = calm || CH.hero?.loop != null ? 0 : time * 13; here(m);
  // shadows barely change from one frame to the next unless the page is moving
  if (moved || test || tick % (level > 1 ? 4 : 2) === 0) R.shadowMap.needsUpdate = true; tick++;
  R.clear(); R.render(bgScene, bgCam); R.render(scene, cam);
}
R.shadowMap.autoUpdate = false;
// mark the current place in the menu
const NAV = { reel: 'photos', lens: 'photos', frame: 'projects', forager: 'projects', golf: 'projects', chips: 'projects', care: 'projects', vocal: 'projects', pad: 'work', city: 'hello' }; let at = '';
const here = s => { if (s.id === at) return; at = s.id; document.querySelectorAll('header nav a').forEach(a => a.hash === '#' + NAV[at] ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')); };

// ---------- loop: full speed while anything is happening, half speed when the page is left alone ----------
let auto = true, awake = 0, late = 0, seen = 0, slow = 0, settle = 45, warm = false; const stir = () => { awake = performance.now(); };
const loop = n => {
  requestAnimationFrame(loop); if (!auto || document.hidden) { last = 0; return; }
  const gap = last ? n - last : 16; if (n - awake > 6000 && talk <= 0 && gap < 30) return; last = n;
  if (gap < 1000 && warm && n - awake < 6000) { if (settle > 0) settle--; else { late += gap > 21 ? 1 : 0; slow += gap; if (++seen === 45) { if (late > 18 && level < PIXELS.length - 1) { level = Math.min(PIXELS.length - 1, level + (slow > 45 * 45 ? 2 : 1)); setRes(); settle = 45; } late = seen = slow = 0; } } }
  frame(Math.min(.05, gap / 1000));
};

// ---------- moving around ----------
const jump = el => { const go = () => { document.documentElement.style.scrollBehavior = 'auto'; el.scrollIntoView(); document.documentElement.style.scrollBehavior = ''; }; stir(); if (calm || Math.abs(el.getBoundingClientRect().top) < innerHeight * 1.5) { el.scrollIntoView(); return; } document.body.classList.add('cut'); setTimeout(() => { go(); setTimeout(() => document.body.classList.remove('cut'), 90); }, 190); };
document.querySelectorAll('header a[href^="#"]').forEach(a => a.onclick = e => { e.preventDefault(); const el = document.querySelector(a.hash); jump(el); try { history.replaceState(null, '', a.hash === '#top' ? location.pathname + location.search : a.hash); } catch { /* framed */ } el.tabIndex = -1; el.focus({ preventScroll: true }); });

window.site = { CH, scene, R, manual() { auto = false; }, get level() { return level; }, get ready() { return warm; }, at(id, p, n = 40) { const s = secs.find(q => q.id === id); document.documentElement.style.scrollBehavior = 'auto'; scrollTo(0, s.top + p * Math.max(0, s.len - innerHeight)); if (s.c) s.c.sp = null; for (let i = 0; i < n; i++) frame(1 / 30, true); return [R.info.render.triangles, R.info.render.calls]; }, frame };
frame(.016); requestAnimationFrame(loop); document.body.classList.remove('cut');

// ---------- prepare the rest in the gaps, one section at a time, so arriving somewhere never stalls ----------
const idle = () => new Promise(r => 'requestIdleCallback' in window ? requestIdleCallback(r, { timeout: 500 }) : setTimeout(r, 60));
for (const n of names) { await idle(); R.initTexture(light[n]); }
for (const s of secs) {
  await idle(); while (performance.now() - awake < 160 && !s.c && auto) await new Promise(r => setTimeout(r, 90)); // not in the middle of a scroll
  const c = s.c || build(s), was = c.g.visible; c.g.traverse(o => { const m = o.material; if (m) for (const k of ['map', 'bumpMap', 'normalMap']) if (m[k]?.image) R.initTexture(m[k]); });
  c.g.visible = true; try { await R.compileAsync(c.g, cam, scene); } catch { /* compiles on first sight instead */ } c.g.visible = was;
}
warm = true;
}
