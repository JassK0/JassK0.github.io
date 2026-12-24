// The filament. Its buffers are allocated once and rewritten in place, so it can move every frame without stutter.
import * as T from './three.module.min.js';
const MAX = 4096, dx = new Float64Array(MAX), dy = new Float64Array(MAX), dz = new Float64Array(MAX), dl = new Float64Array(MAX);
let dn = 0; const push = (x, y, z) => { if (dn < MAX) { dx[dn] = x; dy[dn] = y; dz[dn] = z; dn++; } };
const COS = {}, circle = n => COS[n] ??= Array.from({ length: n + 1 }, (_, j) => [Math.cos(j / n * 2 * Math.PI), Math.sin(j / n * 2 * Math.PI)]);

export class Strand {
  constructor(group, material, r, n = 200, sides = 12) {
    this.r = r; this.n = n; this.k = sides; const v = (n + 1) * (sides + 1), g = new T.BufferGeometry(), ix = new Uint16Array(n * sides * 6);
    this.p = new Float32Array(v * 3); this.nrm = new Float32Array(v * 3); this.c = new Float64Array((n + 1) * 3); this.s = new Float64Array((n + 1) * 3);
    for (let i = 0, q = 0; i < n; i++) for (let j = 0; j < sides; j++) { const a = i * (sides + 1) + j, b = a + sides + 1; ix.set([a, a + 1, b, b, a + 1, b + 1], q); q += 6; }
    this.pa = new T.BufferAttribute(this.p, 3).setUsage(T.DynamicDrawUsage); this.na = new T.BufferAttribute(this.nrm, 3).setUsage(T.DynamicDrawUsage);
    g.setAttribute('position', this.pa); g.setAttribute('normal', this.na); g.setIndex(new T.BufferAttribute(ix, 1));
    this.m = new T.Mesh(g, material); this.m.frustumCulled = false; this.m.castShadow = this.m.receiveShadow = true; this.m.userData.strand = sides; group.add(this.m);
  }
  // start / end: thickness at the ends, so it meets the neighbouring section's strand exactly
  // through points, as a centripetal Catmull-Rom (no overshoot, no cusps)
  set(P, relax = 5) {
    dn = 0; const m = P.length, at = i => i < 0 ? { x: 2 * P[0].x - P[1].x, y: 2 * P[0].y - P[1].y, z: 2 * P[0].z - P[1].z } : i >= m ? { x: 2 * P[m - 1].x - P[m - 2].x, y: 2 * P[m - 1].y - P[m - 2].y, z: 2 * P[m - 1].z - P[m - 2].z } : P[i], D = Math.min(20, Math.floor((MAX - 2) / m));
    const gap = (a, b) => Math.max(1e-4, Math.sqrt(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)));
    for (let i = 0; i < m - 1; i++) {
      const a = at(i - 1), b = P[i], c = P[i + 1], d = at(i + 2), t1 = gap(a, b), t2 = gap(b, c), t3 = gap(c, d), T1 = [0, 0, 0], T2 = [0, 0, 0];
      ['x', 'y', 'z'].forEach((q, w) => { T1[w] = ((b[q] - a[q]) / t1 - (c[q] - a[q]) / (t1 + t2) + (c[q] - b[q]) / t2) * t2; T2[w] = ((c[q] - b[q]) / t2 - (d[q] - b[q]) / (t2 + t3) + (d[q] - c[q]) / t3) * t2; });
      for (let k = 0; k < D; k++) { const t = k / D, u = t * t, w = u * t, h0 = 2 * w - 3 * u + 1, h1 = w - 2 * u + t, h2 = -2 * w + 3 * u, h3 = w - u; push(h0 * b.x + h1 * T1[0] + h2 * c.x + h3 * T2[0], h0 * b.y + h1 * T1[1] + h2 * c.y + h3 * T2[1], h0 * b.z + h1 * T1[2] + h2 * c.z + h3 * T2[2]); }
    }
    const e = P[m - 1]; push(e.x, e.y, e.z); this.build(relax);
  }
  // from A to B, leaving and arriving straight down: always one clean S, however close the ends get
  feed(A, B) { dn = 0; const h = Math.max(.12, Math.abs(A.y - B.y) * .5); for (let i = 0; i <= 80; i++) { const t = i / 80, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t; push(a * A.x + b * A.x + c * B.x + d * B.x, a * A.y + b * (A.y - h) + c * (B.y + h) + d * B.y, a * A.z + b * A.z + c * B.z + d * B.z); } this.build(0); }
  build(relax) {
    const { n, k, c, s, p, nrm, r } = this; let L = 0; dl[0] = 0; for (let i = 1; i < dn; i++) dl[i] = L += Math.hypot(dx[i] - dx[i - 1], dy[i] - dy[i - 1], dz[i] - dz[i - 1]);
    for (let i = 0, q = 0; i <= n; i++) { const d = i / n * L; while (q < dn - 2 && dl[q + 1] < d) q++; const t = (d - dl[q]) / (dl[q + 1] - dl[q] || 1); c[i * 3] = dx[q] + (dx[q + 1] - dx[q]) * t; c[i * 3 + 1] = dy[q] + (dy[q + 1] - dy[q]) * t; c[i * 3 + 2] = dz[q] + (dz[q + 1] - dz[q]) * t; }
    // ease out any bend tighter than the strand is thick, which is what made it pinch
    for (let z = 0; z < relax; z++) { s.set(c); for (let i = 3; i < n * 3; i++) c[i] = s[i] * .5 + (s[i - 3] + s[i + 3]) * .25; }
    const ring = circle(k), e0 = this.start ?? r, e1 = this.end ?? r, sm = v => v <= 0 ? 0 : v >= 1 ? 1 : v * v * (3 - 2 * v); let ux = 0, uy = 0, uz = 1;
    for (let i = 0, o = 0; i <= n; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(n, i + 1) * 3; let tx = c[b] - c[a], ty = c[b + 1] - c[a + 1], tz = c[b + 2] - c[a + 2], l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
      // carry the frame along the strand so it never flips
      let d = ux * tx + uy * ty + uz * tz; ux -= d * tx; uy -= d * ty; uz -= d * tz; l = Math.hypot(ux, uy, uz); if (l < 1e-4) { ux = ty; uy = -tx; uz = 0; l = Math.hypot(ux, uy) || 1; } ux /= l; uy /= l; uz /= l;
      const wx = ty * uz - tz * uy, wy = tz * ux - tx * uz, wz = tx * uy - ty * ux, q = i / n, R = r + (e0 - r) * sm(1 - q / .12) + (e1 - r) * sm((q - .84) / .13), x = c[i * 3], y = c[i * 3 + 1], z = c[i * 3 + 2];
      for (let j = 0; j <= k; j++, o += 3) { const C = ring[j][0], S = ring[j][1], nx = ux * C + wx * S, ny = uy * C + wy * S, nz = uz * C + wz * S; nrm[o] = nx; nrm[o + 1] = ny; nrm[o + 2] = nz; p[o] = x + nx * R; p[o + 1] = y + ny * R; p[o + 2] = z + nz * R; }
    }
    this.pa.needsUpdate = this.na.needsUpdate = true;
  }
}
