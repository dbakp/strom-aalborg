// The street network: what is the nearest street, and where does it lead. Pure logic, used by the free drive and the map.
export class Streets {
  constructor(J) {
    this.J = J; this.n = J.n; this.out = J.n.map(() => []); this.names = J.names || []; this.e = J.e.map(([a, b, k, w, ow, br, st, m, ni], i) => { const p = [...J.n[a], ...m, ...J.n[b]], q = Float32Array.from(p), c = q.length / 2, l = new Float32Array(c); for (let j = 1; j < c; j++) l[j] = l[j - 1] + Math.hypot(q[j * 2] - q[j * 2 - 2], q[j * 2 + 1] - q[j * 2 - 1]); const e = { i, a, b, k, w, ow, br, st, p: q, l, L: l[c - 1], c, nm: ni >= 0 ? this.names[ni] : '' }; if (k < 5) { this.out[a].push([e, 1]); this.out[b].push([e, -1]); } return e; });
    this.G = 24; this.g = new Map(); for (const e of this.e) if (e.k < 5) for (let j = 1; j < e.c; j++) { const x0 = e.p[j * 2 - 2], z0 = e.p[j * 2 - 1], x1 = e.p[j * 2], z1 = e.p[j * 2 + 1], n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 12)); let last = -1; for (let t = 0; t <= n; t++) { const k = this.key(x0 + (x1 - x0) * t / n, z0 + (z1 - z0) * t / n); if (k === last) continue; last = k; let a = this.g.get(k); if (!a) this.g.set(k, a = []); a.push(e.i, j); } }
    this.r = { e: null, j: 0, t: 0, d: 0, s: 0, dir: 1, x: 0, z: 0, hx: 0, hz: 0 };
  }
  // streets that run through a house on the map (passages, new buildings) are closed
  close(W) { const o = {}; let n = 0; const bad = new Set(); for (const e of this.e) { if (e.k > 4) continue; for (let s = 0; s <= e.L; s += 2) { this.at(e, s, o); if (W.at(o.x, o.z) < (e.k === 4 ? .75 : 1.25)) { bad.add(e.i); n++; break; } } } for (let i = 0; i < this.out.length; i++) this.out[i] = this.out[i].filter(([e]) => !bad.has(e.i)); for (const [k, a] of this.g) { const b = []; for (let i = 0; i < a.length; i += 2) if (!bad.has(a[i])) b.push(a[i], a[i + 1]); this.g.set(k, b); } this.bad = bad; return n; }
  name(x, z, max = 30) { const o = this.rn ??= {}, r = this.near(x, z, 0, 0, max + 14, o); return r && r.e.nm || ''; }
  key(x, z) { return (Math.floor(x / this.G) + 2048) * 4096 + Math.floor(z / this.G) + 2048; }
  // nearest drivable street, preferring one that runs the way you are heading (hx,hz)
  near(x, z, hx, hz, max = 22, o = this.r) {
    let best = max, f = false; const cx = Math.floor(x / this.G), cz = Math.floor(z / this.G); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const L = this.g.get((cx + a + 2048) * 4096 + cz + b + 2048); if (!L) continue; for (let q = 0; q < L.length; q += 2) { const e = this.e[L[q]], j = L[q + 1], x0 = e.p[j * 2 - 2], z0 = e.p[j * 2 - 1], dx = e.p[j * 2] - x0, dz = e.p[j * 2 + 1] - z0, l = Math.hypot(dx, dz) || 1, t = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / (l * l))), px = x0 + dx * t, pz = z0 + dz * t, d = Math.hypot(x - px, z - pz), al = (dx * hx + dz * hz) / l; const c = d + (1 - Math.abs(al)) * 14 + (e.k === 3 ? 2.5 : 0) + (e.ow && al < 0 ? 2 : 0); if (c < best) { best = c; f = true; o.e = e; o.j = j; o.t = t; o.s = e.l[j - 1] + l * t; o.dir = al < 0 ? -1 : 1; o.x = px; o.z = pz; o.hx = dx / l * o.dir; o.hz = dz / l * o.dir; o.d = (x - px) * -o.hz + (z - pz) * o.hx; } } } return f ? o : null;
  }
  at(e, s, o) { s = Math.max(0, Math.min(e.L, s)); let j = 1; while (j < e.c - 1 && e.l[j] < s) j++; const l = e.l[j] - e.l[j - 1] || 1, t = (s - e.l[j - 1]) / l, x0 = e.p[j * 2 - 2], z0 = e.p[j * 2 - 1], x1 = e.p[j * 2], z1 = e.p[j * 2 + 1]; o.x = x0 + (x1 - x0) * t; o.z = z0 + (z1 - z0) * t; const h = Math.hypot(x1 - x0, z1 - z0) || 1; o.hx = (x1 - x0) / h; o.hz = (z1 - z0) / h; return o; }
  // a point `look` metres on from r, going as straight as the streets allow, and in the right hand lane
  ahead(r, look, o, lane = 1) {
    let e = r.e, dir = r.dir, s = r.s, left = look, n = 0; for (; n < 8; n++) { const room = dir > 0 ? e.L - s : s; if (left <= room) { s += dir * left; break; } left -= room; const nd = dir > 0 ? e.b : e.a; this.at(e, dir > 0 ? e.L : 0, o); const hx = o.hx * dir, hz = o.hz * dir; let bv = -.75, be = null, bd = 1; for (const [f, d] of this.out[nd]) { if (f === e) continue; this.at(f, d > 0 ? Math.min(8, f.L * .5) : Math.max(f.L - 8, f.L * .5), o); const v = (o.hx * hx + o.hz * hz) * d - (f.k === 3 && e.k !== 3 ? .55 : f.k === 4 && e.k !== 4 ? .7 : Math.abs(f.k - e.k) * .05) - (f.L < 14 && this.out[d > 0 ? f.b : f.a].length < 2 ? .8 : 0) - (f.ow && d < 0 ? .5 : 0); if (v > bv) { bv = v; be = f; bd = d; } } if (!be) { s = dir > 0 ? e.L : 0; this.at(e, s, o); o.x += hx * left; o.z += hz * left; o.hx = hx; o.hz = hz; o.end = true; return o; } e = be; dir = bd; s = dir > 0 ? 0 : e.L; }
    this.at(e, s, o); o.hx *= dir; o.hz *= dir; const off = lane * (e.ow || e.k > 2 ? 0 : Math.min(2.6, e.w * .24)); o.x += -o.hz * off; o.z += o.hx * off; o.end = false; o.e = e; return o;
  }
}
// how far to the nearest house or water, from the picture made by data/solid.py
export class Solid {
  constructor(u8, n = 1536) { this.u = u8; this.n = n; }
  at(x, z) { const n = this.n, u = Math.max(0, Math.min(n - 1.01, (x + 1649) / 2)), v = Math.max(0, Math.min(n - 1.01, (z + 1121) / 2)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * n + i, U = this.u; return ((U[k] * (1 - a) + U[k + 1] * a) * (1 - b) + (U[k + n] * (1 - a) + U[k + n + 1] * a) * b - 128) / 10; }
  grad(x, z, o) { const e = 1.2; let gx = this.at(x + e, z) - this.at(x - e, z), gz = this.at(x, z + e) - this.at(x, z - e); const l = Math.hypot(gx, gz) || 1; o[0] = gx / l; o[1] = gz / l; return o; }
}
