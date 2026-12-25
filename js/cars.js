// STROM cars: five original electric cars, built entirely in code.
// Method: every body is an implicit surface (smooth blends of side, top, nose, tail and glasshouse fields).
// A structured grid is projected onto it, then cut along exact 2D shapes (arches, glass, lamps, shut lines).
// Every vertex normal is the gradient of the field, so reflections stay clean however the mesh is cut.
import * as THREE from '../lib/three.module.min.js';

/* ------------------------------------------------------------------ maths */
const { sin, cos, abs, min, max, sqrt, hypot, PI, atan2, floor } = Math;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const s5 = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (t * 6 - 15) + 10);
const smax = (a, b, k) => { const h = k - abs(a - b); return h > 0 ? max(a, b) + h * h * h / (6 * k * k) : max(a, b); };
const smin = (a, b, k) => -smax(-a, -b, k);
const rng = seed => { let s = (seed * 2654435761 + 1013904223) >>> 0; return () => { s = s + 0x6D2B79F5 >>> 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };

// natural cubic spline (C2, so highlights flow through the knots)
function spl(pts) {
  if (typeof pts === 'number') return () => pts;
  const n = pts.length, X = pts.map(p => p[0]), Y = pts.map(p => p[1]);
  const M = new Float64Array(n), u = new Float64Array(n);
  for (let i = 1; i < n - 1; i++) {
    const s = (X[i] - X[i - 1]) / (X[i + 1] - X[i - 1]), p = s * M[i - 1] + 2;
    M[i] = (s - 1) / p;
    u[i] = (6 * ((Y[i + 1] - Y[i]) / (X[i + 1] - X[i]) - (Y[i] - Y[i - 1]) / (X[i] - X[i - 1])) / (X[i + 1] - X[i - 1]) - s * u[i - 1]) / p;
  }
  M[n - 1] = 0;
  for (let i = n - 2; i >= 0; i--) M[i] = M[i] * M[i + 1] + u[i];
  M[0] = 0;
  const s0 = (Y[1] - Y[0]) / (X[1] - X[0]) - (X[1] - X[0]) * M[1] / 6;
  const h1 = X[n - 1] - X[n - 2], s1 = (Y[n - 1] - Y[n - 2]) / h1 + h1 * M[n - 2] / 6;
  const K = new Float64Array(n * 4); for (let i = 0; i < n - 1; i++) { const h = X[i + 1] - X[i]; K[i * 4] = Y[i]; K[i * 4 + 1] = (Y[i + 1] - Y[i]) / h - h * (2 * M[i] + M[i + 1]) / 6; K[i * 4 + 2] = M[i] / 2; K[i * 4 + 3] = (M[i + 1] - M[i]) / (6 * h); }
  return x => {
    if (x <= X[0]) return Y[0] + (x - X[0]) * s0;
    if (x >= X[n - 1]) return Y[n - 1] + (x - X[n - 1]) * s1;
    let i = 0; while (x > X[i + 1]) i++;
    const u = x - X[i], k = i * 4; return K[k] + u * (K[k + 1] + u * (K[k + 2] + u * K[k + 3]));
  };
}

// signed distance to a polygon whose corners are filleted; points are [a, b, radius]
function poly(pts, r0 = 0.02) {
  const q = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], r = p[2] ?? r0;
    let ax = a[0] - p[0], ay = a[1] - p[1], bx = b[0] - p[0], by = b[1] - p[1];
    const la = hypot(ax, ay), lb = hypot(bx, by); ax /= la; ay /= la; bx /= lb; by /= lb;
    const half = Math.acos(clamp(ax * bx + ay * by, -1, 1)) / 2;
    const d = min(r / Math.tan(half), la * .48, lb * .48);
    if (r < 1e-4 || half > 1.55) { q.push([p[0], p[1]]); continue; }
    const P0 = [p[0] + ax * d, p[1] + ay * d], P1 = [p[0] + bx * d, p[1] + by * d];
    const seg = max(3, Math.ceil((PI - 2 * half) / .22));
    const w = Math.sin(half); // rational quadratic = true arc
    for (let k = 0; k <= seg; k++) {
      const t = k / seg, u = 1 - t, W = u * u + 2 * u * t * w + t * t;
      q.push([(u * u * P0[0] + 2 * u * t * w * p[0] + t * t * P1[0]) / W, (u * u * P0[1] + 2 * u * t * w * p[1] + t * t * P1[1]) / W]);
    }
  }
  const src = pts, m = q.length, A = new Float64Array(m * 2); q.forEach((v, i) => { A[i * 2] = v[0]; A[i * 2 + 1] = v[1]; });
  let bx0 = 1e9, bx1 = -1e9, by0 = 1e9, by1 = -1e9; for (const v of q) { bx0 = min(bx0, v[0]); bx1 = max(bx1, v[0]); by0 = min(by0, v[1]); by1 = max(by1, v[1]); }
  const fn = (x, y) => {
    const ox = max(bx0 - x, x - bx1, 0), oy = max(by0 - y, y - by1, 0); if (ox > .15 || oy > .15) return hypot(ox, oy); // far outside: the box is enough
    let d = 1e9, s = 1;
    for (let i = 0, j = m - 1; i < m; j = i++) {
      const ix = A[i * 2], iy = A[i * 2 + 1], ex = A[j * 2] - ix, ey = A[j * 2 + 1] - iy, wx = x - ix, wy = y - iy;
      const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey + 1e-12), 0, 1), bx = wx - ex * t, by = wy - ey * t;
      d = min(d, bx * bx + by * by);
      const c1 = y >= iy, c2 = y < A[j * 2 + 1], c3 = ex * wy > ey * wx;
      if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
    }
    return s * sqrt(d);
  };
  fn.pts = src; return fn;
}
// stroke of a polyline with half width w (mitred polygon, sharp lightning corners)
function stroke(pts, w) {
  const L = [], R = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = pts[max(0, i - 1)], b = pts[min(n - 1, i + 1)];
    let d1 = [p[0] - a[0], p[1] - a[1]], d2 = [b[0] - p[0], b[1] - p[1]];
    if (i === 0) d1 = d2; if (i === n - 1) d2 = d1;
    const l1 = hypot(...d1), l2 = hypot(...d2), n1 = [-d1[1] / l1, d1[0] / l1], n2 = [-d2[1] / l2, d2[0] / l2];
    let mx = n1[0] + n2[0], my = n1[1] + n2[1]; const ml = hypot(mx, my); mx /= ml; my /= ml;
    const k = (p[2] ?? w) / max(.5, mx * n1[0] + my * n1[1]);
    L.push([p[0] + mx * k, p[1] + my * k, 0]); R.unshift([p[0] - mx * k, p[1] - my * k, 0]);
  }
  const fn = poly(L.concat(R), 0); fn.line = pts; return fn;
}

/* ------------------------------------------------------------------ the body field */
// last evaluated components (shared, no allocation)
const C = { x: 0, y: 0, z: 0, bs: 0, bt: 0, bf: 0, br: 0, B: 0, hs: 0, hr: 0, hw: 0, hb: 0, H: 0, F: 0, ys: 0, k: 0, kc: 0 };

function makeField(d) {
  const L = d.l, zf = -d.wb / 2 - d.fo, zr = zf + L, za = [-d.wb / 2, d.wb / 2], R = d.R;
  const plan = spl(d.plan), sh = spl(d.sh), top = spl(d.top), nose = spl(d.nose), tail = spl(d.tail), kc = spl(d.kc), kt = spl(d.kt);
  const crown = spl(d.crown), gw = spl(d.gw), roof = spl(d.roof), ku = spl(d.ku ?? .03), under = spl(d.under), ridge = spl(d.ridge ?? 0), sc0 = spl(d.scallop ?? 0), scCap = Array.isArray(d.scallop) ? .78 * max(...d.scallop.map(p => p[1])) : 0, sc = scCap > 0 ? z => scCap * Math.tanh(sc0(z) / scCap) : sc0; // the hollow in the side keeps one depth along the doors, so its highlight runs straight instead of closing into rings
  const up = d.up ?? .5, lo = d.lo ?? .06, upc = d.upc ?? .6, Ra = R + d.gapA, fw = d.flareW, [fa0, fa1] = d.flare, scy = d.scy ?? .47, sch = d.sch ?? .15;
  const loc = d.loc ?? .14, lo2 = lo - loc * .36; const [bw2, bw4] = d.bowF, [br2, br4] = d.bowR, kf = d.kf, kr = d.kr, rx = d.ridgeX ?? .6, rw = d.ridgeW ?? .13;
  const plane = (p, q) => { const dz = q[0] - p[0], dy = q[1] - p[1], l = hypot(dz, dy); return [p[0], p[1], -dy / l, dz / l, dz / l, dy / l, l]; };
  const W1 = plane(d.ws[0], d.ws[1]), W2 = plane(d.rw[1], d.rw[0]);
  const wsb = d.wsBow ?? .16, rwb = d.rwBow ?? .12, wsu = d.wsBulge ?? .03, rwu = d.rwBulge ?? .02;
  const tum = d.tum, tc = d.tumc ?? .25, gy = d.gy, rc = d.rcrown ?? .1, ka = d.ka ?? .1, kc2 = d.kcp ?? .09, krf = d.krf ?? .12, kws = d.kws ?? .25, krw = d.krw ?? .12;
  const pr = d.plateR; // plate recess in the tail: [y, halfHeight, halfWidth, depth]
  const by = d.arcY ?? R + .012;
  const arch = (y, z, i) => hypot(z - za[i], (y - by) * (y > by ? d.archS ?? 1 : 1));
  const own = {}; let lz = NaN, ly = NaN, zP, zS, zC, zK, zT, zc, zR, zk, zU, zG, zr0, zu, yN, yT;
  // the feature curves as tables of cubics (exact to rounding between knots): the field is asked half a million times per car
  const table = (fs, a, b, n) => { const T = new Float64Array(n * fs.length * 4), h = (b - a) / n; fs.forEach((fn, q) => { let v3 = fn(a); for (let i = 0; i < n; i++) { const x = a + i * h, v0 = v3, v1 = fn(x + h / 3), v2 = fn(x + h * 2 / 3), k = (i * fs.length + q) * 4; v3 = fn(x + h); T[k] = v0; T[k + 1] = (-11 * v0 + 18 * v1 - 9 * v2 + 2 * v3) / 2; T[k + 2] = (18 * v0 - 45 * v1 + 36 * v2 - 9 * v3) / 2; T[k + 3] = (-9 * v0 + 27 * v1 - 27 * v2 + 9 * v3) / 2; } }); return T; };
  const NZ = 768, za0 = zf - 1.25, zh = NZ / (L + 2.5), TZ = table([plan, sh, sc, kc, top, crown, ridge, kt, under, gw, roof, ku], za0, zr + 1.25, NZ), NY = 384, ya0 = -.6, yh = NY / 3.2, TY = table([nose, tail], ya0, ya0 + 3.2, NY), scT = d.scTilt ?? 0, aS = d.archS ?? 1;
  function ev(x, y, z) {
    if (x < 0) x = -x;
    if (x === C.x && y === C.y && z === C.z && C.own === own) return C.F;
    if (z !== lz) { lz = z; const u = (z - za0) * zh, i = u | 0;
      if (u >= 0 && i < NZ) { const t = u - i, T = TZ; let k = i * 48; zP = T[k] + t * (T[k + 1] + t * (T[k + 2] + t * T[k + 3])); k += 4; zS = T[k] + t * (T[k + 1] + t * (T[k + 2] + t * T[k + 3])); k += 4; zC = T[k] + t * (T[k + 1] + t * (T[k + 2] + t * T[k + 3])); k += 4; zK = T[k] + t * (T[k + 1] + t * (T[k + 2] + t * T[k + 3])); k += 4; zT = T[k] + t * (T[k + 1] + t * (T[k + 2] + t * T[k + 3])); k += 4; zc = T[k] + t * (T[k + 1] + t * (T[k + 2] + t * T[k + 3])); k += 4; zR = T[k] + t * (T[k + 1] + t * (T[k + 2] + t * T[k + 3])); k += 4; zk = T[k] + t * (T[k + 1] + t * (T[k + 2] + t * T[k + 3])); k += 4; zU = T[k] + t * (T[k + 1] + t * (T[k + 2] + t * T[k + 3])); k += 4; zG = T[k] + t * (T[k + 1] + t * (T[k + 2] + t * T[k + 3])); k += 4; zr0 = T[k] + t * (T[k + 1] + t * (T[k + 2] + t * T[k + 3])); k += 4; zu = T[k] + t * (T[k + 1] + t * (T[k + 2] + t * T[k + 3])); }
      else { zP = plan(z); zS = sh(z); zC = sc(z); zK = kc(z); zT = top(z); zc = crown(z); zR = ridge(z); zk = kt(z); zU = under(z); zG = gw(z); zr0 = roof(z); zu = ku(z); } }
    if (y !== ly) { ly = y; const u = (y - ya0) * yh, i = u | 0; if (u >= 0 && i < NY) { const t = u - i, T = TY, k = i * 8; yN = T[k] + t * (T[k + 1] + t * (T[k + 2] + t * T[k + 3])); yT = T[k + 4] + t * (T[k + 5] + t * (T[k + 6] + t * T[k + 7])); } else { yN = nose(y); yT = tail(y); } }
    const ys = zS, W = zP, dy = y - ys;
    let fl = 0;
    { const ay = (y - by) * (y > by ? aS : 1), al = Ra + fw; let az = z - za[0]; if (az < al && -az < al) { const r = sqrt(az * az + ay * ay); if (r < al) fl += fa0 * (1 - s5((r - Ra) / fw)); } az = z - za[1]; if (az < al && -az < al) { const r = sqrt(az * az + ay * ay); if (r < al) fl += fa1 * (1 - s5((r - Ra) / fw)); } }
    let scal = 0; if (zC !== 0) { const sy = (y - scy - z * scT) / sch; scal = zC * Math.exp(-sy * sy); }
    const lower = x - W - fl + scal - lo2 * dy + loc * dy * dy; // the side below the shoulder is crowned, never flat: reflections run along it
    const upper = x - W - fl * .75 + up * dy + upc * dy * abs(dy);
    const bs = smax(lower, upper, zK) / 1.08;
    const x2 = x * x, rq = (x - rx) / rw;
    const bt = (y - zT + zc * x2 - (zR !== 0 ? zR * Math.exp(-rq * rq) : 0)) / 1.04;
    const bf = (zf + yN + bw2 * x2 + bw4 * x2 * x2 - z) / 1.1;
    let br = (z - zr + yT + br2 * x2 + br4 * x2 * x2) / 1.1;
    if (pr) { const a = s5((pr[2] - x) / .10 + .5), b = s5((pr[1] - abs(y - pr[0])) / .075 + .5); br += pr[3] * a * b; } // long soft run-outs: the hollow for the plate must not ripple the tailgate
    let B = smax(bs, bt, zk); B = smax(B, bf, kf); B = smax(B, br, kr); B = smax(B, zU - y, .07);
    // glasshouse
    const h = smax(y - gy, .2 * (y - gy), .11), hs = (x - zG + tum * h + tc * h * abs(h)) / 1.1;
    const hr = y - zr0 + rc * x2;
    let s = (z - W1[0]) * W1[4] + (y - W1[1]) * W1[5], t = clamp(s / W1[6], -.5, 1.5);
    const hw = (z - W1[0]) * W1[2] + (y - W1[1]) * W1[3] + wsb * x2 - wsu * 4 * t * (1 - t);
    s = (z - W2[0]) * W2[4] + (y - W2[1]) * W2[5]; t = clamp(s / W2[6], -.5, 1.5);
    const hb = (z - W2[0]) * W2[2] + (y - W2[1]) * W2[3] + rwb * x2 - rwu * 4 * t * (1 - t);
    let H = smax(hs, hr, krf); H = smax(H, hw, hw > hr ? ka : lerp(kws, ka, ss(-.25, -.02, hs)));
    H = smax(H, hb, lerp(krw, kc2, ss(-.25, -.02, hs)));
    const kk = zu; H = smax(H, -bt - .05 - max(0, kk - .03) * .5, .004 + max(0, kk - .03) * .7);
    C.x = x; C.y = y; C.z = z; C.bs = bs; C.bt = bt; C.bf = bf; C.br = br; C.B = B; C.hs = hs; C.hr = hr; C.hw = hw; C.hb = hb; C.H = H; C.ys = ys; C.k = kk / 6; C.kc = zK / (up + lo); C.own = own;
    return C.F = smin(B, H, kk);
  }
  const g = [0, 0, 1];
  function grad(x, y, z) {
    const e = 8e-4, f = ev;
    const a = f(x + e, y, z) - f(x - e, y, z), b = f(x, y + e, z) - f(x, y - e, z), c = f(x, y, z + e) - f(x, y, z - e), l = hypot(a, b, c) || 1;
    g[0] = a / l; g[1] = b / l; g[2] = c / l; return l / (2 * e);
  }
  // outermost hit along a ray from inside
  function cast(ox, oy, oz, dx, dy, dz, t0 = 1.7, nb = 13) {
    let t = t0, f = 1, tp = t0;
    for (let i = 0; i < 400 && t > 0; i++) { f = ev(ox + dx * t, oy + dy * t, oz + dz * t); if (f < 0) break; tp = t; t -= max(f * .55, .0015); }
    let a = t, b = tp;
    for (let i = 0; i < nb; i++) { const m = (a + b) / 2; if (ev(ox + dx * m, oy + dy * m, oz + dz * m) < 0) a = m; else b = m; }
    return (a + b) / 2;
  }
  return { d, zf, zr, za, by, Ra, own, ev, grad, g, cast, arch, nose, tail, top, sh, plan, roof, gw, under,
    front: (x, y) => zf + 1 - cast(x, y, zf + 1, 0, 0, -1, 1.2), rear: (x, y) => zr - 1 + cast(x, y, zr - 1, 0, 0, 1, 1.2),
    side: (y, z) => cast(0, y, z, 1, 0, 0, 1.2), up: (x, z) => .6 + cast(x, .6, z, 0, 1, 0, 1.2) };
}

/* ------------------------------------------------------------------ cuttable shell (right half, mirrored on output) */
const TAG = {}; let tagN = 0; const tag = s => TAG[s] ??= tagN++;
class Shell {
  constructor(f, q) {
    this.f = f; this.P = []; this.N = []; this.T = []; this.S = [];
    const { zf, zr } = f, d = f.d, yc = d.yc ?? .5, z0 = zf + .62, z1 = zr - .6, th = [];
    const nb = max(2, Math.round(q.nt * .1)), ntt = q.nt - nb, id = [];
    for (let j = 0; j <= nb; j++) th.push(j / nb * 1.1);
    for (let j = 1; j <= ntt; j++) { const t = j / ntt; th.push(1.1 + (PI - 1.1) * t); }
    const st = [];
    const fan = q.fan ?? null; for (let i = 0; i < q.nf; i++) st.push([z0, fan ? -fan[q.nf - 1 - i] : -PI / 2 * (1 - i / q.nf)]);
    for (let i = 0; i <= q.nm; i++) st.push([lerp(z0, z1, i / q.nm), 0]);
    for (let i = 1; i <= q.nr; i++) st.push([z1, fan ? fan[i - 1] : PI / 2 * i / q.nr]);
    st.forEach(([z, a], i) => {
      const row = [];
      th.forEach((t, j) => {
        const pole = abs(a) > 1.5707;
        if (pole && j) { row.push(row[0]); return; }
        const dx = sin(t) * cos(a), dy = -cos(t) * cos(a), dz = sin(a), h = f.cast(0, yc, z, dx, dy, dz, 1.7, 5);
        row.push(this.vert(j === 0 || j === th.length - 1 || pole ? 0 : dx * h, yc + dy * h, z + dz * h));
      });
      id.push(row);
    });
    const t0 = tag('paint');
    for (let i = 0; i < st.length - 1; i++) for (let j = 0; j < th.length - 1; j++) {
      const a = id[i][j], b = id[i + 1][j], c = id[i + 1][j + 1], e = id[i][j + 1], P = this.P;
      const d1 = hypot(P[a * 3] - P[c * 3], P[a * 3 + 1] - P[c * 3 + 1], P[a * 3 + 2] - P[c * 3 + 2]), d2 = hypot(P[b * 3] - P[e * 3], P[b * 3 + 1] - P[e * 3 + 1], P[b * 3 + 2] - P[e * 3 + 2]);
      const add = (u, v, w) => { if (u !== v && v !== w && u !== w) this.T.push(u, v, w, t0); };
      if (d1 < d2) { add(a, c, b); add(a, e, c); } else { add(a, e, b); add(b, e, c); }
    }
  }
  vert(x, y, z) {
    const f = this.f, on = x === 0;
    let ok = 0; for (let i = 0; i < 2 && !ok; i++) { const F = f.ev(x, y, z), s = f.grad(x, y, z), v = F / s; if (abs(v) < 1e-5) { ok = 1; break; } x -= f.g[0] * v; y -= f.g[1] * v; z -= f.g[2] * v; if (on) x = 0; }
    if (!ok) f.grad(x, y, z); let [a, b, c] = f.g; if (on) { a = 0; const l = hypot(b, c); b /= l; c /= l; }
    f.ev(x, y, z); this.S.push(C.bs, C.bt, C.bf, C.br, C.B, C.hs, C.hr, C.hw, C.hb, C.H, C.F, C.ys, C.k, C.kc);
    this.P.push(x, y, z); this.N.push(a, b, c); return this.P.length / 3 - 1;
  }
  // the field at the middle of a triangle, taken from its corners: only used to ask in which region a triangle lies
  tri(a, b, c) { const S = this.S, P = this.P; a *= 3; b *= 3; c *= 3; C.x = this.cx = (P[a] + P[b] + P[c]) / 3; C.y = this.cy = (P[a + 1] + P[b + 1] + P[c + 1]) / 3; C.z = this.cz = (P[a + 2] + P[b + 2] + P[c + 2]) / 3; a = a / 3 * 14; b = b / 3 * 14; c = c / 3 * 14;
    C.bs = (S[a] + S[b] + S[c]) / 3; C.bt = (S[a + 1] + S[b + 1] + S[c + 1]) / 3; C.bf = (S[a + 2] + S[b + 2] + S[c + 2]) / 3; C.br = (S[a + 3] + S[b + 3] + S[c + 3]) / 3; C.B = (S[a + 4] + S[b + 4] + S[c + 4]) / 3; C.hs = (S[a + 5] + S[b + 5] + S[c + 5]) / 3; C.hr = (S[a + 6] + S[b + 6] + S[c + 6]) / 3; C.hw = (S[a + 7] + S[b + 7] + S[c + 7]) / 3; C.hb = (S[a + 8] + S[b + 8] + S[c + 8]) / 3; C.H = (S[a + 9] + S[b + 9] + S[c + 9]) / 3; C.F = (S[a + 10] + S[b + 10] + S[c + 10]) / 3; C.ys = (S[a + 11] + S[b + 11] + S[c + 11]) / 3; C.k = (S[a + 12] + S[b + 12] + S[c + 12]) / 3; C.kc = (S[a + 13] + S[b + 13] + S[c + 13]) / 3; C.own = this.f.own; }
  // the field at vertex i, as it was when the vertex was made: nothing is evaluated twice
  at(i) { const S = this.S, P = this.P, k = i * 14, j = i * 3; C.x = P[j]; C.y = P[j + 1]; C.z = P[j + 2]; C.bs = S[k]; C.bt = S[k + 1]; C.bf = S[k + 2]; C.br = S[k + 3]; C.B = S[k + 4]; C.hs = S[k + 5]; C.hr = S[k + 6]; C.hw = S[k + 7]; C.hb = S[k + 8]; C.H = S[k + 9]; C.F = S[k + 10]; C.ys = S[k + 11]; C.k = S[k + 12]; C.kc = S[k + 13]; C.own = this.f.own; }
  // insert midpoints on edges whose normals turn more than `deg` (and that are longer than `len`)
  refine(tags, deg, len, passes = 1, where) {
    const { P, N, T } = this, cs = cos(deg * PI / 180), key = (a, b) => a < b ? a * 1048576 + b : b * 1048576 + a, set = new Set(tags.map(tag));
    for (let q = 0; q < passes; q++) {
      const E = new Map(), T = this.T, test = (a, b) => { const k = key(a, b), i = a * 3, j = b * 3; if (E.has(k) || N[i] * N[j] + N[i + 1] * N[j + 1] + N[i + 2] * N[j + 2] > cs || hypot(P[i] - P[j], P[i + 1] - P[j + 1], P[i + 2] - P[j + 2]) < len) return; E.set(k, this.vert((P[i] + P[j]) / 2, (P[i + 1] + P[j + 1]) / 2, (P[i + 2] + P[j + 2]) / 2)); };
      for (let i = 0; i < T.length; i += 4) { if (!set.has(T[i + 3])) continue; if (where && !where(P[T[i] * 3], P[T[i] * 3 + 1], P[T[i] * 3 + 2])) continue; test(T[i], T[i + 1]); test(T[i + 1], T[i + 2]); test(T[i + 2], T[i]); }
      if (!E.size) break; this.weave(E, t => t);
    }
    return this;
  }
  // shorten edges close to a thin shape so its outline cannot slip between vertices
  near(tags, g, dist, len, where, passes = 2) {
    const { P, f } = this, set = new Set((Array.isArray(tags) ? tags : [tags]).map(tag)), key = (a, b) => a < b ? a * 1048576 + b : b * 1048576 + a;
    for (let q = 0; q < passes; q++) {
      const E = new Map(), T = this.T, V = new Map(), val = i => { let v = V.get(i); if (v === undefined) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; this.at(i); v = abs(g(x, y, z)); V.set(i, v); } return v; };
      const test = (a, b) => { const k = key(a, b); if (E.has(k)) return; const i = a * 3, j = b * 3, l = hypot(P[i] - P[j], P[i + 1] - P[j + 1], P[i + 2] - P[j + 2]); if (l < len || val(a) + val(b) > l * 1.45 + dist) return; E.set(k, this.vert((P[i] + P[j]) / 2, (P[i + 1] + P[j + 1]) / 2, (P[i + 2] + P[j + 2]) / 2)); };
      for (let i = 0; i < T.length; i += 4) { if (!set.has(T[i + 3])) continue; if (where) { this.at(T[i]); if (!where(P[T[i] * 3], P[T[i] * 3 + 1], P[T[i] * 3 + 2])) continue; } test(T[i], T[i + 1]); test(T[i + 1], T[i + 2]); test(T[i + 2], T[i]); }
      if (!E.size) break; this.weave(E, t => t);
    }
  }
  // find shapes narrower than the grid: edges with equal signs at both ends but another sign between get a vertex there
  probe(tags, g, where) {
    const { P, T, f } = this, set = new Set((Array.isArray(tags) ? tags : [tags]).map(tag)), V = new Float64Array(P.length / 3).fill(NaN), E = new Map(), seen = new Set(), key = (a, b) => a < b ? a * 1048576 + b : b * 1048576 + a, free = g.noC;
    const val = i => { let v = V[i]; if (v !== v) { if (!free) this.at(i); v = V[i] = g(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); } return v; };
    let ax, ay, az, bx, by, bz, s0, lim, k;
    // halve the edge; a stretch whose end values are too large for the shape to reach it is left alone
    const rec = (ta, wa, tb, wb, dep) => {
      if (wa + wb > lim * (tb - ta)) return false; const t = (ta + tb) / 2, x = lerp(ax, bx, t), y = lerp(ay, by, t), z = lerp(az, bz, t); if (!free) f.ev(x, y, z); const v = g(x, y, z);
      if (v * s0 < 0 && abs(v) > 5e-4) { E.set(k, this.vert(ax === 0 && bx === 0 ? 0 : x, y, z)); return true; } if (dep === 2) return false; const w = abs(v); return rec(ta, wa, t, w, dep + 1) || rec(t, w, tb, wb, dep + 1); };
    const test = (a, b) => {
      let va = val(a), vb = val(b); if (va * vb <= 0) { if (abs(va) < 6e-4 && abs(vb) > 6e-4) va = 1e-5 * Math.sign(vb); else if (abs(vb) < 6e-4 && abs(va) > 6e-4) vb = 1e-5 * Math.sign(va); else return; }
      ax = P[a * 3]; ay = P[a * 3 + 1]; az = P[a * 3 + 2]; bx = P[b * 3]; by = P[b * 3 + 1]; bz = P[b * 3 + 2]; lim = 1.6 * hypot(ax - bx, ay - by, az - bz); if (abs(va) + abs(vb) > lim) return;
      k = key(a, b); if (seen.has(k)) return; seen.add(k); s0 = va; rec(0, abs(va), 1, abs(vb), 0);
    };
    for (let i = 0; i < T.length; i += 4) { if (!set.has(T[i + 3])) continue; const a = T[i], b = T[i + 1], c = T[i + 2]; if (where) { this.tri(a, b, c); if (!where(this.cx, this.cy, this.cz)) continue; } test(a, b); test(b, c); test(c, a); }
    if (E.size) this.weave(E, t => t); return E.size;
  }
  // cut triangles whose tag is in `tags` along g = 0; the g < 0 side becomes `to` (or keeps its tag)
  cut(tags, g, to, where, fine = true) {
    if (fine) for (let i = 0; i < 2; i++) if (!this.probe(tags, g, where)) break;
    const { P, f } = this, T = this.T, set = new Set((Array.isArray(tags) ? tags : [tags]).map(tag)), tt = to === undefined ? -1 : tag(to);
    const V = new Float64Array(P.length / 3 + 0).fill(NaN), EPS = 3e-4;
    const val = i => { let v = V[i]; if (v !== v) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; if (!g.noC) this.at(i); v = g(x, y, z); if (abs(v) < EPS) v = 0; V[i] = v; } return v; };
    const E = new Map(), sel = new Uint8Array(T.length / 4), key = (a, b) => a < b ? a * 1048576 + b : b * 1048576 + a;
    const mid = (a, b) => {
      const k = key(a, b); if (E.has(k)) return;
      let va = val(a), vb = val(b); if (va * vb >= 0) return;
      let ta = 0, tb = 1, x, y, z; const on = P[a * 3] === 0 && P[b * 3] === 0;
      let t0 = -1; for (let i = 0; i < 3; i++) { // along the straight edge first: one field call a step
        const t = t0 = i === 2 ? (ta + tb) / 2 : ta + (tb - ta) * va / (va - vb); x = lerp(P[a * 3], P[b * 3], t); y = lerp(P[a * 3 + 1], P[b * 3 + 1], t); z = lerp(P[a * 3 + 2], P[b * 3 + 2], t); if (!g.noC) f.ev(x, y, z); const w = g(x, y, z); if (abs(w) < 4e-4) break; if (w * va > 0) { ta = t; va = w; } else { tb = t; vb = w; } }
      for (let i = 0; i < 12; i++) {
        const t = i === 0 ? t0 : i % 3 === 2 ? (ta + tb) / 2 : ta + (tb - ta) * va / (va - vb);
        x = lerp(P[a * 3], P[b * 3], t); y = lerp(P[a * 3 + 1], P[b * 3 + 1], t); z = lerp(P[a * 3 + 2], P[b * 3 + 2], t);
        const F = f.ev(x, y, z); if (abs(F) > 1e-5) { const v = F / f.grad(x, y, z); x -= f.g[0] * v; y -= f.g[1] * v; z -= f.g[2] * v; if (on) x = 0; }
        f.ev(x, y, z); const w = g(x, y, z); if (abs(w) < 1e-4) break;
        if (w * va > 0) { ta = t; va = w; } else { tb = t; vb = w; }
      }
      E.set(k, this.vert(on ? 0 : x, y, z));
    };
    for (let i = 0; i < T.length; i += 4) {
      if (!set.has(T[i + 3])) continue;
      const a = T[i], b = T[i + 1], c = T[i + 2];
      if (where) { this.tri(a, b, c); if (!where(this.cx, this.cy, this.cz)) continue; }
      sel[i / 4] = 1; mid(a, b); mid(b, c); mid(c, a);
    }
    this.weave(E, (t, i, x, y, z) => { if (sel[i] && tt >= 0) { const v0 = q => q < V.length ? V[q] : 0; let q = v0(x) + v0(y) + v0(z); if (q === 0) { const X = (P[x * 3] + P[y * 3] + P[z * 3]) / 3, Y = (P[x * 3 + 1] + P[y * 3 + 1] + P[z * 3 + 1]) / 3, Z = (P[x * 3 + 2] + P[y * 3 + 2] + P[z * 3 + 2]) / 3; f.ev(X, Y, Z); q = g(X, Y, Z); } if (q < 0) return tt; } return t; });
    return this;
  }
  // split every triangle along the inserted edge points, keeping the mesh watertight
  weave(E, pick) {
    const { P, T } = this; if (!E.size) { for (let i = 0; i < T.length; i += 4) T[i + 3] = pick(T[i + 3], i / 4, T[i], T[i + 1], T[i + 2]); return; }
    const mark = this.K = this.K && this.K.length >= P.length / 3 ? this.K.fill(0) : new Uint8Array(P.length / 3 * 2); for (const k of E.keys()) { mark[Math.floor(k / 1048576)] = 1; mark[k % 1048576] = 1; }
    let at = -1; const key = (a, b) => a < b ? a * 1048576 + b : b * 1048576 + a;
    const D = (a, b) => hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
    for (let i = 0, n0 = T.length; i < n0; i += 4) { // in place: the first piece takes the old slot, the rest go to the end
      const a = T[i], b = T[i + 1], c = T[i + 2], t = T[i + 3]; if (mark[a] + mark[b] + mark[c] < 2) { T[i + 3] = pick(t, i / 4, a, b, c); continue; } at = i;
      const put = (x, y, z) => { const q = pick(t, i / 4, x, y, z); if (at >= 0) { T[at] = x; T[at + 1] = y; T[at + 2] = z; T[at + 3] = q; at = -1; } else T.push(x, y, z, q); };
      const ab = E.get(key(a, b)), bc = E.get(key(b, c)), ca = E.get(key(c, a)), n = (ab !== undefined) + (bc !== undefined) + (ca !== undefined);
      const one = (p, q, r, m) => { put(p, m, r); put(m, q, r); };                              // cut on pq
      const two = (p, q, r, m, k) => { put(p, m, k); if (D(m, r) < D(q, k)) { put(m, q, r); put(m, r, k); } else { put(m, q, k); put(q, r, k); } }; // cuts on pq (m) and rp (k)
      if (!n) put(a, b, c);
      else if (n === 1) { if (ab !== undefined) one(a, b, c, ab); else if (bc !== undefined) one(b, c, a, bc); else one(c, a, b, ca); }
      else if (n === 2) { if (bc === undefined) two(a, b, c, ab, ca); else if (ca === undefined) two(b, c, a, bc, ab); else two(c, a, b, ca, bc); }
      else { put(a, ab, ca); put(ab, b, bc); put(ca, bc, c); put(ab, bc, ca); }
    }
  }
  // shut line: a real channel, 4 mm wide and 8 mm deep; in the close-up car the panel edges on both sides are rolled in the mesh too (on the game car the paint shader rolls them); the mesh also carries the exact distance to it, so the paint shader can keep the line whole when it is thinner than a pixel
  seam(g, where, hw = .002) { this.cut('paint', g, undefined, where); this.cut('paint', (x, y, z) => abs(g(x, y, z)) - hw, 'gap', where, false); if (this.fine) this.cut('paint', (x, y, z) => abs(g(x, y, z)) - hw - .0042, undefined, where, false); (this.G ??= []).push([g, where, hw]); return this; }
  gapDist(x, y, z) { let d = 1; const f = this.f; this.gw = .002; for (const [g, w, hw] of this.G ?? []) { f.ev(x, y, z); if (w && !w(x, y, z)) continue; f.ev(x, y, z); const v = abs(g(x, y, z)); if (v < d) { d = v; this.gw = hw; } } return d; }
  gap(tags, g, w, where, to = 'gap') { this.cut(tags, g, undefined, where); this.cut(tags, (x, y, z) => abs(g(x, y, z)) - w, to, where, false); return this; }
  keepLens(t, g) { const { P, T, f } = this, id = tag(t), L = this.L ??= []; for (let i = 0; i < T.length; i += 4) { if (T[i + 3] !== id) continue; const c = [0, 1, 2].map(k => (P[T[i] * 3 + k] + P[T[i + 1] * 3 + k] + P[T[i + 2] * 3 + k]) / 3); f.ev(...c); if (g(...c) < 0) L.push(T[i], T[i + 1], T[i + 2], id); } }
  // coarse meshes shade better with normals averaged from their own faces
  meshNormals() {
    const { P, T, N, f } = this, n = new Float64Array(P.length);
    for (let t = 0; t < T.length; t += 4) { const [a, b, c] = [T[t] * 3, T[t + 1] * 3, T[t + 2] * 3], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const q of [a, b, c]) { n[q] += x; n[q + 1] += y; n[q + 2] += z; } }
    for (let i = 0; i < n.length; i += 3) { if (P[i] === 0) n[i] = 0; const l = hypot(n[i], n[i + 1], n[i + 2]); if (l > 1e-12) { const a = N[i] + n[i] / l, b = N[i + 1] + n[i + 1] / l, c = N[i + 2] + n[i + 2] / l, m = hypot(a, b, c) || 1; N[i] = a / m; N[i + 1] = b / m; N[i + 2] = c / m; }
      const x = P[i], y = P[i + 1], z = P[i + 2], q = z > 0 ? 1 : -1; f.ev(x, y, z); if (C.B < C.H && x < f.d.w * .5 - .2) { const k = ss(-.16, -.02, max(C.bf, C.br)); if (k > 0) { const e = clamp((y - .45) * .35, -.12, .25), h = hypot(x * .45, e, 1), a = lerp(N[i], x * .45 / h, k), b = lerp(N[i + 1], e / h, k), c = lerp(N[i + 2], q / h, k), m = hypot(a, b, c) || 1; N[i] = a / m; N[i + 1] = b / m; N[i + 2] = c / m; } } }
  }
  ao(i) {
    const { P, N, f } = this, A = this.A ??= []; if (A[i] !== undefined) return A[i];
    let a = 1; const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], n = [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]];
    for (const [h, w] of [[.03, .8], [.1, .7], [.28, .6]]) { const yy = y + n[1] * h, v = min(f.ev(x + n[0] * h, yy, z + n[2] * h), yy * 1.1) / h; a -= w * max(0, .9 - v) * .8; }
    return A[i] = clamp(a, .12, 1);
  }
}

/* ------------------------------------------------------------------ geometry buffers */
// a quarter less on the chip: normals and colours as 16 bit whole numbers, surface numbers as half floats. Positions stay whole floats
const H16 = THREE.DataUtils.toHalfFloat;
export const packN = (a, n, k = 32767) => { const c = a.length / n, o = new Int16Array(c * 4); for (let i = 0; i < c; i++) for (let j = 0; j < n; j++) { const v = a[i * n + j]; o[i * 4 + j] = Math.round((v > 1 ? 1 : v < -1 ? -1 : v) * k); } return new THREE.BufferAttribute(o, 4, true); };
// colour and one more number share eight bytes a corner (the colour stays three wide: four would mean see-through paint to the library, and another program)
export const packC = (g, c, k, kn) => { const n = c.length / 3, o = new Uint16Array(n * 4), q = v => Math.round((v > 1 ? 1 : v < 0 ? 0 : v) * 65535); for (let i = 0; i < n; i++) { o[i * 4] = q(c[i * 3]); o[i * 4 + 1] = q(c[i * 3 + 1]); o[i * 4 + 2] = q(c[i * 3 + 2]); if (k) o[i * 4 + 3] = q(k[i]); } const b = new THREE.InterleavedBuffer(o, 4); g.setAttribute('color', new THREE.InterleavedBufferAttribute(b, 3, 0, true)); if (k) g.setAttribute(kn, new THREE.InterleavedBufferAttribute(b, 1, 3, true)); };
export const packH = (a, n) => { const o = new Uint16Array(a.length); for (let i = 0; i < o.length; i++) o[i] = H16(a[i]); return new THREE.Float16BufferAttribute(o, n); };
class Buf {
  constructor() { this.p = []; this.n = []; this.c = []; this.m = []; this.u = []; this.k = []; this.i = []; }
  get count() { return this.p.length / 3; }
  v(x, y, z, nx, ny, nz, s, ao = 1, u = 0, w = 0) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(s.c[0], s.c[1], s.c[2]); this.m.push(s.r ?? .5, s.m ?? 0, s.e ?? 0, ao); this.u.push(u, w); this.k.push(s.p ?? s.t ?? 0);
    return this.p.length / 3 - 1;
  }
  geometry(small = false) {
    const g = new THREE.BufferGeometry(), F = (a, n) => new THREE.BufferAttribute(new Float32Array(a), n);
    g.setAttribute('position', F(this.p, 3)); g.setAttribute('normal', small ? packN(this.n, 3) : F(this.n, 3)); if (small) packC(g, this.c, this.k, 'aPaint'); else g.setAttribute('color', F(this.c, 3));
    g.setAttribute('aM', small ? packH(this.m, 4) : F(this.m, 4)); g.setAttribute('uv', F(this.u, 2)); if (!small) g.setAttribute('aPaint', F(this.k, 1));
    g.setIndex(this.count > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.i), 1) : new THREE.BufferAttribute(new Uint16Array(this.i), 1));
    g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}
const ident = new THREE.Matrix4(), v3 = new THREE.Vector3(), n3 = new THREE.Vector3(), nm = new THREE.Matrix3();
const M4 = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));

// append raw mesh {p,n,i,(u)} with a matrix and a surface style; mirror adds the left hand copy
function put(buf, g, mat, s, mirror = false, ao = 1) {
  for (const sg of mirror ? [1, -1] : [1]) {
    const b = buf.count, m = mat ?? ident; nm.getNormalMatrix(m); const flip = (m.determinant() < 0) !== (sg < 0);
    for (let k = 0; k < g.p.length; k += 3) {
      v3.set(g.p[k], g.p[k + 1], g.p[k + 2]).applyMatrix4(m); n3.set(g.n[k], g.n[k + 1], g.n[k + 2]).applyMatrix3(nm).normalize();
      buf.v(v3.x * sg, v3.y, v3.z, n3.x * sg, n3.y, n3.z, g.s ? g.s[k / 3] : s, ao, g.u ? g.u[k / 3 * 2] : 0, g.u ? g.u[k / 3 * 2 + 1] : g.sw ? -(g.sw.length ? g.sw[k / 3] : g.sw) : 0);
    }
    for (let k = 0; k < g.i.length; k += 3) flip ? buf.i.push(b + g.i[k], b + g.i[k + 2], b + g.i[k + 1]) : buf.i.push(b + g.i[k], b + g.i[k + 1], b + g.i[k + 2]);
  }
}
function merge(...gs) { const o = { p: [], n: [], i: [] }; for (const g of gs) { const b = o.p.length / 3; o.p.push(...g.p); o.n.push(...g.n); for (const i of g.i) o.i.push(b + i); } return o; }
// rounded box, warp(x,y,z) optional
function rbox(w, h, d, r, n = 3, warp) {
  const o = { p: [], n: [], i: [] }, H = [w / 2, h / 2, d / 2]; r = min(r, ...H);
  for (let ax = 0; ax < 3; ax++) for (const sg of [1, -1]) {
    const a1 = (ax + 1) % 3, a2 = (ax + 2) % 3, b = o.p.length / 3, m = n + 1;
    const cs = []; for (let i = 0; i <= n; i++) { const a = -PI / 4 + PI / 4 * i / n; cs.push([-1, Math.tan(a)]); } for (let i = 0; i <= n; i++) cs.push([1, Math.tan(PI / 4 * i / n)]);
    const N = cs.length;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const v = [0, 0, 0]; v[ax] = sg; v[a1] = cs[i][1]; v[a2] = cs[j][1]; const l = hypot(...v), c = [0, 0, 0];
      c[ax] = sg * (H[ax] - r); c[a1] = cs[i][0] * (H[a1] - r); c[a2] = cs[j][0] * (H[a2] - r);
      let P = [0, 1, 2].map(k => c[k] + v[k] / l * r); if (warp) P = warp(...P);
      o.p.push(...P); o.n.push(v[0] / l, v[1] / l, v[2] / l);
      if (i && j) { const q = b + i * N + j; sg > 0 ? o.i.push(q - N - 1, q - 1, q, q - N - 1, q, q - N) : o.i.push(q - N - 1, q, q - 1, q - N - 1, q - N, q); }
    }
  }
  orient(o); if (warp) { smoothN(o); } return o;
}
// make triangles agree with their normals (and, for closed lofts, normals point away from the loop centre)
function orient(o, out) {
  const P = o.p, N = o.n, I = o.i;
  if (out) { let d = 0; for (const l of out) { const c = [0, 1, 2].map(k => l.reduce((a, q) => a + q[k], 0) / l.length); o.ref ??= []; o.ref.push(c); }
    for (let t = 0; t < o.own.length; t++) { const c = o.ref[o.own[t]]; d += N[t * 3] * (P[t * 3] - c[0]) + N[t * 3 + 1] * (P[t * 3 + 1] - c[1]) + N[t * 3 + 2] * (P[t * 3 + 2] - c[2]); }
    if (d < 0) for (let i = 0; i < o.own.length * 3; i++) N[i] = -N[i]; }
  for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    if (x * (N[a] + N[b] + N[c]) + y * (N[a + 1] + N[b + 1] + N[c + 1]) + z * (N[a + 2] + N[b + 2] + N[c + 2]) < 0) { const q = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = q; } }
  return o;
}
function smoothN(o) {
  const n = new Float64Array(o.p.length), P = o.p, key = new Map(), id = [];
  for (let i = 0; i < P.length; i += 3) { const k = [P[i], P[i + 1], P[i + 2]].map(v => Math.round(v * 2e4)).join(); if (!key.has(k)) key.set(k, i); id.push(key.get(k)); }
  for (let t = 0; t < o.i.length; t += 3) {
    const [a, b, c] = [o.i[t] * 3, o.i[t + 1] * 3, o.i[t + 2] * 3], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const q of [a, b, c]) { const k = id[q / 3]; n[k] += x; n[k + 1] += y; n[k + 2] += z; }
  }
  for (let i = 0; i < id.length; i++) { const k = id[i], l = hypot(n[k], n[k + 1], n[k + 2]) || 1; o.n[i * 3] = n[k] / l; o.n[i * 3 + 1] = n[k + 1] / l; o.n[i * 3 + 2] = n[k + 2] / l; }
}
// loft closed or open loops of points; hard = each profile edge gets its own flat-across normal
function loft(loops, { closed = true, hard = false, caps = false, styles = null } = {}) {
  const o = { p: [], n: [], i: [], own: [] }, m = loops.length, n = loops[0].length, sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cr = (a, b) => { const v = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const lon = (i, j) => sub(loops[min(m - 1, i + 1)][j], loops[max(0, i - 1)][j]);
  if (hard) {
    for (let j = 0; j < (closed ? n : n - 1); j++) { const k = (j + 1) % n, b = o.p.length / 3;
      for (let i = 0; i < m; i++) { const ac = sub(loops[i][k], loops[i][j]); for (const q of [j, k]) { o.p.push(...loops[i][q]); o.n.push(...cr(ac, lon(i, q))); o.own.push(i); if (styles) (o.s ??= []).push(styles[j]); }
        if (i) { const q = b + i * 2; o.i.push(q - 2, q - 1, q + 1, q - 2, q + 1, q); } } }
  } else {
    for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) { const a = loops[i][closed ? (j + n - 1) % n : max(0, j - 1)], b = loops[i][closed ? (j + 1) % n : min(n - 1, j + 1)]; o.p.push(...loops[i][j]); o.n.push(...cr(sub(b, a), lon(i, j))); o.own.push(i); }
    for (let i = 1; i < m; i++) for (let j = 0; j < (closed ? n : n - 1); j++) { const k = (j + 1) % n, a = (i - 1) * n, b = i * n; o.i.push(a + j, a + k, b + k, a + j, b + k, b + j); }
  }
  if (closed) orient(o, loops);
  if (caps) for (const i of [0, m - 1]) { const l = loops[i], b = o.p.length / 3, nn = cr(sub(l[1], l[0]), sub(l[2], l[0])), w = sub(l[0], loops[i ? m - 2 : 1][0]), s = nn[0] * w[0] + nn[1] * w[1] + nn[2] * w[2] > 0 ? 1 : -1; for (const q of l) { o.p.push(...q); o.n.push(nn[0] * s, nn[1] * s, nn[2] * s); if (styles) o.s.push(styles.cap ?? styles[0]); } for (let j = 1; j < n - 1; j++) s > 0 ? o.i.push(b, b + j, b + j + 1) : o.i.push(b, b + j + 1, b + j); }
  return orient(o);
}
// surface of revolution about X; prof = [x, r, style, v] ; flat edges where style changes or flagged
function lathe(prof, seg, a0 = 0, a1 = 2 * PI) {
  const o = { p: [], n: [], i: [], s: [], u: [] };
  for (let k = 0; k < prof.length - 1; k++) {
    const A = prof[k], B = prof[k + 1]; if (A.brk) continue;
    const nrm = (p, q) => { const dx = q[0] - p[0], dr = q[1] - p[1], l = hypot(dx, dr) || 1; return [-dr / l, dx / l]; };
    const seg0 = nrm(A, B), P = prof[k - 1], Q = prof[k + 2];
    const mix = (n0, other) => { if (!other) return n0; const d = n0[0] * other[0] + n0[1] * other[1]; if (d < .72) return n0; const x = n0[0] + other[0], y = n0[1] + other[1], l = hypot(x, y); return [x / l, y / l]; };
    const na = mix(seg0, P && !P.brk ? nrm(P, A) : null), nb = mix(seg0, Q && !B.brk ? nrm(B, Q) : null), b = o.p.length / 3;
    for (let i = 0; i <= seg; i++) { const t = lerp(a0, a1, i / seg), c = cos(t), s = sin(t);
      for (const [q, w] of [[A, na], [B, nb]]) { o.p.push(q[0], q[1] * c, q[1] * s); o.n.push(w[0], w[1] * c, w[1] * s); o.s.push(A[2]); o.u.push(A[3] === undefined ? .25 : i / seg * 3, A[3] === undefined ? .02 : q[3]); }
      if (i) { const q = b + i * 2; o.i.push(q - 2, q + 1, q - 1, q - 2, q, q + 1); } }
  }
  return orient(o);
}

/* ------------------------------------------------------------------ surface styles (linear colour, r roughness, m metal, e emissive channel) */
const S = {
  paint: { c: [1, 1, 1], r: -1, p: 1 },
  paintM: { c: [1, 1, 1], r: -1, m: 1, p: 1 },     // mirror caps (zone 1)
  paintA: { c: [1, 1, 1], r: -1, m: 2, p: 1 },     // aero parts (zone 2)
  black: { c: [.011, .011, .012], r: .12 },        // gloss black
  trim: { c: [.0155, .0165, .0185], r: .48 },        // moulded plastic
  gap: { c: [.003, .003, .003], r: .95 },
  deep: { c: [.006, .006, .007], r: .85 },
  liner: { c: [.007, .007, .007], r: .97 },
  chrome: { c: [.62, .63, .65], r: .16, m: 1 },
  satin: { c: [.30, .305, .315], r: .32, m: 1 }, bright: { c: [.55, .56, .58], r: .22, m: 1 },
  lampIn: { c: [.02, .021, .024], r: .28, m: .5 },
  tailIn: { c: [.026, .0022, .0016], r: .3, e: 3 },
  beam: { c: [.8, .84, .9], r: .1, m: .2, e: 1 },
  drl: { c: [.72, .74, .78], r: .3, e: 2 },
  tail: { c: [.34, .004, .003], r: .3, e: 3 },
  brake: { c: [.26, .004, .003], r: .3, e: 4 },
  rev: { c: [.5, .5, .5], r: .3, e: 5 },
  glow: { c: [.05, .06, .065], r: .4, e: 6 }, hex: { c: [.034, .035, .037], r: .30, e: 20 },
  screen: { c: [.01, .012, .015], r: .2, e: 7 },
  glass: { c: [.004, .0045, .005], r: .03, t: .80 },
  lens: { c: [.01, .01, .011], r: .03, t: .10 },
  rlens: { c: [.05, .002, .002], r: .03, t: .30 },
  seat: { c: [.042, .043, .047], r: .72, e: 12 },
  seat2: { c: [.135, .128, .118], r: .62, e: 12 },
  skin: { c: [.10, .062, .045], r: .7, e: 12 },
  cloth: { c: [.025, .032, .042], r: .9, e: 12 },
  tyre: { c: [.021, .021, .0215], r: .80 },
  disc: { c: [.40, .395, .39], r: .34, m: .82 },
  hub: { c: [.05, .05, .053], r: .45, m: .8 },
  plate: { c: [.78, .78, .76], r: .4 },
  proj: { c: [.05, .055, .065], r: .02 }, projHot: { c: [.75, .80, .90], r: .05, e: 1 }, refl: { c: [.30, .006, .004], r: .12 }, amber: { c: [.55, .20, .01], r: .15, e: 10 }, mod: { c: [.11, .005, .004], r: .10, e: 3 }, plamp: { c: [.20, .15, .11], r: .3, e: 7 }, modS: { c: [.13, .014, .012], r: .2, m: .85 }, bezel: { c: [.34, .345, .36], r: .2, m: 1 }, belt: { c: [.05, .052, .058], r: .75, e: 12 }, seam: { c: [.20, .10, .045], r: .6, e: 12 }, amb: { c: [.09, .10, .11], r: .4, e: 7 }, ring: { c: [.08, .16, .18], r: .3, e: 7 }, scr: { c: [1, 1, 1], r: .12, e: 7 }, mirror: { c: [.30, .36, .45], r: .015, m: 1 }, rubber: { c: [.052, .052, .054], r: .6 }, frit: { c: [.004, .004, .0045], r: .06 }, badge: { c: [.80, .81, .83], r: .30, m: .25 }, rib: { c: [.10, .102, .11], r: .2, m: .9 }, trib: { c: [.10, .004, .004], r: .12 }, holes: { c: [.012, .012, .013], r: .9 }, fog: { c: [.16, .004, .003], r: .10 },
};
const gm = c => ({ ...c });
// tag -> [buffer, offset, style, wall style]
const LOOKS = {
  paint: ['paint', 0, S.paint, S.gap], trim: ['multi', -.0009, S.trim, S.trim], mask: ['multi', -.0008, S.black, S.black], seal: ['multi', -.0008, S.black, S.black], pillar: ['multi', -.0008, S.black, S.black],
  glass: ['glass', -.0045, S.glass, S.black], roofg: ['multi', -.0008, S.black, S.black], gap: ['multi', -.008, S.gap, S.gap], hpock: ['multi', -.010, S.deep, S.gap], wtrim: ['multi', -.0006, S.black, S.black], wtrimC: ['multi', -.0006, S.bright, S.bright],
  lamp: ['multi', -.055, S.lampIn, S.lampIn], beam: ['multi', -.034, S.beam, S.chrome], drl: ['multi', -.014, S.drl, S.drl],
  tlamp: ['multi', -.045, S.tailIn, S.tailIn], tail: ['multi', -.012, S.tail, S.tail], brake: ['multi', -.026, S.brake, S.tailIn], rev: ['multi', -.026, S.rev, S.tailIn],
  grille: ['multi', -.040, S.hex, S.gap], slat: ['multi', -.022, S.trim, S.gap], glow: ['multi', -.0009, S.glow, S.trim], diff: ['multi', -.035, S.trim, S.trim],
};
// close-up version: real grooves, ribs in the lamps, honeycomb, frit band
const SHOWLOOK = { frit: ['multi', -.0046, S.frit, S.black], rib: ['multi', -.043, S.rib, S.rib], trib: ['multi', -.030, S.trib, S.trib], comb: ['multi', -.020, S.black, S.black], ring: ['multi', -.0030, S.ring, S.ring], refl: ['multi', -.0008, S.refl, S.refl], grille: ['multi', -.085, S.deep, S.gap] };
const LENS = { rib: S.lens, trib: S.rlens, lamp: S.lens, beam: S.lens, drl: S.lens, tlamp: S.rlens, tail: S.rlens, brake: S.rlens, rev: S.rlens };

const EDGE = .0016; // how far a panel edge sinks where it rolls into a gap
function bake(sh, bufs, { offsets = true, lens = true, xin = .5, walls = true } = {}, LOOK = LOOKS) {
  const { P, N, T, f } = sh, names = Object.keys(TAG), maps = {};
  const emit = (buf, key, i, off, st, ao) => {
    const m = maps[key] ??= new Map(); let r = m.get(i); if (r) return r;
    let x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], a = N[i * 3], b = N[i * 3 + 1], c = N[i * 3 + 2];
    if (st.p === 1) { sh.at(i); const rr = C.H < C.B + .02 ? clamp((C.hr - C.hs) * 2 + .16, -1, 1) : -1, gd = sh.G ? sh.gapDist(x, y, z) : 1; st = { c: st.c, p: 1, r: rr, m: 0, e: max(0, 1 - gd * 10) };
      if (sh.fine && offsets && gd < sh.gw + .0007) { off = -EDGE; if (gd > sh.gw * .5) { // the panel edge rolls into the gap
        const E = 5e-4, g0 = sh.gapDist(x + E, y, z), g1 = sh.gapDist(x - E, y, z), g2 = sh.gapDist(x, y + E, z), g3 = sh.gapDist(x, y - E, z), g4 = sh.gapDist(x, y, z + E), g5 = sh.gapDist(x, y, z - E);
        if (max(g0, g1, g2, g3, g4, g5) < .02) { let tx = g0 - g1, ty = g2 - g3, tz = g4 - g5; const dn = tx * a + ty * b + tz * c; tx -= dn * a; ty -= dn * b; tz -= dn * c; const l = hypot(tx, ty, tz); if (l > 1e-7) { const k = -.95 / l; let u = a + tx * k, v = b + ty * k, w = c + tz * k; if (x === 0) u = 0; const m = hypot(u, v, w); x += a * off; y += b * off; z += c * off; off = 0; a = u / m; b = v / m; c = w / m; } } } } }
    else if (key === 'glass' && sh.frit) { const e = sh.frit(i); if (e > -3) st = { ...st, e: max(e, -1) }; }
    else if (key === 'gap' && offsets && sh.G) { const gd = sh.gapDist(x, y, z); off = gd < sh.gw * .5 ? -.008 : sh.fine ? -EDGE : 0; } // a V channel: no walls needed
    let iw = 0; if ((key === 'drl' || key === 'tail') && sh.guides) { // light guides fade towards their open ends; the outer end of the tail guide is also the indicator
      const X = abs(x); let best = 1e9, e0 = 1, e1 = 1; for (const G of sh.guides) { if (G.t !== key) continue; const u = G.uv(X, y, z), L = G.line; let acc = 0; for (let k = 1; k < L.length; k++) { const A = L[k - 1], B = L[k], ex = B[0] - A[0], ey = B[1] - A[1], l2 = ex * ex + ey * ey, t = clamp(((u - A[0]) * ex + (y - A[1]) * ey) / l2, 0, 1), dd = hypot(u - A[0] - ex * t, y - A[1] - ey * t), l = sqrt(l2); if (dd < best) { best = dd; e0 = L[0][0] < 0 || G.loop ? 9 : acc + t * l; e1 = L[L.length - 1][0] < 0 ? 9 : G.loop ? (u > 1.0 ? 0 : 9) : G.len - acc - t * l; if (G.loop) e0 = 9; } acc += l; } }
      const fd = .22 + .78 * ss(.0, .075, min(e0, e1 === 0 ? 9 : e1)); if (fd < .995) st = { ...st, c: [st.c[0] * fd, st.c[1] * fd, st.c[2] * fd] }; if (key === 'tail') iw = 1 - ss(.16, .24, e1); }
    const q = sh.ao(i) * ao, xx = x === 0 ? 0 : max(0, x + a * off);
    r = [buf.v(xx, y + b * off, z + c * off, a, b, c, st, q, 0, iw), buf.v(-xx, y + b * off, z + c * off, -a, b, c, st, q, 0, iw)]; m.set(i, r); return r;
  };
  const tri = (buf, a, b, c) => { buf.i.push(a[0], b[0], c[0], a[1], c[1], b[1]); };
  const edges = new Map(), key = (a, b) => a < b ? a * 1048576 + b : b * 1048576 + a;
  for (let i = 0; i < T.length; i += 4) {
    const t = names[T[i + 3]], L = LOOK[t], tr = [T[i], T[i + 1], T[i + 2]];
    if (L) {
      const off = offsets ? L[1] : 0, buf = bufs[L[0]], ao = off < -.03 ? .55 : 1; tri(buf, ...tr.map(v => emit(buf, t, v, off, L[2], ao)));
      if (lens && !sh.L && LENS[t]) tri(bufs.glass, ...tr.map(v => emit(bufs.glass, 'L' + t, v, -.001, LENS[t], 1)));
    }
    if (walls) for (let e = 0; e < 3; e++) { const a = tr[e], b = tr[(e + 1) % 3], k = key(a, b), o = edges.get(k); if (!o) edges.set(k, [t, a, b, tr[(e + 2) % 3]]); else if (o[0] !== t) o.push(t, tr[(e + 2) % 3]); }
  }
  if (lens && sh.L) for (let i = 0; i < sh.L.length; i += 4) { const t = names[sh.L[i + 3]]; tri(bufs.glass, ...[0, 1, 2].map(k => emit(bufs.glass, 'L' + t, sh.L[i + k], -.001, LENS[t], 1))); }
  if (globalThis.CARLOG && !globalThis.HUSH) { const n = {}; for (let i = 3; i < T.length; i += 4) n[names[T[i]]] = (n[names[T[i]]] ?? 0) + 2; let w = 0; for (const e of edges.values()) if (e.length === 6) w++; console.log(JSON.stringify(n), 'borders', w); }
  if (!walls) return;
  for (const e of edges.values()) {
    if (e.length < 6) continue;
    let [ta, a, b, ca, tb, cb] = e; const hole = ta === 'hole' || tb === 'hole';
    const oa = LOOK[ta]?.[1] ?? -1, ob = LOOK[tb]?.[1] ?? -1; let hi = ta, lo = tb, ch = ca; if (ob > oa) { hi = tb; lo = ta; ch = cb; }
    const o1 = LOOK[hi][1], o2 = LOOK[lo]?.[1] ?? 0; if (offsets && (ta === 'gap' || tb === 'gap')) continue; if (!hole && (!offsets || o1 - o2 < 1e-3)) continue;
    const pa = [P[a * 3], P[a * 3 + 1], P[a * 3 + 2]], pb = [P[b * 3], P[b * 3 + 1], P[b * 3 + 2]], pc = [P[ch * 3], P[ch * 3 + 1], P[ch * 3 + 2]];
    const na = [N[a * 3], N[a * 3 + 1], N[a * 3 + 2]], nb = [N[b * 3], N[b * 3 + 1], N[b * 3 + 2]], ed = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
    const dirA = hole ? [-1, 0, 0] : na.map(v => -v);
    let n = [ed[1] * dirA[2] - ed[2] * dirA[1], ed[2] * dirA[0] - ed[0] * dirA[2], ed[0] * dirA[1] - ed[1] * dirA[0]]; const l = hypot(...n); if (l < 1e-9) continue;
    n = n.map(v => v / l); if (n[0] * (pc[0] - pa[0]) + n[1] * (pc[1] - pa[1]) + n[2] * (pc[2] - pa[2]) > 0) n = n.map(v => -v);
    const quad = (buf, A, B, A2, B2, st, ao, ao2) => {
      const gx = (B[1] - A[1]) * (A2[2] - A[2]) - (B[2] - A[2]) * (A2[1] - A[1]), gy = (B[2] - A[2]) * (A2[0] - A[0]) - (B[0] - A[0]) * (A2[2] - A[2]), gz = (B[0] - A[0]) * (A2[1] - A[1]) - (B[1] - A[1]) * (A2[0] - A[0]), f = gx * n[0] + gy * n[1] + gz * n[2] > 0;
      for (const s of [1, -1]) { const q = [[A, ao], [B, ao], [A2, ao2], [B2, ao2]].map(([p, o]) => buf.v(p[0] * s, p[1], p[2], n[0] * s, n[1], n[2], st, o)); (f === (s > 0)) ? buf.i.push(q[0], q[1], q[2], q[1], q[3], q[2]) : buf.i.push(q[0], q[2], q[1], q[1], q[2], q[3]); }
    };
    const at = (p, nn, o) => [p[0] === 0 ? 0 : p[0] + nn[0] * o, p[1] + nn[1] * o, p[2] + nn[2] * o];
    if (hole) {
      if (min(pa[0], pb[0]) < xin + .02) continue;
      const A = at(pa, na, offsets ? o1 : 0), B = at(pb, nb, offsets ? o1 : 0), sx = (p, d) => [p[0] - d, p[1], p[2]], st = hi === 'paint' ? S.paint : LOOK[hi][2], bf = offsets && hi === 'paint' ? bufs.paint : bufs.multi;
      quad(bf, A, B, offsets ? sx(A, .018) : [xin, A[1], A[2]], offsets ? sx(B, .018) : [xin, B[1], B[2]], offsets ? st : S.liner, .6, .3);
      if (offsets) quad(bufs.multi, sx(A, .018), sx(B, .018), [xin, A[1], A[2]], [xin, B[1], B[2]], S.liner, .5, .3);
    } else {
      const st = offsets && lo === 'lamp' ? S.bezel : LOOK[hi][3], bf = st.p ? bufs.paint : bufs.multi, dp = o1 - o2;
      quad(bf, at(pa, na, o1), at(pb, nb, o1), at(pa, na, o2), at(pb, nb, o2), st, dp > .02 ? .8 : .5, dp > .02 ? .35 : .3);
    }
  }
}

/* ------------------------------------------------------------------ cutting plan shared by all cars */
const noC = g => { g.noC = true; return g; }; // this shape does not read the field
const ALL = ['paint', 'trim', 'mask', 'pillar', 'glass', 'seal'];
// a point on the nose or tail from the coordinates the cuts there use: [x, y, z, nx, ny, nz]
function onEnd(f, rear, u, y) { let a0 = 0, a1 = 1.45, x = 0, z = 0; const zc = rear ? f.zr - 1 : f.zf + 1, sg = rear ? 1 : -1; for (let k = 0; k < 14; k++) { const a = (a0 + a1) / 2, t = f.cast(0, y, zc, sin(a), 0, sg * cos(a), 1.6, 9); x = sin(a) * t; z = zc + sg * cos(a) * t; if ((rear ? x + .9 * (f.zr - f.tail(y) - z) : x + .9 * (z - f.zf - f.nose(y))) < u) a0 = a; else a1 = a; } f.ev(x, y, z); f.grad(x, y, z); return [x, y, z, f.g[0], f.g[1], f.g[2]]; }
const V0 = new THREE.Vector3(), VX = new THREE.Vector3(1, 0, 0), along = (p, o = 0) => new THREE.Matrix4().compose(new THREE.Vector3(p[0] + p[3] * o, p[1] + p[4] * o, p[2] + p[5] * o), new THREE.Quaternion().setFromUnitVectors(VX, V0.set(p[3], p[4], p[5])), new THREE.Vector3(1, 1, 1));
function modes(f) {
  const { zf, zr, nose, tail } = f;
  return {
    F: { g: s => (x, y, z) => max(s(x + .9 * (z - zf - nose(y)), y), C.bt + .012), w: (x, y, z) => z < zf + .95, uv: (x, y, z) => x + .9 * (z - zf - nose(y)) },
    R: { g: s => noC((x, y, z) => s(x + .9 * (zr - tail(y) - z), y)), w: (x, y, z) => z > zr - .95, uv: (x, y, z) => x + .9 * (zr - tail(y) - z) },
    H: { g: s => (x, y, z) => s(x + .9 * (zr - tail(y) - z), y), w: (x, y, z) => z > zr - 1.1 && C_side(f, x, y, z) < -.03 && !(C.H < C.B && C.hr > -.04) }, // hatch outline over body and glasshouse
    S: { g: s => noC((x, y, z) => s(z, y)), w: (x, y, z) => C_side(f, x, y, z) > -.07 && !(C.H < C.B && C.hr > -.03) },
    Q: { g: s => noC((x, y, z) => s(z, y)), w: (x, y, z) => C_side(f, x, y, z) > -.24 && x > .4 && y < 1.1 },
    T: { g: s => noC((x, y, z) => s(x, z)), w: (x, y, z) => { f.ev(x, y, z); return y > f.d.topMin && C.bt > -.025 && C.B < C.H; } },
  };
}
const C_side = (f, x, y, z) => { f.ev(x, y, z); return C.B < C.H ? C.bs : C.hs; };

// extra cuts for the close-up car
function details(sh, d, M) {
  const F = M.F, B = M.R, disc = (u, y, r) => (a, b) => hypot(a - u, b - y) - r, cut = (m, tags, g, t, len) => { sh.near(tags, m.g(g), 0, len, m.w, 4); sh.cut(tags, m.g(g), t, m.w); }, yF = d.plates[0][0], yR = d.plates[1][0], X = d.show ?? {};
  // reflector ribs across the lamp units
  const near = (from, k) => { const L = d.cuts.filter(c => c.t === (from === 'lamp' ? 'drl' : 'tail')).map(c => k.g(c.g)); return (x, y, z) => .0075 - min(...L.map(g => g(x, y, z))); };
  for (const [m, from, to, step] of [[F, 'lamp', 'rib', .030], [B, 'tlamp', 'trib', .038]]) { const off = near(from, m), rb = m.g(u => u < .28 ? 1 : (.25 - sin(u * 2 * PI / step)) * step / 6.4); sh.near(from, m.g(() => 0), 0, step * .5, m.w, 4); sh.cut(from, (x, y, z) => max(rb(x, y, z), off(x, y, z)), to, m.w, false); }
  // honeycomb intakes
  if (d.comb) { const s = d.comb, h = (u, y) => { const q = (a, b) => { const x = abs(a), z = abs(b); return s / 2 - max(z, x * .8660254 + z * .5); }, W = s * 1.1547 * 1.5, ax = u - W * Math.round(u / W), ay = y - s * Math.round(y / s), bx = u - W * (Math.round(u / W - .5) + .5), by = y - s * (Math.round(y / s - .5) + .5); return max(q(ax, ay), q(bx, by)) - .0032; }; sh.near('grille', F.g(h), .0, .026, F.w, 4); sh.cut('grille', F.g(h), 'comb', F.w); }
  // parking sensors, tow eye, reflectors, charge ring
  for (const u of X.sF ?? [.42, .93]) { cut(F, 'paint', disc(u, X.syF ?? yF, .0145), 'mask', .012); } for (const u of X.sR ?? [.40, .90]) cut(B, 'paint', disc(u, X.syR ?? yR - .10, .0145), 'mask', .012);
  for (const [m, u, y] of [[F, X.towF?.[0] ?? .56, X.towF?.[1] ?? yF - .01], [B, X.towR?.[0] ?? .54, X.towR?.[1] ?? yR - .10]]) { const g = m.g(disc(u, y, .030)); sh.near('paint', g, 0, .014, m.w, 4); sh.seam(g, m.w); }
  const rr = X.refl ?? [.86, 1.04, yR - .20]; cut(B, ['paint'], poly([[rr[0], rr[2], .006], [rr[1], rr[2] + .012, .006], [rr[1], rr[2] + .036, .006], [rr[0], rr[2] + .024, .006]]), 'refl', .02);
  if (d.flap) { const g = d.flap, m = M[d.flapM]; cut(m, 'paint', (a, b) => abs(g(a, b) + .013) - .0021, 'ring', .02); }
}
const SKIP1 = { beam: 1, brake: 1, slat: 1, glow: 1 };
function carve(sh, d, lod, show = false, rich = false) {
  const f = sh.f, M = modes(f), hi = lod === 0, { ap = .06, cant = .05, hdr = .06, e = .012, cowl = .05 } = d.glass;
  // edge loops exactly on the feature lines
  if (hi) for (const o of show ? [-1.05, -.8, -.6, -.4, -.2, 0, .2, .4, .6, .8, 1.05] : [-.85, -.3, .3, .85]) sh.cut('paint', (x, y, z) => y - C.ys - o * C.kc, undefined, (x, y, z) => { f.ev(x, y, z); return C.bs > -.05 && y < d.gy; }, false);
  if (hi) for (const o of [-.012, .012]) sh.cut('paint', () => C.H - C.B - o);
  if (hi && d.archEdge !== false) for (const i of [0, 1]) sh.cut('paint', (x, y, z) => f.arch(y, z, i) - f.Ra - .012, undefined, x => x > .5, false);
  const xin = d.xin ?? .55;
  sh.cut('paint', (x, y, z) => max(min(f.arch(y, z, 0), f.arch(y, z, 1)) - f.Ra, xin - x, y - 1.2), 'hole');
  if (d.clad && lod < 2) sh.cut('paint', (x, y, z) => max(min(f.arch(y, z, 0), f.arch(y, z, 1)) - f.Ra - d.clad, xin - x), 'trim');
  const sill = spl(d.sill); sh.cut('paint', (x, y, z) => y - sill(z), 'trim');
  // glasshouse: margins measured from neighbouring surfaces, so frames stay parallel
  const wsG = (x, y, z) => smax(smax(C.hs + ap, C.hr + hdr, .05), e + cowl + C.k - C.B, .04), zm = d.zMid ?? 0;
  const rwG = (x, y, z) => smax(smax(C.hs + (d.glass.cp ?? .1), C.hr + (d.glass.rtop ?? .06), .06), max((d.glass.rlow ?? .03) - C.B, d.glass.rz === undefined ? -1 : d.glass.rz + .16 * x * x - z), .06), dlo = poly(d.dlo);
  sh.cut('paint', wsG, 'glass', (x, y, z) => z < zm && y > .6);
  sh.cut('paint', rwG, 'glass', (x, y, z) => z > zm && y > .6);
  const sideG = (x, y, z) => smax(smax(dlo(z, y), C.hr + cant, .03), max(e + C.k - C.B, C.hw + (d.glass.apS ?? ap)), .012);
  sh.cut('paint', sideG, 'glass', (x, y, z) => C_side(f, x, y, z) > -.12);
  if (hi) sh.cut('paint', (x, y, z) => max(smax(smax(dlo(z, y) - .011, C.hr + cant - .003, .03), max(e + C.k - C.B, C.hw + (d.glass.apS ?? ap)) - .011, .012), .003 - C.B), d.trim === 'chrome' ? 'wtrimC' : 'wtrim', (x, y, z) => x > .3 && y > .6); // the frame round the side windows: gloss black or bright
  if (hi) sh.refine(['paint', 'wtrim', 'wtrimC'], show ? 8.5 : 14, show ? .042 : .065, show ? 3 : 2, (x, y) => y > .3); if (!show && hi) { sh.refine(['paint'], 5, .062, 2, (x, y) => y > .26); sh.refine(['paint'], 9, .024, 2, (x, y, z) => y > .3 && (z > f.zr - .5 || z < f.zf + .6)); } if (show) sh.refine(['paint'], 4.2, .085, 2, (x, y) => y > .3);
  if (show) { sh.refine(['glass'], 6, .04, 2); sh.cut('glass', (x, y, z) => -.034 - wsG(x, y, z), 'frit', (x, y, z) => z < zm && C_side(f, x, y, z) < -.03); sh.cut('glass', (x, y, z) => -.026 - rwG(x, y, z), 'frit', (x, y, z) => z > zm && C_side(f, x, y, z) < -.03); }
  if (hi) { const F = show ? [.034, .060, .026, .046] : [.026, .062, .018, .042]; sh.cut('glass', (x, y, z) => -F[1] - wsG(x, y, z), undefined, (x, y, z) => z < zm && C_side(f, x, y, z) < -.03, false); sh.cut('glass', (x, y, z) => -F[3] - rwG(x, y, z), undefined, (x, y, z) => z > zm && C_side(f, x, y, z) < -.03, false);
    sh.frit = i => { sh.at(i); if ((C.B < C.H ? C.bs : C.hs) > -.03) return 0; const z = C.z; return z < zm ? (wsG(C.x, C.y, z) + F[1]) / (F[1] - F[0]) : (rwG(C.x, C.y, z) + F[3]) / (F[3] - F[2]); }; } // the printed band round the screens: solid at the edge, dots thinning out inwards (drawn in the glass shader)
  if (d.apBlack && lod < 2) sh.cut('paint', (x, y, z) => max(C.hr + min(hdr, cant), C.hw < C.hs ? C.hs + .0 - 1 : -1, z - d.apBlack, .004 - C.B), 'pillar', (x, y, z) => { f.ev(x, y, z); return C.H < C.B; });
  if (d.cpBlack) sh.cut('paint', (x, y, z) => smax(poly(d.cpBlack)(z, y), .004 - C.B, .01), 'pillar', (x, y, z) => C_side(f, x, y, z) > -.12);
  if (d.roofg && (lod < 2 || d.floatRoof)) { const rg = poly(d.roofg); sh.cut('paint', (x, y, z) => d.floatRoof ? max(-C.hr - (d.glass.cant + .002), .02 - C.B + C.H) : max(rg(x, z), -C.hr - .05), 'roofg', (x, y, z) => y > d.gy + .15); }
  if (hi && d.floatRoof) sh.refine(['roofg', 'pillar'], 8, .03, 2);
  // rubber seal and wiper cowl along the foot of the glass
  const cw = d.cowlZ ?? (d.ws[0][0] + .25);
  if (lod < 2) sh.cut('paint', (x, y, z) => max(C.B - e - .005 - C.k, C.H - lerp(.05, .012, ss(cw - .12, cw + .1, z)) - C.k, smin(z - cw, dlo(z, y) - .03, .10), .6 - y), 'seal');
  if (lod < 2) for (const b of d.pillars ?? []) { const p = poly(b); sh.cut('glass', (x, y, z) => p(z, y), 'pillar', (x, y, z) => C_side(f, x, y, z) > -.1); }
  sh.guides = d.cuts.filter(c => (c.t === 'drl' || c.t === 'tail') && c.g.line && M[c.m].uv).map(c => ({ t: c.t, line: c.g.line, uv: M[c.m].uv, len: c.g.line.reduce((a, p, i, L) => i ? a + hypot(p[0] - L[i - 1][0], p[1] - L[i - 1][1]) : 0, 0), loop: c.g.line[0][0] === c.g.line.at(-1)[0] && c.g.line[0][1] === c.g.line.at(-1)[1] }));
  for (const c0 of d.cuts) { if ((c0.l ?? 1) < lod && !(lod === 2 && c0.t === 'grille') && !(lod === 2 && c0.t === 'mask' && (c0.m === 'R' || c0.m === 'F'))) continue; let c = c0; if (c.t === 'beam' && hi) continue; if (show && c.t === 'slat' && d.comb) continue; if (lod) { if (SKIP1[c.t] || ((c.t === 'lamp' || c.t === 'tlamp') && c.in)) continue; if (c.in) c = { ...c, in: [...c.in, 'mask'] }; if ((c.t === 'drl' || c.t === 'tail') && c.g.line) c = { ...c, g: stroke(c.g.line, .0105) }; } const m = M[c.m]; if (c.bands) { for (let y = c.bands[0]; y < c.bands[1]; y += c.bands[2]) { sh.cut(c.in, (a, b) => b - y); sh.cut(c.in, (a, b) => abs(b - y) - c.bands[3], c.t); } continue; } if (hi && (c.t === 'drl' || c.t === 'tail')) sh.near(c.in, m.g(c.g), .0, show ? .03 : .12, m.w, show ? 3 : 2); sh.cut(c.in ?? 'paint', m.g(c.g), c.t, m.w); if (show && (c.t === 'lamp' || c.t === 'tlamp')) sh.keepLens(c.t, m.g(c.g)); if (hi && (c.t === 'drl' || c.t === 'tail')) sh.cut(c.in, m.g(c.g), c.t, m.w); }
  if (lod === 1) sh.refine(['paint'], rich ? 11 : 16, .08, 1, (x, y, z) => y > .45 && (z < f.zf + 1.1 || z > f.zr - .5)); if (show) details(sh, d, M); if (hi) sh.refine(['paint'], show ? 12 : 20, show ? .034 : .055, 1, (x, y) => y > .3);
  const joints = []; if (hi) { const A = .62, r = f.Ra + (d.clad ?? 0) + .004, z0 = f.za[0] - r * cos(A), z1 = f.za[1] + r * cos(A), y = f.by + r * sin(A), j = d.joint ?? [.05, .05]; // bumper to wing, front and rear: from the arch towards the lamps
    joints.push({ m: 'S', g: poly([[f.zf - .4, y + j[0] * 4, 0], [z0, y, 0], [z0 + .04, -1, 0], [f.zf - .4, -1, 0]], 0) }, { m: 'S', g: poly([[f.zr + .4, y + j[1] * 4, 0], [z1, y, 0], [z1 - .04, -1, 0], [f.zr + .4, -1, 0]], 0) }); }
  if (hi) for (const s of [...d.seams, ...joints]) { const m = M[s.m]; if (s.w || show) sh.near('paint', m.g(s.g), .0, show ? .055 : .055, m.w); const wh = s.m === 'R' ? (x, y, z) => { f.ev(x, y, z); return z > f.zr - .8 && C.bt < -.02 && C.B < C.H; } : m.w, rest = (s.in ?? []).filter(t => t !== 'paint'); if (rest.length) sh.gap(rest, m.g(s.g), .0021, wh); sh.seam(m.g(s.g), wh, s.w === .0018 ? .0016 : .002);
    if (s.w === .0018) { const p = s.g.pts, sl = (p[1][1] - p[0][1]) / (p[1][0] - p[0][0]), a0 = p[0][0] + .022, a1 = p[1][0] - .022, yb = a => p[0][1] + (a - p[0][0]) * sl; sh.cut('paint', m.g(poly([[a0, yb(a0) + .0042, .003], [a1, yb(a1) + .0042, .003], [a1, yb(a1) + .0105, .003], [a0, yb(a0) + .0105, .003]])), 'hpock', m.w); } } // a finger slot under the flush bar
}

/* ------------------------------------------------------------------ wheels (axis X, outboard +X) */
const LT = { S: [[[1, .88], [.8, 1], [.2, 1], [0, .82], [0, .66], [.2, .53], [.8, .47], [1, .34], [1, .18], [.8, 0], [.2, 0], [0, .12]]], T: [[[0, 1], [1, 1]], [[.5, 1], [.5, 0]]], R: [[[0, 0], [0, 1], [.8, 1], [1, .84], [1, .62], [.8, .48], [0, .48]], [[.5, .48], [1, 0]]], O: [[[.22, 0], [0, .2], [0, .8], [.22, 1], [.78, 1], [1, .8], [1, .2], [.78, 0], [.22, 0]], [[-.12, -.12], [1.12, 1.12]]], M: [[[0, 0], [0, 1], [.5, .38], [1, 1], [1, 0]]],
  L: [[[0, 1], [0, 0], [1, 0]]], Y: [[[0, 1], [.5, .48], [1, 1]], [[.5, .48], [.5, 0]]], N: [[[0, 0], [0, 1], [1, 0], [1, 1]]], K: [[[0, 0], [0, 1]], [[1, 1], [.12, .5], [1, 0]]], I: [[[.5, 0], [.5, 1]]], F: [[[0, 0], [0, 1], [1, 1]], [[0, .52], [.8, .52]]], J: [[[1, 1], [1, .2], [.78, 0], [.22, 0], [0, .2]]], D: [[[0, 0], [0, 1], [.7, 1], [1, .75], [1, .25], [.7, 0], [0, 0]]], A: [[[0, 0], [.5, 1], [1, 0]], [[.2, .34], [.8, .34]]], V: [[[0, 1], [.5, 0], [1, 1]]], Q: [[[.22, 0], [0, .2], [0, .8], [.22, 1], [.78, 1], [1, .8], [1, .2], [.78, 0], [.22, 0]]] };
// raised metal lettering laid on the tail
function badge(buf, f, text, x0, y0, h) {
  const w = h * .82, pit = h * 1.38, hw = h * .072, at = (u, v, o) => { const x = x0 + u, y = y0 + v, z = f.rear(x, y); f.grad(x, y, z); return [x + f.g[0] * o, y + f.g[1] * o, z + f.g[2] * o]; };
  [...text].forEach((ch, k) => { for (const line of LT[ch === 'O' ? 'Q' : ch]) for (let j = 1; j < line.length; j++) { let [x1, y1] = line[j - 1], [x2, y2] = line[j]; const a = [k * pit + x1 * w, y1 * h], b = [k * pit + x2 * w, y2 * h], l = hypot(b[0] - a[0], b[1] - a[1]), ex = (b[0] - a[0]) / l * hw * .9, ey = (b[1] - a[1]) / l * hw * .9, nx = -(b[1] - a[1]) / l * hw, ny = (b[0] - a[0]) / l * hw, L = [];
    for (const [q, s] of [[a, -1], [b, 1]]) L.push([at(q[0] + ex * s + nx, q[1] + ey * s + ny, .0), at(q[0] + ex * s + nx * .75, q[1] + ey * s + ny * .75, .0032), at(q[0] + ex * s - nx * .75, q[1] + ey * s - ny * .75, .0032), at(q[0] + ex * s - nx, q[1] + ey * s - ny, .0)]); put(buf, loft(L, { hard: true, caps: true, styles: [S.black, S.badge, S.black, S.black] }), null, S.badge); } });
}
// our own mark: a plain two part slash
function mark(buf, m, k = 1, st = S.badge) { for (const p of [[[-.010, .022], [.013, .024], [.003, .0012], [-.011, -.003]], [[-.003, .003], [.011, .005], [.002, -.024], [-.004, -.020]]]) put(buf, prism(p.map(([a, b]) => [a * k, b * k]), .005), m, st); }
// Catmull-Rom through 2D points, n pieces per span
const crs = (P, n) => { const o = []; for (let i = 0; i < P.length - 1; i++) { const a = P[max(0, i - 1)], b = P[i], c = P[i + 1], d = P[min(P.length - 1, i + 2)]; for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t; o.push([0, 1].map(q => .5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - 3 * c[q] + d[q] - a[q]) * t3))); } } o.push(P[P.length - 1].slice(0, 2)); return o; };
// tyre section from the inner bead over the tread to the outer bead: bulging sidewalls, round shoulders, a faint crown, grooves cut in.
// v: outer sidewall 0 to .375 (lettering lives there), tread .375 to .75, inner sidewall .75 to 1
function tyreProf(hw, rr, R, sub, gx, lite) {
  const H = R - rr, T = S.tyre, xe = hw - .028, C = [[hw - .024, rr - .004], [hw - .010, rr + .004], [hw + .001, rr + .012], [hw + .005, rr + .30 * H], [hw + .006, rr + .50 * H], [hw + .003, rr + .70 * H], [hw - .004, rr + .86 * H], [hw - .014, rr + .955 * H], [xe, R - .0018]];
  const side = lite ? [C[1], C[2], C[4], C[6], C[7], C[8]] : crs(C, sub); let len = 0; const L = side.map((p, i) => i ? (len += hypot(p[0] - side[i - 1][0], p[1] - side[i - 1][1])) : 0);
  const out = side.map((p, i) => [p[0], p[1], T, L[i] / len * .375]), inn = side.map((p, i) => [-p[0], p[1], T, 1 - L[i] / len * .25]);
  const rc = x => R - .0018 * (x / xe) ** 2, tv = x => .5625 - x / xe * .1875, tr = [], P = (x, dp = 0) => tr.push([x, rc(x) - dp, T, tv(x)]);
  const xs = lite ? [[0, 0]] : [[-xe * .66, 0], [xe * .66, 0], ...(gx.includes(0) ? [] : [[0, 0]])]; for (const g of gx) xs.push([g - .0058, 0], [g - .0042, .0075], [g + .0042, .0075], [g + .0058, 0]);
  xs.sort((a, b) => a[0] - b[0]); for (const [x, dp] of xs) P(x, dp);
  return [...inn, ...tr, ...out.reverse()];
}
// quad strips between closed section loops: every edge is a flat face, except edges marked as fillets, which roll from the face before to the face after
function loftG(loops, styles, fil) {
  const o = { p: [], n: [], i: [], s: [] }, m = loops.length, n = loops[0].length, E = []; let d = 0;
  for (let i = 0; i < m; i++) { const A = loops[min(m - 1, i + 1)], B = loops[max(0, i - 1)], L = loops[i], row = []; let cx = 0, cy = 0, cz = 0; for (const p of L) { cx += p[0] / n; cy += p[1] / n; cz += p[2] / n; }
    for (let j = 0; j < n; j++) { const k = (j + 1) % n, ex = L[k][0] - L[j][0], ey = L[k][1] - L[j][1], ez = L[k][2] - L[j][2], lx = A[j][0] + A[k][0] - B[j][0] - B[k][0], ly = A[j][1] + A[k][1] - B[j][1] - B[k][1], lz = A[j][2] + A[k][2] - B[j][2] - B[k][2];
      let x = ey * lz - ez * ly, y = ez * lx - ex * lz, z = ex * ly - ey * lx; const l = hypot(x, y, z) || 1; x /= l; y /= l; z /= l; row.push([x, y, z]); d += x * ((L[j][0] + L[k][0]) / 2 - cx) + y * ((L[j][1] + L[k][1]) / 2 - cy) + z * ((L[j][2] + L[k][2]) / 2 - cz); } E.push(row); }
  const sg = d < 0 ? -1 : 1;
  for (let j = 0; j < n; j++) { const k = (j + 1) % n, b = o.p.length / 3, f = fil && fil[j];
    for (let i = 0; i < m; i++) { const a = f ? E[i][(j + n - 1) % n] : E[i][j], z = f ? E[i][k] : E[i][j]; o.p.push(...loops[i][j], ...loops[i][k]); o.n.push(a[0] * sg, a[1] * sg, a[2] * sg, z[0] * sg, z[1] * sg, z[2] * sg); o.s.push(styles[j], styles[j]); if (i) { const q = b + i * 2; o.i.push(q - 2, q - 1, q + 1, q - 2, q + 1, q); } } }
  return orient(o);
}
function wheel(buf, d, lod, rim = 0, show = false) {
  const w = rimOf(d, rim), R = d.R, hw = w.hw ?? .118, rr = w.rr ?? R * .735, seg = show ? 64 : [30, 18, 8][lod], T = S.tyre;
  const L2 = { c: [.27, .275, .285], r: .36, m: .6 };
  if (lod === 2) { put(buf, lathe([[-hw * .4, R, T], [hw, R, T], [hw, rr, L2], [hw * .7, .02, L2]], 9), null, T); return; }
  put(buf, lathe(tyreProf(hw, rr, R, show ? 2 : 1, show ? [-.060, -.021, .021, .060] : [], lod), seg), null, T);
  // rim: rolled lip, a machined lip face, the step down to the spokes, barrel and drop centre
  const lip = w.lip ?? w.face, x0 = hw - .016, dk = w.barrel ?? S.hub, wl = w.wideLip ?? .014, inL = w.wideLip ? lip : lod ? dk : w.face;
  put(buf, lathe(!show ? [[x0 - .012, rr + .001, lip], [x0 + .002, rr, lip], [x0 + .004, rr - .005, lip], [x0 - .002, rr - .013, inL], [x0 - wl - .006, rr - .02, inL], [x0 - wl - .007, rr - .021, dk], [-.02, rr - .03, dk], [-hw + .02, rr - .028, dk], [-hw + .012, rr - .004, dk]]
    : [[x0 - .014, rr + .0015, dk], [x0 - .003, rr + .0022, lip], [x0 + .0025, rr + .0005, lip], [x0 + .0042, rr - .0035, lip], [x0 + .0036, rr - .0095, lip], [x0 + .0005, rr - .0125, inL], [x0 - .004, rr - .0145, inL], [x0 - wl - .004, rr - .0185, inL], [x0 - wl - .008, rr - .0215, dk], [x0 - wl - .03, rr - .026, dk], [-.02, rr - .034, dk], [-hw + .02, rr - .030, dk], [-hw + .013, rr - .012, dk], [-hw + .010, rr - .002, dk]], seg), null, dk, false, .8);
  // spokes
  const n = w.n, ri = w.ri ?? .045, ro = rr - .012 - (w.roD ?? 0), nb = n * w.blades.length, xmin = .036;
  const rows = w.rows ? (lod ? 7 : w.rows) : lod ? 3 : 0, TS = show ? (nb > 16 ? [0, .05, .14, .30, .50, .70, .86, .95, 1] : [0, .03, .08, .16, .28, .42, .56, .70, .82, .91, .96, 1]) : nb > 16 ? [0, .10, .36, .68, .92, 1] : [0, .06, .18, .38, .60, .80, .93, 1];
  const pk = !lod && w.pocket && (show || nb <= 6);
  for (let i = 0; i < n; i++) for (const b of w.blades) {
    const loops = [], a0 = i / n * 2 * PI + (w.phase ?? 0), tw = (b.tw ?? 0), N = rows || TS.length;
    for (let q = 0; q < N; q++) {
      const t = rows ? (w.rows ? w.ts(q / (rows - 1)) : q / (rows - 1)) : TS[q], r = rows ? lerp(ri, ro, t) : lerp(ri - .004, ro + .004, t), a = a0 + b.a(t), ca = cos(a), sa = sin(a), pt = (s, x) => [x + s * tw, r * ca - s * sa, r * sa + s * ca];
      let W = b.w(t, r) / 2; const xf0 = x0 + w.face0 + w.dish(t), th = lerp(.05, .028, t);
      if (lod || w.rows) { const xf = xf0, be = min(.006, W * .4); loops.push([pt(-W, xf - be), pt(-W + be, xf), pt(W - be, xf), pt(W, xf - be), pt(W * .72, xf - th), pt(-W * .72, xf - th)]); continue; }
      W += .010 * Math.exp(-t * 15) + .011 * Math.exp(-(1 - t) * 16); if (w.blades.length === 1) W = min(W, PI * r / n * .94);
      const xf = max(xmin, xf0), D = lerp(.060, .034, t), xb = min(xf - .010, max(.027, xf - D)), ch = min(show ? .0036 : .0032, W * .32), sd = ch * 2.4, bk = .66;
      if (pk) { const pw = max(.0008, W - ch - .0052 - min(.008, W * .22)), pd = min(.0075, pw * 1.1) * ss(0, .10, t) * (1 - ss(.88, .99, t)), sl = min(pw * .6, .003);
        loops.push([pt(-W * bk, xb), pt(-W, xf - sd), pt(-W + ch, xf), pt(-pw, xf), pt(-pw + sl, xf - pd), pt(pw - sl, xf - pd), pt(pw, xf), pt(W - ch, xf), pt(W, xf - sd), pt(W * bk, xb)]); }
      else loops.push([pt(-W * bk, xb), pt(-W, xf - sd), pt(-W + ch, xf), pt(W - ch, xf), pt(W, xf - sd), pt(W * bk, xb)]);
    }
    if (lod || w.rows) { const st = [w.face, w.face, w.face, w.side, w.side, w.side]; st[1] = w.face; st[3] = w.side; put(buf, loft(loops, { hard: true, styles: [w.face, w.face, w.face, w.side, w.side, w.side] }), null, w.side); continue; }
    const pf = w.pocketS ?? w.side;
    put(buf, pk ? loftG(loops, [w.side, w.face, w.face, pf, pf, pf, w.face, w.face, w.side, w.side], [0, 1, 0, 0, 0, 0, 0, 1, 0, 0]) : loftG(loops, [w.side, w.face, w.face, w.face, w.side, w.side], [0, 1, 0, 1, 0, 0]), null, w.side);
  }
  if (!lod && !w.rows) { const xr = max(xmin, x0 + w.face0 + w.dish(1)), r1 = rr - (show ? .0150 : .014); put(buf, lathe([[xr - .034, ro - .010, w.side], [xr - .004, ro - .007, w.side], [xr, ro - .003, w.face], [xr + .0005, r1, w.face]], seg), null, w.side); }
  // hub: a face for the nuts, a cap with our mark
  const hx = max(xmin, x0 + w.face0 + w.dish(0)), cap = w.cap ?? S.black, hr = max(ri + .014, .062);
  if (lod) { put(buf, lathe([[hx - .05, ri + .022, w.side], [hx - .006, ri + .018, w.side], [hx, ri + .012, w.side], [hx + .001, .031, w.cap ?? w.side], [hx + .005, .029, w.cap ?? w.side], [hx + .007, 0, w.cap ?? w.side]], 10), null, w.side); put(buf, lathe([[-.005, rr - .03, S.deep], [-.005, .05, S.deep]], 20), null, S.deep); return; }
  put(buf, lathe([[hx - .058, hr + .012, w.side], [hx - .008, hr + .008, w.side], [hx - .0015, hr + .004, w.face], [hx, hr, w.face], [hx - .0005, .033, w.face], [hx - .004, .0322, S.deep], [hx - .004, .0305, S.deep], [hx + .0035, .0300, cap], [hx + .0062, .0275, cap], [hx + .0072, .019, cap], [hx + .0078, 0, cap]], show ? 48 : 20), null, w.side);
  mark(buf, M4(hx + .0066, 0, 0), .62, S.chrome);
  const na = (n % 5 === 0 ? PI / 5 : .3) + (w.phase ?? 0), nr = .046;
  for (let i = 0; i < 5; i++) { const a = i / 5 * 2 * PI + na, m = M4(hx - .0095, nr * cos(a), nr * sin(a), a * 1.7);
    put(buf, lathe([[.0100, .0118, w.side], [.0092, .0112, S.deep], [.0015, .0106, S.deep], [.0015, 0, S.deep]], show ? 14 : 6), m, S.deep);
    put(buf, lathe(show ? [[.0015, .0082, S.chrome], [.0085, .0082, S.chrome], [.0102, .0066, S.chrome], [.0106, .0042, S.chrome], [.0106, 0, S.chrome]] : [[.0015, .0082, S.chrome], [.0095, .0078, S.chrome], [.0106, .0045, S.chrome], [.0106, 0, S.chrome]], 6), m, S.chrome); }
  if (w.aero) { const st = w.aero; put(buf, lathe([[hx - .012, .075, st], [x0 + w.face0 + w.dish(.62) - .008, w.aeroR ?? .17, st], [x0 + w.face0 + w.dish(.62) - .02, w.aeroR ?? .17, st]], seg), null, st); }
  // valve
  put(buf, lathe([[-.02, .0042, S.trim], [.016, .0036, S.trim], [.018, .0024, S.satin], [.024, .0022, S.satin], [.024, 0, S.satin]], show ? 8 : 5), M4(x0 - .034, (rr - .030) * cos(.62), (rr - .030) * sin(.62), .0, 0, .35), S.trim);
  if (show) { // bead ring and rim protector stand a little proud
    for (const u of [.10, .80]) { const r = lerp(rr, R, u), x = u < .5 ? hw - .0005 : hw + .0005; put(buf, lathe([[x - .001, r + .0022, T, .02], [x + .0016, r + .0008, T, .02], [x + .0016, r - .0008, T, .02], [x - .001, r - .0022, T, .02]], seg), null, T); } }
  // vented disc: two friction rings with the air gap between, worn bands on the face, drilled; then the bell
  const rd = discR(w, R), DS = S.disc, D1 = { c: [.30, .295, .29], r: .40, m: .8 }, D2 = { c: [.46, .455, .45], r: .26, m: .88 }, D3 = { c: [.20, .17, .15], r: .55, m: .6 }, BL = { c: [.035, .036, .04], r: .38, m: .7 };
  put(buf, lathe([[-.036, .075, S.hub], [-.036, rd, S.hub], [-.026, rd, S.deep], [-.026, rd - .012, S.deep], [-.017, rd - .012, S.deep], [-.017, rd, DS], [-.0062, rd, D1], [-.006, rd - .004, D2], [-.006, rd - .058, D1], [-.006, rd - .070, D3], [-.006, rd - .078, BL], [-.002, rd - .084, BL], [.016, rd - .090, BL], [.022, rd - .094, BL], [.024, .034, BL]], show ? 64 : 28), null, DS, false, .8);
  { const H = { p: [], n: [], i: [] }, nh = show ? 36 : 16, sides = show ? 8 : 5; for (let i = 0; i < nh * 3; i++) { const a = i / (nh * 3) * 2 * PI + (i % 3) * .045, r = lerp(rd - .062, rd - .013, (i % 3) / 2), cy = r * cos(a), cz = r * sin(a), b = H.p.length / 3; H.p.push(-.0054, cy, cz); H.n.push(1, 0, 0); for (let k = 0; k < sides; k++) { const t = k / sides * 2 * PI; H.p.push(-.0054, cy + .0032 * cos(t), cz + .0032 * sin(t)); H.n.push(1, 0, 0); H.i.push(b, b + 1 + k, b + 1 + (k + 1) % sides); } } put(buf, orient(H), null, S.holes); }
  if (show) for (let i = 0; i < 10; i++) { const a = i / 10 * 2 * PI, r = rd - .086; put(buf, lathe([[0, .0052, S.satin], [.004, .0048, S.satin], [.0045, 0, S.satin]], 6), M4(.008, r * cos(a), r * sin(a)), S.satin); }
}
const discR = (w, R) => min(.196, (w.rr ?? R * .735) - .058);
// seven rims that fit every car; paint flag 1 = takes the rim colour
const rimS = (c, r = .24, m = 1, p = 1) => ({ c, r, m, p }), RF = rimS([.42, .43, .45], .2), RS = rimS([.20, .205, .215], .32), POL = { c: [.66, .67, .69], r: .11, m: 1 };
const RIMS = [null,
  { n: 14, ri: .058, face0: -.006, dish: t => -.030 + .030 * t * t, face: RF, side: RS, lip: POL, blades: [-1, 1].map(s => ({ a: t => s * lerp(-.20, .24, t), w: t => lerp(.013, .010, t) })) },
  { n: 5, ri: .055, face0: -.006, dish: t => -.082 + .012 * t, face: RF, side: RS, lip: POL, wideLip: .066, roD: .010, blades: [{ a: () => 0, w: t => lerp(.052, .066, t * t) }] },
  { n: 26, ri: .105, face0: -.004, dish: t => -.004 - .010 * t, face: RF, side: RS, blades: [{ a: t => .16 * t, w: t => lerp(.017, .034, t), tw: .22 }], aero: RF, aeroR: .112 },
  { n: 6, ri: .046, face0: -.004, dish: t => -.036 + .036 * t * t, face: RF, side: RS, blades: [-1, 1].map(s => ({ a: t => s * .21 * ss(.30, 1, t), w: t => lerp(.040, .022, ss(.1, .7, t)) })) },
  { n: 22, ri: .050, face0: -.004, dish: t => -.040 + .040 * t * t, face: RF, side: RS, blades: [{ a: () => 0, w: t => lerp(.0095, .0105, t) }] },
  { n: 9, ri: .046, face0: -.004, dish: t => -.026 + .024 * t, face: RF, side: RS, blades: [{ a: t => .42 * t * t, w: t => lerp(.026, .064, t), tw: .16 }] },
  { n: 12, ri: .070, face0: -.012, dish: t => -.030 * (1 - t) + .010 * sin(t * PI), face: RF, side: RS, lip: POL, cap: POL, rows: 15, ts: v => v < .15 ? v / .15 * .47 : v > .85 ? .81 + (v - .85) / .15 * .19 : .64 - .17 * cos((v - .15) / .70 * PI), blades: [{ a: () => 0, w: (t, r) => { const p = 2 * PI * r / 12 + .001, h = (t - .64) / .17; return p - (abs(h) < 1 ? .050 * sqrt(1 - h * h) : 0); } }] },
];
const rimOf = (d, rim) => rim ? { ...RIMS[rim], hw: d.wheel.hw, rr: d.wheel.rr, rearW: d.wheel.rearW, caliper: d.wheel.caliper } : d.wheel;
// monobloc caliper: lobes over the pistons, scalloped under them, round ends, a bridge over the disc, piston caps, pins and our mark
function caliper(buf, d, show = false) {
  const w = d.wheel, rd = discR(w, d.R), loops = [], st = w.caliper, n = show ? 30 : 14, dk = { c: st.c.map(v => v * .55), r: .5, m: st.m ?? 0 };
  const boss = t => Math.exp(-(((t - .24) / .11) ** 2)) + Math.exp(-(((t - .76) / .11) ** 2)), mid = t => Math.exp(-(((t - .5) / .10) ** 2));
  for (let i = 0; i <= n; i++) { const t = i / n, a = PI / 2 + (t - .5) * 1.12, e = 1 - .30 * abs(2 * t - 1) ** 6, bo = boss(t), r1 = rd + .014 * (.75 + .25 * e), r0 = rd - .060 * e - .006 * bo + .007 * mid(t), x1 = (.019 + .0045 * bo - .002 * mid(t)) * (.85 + .15 * e), x0 = -.054;
    const P = (x, r) => [x, r * cos(a), r * sin(a)]; loops.push([P(x1 - .011, r1), P(x1 - .002, r1 - .010), P(x1, r1 - .016), P(x1, r0 + .014), P(x1 - .003, r0 + .005), P(x1 - .010, r0), P(.006, r0 + .003), P(.004, rd + .004), P(-.040, rd + .004), P(x0, rd - .020), P(x0, r1 - .006), P(x0 + .008, r1)]); }
  const g = loftG(loops, [st, st, st, st, st, dk, dk, dk, dk, dk, st, st], [0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0]); put(buf, g, null, st);
  for (const i of [0, n]) { const l = loops[i], c = [0, 1, 2].map(k => l.reduce((s, p) => s + p[k], 0) / l.length), o = { p: [...c], n: [], i: [] }; for (const p of l) o.p.push(...p); const a = PI / 2 + (i ? .56 : -.56), nn = [0, -sin(a) * (i ? 1 : -1), cos(a) * (i ? 1 : -1)]; for (let k = 0; k <= l.length; k++) o.n.push(...nn); for (let k = 0; k < l.length; k++) o.i.push(0, 1 + k, 1 + (k + 1) % l.length); put(buf, orient(o), null, st); }
  const rm = rd - .028, at = (t, x, r) => { const a = PI / 2 + (t - .5) * 1.12; return M4(x, r * cos(a), r * sin(a), 0, 0, 0); };
  for (const t of [.24, .76]) put(buf, lathe(show ? [[-.002, .0185, st], [.0012, .0180, st], [.0020, .0160, dk], [.0012, .0150, dk], [.0012, .0125, st], [.0026, .0115, st], [.0030, 0, st]] : [[-.002, .018, st], [.0015, .017, st], [.0022, .013, dk], [.0028, 0, st]], show ? 24 : 10), at(t, .0225, rm), st);
  { const m = M4(.0178, 0, rm + .002); for (const p of [[[-.006, .028], [.009, .030], [.003, .001], [-.010, -.004]], [[-.004, .004], [.010, .006], [.002, -.030], [-.004, -.024]]]) put(buf, prism(p.map(([a, b]) => [a * .8, b * .8]), .0022), m, S.badge); }
  // bridge pins and the bleed nipple
  for (const t of show ? [.30, .5, .70] : [.5]) put(buf, lathe([[-.034, .0042, S.satin], [.012, .0042, S.satin], [.014, .003, S.satin], [.014, 0, S.satin]], show ? 10 : 5), at(t, 0, rd + .0125), S.satin);
  if (show) { put(buf, lathe([[0, .004, S.satin], [.010, .0036, S.satin], [.012, .0022, S.trim], [.018, .0022, S.trim], [.018, 0, S.trim]], 8), at(.06, -.02, rd + .006).multiply(M4(0, 0, 0, 0, 0, PI / 2)), S.satin); for (const t of [.07, .93]) put(buf, lathe([[0, .0075, S.satin], [.0045, .0068, S.satin], [.005, 0, S.satin]], 6), at(t, .0165, rd - .004), S.satin); }
}

/* ------------------------------------------------------------------ add-on parts */
function plate(buf, f, y, rear, tilt, show) {
  const z = rear ? f.rear(0, y) : f.front(0, y), sg = rear ? 1 : -1, zz = max(rear ? f.rear(.2, y + .05) : -f.front(.2, y + .05), rear ? f.rear(.2, y - .05) : -f.front(.2, y - .05), rear ? z : -z) * sg;
  const m = M4(0, y, zz + sg * .010, 0, rear ? 0 : PI, 0).multiply(M4(0, 0, 0, tilt ?? 0));
  put(buf, rbox(.516, .124, .012, .005, 1), m, S.trim);
  const u0 = .002, u1 = .498, v0 = .004, v1 = .246, g = { p: [-.252, -.056, .0072, .252, -.056, .0072, .252, .056, .0072, -.252, .056, .0072], n: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], u: [u0, v0, u1, v0, u1, v1, u0, v1], i: [0, 1, 2, 0, 2, 3] };
  put(buf, g, m, S.plate);
  if (show) { for (const x of [-.205, .205]) put(buf, lathe([[0, .0065, S.satin], [.0022, .0055, S.satin], [.0028, 0, S.satin]], 12), m.clone().multiply(M4(x, 0, .0070, 0, -PI / 2, 0)), S.satin); for (const y of [-.0585, .0585]) put(buf, rbox(.512, .007, .008, .003, 2), m.clone().multiply(M4(0, y, .0065)), S.black); for (const x of [-.2545, .2545]) put(buf, rbox(.007, .122, .008, .003, 2), m.clone().multiply(M4(x, 0, .0065)), S.black); }
  else { for (const y of [-.0585, .0585]) put(buf, box(.512, .007, .008), m.clone().multiply(M4(0, y, .0065)), S.black); for (const x of [-.2545, .2545]) put(buf, box(.007, .122, .008), m.clone().multiply(M4(x, 0, .0065)), S.black); }
  if (rear) for (const x of [-.13, .13]) { put(buf, box(.052, .012, .020), m.clone().multiply(M4(x, .078, .004)), S.trim); put(buf, box(.040, .003, .012), m.clone().multiply(M4(x, .0715, .006)), S.plamp); } // two lamps over the rear plate
}
// a small lens lying on the tail: reflectors, reversing lamp, rear fog lamp
function pad(buf, f, x0, x1, y, h, st, o = .0016) { // x is measured round the corner, as the tail cuts are
  const g = { p: [], n: [], i: [] }, n = 3, zc = f.zr - 1, at = (u, yy) => { let a0 = 0, a1 = 1.45, x = 0, z = 0; for (let k = 0; k < 14; k++) { const a = (a0 + a1) / 2, t = f.cast(0, yy, zc, sin(a), 0, cos(a), 1.6, 9); x = sin(a) * t; z = zc + cos(a) * t; if (x + .9 * (f.zr - f.tail(yy) - z) < u) a0 = a; else a1 = a; } return [x, z]; };
  for (let i = 0; i <= n; i++) { const u = lerp(x0, x1, i / n), sg = u < 0 ? -1 : 1; for (const yy of [y, y + h]) { const [x, z] = at(abs(u), yy); f.ev(x, yy, z); f.grad(x, yy, z); const [a, b, c] = f.g; g.p.push((x + a * o) * sg, yy + b * o, z + c * o); g.n.push(a * sg, b, c); } if (i) { const q = i * 2; g.i.push(q - 2, q - 1, q, q - 1, q + 1, q); } }
  put(buf, orient(g), null, st);
}
function rearSmall(buf, f, d, show) {
  const yR = d.plates[1][0], rr = d.show?.refl ?? [.86, 1.04, yR - .20], y = rr[2] + .004, w = rr[1] - rr[0];
  if (!show) for (const s of [-1, 1]) pad(buf, f, s * rr[0], s * rr[1], y, .022, S.refl);
  pad(buf, f, rr[0] - .045 - w * .8, rr[0] - .045, y, .022, S.rev); pad(buf, f, -(rr[0] - .045 - w * .8), -(rr[0] - .045), y, .022, S.fog);
}
// thin slab that continues a surface: top(x, t) -> [y, z], half span w
function slab(paintBuf, underBuf, w, topFn, th, { nx = 14, nt = 5, tip = .5, st = S.paint } = {}) {
  const T = [], B = [], E = [], Cc = [];
  for (let i = 0; i <= nx; i++) {
    const x = w * i / nx, a = [], b = []; for (let j = 0; j <= nt; j++) { const t = j / nt, q = topFn(x, t), y = q[0], z = q[q.length - 1], X = q.length > 2 ? q[1] : x, h = lerp(th, .010, t * t); a.push([X, y, z]); b.push([X, y - h, z - .004 * t]); }
    T.push(a); B.push(b.reverse()); E.push([a[nt], [a[nt][0], a[nt][1] - .004, a[nt][2] + .003], b[0]]);
  }
  const fix = (g, dir) => { let s = 0; for (let i = 0; i < g.n.length; i += 3) s += g.n[i] * dir[0] + g.n[i + 1] * dir[1] + g.n[i + 2] * dir[2]; if (s < 0) for (let i = 0; i < g.n.length; i++) g.n[i] = -g.n[i]; return orient(g); };
  put(paintBuf, fix(loft(T, { closed: false }), [0, 1, 0]), null, st, true); put(underBuf, fix(loft(B, { closed: false }), [0, -1, 0]), null, S.trim, true, .5); put(paintBuf, fix(loft(E, { closed: false }), [0, 0, 1]), null, st, true);
  const a = T[nx], b = B[nx].slice().reverse(), g = { p: [], n: [], i: [] }; for (let j = 0; j <= nt; j++) { g.p.push(...a[j], ...b[j]); g.n.push(1, 0, 0, 1, 0, 0); if (j) { const q = j * 2; g.i.push(q - 2, q, q - 1, q - 1, q, q + 1); } }
  put(paintBuf, orient(g), null, st, true);
}
function mirrors(B, f, d, show = false, lod = 0) {
  const [y, z] = d.mirror, x = f.side(y - .05, z) - .01, W = .215, k = d.mirrorS ?? 1, m = M4(x + .052, y + .055, z + .012, 0, -.07, .035, k, k, k), nt = show ? 30 : lod ? 8 : 14, np = show ? 40 : lod ? 10 : 16;
  // one pod: full at the root, rounded off at the tip, domed ahead, cut flat behind
  const sec = t => { const e = (1 - max(0, (t - .42) / .58) ** 3.2) ** .46, r = .80 + .20 * ss(0, .22, t); return [W * t, .060 * e * r * (1 - .10 * t), .100 * (.35 + .65 * e) * r * (1 - .20 * t), .030 + .030 * t * t]; };
  const T = Array.from({ length: nt + 1 }, (_, i) => { const u = i / nt; return u < .4 ? u / .4 * .42 : .42 + .575 * sin((u - .4) / .6 * PI / 2); });
  const pt = (t, a, g = 0) => { const [X, h, D, zb] = sec(t), c = cos(a), q = max(0, sin(a)); return [X, (h + g) * Math.sign(c) * abs(c) ** .82 + .010 * t - .012 * (c < 0 ? q : 0), zb - (D + g) * q ** .78]; };
  const strip = (a0, a1, n, g) => { const o = loft(T.map(t => Array.from({ length: n + 1 }, (_, i) => pt(t, lerp(a0, a1, i / n), g))), { closed: false }); let q = 0; for (let i = 0; i < o.n.length; i += 3) q -= o.n[i + 2]; if (q < 0) for (let i = 0; i < o.n.length; i++) o.n[i] = -o.n[i]; return orient(o); };
  const cutA = 2.02, n1 = Math.round(np * .62); put(B.paint, strip(0, cutA, n1), m, S.paintM, true); put(B.multi, strip(cutA, PI, np - n1), m, S.black, true);
  // back: bezel, then the glass a little deeper
  const ring = (t, s, dz) => { const [X, h, , zb] = sec(t), xc = W * .50; return [[xc + (X - xc) * s, h * s + .010 * t, zb + dz], [xc + (X - xc) * s, -h * s + .010 * t, zb + dz]]; }, face = (s, dz, st) => { const o = { p: [], n: [], i: [] }; T.forEach((t, i) => { for (const q of ring(t, s, dz)) { o.p.push(...q); o.n.push(-.14, 0, 1); } if (i) { const b = i * 2; o.i.push(b - 2, b - 1, b, b - 1, b + 1, b); } }); put(B.multi, orient(o), m, st, true); };
  face(1, -.0005, S.black); face(.90, .0008, S.mirror);
  if (!lod) { const L = [], ns = show ? 18 : 7; for (let i = 0; i <= ns; i++) { const t = lerp(.30, .955, i / ns), w = .040 * (.35 + .65 * sin(i / ns * PI)); L.push([pt(t, cutA - .075 - w, .0004), pt(t, cutA - .075 - w * .7, .0022), pt(t, cutA - .075 + w * .7, .0022), pt(t, cutA - .075 + w, .0004)]); } put(B.multi, loft(L, { hard: true, caps: true }), m, S.amber, true);
    if (show) put(B.multi, lathe([[-.002, .007, S.black], [.003, .0062, S.proj], [.0045, 0, S.proj]], 14), m.clone().multiply(M4(W * .5, -.052, -.012, 0, 0, -PI / 2)), S.proj, true); }
  const n = lod ? 6 : show ? 20 : 8, P = [x - .02, y - .030, z + .020], Q = [x + .105, y + .012, z + .004], loop = (p, a, b) => Array.from({ length: n }, (_, i) => { const t = i / n * 2 * PI; return [p[0], p[1] + a * sin(t), p[2] + b * cos(t)]; }), mid = q => [0, 1, 2].map(i => lerp(P[i], Q[i], q) - (i === 1 ? .010 * sin(q * PI) : 0));
  put(B.multi, loft(show ? [0, .2, .4, .6, .8, 1].map(q => loop(mid(q), lerp(.014, .010, q), lerp(.050, .030, sin(q * PI / 2)))) : [loop(P, .013, .048), loop(Q, .011, .030)]), null, S.black, true);
}
// third brake light: a bar inside the top of the rear screen
function highBrake(buf, f, d) { const [a, b] = d.rw, yT = min(b[1], f.roof(b[0])) - max(d.glass.rtop ?? .06, 0) - .034, t = min(.86, (yT - a[1]) / (b[1] - a[1])), z = lerp(a[0], b[0], t), y = lerp(a[1], b[1], t), sl = atan2(b[1] - a[1], a[0] - b[0]); put(buf, box(.30, .020, .030), M4(0, y - .012, z - .030, sl - PI / 2), S.black); put(buf, box(.27, .009, .004), M4(0, y - .012 + .014 * cos(sl), z - .030 + .014 * sin(sl), sl - PI / 2), S.brake); }
function shelf(buf, f, d) { const z0 = (d.rear ?? d.seat[0]) + (d.rear ? .50 : .52), z1 = f.zr - .20, y = d.gy - .062, n = 6, L = []; for (let i = 0; i <= n; i++) { const z = lerp(z0, z1, i / n), w = max(.3, f.side(y, z) - .05); L.push([[-w, y, z], [w, y, z], [w, y - .03, z], [-w, y - .03, z]]); } put(buf, loft(L, { hard: true, caps: true }), null, S.seat); put(buf, rbox(1.44, y - .28, .03, .01, 1), M4(0, (y + .28) / 2, z0 + .02), S.seat); }
function wipersShow(buf, f, d, n = 16) {
  const z0 = d.ws[0][0], on = (x, dz, h) => { const z = z0 + dz + .16 * x * x; f.ev(abs(x), f.up(abs(x), z), z); return [x, f.up(abs(x), z) + h, z]; };
  const bar = (P, w, h, st) => { const L = P.map((p, i) => { const a = P[max(0, i - 1)], b = P[min(P.length - 1, i + 1)], dx = b[0] - a[0], dz = b[2] - a[2], l = hypot(dx, dz), nx = -dz / l, nz = dx / l, W = typeof w === 'function' ? w(i / (P.length - 1)) : w; return [[p[0] - nx * W, p[1] - h, p[2] - nz * W], [p[0] - nx * W * .6, p[1] + h, p[2] - nz * W * .6], [p[0] + nx * W * .6, p[1] + h, p[2] + nz * W * .6], [p[0] + nx * W, p[1] - h, p[2] + nz * W]]; }); put(buf, loft(L, { hard: true, caps: true }), null, st); };
  for (const [xa, xb, xp] of [[-.62, -.04, -.10], [.0, .54, .47]]) { const B = []; for (let i = 0; i <= n; i++) B.push(on(lerp(xa, xb, i / n), .045, .0065)); bar(B, .0022, .005, S.gap); bar(B.map(p => [p[0], p[1] + .008, p[2]]), .0065, .0035, S.trim); const s = xp > xa + .3 ? 1 : -1, A = []; for (let i = 0; i <= 8; i++) { const t = i / 8; A.push(on(lerp(xp, (xa + xb) / 2, t), lerp(-.012, .045, t * t), .019 + .006 * sin(t * PI))); } bar(A, t => lerp(.011, .005, t), .004, S.trim); put(buf, lathe([[-.02, .015, S.trim], [.010, .014, S.trim], [.013, .010, S.trim], [.013, 0, S.trim]], n > 8 ? 18 : 8), M4(A[0][0], A[0][1] - .004, A[0][2], 0, 0, PI / 2), S.trim); }
  for (const x of [-.30, .30]) { const z = z0 - .13 + .16 * x * x, y = f.up(abs(x), z); put(buf, prism([[-.011, -.002], [.011, -.002], [.009, .0055], [-.006, .0065]], .026), M4(x, y, z), S.black); } // washer jets
}
// what stands inside the lamps: projector units with bright bezels behind the clear covers, and a row of LED modules under the tail guide
function lampParts(M, f, d, seg, dn) {
  const V = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0);
  for (const c of d.cuts) if (c.t === 'beam') { const p = c.g.pts, u0 = min(...p.map(q => q[0])), u1 = max(...p.map(q => q[0])), y0 = min(...p.map(q => q[1])), y1 = max(...p.map(q => q[1])), u = (u0 + u1) / 2, y = (y0 + y1) / 2, r = clamp(min(u1 - u0, y1 - y0) * .56, .013, .030);
    let a = .2, b = .98; for (let i = 0; i < 22; i++) { const x = (a + b) / 2, z = f.front(x, y); x + .9 * (z - f.zf - f.nose(y)) < u ? a = x : b = x; } const x = (a + b) / 2, z = f.front(x, y); f.grad(x, y, z); const n = [...f.g]; V.set(n[0] * .35, n[1] * .2, n[2] * .6 - .5).normalize();
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x - n[0] * .038, y - n[1] * .038, z - n[2] * .038), new THREE.Quaternion().setFromUnitVectors(X, V), new THREE.Vector3(1, 1, 1));
    put(M, lathe([[-.020, r * 1.30, S.rib], [.004, r * 1.30, S.rib], [.008, r * 1.24, S.chrome], [.009, r * 1.14, S.chrome], [.002, r * 1.04, S.black], [-.002, r * 1.0, S.black]], seg), m, S.rib, true); const D = []; for (let i = 0; i <= dn; i++) { const t = i / dn * PI / 2; D.push([-.004 + r * .62 * sin(t), max(0, r * cos(t)), i < dn * .45 ? S.proj : S.projHot]); } put(M, lathe(D, seg), m, S.proj, true); }
  if (dn > 5) for (const c of d.cuts) if (c.t === 'tail' && c.g.line) { const L = c.g.line, house = d.cuts.find(q => q.t === 'tlamp' && q.m === c.m)?.g, sq = dn > 5 ? 8 : 4;
    for (let i = 1; i < L.length; i++) { const A = L[i - 1], B = L[i], a0 = max(A[0], .0), len = hypot(B[0] - A[0], B[1] - A[1]), ex = (B[0] - A[0]) / len, ey = (B[1] - A[1]) / len, t0 = A[0] < 0 ? -A[0] / (B[0] - A[0]) : 0, n = max(1, Math.round(len * (1 - t0) / .052));
      for (let k = 0; k < n; k++) for (const o of [-.0135, .0135]) { const t = t0 + (1 - t0) * (k + .5) / n, u = lerp(A[0], B[0], t) - ey * o, y = lerp(A[1], B[1], t) + ex * o; if (u < .035 || (house && house(u, y) > -.009)) continue; put(M, lathe([[-.042, .0098, S.modS], [-.025, .0086, S.modS], [-.0245, .0062, S.mod], [-.0245, 0, S.mod]], sq), along(onEnd(f, 1, u, y)).multiply(M4(0, 0, 0, PI / 4 + atan2(ey, ex))), S.mod, true); void a0; } } }
}
function rails(M, f, d, n) { // roof rails: klit and storm carry them
  const [z0, z1, x] = d.rails, L = []; for (let i = 0; i <= n; i++) { const t = i / n, z = lerp(z0, z1, t), h = .030 * min(1, sin(t * PI) * 5) + .004, y = f.up(x, z); L.push([[x - .013, y - .004, z], [x - .009, y + h, z], [x + .009, y + h, z], [x + .014, y - .004, z]]); }
  put(M, loft(L, { hard: true, caps: true }), null, d.trim === 'chrome' ? S.bright : S.black, true);
}
function fin(B, f, d, m, n) { // shark fin on the roof
  const zt = (d.glass.rz ?? d.rw[1][0]) - .20, L = [], ft = d.floatRoof ? S.black : S.paintA; for (let i = 0; i <= m; i++) { const t = i / m, h = .046 * t, len = lerp(.092, .020, t ** .8), w = lerp(.019, .0045, t ** .7), c = zt + .062 * t, lp = []; for (let k = 0; k < n; k++) { const a = k / n * 2 * PI; const z = c + len * cos(a); lp.push([w * sin(a) * (1 - .25 * cos(a)), (i ? f.roof(c) + h - .003 : f.roof(z) - .006), z]); } L.push(lp); }
  put(d.floatRoof ? B.multi : B.paint, loft(L, { caps: true }), null, ft);
}
// parking sensors: a fine ring and a dished face, flush in the bumpers (the close-up car cuts the discs; here they only get their rings)
function sensors(M, f, d, n, show) {
  const X = d.show ?? {}, yF = d.plates[0][0], yR = d.plates[1][0], RG = { c: [.035, .036, .04], r: .30 };
  for (const [rear, us, y] of [[0, X.sF ?? [.42, .93], X.syF ?? yF], [1, X.sR ?? [.40, .90], X.syR ?? yR - .10]]) for (const u of us) { const p = onEnd(f, rear, u, y), m = along(p, show ? -.0006 : .0002); put(M, lathe(show ? [[.0002, .0152, RG], [.0012, .0140, RG], [.0006, .0128, RG]] : [[.0001, .0155, RG], [.0010, .0140, RG], [.0006, .0126, S.black], [.0002, 0, S.black]], n), m, RG, true); }
}
function exterior(B, f, d) {
  const M = B.multi; wipersShow(M, f, d);
  lampParts(M, f, d, 40, 9);
  fin(B, f, d, 8, 20); sensors(M, f, d, 20, true); if (d.rails) rails(M, f, d, 24);
  // radar panel in the intake, front camera, rear camera
  const gr = d.cuts.find(c => c.t === 'grille').g.pts, gy = (min(...gr.map(p => p[1])) + max(...gr.map(p => p[1]))) / 2; put(M, rbox(.150, .072, .016, .010, 4), M4(0, gy, f.front(.07, gy) + .040), S.black);
  const cam = (y, rear) => { const z = rear ? f.rear(0, y) : f.front(0, y), sg = rear ? 1 : -1; put(M, rbox(.030, .019, .010, .005, 2), M4(0, y, z - sg * .003), S.black); put(M, lathe([[0, .0075, S.black], [.003, .0068, S.proj], [.005, .004, S.proj], [.0055, 0, S.proj]], 18), M4(0, y, z + sg * .001, 0, sg > 0 ? -PI / 2 : PI / 2, 0), S.proj); }; cam(d.plates[0][0] + .092, 0); cam(d.plates[1][0] + .078, 1);
  { const X = d.show ?? {}, t = SPECS[d.id].name.toUpperCase(), [bx, by] = X.badge ?? [.30, d.plates[1][0] + .045]; badge(M, f, t, bx, by, .026); const y = X.markY ?? .70, z = f.front(0, y); f.grad(0, y, z); mark(M, M4(0, y, z - .0005, 0, PI / 2, atan2(f.g[1], -f.g[2])), X.markS ?? 1.1); }
  // flush handles: a satin pull inside each outline
  for (const q of d.seams.filter(q => q.w === .0018)) { const p = q.g.pts, a0 = min(...p.map(v => v[0])) + .012, a1 = max(...p.map(v => v[0])) - .012, y0 = min(...p.map(v => v[1])), y1 = max(...p.map(v => v[1])), sl = (p[1][1] - p[0][1]) / (p[1][0] - p[0][0]), L = [], yc = a => p[0][1] + (a - p[0][0]) * sl; for (let i = 0; i <= 10; i++) { const a = lerp(a0, a1, i / 10), at = (v, o) => { const x = f.side(v, a); f.grad(x, v, a); return [x + f.g[0] * o, v + f.g[1] * o, a + f.g[2] * o]; }, y = yc(a); L.push([at(y + .0050, -.001), at(y + .0046, .0022), at(y + .0030, .0026), at(y + .0022, -.001)]); } put(M, loft(L, { hard: true, caps: true }), null, S.satin, true); }
  // rain sensor and inner mirror
  const zh = d.ws[1][0] - .16, yh = f.up(0, zh); put(M, rbox(.13, .03, .10, .012, 3), M4(0, yh - .062, zh, .5), S.frit); put(M, rbox(.24, .062, .022, .010, 4), M4(0, yh - .105, zh + .05, .1), S.black); put(M, rbox(.225, .048, .004, .002, 2), M4(0, yh - .105, zh + .0625, .1), S.mirror);
}
// ---- the driver: a person, not a shape. q 0 = close-up, 1 = hero, 2 = the middle car
const crsN = (P, n) => { const o = [], D = P[0].length; for (let i = 0; i < P.length - 1; i++) { const a = P[max(0, i - 1)], b = P[i], c = P[i + 1], d = P[min(P.length - 1, i + 2)]; for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t, v = []; for (let q = 0; q < D; q++) v.push(.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - 3 * c[q] + d[q] - a[q]) * t3)); o.push(v); } } o.push(P[P.length - 1]); return o; };
// a limb: points [x, y, z, rx, rz] smoothed, oval rings round them, closed at both ends
function limb(pts, sub, n, ref = [1, 0, 0]) {
  const P = sub > 1 ? crsN(pts, sub) : pts, L = [], m = P.length;
  for (let i = 0; i < m; i++) { const a = P[max(0, i - 1)], b = P[min(m - 1, i + 1)], p = P[i]; let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const tl = hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
    const dt = ref[0] * tx + ref[1] * ty + ref[2] * tz; let ux = ref[0] - dt * tx, uy = ref[1] - dt * ty, uz = ref[2] - dt * tz; const ul = hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul; const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux;
    const e = i === 0 || i === m - 1 ? .35 : 1, ring = []; for (let k = 0; k < n; k++) { const t = k / n * 2 * PI, c = cos(t) * p[3] * e, s = sin(t) * (p[4] ?? p[3]) * e; ring.push([p[0] + ux * c + vx * s, p[1] + uy * c + vy * s, p[2] + uz * c + vz * s]); } L.push(ring); }
  return loft(L, { caps: true });
}
const PERSON = { skin: { c: [.34, .20, .14], r: .62, e: 12 }, hair: { c: [.022, .016, .012], r: .5, e: 12 }, coat: { c: [.060, .075, .095], r: .82, e: 12 }, shirt: { c: [.42, .42, .40], r: .8, e: 12 }, legs: { c: [.022, .026, .034], r: .85, e: 12 }, shade: { c: [.008, .008, .010], r: .08, e: 12 }, shoe: { c: [.012, .012, .013], r: .5, e: 12 }, eye: { c: [.50, .49, .47], r: .25, e: 12 }, iris: { c: [.012, .010, .008], r: .08, e: 12 }, lips: { c: [.20, .085, .07], r: .5, e: 12 }, zip: { c: [.30, .31, .33], r: .35, e: 12 } };
function driver(buf, d, q, wm, wr) {
  const [sz, sy] = d.seat, bx = -.36, f = d.f0 ?? null, roofY = d.roofAt, hd = min(roofY - .135, sy + .72), n = [14, 9, 5][q], sub = [3, 2, 1][q], Z = PERSON;
  const shY = hd - .195, shZ = sz + .235, hipY = sy + .135, hipZ = sz + .10, P = (g, st, m = null) => put(buf, g, m, st);
  // torso: hips, waist, chest, shoulders, neck root
  P(limb([[bx, hipY - .05, hipZ - .02, .165, .11], [bx, hipY + .04, hipZ + .01, .170, .115], [bx, lerp(hipY, shY, .45), lerp(hipZ, shZ, .5), .160, .105], [bx, lerp(hipY, shY, .80), lerp(hipZ, shZ, .86), .185, .110], [bx, shY - .005, shZ, .190, .085], [bx, shY + .035, shZ + .005, .10, .06]], sub, n + 2, [1, 0, 0]), Z.coat);
  { const L = hypot(shY - hipY, shZ - hipZ), ny = (shZ - hipZ) / L, nz = -(shY - hipY) / L; P(limb([.16, .5, .80].map(t => [bx, lerp(hipY, shY, t) + ny * .112, lerp(hipZ, shZ, t) + nz * .112, .0045, .0045]), 1, 4), Z.zip); } // the jacket's zip
  // collar and neck
  P(limb([[bx, shY + .020, shZ - .005, .062, .058], [bx, shY + .055, shZ - .002, .058, .055]], 1, n), Z.shirt); P(limb([[bx, shY + .04, shZ, .047, .05], [bx, hd - .09, sz + .245, .046, .05], [bx, hd - .04, sz + .25, .048, .052]], 1, n), Z.skin);
  // head: rings from chin to crown, flatter in front, hair behind and on top, a nose, glasses
  { const T = [[0, .028, .050, .015], [.10, .054, .078, .045], [.26, .067, .088, .072], [.42, .072, .092, .090], [.56, .076, .088, .100], [.72, .075, .084, .100], [.86, .064, .070, .086], [.95, .042, .046, .058], [1, .006, .008, .010]], R = q === 2 ? T.filter((_, i) => i % 2 === 0) : q ? T : crsN(T, 2), m = q === 2 ? 8 : q ? 12 : 20, L = [], st = [], hy = hd - .118, hz = sz + .25, H = .236;
    for (const [t, w, fr, bk] of R) { const ring = []; for (let k = 0; k < m; k++) { const a = k / m * 2 * PI, c = cos(a), s = sin(a), dep = c > 0 ? fr : bk, nose = q < 2 ? .020 * Math.exp(-(((t - .43) / .07) ** 2)) * max(0, c) ** 14 : 0, brow = .006 * Math.exp(-(((t - .60) / .05) ** 2)) * max(0, c) ** 2;
        ring.push([bx + s * w * (1 - .12 * max(0, c) ** 2), hy + t * H - .012 * max(0, c) * (1 - t), hz - c * abs(c) ** -.18 * dep * (c > 0 ? 1 : 1) - nose - brow]); st.push(t > .70 - .30 * max(0, -c) - (abs(s) > .8 ? .06 : 0) || (c < -.25 && t > .22) ? Z.hair : Z.skin); } L.push(ring); }
    const g = loft(L, { caps: true }); g.s = []; for (let i = 0; i < g.p.length / 3; i++) g.s.push(st[i] ?? (i < st.length + m ? Z.skin : Z.hair)); P(g, Z.skin);
    if (q < 2) { // a face: eyes in their sockets, brows, a mouth
      const ey = hy + .575 * H, ez = hz - .0815, es = q ? 6 : 12;
      for (const s of [-1, 1]) { const m = M4(bx + s * .031, ey - .001, ez, 0, PI / 2 - s * .42, 0, 1, .50, 1); P(lathe([[-.001, .0086, Z.eye], [.0012, .0060, Z.eye], [.0018, 0, Z.eye]], es), Z.eye, m); P(lathe([[.0014, .0050, Z.iris], [.0025, .0022, Z.iris], [.0027, 0, Z.iris]], es), Z.iris, m);
        P(limb([[bx + s * .0195, ey + .0030, ez - .0040, .0030, .0034], [bx + s * .031, ey + .0052, ez - .0052, .0036, .0046], [bx + s * .0425, ey + .0030, ez + .0010, .0030, .0034]], 1, 5), Z.skin); // upper lid
        P(limb([[bx + s * .014, ey + .0150, ez - .0075, .0042, .0030], [bx + s * .032, ey + .0185, ez - .0045, .0048, .0034], [bx + s * .050, ey + .0145, ez + .0060, .0036, .0026]], 1, 5), Z.hair); }
      P(limb([[bx - .024, hy + .262 * H, hz - .0800, .0030, .0034], [bx, hy + .255 * H, hz - .0915, .0042, .0046], [bx + .024, hy + .262 * H, hz - .0800, .0030, .0034]], q ? 1 : 2, 5), Z.lips);
      for (const s of [-1, 1]) P(limb([[bx + s * .074, hy + .40 * H, hz + .012, .006, .012], [bx + s * .081, hy + .50 * H, hz + .016, .008, .017], [bx + s * .076, hy + .60 * H, hz + .014, .005, .010]], 1, 6), Z.skin); } }
  // arms to the wheel at a quarter to three, hands closed round the rim
  const W = new THREE.Vector3();
  for (const s of [-1, 1]) { const a = .22, hl = [s * wr * cos(a), wr * sin(a) * .95, .0]; W.set(...hl).applyMatrix4(wm); const H = [W.x, W.y, W.z], Sh = [bx + s * .175, shY - .035, shZ - .01], E = [bx + s * .262, lerp(Sh[1], H[1], .56) - .085, lerp(Sh[2], H[2], .46) + .015];
    const wri = [lerp(E[0], H[0], .86), lerp(E[1], H[1], .86), lerp(E[2], H[2], .86) + .012];
    { const g = limb([[Sh[0] - s * .02, Sh[1] + .01, Sh[2], .058, .060], [Sh[0], Sh[1] - .01, Sh[2] - .01, .060, .062], [lerp(Sh[0], E[0], .5), lerp(Sh[1], E[1], .5), lerp(Sh[2], E[2], .5), .052, .054], [...E, .047, .049], [lerp(E[0], wri[0], .5), lerp(E[1], wri[1], .5) + .004, lerp(E[2], wri[2], .5), .041, .043], [...wri, .033, .031]], sub, n), dx = wri[0] - E[0], dy = wri[1] - E[1], dz = wri[2] - E[2], l2 = dx * dx + dy * dy + dz * dz;
      g.sw = []; for (let k = 0; k < g.p.length; k += 3) g.sw.push(clamp(((g.p[k] - E[0]) * dx + (g.p[k + 1] - E[1]) * dy + (g.p[k + 2] - E[2]) * dz) / l2, 0, 1)); P(g, Z.coat); } // the forearm follows the hand as the wheel turns
    if (q === 2) { P(swW(limb([[...wri, .03, .03], [H[0], H[1], H[2] + .004, .036, .032]], 1, n)), Z.skin); continue; }
    P(swW(limb([[wri[0], wri[1], wri[2], .028, .024], [lerp(wri[0], H[0], .55), lerp(wri[1], H[1], .55), lerp(wri[2], H[2], .55) + .010, .034, .020], [H[0], H[1] + .004, H[2] + .016, .034, .016]], sub, n)), Z.skin);
    // four fingers over the rim, the thumb along it
    const nf = q ? 1 : 4, T = new THREE.Vector3(); for (let k = 0; k < nf; k++) { const b = a + (nf > 1 ? (k - 1.5) * .105 : 0), R = [], fr = nf > 1 ? .0105 : .034; for (let i = 0; i <= 6; i++) { const t = lerp(-2.3, 1.5, i / 6), rr = wr + .029 * cos(t), zz = .029 * sin(t); T.set(s * rr * cos(b), rr * sin(b) * .95, -zz).applyMatrix4(wm); R.push([T.x, T.y, T.z, nf > 1 ? fr : .012, fr]); } const tan = [-s * sin(b), cos(b), 0]; T.set(...tan).transformDirection(wm); P(swW(limb(R, q ? 1 : 2, q ? 6 : 8, [T.x, T.y, T.z])), Z.skin); }
    { const R = []; for (let i = 0; i <= 3; i++) { const b = a + .14 + i * .085, rr = wr - .020, zz = .022; T.set(s * rr * cos(b), rr * sin(b) * .95, zz).applyMatrix4(wm); R.push([T.x, T.y, T.z, .0125 - i * .0015, .0115 - i * .0015]); } P(swW(limb(R, 1, 6)), Z.skin); } }
  // legs to the pedals
  for (const s of [-1, 1]) { const hp = [bx + s * .085, hipY - .03, hipZ - .03], kn = [bx + s * .135, sy + .175, sz - .37], an = [bx + s * .11, max(.40, sy - .16), sz - .72];
    P(limb([[...hp, .085, .080], [lerp(hp[0], kn[0], .5), lerp(hp[1], kn[1], .5) + .01, lerp(hp[2], kn[2], .5), .078, .072], [...kn, .060, .060], [lerp(kn[0], an[0], .5), lerp(kn[1], an[1], .5), lerp(kn[2], an[2], .5) - .02, .050, .052], [...an, .040, .042]], sub, n), Z.legs);
    if (q < 2) P(limb([[an[0], an[1] - .02, an[2] + .03, .042, .038], [an[0], an[1] - .035, an[2] - .08, .044, .034], [an[0], an[1] + .0, an[2] - .19, .036, .022]], 1, n), Z.shoe); }
}
const dashScreen = (buf, w, h, m, u0, u1) => { put(buf, rbox(w + .012, h + .012, .014, .006, 1), m, S.black); put(buf, { p: [-w / 2, -h / 2, .0074, w / 2, -h / 2, .0074, w / 2, h / 2, .0074, -w / 2, h / 2, .0074], n: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], u: [-u0, .01, -u1, .01, -u1, .99, -u0, .99], i: [0, 1, 2, 0, 2, 3] }, m, S.scr); };
const box = (w, h, d) => prism([[-d / 2, -h / 2], [d / 2, -h / 2], [d / 2, h / 2], [-d / 2, h / 2]], w);
const swW = (g, w = 1) => { g.sw = w; return g; }; // this part turns with the steering wheel
// the cabin. G = the game car: the same room and the same parts as the close-up car, with fewer faces
function cabinShow(buf, f, d, drv = true, G = false) {
  const [sz, sy] = d.seat, bx = -.36, dz = d.dash ?? sz - .82, dy = d.gy - .06, P = (g, m, st, mir) => put(buf, g, m, st, mir);
  const rb = (w, h, q, r, n, warp) => !G ? rbox(w, h, q, r, n, warp) : rbox(w, h, q, r, warp && n > 2 ? 2 : 1, warp), sm = (w, h, q, r, n) => G ? box(w, h, q) : rbox(w, h, q, r, n), N = (a, b) => G ? b : a;
  P(rb(1.5, .04, 2.6, .02, 1), M4(0, .30, sz + .1), S.deep);
  const seat = (x, z, w, rear) => {
    const r2 = rear ? 1 : 2, T = M4(x, sy, z), at = m => T.clone().multiply(m), bk = M4(0, .02, .30, -.30);
    P(rb(w * .60, .13, .50, .045, r2, (a, b, c) => [a, b + .012 * cos(c * 7) - .010 * (a / w * 2) ** 2, c]), at(M4(0, .0, .0, .10)), S.seat2); if (!(G && rear)) for (const s of [-1, 1]) P(rb(w * .24, .17, .53, .055, r2), at(M4(s * w * .40, .018, .0, .10, 0, s * -.18)), S.seat);
    const B = m => T.clone().multiply(bk).multiply(m), taper = (a, b, c) => [a * (1 - .20 * ss(.05, .34, b)), b, c + .035 * ss(-.1, -.30, b) - .02 * ss(.1, .3, b)];
    P(rb(w * (G && rear ? .92 : .56), .60, .10, .04, 5, taper), B(M4(0, .30, .02)), G && rear ? S.seat : S.seat2); if (!(G && rear)) for (const s of [-1, 1]) P(rb(w * .22, .56, .17, .055, r2, (a, b, c) => { const q = taper(a + s * w * .37, b, c); return [q[0] - s * w * .37 + s * 0, q[1], q[2] - .02 * ss(.0, .25, -b)]; }), B(M4(s * w * .37, .29, .0, 0, s * -.22)), S.seat);
    if (!(G && rear)) P(rb(w * .72, .13, .13, .055, r2), B(M4(0, .60, .03)), S.seat); if (!rear) for (const s of [-1, 1]) { P(sm(.004, .50, .004, .002, 1), B(M4(s * w * .262, .29, -.034)), S.seam); P(sm(.004, .004, .44, .002, 1), at(M4(s * w * .30, .072, .0, .10)), S.seam); } if (!rear) for (const y of [.10, .22, .34, .46]) P(sm(w * .46, .0035, .0035, .0015, 1), B(M4(0, y, -.0305)), S.seam);
    P(rb(.25, .18, .085, .04, r2), at(M4(0, .67, .50, -.18)), S.seat); if (!(G && rear)) P(sm(.16, .10, .012, .006, r2), at(M4(0, .67, .455, -.18)), S.seat2); if (!(G && rear)) for (const s of [-1, 1]) P(lathe([[-.06, .006, S.satin], [.06, .006, S.satin]], N(8, 4)), at(M4(s * .06, .575, .478, 0, 0, PI / 2)), S.satin);
    // belt: B pillar to buckle
    const o = x < 0 ? -1 : 1, L = [], A = [o * .235, .60, .40], Z = [-o * .24, .06, .16], nb = N(14, 6); for (let i = 0; i <= nb; i++) { const t = i / nb, p = [lerp(A[0], Z[0], t), lerp(A[1], Z[1], t), lerp(A[2], Z[2], t) - .045 * sin(t * PI)]; L.push([[p[0] - .014, p[1] - .019, p[2]], [p[0] + .014 * o, p[1] + .019, p[2] - .001]]); } if (!rear) { const g = loft(L, { closed: false }); for (let i = 0; i < g.n.length; i += 3) if (g.n[i + 2] > 0) { g.n[i] *= -1; g.n[i + 1] *= -1; g.n[i + 2] *= -1; } P(orient(g), T, S.belt); P(sm(.022, .06, .014, .005, r2), at(M4(-o * .245, .055, .16, 0, 0, o * .3)), S.black); P(sm(.012, .012, .003, .001, 1), at(M4(-o * .245, .085, .1525)), { c: [.4, .01, .01], r: .4 }); }
  };
  seat(bx, sz, .50); seat(-bx, sz, .50); if (d.rear) { seat(-.36, d.rear, .50, 1); seat(.36, d.rear, .50, 1); P(rb(.24, .14, .50, .04, 1), M4(0, sy, d.rear, .10), S.seat); P(rb(.23, .54, .10, .04, 1), M4(0, sy + .30, d.rear + .32, -.30), S.seat); }
  // dashboard: soft upper pad, recessed light line, lower panel
  const nd = N(26, 12), pad = (prof, st, mir) => { const L = []; for (let i = 0; i <= nd; i++) { const x = lerp(-.70, .70, i / nd), b = .10 * (x / .7) ** 2 + .02 * (abs(x) / .7) ** 6, h = -.02 * (x / .7) ** 4 + .024 * Math.exp(-(((x - bx) / .17) ** 4)); L.push(prof.map(([y, z]) => [x, dy + y + h * (y > -.06 ? 1 : 0), dz + z + b])); } P(loft(L, { caps: true }), null, st); };
  pad([[-.075, .24], [-.02, .262], [.004, .235], [.012, .15], [.004, .0], [-.01, -.20], [-.10, -.20], [-.10, .20]], S.seat); pad([[-.088, .235], [-.080, .240], [-.080, .232], [-.088, .228]], S.amb); pad([[-.095, .22], [-.13, .245], [-.20, .235], [-.25, .17], [-.25, .0], [-.10, .0]], S.seat2);
  for (const x of [-.62, -.13, .13, .62]) { P(sm(.115, .026, .012, .008, 1), M4(x, dy - .045, dz + .252 + .10 * (x / .7) ** 2, -.12), S.black); for (const y of [-.006, .006]) P(sm(.100, .0022, .006, .001, 1), M4(x, dy - .045 + y, dz + .258 + .10 * (x / .7) ** 2, -.12), S.satin); }
  const screen = (w, h, m, u0, u1) => { P(sm(w + .012, h + .012, .014, .006, 1), m, S.black); put(buf, { p: [-w / 2, -h / 2, .0074, w / 2, -h / 2, .0074, w / 2, h / 2, .0074, -w / 2, h / 2, .0074], n: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], u: [-u0, .01, -u1, .01, -u1, .99, -u0, .99], i: [0, 1, 2, 0, 2, 3] }, m, S.scr); };
  screen(.27, .095, M4(bx, dy + .045, dz + .205, -.22), .004, .496); screen(.34, .19, M4(.02, dy + .030, dz + .262, -.20), .504, .996);
  // steering wheel, flat bottomed, three spokes; wheel, spokes and paddles turn, the column and its stalks stay
  const sw = { p: [], n: [], i: [] }, a = N(44, 20), b = N(8, 5), fl = y => y < -.135 ? -.135 + (y + .135) * .25 : y; for (let i = 0; i <= a; i++) for (let j = 0; j <= b; j++) { const u = i / a * 2 * PI, v = j / b * 2 * PI, q = .176 + .0145 * cos(v); sw.p.push(q * cos(u), fl(q * sin(u) * .95), .0165 * sin(v)); sw.n.push(cos(v) * cos(u), cos(v) * sin(u), sin(v)); if (i && j) { const k = i * (b + 1) + j; sw.i.push(k - b - 2, k - 1, k, k - b - 2, k, k - b - 1); } }
  const wm = M4(bx, dy + .0, dz + .47, -.38), sat = m => wm.clone().multiply(m); d.swAt = [bx, dy, dz + .47, ...new THREE.Vector3(0, 0, 1).transformDirection(wm).toArray()];
  P(swW(orient(sw)), wm, S.seat); P(swW(rb(.115, .085, .035, .016, 1)), sat(M4(0, .0, .0)), S.seat2); P(swW(sm(.30, .034, .016, .007, 1)), sat(M4(0, .004, -.004)), S.black); P(swW(sm(.032, .12, .014, .006, 1)), sat(M4(0, -.075, -.004)), S.black); for (const s of [-1, 1]) { P(swW(sm(.040, .020, .006, .003, 1)), sat(M4(s * .092, .006, .006)), S.satin); P(swW(sm(.030, .085, .005, .002, 1)), sat(M4(s * .115, .035, -.030, 0, s * .2, 0)), S.satin); P(sm(.13, .016, .016, .006, 1), sat(M4(s * .13, -.005 + s * .012, -.085, 0, 0, s * -.22)), S.black); }
  for (const q of [[[-.004, .017], [.009, .019], [.003, .001], [-.008, -.002]], [[-.003, .003], [.008, .004], [.002, -.019], [-.003, -.015]]]) P(swW(prism(q.map(([z, y]) => [z, y]), .002)), sat(M4(0, 0, .0185, 0, -PI / 2, 0)), S.chrome); P(lathe([[-.24, .034, S.seat], [0, .028, S.seat]], N(18, 8)), sat(M4(0, 0, -.018, 0, -PI / 2, 0)), S.seat);
  // centre console
  P(rb(.21, .24, 1.05, .035, 1), M4(0, sy - .04, sz - .16), S.seat); P(sm(.185, .012, .50, .005, 1), M4(0, sy + .083, sz - .40), S.black); P(rb(.19, .06, .30, .028, 1), M4(0, sy + .105, sz + .12), S.seat2); for (const z of [-.24, -.335]) P(lathe([[-.03, .040, S.deep], [.002, .040, S.satin], [.003, .043, S.satin], [.0, .045, S.satin]], N(28, 10)), M4(-.0, sy + .090, sz + z, 0, 0, PI / 2), S.satin); P(sm(.036, .040, .060, .012, 1), M4(.0, sy + .105, sz - .50), S.satin); for (const s of [-1, 1]) P(sm(.0035, .0035, .96, .001, 1), M4(s * .1055, sy + .055, sz - .16), S.amb);
  // pedals
  for (const [x, w] of [[bx + .13, .05], [bx - .02, .085]]) P(box(w, .10, .012), M4(x, max(.36, sy - .22), sz - .80, -.9), S.satin);
  // door cards
  const z0 = dz + .16, z1 = (d.rear ?? sz + .2) + .30, cards = d.rear ? [[z0, sz + .30], [sz + .36, z1]] : [[z0, z1]], nc = N(14, 7); for (const [q0, q1] of cards) { const L = [], A = []; for (let i = 0; i <= nc; i++) { const z = lerp(q0, q1, i / nc), top = min(f.top(z), d.gy) - .025, X = y => f.side(y, z), xs = [[top, .055], [top - .05, .070], [top - .14, .078], [top - .20, .112], [top - .25, .112], [top - .28, .085], [.36, .085]]; L.push(xs.map(([y, o]) => [X(min(y, d.gy - .06)) - o, y, z])); const x = X(top - .12) - .0805; A.push([[x, top - .118, z], [x - .003, top - .120, z], [x - .003, top - .124, z], [x, top - .126, z]]); }
    const g = loft(L, { closed: false }); let k = 0; for (let i = 0; i < g.n.length; i += 3) k += g.n[i]; if (k > 0) for (let i = 0; i < g.n.length; i++) g.n[i] *= -1; P(orient(g), null, S.seat, true); P(loft(A, { hard: true }), null, S.amb, true); const zm = lerp(q0, q1, .42), yt = min(f.top(zm), d.gy) - .025, x = f.side(yt - .1, zm); P(sm(.012, .022, .13, .005, 1), M4(x - .088, yt - .085, lerp(q0, q1, .30)), S.satin, true); P(lathe([[-.004, .062, S.satin], [.002, .060, S.satin], [.002, .055, S.trim], [.0, 0, S.trim]], N(32, 10)), M4(f.side(.46, zm) - .086, .46, lerp(q0, q1, .25), 0, PI, 0), S.trim, true); }
  if (drv) driver(buf, { ...d, roofAt: f.roof(sz + .25) }, G ? 1 : 0, wm, .176);
}
function cabin(buf, f, d, lite = false) {
  const rb = lite ? (w, h, q, r, n, warp) => rbox(w, h, q, r, 1, warp) : rbox; // the middle car has the same room with fewer faces
  const [sz, sy] = d.seat, bx = -.36, roofY = f.roof(sz + .25), hd = min(roofY - .13, sy + .72);
  const seat = (x, z, wide) => {
    put(buf, rb(wide ?? .50, .16, .52, .06, 1), M4(x, sy - .02, z, .12), S.seat);
    put(buf, rb(wide ?? .47, .60, .14, .06, 2, (a, b, c) => [a * (1 - .18 * ss(.0, .32, b)), b, c]), M4(x, sy + .28, z + .32, -.30), S.seat);
    if (!wide) { put(buf, rb(.27, .17, .09, .04, 1), M4(x, sy + .66, z + .455, -.2), S.seat); if (!lite) put(buf, rb(.22, .5, .03, .01, 1), M4(x, sy + .28, z + .238, -.30), S.seat2); }
  };
  seat(bx, sz); seat(-bx, sz); if (d.rear) { seat(0, d.rear, 1.12); for (const x of [-.34, .34]) put(buf, rb(.24, .13, .08, .035, 1), M4(x, sy + .58, d.rear + .44, -.2), S.seat); }
  const dz = d.dash ?? sz - .82, dy = d.gy - .06;
  put(buf, rb(1.38, .22, .42, .08, 1), M4(0, dy - .08, dz + .02), S.seat); put(buf, rb(1.30, .05, .16, .02, 1), M4(0, dy - .02, dz + .24, .3), S.seat2);
  if (lite) put(buf, rb(.80, .13, .012, .005, 1), M4(-.12, dy + .05, dz + .2, -.25), S.screen); else { dashScreen(buf, .27, .095, M4(bx, dy + .045, dz + .205, -.22), .004, .496); dashScreen(buf, .34, .19, M4(.02, dy + .030, dz + .262, -.20), .504, .996); put(buf, rb(1.30, .006, .008, .002, 1), M4(0, dy - .075, dz + .245), S.amb); }
  put(buf, rb(.22, .22, 1.1, .05, 1), M4(0, sy - .02, sz - .1), S.seat); put(buf, rb(1.5, .04, 2.6, .02, 1), M4(0, .30, sz + .1), S.deep);
  // steering wheel and driver
  const sw = { p: [], n: [], i: [] }, a = lite ? 10 : 16, b = lite ? 3 : 4; for (let i = 0; i <= a; i++) for (let j = 0; j <= b; j++) { const u = i / a * 2 * PI, v = j / b * 2 * PI, q = .172 + .015 * cos(v); sw.p.push(q * cos(u), q * sin(u) * .93, .015 * sin(v)); sw.n.push(cos(v) * cos(u), cos(v) * sin(u), sin(v)); if (i && j) { const k = i * (b + 1) + j; sw.i.push(k - b - 2, k - 1, k, k - b - 2, k, k - b - 1); } }
  const sm = M4(bx, dy + .02, dz + .44, -.38); d.swAt1 = [bx, dy + .02, dz + .44, ...new THREE.Vector3(0, 0, 1).transformDirection(sm).toArray()]; put(buf, swW(orient(sw)), sm, S.seat2); put(buf, swW(rb(.3, .05, .03, .012, 1)), sm, S.seat2);
  driver(buf, { ...d, roofAt: roofY }, lite ? 2 : 1, sm, .172);
}
// dark inner skin of the glasshouse so you never look out through the back of the paint
function headliner(buf, f, d, q) {
  const sh = new Shell(f, q); carve(sh, { ...d, cuts: [], seams: [], clad: 0 }, 1); const { P, N, T } = sh, names = Object.keys(TAG), map = new Map(), st = S.seat;
  const vv = i => { let r = map.get(i); if (r) return r; const o = -.022, x = max(0, P[i * 3] + N[i * 3] * o), y = P[i * 3 + 1] + N[i * 3 + 1] * o, z = P[i * 3 + 2] + N[i * 3 + 2] * o; r = [buf.v(x, y, z, -N[i * 3], -N[i * 3 + 1], -N[i * 3 + 2], st, .6), buf.v(-x, y, z, N[i * 3], -N[i * 3 + 1], -N[i * 3 + 2], st, .6)]; map.set(i, r); return r; };
  const z0 = d.ws[0][0] - .1, z1 = d.rw[0][0] + .05;
  for (let i = 0; i < T.length; i += 4) { const t = names[T[i + 3]]; if (t === 'glass' || t === 'hole') continue; const id = [T[i], T[i + 1], T[i + 2]], y = (P[id[0] * 3 + 1] + P[id[1] * 3 + 1] + P[id[2] * 3 + 1]) / 3, z = (P[id[0] * 3 + 2] + P[id[1] * 3 + 2] + P[id[2] * 3 + 2]) / 3; if (y < .45 || z < z0 || z > z1) continue; const [a, b, c] = id.map(vv); buf.i.push(a[0], c[0], b[0], a[1], b[1], c[1]); }
}

/* ------------------------------------------------------------------ the five cars */
const face = (r, g, b, ro = .25, m = 1) => ({ c: [r, g, b], r: ro, m });
const DARK = face(.045, .047, .052, .3), MACH = face(.56, .57, .59, .2), SILV = face(.36, .37, .39, .26), COP = face(.42, .12, .035, .35, .8), CALD = face(.03, .03, .033, .35, .3), CALR = face(.36, .012, .01, .35, 0), CALY = face(.55, .28, .02, .35, 0);

export const CARS = {};
CARS.lyn = {
  comb: .054, show: { badge: [.36, .765], markY: .684, markS: .95, towR: [.80, .475], syR: .475, sR: [.42, .97], towF: [.56, .555] },
  l: 4.25, w: 1.86, h: 1.50, wb: 2.62, fo: .80, R: .357, gapA: .036, flareW: .20, flare: [.042, .036], track: 1.60, topMin: .6,
  plan: [[-2.1, .82], [-1.31, .882], [-.45, .872], [.35, .868], [1.31, .888], [2.15, .84]],
  sh: [[-2.1, .690], [-1.3, .765], [-.2, .815], [.9, .855], [1.5, .885], [2.15, .915]],
  kc: [[-2.1, .10], [-1.2, .03], [0, .016], [1.4, .024], [2.15, .05]], up: .42, upc: .8, lo: .07,
  scallop: [[-1.5, 0], [-.85, .014], [0, .036], [.7, .026], [1.05, .0], [2, 0]], scy: .50, sch: .15, scTilt: .06,
  top: [[-2.1, .80], [-1.7, .888], [-1.15, .960], [-.6, .985], [.4, 1.0], [1.3, 1.04], [2.15, 1.05]], crown: [[-2.1, .10], [-1.2, .07], [0, .05], [2, .05]],
  ridge: [[-2.1, .0], [-1.6, .016], [-1.0, .012], [-.6, 0], [2, 0]], ridgeX: .62, ridgeW: .15,
  kt: [[-2.1, .16], [-1.0, .10], [0, .06], [1.5, .14], [2.1, .2]],
  nose: [[.14, .07], [.28, .012], [.46, .012], [.64, .0], [.74, .022], [.86, .11], [1.0, .28]], tail: [[.14, .13], [.30, .035], [.50, .0], [.72, .022], [.92, .056], [1.1, .105], [1.4, .24]],
  bowF: [.10, .26], bowR: [.06, .16], kf: .16, kr: .15, under: [[-2.1, .20], [-1.4, .165], [1.2, .165], [2.1, .27]],
  gy: 1.0, gw: [[-1.3, .752], [-.6, .768], [.4, .768], [1.2, .755], [2.0, .70]], tum: .38, tumc: .30, rcrown: .075,
  roof: [[-1.1, 1.40], [-.4, 1.478], [.2, 1.5], [1.0, 1.482], [1.8, 1.422]], ws: [[-1.17, .955], [-.36, 1.468]], rw: [[2.01, 1.02], [1.70, 1.47]],
  wsBow: .15, rwBow: .13, ka: .10, kcp: .16, krf: .10, kws: .22, krw: .08, ku: [[-1, .02], [.8, .03], [1.4, .20], [2.1, .22]],
  sill: [[-2.1, .245], [-1.2, .25], [1.2, .27], [2.1, .30]], glass: { ap: .055, cant: .055, hdr: .05, cp: .12, rtop: .07, rlow: .06, cowl: .03 },
  dlo: [[-1.2, .9, .02], [-1.2, 1.6, .02], [1.1, 1.6, .02], [1.44, 1.46, .05], [1.55, 1.33, .05], [1.12, 1.065, .06], [.9, .9, .02]],
  pillars: [[[.28, .8, 0], [.24, 1.6, 0], [.335, 1.6, 0], [.375, .8, 0]]], apBlack: .05, zMid: .4,
  cuts: [
    { t: 'mask', m: 'F', g: poly([[-1, .655, .02], [.44, .655, .012], [.50, .625, .012], [1.10, .690, .03], [1.34, .775, .02], [.60, .735, .02], [.44, .712, .02], [-1, .712, .02]]) },
    { t: 'lamp', in: ['mask'], m: 'F', g: poly([[.545, .643, .01], [1.09, .703, .02], [1.27, .762, .01], [.61, .722, .01]]) },
    { t: 'drl', in: ['lamp'], m: 'F', g: stroke([[1.29, .762], [.86, .728], [.80, .690], [.52, .655]], .0065) },
    { t: 'beam', in: ['lamp'], m: 'F', l: 0, g: poly([[.90, .690, .006], [.985, .699, .006], [.99, .727, .006], [.905, .719, .006]]) },
    { t: 'beam', in: ['lamp'], m: 'F', l: 0, g: poly([[1.01, .702, .006], [1.085, .712, .006], [1.095, .737, .006], [1.015, .729, .006]]) },
    { t: 'grille', in: ['paint', 'trim'], m: 'F', g: poly([[-1, .27, .02], [.70, .27, .02], [.86, .40, .015], [1.05, .43, .01], [1.10, .545, .015], [.90, .50, .03], [.62, .44, .03], [-1, .44, .02]]) },
    { t: 'slat', in: ['grille'], bands: [.325, .46, .055, .005], l: 0 },
    { t: 'mask', m: 'R', g: poly([[-1, .835, .01], [1.02, .835, .02], [1.30, .885, .01], [1.22, .935, .02], [.6, .915, .03], [-1, .915, .01]]) },
    { t: 'tlamp', in: ['mask'], m: 'R', g: poly([[-1, .845, .01], [1.015, .845, .02], [1.27, .886, .01], [1.20, .925, .02], [.6, .905, .03], [-1, .905, .01]]) },
    { t: 'tail', in: ['tlamp'], m: 'R', g: stroke([[-1, .893], [.64, .893], [.72, .862], [1.02, .862], [1.24, .892]], .0084) },
    { t: 'brake', in: ['tlamp'], m: 'R', g: poly([[.76, .882, .005], [1.02, .882, .005], [1.15, .902, .005], [1.14, .911, .004], [.74, .898, .004]]) },
    { t: 'diff', in: ['paint', 'trim'], m: 'R', g: poly([[-1, .1, .01], [.62, .1, .02], [.70, .33, .03], [.60, .41, .03], [-1, .41, .02]]) },
    { t: 'mask', m: 'R', g: poly([[.86, .32, .02], [1.12, .34, .02], [1.10, .47, .02], [.94, .44, .02]]) },
    { t: 'glow', in: ['trim'], m: 'S', g: poly([[-.86, .222, .004], [.86, .222, .004], [.86, .234, .004], [-.86, .234, .004]]), l: 1 },
  ],
  seams: [
    { m: 'S', g: poly([[-.83, .29, .04], [.31, .30, .03], [.33, 1.0, .0], [.29, 1.6, 0], [-.7, 1.6, .0], [-.92, .92, .05]]) },
    { m: 'S', g: poly([[.31, .30, .03], [.80, .30, .10], [1.03, .74, .16], [1.17, .95, .05], [1.46, 1.32, .05], [1.3, 1.6, 0], [.29, 1.6, 0], [.33, 1.0, 0]]) },
    { m: 'S', in: ['paint'], g: poly([[.09, .795, .012], [.27, .80, .012], [.27, .823, .012], [.09, .818, .012]]), w: .0018 },
    { m: 'S', in: ['paint'], g: poly([[.66, .815, .012], [.84, .82, .012], [.84, .843, .012], [.66, .838, .012]]), w: .0018 },
    { m: 'S', in: ['paint'], g: poly([[1.36, .925, .03], [1.52, .932, .03], [1.52, 1.045, .03], [1.36, 1.038, .03]]), w: .002 },
    { m: 'T', in: ['paint', 'seal'], g: poly([[-1, -1.93, .02], [.45, -1.86, .15], [.70, -1.66, .10], [.735, -1.08, .08], [.70, -.86, .08], [-1, -.86, .02]]) },
    { m: 'H', in: ['paint', 'mask'], g: poly([[-1, .53, .02], [.60, .53, .06], [.70, .72, .1], [.76, .84, .02], [.80, .92, .02], [.72, 1.7, .02], [-1, 1.7, .02]]) },
  ],
  mirror: [1.02, -.72], seat: [-.02, .56], rear: .92, plates: [[.535, 0, 0], [.66, 1, -.06]],
  spoiler: { z0: 1.56, len: .32, th: .055, bow: .06, lift: .006 }, fins: [.14, .42],
  wheel: { n: 5, hw: .118, face0: -.004, dish: t => -.030 + .030 * t * t, ri: .046, face: MACH, side: DARK, caliper: COP,
    blades: [-1, 1].map(s => ({ a: t => s * (.10 + .20 * ss(.15, 1, t)), w: t => lerp(.046, .031, t) })) },
};

CARS.klit = {
  rails: [-.30, 1.55, .60], show: { badge: [.36, .62], markY: .82, markS: 1.7, towR: [.53, .465], syR: .465, sR: [.42, .97], refl: [.62, .80, .455], towF: [.60, .62], syF: .60 },
  l: 4.30, w: 1.85, h: 1.62, wb: 2.66, fo: .80, R: .368, gapA: .040, flareW: .15, flare: [.056, .052], track: 1.60, topMin: .7, yc: .58,
  plan: [[-2.13, .835], [-1.33, .868], [-.4, .858], [.4, .858], [1.33, .872], [2.17, .845]],
  sh: [[-2.13, .880], [-1.2, .925], [0, .948], [1.2, .962], [2.17, .975]],
  kc: [[-2.1, .06], [-1, .024], [0, .018], [1.2, .024], [2.17, .05]], up: .34, upc: .6, lo: .035,
  scallop: [[-1.5, 0], [-.8, .012], [0, .026], [.75, .016], [1.05, 0], [2.2, 0]], scy: .60, sch: .16, scTilt: .02,
  top: [[-2.13, .945], [-1.7, 1.0], [-1.1, 1.045], [-.5, 1.07], [.6, 1.085], [2.17, 1.10]], crown: [[-2.1, .06], [-1.0, .05], [0, .04], [2.1, .04]],
  ridge: [[-2.1, .010], [-1.5, .022], [-1.0, .010], [-.6, 0], [2, 0]], ridgeX: .64, ridgeW: .12,
  kt: [[-2.1, .10], [-1, .08], [0, .06], [1.2, .08], [2.1, .10]],
  nose: [[.18, .09], [.34, .018], [.55, 0], [.75, .004], [.90, .030], [1.02, .12], [1.2, .32]], tail: [[.18, .11], [.36, .025], [.60, 0], [.85, .012], [1.05, .035], [1.3, .08], [1.6, .16]],
  bowF: [.07, .16], bowR: [.045, .11], kf: .15, kr: .13, under: [[-2.1, .25], [-1.4, .205], [1.3, .205], [2.1, .31]],
  gy: 1.09, gw: [[-1.3, .775], [-.6, .785], [.5, .785], [1.4, .775], [2.1, .745]], tum: .20, tumc: .22, rcrown: .045,
  roof: [[-1.1, 1.565], [-.3, 1.612], [.4, 1.62], [1.2, 1.605], [2.1, 1.555]], ws: [[-1.09, 1.045], [-.42, 1.60]], rw: [[2.055, 1.10], [1.87, 1.58]],
  wsBow: .14, rwBow: .10, wsBulge: .02, rwBulge: .012, ka: .08, kcp: .09, krf: .075, kws: .14, krw: .06, ku: [[-1, .02], [1.0, .025], [1.6, .05], [2.1, .06]],
  clad: .055, sill: [[-2.1, .36], [-1.2, .35], [1.2, .35], [2.1, .40]], glass: { ap: .055, cant: .05, hdr: .045, cp: .10, rtop: .06, rlow: .045, cowl: .03 },
  dlo: [[-1.3, 1.0, .02], [-1.3, 1.8, .02], [1.78, 1.8, .02], [1.70, 1.28, .05], [1.36, 1.27, .04], [1.23, 1.125, .04], [1.0, 1.0, .02]], roofg: [[-1, -.9, .02], [2, -.9, .02], [2, 2.4, .02], [-1, 2.4, .02]], floatRoof: 1,
  pillars: [[[.36, .9, 0], [.35, 1.7, 0], [.43, 1.7, 0], [.45, .9, 0]], [[1.16, .9, 0], [1.22, 1.7, 0], [1.27, 1.7, 0], [1.21, .9, 0]]], apBlack: .15, zMid: .4,
  cuts: [
    { t: 'mask', m: 'F', g: poly([[.50, .715, .03], [1.13, .735, .04], [1.20, .89, .04], [.56, .895, .03]]) },
    { t: 'lamp', in: ['mask'], m: 'F', g: poly([[.52, .73, .015], [1.115, .75, .02], [1.175, .877, .02], [.575, .882, .015]]) },
    { t: 'drl', in: ['lamp'], m: 'F', g: stroke([[.552, .754], [1.092, .772], [1.142, .856], [.598, .860], [.552, .754]], .0085) }, // a box frame, front and rear: nobody else has it
    { t: 'beam', in: ['lamp'], m: 'F', l: 0, g: poly([[.62, .79, .01], [.74, .792, .01], [.735, .845, .01], [.63, .845, .01]]) },
    { t: 'beam', in: ['lamp'], m: 'F', l: 0, g: poly([[.92, .775, .01], [1.05, .782, .01], [1.055, .835, .01], [.93, .832, .01]]) },
    { t: 'grille', in: ['paint', 'trim'], m: 'F', g: poly([[-1, .42, .02], [.62, .42, .03], [.70, .545, .03], [-1, .545, .02]]) },
    { t: 'slat', in: ['grille'], bands: [.45, .54, .032, .005], l: 0 },
    { t: 'mask', m: 'R', g: poly([[.50, .74, .03], [1.10, .75, .04], [1.14, 1.0, .04], [.58, 1.0, .03]]) },
    { t: 'tlamp', in: ['mask'], m: 'R', g: poly([[.52, .757, .02], [1.085, .766, .03], [1.12, .985, .03], [.60, .985, .02]]) },
    { t: 'tail', in: ['tlamp'], m: 'R', g: stroke([[.565, .792], [1.052, .802], [1.086, .952], [.632, .952], [.565, .792]], .0133) },
    { t: 'brake', in: ['tlamp'], m: 'R', g: poly([[.69, .838, .006], [.96, .844, .006], [.975, .912, .006], [.715, .912, .006]]) },
    { t: 'diff', in: ['paint', 'trim'], m: 'R', g: poly([[-1, .1, .01], [.52, .1, .02], [.58, .36, .03], [-1, .36, .02]]) },
    { t: 'glow', in: ['trim'], m: 'S', g: poly([[-.84, .262, .004], [.84, .262, .004], [.84, .275, .004], [-.84, .275, .004]]) },
  ],
  seams: [
    { m: 'S', g: poly([[-.78, .375, .04], [.40, .38, .03], [.41, 1.0, 0], [.39, 1.8, 0], [-.7, 1.8, 0], [-.86, 1.0, .05]]) },
    { m: 'S', g: poly([[.40, .38, .03], [.80, .38, .10], [.98, .76, .16], [1.16, 1.04, .05], [1.25, 1.8, 0], [.39, 1.8, 0], [.41, 1.0, 0]]) },
    { m: 'S', g: poly([[.13, .895, .012], [.31, .898, .012], [.31, .922, .012], [.13, .919, .012]]), w: .0018 },
    { m: 'S', g: poly([[.88, .905, .012], [1.05, .908, .012], [1.05, .932, .012], [.88, .929, .012]]), w: .0018 },
    { m: 'S', g: poly([[1.36, .99, .03], [1.52, .993, .03], [1.52, 1.10, .03], [1.36, 1.097, .03]]), w: .002 },
    { m: 'T', g: poly([[-1, -1.98, .02], [.52, -1.92, .12], [.715, -1.72, .08], [.735, -1.0, .08], [.70, -.8, .08], [-1, -.8, .02]]) },
    { m: 'H', g: poly([[-1, .53, .02], [.70, .53, .06], [.80, .74, .02], [.84, 1.0, .02], [.78, 1.9, .02], [-1, 1.9, .02]]) },
  ],
  mirror: [1.10, -.72], seat: [.0, .70], rear: .92, plates: [[.62, 0, 0], [.66, 1, 0]], lampAt: [.74, .81, .74, .88],
  spoiler: { z0: 1.76, len: .30, th: .045, bow: .05, taper: .01, tipDrop: .012, st: 'black' }, fins: [.22],
  wheel: { n: 6, hw: .118, face0: -.004, dish: t => -.018 + .018 * t, ri: .05, face: SILV, side: DARK, caliper: CALD, pocket: 1, blades: [{ a: () => 0, w: t => lerp(.050, .090, t * t) }] },
};
CARS.fjord = {
  trim: 'chrome', show: { badge: [.40, .715], markY: .69, markS: 1.3, towR: [.80, .47], syR: .47, sR: [.42, .96], refl: [.86, 1.04, .375], towF: [.60, .455] },
  l: 4.95, w: 1.90, h: 1.42, grid: { nm: 22, nt: 22, nf: 6, nr: 7 }, wb: 2.98, fo: .90, R: .362, gapA: .036, flareW: .24, flare: [.038, .030], track: 1.63, topMin: .6, yc: .48,
  plan: [[-2.39, .84], [-1.49, .905], [-.5, .892], [.5, .890], [1.49, .908], [2.56, .825]],
  sh: [[-2.39, .655], [-1.4, .735], [-.2, .785], [1.0, .825], [1.8, .860], [2.56, .905]],
  kc: [[-2.4, .10], [-1.3, .032], [0, .016], [1.4, .022], [2.56, .05]], up: .46, upc: .9, lo: .065,
  scallop: [[-1.7, 0], [-1.0, .012], [0, .034], [.8, .024], [1.2, 0], [2.5, 0]], scy: .47, sch: .15, scTilt: .05,
  top: [[-2.39, .725], [-1.95, .805], [-1.4, .875], [-.7, .925], [.4, .945], [1.4, .965], [2.1, .985], [2.56, .985]], crown: [[-2.4, .12], [-1.2, .07], [0, .05], [1.6, .05], [2.5, .07]],
  ridge: [[-2.39, 0], [-1.9, .014], [-1.3, .014], [-.8, 0], [2.5, 0]], ridgeX: .64, ridgeW: .16,
  kt: [[-2.4, .16], [-1.2, .10], [0, .06], [1.4, .10], [2.0, .13], [2.56, .10]],
  nose: [[.14, .10], [.28, .02], [.46, 0], [.60, .012], [.72, .085], [.90, .34]], tail: [[.14, .16], [.30, .05], [.50, .03], [.72, .025], [.90, 0], [.98, -.004], [1.1, .02]],
  bowF: [.12, .28], bowR: [.07, .17], kf: .16, kr: .07, under: [[-2.39, .19], [-1.6, .155], [1.4, .155], [2.5, .28]],
  gy: .97, gw: [[-1.5, .755], [-.8, .775], [.2, .778], [1.2, .745], [2.2, .60]], tum: .44, tumc: .30, rcrown: .085,
  roof: [[-1.4, 1.27], [-.6, 1.375], [.1, 1.42], [.8, 1.395], [1.5, 1.27], [2.1, 1.09], [2.5, .95]], ws: [[-1.36, .885], [-.34, 1.40]], rw: [[2.22, 1.0], [1.02, 1.385]],
  wsBow: .15, rwBow: .10, rwBulge: .035, ka: .11, kcp: .14, krf: .11, kws: .26, krw: .22, ku: [[-1, .02], [1.1, .025], [1.7, .10], [2.3, .16]],
  sill: [[-2.4, .225], [-1.4, .235], [1.4, .25], [2.5, .30]], glass: { ap: .052, cant: .05, hdr: .05, cp: .11, rtop: -.01, rz: 1.00, rlow: .05, cowl: .03 },
  dlo: [[-1.6, .85, .02], [-1.6, 1.6, .02], [1.1, 1.6, .02], [1.45, 1.30, .3], [1.86, 1.085, .02], [1.35, 1.02, .16], [.9, .85, .02]],
  pillars: [[[.24, .8, 0], [.18, 1.6, 0], [.265, 1.6, 0], [.325, .8, 0]], [[1.10, .8, 0], [1.10, 1.6, 0], [1.14, 1.6, 0], [1.14, .8, 0]]], apBlack: .0, zMid: .5, roofg: [[-1, -.28, .05], [.50, -.28, .10], [.47, .86, .10], [-1, .86, .05]],
  cuts: [
    { t: 'mask', m: 'F', g: poly([[-1, .618, .01], [.60, .618, .015], [.70, .578, .012], [1.12, .614, .02], [1.36, .690, .012], [.74, .665, .02], [-1, .648, .01]]) },
    { t: 'lamp', in: ['mask'], m: 'F', g: poly([[-1, .624, .004], [.605, .624, .01], [.705, .586, .008], [1.115, .621, .015], [1.32, .683, .008], [.74, .658, .015], [-1, .642, .004]]) },
    { t: 'drl', in: ['lamp'], m: 'F', g: stroke([[-1, .633], [.66, .633], [.74, .600], [1.06, .630], [1.29, .678]], .0052) },
    { t: 'beam', in: ['lamp'], m: 'F', l: 0, g: poly([[.76, .620, .005], [.84, .628, .005], [.84, .650, .005], [.76, .646, .005]]) },
    { t: 'beam', in: ['lamp'], m: 'F', l: 0, g: poly([[.87, .631, .005], [.95, .640, .005], [.95, .660, .005], [.87, .653, .005]]) },
    { t: 'grille', in: ['paint', 'trim'], m: 'F', g: poly([[-1, .255, .02], [.72, .255, .03], [.86, .355, .04], [-1, .355, .02]]) },
    { t: 'slat', in: ['grille'], bands: [.303, .32, .05, .005], l: 0 },
    { t: 'mask', m: 'F', g: poly([[1.0, .30, .015], [1.08, .31, .015], [1.16, .50, .015], [1.09, .48, .015]]) },
    { t: 'mask', m: 'R', g: poly([[-1, .802, .01], [.62, .802, .015], [.72, .765, .015], [1.06, .79, .02], [1.42, .872, .01], [1.10, .868, .03], [-1, .862, .01]]) },
    { t: 'tlamp', in: ['mask'], m: 'R', g: poly([[-1, .810, .006], [.625, .810, .012], [.725, .774, .01], [1.055, .798, .02], [1.37, .866, .008], [1.10, .860, .03], [-1, .854, .006]]) },
    { t: 'tail', in: ['tlamp'], m: 'R', g: stroke([[-1, .840], [.70, .840], [.78, .795], [1.04, .814], [1.33, .862]], .0077) },
    { t: 'brake', in: ['tlamp'], m: 'R', g: poly([[.82, .820, .004], [1.03, .834, .004], [1.12, .852, .004], [.80, .848, .004]]) },
    { t: 'diff', in: ['paint', 'trim'], m: 'R', g: poly([[-1, .1, .01], [.62, .1, .02], [.74, .36, .04], [-1, .36, .02]]) },
    { t: 'glow', in: ['trim'], m: 'S', g: poly([[-1.02, .205, .004], [1.02, .205, .004], [1.02, .216, .004], [-1.02, .216, .004]]) },
  ],
  seams: [
    { m: 'S', g: poly([[-.92, .28, .04], [.27, .29, .03], [.275, .95, 0], [.22, 1.6, 0], [-.4, 1.6, 0], [-.78, .955, 0], [-.98, .80, .06]]) },
    { m: 'S', g: poly([[.27, .29, .03], [.98, .29, .10], [1.19, .70, .16], [1.27, .92, .05], [1.12, 1.10, .05], [1.12, 1.6, 0], [.22, 1.6, 0], [.275, .95, 0]]) },
    { m: 'S', g: poly([[.02, .755, .011], [.20, .762, .011], [.20, .784, .011], [.02, .777, .011]]), w: .0018 },
    { m: 'S', g: poly([[.84, .792, .011], [1.02, .800, .011], [1.02, .822, .011], [.84, .814, .011]]), w: .0018 },
    { m: 'S', g: poly([[1.62, .865, .02], [1.80, .875, .02], [1.80, .938, .02], [1.62, .928, .02]]), w: .002 },
    { m: 'T', g: poly([[-1, -2.17, .02], [.45, -2.10, .15], [.70, -1.86, .12], [.755, -1.2, .08], [.72, -.98, .08], [-1, -.98, .02]]) },
    { m: 'T', g: poly([[-1, 2.02, .02], [.50, 1.99, .05], [.65, 2.16, .05], [.68, 2.9, .02], [-1, 2.9, .02]]) },
    { m: 'R', g: poly([[-1, .60, .02], [.62, .60, .06], [.72, .765, .01], [.72, 1.3, .01], [-1, 1.3, .02]]) },
  ],
  mirror: [.96, -.86], seat: [-.14, .47], rear: .86, plates: [[.47, 0, 0], [.69, 1, 0]], lampAt: [.76, .63, .78, .82],
  lip: { z0: 2.28, len: .17, th: .022, w: .70, lift: .030, bow: .13 }, fins: [.16, .46],
  wheel: { n: 10, hw: .118, face0: -.004, dish: t => -.014 + .012 * t, ri: .05, face: MACH, side: DARK, caliper: CALD, pocket: 1, blades: [{ a: t => .34 * t * t, w: t => lerp(.020, .058, t), tw: .10 }] },
};
CARS.rav = {
  show: { badge: [.40, .555], markY: .60, markS: 1.0, towR: [.70, .455], syR: .455, sR: [.44, .97], refl: [.90, 1.06, .36], syF: .425, sF: [.42, .76], towF: [.545, .43] },
  l: 4.40, w: 1.95, h: 1.24, wb: 2.60, fo: .92, R: .362, gapA: .024, archS: 1.045, flareW: .26, flare: [.064, .058], track: 1.655, topMin: .5, yc: .42,
  plan: [[-2.22, .84], [-1.3, .908], [-.3, .880], [.4, .882], [1.3, .925], [2.18, .845]],
  sh: [[-2.22, .580], [-1.3, .715], [-.2, .718], [.7, .735], [1.3, .785], [2.18, .845]],
  kc: [[-2.2, .10], [-1.2, .05], [0, .018], [1.2, .035], [2.18, .05]], up: .52, upc: .8, lo: .10,
  scallop: [[-1.5, 0], [-.8, .020], [.1, .052], [.7, .042], [.98, 0], [2.2, 0]], scy: .42, sch: .15, scTilt: .10,
  top: [[-2.22, .630], [-1.8, .722], [-1.3, .788], [-.6, .826], [.4, .850], [1.2, .885], [1.8, .915], [2.18, .915]], crown: [[-2.2, .10], [-1.3, .05], [-.2, .05], [1.2, .06], [2.1, .08]],
  ridge: [[-2.22, .0], [-1.75, .034], [-1.28, .066], [-.8, .030], [-.3, 0], [2, 0]], ridgeX: .68, ridgeW: .16,
  kt: [[-2.2, .16], [-1.3, .10], [-.2, .08], [1.2, .17], [1.8, .15], [2.18, .10]],
  nose: [[.10, .09], [.22, .008], [.36, .0], [.50, .025], [.60, .09], [.74, .34]], tail: [[.12, .20], [.28, .09], [.46, .056], [.68, .023], [.84, 0], [.93, -.006], [1.0, .02]],
  bowF: [.14, .32], bowR: [.07, .17], kf: .15, kr: .06, under: [[-2.2, .145], [-1.4, .125], [1.0, .125], [2.18, .25]],
  gy: .87, gw: [[-1.1, .73], [-.4, .742], [.4, .725], [1.2, .64], [2.0, .50]], tum: .50, tumc: .35, rcrown: .10,
  roof: [[-1.0, 1.11], [-.2, 1.240], [.3, 1.272], [.8, 1.230], [1.4, 1.07], [2.0, .87]], ws: [[-.90, .795], [.08, 1.255]], rw: [[1.80, .92], [.72, 1.247]],
  wsBow: .17, rwBow: .10, rwBulge: .03, ka: .11, kcp: .13, krf: .11, kws: .24, krw: .20, ku: [[-1, .02], [.5, .025], [1.0, .12], [1.8, .18]],
  sill: [[-2.2, .185], [-1.2, .20], [1.0, .225], [2.18, .27]], glass: { ap: .052, cant: .048, hdr: .05, cp: .11, rtop: -.01, rz: .70, rlow: .05, cowl: .03 },
  dlo: [[-1.2, .7, .02], [-1.2, 1.5, .02], [.6, 1.5, .02], [.98, 1.09, .12], [1.10, .985, .03], [.70, .915, .14], [.4, .7, .02]],
  pillars: [[[.52, .7, 0], [.44, 1.5, 0], [.49, 1.5, 0], [.58, .7, 0]]], apBlack: .14, zMid: .45,
  cuts: [
    { t: 'mask', m: 'F', g: poly([[.50, .468, .012], [1.02, .528, .03], [1.36, .640, .012], [.98, .606, .03], [.60, .545, .02]]) },
    { t: 'lamp', in: ['mask'], m: 'F', g: poly([[.525, .478, .008], [1.01, .537, .025], [1.31, .630, .008], [.98, .597, .025], [.61, .537, .015]]) },
    { t: 'drl', in: ['lamp'], m: 'F', g: stroke([[.56, .492], [.86, .530], [.90, .572], [1.27, .622]], .0068) },
    { t: 'beam', in: ['lamp'], m: 'F', l: 0, g: poly([[.68, .526, .005], [.755, .536, .005], [.765, .557, .005], [.69, .545, .005]]) },
    { t: 'beam', in: ['lamp'], m: 'F', l: 0, g: poly([[.95, .548, .005], [1.03, .558, .005], [1.04, .582, .005], [.955, .570, .005]]) },
    { t: 'grille', in: ['paint', 'trim'], m: 'F', g: poly([[-1, .205, .02], [.60, .205, .02], [.68, .30, .03], [.58, .385, .03], [-1, .385, .02]]) },
    { t: 'slat', in: ['grille'], bands: [.25, .37, .045, .005], l: 0 },
    { t: 'grille', in: ['paint', 'trim'], m: 'F', g: poly([[.80, .205, .02], [1.08, .23, .02], [1.16, .43, .02], [1.05, .42, .03], [.88, .37, .03]]) },
    { t: 'mask', in: ['paint', 'trim'], m: 'S', g: poly([[.52, .30, .03], [.80, .42, .02], [.90, .60, .015], [.74, .565, .02]]) },
    { t: 'mask', m: 'R', g: poly([[-1, .665, .02], [.50, .665, .02], [.62, .625, .02], [1.12, .70, .04], [1.36, .798, .012], [1.10, .812, .03], [-1, .800, .02]]) },
    { t: 'tlamp', in: ['mask'], m: 'R', g: poly([[-1, .762, .004], [.50, .762, .01], [.63, .640, .012], [1.11, .711, .03], [1.32, .792, .008], [1.10, .802, .03], [-1, .790, .004]]) },
    { t: 'tail', in: ['tlamp'], m: 'R', g: stroke([[-1, .777], [.80, .777], [.72, .692], [1.02, .728], [1.28, .788]], .0095) },
    { t: 'brake', in: ['tlamp'], m: 'R', g: poly([[.86, .738, .004], [1.02, .756, .004], [1.13, .784, .004], [.90, .782, .004]]) },
    { t: 'diff', in: ['paint', 'trim'], m: 'R', g: poly([[-1, .05, .01], [.72, .05, .02], [.84, .30, .03], [.66, .40, .04], [-1, .40, .02]]) },
    { t: 'glow', in: ['trim'], m: 'S', g: poly([[-.84, .172, .004], [.80, .172, .004], [.80, .183, .004], [-.84, .183, .004]]) },
  ],
  seams: [
    { m: 'S', g: poly([[-.78, .25, .04], [.40, .255, .10], [.58, .60, .12], [.56, .86, 0], [.46, 1.5, 0], [-.4, 1.5, 0], [-.84, .74, .05]]) },
    { m: 'S', g: poly([[.30, .690, .011], [.48, .702, .011], [.48, .724, .011], [.30, .712, .011]]), w: .0018 },
    { m: 'Q', g: poly([[1.20, .805, .02], [1.37, .820, .02], [1.37, .885, .02], [1.20, .870, .02]]), w: .002 },
    { m: 'T', g: poly([[-1, -1.96, .02], [.36, -1.90, .15], [.53, -1.70, .10], [.60, -1.0, .10], [.64, -.62, .08], [-1, -.62, .02]]) },
    { m: 'R', g: poly([[-1, .48, .02], [.56, .48, .06], [.64, .63, .01], [.70, 1.3, .01], [-1, 1.3, .02]]) },
  ],
  mirror: [.862, -.42], seat: [.16, .33], plates: [[.445, 0, 0], [.56, 1, 0]], lampAt: [.76, .55, .78, .74], mirrorS: .94,
  lip: { z0: 1.86, len: .24, th: .024, w: .76, lift: .050, bow: .13 }, fins: [.12, .36, .58],
  wheel: { n: 5, hw: .120, rearW: 1.14, face0: -.004, dish: t => -.044 + .046 * t * t, ri: .046, face: SILV, side: DARK, caliper: CALY,
    blades: [-1, 1].map(s => ({ a: t => s * lerp(.30, .155, ss(0, 1, t)), w: t => lerp(.030, .023, t) })) },
};
CARS.storm = {
  rails: [-.25, 1.85, .575], trim: 'chrome', comb: .052, show: { badge: [.36, .765], markY: .72, markS: 1.0, towR: [.80, .475], syR: .475, sR: [.42, .97], refl: [.80, .94, .42], syF: .53, sF: [.42, .80], towF: [.56, .53] },
  l: 4.85, w: 1.92, h: 1.46, wb: 2.92, fo: .89, R: .366, gapA: .034, flareW: .22, flare: [0.056, .038], track: 1.64, topMin: .6, yc: .5,
  plan: [[-2.35, .84], [-1.46, .900], [-.5, .886], [.5, .884], [1.46, .908], [2.50, .845]],
  sh: [[-2.35, .690], [-1.4, .765], [-.2, .805], [1.0, .835], [1.7, .862], [2.50, .890]],
  kc: [[-2.35, .10], [-1.3, .030], [0, .015], [1.4, .020], [2.5, .045]], up: .42, upc: .8, lo: .07,
  scallop: [[-1.7, 0], [-1.0, .014], [0, .036], [.8, .026], [1.15, 0], [2.5, 0]], scy: .49, sch: .15, scTilt: .06,
  top: [[-2.35, .765], [-1.9, .848], [-1.3, .915], [-.7, .955], [.4, .972], [1.6, .995], [2.50, 1.01]], crown: [[-2.35, .10], [-1.2, .07], [0, .05], [2.4, .05]],
  ridge: [[-2.35, 0], [-1.85, .018], [-1.3, .020], [-.8, 0], [2, 0]], ridgeX: .62, ridgeW: .14,
  kt: [[-2.35, .15], [-1.2, .10], [0, .06], [1.5, .09], [2.4, .14]],
  nose: [[.14, .08], [.28, .012], [.46, .006], [.62, 0], [.74, .035], [.86, .16], [1.0, .36]], tail: [[.14, .15], [.30, .045], [.50, .015], [.70, .0], [.88, .018], [1.05, .06], [1.4, .22]],
  bowF: [.11, .27], bowR: [.07, .18], kf: .15, kr: .13, under: [[-2.35, .19], [-1.6, .155], [1.4, .155], [2.45, .28]],
  gy: .975, gw: [[-1.4, .755], [-.7, .772], [.4, .772], [1.4, .748], [2.4, .665]], tum: .38, tumc: .30, rcrown: .075,
  roof: [[-1.2, 1.35], [-.4, 1.432], [.3, 1.46], [1.2, 1.447], [2.2, 1.375]], ws: [[-1.29, .92], [-.36, 1.432]], rw: [[2.33, .995], [1.86, 1.40]],
  wsBow: .15, rwBow: .13, ka: .10, kcp: .12, krf: .10, kws: .22, krw: .08, ku: [[-1, .02], [1.4, .025], [1.9, .09], [2.4, .14]],
  sill: [[-2.35, .225], [-1.4, .235], [1.4, .25], [2.45, .30]], glass: { ap: .053, cant: .052, hdr: .05, cp: .11, rtop: .07, rlow: .055, cowl: .03 },
  dlo: [[-1.5, .85, .02], [-1.5, 1.6, .02], [2.0, 1.6, .02], [2.0, 1.335, .04], [2.03, 1.265, .03], [1.62, 1.045, .14], [1.2, .85, .02]],
  pillars: [[[.26, .8, 0], [.21, 1.6, 0], [.30, 1.6, 0], [.35, .8, 0]], [[1.16, .8, 0], [1.23, 1.6, 0], [1.28, 1.6, 0], [1.21, .8, 0]]], apBlack: .08, zMid: .5, roofg: [[-1, -.28, .05], [.48, -.28, .10], [.46, 1.30, .10], [-1, 1.30, .05]],
  cuts: [
    { t: 'mask', m: 'F', g: poly([[.44, .672, .008], [1.02, .706, .02], [1.36, .770, .010], [1.02, .754, .02], [.52, .712, .012]]) },
    { t: 'lamp', in: ['mask'], m: 'F', g: poly([[.462, .678, .006], [1.015, .713, .018], [1.315, .763, .006], [1.02, .747, .018], [.525, .706, .010]]) },
    { t: 'drl', in: ['lamp'], m: 'F', g: stroke([[.50, .690], [.80, .708], [.84, .728], [1.28, .757]], .0062) },
    { t: 'mask', in: ['paint', 'trim'], m: 'F', g: poly([[-1, .25, .02], [.70, .25, .02], [.80, .31, .02], [1.04, .33, .02], [1.12, .60, .02], [.90, .59, .02], [.74, .44, .04], [-1, .44, .02]]) },
    { t: 'grille', in: ['mask'], m: 'F', g: poly([[-1, .27, .01], [.66, .27, .02], [.74, .35, .02], [.70, .42, .02], [-1, .42, .01]]) },
    { t: 'slat', in: ['grille'], bands: [.31, .41, .04, .005], l: 0 },
    { t: 'lamp', in: ['mask'], m: 'F', g: poly([[.83, .40, .015], [1.02, .41, .015], [1.07, .58, .015], [.91, .57, .015]]) },
    { t: 'beam', in: ['lamp'], m: 'F', l: 0, g: poly([[.885, .505, .008], [1.005, .512, .008], [1.02, .558, .008], [.915, .552, .008]]) },
    { t: 'beam', in: ['lamp'], m: 'F', l: 0, g: poly([[.86, .425, .008], [.985, .432, .008], [1.0, .480, .008], [.88, .473, .008]]) },
    { t: 'mask', m: 'R', g: poly([[-1, .845, .01], [.70, .845, .015], [.80, .690, .02], [1.05, .715, .03], [1.30, .872, .012], [1.16, .915, .02], [-1, .905, .01]]) },
    { t: 'tlamp', in: ['mask'], m: 'R', g: poly([[-1, .853, .006], [.705, .853, .012], [.808, .702, .015], [1.04, .725, .025], [1.27, .872, .008], [1.15, .906, .015], [-1, .897, .006]]) },
    { t: 'tail', in: ['tlamp'], m: 'R', g: stroke([[-1, .880], [.88, .880], [.83, .800], [1.06, .812], [.98, .732], [.83, .722]], .0092) },
    { t: 'brake', in: ['tlamp'], m: 'R', g: poly([[.92, .835, .004], [1.10, .842, .004], [1.20, .884, .004], [.95, .884, .004]]) },
    { t: 'diff', in: ['paint', 'trim'], m: 'R', g: poly([[-1, .1, .01], [.64, .1, .02], [.74, .32, .03], [.62, .39, .03], [-1, .39, .02]]) },
    { t: 'mask', m: 'R', g: poly([[.90, .30, .02], [1.14, .32, .02], [1.12, .45, .02], [.98, .42, .02]]) },
    { t: 'glow', in: ['trim'], m: 'S', g: poly([[-1.0, .205, .004], [1.0, .205, .004], [1.0, .216, .004], [-1.0, .216, .004]]) },
  ],
  seams: [
    { m: 'S', g: poly([[-.90, .28, .04], [.29, .29, .03], [.30, .95, 0], [.26, 1.6, 0], [-.7, 1.6, 0], [-.98, .88, .05]]) },
    { m: 'S', g: poly([[.29, .29, .03], [.94, .29, .10], [1.15, .72, .16], [1.24, .92, .05], [1.19, 1.05, .05], [1.25, 1.6, 0], [.26, 1.6, 0], [.30, .95, 0]]) },
    { m: 'S', g: poly([[.04, .775, .011], [.22, .782, .011], [.22, .804, .011], [.04, .797, .011]]), w: .0018 },
    { m: 'S', g: poly([[.82, .800, .011], [1.00, .807, .011], [1.00, .829, .011], [.82, .822, .011]]), w: .0018 },
    { m: 'S', g: poly([[1.64, .87, .022], [1.81, .878, .022], [1.81, .95, .022], [1.64, .942, .022]]), w: .002 },
    { m: 'T', g: poly([[-1, -2.15, .02], [.45, -2.08, .15], [.71, -1.83, .12], [.755, -1.15, .08], [.72, -.92, .08], [-1, -.92, .02]]) },
    { m: 'H', g: poly([[-1, .53, .02], [.66, .53, .06], [.76, .70, .02], [.80, .92, .02], [.74, 1.7, .02], [-1, 1.7, .02]]) },
  ],
  mirror: [.99, -.80], seat: [-.10, .50], rear: .88, plates: [[.535, 0, 0], [.64, 1, 0]], lampAt: [.76, .72, .80, .85],
  spoiler: { z0: 1.76, len: .34, th: .045, bow: .07 }, fins: [.14, .42],
  wheel: { n: 7, hw: .118, face0: -.004, dish: t => -.024 + .024 * t * t, ri: .048, face: SILV, side: DARK, caliper: CALR,
    blades: [-1, 1].map(s => ({ a: t => s * lerp(.12, .10, t) + .10 * t, w: t => lerp(.027, .021, t) })) },
};

export const PAINTS = [
  { name: 'Fjord blue', hex: 0x0b2f55, metal: .62, flake: .20 },
  { name: 'Rust copper', hex: 0x8a3a16, metal: .68, flake: .24 },
  { name: 'Cement', hex: 0x8b8e8c, metal: .34, flake: .12 },
  { name: 'White', hex: 0xe4e5e2, metal: .10, flake: .06 },
  { name: 'Signal red', hex: 0xa30d0c, metal: .12, flake: .06 },
  { name: 'Forest', hex: 0x12372a, metal: .60, flake: .20 },
  { name: 'Amber', hex: 0xd07a08, metal: .35, flake: .14 },
  { name: 'Black violet', hex: 0x150f20, metal: .70, flake: .30 },
];
export const SPECS = {
  lyn: { name: 'Lyn', blurb: 'Short, wide and in a bad mood.', top: 215, accel: 4.6, grip: .86, drift: .55, weight: 1640 },
  klit: { name: 'Klit', blurb: 'Built for dunes. Mostly sees kerbs.', top: 195, accel: 5.9, grip: .80, drift: .45, weight: 1890 },
  fjord: { name: 'Fjord', blurb: 'Long, quiet and deeper than it looks.', top: 245, accel: 4.2, grip: .90, drift: .35, weight: 2060 },
  rav: { name: 'Rav', blurb: 'Two doors. Points roughly where you ask.', top: 260, accel: 3.6, grip: .82, drift: .90, weight: 1590 },
  storm: { name: 'Storm', blurb: 'Room for the dog. The dog is worried.', top: 250, accel: 3.9, grip: .92, drift: .50, weight: 2090 },
};
const opt = names => names.map((name, id) => ({ id, name }));
export const TUNE = {
  finish: [['metallic', 'Metallic'], ['gloss', 'Blank'], ['matte', 'Mat'], ['pearl', 'Perle'], ['chrome', 'Krom']].map(([id, name]) => ({ id, name })),
  livery: opt(['Ingen', 'Striber', 'Lyn', 'Tag', 'Skumring', 'Nummer', 'Fjordkort']),
  rim: opt(['Standard', 'Net', 'Dyb fem', 'Turbine', 'Gaffel', 'Stråler', 'Klinge', 'Stål']),
  spoiler: opt(['Ingen', 'Læbe', 'Andehale', 'Vinge', 'Høj vinge']),
  kit: opt(['Standard', 'Bred', 'Rå']),
  rimColor: [['Sølv', 0xb9bcc2], ['Grafit', 0x2b2d31], ['Sort', 0x0b0b0c], ['Hvid', 0xe6e6e2], ['Bronze', 0x8a5a2b], ['Guld', 0xc79a3a], ['Rød', 0xb01212], ['Fjord', 0x1d5fa8]].map(([name, hex]) => ({ name, hex })),
  color2: [['Sort', 0x0c0d10], ['Hvid', 0xe9e9e4], ['Sølv', 0xa7abb0], ['Rød', 0xb3140f], ['Rav', 0xe08a12], ['Kobber', 0xa2512a], ['Fjord', 0x145a94], ['Skov', 0x1c5a40]].map(([name, hex]) => ({ name, hex })),
  glow: [['Slukket', 0], ['Is', 0x19d7ff], ['Fjord', 0x1a4bff], ['Violet', 0x8a1cff], ['Magenta', 0xff1690], ['Rød', 0xff1408], ['Rav', 0xff7a08], ['Nordlys', 0x18ff6a], ['Hvid', 0xe8f2ff]].map(([name, hex]) => ({ name, hex })),
  ranges: { drop: [0, 1], tint: [0, 1], glowPulse: [0, 1] },
  defaults: { finish: 'metallic', color2: 0x0c0d10, livery: 0, rim: 0, rimColor: null, spoiler: 1, kit: 0, drop: 0, tint: .72, glow: 0, glowPulse: 0, plate: '' },
};
export const CAR_IDS = Object.keys(SPECS); for (const id of CAR_IDS) CARS[id].id = id;

/* ------------------------------------------------------------------ tuning parts: spoilers, kits, light tubes */
const prism = (pts, t) => loft([-t / 2, t / 2].map(x => pts.map(([z, y]) => [x, y, z])), { hard: true, caps: true });
function foil(x, y, z, chord, th, ang) { // closed wing section, leading edge at z
  const L = [], n = 8, ca = cos(ang), sa = sin(ang); const at = (c, s) => { const t = 5 * th * (.2969 * sqrt(c) - .126 * c - .3516 * c * c + .2843 * c ** 3 - .1015 * c ** 4), m = -.05 * (1 - (2 * c - 1) ** 2), u = (c - .25) * chord, v = (m + s * t) * chord; return [x, y + v * ca + u * sa, z + u * ca - v * sa]; };
  for (let i = 0; i <= n; i++) { const c = (1 - cos(PI * i / n)) / 2; L.push(at(c, 1)); } for (let i = n - 1; i > 0; i--) { const c = (1 - cos(PI * i / n)) / 2; L.push(at(c, -1)); } return L;
}
function spoilerParts(P, M, f, d, kind, lod) {
  if (!kind) return; const roofy = !!d.spoiler, q = lod ? { nx: 6, nt: 2 } : {};
  if (kind < 3) {
    const big = kind === 2 ? 1 : 0;
    if (roofy) { const s = d.spoiler, wz = t => f.side(f.roof(s.z0) - .06, s.z0) - .022 - (s.taper ?? .03) * t, len = s.len + big * .085, st = s.st && !big ? { st: S.black } : { st: S.paintA };
      slab(s.st && !big ? M : P, M, 1, (u, t) => { const x = u * wz(t), z = s.z0 + (len - s.bow * u * u) * t; return [f.roof(z) - d.rcrown * x * x - (s.sink ?? .003) - u ** 6 * (s.tipDrop ?? .022) + ((s.lift ?? 0) + big * .055) * t * t, x, z]; }, s.th + big * .012, { ...q, ...st });
    } else { const s = d.lip, len = s.len + big * .05, lift = s.lift + big * .075;
      slab(P, M, 1, (u, t) => { const x = u * s.w * (1 - .02 * t), z = s.z0 + (len - s.bow * u * u) * t - .10 * u * u * (1 - t); return [f.up(x, min(z, f.zr - .12)) - .003 + lift * t * t * (1 - .6 * u ** 6), x, z]; }, s.th, { ...q, st: S.paintA }); }
    return;
  }
  const tall = kind === 4, span = roofy ? (tall ? .70 : .62) : (tall ? .86 : .78), zc = roofy ? d.spoiler.z0 + d.spoiler.len - .13 : f.zr - (tall ? .20 : .17), base = roofy ? f.roof(zc) : f.up(0, min(zc, f.zr - .2)), y = base + (roofy ? (tall ? .19 : .115) : (tall ? .36 : .215)), ch = tall ? .27 : .23, ang = tall ? .20 : .14;
  const nx = lod ? 4 : 9, wing = (dy, dz, c, a, w) => { const L = []; for (let i = 0; i <= nx; i++) { const u = i / nx; L.push(foil(u * w, y + dy - .018 * u * u, zc + dz + .03 * u * u, c, .115, a)); } return L; };
  put(tall ? M : P, loft(wing(0, 0, ch, ang, span)), null, tall ? S.black : S.paintA, true); if (tall) put(P, loft(wing(.052, .165, .10, .55, span)), null, S.paintA, true);
  const ex = span + .004, py = y - .018, pz = zc + .03; put(tall ? P : M, prism(tall ? [[pz - .12, py - .10], [pz + .20, py - .075], [pz + .235, py + .115], [pz + .05, py + .085], [pz - .13, py - .01]] : [[pz - .085, py - .035], [pz + .16, py - .02], [pz + .185, py + .06], [pz - .02, py + .035]], .010), M4(ex, 0, 0), tall ? S.paintA : S.black, true);
  const sx = roofy ? .34 : .46, by = (roofy ? f.roof(zc - .08) - d.rcrown * sx * sx : f.up(sx, min(zc - .06, f.zr - .16))) - .02, top = y - .012; const leg = [[zc - .15, by], [zc - .03, by], [zc + .015, lerp(by, top, .55)], [zc + .06, top + .01], [zc - .045, top + .004], [zc - .072, lerp(by, top, .5)]];
  put(M, prism(leg, .013), M4(sx, 0, 0), S.black, true);
}
// blade that follows the bumper outline; a = angle range in plan, out = how far it sticks out
function blade(buf, f, rear, a0, a1, y, out, th, st, n) {
  const L = [], z0 = rear ? f.zr - .8 : f.zf + .8, lim = rear ? f.za[1] + f.Ra + .035 : f.za[0] - f.Ra - .035;
  for (let i = 0; i <= n; i++) { const a = lerp(a0, a1, i / n), dx = sin(a), dz = rear ? cos(a) : -cos(a), h = f.cast(0, y + .075, z0, dx, 0, dz, 1.4); let x = dx * h, z = z0 + dz * h; if (rear ? z < lim : z > lim) break; const e = out * (rear ? 1 : .72 + .28 * ss(.2, 1, a / a1)), X = v => x === 0 ? 0 : x + dx * v, Z = v => z + dz * v;
    L.push([[X(-.05), y + (rear ? th + .02 : .085), Z(-.05)], [X(rear ? -.01 : .006), y + th + .004, Z(rear ? -.01 : .006)], [X(e - .006), y + th, Z(e - .006)], [X(e), y + th * .5, Z(e)], [X(e - .006), y, Z(e - .006)], [X(-.11), y, Z(-.11)]]); }
  if (L.length > 1) put(buf, loft(L, { hard: true, caps: true }), null, st, true); return L;
}
function kitParts(P, M, f, d, kit, lod) {
  if (!kit) return; const n = lod ? 7 : 22, wide = kit === 2, y = f.under(f.zf + .3) - .022, o = wide ? .075 : .055;
  const L = blade(M, f, 0, 0, 1.25, y, o, .014, S.black, n), e = L[L.length - 1]; if (e) { const zz = e[1][2]; put(P, prism([[zz - .20, y + .014], [zz, y + .014], [zz - .01, y + (wide ? .15 : .10)], [zz - .05, y + (wide ? .16 : .11)]], .009), M4(e[1][0] - .008, 0, 0), S.paintA, true); }
  // side skirts
  const z0 = f.za[0] + f.Ra + .03, z1 = f.za[1] - f.Ra - .03, K = [], m = lod ? 5 : 16, ys = f.under(0) - .012;
  for (let i = 0; i <= m; i++) { const z = lerp(z0, z1, i / m), x = f.side(ys + .10, z), k = lerp(.022, o, ss(0, .75, i / m)); K.push([[x - .09, ys + .055, z], [x + .004, ys + .050, z], [x + k, ys + .017, z], [x + k + .003, ys + .008, z], [x + k, ys, z], [x - .09, ys, z]]); }
  put(M, loft(K, { hard: true, caps: true }), null, S.black, true); const w = K[m]; put(P, prism([[z1 - .24, ys + .012], [z1, ys + .012], [z1 + .01, ys + (wide ? .17 : .12)], [z1 - .05, ys + (wide ? .175 : .125)]], .010), M4(w[2][0] - .004, 0, 0), S.paintA, true);
  // rear: corner blades and long diffuser strakes
  const yr = f.under(f.zr - .15) - .010; blade(M, f, 1, .0, 1.2, yr, o * .55, .014, S.black, n); for (const x of wide ? [.10, .30, .50] : [.16, .42]) put(M, prism([[f.zr - .50, yr], [f.zr - .02, yr], [f.rear(x, yr + .15) + .01, yr + .13], [f.zr - .46, yr + .07]], .010), M4(x, 0, 0), S.black, true);
  if (!wide) return;
  // bolted over-fenders
  for (const i of [0, 1]) {
    const za = f.za[i], N = lod ? 9 : 30, yMax = f.sh(za) + .055, A = [], B = [], pt = (r, t, x) => [x, f.by + r * sin(t), za - r * cos(t)], lo = Math.asin(clamp((f.under(za) + .05 - f.by) / f.Ra, -.9, 0)), W = .052;
    const bolts = []; for (let k = 0; k <= N; k++) { const t = lerp(lo, PI - lo, k / N), sn = sin(t), r0 = f.Ra - .014, r1 = min(f.Ra + .088, sn > .2 ? (yMax - f.by) / sn : 9), X = r => { const p = pt(r, t, 0); return f.side(min(p[1], yMax), p[2]); }, xl = X(f.Ra + .02) + W, xo = X(r1) + .004;
      A.push([pt(r0, t, xl), pt(r0 + .012, t, xl + .004), pt(lerp(r0, r1, .36), t, lerp(xl, xo, .10) + .004), pt(lerp(r0, r1, .58), t, lerp(xl, xo, .48)), pt(lerp(r0, r1, .74), t, lerp(xl, xo, .84)), pt(lerp(r0, r1, .86), t, xo + .006), pt(r1, t, xo)]); B.push([pt(r0, t, xl - .10), pt(r0, t, xl)]);
      if (!lod && k % 4 === 3) bolts.push([pt(lerp(r0, r1, .86), t, xo + .005), t]); }
    const outN = g => { let q = 0; for (let j = 0; j < g.n.length; j += 3) q += g.n[j]; if (q < 0) for (let j = 0; j < g.n.length; j++) g.n[j] = -g.n[j]; return orient(g); };
    put(P, outN(loft(A, { closed: false })), null, S.paintA, true); const g = loft(B, { closed: false }); for (let j = 0; j < g.p.length; j += 3) { const dy = f.by - g.p[j + 1], dz = za - g.p[j + 2], l = hypot(dy, dz); g.n[j] = 0; g.n[j + 1] = dy / l; g.n[j + 2] = dz / l; } put(M, orient(g), null, S.liner, true, .5);
    for (const [p] of bolts) { put(M, lathe([[-.004, .0105, S.satin], [.001, .0105, S.satin], [.0015, .0075, S.chrome], [.005, .0068, S.chrome], [.006, 0, S.chrome]], 10), M4(p[0], p[1], p[2]), S.satin, true); }
  }
}
function tubes(M, f, d, lod, kit = 0) { // neon under the sills, bumpers included
  const r = .011, seg = lod ? 5 : 8, run = pts => { const L = pts.map((p, i) => { const a = pts[max(0, i - 1)], b = pts[min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[2] - a[2], l = hypot(dx, dz); return Array.from({ length: seg }, (_, k) => { const t = k / seg * 2 * PI; return [p[0] + dz / l * r * cos(t), p[1] + r * sin(t), p[2] - dx / l * r * cos(t)]; }); }); return loft(L, { caps: true }); };
  const S1 = [], z0 = f.za[0] + f.Ra + .10, z1 = f.za[1] - f.Ra - .10; for (let i = 0; i <= 8; i++) { const z = lerp(z0, z1, i / 8); S1.push([f.side(f.under(z) + .09, z) - .075, f.under(z) - .010, z]); } put(M, run(S1), null, S.glow, true);
  for (const rear of [0, 1]) { const L = []; for (let i = 0; i <= 6; i++) { const x = lerp(-.55, .55, i / 6), z = rear ? f.rear(abs(x), f.under(f.zr - .2) + .09) - .16 : f.front(abs(x), f.under(f.zf + .2) + .09) + .12; L.push([x, f.under(z) - (kit ? .034 : .008), z]); } put(M, run(L), null, S.glow); }
}
const aeroCache = {};
// the blue light bar: a dark foot, two blue halves that flash in turn (lamps 8 and 9) and a clear middle
const BARL = { c: [.035, .10, 1], r: .12, e: 8 }, BARR = { c: [.035, .10, 1], r: .12, e: 9 }, BARC = { c: [.55, .57, .60], r: .10 };
function lightBar(M, f, d, lod) {
  const z = d.seat[0] + .30, y = f.roof(z), n = lod ? 1 : 3; put(M, rbox(1.06, .030, .30, .012, 1), M4(0, y + .012, z), S.trim);
  for (const s of [-1, 1]) { put(M, rbox(.44, .078, .27, .034, n), M4(s * .29, y + .064, z), s < 0 ? BARL : BARR); put(M, rbox(.07, .060, .20, .02, 1), M4(s * .50, y + .050, z), S.trim); }
  put(M, rbox(.13, .070, .25, .02, 1), M4(0, y + .060, z), BARC);
  for (const s of [-1, 1]) for (const rear of [0, 1]) { const zz = rear ? f.zr - .02 : f.zf + .05, yy = rear ? d.gy + .02 : .52, x = rear ? .30 : .22, at = rear ? f.rear(x, yy) - .012 : f.front(x, yy) + .012; put(M, rbox(.11, .028, .03, .008, 1), M4(s * x, yy, at), s < 0 ? BARL : BARR); void zz; }
}
function aero(id, lod, spoiler, kit, glow, pol = 0) {
  const k = [id, lod, spoiler, kit, glow, pol].join(); if (aeroCache[k]) return aeroCache[k]; const d = CARS[id], f = makeField(d), M = new Buf(), P = lod ? M : new Buf();
  spoilerParts(P, M, f, d, spoiler, lod); kitParts(P, M, f, d, kit, lod); if (glow) tubes(M, f, d, lod, kit); if (pol) lightBar(M, f, d, lod);
  return aeroCache[k] = { paint: !lod && P.count ? P.geometry(lod < 2) : null, multi: M.count ? M.geometry(lod < 2) : null };
}
const wheelCache = {};
function wheelGeo(id, lod, rim, show) { const k = [id, lod, rim, show ? 1 : 0].join(); if (wheelCache[k]) return wheelCache[k]; const w = new Buf(); wheel(w, CARS[id], lod, rim, show); return wheelCache[k] = w.geometry(lod < 2); }

/* ------------------------------------------------------------------ geometry assembly with caching */
const QL = [{ nf: 7, nm: 27, nr: 8, nt: 25 }, { nf: 6, nm: 22, nr: 7, nt: 19 }, { nf: 5, nm: 8, nr: 5, nt: 9, fan: [.42, .74, 1.02, 1.28, PI / 2] }, { nf: 4, nm: 16, nr: 4, nt: 14 }, { nf: 10, nm: 44, nr: 11, nt: 36 }];
const cache = {};
function build(id, lod, show = false, rich = false) {
  rich = rich && lod === 1; const k = id + lod + (show ? 's' : '') + (rich ? 'r' : ''); if (cache[k]) return cache[k];
  const d = CARS[id], f = makeField(d), sh = new Shell(f, show ? QL[4] : !lod && d.grid ? { ...QL[0], ...d.grid } : QL[lod]), multi = new Buf(), out = { d, f };
  { const q = d.seams.find(q => q.w === .002); d.flap = q?.g; d.flapM = q?.m; } sh.fine = show; carve(sh, d, lod, show, rich); if (lod === 2) sh.meshNormals();
  const B = lod ? { paint: multi, multi, glass: rich ? new Buf() : multi } : { paint: new Buf(), multi, glass: new Buf() }, xin = d.xin ?? .55, look = rich ? { ...LOOKS, paint: ['multi', 0, S.paint, S.gap] } : lod ? { ...LOOKS, glass: ['multi', -.004, S.black, S.black], grille: ['multi', -.04, S.deep, S.gap] } : show ? { ...LOOKS, ...SHOWLOOK } : LOOKS;
  bake(sh, B, { offsets: lod === 0, walls: true, lens: lod === 0, xin }, look);
  // wheel well back walls
  for (const z of f.za) { const g = lathe([[xin, f.Ra + .03, S.liner], [xin, .02, S.liner]], [28, 16, 8][lod]); for (let i = 1; i < g.p.length; i += 3) g.p[i] = max(g.p[i], f.under(z) + .02 - f.by); put(multi, g, M4(0, f.by, z), S.liner, true, .4); }
  if (lod < 2) {
    for (const p of d.plates) plate(multi, f, p[0], p[1], p[2], show);
    mirrors(B, f, d, show, lod);
  }
  if (!lod) {
    const c0 = multi.i.length / 3; if (show) { exterior(B, f, d); cabinShow(multi, f, d); } else { if (d.rails) rails(multi, f, d, 10); lampParts(multi, f, d, 12, 4); wipersShow(multi, f, d, 6); fin(B, f, d, 4, 10); sensors(multi, f, d, 10, false); } shelf(multi, f, d); highBrake(multi, f, d); rearSmall(multi, f, d, show); const c1 = multi.i.length / 3; headliner(multi, f, d, QL[show ? 1 : 3]); globalThis.CARLOG && console.log('shell+parts', c0, 'cabin', c1 - c0, 'liner', multi.i.length / 3 - c1);
    for (const x of d.fins ?? []) put(multi, rbox(.009, .085, .18, .004, 1), M4(x, f.under(f.zr - .12) + .072, f.rear(x, f.under(f.zr - .12) + .075) - .105, .06), S.trim, true);
    if (!show) { out.room = multi.i.length; cabinShow(multi, f, d, true, true); } // the room comes last: the shadow is drawn without it
  } else if (rich) { cabin(multi, f, d, true); headliner(multi, f, d, QL[3]); // windows you can see through, seats and a driver, also for rivals, the police and the phone's own car
  } else if (lod === 2) for (const [q, st] of [[0, { c: [.42, .44, .47], r: .15 }], [1, { c: [.20, .008, .007], r: .2 }]]) {
    const L = d.lampAt ?? [.72, .70, .72, .875], cx = L[q * 2] - .02, cy = L[q * 2 + 1], sz = q ? 1 : -1, at = (x, y) => [x, y, (q ? f.rear(x, y) : f.front(x, y)) + sz * .012], g = { p: [], n: [], i: [] };
    for (const t of [-1, 0, 1]) { const x = cx + .15 * t; g.p.push(...at(x, cy - .025), ...at(x, cy + .025)); g.n.push(.35, 0, sz, .35, 0, sz); } g.i.push(0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4); put(multi, orient(g), null, st, true);
  }
  if (lod === 2) for (const [y, rear] of d.plates) { const sz = rear ? 1 : -1, z0 = (rear ? f.rear(.2, y) : f.front(.2, y)) + sz * .03; put(multi, orient({ p: [-.25, y - .055, z0, .25, y - .055, z0, .25, y + .055, z0, -.25, y + .055, z0], n: [0, 0, sz, 0, 0, sz, 0, 0, sz, 0, 0, sz], u: rear ? [.002, .004, .498, .004, .498, .246, .002, .246] : [.498, .004, .002, .004, .002, .246, .498, .246], i: [0, 1, 2, 0, 2, 3] }), null, S.plate); }
  if (lod === 2) for (const [i, z] of f.za.entries()) { const w = new Buf(); wheel(w, d, 2); for (let q = 0; q < w.count; q++) w.p[q * 3 + 1] += 0; put(multi, { p: w.p, n: w.n, i: w.i, s: w.p.filter((_, j) => j % 3 === 0).map((_, q) => ({ c: w.c.slice(q * 3, q * 3 + 3), r: w.m[q * 4], m: w.m[q * 4 + 1] })) }, M4(d.track / 2, d.R, z), S.tyre, true, .7); }
  out.paint = lod ? null : B.paint.geometry(true); out.multi = multi.geometry(lod < 2); out.glass = B.glass !== multi && B.glass.count ? B.glass.geometry(true) : null;
  if (lod < 2) { if (!lod) { const c = new Buf(); caliper(c, d, show); out.caliper = c.geometry(true); } }
  // lamp anchors
  const L = d.lampAt ?? [.72, .70, .72, .875];
  out.lights = { head: [-1, 1].map(s => new THREE.Vector3(s * L[0], L[1], f.front(L[0], L[1]) - .02)), tail: [-1, 1].map(s => new THREE.Vector3(s * L[2], L[3], f.rear(L[2], L[3]) + .02)) };
  out.inF = clamp(d.track / 2 + d.wheel.hw - f.side(f.by + f.Ra + .01, f.za[0]) + .004, 0, .040); // the front wheels stand under the edge of the arch, not outside it
  out.shadow = shadowGeo(d, f, .34, 1); out.pool = shadowGeo(d, f, .55, 0);
  return cache[k] = out;
}
function shadowGeo(d, f, soft, dark) {
  const nx = 10, nz = 16, p = [], c = [], idx = [], hx = d.w / 2 - .08, hz = d.l / 2 - .1, zc = (f.zf + f.zr) / 2;
  for (let i = 0; i <= nz; i++) for (let j = 0; j <= nx; j++) { const x = (j / nx * 2 - 1) * (hx + soft), z = (i / nz * 2 - 1) * (hz + soft), dx = max(0, abs(x) - hx + .25), dz = max(0, abs(z) - hz + .35), r = hypot(dx, dz) / (soft + .25), v = 1 - s5(r); p.push(x, 0, z + zc); c.push(dark ? 0 : 1, dark ? 0 : 1, dark ? 0 : 1, v * (dark ? .82 : 1)); if (i && j) { const q = i * (nx + 1) + j; idx.push(q - nx - 2, q - 1, q, q - nx - 2, q, q - nx - 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 4)); g.setIndex(idx); return g;
}

/* ------------------------------------------------------------------ textures and materials */
let tPlate, tTyre;
const canvas = (w, h) => { if (typeof document === 'undefined') return null; const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const texOf = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const NARROW = '"Arial Narrow", "Liberation Sans Narrow", Arial, "Liberation Sans", sans-serif';
function drawPlate(g, x, y, t) { g.fillStyle = '#b3141b'; g.fillRect(x, y, 512, 128); g.fillStyle = '#f2f2ee'; g.beginPath(); g.roundRect(x + 9, y + 9, 494, 110, 10); g.fill(); g.fillStyle = '#15161a'; g.font = '700 92px ' + NARROW; g.textAlign = 'center'; g.textBaseline = 'middle'; const w = g.measureText(t).width; g.save(); g.translate(x + 256, y + 69); g.scale(min(.92, 450 / max(w, 1)), 1); g.fillText(t, 0, 0); g.restore(); }
let tScreen; function screenTexture() { // instrument cluster left, map right
  if (tScreen) return tScreen; const c = canvas(1024, 256); if (!c) return blank(); const g = c.getContext('2d'), T = (t, x, y, px, col, al = 'left', w = 600) => { g.fillStyle = col; g.font = w + ' ' + px + 'px Figtree, Arial, "Liberation Sans", sans-serif'; g.textAlign = al; g.fillText(t, x, y); };
  g.fillStyle = '#04070b'; g.fillRect(0, 0, 1024, 256); const ice = '#bfe9ff', dim = '#4b6470'; T('0', 256, 150, 120, '#eef8ff', 'center', 700); T('km/t', 256, 186, 24, dim, 'center'); g.lineWidth = 9; g.lineCap = 'round'; for (const [x, a0, a1, v, col] of [[78, .75, 2.25, .82, '#35d6ff'], [434, .75, 2.25, .46, '#ff7a2a']]) { g.strokeStyle = '#13222c'; g.beginPath(); g.arc(x, 126, 58, a0 * PI, a1 * PI); g.stroke(); g.strokeStyle = col; g.beginPath(); g.arc(x, 126, 58, a0 * PI, lerp(a0, a1, v) * PI); g.stroke(); } T('82%', 78, 136, 30, ice, 'center'); T('kW', 434, 136, 30, ice, 'center'); T('412 km', 78, 226, 20, dim, 'center'); T('P', 256, 236, 26, '#35d6ff', 'center', 800);
  g.save(); g.beginPath(); g.rect(516, 0, 508, 256); g.clip(); g.fillStyle = '#071018'; g.fillRect(516, 0, 508, 256); g.fillStyle = '#0c3550'; g.beginPath(); g.moveTo(516, 60); g.bezierCurveTo(640, 20, 700, 120, 820, 92); g.bezierCurveTo(900, 74, 960, 110, 1024, 84); g.lineTo(1024, 138); g.bezierCurveTo(940, 160, 880, 122, 800, 146); g.bezierCurveTo(700, 172, 640, 80, 516, 118); g.fill(); g.strokeStyle = '#1b2c38'; g.lineWidth = 3; const R = rng(5); for (let i = 0; i < 26; i++) { g.beginPath(); const x = 516 + R() * 508, y = R() * 256; g.moveTo(x, y); g.lineTo(x + (R() - .5) * 200, y + (R() - .5) * 140); g.stroke(); } g.strokeStyle = '#35d6ff'; g.lineWidth = 6; g.beginPath(); g.moveTo(610, 240); g.lineTo(640, 196); g.lineTo(730, 188); g.lineTo(762, 112); g.lineTo(806, 40); g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.arc(610, 240, 8, 0, 7); g.fill(); g.restore(); g.fillStyle = 'rgba(4,8,12,.82)'; g.fillRect(866, 14, 146, 92); T('Limfjorden', 878, 42, 21, ice); T('3,2 km', 878, 70, 24, '#fff', 'left', 700); T('6 min', 878, 95, 19, dim); return tScreen = texOf(c);
}
let tPol; function politiTexture() { if (tPol) return tPol; const c = canvas(512, 128); if (!c) return blank(); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.font = '800 118px Arial, "Liberation Sans", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; const w = g.measureText('POLITI').width; g.save(); g.translate(256, 70); g.scale(min(1.25, 492 / w), 1); g.fillText('POLITI', 0, 0); g.restore(); tPol = texOf(c); tPol.colorSpace = THREE.NoColorSpace; return tPol; }
function numberTexture(n) { const c = canvas(512, 512); if (!c) return blank(); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.beginPath(); g.arc(256, 256, 248, 0, 7); g.fill(); g.strokeStyle = '#000'; g.lineWidth = 9; g.beginPath(); g.arc(256, 256, 226, 0, 7); g.stroke(); g.fillStyle = '#000'; g.font = 'italic 900 300px ' + NARROW; g.textAlign = 'center'; g.textBaseline = 'middle'; const w = g.measureText(n).width; g.save(); g.translate(250, 272); g.scale(min(1.05, 330 / w), 1); g.fillText(n, 0, 0); g.restore(); return texOf(c); }
const PLATES = ['EL 40 118', 'ST 27 503', 'FJ 61 094', 'KL 18 736', 'RV 52 271', 'LY 90 445', 'NO 33 860', 'VE 74 129'];
function plateTexture() {
  if (tPlate) return tPlate;
  if (typeof document === 'undefined') return tPlate = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  const c = canvas(1024, 512), g = c.getContext('2d'); PLATES.forEach((t, i) => drawPlate(g, i % 2 * 512, 384 - floor(i / 2) * 128, t));
  return tPlate = texOf(c);
}
function tyreTexture() { // height of the rubber as a normal map; alpha keeps the height for the shade in the grooves. Layout as in tyreProf, three turns of it round the wheel
  if (tTyre) return tTyre; const W = 1024, H = 512, h = new Float32Array(W * H), D = new Uint8Array(W * H * 4), TH = 128;
  let txt = null; const c = canvas(W, TH); if (c) { const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; g.fillRect(0, 0, W, TH); g.fillStyle = '#fff'; g.textBaseline = 'alphabetic'; const F = (t, x, y, px, wt = 800, sp = 0) => { g.font = wt + ' ' + px + 'px ' + NARROW; if (sp) { for (const ch of t) { g.fillText(ch, x, y); x += g.measureText(ch).width + sp; } } else g.fillText(t, x, y); };
    F('STR\u00d8M', 34, 104, 112, 800, 10); F('VINDKRAFT', 420, 58, 50, 700, 5); F('GT', 720, 58, 50, 400, 4); F('255/35 ZR 20', 420, 108, 40, 600, 2); F('101Y', 700, 108, 40, 400, 2); g.lineWidth = 5; g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(820, 104); g.lineTo(850, 30); g.lineTo(858, 62); g.lineTo(890, 24); g.lineTo(868, 100); g.lineTo(860, 68); g.closePath(); g.fill(); for (let i = 0; i < 5; i++) g.fillRect(926 + i * 16, 30 + i * 7, 8, 74 - i * 14); txt = g.getImageData(0, 0, W, TH).data; }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const u = i / W, v = (j + .5) / H; let q = .5;
    if (v >= .375 && v < .75) { const s = (v - .5625) / .1875, a = abs(s), u8 = u * 8, dir = s > 0 ? 1 : -1;
      if (a > .66) { const f = (u8 + (dir > 0 ? .5 : 0) + a * .35) % 1; q = f < .15 ? .04 : f > .55 && f < .58 && a < .93 ? .3 : .5; }
      else if (a > .48 && a < .60) q = .02; else if (a < .055) q = .02;
      else { const f = (u8 * 2 + a * 2.6 * 1 + (dir > 0 ? 0 : .5)) % 1; q = f < .10 ? .12 : a > .26 && a < .285 ? .3 : .5; } }
    else { const out = v < .375, e = out ? v / .375 : (1 - v) / .25;
      if (e > .115 && e < .215) q = .5 + .22 * max(0, sin((e - .115) / .10 * 3 * 2 * PI));
      else if (e > .84) { const f = (u * 8 + (out ? .5 : 0) + .3) % 1; q = .5 - .46 * ss(.84, .92, e) * (f < .15 ? 1 : 0); }
      else if (e > .735 && e < .765) q = .68;
      else if (out && txt && e > .34 && e < .64) { const y = min(TH - 1, floor((1 - (e - .34) / .30) * TH)); q = .5 + .5 * txt[(y * W + (W - 1 - i)) * 4] / 255; }
      else if (!out && e > .3 && e < .6) q = .5 + .12 * ((u * 96) % 1 < .5 ? 1 : 0) * (abs(e - .45) < .11 ? 1 : 0); }
    h[j * W + i] = q;
  }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const a = (h[j * W + (i + 1) % W] - h[j * W + (i + W - 1) % W]) * 2.4, b = (h[min(H - 1, j + 1) * W + i] - h[max(0, j - 1) * W + i]) * 2.0, l = hypot(a, b, 1), k = (j * W + i) * 4; D[k] = 127.5 - a / l * 127.5; D[k + 1] = 127.5 - b / l * 127.5; D[k + 2] = 127.5 + 127.5 / l; D[k + 3] = h[j * W + i] * 255; }
  tTyre = new THREE.DataTexture(D, W, H); tTyre.wrapS = THREE.RepeatWrapping; tTyre.minFilter = THREE.LinearMipmapLinearFilter; tTyre.magFilter = THREE.LinearFilter; tTyre.generateMipmaps = true; tTyre.anisotropy = 8; tTyre.needsUpdate = true; return tTyre;
}
const LIVERY = `
uniform float uTailY; uniform int uLiv; uniform vec3 uCol2; uniform vec4 uPearl; uniform vec4 uNum; uniform vec4 uHood; uniform sampler2D tNum;
float lA(float d){ float w = max(fwidth(d), 1e-5); return 1. - smoothstep(-w, w, d); }
float lH(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float lN(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*f*(f*(f*6.-15.)+10.); return mix(mix(mix(lH(i),lH(i+vec3(1,0,0)),f.x),mix(lH(i+vec3(0,1,0)),lH(i+vec3(1,1,0)),f.x),f.y),mix(mix(lH(i+vec3(0,0,1)),lH(i+vec3(1,0,1)),f.x),mix(lH(i+vec3(0,1,1)),lH(i+vec3(1,1,1)),f.x),f.y),f.z); }
vec3 livery(vec3 b){
  if (uLiv == 0) return b;
  vec3 p = vFl; float ax = abs(p.x), z = p.z; float sy = p.y - uBody.z - uBody.w * z;
  if (uLiv == 1) { float m = lA(abs(ax - .165) - .085); m = max(m, lA(abs(ax - .285) - .006)); return mix(b, uCol2, m); }
  if (uLiv == 2) { float s = step(ax * .55 - .12, .55) * step(.62, ax) * step(-.5, -vM.y) * step(uBody.x + .30, z);
    float t1 = clamp((z - uBody.x) / (.42 - uBody.x), 0., 1.), t2 = clamp((uBody.y - z) / (uBody.y + .18), 0., 1.);
    float a = max(abs(sy - mix(.02, -.235, t1)) - .078 * t1, z - .40 - (sy + .24) * .9), c = max(abs(sy - mix(.03, -.115, t2)) - .070 * t2, -.14 + (sy + .1) * .9 - z);
    float m = max(lA(a), lA(c)); float k = lA(max(abs(sy - mix(.02, -.235, t1) + .078 * t1 + .022) - .004, z - .36 - (sy + .24) * .9)) * step(.05, t1); return mix(b, uCol2, max(m, k) * s); }
  if (uLiv == 3) { float m = max(lA(-vM.x), step(.5, vM.y)); return mix(b, uCol2, m); }
  if (uLiv == 4) { float t = (z * .80 - (p.y - .6) * .75 - .15) / 1.9 + .5; float f = abs(fract((z * .86 - p.y * .5) * 13.) - .5) * 2.; float w = fwidth((z * .86 - p.y * .5) * 26.); float th = clamp(t, 0., 1.); float m = smoothstep(-w, w, th * 1.1 - .05 - f); m = mix(m, th, smoothstep(.5, 1.6, w)); return mix(b, uCol2, m); }
  if (uLiv == 5) { vec2 q = vec2((z - uNum.x) * (p.x > 0. ? -1. : 1.), p.y - uNum.y) / uNum.z; float on = step(.5, ax); vec2 h = vec2(-p.x, z - uHood.x) / uHood.y; if (p.y > uHood.z && z < uHood.w) { q = h; on = 1.; }
    vec2 u = q * .5 + .5; vec4 c = texture2D(tNum, clamp(u, .001, .999)); float m = max(lA(abs(sy + .30) - .016), lA(abs(sy + .345) - .005)) * step(.45, ax); b = mix(b, uCol2, m); float i = step(max(abs(q.x), abs(q.y)), 1.); return mix(b, mix(uCol2, vec3(.80), c.r), c.a * i * on); }
  if (uLiv == 7) { // police: a reflective band of yellow green and blue blocks along the side, a blue line over it, the word on the doors and the bonnet
    float sd = step(.62, ax) * step(-.5, -vM.y); vec3 yg = vec3(.56, .80, .02), bl = vec3(.008, .045, .36);
    float blk = lA(.25 - abs(fract((z + sy * .55) / .52) - .5)); b = mix(b, mix(yg, bl, blk), lA(abs(sy + .47) - .085) * sd); b = mix(b, bl, lA(abs(sy + .355) - .011) * sd);
    vec2 q = vec2((z - uNum.x) * (p.x > 0. ? -1. : 1.), p.y - uNum.y) / uNum.z; float on = sd; vec2 h = vec2(-p.x, z - uHood.x) / uHood.y; if (p.y > uHood.z && z < uHood.w) { q = h; on = 1. - step(.5, vM.y); }
    q.y *= 4.; float c = texture2D(tNum, clamp(q * .5 + .5, .002, .998)).a * step(max(abs(q.x), abs(q.y)), 1.); return mix(b, bl, c * on); }
  vec3 q = p * vec3(1.5, 2.1, 1.15); float n = lN(q + 3.1) + .42 * lN(q * 2.3 + 9.) + .16 * lN(q * 5.1); float g = n * 15.; float w = fwidth(g); float l = abs(fract(g) - .5); float mj = step(4.5, mod(floor(g), 5.) + .6); float ln = 1. - smoothstep(0., 1., (.5 - l) / max(w, 1e-4) - mix(.55, 1.25, mj)); return mix(b, uCol2, ln * (1. - smoothstep(.35, .8, w)));
}`;
// shut lines, drawn from the distance in vM.z: gap, rolled edge, soft shade; width never drops under a pixel, darkness does
const GAPS = `
float gD = (1. - vM.z) * .1, gPx = .62 * length(vec2(length(dFdx(vFl)), length(dFdy(vFl)))), gK = 0.; vec3 gT = vec3(0.);
if (vM.z > .5) { float h = max(.0021, gPx * .75); gK = min(1., 1.2 * .0021 / h) * (1. - smoothstep(h - gPx * .5, h + gPx * .5, gD)); gK = 1. - (1. - gK) * (1. - .20 * (1. - smoothstep(.002, .010 + gPx, gD))); }
`;
// clear coat: very close, a trace of orange peel
const ROLL = `
if (vM.z > .5 && uRoll > 0.) { vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px); float dt = dot(px, r1); vec3 gr = sign(dt) * (dFdx(gD) * r1 + dFdy(gD) * r2) / max(abs(dt), 1e-9); gT = -gr * min(1., 1. / max(length(gr), 1e-4)) * .75 * (1. - smoothstep(.0021, .0062, gD)) * (1. - smoothstep(.0010, .0034, gPx)); normal = normalize(normal + gT); }`;
const COAT = `
clearcoatNormal = normalize(clearcoatNormal + gT);
#ifdef LIVECUBE
{ float op = 1. - smoothstep(.0006, .0022, gPx); if (op > 0.) { vec3 q = vFl * 150.; float n0 = lN(q); clearcoatNormal = normalize(clearcoatNormal + (vec3(lN(q + vec3(.5, 0., 0.)), lN(q + vec3(0., .5, 0.)), lN(q + vec3(0., 0., .5))) - n0) * .0035 * op); } }
#endif`;
// form: lamps and sky are above, the street is dark below; a long light card in the show gives the shoulder its edge
const PAINTLIT = `
#ifdef USE_FOG
if (vPt > .5) { vec3 wn = inverseTransformDirection(normal, viewMatrix); float up = smoothstep(-.30, .92, wn.y), low = smoothstep(.12, .92, vFl.y), nv = saturate(dot(normal, geometryViewDir)), nk = max(uNight, uShow);
  reflectedLight.indirectDiffuse *= mix(1., mix(.54, 1.16, up) * mix(.70, 1.04, low), .86 + .14 * nk) * mix(vec3(1.), mix(vec3(.98, .985, 1.015), vec3(1.03, 1., .96), up), nk) * mix(.72, 1.06, nv);
  { float dl = dot(diffuseColor.rgb, vec3(.333)), dk = mix(1., .56, smoothstep(.03, .40, dl)); reflectedLight.directDiffuse *= dk; reflectedLight.indirectDiffuse *= mix(1., mix(dk, 1., .35), 1. - uNight); }
  { float dy = vFl.y - uTailY, rz = smoothstep(-.42, -.02, vFl.z - uBody.y); reflectedLight.indirectDiffuse += (diffuseColor.rgb + .02) * vec3(1., .035, .015) * exp(-dy * dy * 60.) * rz * uNight * uE[3].x * .030; }
  #ifdef USE_CLEARCOAT
  { vec3 r = inverseTransformDirection(reflect(-geometryViewDir, geometryClearcoatNormal), viewMatrix); float fr = material.clearcoat * (.062 + .34 * pow(abs(1. - saturate(dot(geometryClearcoatNormal, geometryViewDir))), 4.)); float along = abs(dot(r.xz, uAx)), y = r.y;
    float fw = 1.5 * fwidth(y); float card = smoothstep(.015 - fw, .11 + fw, y) * exp(-max(y - .11, 0.) * 9.) * smoothstep(.985, .60, along); float strip = smoothstep(.030, .012, abs(y - .62)) * smoothstep(.75, .5, along);
    clearcoatSpecularIndirect *= 1. + .20 * nk; clearcoatSpecularIndirect += vec3(1., .985, .96) * (card * 5.2 + strip * 4.) * uShow * fr * mix(.4, 1., vM.w); }
  #endif
}
#endif
` ;
const GAPOUT = `
#ifdef USE_CLEARCOAT
clearcoatSpecularIndirect *= 1. - gK; clearcoatSpecularDirect *= 1. - gK;
#endif
reflectedLight.indirectDiffuse *= 1. - gK; reflectedLight.directDiffuse *= 1. - gK; reflectedLight.indirectSpecular *= 1. - gK; reflectedLight.directSpecular *= 1. - gK;
`;
export const MATERIALS = [];
function patch(mat, kind, U) {
  const phys = mat.isMeshPhysicalMaterial, paint = kind === 'paint' || kind === 'uber';
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aM; attribute float aPaint; varying vec4 vM; varying float vPt; varying vec3 vFl; varying vec2 vPl;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvM = aM; vPt = aPaint; vFl = position; vPl = uv;');
    if (kind === 'multi' || kind === 'uber') s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uDash; varying vec3 vCab; uniform vec4 uSw; uniform vec3 uSwC; uniform vec3 uSwA;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCab = (modelViewMatrix * vec4(uDash, 1.)).xyz; if (swA != 0.) { vec3 swQ = transformed - uSwC; transformed = uSwC + swQ * swK + cross(uSwA, swQ) * swS + uSwA * dot(uSwA, swQ) * (1. - swK); }')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nfloat swA = uv.x == 0. && uv.y < 0. ? -uv.y * uSw.x : 0., swK = cos(swA), swS = sin(swA); if (swA != 0.) objectNormal = objectNormal * swK + cross(uSwA, objectNormal) * swS + uSwA * dot(uSwA, objectNormal) * (1. - swK); // the steering wheel and the hands on it turn about the column');
    if (kind === 'wheel') s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTyR;').replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\nif (length(position.yz) > uTyR) { vec3 tq = (instanceMatrix * vec4(position, 1.)).xyz; float tk = 1. - smoothstep(.0, .085, tq.y); if (tk > 0.) { vec3 td = normalize(instanceMatrix[0].xyz) * sign(position.x) * .0075 * tk * tk; td.y += max(.0045 - tq.y, 0.); transformed += td * mat3(instanceMatrix); } } // the tyre stands on a flat patch and bulges beside it\n#endif');
    if (kind === 'lod2') s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPc;').replace('#include <color_vertex>', 'vColor = color; vPc = vec2(0.);\n#ifdef USE_INSTANCING\n{ ivec2 pq = ivec2(floor(instanceMatrix[3].xz * 2.)); int ph = (pq.x * 73856093) ^ (pq.y * 19349663); ph = (ph >> 5) & 7; vPc = vec2(float(ph & 1) * .5, float(ph >> 1) * .25); } // each parked car takes one of the eight plates, by where it stands\n#endif\n#ifdef USE_INSTANCING_COLOR\nvColor.rgb *= mix(vec3(1.), instanceColor.rgb, aPaint);\n#endif');
    let F = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vM; varying float vPt; varying vec3 vFl; varying vec2 vPl; ' + (kind === 'lod2' ? 'varying vec2 vPc; ' : '') + 'uniform vec3 uPaint; uniform float uFlake; uniform vec3 uE[10]; uniform sampler2D tPlate; uniform vec4 uPlate; uniform float uTint; uniform vec4 uRim; uniform sampler2D tScr; uniform vec2 uAx; uniform vec4 uBody; uniform float uRoll; uniform vec4 uInd;' + (kind === 'multi' || kind === 'uber' ? ' varying vec3 vCab;' : '') + (kind === 'glass' ? ' uniform vec3 uDash;' : '') + (kind === 'wheel' ? ' uniform vec4 uSw;' : '') + (paint ? LIVERY : ''));
    if (kind === 'glass') F = F.replace('#include <color_fragment>', '#include <color_fragment>\nfloat gSky = 0., gT = vPt > .5 ? mix(.36, .97, uTint * uTint) : vPt; if (vPt > .5) { vec3 gq = normalize(cross(dFdx(vFl), dFdy(vFl))); float gFr = 1. - smoothstep(uDash.z + .50, uDash.z + .72, vFl.z), gRs = smoothstep(.35, .6, abs(gq.z)) * step(uBody.y * .5, vFl.z); gT *= mix(mix(1., .72, gRs), .80, gFr); gSky = gRs; } { float gf = 1. - abs(dot(normalize(vNormal), normalize(vViewPosition))); gf *= gf; if (vPt > .5) { diffuseColor.rgb += vec3(.004, .020, .013) * gf; gT = mix(gT, 1., gf * gf * .55); vec3 gn = normalize(cross(dFdx(vFl), dFdy(vFl))); if (abs(gn.z) > .40 && abs(gn.x) < .5 && vFl.z > uBody.y * .5 && abs(vFl.x) < .56) { float hq = vFl.y / .034, hw = fwidth(hq), hl = (1. - smoothstep(.012, .012 + hw, abs(fract(hq) - .5))) * (1. - smoothstep(.05, .16, hw)) * .55; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.085, .045, .022), hl); gT = mix(gT, 1., hl * .8); } } } if (vPt <= .5) { float lf = 1. - abs(dot(normalize(vNormal), normalize(vViewPosition))); gT = mix(gT, .62, lf * lf); } float gFt = 0.; if (vPt > .5 && vM.z > .0) { float fr = min(vM.z, 1.); vec2 fq = vec2(vFl.x, vFl.y * 1.25 + vFl.z * .45) / .0058; float fw = max(fwidth(fq.x), fwidth(fq.y)), rr = fr * .74, fd = length(fract(fq) - .5); gFt = mix(1. - smoothstep(rr - fw, rr + fw, fd), min(1., 3.1416 * rr * rr), smoothstep(.35, .9, fw)); gFt = max(gFt, step(.999, fr)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.0035), gFt); gT = mix(gT, 1., gFt); gSky *= 1. - gFt; } diffuseColor.a = gT;').replace('#include <opaque_fragment>', 'if (vPt <= .5) outgoingLight += vec3(.030, .034, .040) * (1. - clamp((uE[7].x - 1.) * .2, 0., 1.)) * (1. - abs(dot(normalize(vNormal), normalize(vViewPosition)))); outgoingLight += vec3(.115, .150, .200) * gSky * (1. - clamp((uE[7].x - 1.) * .2, 0., 1.)) * mix(.25, 1., smoothstep(uDash.y - .05, uDash.y + .42, vFl.y)); diffuseColor.a = clamp(max(gT, dot(outgoingLight, vec3(.4))), 0., 1.); outgoingLight /= max(diffuseColor.a, .02);\n#include <opaque_fragment>');
    else {
      F = F.replace('#include <color_fragment>', '#include <color_fragment>\n' + (paint ? 'if (vPt > .5) diffuseColor.rgb = livery(uPaint);\n' : '') + (kind === 'paint' ? GAPS : '') + (kind === 'wheel' ? 'float wBl = uSw.y * smoothstep(.055, .12, length(vFl.yz)) * smoothstep(.1, .6, vM.y); if (vPt > .5) diffuseColor.rgb = mix(diffuseColor.rgb, uRim.rgb * (vColor.r > .3 ? 1. : .62), uRim.a);\n#ifdef USE_NORMALMAP\n{ float tyH = texture2D(normalMap, vNormalMapUv).a; diffuseColor.rgb *= .50 + min(tyH, .5) + max(tyH - .5, 0.) * .30; }\n#endif\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(.075, .077, .082), wBl * .82);\n' : '') + (kind === 'lod2' ? 'if (vPl.x > .001) diffuseColor.rgb *= texture2D(tPlate, vPl + vPc).rgb;\n' : '') + (kind === 'multi' || kind === 'uber' ? 'vec3 plT = texture2D(tPlate, vPl * uPlate.zw + uPlate.xy).rgb; if (vPl.x > .001) { float plE = texture2D(tPlate, (vPl + vec2(.0011, .0028)) * uPlate.zw + uPlate.xy).g - plT.g; diffuseColor.rgb *= plT * (1. + plE * .6); } vec3 emC = vColor.rgb; if (vPl.x < -.001) { emC = texture2D(tScr, vec2(-vPl.x, vPl.y)).rgb; diffuseColor.rgb = vec3(.006); } if (vM.z > 19.) { vec2 hq = vec2(vFl.x, vFl.y * 1.1547) / .030; hq.x += .5 * floor(mod(floor(hq.y), 2.)); hq = abs(fract(hq) - .5); float hd = max(hq.x, hq.y * .72 + hq.x * .36), hw = fwidth(vFl.x) / .030 + fwidth(vFl.y) / .030; diffuseColor.rgb *= mix(mix(.06, 1.5, smoothstep(.40 - hw * .5, .40 + hw * .5, hd)), .5, smoothstep(.35, 1.1, hw)); }\n' : ''))
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + (kind === 'multi' || kind === 'uber' ? '{ int ei = int(vM.z + .5); float eg = 1.; if (ei == 2 || ei == 3) { float q = (vFl.x - vFl.z * sign(vFl.x) * (ei == 2 ? 1. : -1.)) / .0135, w = fwidth(q); eg = mix(1., .62 + .62 * smoothstep(.02, .30, abs(fract(q) - .5)), 1. - smoothstep(.18, .5, w)); float gv = abs(dot(normal, normalize(vViewPosition))); eg *= .50 + .80 * gv * gv; } if (ei > 19) {} else if (ei > 11) { totalEmissiveRadiance += diffuseColor.rgb * vec3(.90, .95, 1.) * (1. - clamp((uE[7].x - 1.) * .2, 0., 1.)) * .75; vec3 cl = vCab + vViewPosition; float cd = dot(cl, cl); totalEmissiveRadiance += diffuseColor.rgb * vec3(.62, .82, 1.) * (uE[7].x - 1.) * (.35 + .65 * max(dot(normal, cl * inversesqrt(cd + 1e-4)), 0.)) * .085 / (.30 + cd); } else if (ei == 10) totalEmissiveRadiance += vec3(1., .40, .015) * (vFl.x < 0. ? uInd.x : uInd.y); else { vec3 em = emC * uE[ei] * eg; if (ei == 2 || ei == 3) { float ia = (vFl.x < 0. ? uInd.z : uInd.w) * (ei == 2 ? 1. : clamp(vPl.y, 0., 1.) * step(abs(vPl.x), .0005)); em = mix(em, vec3(1., .40, .015) * (vFl.x < 0. ? uInd.x : uInd.y) * eg * 1.2, ia); } totalEmissiveRadiance += em; } if (vPl.x > .001 && vFl.z > 0.) totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .97, .90) * clamp((uE[7].x - 1.) * .2, 0., 1.) * .85; }' : ''));
    }
    F = F.replace('#include <roughnessmap_fragment>', `float roughnessFactor = ${kind === 'paint' ? 'roughness' : kind === 'uber' ? 'mix(vM.x, roughness, vPt)' : kind === 'lod2' ? 'mix(vM.x, .17, vPt)' : kind === 'wheel' ? 'mix(vM.x, .52, wBl)' : 'vM.x'};`)
      .replace('#include <metalnessmap_fragment>', `float metalnessFactor = ${kind === 'paint' ? 'metalness' : kind === 'uber' ? 'mix(vM.y, metalness, vPt)' : kind === 'glass' ? '0.' : kind === 'lod2' ? 'vM.y * (1. - vPt)' : 'vM.y'};`)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n{ float ao = vM.w; reflectedLight.indirectDiffuse *= ao; float so = mix(ao, 1., .25); reflectedLight.indirectSpecular *= so;\n#ifdef USE_CLEARCOAT\nclearcoatSpecularIndirect *= so;\n#endif\n}' + (paint ? PAINTLIT : '') + (kind === 'paint' ? GAPOUT : ''));
    if (phys && paint) F = F.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_FOG\nmaterial.clearcoatF0 = vec3(.095 - .033 * uNight);\n#endif\n' + (kind === 'uber' ? ' material.clearcoat *= vPt;' : '')); // a waxed coat mirrors a little more than bare lacquer
    if (paint) F = F.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 fp = mat3(.36, .48, -.80, -.80, .60, 0., .48, .64, .60) * vFl * 1250.; float fw = length(fwidth(fp)); if (fw < 1.6 && uFlake > 0.) { ivec3 ci = ivec3(floor(fp)); uint hh = (uint(ci.x) * 73856093u) ^ (uint(ci.y) * 19349663u) ^ (uint(ci.z) * 83492791u); hh = (hh ^ (hh >> 13u)) * 1274126177u; hh ^= hh >> 16u; vec3 h = vec3(float(hh & 1023u), float((hh >> 10u) & 1023u), float((hh >> 20u) & 1023u)) / 1023. - .5; normal = normalize(normal + h * uFlake * (1. - smoothstep(.5, 1.6, fw)) * vPt); }
        if (uPearl.a > 0. && vPt > .5) { float pf = 1. - saturate(dot(normal, normalize(vViewPosition))); diffuseColor.rgb = mix(diffuseColor.rgb, uPearl.rgb, smoothstep(.08, .85, pf) * uPearl.a); } }` + (kind === 'paint' ? ROLL : '')).replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\n' + (kind === 'paint' ? COAT : ''));
    s.fragmentShader = F;
  };
  mat.customProgramCacheKey = () => 'strom-' + kind; MATERIALS.push(mat); return mat;
}
const uni = () => ({ uPaint: { value: new THREE.Color(1, 1, 1) }, uFlake: { value: .2 }, uE: { value: Array.from({ length: 10 }, () => new THREE.Vector3()) }, tPlate: { value: plateTexture() }, uPlate: { value: new THREE.Vector4(0, 0, 1, 1) }, uTint: { value: .72 }, uRim: { value: new THREE.Vector4(1, 1, 1, 0) }, uLiv: { value: 0 }, uCol2: { value: new THREE.Color(0) }, uPearl: { value: new THREE.Vector4() }, uBody: { value: new THREE.Vector4() }, uNum: { value: new THREE.Vector4(0, .6, .3, 0) }, uHood: { value: new THREE.Vector4() }, tNum: { value: blank() }, tScr: { value: screenTexture() }, uAx: { value: new THREE.Vector2(0, 1) }, uDash: { value: new THREE.Vector3(0, 1, 0) }, uTailY: { value: .8 }, uRoll: { value: 1 }, uTyR: { value: 9 }, uInd: { value: new THREE.Vector4() }, uSw: { value: new THREE.Vector4() }, uSwC: { value: new THREE.Vector3() }, uSwA: { value: new THREE.Vector3(0, 0, 1) } });
let tBlank; const blank = () => { if (!tBlank) { tBlank = new THREE.DataTexture(new Uint8Array(4), 1, 1); tBlank.needsUpdate = true; } return tBlank; };
let shared;
function sharedMats() {
  if (shared) return shared; shared = {};
  shared.wheel = patch(new THREE.MeshStandardMaterial({ vertexColors: true, normalMap: tyreTexture(), normalScale: new THREE.Vector2(.9, .9) }), 'wheel', uni());
  shared.lod2 = patch(new THREE.MeshStandardMaterial({ vertexColors: true }), 'lod2', uni());
  shared.glass = patch(new THREE.MeshPhysicalMaterial({ vertexColors: true, transparent: true, depthWrite: false, ior: 1.6 }), 'glass', uni());
  shared.shadow = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); MATERIALS.push(shared.shadow);
  return shared;
}
// material for instanced parked cars: instanceColor tints only the paint
export const lodMaterial = () => sharedMats().lod2;
export const lodGeometry = id => build(id, 2).multi;
// is the body of this car at this lod made already; and make it (a third of a second for lod 0: for quiet moments)
export const built = (id, lod) => !!cache[id + lod];
export const prebuild = (id, lod) => { build(id, lod); };

/* ------------------------------------------------------------------ public API */
export function createCar(id, { color = PAINTS[0].hex, lod: lodIn = 0, seed = 1, tune = null, rich = false } = {}) {
  const show = lodIn === 'show', lod = show ? 0 : lodIn;
  const b = build(id, lod, show, rich), d = b.d, sm = sharedMats(), root = new THREE.Group(), body = new THREE.Group(), R = rng(seed + id.length * 77), U = uni();
  root.name = 'car-' + id; root.add(body); U.uRoll.value = show ? 0 : 1; U.uTyR.value = (d.wheel.rr ?? d.R * .735) + .004; { const w = lod ? d.swAt1 : d.swAt; if (w) { U.uSwC.value.set(w[0], w[1], w[2]); U.uSwA.value.set(w[3], w[4], w[5]); } } U.uDash.value.set(-.12, d.gy + .02, (d.dash ?? d.seat[0] - .82) + .42);
  const cell = [floor(R() * 2) * .5, floor(R() * 4) * .25], num0 = 2 + floor(R() * 97); U.uPlate.value.set(cell[0], cell[1], 1, 1);
  const paintProps = { vertexColors: true, metalness: .6, roughness: .36, clearcoat: 1, clearcoatRoughness: .025, ior: 1.5 };
  const mats = [], add = (g, m, name, shadow = true) => { const o = new THREE.Mesh(g, m); o.name = name; o.castShadow = shadow; o.receiveShadow = true; body.add(o); return o; };
  let pm;
  if (lod === 0) {
    pm = patch(new THREE.MeshPhysicalMaterial(paintProps), 'paint', U); const mm = patch(new THREE.MeshStandardMaterial({ vertexColors: true }), 'multi', U); mats.push(pm, mm);
    add(b.paint, pm, 'paint'); { const o = add(b.multi, mm, 'multi'); if (b.room) { o.onBeforeShadow = () => { b.multi.setDrawRange(0, b.room); }; o.onAfterShadow = () => { b.multi.setDrawRange(0, Infinity); }; } } const gm = patch(new THREE.MeshPhysicalMaterial({ vertexColors: true, transparent: true, depthWrite: false, ior: 1.6 }), 'glass', U); mats.push(gm); const g = add(b.glass, gm, 'glass', false); g.renderOrder = 2;
  } else if (lod === 1) { pm = patch(new THREE.MeshPhysicalMaterial(paintProps), 'uber', U); mats.push(pm); add(b.multi, pm, 'body'); if (b.glass) { const gm = patch(new THREE.MeshPhysicalMaterial({ vertexColors: true, transparent: true, depthWrite: false, ior: 1.6 }), 'glass', U); mats.push(gm); add(b.glass, gm, 'glass', false).renderOrder = 2; } }
  else { const m = add(b.multi, sm.lod2, 'body'); pm = null; const c = new THREE.InstancedMesh(b.multi, sm.lod2, 1); c.setMatrixAt(0, ident); c.setColorAt(0, new THREE.Color(color)); body.remove(m); body.add(c); c.castShadow = true; root.userData.inst = c; }
  const empty = b.multi, ap = lod === 0 ? add(empty, pm, 'aeroPaint') : null, am = lod < 2 ? add(empty, mats[lod ? 0 : 1], 'aero') : null; if (ap) ap.visible = false; if (am) am.visible = false;
  // contact shadow and boost pool
  const sh = new THREE.Mesh(b.shadow, sm.shadow); sh.position.y = .012; sh.renderOrder = -1; sh.name = 'contact'; root.add(sh);
  const pool = new THREE.Mesh(b.pool, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0 })); MATERIALS.push(pool.material); mats.push(pool.material); pool.position.y = .016; pool.visible = false; pool.name = 'pool'; root.add(pool);
  // wheels: four proxies drive one instanced mesh
  const wheels = [], tw = d.track / 2, home = [[-tw + b.inF, f0(d)], [tw - b.inF, f0(d)], [-tw, -f0(d)], [tw, -f0(d)]].map(([x, z]) => new THREE.Vector3(x, d.R, z));
  for (let i = 0; i < 4; i++) { const o = new THREE.Object3D(); o.position.copy(home[i]); o.name = ['FL', 'FR', 'RL', 'RR'][i]; o.rotation.order = 'YXZ'; root.add(o); wheels.push(o); }
  let wi, ci; const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), one = new THREE.Vector3(1, 1, 1), ws = [one, one, new THREE.Vector3(d.wheel.rearW ?? 1, 1, 1), new THREE.Vector3(d.wheel.rearW ?? 1, 1, 1)];
  if (lod < 2) { const wm = patch(new THREE.MeshStandardMaterial({ vertexColors: true, normalMap: tyreTexture(), normalScale: new THREE.Vector2(.9, .9) }), 'wheel', U); mats.push(wm); const mk = g => { const o = new THREE.InstancedMesh(g, wm, 4); o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.castShadow = o.receiveShadow = true; o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, d.R, 0), d.l * .6); root.add(o); return o; }; wi = mk(wheelGeo(id, lod, 0, show)); wi.name = 'wheels'; if (b.caliper) { ci = mk(b.caliper); ci.name = 'calipers'; ci.castShadow = false; } }
  const E = U.uE.value, dims = { l: d.l, w: d.w, h: d.h, wheelbase: d.wb, track: d.track, radius: d.R };
  const st0 = { steer: 0, spin: 0, brake: 0, boost: 0, roll: 0, pitch: 0, heave: 0, night: 0, reverse: 0 };
  let sp0 = 0, spV = 0, spB = 0, T = null, drop = 0, tick = 0, tex = [], pol = false; const glow = { color: new THREE.Color(0), on: false, level: 0 };
  function update(st = st0) {
    const { steer = 0, spin = 0, brake = 0, boost = 0, roll = 0, pitch = 0, heave = 0, night = 0, reverse = 0, ind = 0 } = st;
    body.position.y = heave - drop; body.rotation.set(pitch, 0, roll);
    if (lod === 2) return; U.uAx.value.set(-sin(root.rotation.y), -cos(root.rotation.y));
    { let ds = spin - sp0; sp0 = spin; if (abs(ds) > 3000) ds -= 6283.18 * Math.sign(ds); const lim = .36 * 2 * PI / (T?.rim ? 6 : d.wheel.n), a = abs(ds), dt = clamp((st.time ?? 0) - (st.t0 ?? 0), .004, .1); st.t0 = st.time; if (a > 60) spV = spin; else spV += Math.sign(ds) * min(a, lim); spB = lerp(spB, ss(20, 62, a > 60 ? 0 : a / dt), .2); U.uSw.value.y = spB; } // a wheel never turns further in one picture than the eye can follow (it would seem to stand or run backwards); its spokes melt together as it turns faster
    for (let i = 0; i < 4; i++) {
      const L = i % 2 === 0, w = wheels[i], sy = i < 2 ? clamp(steer * .82, -.46, .46) : 0; hub.copy(w.position); if (i < 2) hub.x += (L ? 1 : -1) * .115 * abs(sin(sy)) * (T?.kit === 2 ? .5 : 1); w.rotation.set(-spV, sy, 0);
      e.set(-spV, sy, 0); q.setFromEuler(e); if (L) { q2.set(0, 1, 0, 0); q.multiply(q2); } m.compose(hub, q, ws[i]); wi.setMatrixAt(i, m);
      if (ci) { e.set(0, sy, 0); q.setFromEuler(e); if (L) { q2.set(0, 0, 1, 0); q.multiply(q2); } m.compose(hub, q, ws[i]); ci.setMatrixAt(i, m); }
    }
    wi.instanceMatrix.needsUpdate = true; if (ci) ci.instanceMatrix.needsUpdate = true; U.uSw.value.x = clamp(steer * 2.4, -1.2, 1.2);
    const bo = clamp(boost, 0, 1), n = clamp(night, 0, 1), k = lerp(2.6, show ? 2.7 : 11, n) + bo * 8;
    E[1].set(1, .97, .92).multiplyScalar(lerp(.6, show ? 1.15 : 17, n)); E[2].set(lerp(1, .35, bo) * k, lerp(1, 1.0, bo) * k, lerp(1.03, 1.15, bo) * k);
    E[3].set(1, 1, 1).multiplyScalar(lerp(5, 25, n) + brake * lerp(16, 9, n)); E[4].set(1, 1, 1).multiplyScalar(n * 1 + brake * 28);
    E[5].setScalar(reverse ? 16 : 0); tick = st.time ?? tick + 1 / 60; { const on = (tick * 1.45) % 1 < .55 ? lerp(5, 8.5, n) : 0, l = ind === -1 || ind === 2 ? 1 : 0, r = ind === 1 || ind === 2 ? 1 : 0; U.uInd.value.set(on * l, on * r, l, r); } // indicators: -1 left, 1 right, 2 both glow.level = glow.on ? (T.glowPulse ? .28 + .72 * (.5 + .5 * sin(tick * 3.1)) ** 1.6 : 1) : 0; E[6].set(.55, 1, 1.1).multiplyScalar(bo * (glow.on ? 60 : 160)); if (glow.on) { E[6].x += glow.color.r * 190 * glow.level; E[6].y += glow.color.g * 190 * glow.level; E[6].z += glow.color.b * 190 * glow.level; } E[7].set(1, 1.5, 2).multiplyScalar(lerp(1, 6, n));
    if (pol) { const u = (tick * 1.9) % 1, off = lerp(.02, .002, n), fl = x => x < .09 || (x > .16 && x < .25) ? 1 : off, k = lerp(30, 46, n); E[8].setScalar(fl(u) * k); E[9].setScalar(fl((u + .5) % 1) * k); } // two quick flashes left, two right
    pool.visible = bo > .01; pool.material.color.setRGB(.02 * bo, .06 * bo, .07 * bo);
  }
  let hex0 = color; const cA = new THREE.Color(), cB = new THREE.Color(), hsl = {};
  function setColor(hex) {
    hex0 = hex; if (lod === 2) { root.userData.inst.setColorAt(0, new THREE.Color(hex)); root.userData.inst.instanceColor.needsUpdate = true; return; }
    const p = PAINTS.find(x => x.hex === hex) ?? { metal: .5, flake: .14 }, fin = T?.finish, P = U.uPaint.value.setHex(hex), pk = max(P.r, P.g, P.b), F = (metal, rough, cc, flake, ccr = .025) => { pm.metalness = metal; pm.roughness = rough; pm.clearcoat = cc; pm.clearcoatRoughness = ccr; U.uFlake.value = lod ? 0 : flake; };
    if (pk > .60) P.multiplyScalar(lerp(1, .60 / pk, .8)); // very light paint is held under the point where the sun burns it out to a white blob
    U.uPearl.value.w = 0;
    if (fin === 'metallic') F(.66, .34, 1, .20); else if (fin === 'gloss') F(0, .5, 1, 0);
    else if (fin === 'matte') F(.25, .56, .0001, 0); else if (fin === 'chrome') { P.lerp(cA.setRGB(.86, .87, .88), .52); F(1, .045, .0001, 0); }
    else if (fin === 'pearl') { F(.42, .32, 1, .16); cA.setHex(hex).getHSL(hsl); cB.setHSL((hsl.h + .17) % 1, min(1, hsl.s * .8 + .22), clamp(hsl.l * 1.15 + .10, 0, .72)); U.uPearl.value.set(cB.r, cB.g, cB.b, .85); }
    else F(p.metal, lerp(.55, .34, min(1, p.metal * 1.6)), 1, p.flake);
  }
  const f = b.f, setGeo = (o, g) => { if (!o) return; o.visible = !!g; if (g) o.geometry = g; };
  function setTune(t) {
    T = t ? { ...t } : null; if (lod === 2) return api; const q = T ?? {}, kit = q.kit | 0, gl = q.glow ? 1 : 0, sp = q.spoiler ?? 1; pol = !!q.police || q.livery === 7; if (pol) { hex0 = 0xeef0ee; T.finish = 'gloss'; }
    const A = aero(id, show ? 0 : lod, sp, kit, gl, pol ? 1 : 0); setGeo(ap, A.paint); setGeo(am, A.multi); wi.geometry = wheelGeo(id, lod, q.rim | 0, show);
    const wide = kit === 2 ? .040 : 0; for (let i = 0; i < 4; i++) { wheels[i].position.x = home[i].x + (i % 2 ? wide : -wide); ws[i].x = (i > 1 ? d.wheel.rearW ?? 1 : 1) * (wide ? 1.10 : 1); }
    drop = clamp(+q.drop || 0, 0, 1) * .045; U.uTailY.value = (d.lampAt ?? [0, 0, 0, .875])[3]; U.uTint.value = clamp(q.tint ?? .72, 0, 1);
    if (q.rimColor === undefined || q.rimColor === null) U.uRim.value.w = 0; else { cA.setHex(q.rimColor); U.uRim.value.set(cA.r, cA.g, cA.b, 1); }
    U.uLiv.value = pol ? 7 : clamp(q.livery | 0, 0, 6); U.uCol2.value.setHex(q.color2 ?? 0x0c0d10);
    const s1 = f.sh(1), s0 = f.sh(-1), zd = d.numAt ?? [-.25, f.sh(-.25) - .20, .20]; U.uBody.value.set(f.zf, f.zr, (s0 + s1) / 2, (s1 - s0) / 2); U.uNum.value.set(zd[0], pol ? f.sh(zd[0]) - .215 : zd[1], pol ? .40 : zd[2], 0); U.uHood.value.set(lerp(f.zf, d.ws[0][0], .60), pol ? .40 : .235, f.top(f.zf + .1) - .02, d.ws[0][0] - .06);
    for (const x of tex) x.dispose(); tex = []; U.tNum.value = blank(); U.tPlate.value = plateTexture(); U.uPlate.value.set(cell[0], cell[1], 1, 1);
    if (pol) U.tNum.value = politiTexture();
    if (U.uLiv.value === 5) { U.tNum.value = numberTexture(String(q.number ?? num0)); tex.push(U.tNum.value); }
    if (q.plate) { const c = canvas(512, 128); if (c) { drawPlate(c.getContext('2d'), 0, 0, String(q.plate).toUpperCase().slice(0, 10)); const x = texOf(c); tex.push(x); U.tPlate.value = x; U.uPlate.value.set(0, 0, 2, 4); } }
    glow.on = !!q.glow; glow.color.setHex(q.glow || 0); setColor(hex0); return api;
  }
  // geometry is cached and shared; only this car's own materials go
  function dispose() { root.removeFromParent(); for (const m of mats) { m.dispose(); const i = MATERIALS.indexOf(m); if (i >= 0) MATERIALS.splice(i, 1); } wi?.dispose(); ci?.dispose(); for (const x of tex) x.dispose(); }
  const api = { root, body, wheels, update, setColor, dispose, lights: b.lights, dims, shadow: sh, materials: mats, id, lod: lodIn, setTune, glow, get tune() { return T; } };
  setTune(tune); if (lod === 2) setColor(color); update(st0); return api;
}
const hub = new THREE.Vector3(), f0 = d => -d.wb / 2, q2 = new THREE.Quaternion();
