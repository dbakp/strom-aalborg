// STRØM: all sound. No files: everything is synthesised here.
//  - The music is a small streaming synthesiser (class Band). It runs in a worker and hands over short stereo chunks,
//    so the whole score costs the page two audio nodes and no frame time. Without workers it runs on the page in small slices.
//  - Effects and road noise are calculated once (in the same worker) into sample arrays.
//  - The powertrain is live: oscillators whose waves are built from motor and gear-mesh orders.
// The same code runs in an OfflineAudioContext for the tests: createAudio({context}).
// All tunes are original. They share one theme: a rising fourth that steps back down.
const SR = 44100, TAU = Math.PI * 2;
const SIN = new Float32Array(4097); for (let i = 0; i <= 4096; i++) SIN[i] = Math.sin(i / 4096 * TAU);
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const num = (x, d = 0) => Number.isFinite(x) ? x : d;
const hz = m => 440 * Math.pow(2, (m - 69) / 12);
const semi = s => Math.pow(2, s / 12);
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));
function rng(s) { s = (s * 2654435761) >>> 0 || 1; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* ------------------------------------------------------------------ small DSP kit for one-shot sounds */
const F = sec => new Float32Array(Math.max(1, Math.round(sec * SR)));
// breakpoint curve [[t,v],...], a constant or a function; call with rising t
function line(p) {
  if (typeof p === 'number') return () => p;
  if (typeof p === 'function') return p;
  let i = 0;
  return t => {
    if (t < p[i][0]) i = 0; while (i < p.length - 2 && t >= p[i + 1][0]) i++;
    const a = p[i], b = p[i + 1] || a; return t <= a[0] ? a[1] : t >= b[0] ? b[1] : a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]);
  };
}
function noise(sec, seed) { const o = F(sec), r = rng(seed); for (let i = 0; i < o.length; i++) o[i] = r() * 2 - 1; return o; }
// state variable filter in place, the cutoff may be a curve
function filt(x, type, f, q = 0.7) {
  const c = line(f), k = 1 / q; let a = 0, b = 0, g = 0, a1 = 0, a2 = 0, a3 = 0;
  for (let i = 0; i < x.length; i++) {
    if ((i & 31) === 0) { g = Math.tan(Math.PI * clamp(c(i / SR), 15, SR * 0.46) / SR); a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2; }
    const v0 = x[i], v3 = v0 - b, v1 = a1 * a + a2 * v3, v2 = b + a2 * a + a3 * v3; a = 2 * v1 - a; b = 2 * v2 - b;
    x[i] = type === 'lp' ? v2 : type === 'bp' ? v1 * k : v0 - k * v1 - v2;
  }
  return x;
}
function shape(x, env) { const e = line(env); let g = e(0), d = 0; for (let i = 0; i < x.length; i++) { if ((i & 15) === 0) d = (e((i + 16) / SR) - g) / 16; x[i] *= g; g += d; } return x; }
function add(d, s, t = 0, g = 1, rate = 1) {
  let o = Math.round(t * SR);
  if (rate === 1) { const n = Math.min(s.length, d.length - o); for (let i = Math.max(0, -o); i < n; i++) d[o + i] += s[i] * g; return d; }
  for (let p = 0; p < s.length - 1 && o < d.length; p += rate, o++) { if (o < 0) continue; const j = p | 0; d[o] += (s[j] + (s[j + 1] - s[j]) * (p - j)) * g; }
  return d;
}
function peak(x, p = 1) { let m = 1e-9; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > m) m = a; } const g = p / m; for (let i = 0; i < x.length; i++) x[i] *= g; return x; }
function soft(x, drive) { const n = Math.tanh(drive); for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * drive) / n; return x; }
function fadeEnd(x, sec) { const n = Math.min(x.length, Math.round(sec * SR)); for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n; return x; }
function fadeIn(x, sec) { const n = Math.min(x.length, Math.round(sec * SR)); for (let i = 0; i < n; i++) x[i] *= i / n; return x; }
// struck body: [[freq, amp, decaySeconds], ...]
function modes(sec, list, seed = 1, click = 0.0006) {
  const o = F(sec), r = rng(seed);
  for (const [f, a, d] of list) { if (f > SR * 0.45) continue; const w = f / SR, k = Math.exp(-1 / (d * SR)); let p = r() * 0.2, e = a; const n = Math.min(o.length, Math.round(d * SR * 8)); for (let i = 0; i < n; i++) { o[i] += SIN[(p * 4096) & 4095] * e; e *= k; p += w; if (p >= 1) p -= 1; } }
  const n = Math.max(1, Math.round(click * SR)); for (let i = 0; i < n && i < o.length; i++) o[i] *= i / n;
  return fadeEnd(o, Math.min(0.03, sec * 0.3));
}
// additive tone with a moving pitch: h = [[ratio, amp], ...], f and env are curves
function tone(sec, f, h, env = 1, seed = 1) {
  const o = F(sec), fc = line(f), r = rng(seed), P = h.map(() => r()), N = o.length;
  let f0 = fc(0);
  for (let i = 0; i < N; i += 32) {
    const f1 = fc(Math.min(sec, (i + 32) / SR)), n = Math.min(32, N - i), df = (f1 - f0) / 32;
    for (let k = 0; k < h.length; k++) { const ra = h[k][0] / SR, a = h[k][1] * clamp((SR * 0.45 - f1 * h[k][0]) / 2000, 0, 1); if (a <= 0) continue; let p = P[k], fr = f0; for (let j = 0; j < n; j++) { const q = (p - Math.floor(p)) * 4096, u = q | 0; o[i + j] += (SIN[u] + (SIN[u + 1] - SIN[u]) * (q - u)) * a; p += fr * ra; fr += df; } P[k] = p - Math.floor(p); }
    f0 = f1;
  }
  return env === 1 ? o : shape(o, env);
}
// smooth random curve, for wind, wander and wobble
function wander(sec, step, lo, hi, seed) { const r = rng(seed), p = range(Math.ceil(sec / step) + 2, i => [i * step, lo + (hi - lo) * r()]); const l = line(p); return t => l(t); }
// make a seamless loop by folding the tail over the head
function loopify(x, xf) { const n = Math.round(xf * SR), L = x.length - n, o = x.slice(0, L); for (let i = 0; i < n; i++) { const u = i / n; o[i] = x[i] * Math.sqrt(u) + x[L + i] * Math.sqrt(1 - u); } return o; }
const wrapAdd = (d, s, t, g = 1) => { const L = d.length, o = Math.round(t * SR); for (let i = 0; i < s.length; i++) d[(((o + i) % L) + L) % L] += s[i] * g; };
// cheap room for one-shots: a few diffused echoes
function room(x, sec, g, seed = 1, dark = 2600) { const w = F(sec + x.length / SR), r = rng(seed); for (let i = 0; i < 26; i++) { const t = 0.011 + sec * Math.pow(r(), 1.5) * 0.9; add(w, x, t, (r() < 0.5 ? -1 : 1) * Math.exp(-t / (sec * 0.32)) * 0.42); } filt(w, 'lp', dark); add(w, x, 0, 1 / g); for (let i = 0; i < w.length; i++) w[i] *= g; return fadeEnd(w, sec * 0.4); }

/* ================================================================== the band: a streaming synthesiser */
const BL = 32, tL = new Float32Array(BL), tR = new Float32Array(BL);

// subtractive voice: detuned saws or pulses, stereo filter with its own envelope
class Poly {
  constructor(B, ch, P, m, dur, vel, delay, from) {
    const sr = B.sr, U = P.uni || 1; this.ch = ch; this.P = P; this.sr = sr; this.delay = delay; this.dur = dur; this.t = 0; this.off = -1; this.vel = vel; this.g = 0;
    this.f = hz(m); this.gl = from ? Math.log2(hz(from) / this.f) : 0; this.U = U; this.ph = new Float64Array(U + 1); this.ra = new Float64Array(U + 1); this.pl = new Float32Array(U + 1); this.pr = new Float32Array(U + 1);
    const sp = P.spread || 0, nrm = 1 / Math.sqrt(U);
    for (let u = 0; u < U; u++) { const x = U > 1 ? u / (U - 1) * 2 - 1 : 0, pan = clamp((u & 1 ? -1 : 1) * Math.abs(x) * sp + (B.rand() - 0.5) * sp * 0.3, -1, 1), a = (pan + 1) * Math.PI / 4; this.ph[u] = B.rand(); this.ra[u] = Math.pow(2, (x * (P.det || 0) + (B.rand() - 0.5) * 2) / 1200); this.pl[u] = Math.cos(a) * nrm * 1.414; this.pr[u] = Math.sin(a) * nrm * 1.414; }
    this.st = sp > 0; this.a = 0; this.b = 0; this.c = 0; this.d = 0; this.sp = 0; this.lfo = B.rand() * TAU; this.kt = Math.pow(2, (m - 60) / 12 * (P.kt === undefined ? 0.5 : P.kt)); this.seed = 1 + B.rand() * 1e9 | 0;
  }
  level(t) { const P = this.P; let l = t < P.a ? t / P.a : P.s + (1 - P.s) * Math.exp(-(t - P.a) / P.d); if (t > this.dur) l *= Math.exp(-(t - this.dur) / P.r); if (this.off >= 0) l *= Math.exp(-(t - this.off) / 0.05); return l; }
  render(L, R, N) {
    const P = this.P, sr = this.sr; let i = this.delay; if (i >= N) { this.delay -= N; return true; } this.delay = 0;
    const st = this.st, w = P.w || 0, k = 1 / (P.q || 0.8), nl = P.noise || 0;
    while (i < N) {
      const n = Math.min(BL, N - i), t = this.t, t2 = t + n / sr;
      let c = this.gl * Math.exp(-t / (P.glide || 0.04)); if (P.vib) c += P.vib / 1200 * clamp((t - 0.22) / 0.3, 0, 1) * Math.sin(t * TAU * (P.vr || 5.1) + this.lfo); if (P.drop) c += P.drop * Math.exp(-t / 0.018);
      const f = this.f * Math.pow(2, c) / sr;
      tL.fill(0); if (st) tR.fill(0);
      for (let u = 0; u < this.U; u++) {
        const dt = f * this.ra[u], inv = 1 / dt, gl = this.pl[u], gr = this.pr[u]; let p = this.ph[u];
        for (let j = 0; j < n; j++) {
          let x = 2 * p - 1; if (p < dt) { const z = p * inv; x -= z + z - z * z - 1; } else if (p > 1 - dt) { const z = (p - 1) * inv; x -= z * z + z + z + 1; }
          if (w) { let q = p + w; if (q >= 1) q -= 1; let y = 2 * q - 1; if (q < dt) { const z = q * inv; y -= z + z - z * z - 1; } else if (q > 1 - dt) { const z = (q - 1) * inv; y -= z * z + z + z + 1; } x = (x - y) * 0.8; }
          if (st) { tL[j] += x * gl; tR[j] += x * gr; } else tL[j] += x;
          p += dt; if (p >= 1) p -= 1;
        }
        this.ph[u] = p;
      }
      if (nl) { let s = this.seed; for (let j = 0; j < n; j++) { s = Math.imul(s, 1664525) + 1013904223 | 0; const x = s * 4.656612e-10 * nl; tL[j] += x; if (st) tR[j] += x; } this.seed = s; }
      const fa = P.fa || 0.001, fe = t < fa ? t / fa : Math.exp(-(t - fa) / (P.fd || 0.2));
      const cut = clamp(P.cut * this.ch.cut * this.kt * Math.pow(2, (P.env || 0) * fe * (0.55 + 0.45 * this.vel) + (P.lfo ? P.lfo * Math.sin(t * TAU * (P.lr || 0.13) + this.lfo) : 0)), 40, sr * 0.42);
      const g = Math.tan(Math.PI * cut / sr), a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2, g2 = this.level(t2) * this.vel, dg = (g2 - this.g) / n; let gg = this.g, a = this.a, b = this.b, sp = this.sp;
      const sub = P.sub || 0, sf = f * (P.subr || 0.5);
      for (let j = 0; j < n; j++) { const v3 = tL[j] - b, v1 = a1 * a + a2 * v3, v2 = b + a2 * a + a3 * v3; a = 2 * v1 - a; b = 2 * v2 - b; let y = v2; if (sub) { y += SIN[(sp * 4096) | 0] * sub; sp += sf; if (sp >= 1) sp -= 1; } y *= gg; L[i + j] += y; if (!st) R[i + j] += y; gg += dg; }
      this.a = a; this.b = b; this.sp = sp;
      if (st) { a = this.c; b = this.d; gg = this.g; for (let j = 0; j < n; j++) { const v3 = tR[j] - b, v1 = a1 * a + a2 * v3, v2 = b + a2 * a + a3 * v3; a = 2 * v1 - a; b = 2 * v2 - b; R[i + j] += v2 * gg; gg += dg; } this.c = a; this.d = b; }
      this.g = g2; this.t = t2; i += n;
      if (g2 < 0.0004 && t2 > P.a) return false;
    }
    return true;
  }
}
// two operator FM: bells, electric piano, mallets, flute, round basses. ops = [[ratio, index, indexDecay, amp, ampDecay, indexSustain], ...]
class Fm {
  constructor(B, ch, P, m, dur, vel, delay, from) {
    this.ch = ch; this.P = P; this.sr = B.sr; this.delay = delay; this.dur = dur; this.t = 0; this.off = -1; this.vel = vel; this.f = hz(m); this.gl = from ? Math.log2(hz(from) / this.f) : 0; this.n = P.ops.length; this.c = new Float64Array(this.n); this.md = new Float64Array(this.n); this.g = new Float32Array(this.n); this.ix = new Float32Array(this.n);
    const pan = clamp((P.pan || 0) + (B.rand() - 0.5) * (P.spread || 0), -1, 1), a = (pan + 1) * Math.PI / 4; this.pl = Math.cos(a) * 1.414; this.pr = Math.sin(a) * 1.414; this.lfo = B.rand() * TAU; this.tune = Math.pow(2, (B.rand() - 0.5) * (P.det || 3) / 1200); this.soft = clamp(Math.pow(2, (60 - m) / 24), 0.35, 1.5); this.lp = 0; this.bp = 0; this.seed = 1 + B.rand() * 1e9 | 0;
  }
  render(L, R, N) {
    const P = this.P, sr = this.sr; let i = this.delay; if (i >= N) { this.delay -= N; return true; } this.delay = 0;
    while (i < N) {
      const n = Math.min(BL, N - i), t = this.t, t2 = t + n / sr; let c = this.gl * Math.exp(-t / (P.glide || 0.05)); if (P.vib) c += P.vib / 1200 * clamp((t - 0.25) / 0.35, 0, 1) * Math.sin(t * TAU * (P.vr || 4.9) + this.lfo);
      const f = this.f * this.tune * Math.pow(2, c) / sr, at = P.a || 0.002, rel = (t2 > this.dur ? Math.exp(-(t2 - this.dur) / P.r) : 1) * (this.off >= 0 ? Math.exp(-(t2 - this.off) / 0.05) : 1), att = Math.min(1, t2 / at) * rel * this.vel; let mx = 0;
      tL.fill(0);
      for (let o = 0; o < this.n; o++) {
        const O = P.ops[o], g2 = att * O[3] * (O[4] ? Math.exp(-t2 / (O[4] * this.soft)) : 1), i2 = (O[1] * Math.exp(-t2 / O[2]) + (O[5] || 0)) * (0.5 + 0.5 * this.vel) * Math.min(1.2, Math.sqrt(this.ch.cut)) / TAU, cr = O[6] || 1; let g = this.g[o], ix = this.ix[o], p = this.c[o], q = this.md[o]; const dg = (g2 - g) / n, di = (i2 - ix) / n, fq = f * O[0]; if (g2 > mx) mx = g2;
        for (let j = 0; j < n; j++) { let x = p + SIN[(q * 4096) | 0] * ix; x -= Math.floor(x); tL[j] += SIN[(x * 4096) | 0] * g; g += dg; ix += di; p += f * cr; if (p >= 1) p -= 1; q += fq; q -= Math.floor(q); }
        this.g[o] = g2; this.ix[o] = i2; this.c[o] = p; this.md[o] = q;
      }
      if (P.breath) { let s = this.seed, lp = this.lp, bp = this.bp; const w = 2 * Math.sin(Math.PI * Math.min(0.15, f * 2)), g = P.breath * att * (0.4 + Math.exp(-t / 0.06)); for (let j = 0; j < n; j++) { s = Math.imul(s, 1664525) + 1013904223 | 0; lp += w * bp; bp += w * (s * 4.656612e-10 - lp - bp * 0.45); tL[j] += bp * g; } this.seed = s; this.lp = lp; this.bp = bp; }
      let l = this.pl, r = this.pr; if (P.trem) { const z = 1 + P.trem * Math.sin(t * TAU * 4.3 + this.lfo); l *= z; r *= 2 - z; }
      for (let j = 0; j < n; j++) { L[i + j] += tL[j] * l; R[i + j] += tL[j] * r; }
      this.t = t2; i += n; if (mx < 0.0004 && t2 > at) return false;
    }
    return true;
  }
}
// plucked steel string (the langeleik)
class Str {
  constructor(B, ch, P, m, dur, vel, delay) {
    const sr = B.sr, f = hz(m), D = sr / f - 0.5, n = Math.floor(D), r = B.rand; this.ch = ch; this.P = P; this.delay = delay; this.dur = dur * sr; this.sr = sr; this.n = n; this.fr = D - n; this.L = n + 2; this.buf = new Float32Array(this.L); this.w = n; this.last = 0; this.t = 0; this.off = -1; this.i = 0; this.e = 1;
    const c = new Float32Array(n), br = (P.bright || 0.4) * (0.5 + 0.5 * vel); let lp = 0; for (let i = 0; i < n; i++) { lp += ((r() * 2 - 1) - lp) * br; c[i] = lp; } const cut = Math.max(1, Math.round(n * 0.18)); let mx = 1e-6; for (let i = 0; i < n; i++) { this.buf[i] = c[i] - c[(i + cut) % n]; mx = Math.max(mx, Math.abs(this.buf[i])); } for (let i = 0; i < n; i++) this.buf[i] *= vel / mx;
    this.k = Math.pow(0.001, 1 / (f * (P.t60 || 2.2) * clamp(Math.pow(2, (64 - m) / 18), 0.3, 2))); const a = ((P.pan || 0) + (r() - 0.5) * (P.spread || 0) + 1) * Math.PI / 4; this.pl = Math.cos(a) * 1.414; this.pr = Math.sin(a) * 1.414;
  }
  render(L, R, N) {
    let i = this.delay; if (i >= N) { this.delay -= N; return true; } this.delay = 0; const { buf, L: S, n, fr, k, pl, pr } = this; let w = this.w, last = this.last, e = this.e, y = 0; const rel = Math.exp(-1 / (0.09 * this.sr)); let q = this.i, m = 0; const D = this.off >= 0 ? 0 : this.dur;
    for (; i < N; i++, q++) { let a = w - n; if (a < 0) a += S; let b = a - 1; if (b < 0) b += S; y = buf[a] + (buf[b] - buf[a]) * fr; const z = (y + last) * 0.5 * k; last = y; buf[w] = z; if (++w === S) w = 0; if (q > D) e *= rel; const v = z * e * (q < 40 ? q / 40 : 1); if (v > m) m = v; L[i] += v * pl; R[i] += v * pr; }
    this.w = w; this.last = last; this.e = e; this.i = q; this.t = q / this.sr; return m > 0.0003 || q < 4000;
  }
}
// recorded hit (the drums are calculated once per song)
class Hit {
  constructor(B, ch, x, rate, gain, pan, delay, len) { this.ch = ch; this.x = x; this.p = 0; this.rate = rate * SR / B.sr; this.delay = delay; const a = (clamp(pan, -1, 1) + 1) * Math.PI / 4; this.l = Math.cos(a) * 1.414 * gain; this.r = Math.sin(a) * 1.414 * gain; this.t = 0; this.off = -1; this.e = 1; this.sr = B.sr; }
  render(L, R, N) { let i = this.delay; if (i >= N) { this.delay -= N; return true; } this.delay = 0; const x = this.x, e1 = x.length - 1, rate = this.rate, k = this.off >= 0 ? Math.exp(-1 / (0.012 * this.sr)) : 1; let p = this.p, e = this.e; for (; i < N && p < e1; i++, p += rate) { const j = p | 0, y = (x[j] + (x[j + 1] - x[j]) * (p - j)) * e; e *= k; L[i] += y * this.l; R[i] += y * this.r; } this.p = p; this.e = e; return p < e1 && e > 0.001; }
}
// noise sweep for builds
class Sweep {
  constructor(B, ch, sec, up, vel) { this.ch = ch; this.sr = B.sr; this.T = sec; this.up = up; this.v = vel; this.t = 0; this.off = -1; this.a = this.b = this.c = this.d = 0; this.s = 77; this.o = 1; }
  render(L, R, N) {
    const k = 0.9; let s = this.s, { a, b, c, d } = this;
    for (let i = 0; i < N;) { const n = Math.min(BL, N - i), u = Math.min(1, this.t / this.T), z = this.up ? u : 1 - u, f = 260 * Math.pow(24, z), g = Math.tan(Math.PI * Math.min(f, 9000) / this.sr), a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2, am = this.v * (this.up ? u * u : z * z * z) * (this.off >= 0 ? (this.o *= 0.98) : 1); if (this.t >= this.T) return false;
      for (let j = 0; j < n; j++, i++) { s = Math.imul(s, 1664525) + 1013904223 | 0; let v3 = s * 4.656612e-10 - b, v1 = a1 * a + a2 * v3, v2 = b + a2 * a + a3 * v3; a = 2 * v1 - a; b = 2 * v2 - b; L[i] += v1 * am; s = Math.imul(s, 1664525) + 1013904223 | 0; v3 = s * 4.656612e-10 - d; v1 = a1 * c + a2 * v3; v2 = d + a2 * c + a3 * v3; c = 2 * v1 - c; d = 2 * v2 - d; R[i] += v1 * am; } this.t += n / this.sr; }
    this.s = s; this.a = a; this.b = b; this.c = c; this.d = d; return true;
  }
}

/* ------------------------------------------------------------------ drums */
const kick = (f0, f1, ft, dec, click, drive, sec = 0.5) => { const o = F(sec); let p = 0; for (let i = 0; i < o.length; i++) { const t = i / SR; p += (f0 + (f1 - f0) * Math.exp(-t / ft) + 90 * Math.exp(-t / 0.004)) / SR; o[i] = SIN[((p % 1) * 4096) | 0] * Math.exp(-Math.pow(t / dec, 1.35)) * Math.min(1, i / 24); } add(o, shape(filt(noise(0.02, 5), 'lp', 5200), [[0, click], [0.012, 0]])); return peak(fadeEnd(soft(o, drive), 0.08), 0.95); };
const hat = (sec, dec, lo, hi, seed, metal) => { const o = filt(filt(noise(sec, seed), 'hp', lo), 'lp', hi), r = rng(seed), l = []; for (let i = 0; i < 9; i++) l.push([lo * (0.72 + r() * 0.9), metal, dec * (0.7 + r() * 0.8)]); shape(o, t => Math.exp(-t / dec) * Math.min(1, t / 0.0012)); add(o, modes(sec, l, seed)); return peak(fadeEnd(o, sec * 0.3), 0.5); };
const DR = {
  k1: () => kick(50, 160, 0.03, 0.2, 0.5, 1.8), k2: () => kick(52, 190, 0.026, 0.2, 0.6, 1.9), k3: () => kick(56, 170, 0.022, 0.15, 0.5, 1.5, 0.36), k4: () => kick(50, 110, 0.03, 0.21, 0.18, 1.2),
  clap: () => { const o = F(0.34); [0, 0.011, 0.021, 0.03].forEach((t, i) => add(o, shape(filt(filt(noise(0.3, 40 + i), 'bp', 1350, 0.9), 'hp', 500), i < 3 ? [[0, 1], [0.008, 0.1], [0.02, 0]] : u => Math.exp(-u / 0.055)), t, i < 3 ? 0.8 : 1)); return peak(fadeEnd(o, 0.1), 0.75); },
  snG: () => { const o = F(0.42), n = filt(filt(noise(0.42, 11), 'hp', 320), 'lp', 7600); shape(n, [[0, 0], [0.002, 1], [0.03, 0.62], [0.2, 0.42], [0.225, 0.05], [0.4, 0]]); add(o, n, 0, 0.7); add(o, tone(0.2, [[0, 290], [0.03, 196], [0.2, 180]], [[1, 1], [1.72, 0.4]], t => Math.exp(-t / 0.06) * Math.min(1, t / 0.001))); return peak(soft(o, 1.3), 0.8); },
  snT: () => { const o = shape(filt(filt(noise(0.22, 12), 'hp', 900), 'lp', 8200), t => Math.min(1, t / 0.001) * (0.75 * Math.exp(-t / 0.018) + 0.35 * Math.exp(-t / 0.055))); add(o, modes(0.2, [[214, 0.8, 0.04], [338, 0.45, 0.026], [470, 0.15, 0.02]], 2)); return peak(fadeEnd(o, 0.06), 0.75); },
  gh: () => peak(shape(filt(filt(noise(0.1, 13), 'hp', 1100), 'lp', 6000), t => Math.min(1, t / 0.002) * Math.exp(-t / 0.022)), 0.5),
  rim: () => { const o = modes(0.14, [[430, 0.6, 0.012], [1720, 1, 0.011], [2650, 0.4, 0.007]], 3); return peak(o, 0.6); },
  hc: () => hat(0.09, 0.018, 7200, 14500, 21, 0.03), ho: () => hat(0.34, 0.085, 6400, 13500, 22, 0.035), rd: () => { const o = hat(0.9, 0.26, 5200, 12000, 23, 0.05); add(o, modes(0.5, [[3150, 0.1, 0.12], [4370, 0.09, 0.1], [5610, 0.07, 0.08]], 4)); return peak(o, 0.4); },
  sh: () => peak(shape(filt(filt(noise(0.13, 24), 'hp', 4200), 'lp', 10500), [[0, 0], [0.028, 1], [0.05, 0.5], [0.12, 0]]), 0.4),
  t1: () => peak(tone(0.5, [[0, 150], [0.05, 92], [0.5, 80]], [[1, 1], [1.5, 0.25], [2.3, 0.1]], t => Math.min(1, t / 0.0015) * Math.exp(-t / 0.13)), 0.85), t2: () => peak(tone(0.45, [[0, 215], [0.05, 134], [0.45, 118]], [[1, 1], [1.5, 0.25], [2.3, 0.1]], t => Math.min(1, t / 0.0015) * Math.exp(-t / 0.11)), 0.8), t3: () => peak(tone(0.4, [[0, 300], [0.05, 188], [0.4, 168]], [[1, 1], [1.5, 0.25], [2.3, 0.1]], t => Math.min(1, t / 0.0015) * Math.exp(-t / 0.095)), 0.75),
  c1: () => peak(tone(0.3, [[0, 235], [0.02, 205], [0.3, 198]], [[1, 1], [1.62, 0.3], [2.4, 0.16]], t => Math.min(1, t / 0.001) * Math.exp(-t / 0.075)), 0.7), c2: () => peak(tone(0.22, [[0, 372], [0.015, 318], [0.22, 310]], [[1, 1], [1.62, 0.35], [2.4, 0.2]], t => Math.min(1, t / 0.001) * Math.exp(-t / 0.045)), 0.65),
  // a halyard slapping an aluminium mast, all night, in every harbour
  mast: () => peak(modes(0.9, [[743, 0.6, 0.12], [1187, 1, 0.16], [2016, 0.6, 0.1], [2931, 0.34, 0.06], [4310, 0.14, 0.03]], 5), 0.5),
  wood: () => peak(modes(0.16, [[812, 1, 0.02], [1290, 0.45, 0.013], [2210, 0.18, 0.007]], 3), 0.6),
  crash: () => { const o = shape(filt(filt(noise(2.6, 15), 'hp', 2400), 'lp', [[0, 12500], [0.4, 8500], [2.6, 5200]]), t => Math.min(1, t / 0.003) * (0.6 * Math.exp(-t / 0.18) + 0.4 * Math.exp(-t / 0.75))), r = rng(6), l = []; for (let i = 0; i < 18; i++) l.push([1900 + r() * 6500, 0.035, 0.3 + r() * 0.5]); add(o, modes(2.6, l, 4)); return peak(fadeEnd(o, 0.6), 0.55); },
  imp: () => { const o = tone(2.2, [[0, 118], [0.25, 46], [2.2, 33]], [[1, 1], [2, 0.2]], t => Math.min(1, t / 0.002) * Math.exp(-t / 0.55)); add(o, shape(filt(noise(1.6, 8), 'lp', [[0, 2600], [0.3, 500], [1.6, 160]]), t => 0.6 * Math.exp(-t / 0.3))); return peak(fadeEnd(o, 0.5), 0.85); },
};
// mix: [channel, gain, pan]
const DMIX = { k1: ['kick', 1.0], k2: ['kick', 0.96], k3: ['kick', 0.92], k4: ['kick', 0.92], clap: ['drum', 0.62, 0.05], snG: ['room', 0.62], snT: ['drum', 0.62], gh: ['drum', 0.4, 0.1], rim: ['drum', 0.45, -0.2], hc: ['hats', 0.4, 0.22], ho: ['hats', 0.42, -0.18], rd: ['hats', 0.4, 0.35], sh: ['hats', 0.5, -0.4], t1: ['room', 0.6, 0.4], t2: ['room', 0.55, 0.05], t3: ['room', 0.5, -0.35], c1: ['perc', 0.5, 0.35], c2: ['perc', 0.42, -0.35], mast: ['perc', 0.22, 0.55], wood: ['perc', 0.32, -0.45], crash: ['hats', 0.6, 0], imp: ['kick', 0.7] };
const drumBank = new Map(), drum = n => { let x = drumBank.get(n); if (!x) drumBank.set(n, x = DR[n]()); return x; };

/* ------------------------------------------------------------------ instruments. a/d/s/r envelope, cut/q/env/fd filter, sc sidechain, rev and dly sends */
const INS = {
  kick: { vol: 0.36 }, drum: { vol: 1.0, rev: 0.12 }, room: { vol: 0.85, rev: 0.34 }, hats: { vol: 1.15, rev: 0.03, sc: 0.18 }, perc: { vol: 1.35, rev: 0.22, dly: 0.28 }, fx: { vol: 0.22, rev: 0.25, sc: 0.3 },
  // harbour: black water, sodium light
  hBass: { v: Poly, uni: 2, det: 5, a: 0.003, d: 0.16, s: 0.45, r: 0.035, cut: 330, q: 1.5, env: 2.1, fd: 0.09, sub: 0.42, subr: 1, kt: 0.3, drive: 1.5, vol: 0.25, sc: 0.7, iv: 0.6 },
  hArp: { v: Poly, uni: 2, det: 9, spread: 0.7, a: 0.002, d: 0.16, s: 0.12, r: 0.09, cut: 900, q: 2.6, env: 2.5, fd: 0.11, vol: 0.2, sc: 0.45, rev: 0.22, dly: 0.42, hp: 160, iv: 1 },
  hPad: { v: Poly, uni: 5, det: 15, spread: 1, a: 0.9, d: 2, s: 0.85, r: 0.9, cut: 1150, q: 0.7, lfo: 0.5, lr: 0.11, vol: 0.08, sc: 0.62, rev: 0.45, hp: 150, iv: 0.7 },
  hStab: { v: Poly, uni: 3, det: 12, spread: 0.8, a: 0.003, d: 0.14, s: 0, r: 0.1, cut: 950, q: 1.6, env: 1.9, fd: 0.09, vol: 0.15, sc: 0.3, rev: 0.4, dly: 0.55, hp: 190, iv: 0.8 },
  hLead: { v: Poly, uni: 3, det: 8, spread: 0.45, a: 0.012, d: 0.5, s: 0.65, r: 0.16, glide: 0.035, port: 1, vib: 14, cut: 2100, q: 1.1, env: 0.9, fd: 0.3, vol: 0.13, sc: 0.25, rev: 0.38, dly: 0.4, hp: 180, iv: 0.5 },
  hBell: { v: Fm, ops: [[3.51, 1.7, 0.35, 0.55, 0.9], [1, 0.5, 0.5, 0.5, 1.3]], r: 0.5, spread: 0.6, vol: 0.2, sc: 0.2, rev: 0.5, dly: 0.45 },
  vox: { v: Poly, uni: 4, det: 13, spread: 0.8, a: 0.14, d: 1, s: 0.85, r: 0.35, glide: 0.07, port: 1, vib: 24, noise: 0.12, cut: 4200, q: 0.7, kt: 0, form: [[720, 5, 1], [1130, 7, 0.62], [2650, 9, 0.22]], vol: 0.33, sc: 0.3, rev: 0.75, dly: 0.25 },
  // bridge: the sun is in the mirror
  bBass: { v: Poly, uni: 2, det: 7, w: 0.42, a: 0.002, d: 0.13, s: 0.35, r: 0.03, cut: 360, q: 1.3, env: 2.2, fd: 0.085, sub: 0.5, subr: 1, kt: 0.3, drive: 1.5, vol: 0.23, sc: 0.62, iv: 0.5 },
  bArp: { v: Poly, uni: 2, det: 6, w: 0.3, spread: 0.9, a: 0.002, d: 0.13, s: 0.1, r: 0.09, cut: 1400, q: 1.8, env: 2, fd: 0.1, vol: 0.15, sc: 0.35, rev: 0.2, dly: 0.42, hp: 200, iv: 0.9 },
  bPad: { v: Poly, uni: 6, det: 17, spread: 1, a: 0.35, d: 2, s: 0.85, r: 0.6, cut: 1700, q: 0.7, lfo: 0.35, lr: 0.16, vol: 0.08, sc: 0.62, rev: 0.4, hp: 150, iv: 0.7 },
  bBrass: { v: Poly, uni: 3, det: 9, spread: 0.7, a: 0.018, d: 0.5, s: 0.5, r: 0.16, cut: 850, q: 0.9, env: 2.1, fa: 0.05, fd: 0.3, vol: 0.13, sc: 0.35, rev: 0.32, dly: 0.12, hp: 150, iv: 0.5 },
  bLead: { v: Poly, uni: 3, det: 10, w: 0.45, spread: 0.45, a: 0.01, d: 0.6, s: 0.7, r: 0.2, glide: 0.04, port: 1, vib: 20, cut: 2900, q: 0.9, env: 0.9, fd: 0.35, vol: 0.115, sc: 0.2, rev: 0.36, dly: 0.36, hp: 200, iv: 0.4 },
  // old town: gables, bicycles, a cat
  oBass: { v: Fm, ops: [[1, 1.9, 0.09, 0.9, 0.5, 0.35], [2, 0.8, 0.03, 0.25, 0.12]], a: 0.004, r: 0.05, det: 1, drive: 1.4, vol: 0.28, sc: 0.45 },
  oKeys: { v: Fm, ops: [[1, 1.1, 0.35, 0.8, 1.1, 0.12], [14, 0.35, 0.05, 0.22, 0.3]], r: 0.12, trem: 0.18, spread: 0.3, vol: 0.155, sc: 0.35, rev: 0.22, dly: 0.12, hp: 130 },
  oMar: { v: Fm, ops: [[4, 0.9, 0.03, 0.9, 0.2], [9.2, 0.4, 0.012, 0.2, 0.05]], r: 0.2, spread: 0.7, pan: -0.15, vol: 0.3, sc: 0.12, rev: 0.26, dly: 0.24, hp: 160 },
  oStr: { v: Poly, uni: 5, det: 13, spread: 0.9, a: 0.035, d: 0.35, s: 0.55, r: 0.13, cut: 3200, q: 0.7, env: 0.5, fd: 0.2, vol: 0.11, sc: 0.25, rev: 0.45, hp: 230, iv: 0.5 },
  oPad: { v: Poly, uni: 5, det: 12, spread: 1, a: 0.5, d: 2, s: 0.8, r: 0.7, cut: 1400, q: 0.7, lfo: 0.4, lr: 0.2, vol: 0.072, sc: 0.5, rev: 0.45, hp: 170, iv: 0.6 },
  oArp: { v: Str, bright: 0.7, t60: 1.1, spread: 0.9, pan: 0.2, vol: 0.24, sc: 0.15, rev: 0.25, dly: 0.35, hp: 200 },
  // hills: open windows, beech leaves
  lBass: { v: Fm, ops: [[1, 1.1, 0.12, 0.95, 0.7, 0.4], [3, 0.4, 0.03, 0.12, 0.1]], a: 0.006, r: 0.06, det: 1, drive: 1.3, vol: 0.26, sc: 0.6 },
  lKal: { v: Fm, ops: [[5.4, 0.8, 0.025, 0.8, 0.42], [1, 0.35, 0.2, 0.3, 0.6]], r: 0.3, spread: 0.9, vol: 0.27, sc: 0.2, rev: 0.28, dly: 0.36, hp: 170 },
  lStr: { v: Str, bright: 0.75, t60: 2.6, spread: 0.7, pan: -0.2, vol: 0.28, sc: 0.15, rev: 0.32, dly: 0.24, hp: 150 },
  lPad: { v: Poly, uni: 5, det: 13, spread: 1, a: 0.6, d: 2, s: 0.85, r: 0.8, cut: 1500, q: 0.7, lfo: 0.4, lr: 0.14, vol: 0.075, sc: 0.62, rev: 0.45, hp: 160, iv: 0.7 },
  lOrg: { v: Fm, ops: [[2, 0.7, 0.2, 0.55, 0.5, 0.45], [3, 0.5, 0.05, 0.25, 0.2]], a: 0.004, r: 0.05, spread: 0.2, vol: 0.14, sc: 0.25, rev: 0.2, dly: 0.34, hp: 170 },
  lFlu: { v: Fm, ops: [[1, 0, 1, 0.85, 0, 0.34], [2, 0, 1, 0.12, 0, 0.2, 2]], a: 0.045, r: 0.12, glide: 0.03, port: 1, vib: 16, breath: 0.16, pan: 0.08, vol: 0.2, sc: 0.12, rev: 0.5, dly: 0.3, hp: 200 },
  // menu: the fjord before anyone is up
  mPad: { v: Poly, uni: 6, det: 14, spread: 1, a: 2.2, d: 3, s: 0.9, r: 2.4, cut: 1000, q: 0.7, lfo: 0.7, lr: 0.07, vol: 0.105, rev: 0.6, hp: 110 },
  mSub: { v: Fm, ops: [[1, 0, 1, 1, 0, 0.35]], a: 0.5, r: 0.9, det: 1, vol: 0.17 },
  mBell: { v: Fm, ops: [[3.51, 0.9, 0.5, 0.35, 1.6], [1, 0.4, 0.6, 0.6, 2.2]], r: 1.6, spread: 0.8, vol: 0.2, rev: 0.7, dly: 0.5 },
  mStr: { v: Str, bright: 0.28, t60: 4, spread: 0.8, vol: 0.24, rev: 0.6, dly: 0.45, hp: 120 },
};
const FXN = ['kick', 'drum', 'room', 'hats', 'perc', 'fx'];

/* ------------------------------------------------------------------ the score. One step = one sixteenth */
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midi = s => { const a = s.match(/^([A-G])([#b]?)(-?\d)$/); return PC[a[1]] + (a[2] === '#' ? 1 : a[2] === 'b' ? -1 : 0) + 12 * (+a[3] + 1); };
// 'C5:6 R:2 | ...' lengths in steps, bar lines are only for the reader
function parse(str) { const o = []; let t = 0; for (const w of str.split(/[\s|]+/)) { if (!w) continue; const [n, d] = w.split(':'), len = d ? +d : 1; if (n !== 'R') o.push([t, midi(n), len]); t += len; } o.len = t; o.at = []; for (const e of o) (o.at[e[0]] = o.at[e[0]] || []).push(e); return o; }
const TUNE = {
  // the theme, once per key: up a fourth, and down the quay steps
  hM: parse('C5:6 F5:6 Eb5:4 | C5:6 Bb4:2 Ab4:8 | C5:6 F5:6 G5:4 | Ab5:6 G5:2 Eb5:8 | C5:6 F5:6 Eb5:4 | C5:6 Eb5:2 Ab5:8 | G5:6 F5:6 Eb5:4 | F5:12 R:4'),
  hD: parse('F4:3 Ab4:3 C5:2 Bb4:4 Ab4:4 | Ab4:3 F4:3 Eb4:2 F4:8 | F4:3 Ab4:3 C5:2 Db5:4 C5:4 | Bb4:3 G4:3 Eb4:2 F4:4 G4:4 | F4:3 Ab4:3 C5:2 Eb5:4 C5:4 | Ab4:3 C5:3 Eb5:2 F5:8 | Eb5:3 C5:3 Bb4:2 G4:4 Bb4:4 | Ab4:4 G4:4 F4:8'),
  hC: parse('R:32 | R:8 C6:2 R:2 Ab5:2 R:2 | R:4 G5:2 R:10 | R:32 | R:8 Eb6:2 R:2 C6:2 R:2 | R:4 Ab5:2 R:2 F5:2 R:6'),
  bM: parse('B4:6 E5:6 D5:4 | B4:6 A4:2 G4:8 | B4:6 E5:6 F#5:4 | G5:6 F#5:2 D5:8 | B4:6 E5:6 D5:4 | B4:6 D5:2 G5:8 | F#5:6 E5:6 D5:4 | E5:12 R:4'),
  bB: parse('E5:6 D5:2 C5:4 B4:4 | D5:6 B4:2 A4:4 B4:4 | E5:6 F#5:2 G5:4 E5:4 | F#5:8 A5:4 F#5:4 | G5:6 E5:2 C5:4 E5:4 | F#5:6 D5:2 B4:8 | E5:4 D5:4 E5:4 G5:4 | A5:12 R:4'),
  bH: parse('G4:6 B4:6 B4:4 | G4:6 F#4:2 D4:8 | G4:6 B4:6 D5:4 | D5:6 D5:2 A4:8 | G4:6 B4:6 B4:4 | G4:6 B4:2 D5:8 | D5:6 C5:6 A4:4 | B4:12 R:4'),
  oM: parse('D5:3 G5:3 F5:4 R:2 D5:2 F5:2 | D5:3 C5:3 Bb4:6 R:4 | D5:3 G5:3 A5:4 R:2 G5:2 A5:2 | Bb5:3 A5:3 F5:6 R:4 | D5:3 G5:3 F5:4 R:2 D5:2 F5:2 | D5:3 F5:3 Bb5:6 R:4 | A5:3 G5:3 E5:4 R:2 G5:2 A5:2 | G5:8 R:8'),
  oB: parse('G5:4 F5:2 D5:2 Bb4:4 C5:4 | A4:6 C5:2 F5:8 | D5:4 F5:2 G5:2 A5:4 Bb5:4 | A5:3 G5:3 D5:10 | G5:4 F5:2 D5:2 Bb4:4 D5:4 | C5:6 F5:2 A5:8 | Bb5:4 A5:2 G5:2 F5:4 D5:4 | F5:3 D5:3 G5:10'),
  oR: parse('G4 R Bb4 D5 R G4 R F4 R G4 R:2 D4:2 F4:2 | G4 R Bb4 D5 R F5 R D5 R Bb4 R:2 G4:2 F4:2 | G4 R Bb4 D5 R G4 R E4 R G4 R:2 Bb4:2 A4:2 | F4 R A4 C5 R F4 R A4 R C5 R:2 A4:2 F4:2'),
  oBs: parse('G1:3 R:3 G2 R F2:2 G2:2 D2:2 Bb1:2 | Eb2:3 R:3 Eb3 R D3:2 Bb2:2 G2:2 F2:2 | C2:3 R:3 C3 R Bb2:2 G2:2 E2:2 C2:2 | D2:3 R:3 D3 R C3:2 A2:2 F2:2 D2:2 | G1:3 R:3 G2 R F2:2 G2:2 D2:2 Bb1:2 | Eb2:3 R:3 Eb3 R D3:2 Bb2:2 G2:2 F2:2 | C2:3 R:3 C3 R Bb2:2 G2:2 E2:2 C2:2 | G1:3 R:3 G2 R Bb2:2 A2:2 F2:2 D2:2'),
  oBt: parse('Eb2:2 R Eb2:2 R Bb2:2 R:2 Eb2:2 G2:2 Bb2:2 | F2:2 R F2:2 R C3:2 R:2 F2:2 A2:2 C3:2 | G2:2 R G2:2 R D3:2 R:2 F3:2 D3:2 Bb2:2 | Bb1:2 R Bb1:2 R F2:2 R:2 D3:2 C3:2 A2:2'),
  lM: parse('A4:6 D5:6 C#5:4 | A4:6 G4:2 F#4:8 | A4:6 D5:6 E5:4 | F#5:6 E5:2 C#5:8 | A4:6 D5:6 C#5:4 | D5:6 E5:2 F#5:8 | E5:6 D5:6 B4:4 | D5:12 R:4'),
  lB: parse('B4:2 D5:2 F#5:4 E5:2 D5:2 B4:4 | C#5:2 E5:2 A5:4 F#5:2 E5:2 C#5:4 | A4:2 C#5:2 E5:4 F#5:2 E5:2 C#5:4 | D5:6 C#5:2 B4:8 | B4:2 D5:2 F#5:4 G5:2 F#5:2 D5:4 | E5:2 F#5:2 A5:4 B5:2 A5:2 E5:4 | F#5:6 E5:2 D5:4 A4:4 | D5:12 R:4'),
  mM: parse('A4:6 D5:6 C5:4 | A4:6 G4:2 F4:8 | A4:6 D5:6 E5:4 | F5:6 E5:2 C5:8 | A4:6 D5:6 C5:4 | A4:6 C5:2 F5:8 | E5:6 D5:6 C5:4 | D5:14 R:2'),
  mS: parse('D4:4 A4:4 D5:4 R:4 | C5:4 A4:4 F4:4 R:4 | Bb3:4 G4:4 D5:4 R:4 | E4:4 G4:4 C5:4 R:4 | D4:4 A4:4 D5:4 F5:4 | D5:4 A4:4 F4:4 R:4 | E4:4 G4:4 C5:4 G4:4 | A4:4 F4:4 D4:8'),
};
// a chord is its bass note followed by the voicing
const CH = {
  hA: 'F1 Ab3 C4 Eb4 G4, F1 Ab3 C4 Eb4 G4, Db2 F3 Ab3 C4 Eb4, Db2 F3 Ab3 C4 Eb4, Bb1 F3 Ab3 Db4 C5, Bb1 F3 Ab3 Db4 C5, C2 G3 Bb3 Eb4 F4, C2 G3 Bb3 Eb4 G4',
  hB: 'F1 Ab3 C4 Eb4 F4, Db2 F3 Ab3 C4 Eb4, Bb1 F3 Ab3 Db4 F4, C2 Ab3 Bb3 Eb4 F4, F1 Ab3 C4 Eb4 F4, Db2 F3 Ab3 C4 Eb4, C2 G3 Bb3 Eb4 F4, F1 F3 Ab3 C4 Eb4',
  bA: 'C2 E3 B3 D4 G4, B1 D3 G3 B3 D4, E2 D3 G3 B3 E4, D2 G3 A3 D4 E4, C2 E3 B3 D4 G4, B1 D3 G3 B3 D4, D2 F#3 A3 D4 E4, E2 E3 G3 B3 F#4',
  bB: 'A1 E3 G3 C4 E4, B1 F#3 A3 D4 A4, C2 E3 G3 B3 G4, D2 F#3 A3 D4 A4, A1 E3 G3 C4 E4, B1 F#3 A3 D4 A4, C2 E3 G3 B3 G4, D2 E3 A3 D4 A4',
  bE: 'E2 E3 G3 B3 F#4, E2 E3 G3 B3 F#4, C2 E3 G3 B3 D4, D2 F#3 A3 D4 E4',
  oA: 'G1 F3 Bb3 D4 A4, Eb2 G3 Bb3 D4 F4, C2 E3 Bb3 D4 G4, D2 F3 Bb3 C4 G4, G1 F3 Bb3 D4 A4, Eb2 G3 Bb3 D4 F4, C2 E3 Bb3 D4 G4, G1 F3 Bb3 D4 A4',
  oB: 'Eb2 G3 Bb3 D4 F4, F2 F3 A3 C4 D4, G1 F3 Bb3 D4 G4, Bb1 F3 Bb3 D4 A4',
  lA: 'D2 F#3 A3 D4 E4, B1 F#3 A3 D4 E4, G1 F#3 B3 D4 A4, A1 E3 A3 C#4 F#4, D2 F#3 A3 D4 E4, B1 F#3 A3 D4 E4, G1 G3 B3 D4 E4, D2 F#3 A3 D4 E4',
  lB: 'G1 F#3 B3 D4 A4, A1 E3 A3 C#4 E4, F#1 E3 A3 C#4 E4, B1 F#3 A3 D4 F#4, G1 F#3 B3 D4 A4, A1 E3 A3 C#4 E4, D2 F#3 A3 D4 E4, D2 F#3 A3 D4 E4',
  mA: 'Bb1 F3 A3 C4 D4, A1 F3 A3 C4 G4, G1 F3 Bb3 D4 G4, C2 F3 G3 C4 D4, Bb1 F3 A3 C4 D4, D2 F3 A3 C4 D4, C2 E3 G3 C4 D4, D2 F3 A3 C4 D4',
  fA: 'Db2 F3 Ab3 C4 Eb4, C2 Eb3 Ab3 C4 Eb4, F1 Eb3 Ab3 C4 F4, Eb2 Ab3 Bb3 Eb4 F4, Db2 F3 Ab3 C4 Eb4, C2 Eb3 Ab3 C4 Eb4, Eb2 G3 Bb3 Eb4 F4, Ab1 Eb3 Ab3 C4 F4',
};
for (const k in CH) CH[k] = CH[k].split(', ').map(s => { const n = s.split(' ').map(midi); return { b: n[0], v: n.slice(1) }; });

// parts. T tune, A arpeggio (digits pick chord notes), C whole chord, B bass (r root, o octave, f fifth, s seventh, t third), D drum, R roll
const T = (i, tune, v = 1, o = {}) => ({ k: 'T', i, tune: TUNE[tune], v, o }), A = (i, p, v = 1, o = {}) => ({ k: 'A', i, p, v, o }), C = (i, p, v = 1, o = {}) => ({ k: 'C', i, p, v, o }), B = (i, p, v = 1, o = {}) => ({ k: 'B', i, p, v, o }), D = (i, p, v = 1, o = {}) => ({ k: 'D', i, p, v, o }), R = (i, v = 1, bars = 2) => ({ k: 'R', i, v, o: {}, bars });
const LONG = 'x---------------', TWO = LONG + '----------------', LAST = { on: [7] }, HALF = { on: [3, 7] };
const FOUR = 'X...X...X...X...', BACK = '....x.......x...', OFF = '..x...x...x...x.';
const S = (ch, parts, o = {}) => ({ ch: CH[ch], parts, bars: 8, cr: 1, ...o });
const SEC = {
  /* harbour, F minor, 122: the arpeggio never repeats against the bar, the bass rolls under the kick */
  hI: S('hA', [D('k1', FOUR), B('hBass', '..rr..rr..rr..rs', 0.9), A('hArp', '0.4.2.', 0.8), C('hPad', TWO, 0.8), D('mast', '......x........i....x...........', 0.9), D('ho', OFF, 0.7, { min: 0.2 }), D('hc', '..i...i...i...i.', 0.7), R('snT', 0.35, 1)], { cut: { hArp: [0.45, 0.9] }, rise: 4 }),
  hG: S('hA', [D('k1', FOUR), B('hBass', '..rr.rr...rr..of', 1), A('hArp', '0.4.2.', 0.9), A('hArp', '..5...7.', 0.45, { min: 0.5 }), C('hPad', TWO, 0.8), D('clap', BACK), D('ho', OFF, 1), D('hc', 'x.ixi.ix.ix.i.xi', 0.8, { min: 0.3 }), D('mast', 'x..i..x....i....', 0.8), C('hStab', '......x.........', 0.9, { min: 0.25 }), D('t1', '..........x..x..', 0.7, LAST)], { crash: 1 }),
  hM: S('hB', [D('k1', FOUR), B('hBass', '..rr.rr...rr..rs', 1), A('hArp', '0.4.2.', 0.75), C('hPad', LONG, 0.85), T('hBell', 'hM', 0.9), T('hLead', 'hM', 0.72, { oct: -12 }), D('clap', BACK), D('ho', OFF, 0.9), D('hc', 'x.ixi.ix.ix.i.xi', 0.7, { min: 0.3 }), D('mast', '...i......x.....', 0.8), D('rim', '...x..x....x....', 0.6, { min: 0.45 })], { crash: 1, rise: 2 }),
  hS: S('hA', [D('k1', FOUR), B('hBass', 'r..r..r..r..r.r.', 0.95), C('hStab', '...x..x....x....', 1), A('hArp', '7.5.4.5.', 0.6, { min: 0.4 }), D('clap', BACK), D('ho', OFF, 0.9), D('hc', 'xixixixixixixixi', 0.6, { min: 0.2 }), D('t2', '...x..........x.', 0.6), D('t1', '......x....x....', 0.7), D('mast', 'x.....i.........', 0.8), C('hPad', TWO, 0.5)], { crash: 1 }),
  hX: S('hB', [C('hPad', LONG, 1.35), T('vox', 'hM', 1), A('hArp', '0.4.2.', 0.9), B('hBass', 'r---------------', 0.55, { long: 1 }), T('hBell', 'hC', 0.8), D('mast', '......x........i....x...........', 1.1), D('k1', FOUR, 0.8, { on: [4, 5, 6] }), D('clap', 'x...x...x...x...', 0.4, { on: [4, 5] }), R('snT', 0.6, 2)], { cut: { hArp: [0.4, 2], hPad: [0.7, 1.8] }, rise: 4, drop: 1, imp: 1 }),
  hD: S('hB', [D('k1', FOUR, 1.04), B('hBass', '..rr.rr...rr.rof', 1.1), T('hLead', 'hM', 1.1), T('hLead', 'hM', 0.45, { oct: -12, min: 0.35 }), A('hArp', '0.4.2.', 1), C('hPad', LONG, 1.05), C('hStab', '..........x.....', 0.8), D('clap', BACK, 1.1), D('ho', OFF, 1.1), D('hc', 'xixixixixixixixi', 0.8, { min: 0.2 }), D('rd', '..x...x...x...x.', 0.7, { min: 0.55 }), D('mast', 'x..i..x....i....', 0.8)], { crash: 1, imp: 1, cut: { hArp: [1.3, 1.5] } }),
  hE: S('hB', [D('k1', FOUR, 1.04), B('hBass', '..rr.rr...rr.rof', 1.1), T('hLead', 'hD', 1), T('hBell', 'hC', 0.9), T('vox', 'hM', 0.5, { min: 0.5 }), A('hArp', '0.4.2.', 1), C('hPad', LONG, 1), D('clap', BACK, 1.1), D('ho', OFF, 1.1), D('hc', 'xixixixixixixixi', 0.8, { min: 0.2 }), D('rd', '..x...x...x...x.', 0.7, { min: 0.55 }), D('t1', '......x....x....', 0.6), D('t2', '..............x.', 0.6), D('snT', '........x.x.xxxx', 0.6, LAST)], { crash: 1, cut: { hArp: [1.4, 1.1] } }),
  hY: S('hB', [D('k1', FOUR, 0.95), B('hBass', '..rr..rr..rr..rs', 0.95), A('hArp', '0.2.5.', 0.7, { oct: 12 }), T('hBell', 'hD', 0.7), D('ho', OFF, 0.8), D('mast', '......x........i....x...........', 1), C('hPad', TWO, 0.7), D('t1', '..........x..x..', 0.7, HALF), D('clap', BACK, 0.8, { min: 0.35 })], { cut: { hArp: [0.9, 0.5] } }),

  /* bridge, E minor leaning on G, 128: octave bass, gated snare, big sky */
  bI: S('bE', [D('k2', FOUR), B('bBass', 'rrorrrorrrorrror', 0.9), A('bArp', '0123543201234532', 0.7), C('bPad', LONG, 0.7), D('ho', OFF, 0.7), D('hc', 'x.i.x.i.x.i.x.i.', 0.8), D('snG', BACK, 0.8, { on: [4, 5, 6, 7] }), D('t3', 'x...............', 0.8, LAST), D('t2', '....x.x.........', 0.8, LAST), D('t1', '........x.x.x.x.', 0.9, LAST)], { cut: { bBass: [0.6, 1.1], bArp: [0.6, 1] }, crash: 1 }),
  bV: S('bA', [D('k2', FOUR), B('bBass', 'rrorrrorrrorrror', 1), A('bArp', '0.1.2.3.4.3.2.1.', 0.8), C('bPad', LONG, 0.9), T('bLead', 'bM', 0.85), D('snG', BACK), D('ho', OFF, 0.8), D('hc', 'x.i.x.i.x.i.x.i.', 0.9), D('hc', '.i.i.i.i.i.i.i.i', 0.6, { min: 0.5 })], { crash: 1 }),
  bW: S('bB', [D('k2', FOUR), B('bBass', 'r.rrr.rrr.rrr.rr', 1), C('bBrass', '...x--..x-......', 0.9), T('bLead', 'bB', 0.9), C('bPad', LONG, 0.9), A('bArp', '4321', 0.55, { min: 0.4, oct: 12 }), D('snG', BACK), D('ho', OFF, 0.8), D('hc', 'x.i.x.i.x.i.x.i.', 0.9), D('rd', 'x...x...x...x...', 0.6, { min: 0.6 }), D('t2', '....x.x.........', 0.8, LAST), D('t1', '........x.x.x.x.', 0.9, LAST)], { crash: 1, rise: 2 }),
  bP: S('bE', [D('k2', FOUR), B('bBass', 'r..r..r.r..r..r.', 1.05), C('bBrass', 'x-..............', 1), A('bArp', '0123543201234532', 0.95), D('snG', BACK), D('hc', 'xixixixixixixixi', 0.8), D('ho', '..x...x...x...xx', 0.8), D('t3', '...........x....', 0.6), D('t1', '..............x.', 0.7), C('bPad', LONG, 0.6)], { crash: 1, cut: { bArp: [0.7, 1.4] } }),
  bX: S('bA', [C('bPad', LONG, 1.35), T('vox', 'bM', 0.9), A('bArp', '0.2.4.2.', 0.75), B('bBass', 'r-------r-------', 0.55, { long: 1 }), D('k2', 'X...............', 0.7, { on: [0, 2] }), D('k2', FOUR, 0.85, { on: [4, 5, 6] }), D('hc', '..i...i...i...i.', 0.8), R('snG', 0.45, 2)], { cut: { bPad: [0.6, 1.7], bArp: [0.6, 1.8] }, rise: 4, drop: 1, imp: 1 }),
  bD: S('bA', [D('k2', FOUR, 1.04), B('bBass', 'rrorrrorrrorrrof', 1.1), T('bLead', 'bM', 1.12), T('bLead', 'bH', 0.6, { min: 0.3 }), C('bPad', LONG, 1.1), A('bArp', '0123543201234532', 0.95), C('bBrass', 'x--.............', 0.8), D('snG', BACK, 1.1), D('ho', OFF, 1), D('hc', 'xixixixixixixixi', 0.8), D('rd', 'x...x...x...x...', 0.6, { min: 0.6 })], { crash: 1, imp: 1, cut: { bArp: [1.2, 1.4] } }),
  bF: S('bB', [D('k2', FOUR, 1.04), B('bBass', 'rrorrrorrrorrrof', 1.1), T('bLead', 'bB', 1.1), T('vox', 'bB', 0.45, { min: 0.4 }), C('bBrass', '...x--..x-......', 0.95), C('bPad', LONG, 1.05), A('bArp', '0123543201234532', 0.8, { min: 0.2 }), D('snG', BACK, 1.1), D('ho', OFF, 1), D('hc', 'xixixixixixixixi', 0.8), D('t3', 'x.x.............', 0.8, LAST), D('t2', '....x.x.........', 0.8, LAST), D('t1', '........x.x.x.x.', 0.9, LAST)], { crash: 1 }),
  bY: S('bA', [D('k2', FOUR, 0.95), B('bBass', 'r.o.r.o.r.o.r.o.', 0.9), A('bArp', '0.2.4.5.', 0.9), T('hBell', 'bM', 0.55, { on: [0, 1] }), D('ho', OFF, 0.7), D('snG', '............x...', 0.8), C('bPad', LONG, 0.9), D('t1', '..........x..x..', 0.7, HALF)], { cut: { bArp: [1.1, 0.6] } }),

  /* old town, G dorian, 134: broken beat, mallets, strings in a hurry */
  oI: S('oA', [D('k3', 'X.....x...X.....'), D('snT', BACK, 0.9), D('gh', '.i....i.i..i..i.', 0.9), D('hc', 'x.xix.xix.xix.xi', 0.8), T('oBass', 'oBs', 0.95), T('oMar', 'oR', 0.9), D('wood', '...x..x....x..x.', 0.6, { on: [4, 5, 6, 7] }), C('oKeys', '......x-........', 0.8)], { crash: 1 }),
  oV: S('oA', [D('k3', 'X.....x...X..x..X..x......X.....'), D('snT', BACK), D('gh', '.i....i.i..i..i.', 0.9), D('hc', 'x.xix.xix.xix.xi', 0.8), D('ho', '..............x.', 0.8), T('oBass', 'oBs', 1), T('oMar', 'oM', 1), C('oKeys', '...x-.x-...x-...', 0.85), C('oPad', LONG, 0.7, { min: 0.3 }), D('rim', '.......x..x.....', 0.6, { min: 0.4 })], { crash: 1 }),
  oW: S('oB', [D('k3', 'X..x......X..x..'), D('snT', BACK), D('gh', '..i.i..i.i.i..ii', 0.8), D('hc', 'x.xix.xix.xix.xi', 0.8), D('sh', 'xixixixixixixixi', 0.7, { min: 0.3 }), T('oBass', 'oBt', 1), T('oStr', 'oB', 1), C('oKeys', 'x-..x-..x-.x-.x-', 0.6), A('oArp', '0.24.1.3.25.3.1.', 0.8), C('oPad', LONG, 0.8), D('t2', '......x...x.....', 0.7, HALF), D('snT', '............x.xx', 0.6, HALF)], { crash: 1, rise: 2 }),
  oP: S('oA', [D('k3', 'X.....x.X.....x.'), D('snT', '....x..x....x...'), D('hc', 'xxixxxixxxixxxix', 0.7), D('wood', 'x..x..x..x..x.x.', 0.8), T('oBass', 'oBs', 1.05), A('oArp', '0.24.1.3.25.3.1.', 1), C('oStr', 'x.....x....x....', 0.7), D('c1', '..x...x.....x...', 0.8), D('c2', '....x..x.x....xx', 0.8)], { crash: 1 }),
  oX: S('oB', [C('oPad', LONG, 1.4), T('oStr', 'oB', 0.8), T('oMar', 'oR', 0.6), C('oKeys', 'x-------x-------', 0.7), T('oBass', 'oBt', 0.5, { on: [4, 5, 6, 7] }), D('sh', 'x.i.x.i.x.i.x.i.', 0.8), D('rim', '....x.......x...', 0.7), D('k3', 'X.....x...X.....', 0.8, { on: [4, 5, 6] }), R('snT', 0.55, 2)], { rise: 4, drop: 1, imp: 1, cut: { oPad: [0.6, 1.7] } }),
  oD: S('oA', [D('k3', 'X.....x...X..x..X..x......X.....', 1.05), D('snT', BACK, 1.1), D('gh', '.i....i.i..i..i.', 1), D('hc', 'x.xix.xix.xix.xi', 1), D('ho', '......x.......x.', 0.9), D('sh', 'xixixixixixixixi', 0.8, { min: 0.2 }), D('rd', 'x...x...x...x...', 0.6, { min: 0.6 }), T('oBass', 'oBs', 1.1), T('oStr', 'oM', 1), T('oMar', 'oM', 0.95), C('oKeys', '...x-.x-...x-...', 0.9), A('oArp', '0.24.1.3.25.3.1.', 0.7, { min: 0.4 }), C('oPad', LONG, 0.95)], { crash: 1, imp: 1 }),
  oE: S('oB', [D('k3', 'X..x......X..x..', 1.05), D('snT', BACK, 1.1), D('gh', '..i.i..i.i.i..ii', 0.9), D('hc', 'x.xix.xix.xix.xi', 1), D('sh', 'xixixixixixixixi', 0.8, { min: 0.2 }), D('c1', '..x...x.....x...', 0.6, { min: 0.4 }), T('oBass', 'oBt', 1.1), T('oStr', 'oB', 1.1), T('vox', 'oB', 0.4, { min: 0.45 }), A('oArp', '0.24.1.3.25.3.1.', 0.9), C('oKeys', 'x-..x-..x-.x-.x-', 0.7), C('oPad', LONG, 0.9), D('snT', '............x.xx', 0.6, HALF)], { crash: 1 }),
  oY: S('oA', [D('k3', 'X.........X.....'), D('rim', BACK, 1), D('hc', 'x.xix.xix.xix.xi', 0.7), T('oBass', 'oBs', 0.9), C('oKeys', '...x-.x-...x-...', 1), T('oArp', 'oR', 0.9, { oct: 12 }), T('oMar', 'oM', 0.55, { min: 0.3 }), D('c2', '....x..x.x....xx', 0.6), C('oPad', TWO, 0.5)], {}),

  /* hills, D major, 118: kalimba, steel strings, a flute from the next garden */
  lI: S('lA', [D('k4', FOUR), D('sh', 'xixixixixixixixi', 0.8), A('lKal', '0.2.41.3.2.0.42.', 0.95), B('lBass', 'r..r..r...r..f..', 0.9), D('c1', '..x...x......x..', 0.7), D('c2', '.....x....x...x.', 0.6), D('wood', '......x...x.....', 0.6, { min: 0.3 }), C('lPad', LONG, 0.7)], { crash: 1 }),
  lV: S('lA', [D('k4', FOUR), D('sh', 'xixixixixixixixi', 0.8), D('clap', BACK, 0.7), D('ho', OFF, 0.6), A('lKal', '0.2.41.3.2.0.42.', 0.8), B('lBass', 'r..r..r...r.f.o.', 1), T('lFlu', 'lM', 1), C('lPad', LONG, 0.9), A('lStr', '0...1.2...3.2.1.', 0.7, { min: 0.2 }), D('c1', '..x...x......x..', 0.6), D('c2', '.....x....x...x.', 0.6)], { crash: 1 }),
  lW: S('lB', [D('k4', FOUR), D('sh', 'xixixixixixixixi', 0.8), D('clap', BACK, 0.8), D('ho', OFF, 0.7), B('lBass', '..r..r..r..r..r.', 1.05), T('lStr', 'lB', 1.1), T('lKal', 'lB', 0.5, { oct: 12, min: 0.3 }), C('lOrg', '..x...x...x...x.', 0.9), C('lPad', LONG, 0.9), D('c1', 'x..x..x..x..x...', 0.6, { min: 0.4 }), D('t1', '..........x.x...', 0.6, LAST)], { crash: 1, rise: 2 }),
  lP: S('lA', [D('k4', FOUR), D('sh', 'xixixixixixixixi', 0.9), D('clap', BACK, 0.8), D('ho', OFF, 0.8), D('hc', 'x.xix.xix.xix.xi', 0.6, { min: 0.4 }), B('lBass', 'r..r..o...r.f.r.', 1.05), C('lOrg', '...x..x...x..x..', 1), A('lKal', '4.2.3.5.', 0.7), D('c1', '..x...x......x..', 0.8), D('c2', '.....x....x...x.', 0.8), D('wood', 'x..x..x...x.x...', 0.6)], { crash: 1 }),
  lX: S('lB', [C('lPad', LONG, 1.4), T('lStr', 'lB', 1), A('lKal', '0.2.41.3.2.0.42.', 0.6), B('lBass', 'r---------------', 0.5), D('sh', 'x.i.x.i.x.i.x.i.', 0.8), D('k4', FOUR, 0.8, { on: [4, 5, 6] }), D('c1', '..x...x......x..', 0.6), R('clap', 0.4, 2)], { rise: 4, drop: 1, imp: 1, cut: { lPad: [0.6, 1.7] } }),
  lD: S('lA', [D('k4', FOUR, 1.05), D('sh', 'xixixixixixixixi', 0.9), D('clap', BACK, 1), D('ho', OFF, 0.9), D('hc', 'x.xix.xix.xix.xi', 0.7, { min: 0.3 }), D('rd', '..x...x...x...x.', 0.6, { min: 0.6 }), B('lBass', 'r..r..o...r.f.r.', 1.1), T('lFlu', 'lM', 1.1), T('vox', 'lM', 0.42, { min: 0.25 }), T('lStr', 'lM', 0.8), C('lPad', LONG, 1.15), C('lOrg', '..x...x...x...x.', 0.85), A('lKal', '0.2.41.3.2.0.42.', 0.8), D('c1', '..x...x......x..', 0.7), D('c2', '.....x....x...x.', 0.7)], { crash: 1, imp: 1 }),
  lE: S('lB', [D('k4', FOUR, 1.05), D('sh', 'xixixixixixixixi', 0.9), D('clap', BACK, 1), D('ho', OFF, 0.9), D('rd', '..x...x...x...x.', 0.6, { min: 0.6 }), B('lBass', '..r..r..r..r..r.', 1.15), T('lFlu', 'lB', 1), T('lStr', 'lB', 0.9), C('lOrg', '..x..x..x..x..x.', 0.9), C('lPad', LONG, 1.1), A('lKal', '4.2.3.5.', 0.7), D('c1', 'x..x..x..x..x...', 0.7), D('t1', '..........x.x...', 0.7, HALF)], { crash: 1 }),
  lY: S('lA', [D('k4', FOUR, 0.9), D('sh', 'xixixixixixixixi', 0.7), A('lStr', '0.1.2.3.4.3.2.1.', 0.9), B('lBass', 'r.....r...r.....', 0.95), T('lKal', 'lM', 0.8, { oct: 12 }), D('c1', '..x...x......x..', 0.7), D('c2', '.....x....x...x.', 0.7), C('lPad', LONG, 0.8), D('rim', BACK, 0.6)], {}),

  /* menu, D minor, 72 */
  mA: S('mA', [C('mPad', TWO, 1), B('mSub', TWO, 0.9), A('mBell', '0.......3.....2.....4.......1...', 0.7), A('mStr', '....0...........2.......3.......', 0.5)], { bars: 16, cr: 2 }),
  mB: S('mA', [C('mPad', TWO, 1), B('mSub', TWO, 0.9), T('vox', 'mM', 0.62, { x: 2 }), A('mStr', '0...2...4...3...1...3...2.......', 0.5), T('mBell', 'mM', 0.45, { x: 2, oct: 12, on: [8, 9, 10, 11, 12, 13, 14, 15] })], { bars: 16, cr: 2 }),
  mC: S('mA', [C('mPad', LONG, 0.95), B('mSub', LONG, 0.8), T('mStr', 'mS', 0.95), A('mBell', '........4...............5.......', 0.6)], { bars: 8 }),

  /* finish, 108: the theme walks home with its hands up */
  fA: S('fA', [C('bPad', LONG, 1.2), C('bBrass', 'x-----..x---....', 0.9), T('bLead', 'hM', 1), T('vox', 'hM', 0.55), B('bBass', 'r--r--r-r--r--r-', 1), D('k2', 'X.....x...X.....'), D('snG', '........X.......', 1.1), D('hc', 'x.i.x.i.x.i.x.i.', 0.8), D('sh', 'xixixixixixixixi', 0.6), D('t1', '........x.x.x.x.', 0.8, LAST)], { crash: 1, imp: 1 }),
  fB: S('fA', [C('bPad', LONG, 1.1), T('hBell', 'hM', 1), A('bArp', '0.2.4.5.4.2.3.1.', 0.8), B('bBass', 'r--r--r-r--r--r-', 0.9), D('k2', 'X.....x...X.....', 0.95), D('snG', '........x.......', 1), D('sh', 'xixixixixixixixi', 0.7), D('hc', 'x.i.x.i.x.i.x.i.', 0.7), T('hLead', 'hD', 0.5, { on: [4, 5, 6, 7] })], { crash: 1 }),
  fC: S('fA', [C('bPad', LONG, 1.2), T('vox', 'hM', 0.8), A('bArp', '0.2.4.2.', 0.6), B('bBass', 'r-------r-------', 0.7), D('k2', 'X.........X.....', 0.8), D('sh', 'x.i.x.i.x.i.x.i.', 0.7), D('rim', '........x.......', 0.8)], { cut: { bPad: [0.8, 1.3] } }),
};
const RACE = {
  harbour: { bpm: 122, form: ['hI', 'hG', 'hM', 'hS', 'hX', 'hD', 'hE', 'hY', 'hG', 'hD'], loop: 1, fin: ['hD', 'hE', 'hS', 'hD', 'hX', 'hD', 'hE'], hi: 'hArp', key: 5, ftr: 0, vol: 1, hum: 0 },
  bridge: { bpm: 128, form: ['bI', 'bV', 'bW', 'bP', 'bX', 'bD', 'bF', 'bY', 'bV', 'bF'], loop: 1, fin: ['bD', 'bF', 'bP', 'bD', 'bX', 'bD', 'bF'], hi: 'bArp', key: 4, ftr: -1, vol: 0.92, hum: 0 },
  oldtown: { bpm: 134, form: ['oI', 'oV', 'oW', 'oP', 'oX', 'oD', 'oE', 'oY', 'oV', 'oE'], loop: 1, fin: ['oD', 'oE', 'oP', 'oD', 'oX', 'oD', 'oE'], hi: 'oArp', key: 7, ftr: 2, vol: 1, swing: 0.13, hum: 0.004 },
  hills: { bpm: 118, form: ['lI', 'lV', 'lW', 'lP', 'lX', 'lD', 'lE', 'lY', 'lV', 'lE'], loop: 1, fin: ['lD', 'lE', 'lP', 'lD', 'lX', 'lD', 'lE'], hi: 'lKal', key: 2, ftr: -6, vol: 1, swing: 0.1, hum: 0.004 },
  vestby: { bpm: 125, form: ['bI', 'bF', 'bW', 'bV', 'bP', 'bX', 'bD', 'bY', 'bF', 'bD'], loop: 1, fin: ['bF', 'bD', 'bP', 'bX', 'bD', 'bF'], hi: 'bArp', key: 4, ftr: -1, vol: 0.94, swing: 0.06, hum: 0 },
  ostby: { bpm: 127, form: ['hI', 'hM', 'hS', 'hG', 'hX', 'hD', 'hY', 'hE', 'hM', 'hD'], loop: 1, fin: ['hE', 'hD', 'hS', 'hX', 'hD', 'hE'], hi: 'hArp', key: 5, ftr: 0, vol: 1, hum: 0 },
};
function songOf(state, track) {
  const r = RACE[track] || RACE.harbour;
  if (state === 'menu') return { name: 'menu', bpm: 72, form: ['mA', 'mB', 'mC', 'mB'], loop: 0, tr: 0, key: 2, vol: 1, hum: 0.012, extra: [] };
  if (state === 'race') return { name: 'race', bpm: r.bpm, form: r.form, loop: r.loop, tr: 0, key: r.key, vol: r.vol, swing: r.swing, hum: r.hum, extra: [] };
  // last lap: a tone higher, a little faster, and nobody is allowed to sit down
  if (state === 'final') return { name: 'final', bpm: r.bpm * 1.045, form: r.fin, loop: 0, tr: 2, key: r.key + 2, vol: r.vol * 1.04, swing: r.swing, hum: r.hum, floor: 0.75, extra: [D('sh', 'xxxxxxxxxxxxxxxx', 0.55), D('rd', 'x...x...x...x...', 0.5), A(r.hi, '7.5.6.4.', 0.5, { oct: 12 })] };
  if (state === 'finish') return { name: 'finish', bpm: 108, form: ['fA', 'fB', 'fC', 'fA', 'fC', 'fB'], loop: 1, tr: r.ftr, key: (5 + r.ftr + 12) % 12, vol: 1, hum: 0.002, floor: 0.5, extra: [] };
  return null;
}

const BSEMI = { r: 0, o: 12, f: 7, s: 10, t: 3, l: -12 }, VEL = { X: 1, x: 0.78, o: 0.5, i: 0.36 };
const holdOf = (p, i) => { let n = 1; while (i + n < p.length && p[i + n] === '-') n++; return n; };
// what each group gains between a lonely stretch (0) and a fight for the lead (1)
const LIFT = { kick: [0.84, 1.05], hats: [0.32, 1.3], drum: [0.45, 1.18], room: [0.5, 1.14], perc: [0.55, 1.25], fx: [0.5, 1.1] };
class Band {
  constructor(sr) {
    this.sr = sr; this.rand = rng(1801); this.song = null; this.next = null; this.hard = false; this.ch = {}; this.inten = 0.5; this.it = 0.5; this.frac = 0; this.step = 0; this.bar = 0; this.sec = 0; this.since = 9; this.stem = null; this.clock = 0;
    const M = this.M = Math.ceil(sr * 0.32) + 4; for (const k of ['oL', 'oR', 'cL', 'cR', 'rI', 'dI', 'duck']) this[k] = new Float32Array(M);
    // ping-pong delay and an eight line reverb
    this.dn = Math.ceil(sr * 1); this.dl = new Float32Array(this.dn); this.dr = new Float32Array(this.dn); this.dw = 0; this.dT = 1000; this.dlp = [0, 0, 0, 0];
    this.fl = [0.0297, 0.0371, 0.0411, 0.0437, 0.0533, 0.0599, 0.0671, 0.0743].map(t => new Float32Array(Math.round(t * sr))); this.fi = new Int32Array(8); this.fs = new Float32Array(8); this.fg = this.fl.map(l => Math.pow(10, -3 * l.length / sr / 2.3)); this.pd = new Float32Array(Math.round(sr * 0.024)); this.pi = 0; this.rh = 0; this.hx = [0, 0]; this.hy = [0, 0]; this.sh = [0, 0];
  }
  play(state, track, hard) { const s = songOf(state, track); this.next = s; this.hard = !!hard; if (!s) this.stop(); }
  stop() { this.song = null; this.dl.fill(0); this.dr.fill(0); for (const l of this.fl) l.fill(0); }
  chan(n) { let c = this.ch[n]; if (!c) { const P = INS[n]; c = this.ch[n] = { n, P, cut: 1, last: 0, lastT: -9, hx: 0, hy: 0, hx2: 0, hy2: 0, vo: [], fz: P.form ? P.form.map(([f, q, g]) => { const w = Math.tan(Math.PI * f / this.sr), k = 1 / q, a1 = 1 / (1 + w * (w + k)); return { k, a1, a2: w * a1, a3: w * w * a1, g, s: [0, 0, 0, 0] }; }) : null }; } return c; }
  note(inst, m, len, vel, delay) {
    const c = this.chan(inst), P = c.P, spb = this.sl / this.sr, now = this.clock + delay / this.sr; let from = 0;
    if (P.port) { if (now - c.lastT < 0.03 && c.last && c.last !== m) from = c.last; c.last = m; c.lastT = now + len * spb; }
    if (c.vo.length > 13) c.vo[0].off = c.vo[0].off < 0 ? c.vo[0].t : c.vo[0].off;
    c.vo.push(new P.v(this, c, P, m, Math.max(0.03, len * spb * (P.port ? 1 : 0.92)), vel, delay, from));
  }
  hit(d, vel, delay) { const M = DMIX[d], c = this.chan(M[0]), k = M[0] === 'kick'; if (d === 'hc' || d === 'ho') for (const v of c.vo) if (v.hat && v.off < 0) v.off = 0; const h = new Hit(this, c, drum(d), k ? 1 : 0.985 + this.rand() * 0.03, M[1] * vel, (M[2] || 0), delay); if (d === 'ho') h.hat = 1; c.vo.push(h); if (k && d !== 'imp') this.kicks.push(delay); }
  events() {
    const s = this.song, sec = SEC[s.form[this.sec]], st = this.step, bar = this.bar, at = bar * 16 + st, len = sec.bars * 16, I = this.it, sl = this.sl, chd = sec.ch[Math.floor(bar / sec.cr) % sec.ch.length], tr = s.tr, r = this.rand, sw = (st & 1) ? (s.swing || 0) * sl : 0, hum = (s.hum || 0) * this.sr;
    const dl = () => Math.min(this.n - 1, Math.round(sw + r() * hum)), acc = st % 4 === 0 ? 1 : st % 2 === 0 ? 0.86 : 0.76;
    if (at === 0) {
      if (sec.crash) this.hit('crash', 0.8, 0); if (sec.imp) this.hit('imp', 0.8, 0);
    }
    if (sec.rise && at === len - sec.rise * 16) this.chan('fx').vo.push(new Sweep(this, this.chan('fx'), sec.rise * 16 * sl / this.sr, true, 0.5 + 0.3 * I)); if (sec.crash && at === 0) this.chan('fx').vo.push(new Sweep(this, this.chan('fx'), 16 * sl / this.sr, false, 0.35));
    const run = p => {
      const o = p.o; if (o.min > I || (o.on && !o.on.includes(bar))) return; const v = p.v;
      if (p.k === 'D') { const c = VEL[p.p[at % p.p.length]]; if (c) this.hit(p.i, v * c * (0.92 + 0.16 * r()), dl()); return; }
      if (p.k === 'R') { const a = at - (len - p.bars * 16); if (a < 0) return; const u = a / (p.bars * 16), g = u < 0.5 ? 4 : u < 0.8 ? 2 : 1; if (a % g === 0) this.hit(p.i, v * (0.3 + 0.7 * u), dl()); return; }
      if (p.k === 'T') { const x = o.x || 1; if (at % x) return; const e = p.tune.at[(at / x) % p.tune.len]; if (e) for (const n of e) this.note(p.i, n[1] + tr + (o.oct || 0), n[2] * x, v * (0.86 + 0.14 * acc), dl()); return; }
      const i = at % p.p.length, c = p.p[i]; if (c === '.' || c === '-') return; const h = holdOf(p.p, i);
      if (p.k === 'A') { const n = parseInt(c, 36), V = chd.v; this.note(p.i, V[n % V.length] + 12 * Math.floor(n / V.length) + tr + (o.oct || 0), Math.max(h, 1), v * acc, dl()); }
      else if (p.k === 'C') { const d = dl(); for (const m of chd.v) this.note(p.i, m + tr, h, v * VEL[c] * 1.28, d); }
      else { let m = chd.b + tr; if (m < 28) m += 12; if (m > 40) m -= 12; let d = BSEMI[c] || 0; if (d && chd.v.some(x => { const k = (chd.b + d - x + 120) % 12; return k === 1 || k === 11; })) d = 12; this.note(p.i, m + d, h * (h > 1 ? 1 : 0.9), v * (0.8 + 0.2 * acc), dl()); }
    };
    for (const p of sec.parts) run(p); for (const p of s.extra) run(p);
    // filters: written automation times how hard the race is
    const u = at / len; for (const k in this.ch) { const c = this.ch[k], a = sec.cut && sec.cut[k], w = (a ? a[0] * Math.pow(a[1] / a[0], u) : 1) * (1 + (c.P.iv || 0) * (0.4 + 1.05 * I - 1)); c.cut += (w - c.cut) * 0.35; }
  }
  render(inten) {   // one sixteenth: fills oL/oR, returns the number of samples
    const goal = clamp(num(inten, 0.5), 0, 1);
    if (this.next && (!this.song || this.hard || this.step % 4 === 0)) { for (const k in this.ch) for (const v of this.ch[k].vo) if (v.off < 0) v.off = v.t; if (this.hard) { for (const k in this.ch) this.ch[k].vo.length = 0; this.dl.fill(0); this.dr.fill(0); for (const l of this.fl) l.fill(0); this.frac = 0; } this.song = this.next; this.next = null; this.hard = false; this.step = this.bar = this.sec = 0; this.dT = Math.min(this.dn - 2, Math.round(this.sr * 60 / this.song.bpm * 0.75)); this.it = Math.max(goal, this.song.floor || 0); }
    if (!this.song) return 0; const s = this.song, sr = this.sr; this.it += (Math.max(goal, s.floor || 0) - this.it) * 0.12;
    this.sl = sr * 15 / s.bpm; this.frac += this.sl; const n = this.n = Math.floor(this.frac); this.frac -= n; this.kicks = [];
    this.events();
    const { oL, oR, cL, cR, rI, dI, duck } = this; oL.fill(0, 0, n); oR.fill(0, 0, n); rI.fill(0, 0, n); dI.fill(0, 0, n);
    { let q = this.since, j = 0; const kk = this.kicks.sort((a, b) => a - b); for (let i = 0; i < n; i++) { if (j < kk.length && i >= kk[j]) { q = 0; j++; } duck[i] = q < 0.006 ? q / 0.006 : q < 0.05 ? 1 : q < 0.27 ? (z => z * z * (3 - 2 * z))(1 - (q - 0.05) / 0.22) : 0; q += 1 / sr; } this.since = q; }
    for (const k in this.ch) {
      const c = this.ch[k], P = c.P; if (!c.vo.length) continue; cL.fill(0, 0, n); cR.fill(0, 0, n); let w = 0; for (let i = 0; i < c.vo.length; i++) if (c.vo[i].render(cL, cR, n)) c.vo[w++] = c.vo[i]; c.vo.length = w;
      if (this.stem && !this.stem.includes(k)) continue;
      if (c.fz) for (let i = 0; i < n; i++) { const x = cL[i], y = cR[i]; let a = 0, b = 0; for (const f of c.fz) { const z = f.s; let v3 = x - z[1], v1 = f.a1 * z[0] + f.a2 * v3, v2 = z[1] + f.a2 * z[0] + f.a3 * v3; z[0] = 2 * v1 - z[0]; z[1] = 2 * v2 - z[1]; a += v1 * f.k * f.g; v3 = y - z[3]; v1 = f.a1 * z[2] + f.a2 * v3; v2 = z[3] + f.a2 * z[2] + f.a3 * v3; z[2] = 2 * v1 - z[2]; z[3] = 2 * v2 - z[3]; b += v1 * f.k * f.g; } cL[i] = a; cR[i] = b; }
      const z = LIFT[k] || (P.port ? [0.72, 1.1] : P.dly ? [0.58, 1.18] : [0.8, 1.08]), vol = P.vol * s.vol * (s.name === 'race' || s.name === 'final' ? z[0] + (z[1] - z[0]) * this.it : 1), sc = P.sc || 0, rev = P.rev || 0, dly = P.dly || 0, dr = P.drive || 0, hp = P.hp ? 1 / (1 + TAU * P.hp / sr) : 0; let { hx, hy, hx2, hy2 } = c;
      for (let i = 0; i < n; i++) { let x = cL[i], y = cR[i]; if (dr) { x = Math.tanh(x * dr); y = Math.tanh(y * dr); } if (hp) { hy = hp * (hy + x - hx); hx = x; x = hy; hy2 = hp * (hy2 + y - hx2); hx2 = y; y = hy2; } const g = vol * (1 - sc * duck[i]); x *= g; y *= g; oL[i] += x; oR[i] += y; const m = (x + y) * 0.5; rI[i] += m * rev; dI[i] += m * dly; }
      c.hx = hx; c.hy = hy; c.hx2 = hx2; c.hy2 = hy2;
    }
    { const { dl, dr, dn, dT, dlp } = this; let w = this.dw, [a, b, c, d] = dlp; const kl = 0.36, kh = 0.035; for (let i = 0; i < n; i++) { let q = w - dT; if (q < 0) q += dn; let x = dl[q], y = dr[q]; a += (x - a) * kl; c += (a - c) * kh; x = a - c; b += (y - b) * kl; d += (b - d) * kh; y = b - d; dl[w] = dI[i] + y * 0.44; dr[w] = x * 0.95; if (++w === dn) w = 0; const g = 1 - 0.3 * duck[i]; oL[i] += (x * 0.95 + y * 0.12) * g; oR[i] += (y * 1.0 + x * 0.12) * g; rI[i] += (x + y) * 0.12; } this.dw = w; dlp[0] = a; dlp[1] = b; dlp[2] = c; dlp[3] = d; }
    { const { fl, fi, fs, fg, pd } = this; let pi = this.pi, rh = this.rh; for (let i = 0; i < n; i++) { const e = pd[pi]; pd[pi] = rI[i]; if (++pi === pd.length) pi = 0; rh += (e - rh) * 0.03; const x = (e - rh) * 0.5; let l = 0, r = 0, sum = 0; for (let k = 0; k < 8; k++) { const v = fl[k][fi[k]] * fg[k]; fs[k] += (v - fs[k]) * 0.5; sum += fs[k]; if (k & 1) r += k & 2 ? -fs[k] : fs[k]; else l += k & 2 ? -fs[k] : fs[k]; } sum *= 0.25; for (let k = 0; k < 8; k++) { fl[k][fi[k]] = x * (k & 2 ? -1 : 1) + fs[k] - sum; if (++fi[k] === fl[k].length) fi[k] = 0; } const g = 1 - 0.25 * duck[i]; oL[i] += l * 0.62 * g; oR[i] += r * 0.62 * g; } this.pi = pi; this.rh = rh; }
    // glue: subsonics out, a little air on top, gentle tape-like saturation
    { const k = 1 / (1 + TAU * 26 / sr), hx = this.hx, hy = this.hy; for (let c = 0; c < 2; c++) { const o = c ? oR : oL; let x0 = hx[c], y0 = hy[c], z = this.sh[c]; const ks = 1 - Math.exp(-TAU * 3200 / sr); for (let i = 0; i < n; i++) { const x = o[i]; y0 = k * (y0 + x - x0); x0 = x; z += (y0 - z) * ks; o[i] = Math.tanh((y0 + (y0 - z) * 0.4) * 0.9) * 0.95; } this.sh[c] = z; hx[c] = x0; hy[c] = y0; } }
    this.clock += n / sr;
    if (++this.step > 15) { this.step = 0; if (++this.bar >= SEC[s.form[this.sec]].bars) { this.bar = 0; if (++this.sec >= s.form.length) this.sec = s.loop; } }
    return n;
  }
}

/* ================================================================== one-shot effects. Everything with a pitch is written in D and moved to the key of the music */
const env = (a, d) => t => Math.min(1, t / a) * Math.exp(-t / d);
const thud = (f, d, sec = 0.5, top = 2.6) => tone(sec, t => f * (1 + (top - 1) * Math.exp(-t / 0.018)), [[1, 1], [1.51, 0.28], [2.3, 0.12]], env(0.0015, d));
const nz = (sec, seed, type, f, q, e) => shape(filt(noise(sec, seed), type, f, q), e);
const saws = (n, tilt = 1) => range(n, i => [i + 1, Math.pow(i + 1, -tilt)]);
// the synth voice of the interface: two soft detuned saws behind a closing filter
function syn(m, sec, dec, c0 = 3200, c1 = 500) { const f = hz(m), x = tone(sec, f * 1.002, saws(14, 1.1), 1, m), y = tone(sec, f * 0.997, saws(14, 1.1), 1, m + 1); add(x, y); filt(x, 'lp', t => c1 + (c0 - c1) * Math.exp(-t / (dec * 0.5)), 1.1); return shape(x, t => 0.4 * Math.min(1, t / 0.004) * Math.exp(-t / dec) * Math.min(1, (sec - t) / 0.04)); }
const chime = (m, sec, dec, a = 1) => { const f = hz(m); return modes(sec, [[f, a, dec], [f * 2.003, a * 0.3, dec * 0.6], [f * 3.51, a * 0.12, dec * 0.22], [f * 0.5, a * 0.2, dec * 0.8]], m, 0.003); };
const swell = (list, sec, up) => { const o = F(sec); for (const m of list) { add(o, tone(sec, hz(m) * 1.003, saws(10, 1.2), 1, m)); add(o, tone(sec, hz(m) * 0.997, saws(10, 1.2), 1, m + 5)); } filt(o, 'lp', up ? [[0, 300], [sec, 4200]] : [[0, 3800], [sec * 0.5, 1400], [sec, 400]], 0.8); return o; };
// a throat with moving resonances: only gulls use it now
function throat(sec, o) {
  const N = Math.round(sec * SR), out = new Float32Array(N), r = rng(o.seed), f0 = line(o.f0), amp = line(o.amp), fm = o.f.map(line), st = fm.map(() => [0, 0, 0, 0, 0]); let p = 0, inc = 0, sub = 1, jit = 1, tilt = 0;
  for (let i = 0; i < N; i++) {
    if ((i & 31) === 0) { const t = i / SR; inc = f0(t) * jit / SR; for (let k = 0; k < fm.length; k++) { const q = Math.exp(-Math.PI * o.bw[k] / SR), th = TAU * fm[k](t) / SR, s = st[k]; s[0] = 2 * q * Math.cos(th); s[1] = q * q; s[4] = (1 - q) * Math.sqrt(1 + q * q - 2 * q * Math.cos(2 * th)) * o.g[k]; } }
    p += inc; if (p >= 1) { p -= 1; sub = 1 - 0.28 * r(); jit = 1 + 0.03 * (r() - 0.5); } let x = 1 - 2 * p; if (p < inc) { const u = p / inc; x += u + u - u * u - 1; } else if (p > 1 - inc) { const u = (p - 1) / inc; x += u * u + u + u + 1; }
    tilt += (x * sub - tilt) * 0.6; x = tilt * 0.88 + (r() * 2 - 1) * 0.07; let y = 0; for (let k = 0; k < st.length; k++) { const s = st[k], z = s[4] * x + s[0] * s[2] - s[1] * s[3]; s[3] = s[2]; s[2] = z; y += k & 1 ? -z : z; } out[i] = y * amp(i / SR);
  }
  return fadeEnd(out, 0.01);
}
const caw = (p, d, seed, up) => peak(throat(d, { seed, f0: [[0, p * 0.8], [d * 0.22, p * up], [d * 0.55, p * up * 0.93], [d, p * 0.7]], amp: [[0, 0], [0.015, 0.9], [d * 0.6, 1], [d, 0]], f: [[[0, 1000], [d * 0.3, 1500], [d, 1100]], [[0, 2100], [d * 0.3, 2650], [d, 2200]], 3600], bw: [170, 200, 300], g: [1, 0.6, 0.15] }));
// rubber on dry asphalt: stick-slip with a wandering pitch, a few harmonics and the tearing noise around them
function squeal(sec, f0, seed, e) {
  const w = wander(sec, 0.07, 0.95, 1.05, seed), w2 = wander(sec, 0.023, 0.985, 1.015, seed + 1), o = tone(sec, t => f0 * w(t) * w2(t), [[1, 1], [2, 0.42], [3, 0.24], [4, 0.09], [5, 0.05]], wander(sec, 0.03, 0.5, 1, seed + 2), seed);
  add(o, tone(sec, t => f0 * 1.19 * w2(t) * (2 - w(t)), [[1, 0.5], [2, 0.2], [3, 0.1]], wander(sec, 0.041, 0.25, 1, seed + 3), seed + 4)); add(o, filt(noise(sec, seed + 5), 'bp', t => f0 * 1.5 * w(t), 1.6), 0, 0.85); add(o, filt(noise(sec, seed + 6), 'bp', 340, 0.8), 0, 0.5); filt(o, 'lp', 3600, 0.7); return e ? shape(o, e) : o;
}
const metal = (f, a, d, seed) => modes(d * 7, [[f, a, d], [f * 1.47, a * 0.7, d * 0.8], [f * 2.09, a * 0.6, d * 0.6], [f * 2.83, a * 0.4, d * 0.4], [f * 4.1, a * 0.2, d * 0.25]], seed);
const grind = (sec, seed, e) => { const o = filt(noise(sec, seed), 'bp', wander(sec, 0.04, 700, 1500, seed), 1.1), g = wander(sec, 0.017, 0.25, 1, seed + 1); shape(o, g); add(o, filt(noise(sec, seed + 2), 'bp', 2350, 7), 0, 0.35); add(o, filt(noise(sec, seed + 3), 'bp', 415, 5), 0, 0.9); return shape(filt(o, 'lp', 4600), e); };
const whoosh = (sec, seed, lo, hi, at) => { const e = t => Math.exp(-Math.pow((t - at) / (t < at ? at * 0.42 : (sec - at) * 0.36), 2)); const o = nz(sec, seed, 'bp', t => lo + (hi - lo) * e(t), 0.8, e); add(o, nz(sec, seed + 1, 'lp', 260, 0.7, e), 0, 0.8); return fadeEnd(fadeIn(o, 0.03), 0.08); };
const seq = (o, notes, q, f) => { for (const [m, at, a, len] of notes) add(o, f(m, len), at * q, a); return o; };

const FX = {
  count: () => [(() => { const o = F(0.5); add(o, syn(62, 0.4, 0.09, 2600, 500), 0, 0.9); add(o, syn(50, 0.4, 0.12, 1400, 300), 0, 0.9); add(o, thud(62, 0.07, 0.4), 0, 0.7); add(o, chime(86, 0.3, 0.05, 0.16)); return room(o, 0.35, 0.8, 1); })()],
  go: () => [(() => { const o = F(1.5); for (const [m, a] of [[50, 0.8], [62, 0.8], [69, 0.7], [74, 0.8], [76, 0.35], [81, 0.4]]) add(o, syn(m, 1.4, 0.42, 5200, 700), 0, a); add(o, thud(48, 0.2, 1), 0, 1.5); add(o, nz(1.1, 3, 'hp', 2600, 0.7, env(0.003, 0.24)), 0, 0.22); return room(o, 0.7, 0.8, 2); })()],
  boostOn: () => range(2, i => { const o = F(1.3); add(o, thud(52, 0.14, 0.7, 3.4), 0, 1.1); add(o, nz(1.2, 5 + i, 'bp', [[0, 260], [0.42, 2300 + 300 * i], [1.2, 700]], 1, [[0, 0], [0.05, 0.6], [0.36, 1], [1.2, 0]]), 0, 0.8); const g = t => 146.8 * Math.pow(2, 1.5 * (1 - Math.exp(-t / 0.25))); add(o, filt(tone(1.2, g, [[1, 1], [1.5, 0.7], [2, 0.6], [3, 0.4], [4, 0.24], [6, 0.12]], [[0, 0], [0.03, 0.7], [0.4, 0.8], [1.2, 0]], 2), 'lp', 2400), 0, 0.4); return fadeEnd(o, 0.1); }),
  boostEmpty: () => [(() => { const o = tone(0.75, t => 440 * Math.pow(2, -2.2 * t / 0.7), [[1, 1], [1.5, 0.5], [2, 0.35], [3, 0.15]], t => Math.min(1, t / 0.01) * Math.pow(Math.max(0, 1 - t / 0.72), 1.3) * (0.7 + 0.3 * Math.cos(t * TAU * 17)), 3); add(o, nz(0.6, 9, 'bp', [[0, 1700], [0.6, 260]], 1, env(0.01, 0.16)), 0, 0.5); return filt(o, 'lp', 2300); })()],
  drift: () => range(3, i => squeal(0.34, [820, 910, 760][i], 20 + i * 9, [[0, 0], [0.012, 1], [0.12, 0.8], [0.33, 0]])),
  driftEnd: () => range(2, i => { const o = F(0.6); add(o, squeal(0.12, 980 + 60 * i, 60 + i, [[0, 0], [0.008, 0.6], [0.11, 0]])); add(o, thud(78, 0.06, 0.3), 0.05, 0.8); add(o, chime(81, 0.45, 0.11, 0.35), 0.07); add(o, chime(86, 0.4, 0.13, 0.3), 0.13); return o; }),
  regenFull: () => [(() => { const o = F(1.5); add(o, tone(0.5, t => 147 * Math.pow(2, t / 0.5), [[1, 1], [2, 0.4], [3, 0.2]], [[0, 0], [0.3, 0.35], [0.5, 0]], 4)); add(o, chime(74, 1, 0.24, 0.7), 0.3); add(o, chime(81, 1, 0.34, 0.7), 0.42); return room(o, 0.5, 0.85, 3); })()],
  bumpSoft: () => range(3, i => { const o = F(0.5); add(o, thud(88 + 9 * i, 0.045, 0.3), 0, 0.6); add(o, nz(0.14, 30 + i, 'bp', 720 + 120 * i, 0.6, env(0.001, 0.026)), 0, 2); add(o, metal(233 + 31 * i, 0.22, 0.03, i + 1), 0.004); add(o, metal(410 + 40 * i, 0.12, 0.02, i + 4), 0.06); return o; }),
  bumpHard: () => range(3, i => { const o = F(1.2), r = rng(40 + i); add(o, thud(62 + 4 * i, 0.09, 0.7, 3), 0, 0.75); add(o, nz(0.4, 50 + i, 'lp', [[0, 6500], [0.04, 2800], [0.4, 500]], 0.8, env(0.001, 0.055)), 0, 1.7); add(o, metal(214 + 16 * i, 0.55, 0.06, i + 1), 0.002); add(o, metal(520 + 30 * i, 0.4, 0.045, i + 6), 0.006); for (let j = 0; j < 9; j++) add(o, metal(500 + 1500 * r(), 0.16, 0.018 + r() * 0.02, j + 2), 0.02 + Math.pow(r(), 1.6) * 0.6, 1 - j * 0.08); for (let j = 0; j < 12; j++) add(o, modes(0.12, [[2300 + 2200 * r(), 0.09, 0.02]], j + 1), 0.05 + Math.pow(r(), 1.3) * 0.7); return room(o, 0.35, 0.85, 4); }),
  scrape: () => range(3, i => { const s = 0.62 + 0.1 * i, o = grind(s, 70 + 5 * i, [[0, 0], [0.03, 1], [s * 0.55, 0.7], [s, 0]]); add(o, metal(290 + 30 * i, 0.3, 0.05, i + 1)); return o; }),
  wall: () => range(2, i => { const o = F(1.4); add(o, thud(55 + 4 * i, 0.12, 0.8, 2.8), 0, 0.8); add(o, nz(0.6, 90 + i, 'lp', [[0, 5200], [0.05, 2300], [0.6, 420]], 0.8, env(0.001, 0.09)), 0, 2); add(o, metal(188 + 12 * i, 0.6, 0.06, 3), 0.004); add(o, metal(431 + 20 * i, 0.4, 0.045, 5), 0.01); add(o, grind(0.7, 95 + i, [[0, 0], [0.05, 0.9], [0.7, 0]]), 0.05, 1.1); return room(o, 0.5, 0.85, 5); }),
  cones: () => range(3, i => { const o = F(0.7), r = rng(300 + i); for (let j = 0; j < 5; j++) { const t = j * 0.05 + r() * 0.03, f = 170 + 190 * r(); add(o, thud(f, 0.035, 0.12, 1.6), t, 0.55); add(o, nz(0.07, 320 + j + i * 7, 'bp', f * 5, 1.1, env(0.001, 0.018)), t, 1.1); } add(o, thud(74, 0.06, 0.35), 0, 0.6); return o; }),
  jump: () => range(2, i => { const o = F(1); add(o, thud(66 + 6 * i, 0.07, 0.4, 2.2), 0, 0.8); add(o, metal(170 + 20 * i, 0.4, 0.06, 2 + i), 0.004, 0.8); add(o, whoosh(0.85, 210 + i, 240, 900 + 120 * i, 0.38), 0.04, 0.9); return fadeEnd(o, 0.15); }),
  land: () => range(2, i => { const o = F(0.9); add(o, thud(50 + 4 * i, 0.12, 0.7, 2.6), 0, 1.1); add(o, nz(0.3, 240 + i, 'lp', [[0, 3200], [0.05, 1300], [0.3, 300]], 0.8, env(0.001, 0.05)), 0, 1.2); add(o, thud(92, 0.05, 0.3), 0.09, 0.5); add(o, squeal(0.12, 900 + 50 * i, 250 + i, [[0, 0], [0.01, 0.4], [0.11, 0]]), 0.02, 0.5); return o; }),
  pass: () => range(3, i => { const o = whoosh(0.9, 100 + 3 * i, 320, 1500 + 200 * i, 0.36); add(o, filt(tone(0.9, t => (620 + 60 * i) * (1.09 - 0.17 / (1 + Math.exp(-(t - 0.36) / 0.045))), [[1, 1], [1.43, 0.6], [2.43, 0.3], [0.5, 0.6]], t => Math.exp(-Math.pow((t - 0.36) / 0.17, 2)) * 0.2, i + 1), 'lp', 2600)); return fadeEnd(o, 0.1); }),
  overtaken: () => [(() => { const o = F(1.2); add(o, whoosh(0.8, 120, 260, 1100, 0.28), 0, 0.9); add(o, syn(69, 0.5, 0.12, 1700, 400), 0.2, 0.4); add(o, syn(64, 0.7, 0.2, 1500, 350), 0.33, 0.45); return o; })()],
  lap: () => [(() => { const o = F(1.9); seq(o, [[69, 0, 0.6, 0.6], [74, 1, 0.65, 0.6], [76, 2, 0.8, 1.2]], 0.115, (m, l) => { const x = syn(m, l, l * 0.3, 4200, 700); add(x, chime(m + 12, l, l * 0.3, 0.22)); return x; }); add(o, syn(50, 1.2, 0.3, 1200, 240), 0.23, 0.5); return room(o, 0.7, 0.8, 6); })()],
  finalLap: () => [(() => { const o = F(3); add(o, nz(0.55, 7, 'bp', [[0, 400], [0.55, 4200]], 0.9, [[0, 0], [0.5, 0.5], [0.55, 0]]), 0, 0.8); seq(o, [[69, 0, 0.7, 0.5], [74, 1.5, 0.75, 0.5], [76, 3, 0.8, 0.5], [81, 4, 0.95, 1.6]], 0.14, (m, l) => { const x = syn(m, l, l * 0.35, 5200, 900); add(x, syn(m - 12, l, l * 0.35, 2600, 500), 0, 0.8); return x; }); add(o, thud(46, 0.24, 1.2, 3), 0.56, 1.5); add(o, swell([50, 57, 62], 1.7, false), 0.56, 0.16); add(o, DR.crash(), 0.56, 0.4); return room(fadeEnd(o, 0.6), 0.8, 0.8, 7); })()],
  finish: () => [(() => { const o = F(4); add(o, DR.imp(), 0, 1.5); add(o, DR.crash(), 0, 0.7); const s = swell([50, 57, 62, 69, 74, 76], 3.4, false); shape(s, [[0, 0], [0.01, 1], [1.2, 0.6], [3.4, 0]]); add(o, s, 0, 0.16); seq(o, [[69, 0, 0.8, 0.6], [74, 1, 0.85, 0.6], [81, 2, 1, 2]], 0.16, (m, l) => syn(m, l, l * 0.35, 5600, 1000)); return room(fadeEnd(o, 0.8), 1.1, 0.8, 8); })()],
  win: () => [(() => { const o = F(4.6), q = 0.125; seq(o, [[69, 0, 0.8, 0.5], [74, 3, 0.85, 0.5], [76, 6, 0.85, 0.35], [78, 8, 0.9, 0.5], [76, 11, 0.8, 0.35], [81, 13, 1, 2.4]], q, (m, l) => { const x = syn(m, l, l * 0.42, 5200, 1100); add(x, syn(m - 12, l, l * 0.42, 2800, 600), 0, 0.7); add(x, chime(m + 12, l, l * 0.3, 0.25)); return x; }); [[[50, 57, 62], 0, 0.95], [[55, 59, 62], 8, 0.62], [[50, 57, 62, 66, 69], 13, 2.6]].forEach(([c, t, l]) => add(o, fadeEnd(fadeIn(swell(c, l, false), 0.01), l * 0.5), t * q, 0.17)); for (const t of [0, 8, 13]) add(o, thud(50, 0.16, 0.8), t * q, 1.1); add(o, DR.crash(), 13 * q, 0.5); return room(fadeEnd(o, 0.9), 1, 0.8, 9); })()],
  lose: () => [(() => { const o = F(3.6), q = 0.17; seq(o, [[74, 0, 0.7, 0.7], [72, 3, 0.65, 0.7], [69, 6, 0.65, 0.7], [67, 9, 0.6, 0.6], [64, 11, 0.7, 1.7]], q, (m, l) => { const x = syn(m, l, l * 0.4, 1900, 420); add(x, chime(m, l, l * 0.35, 0.3)); return x; }); add(o, fadeEnd(fadeIn(swell([45, 52, 57, 62], 3.2, false), 0.2), 1.6), 0, 0.12); return room(fadeEnd(o, 0.9), 1.1, 0.8, 10); })()],
  ui: () => range(2, i => { const o = modes(0.09, [[1175 + 60 * i, 0.6, 0.008], [2350, 0.25, 0.005], [587, 0.5, 0.012]], i + 1, 0.001); return o; }),
  uiSelect: () => [(() => { const o = F(0.6); add(o, syn(69, 0.3, 0.05, 3000, 700), 0, 0.7); add(o, syn(74, 0.45, 0.09, 3600, 700), 0.065, 0.85); add(o, thud(98, 0.04, 0.2), 0, 0.5); return room(o, 0.25, 0.85, 11); })()],
  uiBack: () => [(() => { const o = F(0.45); add(o, syn(69, 0.25, 0.045, 2000, 500), 0, 0.7); add(o, syn(62, 0.35, 0.07, 1700, 400), 0.06, 0.8); return o; })()],
  garage: () => range(2, i => { const o = F(1.7); add(o, thud(64 + 5 * i, 0.07, 0.4), 0, 1.1); add(o, nz(0.1, 130 + i, 'bp', 900, 1, env(0.001, 0.014)), 0, 0.8); add(o, metal(205 + 22 * i, 0.16, 0.05, 2), 0.002); add(o, thud(92, 0.04, 0.2), 0.11, 0.5); add(o, filt(tone(1.5, t => 73.4 * Math.pow(2, 1 - Math.exp(-t / 0.35)), [[1, 1], [2, 0.6], [3, 0.35], [5, 0.2], [8, 0.1], [11, 0.06]], [[0, 0], [0.25, 0.5], [0.7, 0.4], [1.5, 0]], 3), 'lp', 1300), 0.12, 0.6); return room(o, 0.4, 0.85, 12); }),
  gull: () => range(3, i => { const o = F(1.7), p = 690 + 45 * i; add(o, caw(p, 0.36, i + 1, 1.5), 0, 0.9); let t = 0.4; for (let j = 0; j < 3 + i; j++) { const d = 0.13; add(o, caw(p * (1.08 - j * 0.045), d, j + 9 + i, 1.32), t, 0.8 - j * 0.12); t += d + 0.045; } return room(filt(filt(o, 'lp', 3000), 'hp', 500), 1.3, 0.6, 13 + i, 2000); }),
  horn: () => [(() => { const o = F(4.6), h = [[1, 0.8], [2, 1], [3, 0.75], [4, 0.5], [5, 0.36], [6, 0.22], [7, 0.13], [8, 0.08], [10, 0.04]]; for (const [t, l] of [[0, 1.5], [1.95, 2.5]]) { const e = [[0, 0], [0.12, 0.8], [0.3, 1], [l - 0.25, 0.9], [l, 0]]; add(o, tone(l, [[0, 70], [0.15, 73.4], [l, 73]], h, e, 1), t); add(o, tone(l, [[0, 105], [0.15, 110.4], [l, 109.8]], h, e, 2), t, 0.55); } return room(filt(o, 'lp', 720), 2.2, 0.55, 17, 900); })()],
  step: () => range(4, i => { const o = F(.16); add(o, thud(120 + 9 * i, .02, .09, i + 1), 0, .5); add(o, nz(.07, 170 + i, 'bp', 1500 + 260 * i, .8, env(.001, .016)), .004, .7); return o; }),
  // somebody calls out: two short vowels, no words
  hey: () => range(3, i => { const l = .34, o = F(l + .3), p = [205, 260, 330][i]; add(o, tone(l, [[0, p * 1.05], [.08, p * 1.25], [l, p * .86]], [[1, 1], [2, .8], [3, .62], [4, .3], [5, .22], [6, .26], [7, .12]], [[0, 0], [.03, 1], [l * .5, .8], [l, 0]], i + 3), 0, .8); return room(filt(filt(o, 'lp', 2400), 'hp', 180), .3, .85, 31); }),
  shot: () => [(() => { const o = F(.4); add(o, nz(.03, 201, 'hp', 2200, .8, env(.0005, .006)), 0, .9); add(o, thud(150, .02, .1), .004, .5); add(o, nz(.04, 202, 'hp', 1800, .8, env(.0005, .009)), .085, .8); return o; })()],
  // the button in the wheel, and the bell on a bike
  honk: () => range(2, i => { const l = i ? .22 : .42, o = F(l + .4), h = [[1, .7], [2, 1], [3, .8], [4, .55], [5, .42], [6, .3], [7, .2], [9, .12]], e = [[0, 0], [.012, 1], [l - .03, .92], [l, 0]]; add(o, tone(l, 415, h, e, 1), 0, .6); add(o, tone(l, 523, h, e, 2), 0, .5); return room(filt(filt(o, 'lp', 3600), 'hp', 240), .35, .85, 21); }),
  // a horn that somebody has paid extra for: six notes, five little trumpets
  tune: () => [(() => { const o = F(1.9), h = [[1, .8], [2, 1], [3, .7], [4, .5], [5, .36], [6, .24], [8, .12]]; let t = 0, i = 0; for (const [f, l] of [[392, .13], [523.3, .13], [659.3, .13], [784, .26], [659.3, .13], [784, .46]]) { add(o, tone(l, f, h, [[0, 0], [.012, 1], [l - .03, .9], [l, 0]], ++i), t, .7); t += l + .025; } return room(filt(filt(o, 'lp', 4200), 'hp', 260), .3, .8, 23); })()],
  bell: () => range(2, i => { const o = F(.9), a = modes(.5, [[2350 + 90 * i, .7, .16], [4720, .3, .08], [6900, .12, .04]], i + 1, .001); for (const t of [0, .09, .18, .30]) add(o, a, t, t > .2 ? .9 : .7); return o; }),
  siren: () => [(() => { const o = F(2.0); let p = 0; for (let i = 0; i < o.length; i++) { const t = i / SR, f = 640 + 260 * Math.sin(t * Math.PI); p += f / SR; const e = Math.min(1, t * 6, (2 - t) * 3); o[i] = e * (.6 * Math.sin(p * TAU) + .22 * Math.sin(p * 2 * TAU) + .1 * Math.sin(p * 3 * TAU)) * .5; } return o; })()],
  rainStart: () => [(() => { const s = 3.8, o = nz(s, 140, 'hp', 1500, 0.7, [[0, 0], [1.3, 0.55], [2.2, 0.6], [s, 0]]), r = rng(141); filt(o, 'lp', 7500); for (let i = 0; i < 260; i++) { const t = Math.pow(r(), 0.7) * (s - 0.4); add(o, modes(0.03, [[900 + 2800 * Math.pow(r(), 1.5), 0.25 + 0.5 * r(), 0.003 + r() * 0.004]], i + 1), t, t < 0.5 ? 0.9 : 0.5); } return fadeEnd(o, 0.6); })()],
  // the bridge deck: one axle over a steel joint
  joint: () => range(3, i => { const o = F(0.4); add(o, thud(84 + 6 * i, 0.04, 0.3, 2), 0, 0.7); add(o, metal(236 + 14 * i, 0.4, 0.04, i + 1)); add(o, nz(0.08, 150 + i, 'bp', 640, 0.7, env(0.001, 0.018)), 0, 1.9); return o; }),
};
// loudness of each effect on its own (LUFS, loudest 0.4 s, after the master); the table below is applied when the sound is built
const LOUD = { shot: -20, hey: -26, step: -34, honk: -19, tune: -19, bell: -24, siren: -24, count: -19, go: -15, boostOn: -17, boostEmpty: -23, drift: -24, driftEnd: -25, regenFull: -23, bumpSoft: -18, bumpHard: -16, cones: -19, jump: -19, land: -17, scrape: -23, wall: -16, pass: -21, overtaken: -22, lap: -18, finalLap: -15.5, finish: -14.5, win: -15.5, lose: -18, ui: -24, uiSelect: -24, uiBack: -24, garage: -21, gull: -33, horn: -31, rainStart: -28, joint: -21 };
const TUNED = new Set(['count', 'go', 'boostOn', 'regenFull', 'overtaken', 'lap', 'finalLap', 'finish', 'win', 'lose', 'uiSelect', 'uiBack', 'driftEnd']), DUCK = { go: 0.6, finish: 0.35, win: 0.4, lose: 0.45, finalLap: 0.5, bumpHard: 0.75, wall: 0.7, lap: 0.75 };
const REPEAT = { pass: 0.45, overtaken: 0.6, scrape: 0.25, bumpSoft: 0.09, cones: 0.16, bumpHard: 0.15, wall: 0.2, ui: 0.03, drift: 0.15, driftEnd: 0.15 };
// K-weighted loudness, close enough to BS.1770 to balance a table
function loud(x) {
  const hs = [1.5308412300503478, -2.6509799951547297, 1.169079079921587, -1.6636551132560204, 0.7125954280732254], hp = [1, -2, 1, -1.9891696736297957, 0.9891990357870394]; let y = x;
  for (const [b0, b1, b2, a1, a2] of [hs, hp]) { const o = new Float32Array(y.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < y.length; i++) { const v = b0 * y[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = y[i]; y2 = y1; y1 = v; o[i] = v; } y = o; }
  const n = Math.round(0.4 * SR), h = n >> 2; let m = 1e-12; for (let a = 0; a === 0 || a + n <= y.length; a += h) { let e = 0; for (let i = a; i < a + n && i < y.length; i++) e += y[i] * y[i]; if (e > m) m = e; } return -0.691 + 10 * Math.log10(2 * m / n);
}
function level(x, L, top = 0.95) { let g = Math.pow(10, (L - loud(x)) / 20), m = 0; for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i])); if (m * g > top) { const k = m * g / top; peak(x, 1); soft(x, Math.min(4, 0.6 + k * 0.7)); g = Math.min(top, Math.pow(10, (L - loud(x)) / 20)); } for (let i = 0; i < x.length; i++) x[i] *= g; return x; }
const fxBank = new Map();
function fx(name) { let v = fxBank.get(name); if (!v) fxBank.set(name, v = FX[name]().map(x => level(x, LOUD[name]))); return v; }

/* ------------------------------------------------------------------ road noise and friends: seamless loops, all levelled to the same loudness */
const LOOP = {
  roll: () => { const x = filt(noise(2.9, 1), 'lp', 330, 0.7); add(x, filt(noise(2.9, 2), 'bp', 780, 0.9), 0, 0.42); add(x, filt(noise(2.9, 3), 'bp', 1900, 0.8), 0, 0.09); return loopify(shape(x, wander(2.9, 0.11, 0.85, 1.1, 4)), 0.4); },
  wet: () => { const x = filt(filt(noise(2.9, 5), 'bp', 2700, 0.55), 'lp', 6200); add(x, filt(noise(2.9, 6), 'bp', 900, 0.8), 0, 0.5); shape(x, wander(2.9, 0.05, 0.7, 1.15, 7)); const o = loopify(x, 0.4), r = rng(8); for (let i = 0; i < 150; i++) wrapAdd(o, modes(0.02, [[1100 + 2600 * r(), 0.35 * r(), 0.003]], i + 1), r() * 2.4); return o; },
  spray: () => { const x = filt(noise(2.6, 9), 'bp', wander(2.6, 0.09, 1300, 2300, 10), 0.6); add(x, filt(noise(2.6, 11), 'lp', 420), 0, 0.9); return loopify(filt(shape(x, wander(2.6, 0.04, 0.55, 1.2, 12)), 'lp', 5200), 0.3); },
  cobble: () => { const L = 1.92, o = F(L), r = rng(13), n = 30; for (let i = 0; i < n; i++) { const t = (i + (r() - 0.5) * 0.45) / n * L, a = 0.45 + r() * 0.55; wrapAdd(o, thud(64 + r() * 46, 0.03, 0.2, 1.8), t, a); wrapAdd(o, modes(0.1, [[250 + r() * 160, a * 0.4, 0.016], [610 + r() * 300, a * 0.2, 0.009], [1500 + r() * 800, a * 0.06, 0.005]], i + 1), t); } add(o, loopify(filt(noise(L + 0.3, 14), 'lp', 560), 0.3), 0, 0.4); return o; },
  deck: () => { const x = filt(noise(2.9, 15), 'bp', 176, 5); add(x, filt(noise(2.9, 16), 'bp', 264, 7), 0, 0.8); add(x, filt(noise(2.9, 17), 'bp', 417, 7), 0, 0.5); add(x, filt(noise(2.9, 18), 'lp', 700), 0, 0.22); return loopify(x, 0.5); },
  grass: () => { const x = filt(filt(noise(2.7, 19), 'bp', 1700, 0.6), 'lp', 4300); shape(x, wander(2.7, 0.06, 0.35, 1.1, 20)); add(x, filt(noise(2.7, 21), 'lp', 150), 0, 1.2); const o = loopify(x, 0.3), r = rng(22); for (let i = 0; i < 12; i++) wrapAdd(o, thud(58 + r() * 30, 0.05, 0.25, 1.6), r() * 2.4, 0.5 * r() + 0.2); return o; },
  skid: () => loopify(squeal(2.8, 830, 23), 0.35),
  wind: () => loopify(filt(noise(4.2, 24), 'bp', wander(4.2, 0.3, 380, 820, 25), 0.8), 0.7),
  boost: () => { const o = loopify(shape(filt(noise(2.4, 26), 'bp', wander(2.4, 0.1, 1100, 1700, 27), 1.1), wander(2.4, 0.03, 0.7, 1.1, 28)), 0.4); const f = 146.5; add(o, filt(tone(2, f, [[1, 0.5], [1.5, 0.5], [2, 0.5], [3, 0.4], [4, 0.3], [6, 0.2], [8, 0.12], [12, 0.06]], t => 0.8 + 0.2 * Math.sin(t * TAU * 13), 5), 'lp', 2100), 0, 0.42); return o; },
  ...Object.fromEntries([[1, 7, 10, 17], [2, 5, 8, 19], [3, 6, 9, 14]].map(([n, a, b, c]) => ['rival' + n, () => { const L = 2, f = Math.round((78 + n * 7) * L) / L, o = tone(L, f, [[1, 0.35], [2, 0.3], [a, 0.55], [b, 0.4], [c, 0.18], [24, 0.05]], t => 0.88 + 0.12 * Math.sin(t * TAU * 6), n); add(o, loopify(filt(filt(noise(L + 0.4, 30 + n), 'bp', 700, 0.5), 'lp', 2600), 0.4), 0, 1); return o; }])),
};
const loopBank = new Map(), loopData = n => { let x = loopBank.get(n); if (!x) loopBank.set(n, x = level(LOOP[n](), -20, 0.98)); return x; };

/* ------------------------------------------------------------------ the cars' voices. Partials are orders of a slow shaft: tooth counts and magnet poles, so they never sit in a neat harmonic row */
// w: steady gear whine, l: extra orders under power, r: regeneration, d: the drive tone (order 2 is its root)
const CAR = {
  lyn: { w: { 7: 1, 10: 0.5, 17: 0.3, 24: 0.1 }, l: { 12: 0.8, 13: 0.7, 25: 0.3, 37: 0.1 }, r: { 9: 1, 14: 0.5, 23: 0.18 }, d: [1.05, 0.55, 0.3], f: [7, 104], root: [58, 1.85], cut: 1.25, q: 2.6, beat: 1.009, mix: [1, 1.15, 0.9] },
  klit: { w: { 5: 1, 8: 0.6, 13: 0.25, 21: 0.08 }, l: { 10: 0.8, 11: 0.35, 16: 0.35, 26: 0.1 }, r: { 6: 1, 11: 0.45, 17: 0.2 }, d: [1.3, 0.35, 0.5], f: [8, 100], root: [46, 1.6], cut: 0.9, q: 1.5, beat: 1.005, mix: [0.9, 0.9, 1.05] },
  fjord: { w: { 6: 1, 9: 0.65, 12: 0.35, 18: 0.18, 27: 0.06 }, l: { 15: 0.8, 18: 0.4, 24: 0.3, 36: 0.08 }, r: { 8: 1, 12: 0.55, 20: 0.18 }, d: [1.25, 0.8, 0.2], f: [7, 92], root: [44, 1.75], cut: 1, q: 1.8, beat: 1.004, mix: [1, 0.85, 1] },
  rav: { w: { 5: 0.8, 7: 0.7, 12: 0.4, 19: 0.14 }, l: { 9: 0.9, 14: 0.55, 23: 0.25, 31: 0.08 }, r: { 7: 1, 10: 0.6, 17: 0.2 }, d: [0.95, 0.45, 0.85], f: [7, 98], root: [49, 1.7], cut: 1.1, q: 2.2, beat: 1.012, mix: [0.8, 0.95, 1.2] },
  storm: { w: { 5: 1, 6: 0.6, 11: 0.4, 16: 0.2, 25: 0.07 }, l: { 13: 0.9, 15: 0.5, 28: 0.22 }, r: { 7: 1, 9: 0.6, 15: 0.22 }, d: [1.1, 0.65, 0.65], f: [7, 100], root: [41, 1.7], cut: 1.05, q: 2.4, beat: 1.007, mix: [0.9, 0.95, 1.15] },
};
// drive tone partials: root, fifth and octave stacks with a little growl on the odd orders
const driveWave = ([tilt, fifth, growl]) => { const a = {}; for (let k = 1; k <= 40; k++) { const h = Math.pow(k / 2, -tilt); a[k] = (k % 2 === 0 ? 1 : k % 3 === 0 ? fifth : growl * 0.4) * h * (k === 1 ? 0.5 : 1); } return a; };

/* ------------------------------------------------------------------ warm-up list, in the order the game needs it */
function warmList(band) {
  const l = [], f = n => l.push(() => fx(n)), lo = n => l.push(() => loopData(n));
  ['ui', 'uiSelect', 'uiBack', 'garage', 'count', 'go'].forEach(f); Object.keys(LOOP).forEach(lo); Object.keys(FX).forEach(f); if (band) for (const n in DR) l.push(() => drum(n)); return l;
}

/* ================================================================== public */
export function createAudio(opt = {}) {
  const offline = !!opt.context, rand = rng(opt.seed || 1967), safe = f => (...a) => { try { return f(...a); } catch (e) { if (opt.debug) console.error(e); } };
  let ctx = opt.context || null, G = null, muted = false, musicVol = 1, ready = offline, want = null, track = 'harbour', inten = 0.5, nLive = 0, song = null;
  const lastAt = {}, lastVar = {}, abuf = new Map();

  /* ---- the worker: calculates samples, then plays in the band */
  let wk = null, wkOk = false, wkInit = false, job = 0; const jobs = offline || opt.warm === false ? [] : warmList(false);
  const warm = () => { const t0 = performance.now(); try { while (job < jobs.length && performance.now() - t0 < 6) jobs[job++](); } catch (e) { if (opt.debug) console.error(e); } if (job < jobs.length) setTimeout(warm, 14); else ready = true; };
  const alone = () => { if (wk) { wk.terminate(); wk = null; } wkOk = false; if (!ready) setTimeout(warm, 30); if (song) { song.pending = 0; band().play(song.state, song.track, true); } };
  let own = null; const band = () => own || (own = new Band(ctx.sampleRate));
  if (!offline && opt.warm !== false && opt.worker !== false) {
    try {
      wk = new Worker(new URL(import.meta.url), { type: 'module', name: 'strom-audio' });
      wk.onmessage = e => { wkOk = true; const d = e.data; if (d[0] === 'fx') { if (!fxBank.has(d[1])) fxBank.set(d[1], d[2]); } else if (d[0] === 'loop') { if (!loopBank.has(d[1])) loopBank.set(d[1], d[2]); } else if (d[0] === 'ready') ready = true; else if (d[0] === 'm') safe(gotChunk)(d); };
      wk.onerror = e => { if (e.preventDefault) e.preventDefault(); alone(); }; setTimeout(() => { if (!wkOk) alone(); }, 5000);
    } catch (e) { wk = null; }
  }
  if (!wk && jobs.length) setTimeout(warm, 30);

  const now = () => ctx.currentTime, gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  const panner = (p, to) => { if (!ctx.createStereoPanner) return null; const n = ctx.createStereoPanner(); n.pan.value = clamp(p, -1, 1); n.connect(to); return n; };
  const bufferOf = x => { let b = abuf.get(x); if (!b) { b = ctx.createBuffer(1, x.length, SR); b.getChannelData(0).set(x); abuf.set(x, b); } return b; };
  function build() {
    const c = ctx; G = { side: [], base: 0 };
    // sum -> limiter -> rounded ceiling (never above -1 dBFS) -> speakers
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -8; lim.knee.value = 6; lim.ratio.value = 12; lim.attack.value = 0.003; lim.release.value = 0.18;
    const ws = c.createWaveShaper(), cv = new Float32Array(2049); for (let i = 0; i < 2049; i++) { const x = i / 1024 - 1, a = Math.abs(x); cv[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.19 * Math.tanh((a - 0.7) / 0.19)); } ws.curve = cv;
    const trim = gain(0.8, ws); lim.connect(trim); ws.connect(c.destination);
    G.master = gain(muted ? 0 : 1, lim); G.duck = gain(1, G.master); G.music = gain(0.6 * musicVol, G.duck); G.fx = gain(1, G.master); G.drive = gain(0.58, G.master);
    if (opt.small ?? globalThis.STROM_SMALL) { // phone speakers cannot play bass: let its overtones carry the line, the ear fills in the rest
      const lo = c.createBiquadFilter(), sh = c.createWaveShaper(), hp = c.createBiquadFilter(), lp = c.createBiquadFilter(), k = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; k[i] = Math.tanh(x * 7 + 0.5) - Math.tanh(0.5); } sh.curve = k; sh.oversample = '2x';
      lo.type = 'lowpass'; lo.frequency.value = 170; hp.type = 'highpass'; hp.frequency.value = 330; hp.Q.value = 0.8; lp.type = 'lowpass'; lp.frequency.value = 1500; G.music.connect(lo); lo.connect(sh); sh.connect(hp); hp.connect(lp); lp.connect(gain(0.30, G.duck));
      const pr = c.createBiquadFilter(); pr.type = 'highpass'; pr.frequency.value = 500; G.music.connect(pr); pr.connect(gain(0.45, G.duck));
    }
    // the street: hard early slaps from the house fronts, then a short dark tail
    const n = Math.round(c.sampleRate * 1.25), ir = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch), r = rng(500 + ch); let lp = 0; for (let i = 0; i < n; i++) { const t = i / c.sampleRate; lp += ((r() * 2 - 1) - lp) * (0.6 - 0.36 * t); d[i] = lp * Math.exp(-t / 0.24) * Math.min(1, t / 0.03) * 0.5; } for (let k = 0; k < 9; k++) { const p = Math.round((0.012 + 0.021 * k + 0.012 * r()) * c.sampleRate); for (let j = 0; j < 12; j++) d[p + j] += (k & 1 ? -1 : 1) * 0.16 * Math.exp(-k * 0.28) * (1 - j / 12); } }
    const rev = c.createConvolver(); rev.buffer = ir; rev.connect(G.master); G.tun = gain(0, rev); G.drive.connect(G.tun); G.fx.connect(gain(0.16, rev)); G.base = 11;
  }

  /* ---- music: chunks glued sample to sample */
  const LOOK = 0.7;   // the worker sends a beat at a time, the page itself works in single sixteenths
  function chunkFrom(b) { const k = b.render(inten); return ['m', 0, b.oL.slice(0, k), b.oR.slice(0, k)]; }
  function gotChunk(d) {
    const p = song; if (!p || d[1] !== p.id) return; if (p.pending) p.pending--; const n = d[2].length, sr = ctx.sampleRate; if (!n) return; p.len = n;
    if (d[4]) p.section = d[4];
    const min = Math.ceil((now() + (offline ? 0 : 0.03)) * sr); if (p.end < min) p.end = min;   // late: carry on from here, never skip notes
    const b = ctx.createBuffer(2, n, sr); b.getChannelData(0).set(d[2]); b.getChannelData(1).set(d[3]); const s = ctx.createBufferSource(); s.buffer = b; s.connect(p.bus); s.start(p.end / sr); p.end += n; nLive++; s.onended = () => { nLive--; s.disconnect(); };
  }
  function pump(until) {
    const p = song; if (!p) return; const sr = ctx.sampleRate; let guard = offline ? 1e9 : wk ? 3 : 2;
    while (guard-- > 0 && (p.end + p.pending * p.len) / sr < until) { p.pending++; if (wk) wk.postMessage({ q: 'need', id: p.id, inten }); else { const c = chunkFrom(band()); c[1] = p.id; c[4] = own.song ? own.song.form[own.sec] : ''; gotChunk(c); } }
  }
  let ids = 0;
  function switchTo(state, trk) {
    const s = songOf(state, trk);
    if (song && s && state === 'final' && song.track === trk && song.state === 'race') { song.state = state; song.key = s.key; if (wk) wk.postMessage({ q: 'play', state, track: trk, hard: false, id: song.id }); else band().play(state, trk, false); return; }   // the band turns the page on the next beat
    const t = now(); if (song) { const b = song.bus, f = state === 'off' ? 0.25 : state === 'finish' ? 0.05 : 0.14; b.gain.setValueAtTime(1, t); b.gain.setTargetAtTime(0, t, f); if (!offline) setTimeout(() => b.disconnect(), 1600); song = null; }
    if (!s) return;
    song = { id: ++ids, state, track: trk, key: s.key, bus: gain(1, G.music), end: Math.ceil((t + (offline ? 0 : 0.06)) * ctx.sampleRate), pending: 0, len: ctx.sampleRate * (wk ? 0.44 : 0.11), section: '' };
    if (wk) { if (!wkInit) { wkInit = true; wk.postMessage({ q: 'init', sr: ctx.sampleRate }); } wk.postMessage({ q: 'play', state, track: trk, hard: true, id: song.id }); } else band().play(state, trk, true);
    pump(t + LOOK);
  }
  const tick = safe(() => { if (G && !offline && ctx.state === 'running') pump(now() + LOOK); });

  /* ---- continuous sounds: the nodes exist only while they can be heard */
  const vs = {};
  function voice(key, make, g, rate, dest, pan) {
    let o = vs[key]; const t = now(), on = g >= 0.0025; if (!o) { if (!on) return; o = vs[key] = { s: null, g: null, p: null, v: 0, r: 0, pv: 0, quiet: 0, n: 0, par: null }; }
    if (on && !o.s && nLive + G.base > 55) return; if (on && !o.s) { o.p = pan === undefined ? null : panner(pan, dest); o.g = gain(0, o.p || dest); o.s = make(rate); o.par = o.s.frequency || o.s.playbackRate; o.par.value = o.r = rate; o.s.connect(o.g); if (o.s.loop) o.s.start(t, rand() * 1.5); else o.s.start(t); o.n = o.p ? 3 : 2; nLive += o.n; o.v = 0; o.pv = pan || 0; }
    if (!o.s) return;
    if (!on) { g = 0; if (!o.quiet) o.quiet = t; else if (t - o.quiet > 0.4) { o.s.stop(); o.s.disconnect(); o.g.disconnect(); if (o.p) o.p.disconnect(); nLive -= o.n; o.s = o.g = o.p = o.par = null; o.quiet = 0; return; } } else o.quiet = 0;
    if (Math.abs(g - o.v) > 0.001 + o.v * 0.01 || (g === 0 && o.v)) { o.g.gain.setTargetAtTime(g, t, 0.045); o.v = g; }
    if (Math.abs(rate - o.r) > o.r * 0.0008) { o.par.setTargetAtTime(rate, t, 0.04); o.r = rate; }
    if (o.p && Math.abs(pan - o.pv) > 0.01) { o.p.pan.setTargetAtTime(clamp(pan, -1, 1), t, 0.06); o.pv = pan; }
  }
  const makers = {}, loop = n => makers[n] || (makers[n] = () => { const s = ctx.createBufferSource(); s.buffer = bufferOf(loopData(n)); s.loop = true; return s; });
  const waves = new Map(); function wave(id, part) { const k = id + part; let w = waves.get(k); if (!w) { const a = part === 'd' ? driveWave(CAR[id].d) : CAR[id][part], re = new Float32Array(48), im = new Float32Array(48), r = rng(9); for (const h in a) { const ph = part === 'd' ? 0 : r() * TAU; re[h] = Math.sin(ph) * a[h]; im[h] = Math.cos(ph) * a[h]; } waves.set(k, w = ctx.createPeriodicWave(re, im, { disableNormalization: true })); } return w; }
  const osc = (id, part) => makers[id + part] || (makers[id + part] = () => { const s = ctx.createOscillator(); s.setPeriodicWave(wave(id, part)); return s; });
  const cars = ['lyn', 'fjord'], KEY = [0, 1].map(i => Object.fromEntries(['w', 'l', 'r', 'd', 'e', 'roll', 'wet', 'spray', 'cobble', 'deck', 'grass', 'skid', 'boost'].map(k => [k, k + i]))), RK = [0, 1, 2].map(i => 'rival' + (i + 1));
  const M = [0, 1].map(() => ({ out: null, filt: null, idle: 0, cut: 0, load: 0, slip: 0, boost: 0, road: 0, joint: 0 })), RV = [0, 1, 2].map(() => ({ d: null, dv: 0, was: 0 })), SF = { asphalt: 1, cobble: 1, bridge: 1, grass: 1 };
  function motor(i, two) { const m = M[i]; if (m.out) return m; m.pan = two ? panner(i ? 0.4 : -0.4, G.drive) : null; m.two = two; m.out = gain(1, m.pan || G.drive); m.filt = ctx.createBiquadFilter(); m.filt.type = 'lowpass'; m.filt.frequency.value = 200; m.filt.Q.value = CAR[cars[i]].q; m.filt.connect(m.out); m.cut = 200; m.n = m.pan ? 3 : 2; nLive += m.n; return m; }
  function motorOff(i) { const m = M[i]; if (!m.out) return; for (const k in KEY[i]) { const o = vs[KEY[i][k]]; if (o && o.s) { o.g.gain.cancelScheduledValues(now()); o.s.stop(); o.s.disconnect(); o.g.disconnect(); nLive -= o.n; o.s = o.g = o.p = o.par = null; o.quiet = 0; } } m.filt.disconnect(); m.out.disconnect(); if (m.pan) m.pan.disconnect(); nLive -= m.n; m.out = m.filt = m.pan = null; }
  const single = [null]; let acc = 1, tunnel = 0;
  function update(dt, st) {
    if (!G) return; tick(); dt = clamp(num(dt, 0.016), 0, 0.2); acc += dt; if (acc < 0.032 || muted) return; const e = Math.min(acc, 0.12), t = now(); acc = 0;
    if (!Array.isArray(st)) { single[0] = st || null; st = single; } const two = !!(st[0] && st[1]), share = two ? 0.72 : 1; let vMax = 0, tun = 0;
    for (let i = 0; i < 2; i++) {
      const s = st[i], m = M[i], K = KEY[i]; if (m.out && m.two !== two && s) motorOff(i);
      if (!s) { if (m.out) { m.idle += e; m.out.gain.setTargetAtTime(0, t, 0.08); if (m.idle > 0.7) motorOff(i); } continue; }
      motor(i, two); if (m.idle) m.idle = 0; m.out.gain.setTargetAtTime(share, t, 0.05);
      const C = CAR[cars[i]], v = clamp(Math.abs(num(s.speed)), 0, 95), rpm = clamp(num(s.rpm, v / 65), 0, 1.15), air = !!s.air, wet = clamp(num(s.wet), 0, 1), sf = SF[s.surface] ? s.surface : 'asphalt', out = m.out, k = Math.min(1, e * 11);
      m.load += (clamp(num(s.load), -1, 1) - m.load) * k; m.slip += (clamp(num(s.slip), 0, 1) - m.slip) * k; m.boost += (clamp(num(s.boost), 0, 1) - m.boost) * k; vMax = Math.max(vMax, v); tun = Math.max(tun, clamp(num(s.tunnel), 0, 1));
      const P = Math.max(0, m.load), N = Math.max(0, -m.load), bo = m.boost, spin = Math.min(1, rpm * 4), slipUp = 1 + 0.05 * m.slip * P + (air ? 0.06 * P : 0);
      // motor: the whine is the shaft, the drive tone follows it more slowly and opens with the pedal
      const f = (C.f[0] + C.f[1] * rpm) * slipUp * (1 + 0.03 * bo), fd = C.root[0] * Math.pow(2, C.root[1] * Math.pow(rpm, 0.72) + 0.1 * P + 0.14 * bo) * slipUp / 2, soft = 1 / (1 + rpm * 0.55), cid = cars[i];
      voice(K.w, osc(cid, 'w'), C.mix[0] * (0.014 + 0.062 * spin) * (0.6 + 0.5 * P + 0.1 * N) * soft, f, out); voice(K.l, osc(cid, 'l'), C.mix[1] * 0.085 * Math.pow(P, 1.3) * (0.25 + 0.75 * spin) * (1 + 0.35 * bo) * soft, f, out);
      voice(K.r, osc(cid, 'r'), 0.075 * Math.pow(N, 0.8) * spin * soft, f * 0.94, out); const dg = C.mix[2] * (0.015 + 0.062 * Math.pow(P, 0.8) + 0.009 * spin) * (1 + 0.25 * bo);
      voice(K.d, osc(cid, 'd'), dg, fd, m.filt); if (!two) voice(K.e, osc(cid, 'd'), dg * 0.45, fd * C.beat, m.filt);
      const cut = clamp(170 * C.cut * (1 + 7.5 * Math.pow(P, 1.15) + 0.8 * N) * (0.55 + 1.05 * rpm) * (1 + 0.6 * bo), 120, 3400); if (Math.abs(cut - m.cut) > m.cut * 0.01) { m.filt.frequency.setTargetAtTime(cut, t, 0.055); m.cut = cut; }
      voice(K.boost, loop('boost'), 0.55 * bo, 0.85 + 0.35 * rpm + 0.1 * bo, out);
      // tyres
      const g = air ? 0 : Math.min(1, v / 6) * (0.16 + 0.84 * Math.min(1, v / 55)), hard = sf === 'grass' ? 0 : 1, sl = m.slip * m.slip * Math.min(1, v / 7) * (air ? 0 : 1), dry = two ? (wet < 0.5 ? 1 : 0) : 1 - wet, wt = two ? 1 - dry : wet, one = !two || sf === 'asphalt' || sf === 'bridge';   // two players: one sound per job
      voice(K.roll, loop('roll'), !one || (two && wt) ? 0 : g * hard * (sf === 'cobble' ? 0.3 : 0.55) * (1 - 0.35 * wet), 0.62 + v * 0.0105, out); voice(K.wet, loop('wet'), !one || (two && sf === 'bridge') ? 0 : g * hard * wt * 0.42, 0.72 + v * 0.0055, out);
      voice(K.cobble, loop('cobble'), sf === 'cobble' ? g * 1.15 + (air ? 0 : 0.05 * Math.min(1, v / 3)) : 0, clamp(0.5 + v * 0.021, 0.5, 1.6), out); voice(K.deck, loop('deck'), sf === 'bridge' ? g * 0.55 : 0, 0.8 + v * 0.004, out); voice(K.grass, loop('grass'), sf === 'grass' ? g * 0.95 + (air ? 0 : 0.08 * Math.min(1, v / 4)) : 0, 0.7 + v * 0.009, out);
      voice(K.skid, loop('skid'), sl * hard * dry * (sf === 'cobble' ? 0.3 : 0.8), 0.84 + 0.2 * m.slip + v * 0.0016, out); voice(K.spray, loop('spray'), sl * (hard ? wt : 0.7) * 0.75, 0.8 + v * 0.005, out);
      // expansion joints: front axle, rear axle
      if (sf === 'bridge' && !air && v > 2) { m.joint += v * e; if (m.joint > 13.5) { m.joint %= 13.5; const g = share * clamp(0.35 + v / 90, 0, 0.85), pan = two ? (i ? 0.4 : -0.4) : 0; sfx('joint', { vol: g, pan }); sfx('joint', { vol: g * 0.8, pan, delay: Math.min(0.3, 2.8 / v), rate: 1.07, twin: 1 }); } } else m.joint = 12;
    }
    if (Math.abs(tun - tunnel) > 0.02) { tunnel = tun; G.tun.gain.setTargetAtTime(tun * 0.75, t, 0.12); }
    const w = clamp((vMax - 22) / 45, 0, 1); voice('wind', loop('wind'), vMax > 25 ? w * w * 0.5 + 0.05 * w : 0, 0.75 + vMax * 0.007, G.drive);
    // the others: nearest ones only, doppler from how fast the gap changes, and air when they go by
    const R0 = st[0] && st[0].rivals, R1 = two && st[1].rivals, lim = two ? 1 : 3;
    for (let j = 0; j < 3; j++) {
      const q = RV[j], r = j < lim ? (R0 && R0[j]) || (j === 0 && R1 && R1[0]) || null : null; if (!r || !Number.isFinite(r.dist)) { q.d = null; q.dv = 0; if (vs[RK[j]]) voice(RK[j], loop(RK[j]), 0, vs[RK[j]].r || 1, G.drive, vs[RK[j]].pv); continue; }
      const d = Math.abs(r.dist), pan = clamp(num(r.pan), -1, 1), sp = clamp(Math.abs(num(r.speed, 30)), 0, 95); if (q.d !== null) { const raw = (d - q.d) / e; if (Math.abs(raw) < 90) q.dv += (raw - q.dv) * Math.min(1, e * 8); else q.dv = 0; } q.d = d;
      const near = 1 / (1 + d * d / 90), dop = clamp(343 / (343 + q.dv * 1.6), 0.8, 1.25); voice(RK[j], loop(RK[j]), near < 0.012 ? 0 : 0.95 * near * share * Math.min(1, 0.15 + sp / 30), (0.42 + sp * 0.0135) * dop, G.drive, pan * 0.9);
      if (q.was < -2.5 && q.dv > 0 && d < 9) sfx('pass', { pan: pan * 0.9, vol: clamp((0.35 + Math.abs(q.was) / 22) * (1.1 - d / 12), 0.2, 1) * share }); q.was = q.dv < q.was || q.dv > 0 ? q.dv : q.was + (q.dv - q.was) * 0.4;
    }
  }

  /* ---- effects */
  function sfx(name, o) {
    if (!G || muted || !FX[name]) return; if (typeof o === 'number') o = { n: o }; o = o || {}; if (nLive + G.base > (DUCK[name] ? 55 : 51)) return; const t = now() + Math.max(0, num(o.delay)), last = lastAt[name]; if (!o.twin && last !== undefined && Math.abs(t - last) < (REPEAT[name] || 0.02)) return; lastAt[name] = t;
    const v = fx(name); let i = Math.floor(rand() * v.length); if (v.length > 1 && i === lastVar[name]) i = (i + 1) % v.length; lastVar[name] = i;
    let rate = 0.96 + rand() * 0.08; if (TUNED.has(name)) { const k = song ? song.key : 2; rate = semi((((k - 2) % 12) + 18) % 12 - 6); } if (o.rate) rate *= clamp(num(o.rate, 1), 0.25, 4); const vol = clamp(num(o.vol, 1), 0, 1.5), pan = num(o.pan);
    const s = ctx.createBufferSource(), g = gain(vol); s.buffer = bufferOf(v[i]); s.playbackRate.value = rate; s.connect(g); const p = pan ? panner(pan, G.fx) : null; if (p && (name === 'pass' || name === 'overtaken')) { p.pan.setValueAtTime(clamp(pan * 0.3, -1, 1), t); p.pan.linearRampToValueAtTime(clamp(pan, -1, 1), t + 0.5); } g.connect(p || G.fx); s.start(t);
    const k = p ? 3 : 2; nLive += k; s.onended = () => { nLive -= k; s.disconnect(); g.disconnect(); if (p) p.disconnect(); };
    if (DUCK[name] && vol > 0.6) { const q = G.duck.gain, d = v[i].length / SR / rate; q.cancelScheduledValues(t); q.setTargetAtTime(DUCK[name], t, 0.02); q.setTargetAtTime(1, t + Math.min(d * 0.55, 2.2), 0.3); }
  }
  const wake = () => { if (ctx && !offline && ctx.state !== 'running' && ctx.state !== 'closed') { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } };

  return {
    // call from a tap or key press: phones only allow sound after that
    start: safe(() => {
      if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; try { ctx = new C({ latencyHint: 'interactive' }); } catch (e) { ctx = new C(); } }
      if (!G) { build(); if (!offline) { const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(ctx.destination); s.start(0); setInterval(tick, 60); } }
      wake(); if (want && want !== 'off' && !song) switchTo(want, track);
    }),
    setMuted: safe(m => { muted = !!m; if (G) { const g = G.master.gain, t = now(); g.cancelScheduledValues(t); g.setTargetAtTime(muted ? 0 : 1, t, 0.03); } }),
    setMusic: safe(v => { musicVol = clamp(num(v, 1), 0, 1); if (G) G.music.gain.setTargetAtTime(0.6 * musicVol, now(), 0.05); }),
    setCar: safe((i, id) => { if (!CAR[id] || (i !== 0 && i !== 1) || cars[i] === id) return; motorOff(i); cars[i] = id; }),
    suspend: safe(() => { if (ctx && !offline && ctx.state === 'running') { const p = ctx.suspend(); if (p && p.catch) p.catch(() => {}); } }),
    resume: safe(wake), update: safe(update), sfx: safe(sfx),
    music: safe((state, o) => {
      if (o && o.intensity !== undefined) inten = clamp(num(o.intensity, 0.5), 0, 1); const trk = o && RACE[o.track] ? o.track : track; if (!['menu', 'race', 'final', 'finish'].includes(state)) state = 'off';
      if (state === want && (trk === track || state === 'menu' || state === 'off')) { track = trk; return; } want = state; track = trk; if (G) switchTo(state, trk);
    }),
    // for tests: pump(time) fills an offline render
    pump: safe(pump), stats: () => ({ live: nLive + (G ? G.base : 0) + (song ? 1 : 0), music: song ? song.state : 'off', track, section: song ? song.section : '', intensity: inten, ready, worker: wkOk, samples: fxBank.size + loopBank.size, state: ctx ? ctx.state : 'none' }),
    get ctx() { return ctx; }, get muted() { return muted; },
  };
}

// The same file runs once more as a worker, so that neither the sounds nor the band ever cost the game a frame.
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope && self.name === 'strom-audio') {
  let b = null; const jobs = warmList(true), sent = new Set(); let j = 0;
  const flush = (m, tag) => { for (const [k, v] of m) if (!sent.has(tag + k)) { sent.add(tag + k); postMessage([tag, k, v]); } };
  const work = () => { try { jobs[j](); } catch (e) { /* the page tries again when it needs it */ } j++; flush(fxBank, 'fx'); flush(loopBank, 'loop'); if (j < jobs.length) setTimeout(work, 0); else postMessage(['ready']); };
  self.onmessage = e => {
    const d = e.data; if (d.q === 'init') b = new Band(d.sr); else if (d.q === 'play') b.play(d.state, d.track, d.hard);
    else if (d.q === 'need') { const p = []; let n = 0; for (let i = 0; i < 4; i++) { const k = b.render(d.inten); p.push([b.oL.slice(0, k), b.oR.slice(0, k)]); n += k; } const l = new Float32Array(n), r = new Float32Array(n); let o = 0; for (const [x, y] of p) { l.set(x, o); r.set(y, o); o += x.length; } postMessage(['m', d.id, l, r, b.song ? b.song.form[b.sec] : ''], [l.buffer, r.buffer]); }
  };
  postMessage(['hello']); setTimeout(work, 0);
}
export const SFX_NAMES = Object.keys(FX), TRACKS = Object.keys(RACE), MUSIC_STATES = ['menu', 'race', 'final', 'finish', 'off'], CARS = Object.keys(CAR);
export const _test = { Band, TUNE, SEC, CH, RACE, songOf, fx, loopData, loud, FX, LOOP, LOUD, SR };
