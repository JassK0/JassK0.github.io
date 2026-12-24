// Every object on the site, built from measurements and code. No downloaded models.
import * as T from './three.module.min.js';
import { RoundedBoxGeometry } from './RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from './BufferGeometryUtils.js';

export const ORANGE = 0xff4a08, FONT = '"Familjen Grotesk",Arial,sans-serif';
const { PI, cos, sin } = Math;
export const mix = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const ease = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;

export const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; };
export const tex = (w, h, draw, srgb = true) => { const t = new T.CanvasTexture(canvas(w, h, draw)); if (srgb) t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };
// fine surface noise, used as bump and roughness so nothing looks like clean plastic
const grain = (n, lo, hi, blot = 0) => { const t = tex(n, n, (g, w) => { const d = g.createImageData(w, w); for (let i = 0; i < w * w; i++) { const v = mix(lo, hi, rnd()); d.data.set([v, v, v, 255], i * 4); } g.putImageData(d, 0, 0); for (let i = 0; i < blot; i++) { const v = mix(lo, hi, rnd()) | 0; g.fillStyle = `rgba(${v},${v},${v},.5)`; g.beginPath(); g.arc(rnd() * w, rnd() * w, 1 + rnd() * 3.2, 0, 7); g.fill(); } }, false); t.wrapS = t.wrapT = T.RepeatWrapping; return t; };
const fine = grain(256, 90, 165), leather = grain(256, 100, 150, 5200), felt = grain(512, 40, 215);
const rep = (t, x, y = x) => { const c = t.clone(); c.repeat.set(x, y); c.needsUpdate = true; return c; };

const std = o => new T.MeshPhysicalMaterial(o);
export const M = {
  steel: () => std({ color: 0xd4d6d8, metalness: 1, roughness: .2 }),
  alu: () => std({ color: 0xb9bcc0, metalness: 1, roughness: .34, bumpMap: rep(fine, 3), bumpScale: .15 }),
  brass: () => std({ color: 0xd9a441, metalness: 1, roughness: .24 }),
  paint: () => std({ color: 0x17181a, roughness: .5, metalness: .25, bumpMap: rep(fine, 3), bumpScale: .5, clearcoat: .25, clearcoatRoughness: .5 }),
  leather: () => std({ color: 0x141416, roughness: .72, bumpMap: rep(leather, 2.4), bumpScale: 2.4 }),
  rubber: () => std({ color: 0x121213, roughness: .62 }),
  gloss: () => std({ color: 0x050506, roughness: .08, clearcoat: 1 }),
  // only the reflections of a sheet of glass, added over what is behind it
  glass: (irid = 1) => std({ color: 0, roughness: .02, metalness: 0, clearcoat: 1, iridescence: irid, iridescenceIOR: 1.9, iridescenceThicknessRange: [250, 250], blending: T.AdditiveBlending, transparent: true, depthWrite: false }),
  strand: () => std({ color: ORANGE, roughness: .3, clearcoat: .55, clearcoatRoughness: .22, sheen: .4, sheenColor: 0xff9a5a }),
};
const mesh = (g, m, p, x = 0, y = 0, z = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p?.add(o); return o; };
const rbox = (w, h, d, r, m, p, x, y, z, s = 5) => mesh(new RoundedBoxGeometry(w, h, d, s, r), m, p, x, y, z);
const lathe = (pts, m, p, n = 72) => mesh(new T.LatheGeometry(pts.map(a => new T.Vector2(...a)), n), m, p);
// a knurled ring or dial: n teeth, with bevelled edges
const knurl = (r, h, n, depth, m, p, hole = 0, bev = .02) => { const s = new T.Shape(), k = n * 4; for (let i = 0; i <= k; i++) { const a = i / k * 2 * PI, q = r - (i % 4 > 1 ? depth : 0); s[i ? 'lineTo' : 'moveTo'](cos(a) * q, sin(a) * q); } if (hole) { const c = new T.Path(); c.absarc(0, 0, hole, 0, 2 * PI, true); s.holes.push(c); } const g = new T.ExtrudeGeometry(s, { depth: h - bev * 2, bevelSize: bev, bevelThickness: bev, bevelSegments: 2, curveSegments: 48 }); g.translate(0, 0, bev - h / 2); return mesh(g, m, p); };
const plate = (w, h, r, d, bev, m, p) => { const s = new T.Shape(), x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(-x - r, y); s.quadraticCurveTo(-x, y, -x, y + r); s.lineTo(-x, -y - r); s.quadraticCurveTo(-x, -y, -x - r, -y); s.lineTo(x + r, -y); s.quadraticCurveTo(x, -y, x, -y - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); const g = new T.ExtrudeGeometry(s, { depth: d, bevelSize: bev, bevelThickness: bev, bevelSegments: 3, curveSegments: 10 }); return mesh(g, m, p); };
// join parts that never move and share a material into one mesh, so the graphics card gets a handful of objects rather than fifty
export function bake(root) {
  root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), by = new Map();
  const walk = o => { for (const c of o.children) { if (c.userData.live) continue; if (c.isMesh && !c.isInstancedMesh && !c.material.isShaderMaterial) { const k = c.material.uuid + c.castShadow; by.has(k) ? by.get(k).push(c) : by.set(k, [c]); } walk(c); } }; walk(root);
  for (const l of by.values()) { if (l.length < 2) continue; const gs = l.map(m => { const g = m.geometry.clone().applyMatrix4(inv.clone().multiply(m.matrixWorld)); for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a); g.clearGroups(); if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]); return g; }), j = new T.Mesh(mergeGeometries(gs), l[0].material); j.castShadow = l[0].castShadow; j.receiveShadow = true; l.forEach(m => { m.removeFromParent(); m.geometry.dispose(); }); root.add(j); }
  return root;
}
const decal = (w, h, t, p, x, y, z, o = {}) => { const d = mesh(new T.PlaneGeometry(w, h), std({ map: t, transparent: true, roughness: .5, polygonOffset: true, polygonOffsetFactor: -2, ...o }), p, x, y, z); d.castShadow = false; return d; };

// ---------- printed plastic: real layer lines, and a height it has been printed up to ----------
export function printed(color, { layer = .03, rough = .4 } = {}) {
  const u = { uTop: { value: 99 }, uF: { value: 2 * PI / layer } };
  const m = std({ color, roughness: rough, clearcoat: .22, clearcoatRoughness: .38, side: T.DoubleSide });
  m.userData.u = u;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;varying vec3 vUpV;varying vec3 vNo;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=position;vNo=normal;vUpV=normalize(normalMatrix*vec3(0.,1.,0.));');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;varying vec3 vUpV;varying vec3 vNo;uniform float uTop,uF;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        if(vO.y>uTop)discard;
        float ph=vO.y*uF,fd=1.-smoothstep(1.2,3.6,fwidth(ph)),flatT=smoothstep(.75,.98,abs(vNo.y));
        float groove=.5+.5*cos(ph);
        diffuseColor.rgb*=1.-.34*fd*(1.-flatT)*pow(1.-groove,3.);
        diffuseColor.rgb*=mix(1.,1.35,smoothstep(.09,.0,uTop-vO.y));
        if(!gl_FrontFacing)diffuseColor.rgb*=.5;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal=normalize(normal+vUpV*sin(ph)*.42*fd*(1.-flatT));
        float ph2=(vO.x+vO.z)*uF*.7,fd2=1.-smoothstep(1.2,3.6,fwidth(ph2));
        normal=normalize(normal+normalize(cross(vUpV,vec3(.3,.1,1.)))*sin(ph2)*.16*fd2*flatT);`)
      .replace('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal=normal;');
  };
  return m;
}
const printedShadow = (o, m) => { const d = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }); d.onBeforeCompile = s => { s.uniforms.uTop = m.userData.u.uTop; s.vertexShader = 'varying float vY;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvY=position.y;'); s.fragmentShader = 'varying float vY;uniform float uTop;\n' + s.fragmentShader.replace('#include <clipping_planes_fragment>', 'if(vY>uTop)discard;'); }; o.customDepthMaterial = d; return o; };

// ---------- the camera ----------
export function camera(photo) {
  const g = new T.Group(), P = M.paint(), L = M.leather(), S = M.steel(), A = M.alu(), R = M.rubber(), K = M.gloss(), BR = M.brass();
  rbox(4.5, 2.36, .98, .17, P, g, 0, 0, 0, 7);
  rbox(4.52, 1.62, 1, .1, L, g, 0, -.12, 0, 4);
  rbox(4.42, .05, 1.03, .02, S, g, 0, .73, 0); rbox(4.42, .04, 1.03, .018, S, g, 0, -.95, 0);
  const grip = rbox(.86, 2.2, .92, .28, L, g, -1.86, -.04, .42, 8); grip.scale.z = 1.05;
  rbox(.62, .035, .5, .015, S, g, -1.84, .98, .58);
  // top plate: hot shoe, two dials, shutter
  rbox(.94, .06, .86, .02, P, g, .28, 1.2, -.02); for (const x of [-.36, .36]) { rbox(.1, .15, .74, .018, S, g, .28 + x, 1.28, -.02); rbox(.2, .035, .74, .012, S, g, .28 + x * .84, 1.35, -.02); }
  for (let i = -1; i < 2; i++) mesh(new T.CylinderGeometry(.045, .045, .02, 14), BR, g, .28 + i * .16, 1.235, .02);
  const dial = (r, h, x, z, face) => { const d = knurl(r, h, 44, .022, A, g); d.rotation.x = -PI / 2; d.position.set(x, 1.18 + h / 2, z); const f = decal(r * 1.72, r * 1.72, face, g, x, 1.18 + h + .004, z); f.rotation.x = -PI / 2; return d; };
  dial(.38, .26, -.78, -.12, tex(256, 256, (c, w) => { c.translate(w / 2, w / 2); c.fillStyle = '#e9e9e6'; c.font = `700 34px ${FONT}`; c.textAlign = 'center'; ['M', 'A', 'S', 'P', '1', '2', 'SCN', 'AUTO'].forEach((t, i) => { c.save(); c.rotate(i * PI / 4); if (i === 7) c.fillStyle = '#7fd06a'; c.fillText(t, 0, -84); c.restore(); }); }));
  dial(.3, .2, -1.52, -.2, tex(16, 16, () => { }));
  mesh(new T.CylinderGeometry(.27, .3, .1, 40), A, g, -1.84, 1.2, .5); mesh(new T.CylinderGeometry(.165, .165, .1, 32), S, g, -1.84, 1.29, .5);
  for (const x of [-2.32, 2.32]) { const r = mesh(new T.TorusGeometry(.13, .03, 10, 30), S, g, x, .82, 0); r.rotation.y = PI / 2; }
  // front details
  mesh(new T.SphereGeometry(.085, 20, 14), new T.MeshPhysicalMaterial({ color: 0xff7a2a, emissive: 0x551500, roughness: .12, clearcoat: 1 }), g, -1.12, .52, .47); const btn = mesh(new T.CylinderGeometry(.16, .16, .1, 32), A, g, -.86, -.5, .52); btn.rotation.x = PI / 2;
  decal(.72, .2, tex(288, 80, c => { c.fillStyle = '#dededa'; c.font = `700 62px ${FONT}`; c.fillText('jass k0', 8, 58); }), g, 1.78, .94, .492, { metalness: .5, roughness: .3 });
  // lens: local +z is forward
  const lens = new T.Group(); lens.userData.live = true; lens.position.set(.42, -.1, .5); g.add(lens);
  const turn = o => { o.rotation.x = PI / 2; return o; };
  turn(lathe([[1.13, 0], [1.13, .1], [1.08, .14], [.98, .14]], S, lens, 96));
  turn(lathe([[1, .1], [1.02, .14], [1.02, .42], [.99, .45], [.97, .45], [.97, .5], [.99, .52]], P, lens, 96));
  const ring = knurl(1.035, .46, 76, .03, R, lens, .9); ring.position.z = .76;
  turn(lathe([[.99, .99], [1.01, 1.02], [1.01, 1.3], [.985, 1.34], [.93, 1.35], [.9, 1.33], [.88, 1.2]], P, lens, 96)); turn(lathe([[1.013, 1.08], [1.018, 1.085], [1.018, 1.105], [1.013, 1.11]], new T.MeshPhysicalMaterial({ color: ORANGE, roughness: .35 }), lens, 96));
  // stepped barrel you see looking in
  turn(lathe([[.88, 1.33], [.86, 1.16], [.8, 1.15], [.79, 1.04], [.73, 1.03], [.72, .9], [.64, .89], [.63, .74], [.56, .73], [.55, .5], [.52, .3]], std({ color: 0x0b0b0c, roughness: .55, side: T.DoubleSide }), lens, 80));
  { const n = 520, t = tex(1024, 1024, (c, w) => { c.translate(w / 2, w / 2); c.fillStyle = '#dcdcd8'; c.font = `600 33px ${FONT}`; const s = '16-50 mm   1:3.5-5.6   ø40.5'; let a = -.92; for (const ch of s) { c.save(); c.rotate(a); c.fillText(ch, 0, -n * .872); c.restore(); a += (c.measureText(ch).width + 3) / (n * .9); } }); const f = mesh(new T.RingGeometry(.77, .9, 90), std({ map: t, transparent: true, roughness: .5 }), lens, 0, 0, 1.18); const p = f.geometry.attributes.position, u = f.geometry.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, .5 + p.getX(i) / 2.04, .5 + p.getY(i) / 2.04); }
  const dome = (r, z, depth, irid) => { const R0 = (r * r + depth * depth) / (2 * depth), a = Math.asin(r / R0), s = mesh(new T.SphereGeometry(R0, 48, 24, 0, 2 * PI, 0, a), M.glass(irid), lens, 0, 0, z - (R0 - depth)); s.rotation.x = PI / 2; s.castShadow = false; return s; };
  const glass = [dome(.78, 1.1, .16, 1), dome(.62, .86, .1, 1), dome(.5, .62, .07, .8)];
  // the iris: seven blades drawn in a shader; what shows through the gap is the photograph, in screen space
  const iris = { uOpen: { value: .3 }, uPhoto: { value: photo }, uRes: { value: new T.Vector2(1, 1) }, uImg: { value: 1.5 }, uGlow: { value: 1 } };
  mesh(new T.CircleGeometry(.56, 64), new T.ShaderMaterial({ uniforms: iris, vertexShader: 'varying vec2 p;void main(){p=position.xy/.56;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 p;uniform float uOpen,uImg,uGlow;uniform sampler2D uPhoto;uniform vec2 uRes;
    void main(){float s=6.2831853/7.,tw=uOpen*1.3,best=-9.,id=0.;
      for(int i=0;i<7;i++){float a=float(i)*s+tw;float d=dot(p,vec2(cos(a),sin(a)))+.10*dot(p,p);if(d>best){best=d;id=float(i);}}
      float a=id*s+tw;vec2 n=vec2(cos(a),sin(a));float along=dot(p,vec2(-n.y,n.x));
      if(best<uOpen){vec2 uv=gl_FragCoord.xy/uRes;float r=uRes.x/uRes.y;vec2 k=r>uImg?vec2(1.,uImg/r):vec2(r/uImg,1.);gl_FragColor=vec4(texture2D(uPhoto,(uv-.5)*k+.5).rgb*uGlow,1.);return;}
      float sh=.055+.05*sin(a*1.+1.)+.05*smoothstep(-.8,.6,along);sh*=.65+.5*smoothstep(uOpen,uOpen+.05,best);sh+=.12*smoothstep(uOpen+.022,uOpen,best);
      gl_FragColor=vec4(vec3(sh)*vec3(1.,.98,1.05),1.);}` }), lens, 0, 0, .46).castShadow = false;
  // back: screen, finder, controls. +z is front, so these face -z
  const back = new T.Group(); back.rotation.y = PI; back.position.z = -.5; g.add(back);
  rbox(2.86, 1.98, .1, .05, P, back, -.62, -.12, .03); rbox(2.74, 1.86, .04, .03, K, back, -.62, -.12, .085);
  const screen = mesh(new T.PlaneGeometry(2.52, 1.68), new T.MeshBasicMaterial({ color: 0x111111 }), back, -.62, -.12, .107); screen.castShadow = false; const cover = mesh(new T.PlaneGeometry(2.72, 1.84), M.glass(0), back, -.62, -.12, .113); cover.castShadow = false;
  rbox(1.02, .5, .3, .14, R, back, -1.62, 1.04, .02, 6); rbox(.62, .3, .05, .06, K, back, -1.62, 1.04, .17);
  const wh = knurl(.4, .1, 40, .02, A, back, .22); wh.position.set(1.5, -.34, .05); mesh(new T.CylinderGeometry(.19, .19, .1, 32), P, back, 1.5, -.34, .06).rotation.x = PI / 2;
  for (const [x, y] of [[1.2, .34], [1.82, .34], [1.2, -.96], [1.82, -.96]]) mesh(new T.CylinderGeometry(.095, .1, .07, 26), P, back, x, y, .035).rotation.x = PI / 2;
  const thumb = rbox(.5, .9, .22, .1, L, back, 1.86, .74 - .32, -.03); thumb.scale.set(.5, .5, 1);
  screen.userData.live = true; bake(lens); bake(g); return { g, lens, iris, screen, glass };
}

// ---------- golf ball: 336 dimples spread evenly, carved into an object-space normal map ----------
let ballMats;
export function golfBall(r = 1) {
  if (!ballMats) {
    const w = 1024, h = 512, N = 336, nx = new Float32Array(w * h * 3), px = new Uint8Array(w * h * 4), gold = PI * (3 - Math.sqrt(5)), R = .098;
    const dir = (i, j) => { const phi = i / w * 2 * PI, th = j / h * PI; return [-cos(phi) * sin(th), cos(th), sin(phi) * sin(th)]; };
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) nx.set(dir(i + .5, j + .5), (j * w + i) * 3);
    for (let k = 0; k < N; k++) {
      const y = 1 - 2 * (k + .5) / N, q = Math.sqrt(1 - y * y), c = [cos(k * gold) * q, y, sin(k * gold) * q], th = Math.acos(y), ph = (Math.atan2(c[2], -c[0]) + 2 * PI) % (2 * PI), jr = Math.ceil(R / PI * h) + 1, ir = Math.min(w / 2, Math.ceil(R / Math.max(.06, q) / (2 * PI) * w) + 2);
      for (let j = Math.max(0, Math.floor(th / PI * h) - jr); j < Math.min(h, th / PI * h + jr); j++) for (let ii = -ir; ii < ir; ii++) { const i = ((Math.floor(ph / 2 / PI * w) + ii) % w + w) % w, d = dir(i + .5, j + .5), e = [d[0] - c[0], d[1] - c[1], d[2] - c[2]], l = Math.hypot(...e) / R; if (l < 1) { const s = 5.2 * l * (1 - ease(.8, 1, l)) * .075 / R * .09 / .075, o = (j * w + i) * 3; nx[o] = d[0] - e[0] * s * 1.0 / l * l; nx[o + 1] = d[1] - e[1] * s; nx[o + 2] = d[2] - e[2] * s; } }
    }
    for (let k = 0; k < w * h; k++) { const a = nx[k * 3], b = nx[k * 3 + 1], c = nx[k * 3 + 2], l = Math.hypot(a, b, c), o = ((h - 1 - Math.floor(k / w)) * w + k % w) * 4; px[o] = (a / l * .5 + .5) * 255; px[o + 1] = (b / l * .5 + .5) * 255; px[o + 2] = (c / l * .5 + .5) * 255; px[o + 3] = 255; }
    const nm = new T.DataTexture(px, w, h); nm.magFilter = T.LinearFilter; nm.minFilter = T.LinearMipmapLinearFilter; nm.generateMipmaps = true; nm.wrapS = T.RepeatWrapping; nm.anisotropy = 8; nm.needsUpdate = true;
    const map = tex(2048, 1024, (c, W, H) => { c.fillStyle = '#f6f5f0'; c.fillRect(0, 0, W, H); c.fillStyle = '#16181c'; c.textAlign = 'center'; for (const x of [.25, .75]) { c.font = `700 92px ${FONT}`; c.fillText('jass', W * x, H * .5 + 10); c.fillStyle = '#ff4f12'; c.fillRect(W * x - 210, H * .5 + 44, 420, 12); c.fillStyle = '#16181c'; } });
    ballMats = { nm, map };
  }
  return mesh(new T.SphereGeometry(r, 72, 48), std({ map: ballMats.map, normalMap: ballMats.nm, normalMapType: T.ObjectSpaceNormalMap, roughness: .34, clearcoat: .7, clearcoatRoughness: .16 }));
}

// ---------- the rabbit print, with genes ----------
export async function rabbitData(url) { const b = await (await fetch(url)).arrayBuffer(), [n, f] = new Uint32Array(b, 0, 2), p = Float32Array.from(new Int16Array(b, 8, n * 3), v => v / 32767 * 2.5), o = 8 + n * 6 + (n % 2) * 2; return { p, i: new Uint16Array(b.slice(o, o + f * 6)) }; }
export function rabbit(data, color = ORANGE) { // pass the small mesh where it is only a charm
  const geo = new T.BufferGeometry(), m = printed(color, { layer: .034 }), p = data.p.slice(); geo.setAttribute('position', new T.BufferAttribute(p, 3)); geo.setIndex(new T.BufferAttribute(data.i, 1));
  const o = printedShadow(mesh(geo, m), m); o.userData.top = 2.3;
  o.userData.genes = (ears, build) => { // ears 0.45..1.5, build 0.8..1.25
    const s = data.p; let top = 0; for (let i = 0; i < s.length; i += 3) { let x = s[i], y = s[i + 1], z = s[i + 2]; const e = clamp((y - 1.36) / .12), body = 1 - ease(.75, 1.25, y); if (e > 0) { const k = 1 + (ears - 1) * e; z += (y - 1.36) * (k - 1) * -.22; y = 1.36 + (y - 1.36) * k; } const b = 1 + (build - 1) * body; p[i] = x * b; p[i + 1] = y; p[i + 2] = z * (1 + (build - 1) * body * .6); if (y > top) top = y; }
    geo.attributes.position.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere(); o.userData.top = top;
  }; o.userData.genes(1, 1); return o;
}

// ---------- casino chip ----------
export const CHIP = { r: .62, h: .115 };
export function chipParts(body = '#8e1230', edge = '#f4ead6') {
  const { r, h } = CHIP, b = .016, half = [[0, h / 2], [r - b, h / 2], [r, h / 2 - b]], pts = [...half, ...half.map(([x, y]) => [x, -y]).reverse()].reverse();
  const g = new T.LatheGeometry(pts.map(p => new T.Vector2(...p)), 36), p = g.attributes.position, u = g.attributes.uv; // planar for the faces, wrapped for the rim
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); const rim = Math.abs(p.getY(i)) < h / 2 - b * .5, k = rim ? .97 : 1; u.setXY(i, .5 + x / r * .49 * k, .5 - z / r * .49 * k); }
  const map = tex(512, 512, (c, w) => { c.translate(w / 2, w / 2); c.fillStyle = body; c.beginPath(); c.arc(0, 0, w, 0, 7); c.fill(); c.fillStyle = edge; for (let i = 0; i < 8; i++) { c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, w * .7, i * PI / 4 - .13, i * PI / 4 + .13); c.fill(); } c.fillStyle = body; c.beginPath(); c.arc(0, 0, w * .372, 0, 7); c.fill(); c.strokeStyle = edge; c.lineWidth = 5; c.setLineDash([17, 11]); c.beginPath(); c.arc(0, 0, w * .35, 0, 7); c.stroke(); c.setLineDash([]); c.fillStyle = '#f7f1e3'; c.beginPath(); c.arc(0, 0, w * .3, 0, 7); c.fill(); c.fillStyle = body; c.font = `700 142px ${FONT}`; c.textAlign = 'center'; c.fillText('25', 0, 40); c.font = `700 32px ${FONT}`; c.fillText('jass', 0, 88); });
  return [g, std({ map, roughness: .46, bumpMap: rep(fine, 2), bumpScale: .35, clearcoat: .15, clearcoatRoughness: .5 })];
}
export const chip = () => { const o = mesh(...chipParts()); o.rotation.x = PI / 2; const g = new T.Group(); g.add(o); return g; };
export function feltTable(w, d) { const g = new T.Group(); rbox(w, .5, d, .24, std({ color: 0x3a1c10, roughness: .32, clearcoat: .8, clearcoatRoughness: .15 }), g, 0, -.27, 0, 6); const f = mesh(new T.PlaneGeometry(w - .5, d - .5), std({ color: 0x08372a, roughness: 1, bumpMap: rep(felt, 7, 3.5), bumpScale: 3, sheen: 1, sheenColor: 0x3f9a78, sheenRoughness: .6 }), g, 0, -.012, 0); f.rotation.x = -PI / 2; return g; }

// ---------- keycaps and the macropad ----------
let capGeo; function capGeometry() {
  if (capGeo) return capGeo;
  let g = new T.BoxGeometry(1, .62, 1, 20, 12, 20); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g); const p = g.attributes.position, r = .13;
  for (let i = 0; i < p.count; i++) { const near = (v, s) => { v /= s; return v * (1.5 - .5 * v * v) * s; }; let v = [near(p.getX(i), .5), near(p.getY(i), .31), near(p.getZ(i), .5)]; const c = [clamp(v[0], r - .5, .5 - r), clamp(v[1], r - .31, .31 - r), clamp(v[2], r - .5, .5 - r)], l = Math.hypot(v[0] - c[0], v[1] - c[1], v[2] - c[2]); if (l > 0) v = v.map((a, k) => c[k] + (a - c[k]) / l * r); let [x, y, z] = v; const t = (y + .31) / .62, k = 1 - .2 * t; x *= k; z = z * k - .02 * t; if (y > .2) y -= .055 * (1 - clamp(x * x * 6.2)) * clamp((y - .2) / .1); p.setXYZ(i, x, y, z); }
  g.computeVertexNormals(); return capGeo = g;
}
export function keycap(label, color = '#efe8d8', ink = '#1b1c1f') {
  const g = capGeometry(), o = new T.Group(); mesh(g, std({ color, roughness: .52, bumpMap: rep(fine, 2), bumpScale: .5 }), o);
  const s = new T.PlaneGeometry(.66, .66, 16, 16); s.rotateX(-PI / 2); const q = s.attributes.position; for (let i = 0; i < q.count; i++) { const x = q.getX(i); q.setY(i, .316 - .055 * (1 - clamp(x * x * 6.2))); }
  const d = mesh(s, std({ transparent: true, roughness: .5, map: tex(256, 256, c => { c.fillStyle = ink; c.textAlign = 'center'; const f = label.length > 2 ? 86 : 118; c.font = `700 ${f}px ${FONT}`; c.fillText(label, 128, 128 + f * .33); }) }), o, 0, 0, -.02); d.castShadow = false; return o;
}
export function macropad(labels) {
  const g = new T.Group(), body = printed(0x23272b, { layer: .036, rough: .55 });
  const tray = plate(5.1, 3.05, .34, .5, .06, body, g); tray.geometry.rotateX(-PI / 2); tray.position.y = -.62; tray.material = body;
  const S = M.steel(), GL = M.gloss(), RB = M.rubber(); for (const x of [-2.28, 2.28]) for (const z of [-1.25, 1.25]) { mesh(new T.CylinderGeometry(.095, .095, .05, 24), S, g, x, -.03, z); const hx = mesh(new T.CylinderGeometry(.045, .045, .02, 6), GL, g, x, -.003, z); hx.castShadow = false; }
  const keys = labels.map(([t, c, i], k) => { const o = keycap(t, c, i); o.position.set(-1.71 + k * 1.14, .3, .62); o.userData.live = true; g.add(o); const well = rbox(1.06, .1, 1.06, .05, GL, g, -1.71 + k * 1.14, -.045, .62); well.receiveShadow = true; return o; });
  const bez = rbox(3.1, .16, .98, .06, GL, g, -.68, 0, -.66); bez.castShadow = false;
  const cv = canvas(768, 224, () => { }), t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
  const oled = mesh(new T.PlaneGeometry(2.84, .83), new T.MeshBasicMaterial({ map: t }), g, -.68, .083, -.66); oled.rotation.x = -PI / 2; oled.castShadow = false;
  const knob = new T.Group(); knob.position.set(1.72, .02, -.66); knob.userData.live = true; g.add(knob); const kn = knurl(.46, .56, 60, .022, M.alu(), knob, 0, .035); kn.rotation.x = -PI / 2; kn.position.y = .3; rbox(.045, .02, .24, .008, new T.MeshPhysicalMaterial({ color: ORANGE, roughness: .4 }), knob, 0, .585, -.27);
  const cable = mesh(new T.TubeGeometry(new T.CatmullRomCurve3([[0, -.35, -1.5], [0, -.35, -1.9], [.3, -.3, -2.8], [1.4, 0, -4.5]].map(a => new T.Vector3(...a))), 40, .1, 12), RB, g); cable.castShadow = false; rbox(.42, .26, .5, .06, RB, g, 0, -.35, -1.72);
  const write = (a, b) => { const c = cv.getContext('2d'); c.fillStyle = '#020303'; c.fillRect(0, 0, 768, 224); c.fillStyle = '#ffd9b8'; let f = 92; do c.font = `700 ${f}px ${FONT}`; while (c.measureText(a).width > 710 && (f -= 4)); c.fillText(a, 28, 104); c.font = `500 46px ${FONT}`; c.fillStyle = '#ff9a5a'; c.fillText(b, 28, 176); t.needsUpdate = true; };
  bake(g); return { g, keys, knob, write };
}

// ---------- paper notes and pins ----------
export function note(lines, mark) {
  const w = 700, h = 520, draw = k => (c) => { c.fillStyle = '#f5f0e4'; c.fillRect(0, 0, w, h); for (let i = 0; i < 1600; i++) { c.fillStyle = `rgba(90,70,40,${rnd() * .05})`; c.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 5, 1); } c.strokeStyle = '#9fb4c8'; c.lineWidth = 1.5; for (let y = 172; y < h - 30; y += 62) { c.beginPath(); c.moveTo(44, y); c.lineTo(w - 44, y); c.stroke(); } c.fillStyle = '#33424f'; c.font = `700 36px ${FONT}`; c.fillText(lines[0], 46, 88); c.font = `600 45px ${FONT}`; lines.slice(1).forEach((t, i) => { const y = 160 + i * 62, m = mark && t.includes(mark); if (m) { const x0 = 46 + c.measureText(t.slice(0, t.indexOf(mark))).width; c.fillStyle = `rgba(255,120,40,.55)`; c.fillRect(x0 - 8, y - 42, (c.measureText(mark).width + 16) * k, 54); } c.fillStyle = '#1c2a3a'; c.fillText(t, 46, y); }); };
  const cv = canvas(w, h, draw(0)), t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
  const g = new T.PlaneGeometry(3.5, 2.6, 24, 18), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) / 1.75, y = p.getY(i) / 1.3; p.setZ(i, .16 * ease(.2, 1, -y) ** 2 * (1 + x * .5) + .05 * x * x); } g.computeVertexNormals();
  const o = mesh(g, std({ map: t, roughness: .92, side: T.DoubleSide, sheen: .2 })); let last = 0; o.userData.mark = k => { k = Math.round(k * 24) / 24; if (k !== last) { last = k; seed = 11; draw(k)(cv.getContext('2d')); t.needsUpdate = true; } }; return o;
}
export function pin() { const g = new T.Group(), s = lathe([[0, .46], [.12, .46], [.15, .43], [.15, .39], [.085, .34], [.07, .16], [.16, .1], [.165, .06], [.12, .03], [0, .03]], M.steel(), g, 40); s.rotation.x = PI / 2; return g; }

// ---------- Toronto, as a print ----------
export function skyline() {
  const parts = [], add = (g, x = 0, y = 0, z = 0) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); g.translate(x, y, z); parts.push(g); }, B = (w, h, d, x, z, y = 0) => add(new T.BoxGeometry(w, h, d), x, y + h / 2, z);
  B(8.6, .14, 3.5, 0, 0);
  const tower = (w, h, d, x, z, kind) => {
    const y = .14; if (kind === 0) { B(w, h, d, x, z, y); for (let i = 0; i < 5; i++) { const q = -w / 2 + (i + .5) * w / 5; B(w / 11, h * .97, d + .05, x + q, z, y); B(w + .05, h * .97, d / 11, x, z - d / 2 + (i + .5) * d / 5, y); } B(w * .5, .12, d * .5, x, z, y + h); }
    if (kind === 1) { B(w, h * .62, d, x, z, y); B(w * .76, h * .28, d * .76, x, z, y + h * .62); B(w * .48, h * .1, d * .48, x, z, y + h * .9); for (let i = 0; i < 4; i++) { const q = -w / 2 + (i + .5) * w / 4; B(w / 9, h * .6, d + .045, x + q, z, y); } B(.03, .3, .03, x, z, y + h); }
    if (kind === 2) { B(w * .9, h, d * .9, x, z, y); for (let k = 0; k < h / .15; k++) B(w, .055, d, x, z, y + .04 + k * .15); }
    if (kind === 3) { const s = new T.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h * .84); s.lineTo(-w / 2, h); s.closePath(); const e = new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); e.translate(0, 0, -d / 2); add(e, x, y, z); for (let i = 0; i < 6; i++) B(w * .97, .03, d + .04, x, z, y + .2 + i * h * .13); }
    if (kind === 4) add(new T.CylinderGeometry(w / 2, w / 2, h, 10), x, y + h / 2, z);
  };
  const put = [[-3.75, .3, .5, 1.1, 2], [-3.1, -.55, .6, 1.9, 0], [-3.05, .7, .55, .8, 2], [-2.4, .15, .5, 1.45, 3], [-2.35, -1, .55, 2.35, 1], [-.35, -.95, .6, 2.15, 2], [.25, .1, .56, 2.7, 0], [.3, 1.05, .6, .95, 2], [.95, -.75, .62, 3.15, 1], [1.05, .55, .52, 1.75, 3], [1.75, -.15, .6, 2.55, 2], [1.75, .95, .5, 1.2, 4], [2.4, -.95, .58, 2.05, 0], [2.5, .45, .55, 1.6, 1], [3.15, -.2, .55, 1.95, 3], [3.25, .85, .6, .85, 2], [3.8, -.8, .5, 1.25, 4], [-1.6, -.95, .5, 1.7, 0], [3.85, .3, .42, 1, 2]];
  put.forEach(([x, z, w, h, k]) => tower(w, h, w * (.85 + rnd() * .3), x, z, k));
  add(new T.LatheGeometry([[.36, 0], [.2, .5], [.13, 1.6], [.105, 2.75], [.115, 2.78], [.27, 2.92], [.31, 2.98], [.31, 3.06], [.26, 3.12], [.24, 3.2], [.1, 3.28], [.085, 3.6], [.1, 3.63], [.1, 3.68], [.045, 3.72], [.03, 4.2], [0, 4.45]].map(a => new T.Vector2(...a)), 28), -1.45, .14, .35);
  add(new T.CylinderGeometry(.62, .64, .32, 36), -1.5 + 1.2 - .45, .3, 1.02); const dome = new T.SphereGeometry(.6, 36, 14, 0, 2 * PI, 0, PI / 2); dome.scale(1, .52, 1); add(dome, -.75, .46, 1.02); for (let i = 0; i < 3; i++) add(new T.TorusGeometry(.6 - i * .13, .014, 6, 40).rotateX(PI / 2), -.75, .47 + i * .1, 1.02);
  const geo = mergeGeometries(parts); geo.computeVertexNormals(); const m = printed(ORANGE, { layer: .042 }); const o = printedShadow(mesh(geo, m), m); o.userData.top = 4.62; return o;
}
export function printer() {
  const g = new T.Group(); const bed = tex(512, 512, (c, w) => { c.fillStyle = '#7d5a22'; c.fillRect(0, 0, w, w); for (let i = 0; i < 15000; i++) { c.fillStyle = ['#a57c34', '#5c4016', '#c79c4c', '#6e4e1d'][i % 4]; c.fillRect(rnd() * w, rnd() * w, 1.6, 1.6); } }); bed.wrapS = bed.wrapT = T.RepeatWrapping; bed.repeat.set(2, 1);
  const sheet = plate(9.6, 4.5, .22, .05, .015, std({ map: bed, metalness: .45, roughness: .55, bumpMap: rep(leather, 1), bumpScale: .7 }), g); const uv = sheet.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 5, uv.getY(i) / 5); sheet.rotation.x = -PI / 2; sheet.position.y = -.08; const base = rbox(9.7, .28, 4.6, .08, M.paint(), g, 0, -.26, 0); base.receiveShadow = true;
  const nozzle = new T.Group(); nozzle.userData.live = true; g.add(nozzle); const br = M.brass(), AL = M.alu(), ST = M.steel(); lathe([[0, 0], [.045, 0], [.06, .02], [.17, .16], [.2, .17]], br, nozzle, 40); const hex = mesh(new T.CylinderGeometry(.21, .21, .17, 6), br, nozzle, 0, .25, 0); hex.castShadow = true;
  rbox(.86, .5, .62, .05, AL, nozzle, .1, .6, 0); rbox(.88, .1, .64, .04, new T.MeshPhysicalMaterial({ color: 0x2b4fd8, roughness: .6 }), nozzle, .1, .4, 0); mesh(new T.CylinderGeometry(.075, .075, .3, 20), ST, nozzle, 0, .98, 0); for (let i = 0; i < 6; i++) mesh(new T.CylinderGeometry(.34, .34, .045, 36), AL, nozzle, 0, 1.12 + i * .11, 0); mesh(new T.CylinderGeometry(.13, .13, .7, 24), AL, nozzle, 0, 1.4, 0); mesh(new T.CylinderGeometry(.16, .16, .16, 6), ST, nozzle, 0, 1.82, 0);
  bake(nozzle); return { g, nozzle };
}

// ---------- steel links to hang things from ----------
export function links(n, r = .13) { const g = new T.Group(), S = M.steel(); for (let i = 0; i < n; i++) { const t = new T.TorusGeometry(r, r * .22, 12, 36); t.scale(.72, 1, 1); const o = mesh(t, S, g, 0, -r * (1 + i * 1.56), 0); if (i % 2) o.rotation.y = PI / 2; } bake(g); g.userData.len = r * (2 + (n - 1) * 1.56); return g; }
