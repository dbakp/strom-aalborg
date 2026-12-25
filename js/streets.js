// The street network: what is the nearest street, and where does it lead. Pure logic, used by the free drive and the map.
export class Streets {
  constructor(J) {
    this.J = J; this.n = J.n; this.out = J.n.map(() => []); this.names = J.names || []; this.e = J.e.map(([a, b, k, w, ow, br, st, m, ni], i) => { const p = [...J.n[a], ...m, ...J.n[b]], q = Float32Array.from(p), c = q.length / 2, l = new Float32Array(c); for (let j = 1; j < c; j++) l[j] = l[j - 1] + Math.hypot(q[j * 2] - q[j * 2 - 2], q[j * 2 + 1] - q[j * 2 - 1]); const e = { i, a, b, k, w, ow, br, st, p: q, l, L: l[c - 1], c, nm: ni >= 0 ? this.names[ni] : '' }; if (k < 5) { this.out[a].push([e, 1]); this.out[b].push([e, -1]); } return e; });
    this.G = 24; this.g = new Map(); for (const e of this.e) if (e.k < 5) for (let j = 1; j < e.c; j++) { const x0 = e.p[j * 2 - 2], z0 = e.p[j * 2 - 1], x1 = e.p[j * 2], z1 = e.p[j * 2 + 1], n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 12)); let last = -1; for (let t = 0; t <= n; t++) { const k = this.key(x0 + (x1 - x0) * t / n, z0 + (z1 - z0) * t / n); if (k === last) continue; last = k; let a = this.g.get(k); if (!a) this.g.set(k, a = []); a.push(e.i, j); } }
    this.r = { e: null, j: 0, t: 0, d: 0, s: 0, dir: 1, x: 0, z: 0, hx: 0, hz: 0 };
  }
  close() { this.bad = new Set(); return 0; } // nothing is closed any more: data/solid.py keeps every street of the map open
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
// Floors above the land: bridges and the ramps up to them. Each is a line of points x, z, y and how far that is above the land, with half the width between its railings (w). Made by data/solid.py, kept in assets/streets.json (dk).
// Whoever asks says how high they are (ref): a car on the quay is under the bridge, a car on the bridge is on it. Without that, a ramp that is hardly above the land counts as the land, a bridge does not
export class Decks {
  constructor(L) { this.o = { y: 0, up: 0, e: 0, d: 0, p: null, hx: 0, hz: 0 }; this.L = (L || []).map(k => { const q = k.p, n = q.length / 4, w = k.w; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < q.length; i += 4) { x0 = Math.min(x0, q[i] - w); x1 = Math.max(x1, q[i] + w); z0 = Math.min(z0, q[i + 1] - w); z1 = Math.max(z1, q[i + 1] + w); } return { k, q: Float32Array.from(q), n, w, x0, x1, z0, z1, a: !!k.a, b: !!k.b }; }); }
  // the floor over or under this spot, the one you are furthest inside of; null: none. e: metres to its edge
  at(x, z) {
    let best = -.001; const o = this.o; for (let u = 0; u < this.L.length; u++) { const D = this.L[u]; if (x < D.x0 || x > D.x1 || z < D.z0 || z > D.z1) continue; const q = D.q; let bd = D.w * D.w, bi = -1, bt = 0; for (let i = 0, e = (D.n - 1) * 4; i < e; i += 4) { const dx = q[i + 4] - q[i], dz = q[i + 5] - q[i + 1], l = dx * dx + dz * dz || 1; let t = ((x - q[i]) * dx + (z - q[i + 1]) * dz) / l; if (t < 0) { if (!i && D.a) continue; t = 0; } else if (t > 1) { if (i + 4 === e && D.b) continue; t = 1; } const ex = q[i] + dx * t - x, ez = q[i + 1] + dz * t - z, d = ex * ex + ez * ez; if (d < bd) { bd = d; bi = i; bt = t; } }
      if (bi < 0) continue; const d = Math.sqrt(bd), e = D.w - d; if (e > best) { best = e; o.e = e; o.d = d; o.p = D; o.y = q[bi + 2] + (q[bi + 6] - q[bi + 2]) * bt; o.up = q[bi + 3] + (q[bi + 7] - q[bi + 3]) * bt; const dx = q[bi + 4] - q[bi], dz = q[bi + 5] - q[bi + 1], l = Math.hypot(dx, dz) || 1; o.hx = dx / l; o.hz = dz / l; } }
    return best >= 0 ? o : null;
  }
  // is somebody at height ref on it?
  on(k, ref) { return ref === undefined || ref === LOW ? k.up < 2.2 : ref > k.y - 1.3; }
  // room for a street below: the deck is about a metre thick
  over(x, z) { const k = this.at(x, z); return !!k && k.up > 4; }
}
export const UP = 99, LOW = -1e9; // ref for: on the bridge, wherever that is; on the land, or below the bridge
// how far to the nearest house or water, from the picture made by data/solid.py
export class Solid {
  constructor(u8, n = 2400, decks = null) { this.u = u8; this.n = n; this.m = u8.length / n | 0; this.D = decks; this.y = undefined; }
  // y: how high whoever asks is, or the height left in this.y by whoever moves right now. On a bridge the railing is the wall, below it the quay, the water and the piers
  at(x, z, y = this.y) { if (this.D) { const k = this.D.at(x, z); if (k && this.D.on(k, y)) return k.e; } const n = this.n, u = Math.max(0, Math.min(n - 1.01, (x + 2399) / 2)), v = Math.max(0, Math.min(this.m - 1.01, (z + 2047) / 2)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * n + i, U = this.u; return ((U[k] * (1 - a) + U[k + 1] * a) * (1 - b) + (U[k + n] * (1 - a) + U[k + n + 1] * a) * b - 128) / 10; }
  grad(x, z, o, y = this.y) { const e = 1.2; let gx = this.at(x + e, z, y) - this.at(x - e, z, y), gz = this.at(x, z + e, y) - this.at(x, z - e, y); const l = Math.hypot(gx, gz) || 1; o[0] = gx / l; o[1] = gz / l; return o; }
}
