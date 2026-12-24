// A track is a line through real streets: where it is, how it bends, how wide it is and where the walls stand.
const lerp = (a, b, t) => a + (b - a) * t, wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
// the same streets driven the other way
export const flip = t => { const R = a => a.slice().reverse(), n = t.x.length; return { ...t, x: R(t.x), n: R(t.n), y: R(t.y), hw: R(t.hw), l: R(t.r), r: R(t.l), sf: R(t.sf), zs: t.zs.map(z => n - 1 - z).reverse() }; };
export class Track {
  constructor(id, t, cfg, rev) {
    if (rev) t = flip(t); this.rev = !!rev; this.id = id; this.cfg = cfg; this.loop = t.loop; let n = t.x.length; const D = 2; let sh = 0; const K = [];
    for (let i = 0; i < n; i++) { const a = (i - 2 + n) % n, b = (i + 2) % n, h1 = Math.atan2(t.x[i] - t.x[a], t.n[i] - t.n[a]), h2 = Math.atan2(t.x[b] - t.x[i], t.n[b] - t.n[i]); K.push(Math.abs(wrapA(h2 - h1)) / 4); }
    if (t.loop) { let best = 1e9; for (let i = 0; i < n; i += 4) { let c = 0; for (let k = -34; k < 60; k++) c += Math.min(.06, K[(i + k + n) % n]) * (k > 0 && k < 40 ? 1.6 : 1); let w = 99; for (let k = -30; k < 20; k++) w = Math.min(w, t.hw[(i + k + n) % n]); c += Math.max(0, 7.5 - w) * .25; if (c < best) { best = c; sh = i; } } if (cfg.start != null) sh = cfg.start; }
    const R = a => a.map((_, i) => a[(i + sh) % n]); this.x = Float32Array.from(R(t.x)); this.z = Float32Array.from(R(t.n), v => -v); this.y = Float32Array.from(R(t.y)); this.hw = Float32Array.from(R(t.hw)); this.l = Float32Array.from(R(t.l)); this.r = Float32Array.from(R(t.r)); this.sf = R(t.sf); this.zs = t.zs.map(z => ((z - sh + n) % n) * D).sort((a, b) => a - b); this.n = n; this.ds = D; this.shift = sh;
    this.len = t.loop ? n * D : (n - 1) * D; this.start = t.loop ? 0 : 64; this.finish = t.loop ? this.len : this.len - 110; this.laps = cfg.laps;
    this.h = new Float32Array(n); this.k = new Float32Array(n); for (let i = 0; i < n; i++) { const a = this.i(i - 1), b = this.i(i + 1); this.h[i] = Math.atan2(this.x[b] - this.x[a], -(this.z[b] - this.z[a])); } // heading: 0 north, clockwise
    for (let i = 0; i < n; i++) this.k[i] = wrapA(this.h[this.i(i + 1)] - this.h[this.i(i - 1)]) / (2 * D); const k2 = this.k.slice(); for (let i = 0; i < n; i++) { let s = 0; for (let j = -2; j <= 2; j++) s += k2[this.i(i + j)]; this.k[i] = s / 5; }
    this.lim = [new Float32Array(n), new Float32Array(n)]; for (let i = 0; i < n; i++) { this.lim[0][i] = Math.min(this.l[i] - .3, this.hw[i] + .55); this.lim[1][i] = Math.min(this.r[i] - .3, this.hw[i] + .55); }
    // inside of tight corners: the edge must not fold over itself
    for (let i = 0; i < n; i++) { const k = this.k[i], m = Math.abs(k) > .02 ? .86 / Math.abs(k) : 99; const c = k > 0 ? 1 : 0; this.lim[c][i] = Math.min(this.lim[c][i], m); if (c) this.r[i] = Math.min(this.r[i], m); else this.l[i] = Math.min(this.l[i], m); }
    this.line();
  }
  i(i) { return this.loop ? (i % this.n + this.n) % this.n : i < 0 ? 0 : i >= this.n ? this.n - 1 : i; }
  at(a, s) { const f = s / this.ds, i = Math.floor(f), t = f - i; return lerp(a[this.i(i)], a[this.i(i + 1)], t); }
  pos(s, d = 0, o = {}) { const f = s / this.ds, i = Math.floor(f), t = f - i, a = this.i(i - 1), b = this.i(i), c = this.i(i + 1), e = this.i(i + 2), t2 = t * t, t3 = t2 * t, w0 = -.5 * t3 + t2 - .5 * t, w1 = 1.5 * t3 - 2.5 * t2 + 1, w2 = -1.5 * t3 + 2 * t2 + .5 * t, w3 = .5 * t3 - .5 * t2; const h = this.head(s); o.x = this.x[a] * w0 + this.x[b] * w1 + this.x[c] * w2 + this.x[e] * w3 + Math.cos(h) * d; o.z = this.z[a] * w0 + this.z[b] * w1 + this.z[c] * w2 + this.z[e] * w3 + Math.sin(h) * d; o.y = this.y[a] * w0 + this.y[b] * w1 + this.y[c] * w2 + this.y[e] * w3; o.h = h; return o; } // right of heading h is (cos h, sin h)
  head(s) { const f = s / this.ds, i = Math.floor(f), t = f - i, a = this.h[this.i(i)], b = this.h[this.i(i + 1)]; return a + wrapA(b - a) * t; }
  slope(s) { return (this.at(this.y, s + 2) - this.at(this.y, s - 2)) / 4; }
  // nearest place on the line, searched near a hint so crossing streets do not confuse it
  near(x, z, hint, o = {}, span = 14) { let bi = 0, bd = 1e12; if (hint == null) { for (let i = 0; i < this.n; i++) { const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2; if (d < bd) { bd = d; bi = i; } } } else { const c = Math.round(hint / this.ds); for (let j = -span; j <= span; j++) { const i = this.i(c + j), d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2 + Math.abs(j) * .02; if (d < bd) { bd = d; bi = i; } } }
    const h = this.h[bi], fx = Math.sin(h), fz = -Math.cos(h), dx = x - this.x[bi], dz = z - this.z[bi]; let e = dx * fx + dz * fz, d = dx * Math.cos(h) + dz * Math.sin(h); const k = this.k[bi]; e = e / Math.max(.3, 1 - d * k); e = Math.max(-1.5, Math.min(1.5, e)); let s = bi * this.ds + e; if (this.loop) s = (s + this.len) % this.len; o.s = s; const p = this.pos(s, 0, this._p ??= {}); o.h = p.h; o.d = (x - p.x) * Math.cos(p.h) + (z - p.z) * Math.sin(p.h); o.y = p.y; return o; }
  line() { // smooth racing line, then how fast it can be driven
    const n = this.n, d = this.rl = new Float32Array(n), m = 1.45, X = new Float32Array(n), Z = new Float32Array(n), C = Float32Array.from(this.h, Math.cos), S = Float32Array.from(this.h, Math.sin); const put = i => { X[i] = this.x[i] + C[i] * d[i]; Z[i] = this.z[i] + S[i] * d[i]; }; for (let i = 0; i < n; i++) put(i);
    for (const st of [16, 8, 4, 2, 1]) for (let it = 0; it < (st > 2 ? 90 : 160); it++) for (let i = 0; i < n; i++) { const a = this.i(i - st), b = this.i(i + st), mx = (X[a] + X[b]) / 2 - this.x[i], mz = (Z[a] + Z[b]) / 2 - this.z[i], w = (mx * C[i] + mz * S[i]); const t = Math.max(-(this.lim[0][i] - m), Math.min(this.lim[1][i] - m, w)); d[i] += (t - d[i]) * .5; put(i); }
    this.rk = new Float32Array(n); for (let i = 0; i < n; i++) { const a = this.i(i - 3), b = this.i(i + 3); const h1 = Math.atan2(X[i] - X[a], -(Z[i] - Z[a])), h2 = Math.atan2(X[b] - X[i], -(Z[b] - Z[i])), l = (Math.hypot(X[i] - X[a], Z[i] - Z[a]) + Math.hypot(X[b] - X[i], Z[b] - Z[i])) / 2; this.rk[i] = l > .5 ? wrapA(h2 - h1) / l : 0; }
  }
  profile(alat, brake, vmax) { const n = this.n, v = new Float32Array(n); for (let i = 0; i < n; i++) v[i] = Math.min(vmax, Math.sqrt(alat / Math.max(1e-4, Math.abs(this.rk[i])))); for (let r = 0; r < 2; r++) for (let i = n - 1; i >= 0; i--) { const j = this.i(i + 1); if (j === i) continue; v[i] = Math.min(v[i], Math.sqrt(v[j] * v[j] + 2 * brake * this.ds)); } return v; }
}
// distance that counts less straight ahead: things are ready well before you reach them, and dropped soon after
export const egg = (dx, dz, c) => { if (c.fx === undefined) return dx * dx + dz * dz; const a = dx * c.fx + dz * c.fz, b = dx * c.fz - dz * c.fx, k = a > 0 ? a / 2.5 : a * 1.5; return k * k + b * b; };
export { wrapA, lerp };
