// STRØM: the band. A streaming synthesiser for the soundtrack. No files, no DOM: it runs in the audio worker,
// on the page as a fallback, and in node for the offline renders (test/music.mjs).
//   voices   Syn (band-limited saws and pulses with unison, stereo filter with envelope and tempo-locked LFO),
//            Fm (sine carrier with two modulators and feedback: sub, 808, neuro bass, keys, bells),
//            Hit (drum samples that are synthesised once per sample rate), Sweep (noise risers and falls)
//            Slice (a drum break that is played, squeezed and recorded once, then cut up by the score)
//   mixer    channel strips with high-pass, drive, then an insert (wobbling filter, vowels, phaser, chorus), sidechain from the kick, reverb and delay sends;
//            a drum bus with parallel compression
//   master   FDN reverb, ping-pong delay, sweeps, gaps and tape stops, mono below 120 Hz, three-band compressor, soft clip, look-ahead limiter
// The score itself lives in songs.js.
import { SONGS, INS, KIT, TITLES, TRACK_IDS, songFor } from './songs.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const hz = m => 440 * Math.pow(2, (m - 69) / 12);
export function rng(s) { s = (s * 2654435761) >>> 0 || 1; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const SIN = new Float32Array(4098); for (let i = 0; i < 4098; i++) SIN[i] = Math.sin(i / 4096 * TAU);
const BL = 64, tL = new Float32Array(BL), tR = new Float32Array(BL);
const CEIL = 0.8;   // -1.9 dBFS sample peak, leaves room for peaks between samples

/* ------------------------------------------------------------------ voices */
// attack, decay to sustain, release after the note length; "off" is a quick choke for stolen voices
function adsr(P, t, dur, off) {
  let l = t < P.a ? t / P.a : P.s + (1 - P.s) * Math.exp(-(t - P.a) / P.d);
  if (t > dur) l *= Math.exp(-(t - dur) / P.r);
  if (off >= 0 && t > off) l *= Math.exp(-(t - off) / 0.006);
  return l;
}

// subtractive voice. Saws are polyBLEP, the pulse is the difference of two saws, the filter is a zero-delay state variable
class Syn {
  constructor(B, ch, P, m, dur, vel, delay, from) {
    const sr = B.sr, U = P.uni || 1, sp = P.spread || 0, nrm = 1 / Math.sqrt(U);
    this.B = B; this.ch = ch; this.P = P; this.sr = sr; this.delay = delay; this.dur = dur; this.vel = vel; this.t = 0; this.off = -1; this.g = 0; this.U = U;
    this.f = hz(m) / sr; this.gl = from ? Math.log2(hz(from) / hz(m)) : 0;
    this.ph = new Float64Array(U); this.cy = new Float32Array(U); this.ra = new Float64Array(U); this.pl = new Float32Array(U); this.pr = new Float32Array(U);
    this.sd = new Uint8Array(U); this.ma = 1; this.mb = 0;
    for (let u = 0; u < U; u++) {
      const x = U > 1 ? u / (U - 1) * 2 - 1 : 0;
      this.ph[u] = P.phase === undefined ? B.rand() : (P.phase + u * 0.37) % 1;
      this.ra[u] = Math.pow(2, (x * (P.det || 0) + (U > 1 ? (B.rand() - 0.5) * 3 : 0)) / 1200);
      if (U > 1 && sp > 0) { const mid = x === 0; this.sd[u] = mid ? 2 : u & 1; this.pl[u] = this.pr[u] = nrm * (mid ? 1 : 1.414); }
      else { const a = (clamp(P.pan || 0, -1, 1) + 1) * Math.PI / 4; this.sd[u] = 2; this.pl[u] = Math.cos(a) * nrm * 1.414; this.pr[u] = Math.sin(a) * nrm * 1.414; }
    }
    if (U > 1 && sp > 0 && sp < 1) { this.ma = (1 + sp) / 2; this.mb = (1 - sp) / 2; const k = 1 / Math.sqrt(this.ma * this.ma + this.mb * this.mb); this.ma *= k; this.mb *= k; }
    this.st = sp > 0 || !!P.pan; this.a = 0; this.b = 0; this.c = 0; this.d = 0; this.sp = 0; this.lp = B.rand() * TAU;
    this.kt = Math.pow(2, (m - 60) / 12 * (P.kt === undefined ? 0.4 : P.kt)); this.seed = 1 + B.rand() * 1e9 | 0;
  }
  render(L, R, N) {
    const P = this.P, sr = this.sr, B = this.B; let i = this.delay; if (i >= N) { this.delay -= N; return true; } this.delay = 0;
    const st = this.st, k = 1 / (P.q || 0.7), U = this.U, pw = P.pw || 0, ft = P.ft || 0, nl = P.noise || 0, sub = P.sub || 0, dist = P.dist || 0;
    const fa = P.fa || 0.001, fd = P.fd || 0.2, fs = P.fs || 0;
    while (i < N) {
      const n = Math.min(BL, N - i), t = this.t, t2 = t + n / sr;
      let c = this.gl ? this.gl * Math.exp(-t / (P.port || 0.05)) : 0;
      if (P.vib) c += P.vib / 1200 * clamp((t - 0.16) / 0.25, 0, 1) * Math.sin(t * TAU * 5.3 + this.lp);
      if (P.drop) c += P.drop * Math.exp(-t / (P.dt || 0.02));
      const f = c ? this.f * Math.pow(2, c) : this.f;
      tL.fill(0, 0, n); if (st) tR.fill(0, 0, n);
      for (let u = 0; u < U; u++) {
        // unison voices sit hard left, hard right or in the middle: one sum per sample instead of two; the width is set afterwards
        const dt = f * this.ra[u], inv = 1 / dt, g = this.pl[u], sd = st ? this.sd[u] : 0, X = sd === 1 ? tR : tL; let p = this.ph[u];
        if (!pw) {
          // saw: a plain ramp, corrected on the two samples around each wrap (polyBLEP written as an event, not as a test per sample)
          let cy = this.cy[u];
          if (sd === 2) { const gr = this.pr[u]; for (let j = 0; j < n; j++) { let x = p + p - 1 + cy; cy = 0; p += dt; if (p >= 1) { p -= 1; const z = p * inv; x -= z * z; cy = (1 - z) * (1 - z); } tL[j] += x * g; tR[j] += x * gr; } }
          else for (let j = 0; j < n; j++) { let x = p + p - 1 + cy; cy = 0; p += dt; if (p >= 1) { p -= 1; const z = p * inv; x -= z * z; cy = (1 - z) * (1 - z); } X[j] += x * g; }
          this.cy[u] = cy;
        } else { const gr = sd === 2 ? this.pr[u] : 0; for (let j = 0; j < n; j++) {
          let x = 2 * p - 1; if (p < dt) { const z = p * inv; x -= z + z - z * z - 1; } else if (p > 1 - dt) { const z = (p - 1) * inv; x -= z * z + z + z + 1; }
          let q = p + pw; if (q >= 1) q -= 1; let y = 2 * q - 1; if (q < dt) { const z = q * inv; y -= z + z - z * z - 1; } else if (q > 1 - dt) { const z = (q - 1) * inv; y -= z * z + z + z + 1; } x = (x - y) * 0.75;
          X[j] += x * g; if (gr) tR[j] += x * gr;
          p += dt; if (p >= 1) p -= 1;
        } }
        this.ph[u] = p;
      }
      if (this.mb) { const ma = this.ma, mb = this.mb; for (let j = 0; j < n; j++) { const l = tL[j], r = tR[j]; tL[j] = ma * l + mb * r; tR[j] = ma * r + mb * l; } }
      if (nl) { let s = this.seed; for (let j = 0; j < n; j++) { s = Math.imul(s, 1664525) + 1013904223 | 0; const x = s * 4.656612e-10 * nl; tL[j] += x; if (st) tR[j] += x; } this.seed = s; }
      if (dist) { for (let j = 0; j < n; j++) tL[j] = Math.tanh(tL[j] * dist); if (st) for (let j = 0; j < n; j++) tR[j] = Math.tanh(tR[j] * dist); }
      const fe = t < fa ? t / fa : fs + (1 - fs) * Math.exp(-(t - fa) / fd);
      let oct = (P.env || 0) * fe * (0.6 + 0.4 * this.vel);
      if (P.lfo) oct += P.lfo * Math.sin(P.lb ? TAU * (B.beat0 + i / B.spb) * P.lb : t * TAU * (P.lr || 0.2) + this.lp);
      const cut = clamp(P.cut * this.ch.cut * this.kt * Math.pow(2, oct), 30, sr * 0.45);
      const g = Math.tan(Math.PI * cut / sr), a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2, g2 = adsr(P, t2, this.dur, this.off) * this.vel, dg = (g2 - this.g) / n;
      const sf = f * 0.5; let gg = this.g, a = this.a, b = this.b, sp = this.sp;
      for (let j = 0; j < n; j++) {
        const v3 = tL[j] - b, v1 = a1 * a + a2 * v3, v2 = b + a2 * a + a3 * v3; a = 2 * v1 - a; b = 2 * v2 - b;
        let y = ft === 0 ? v2 : ft === 1 ? v1 * k : tL[j] - k * v1 - v2;
        if (sub) { y += SIN[(sp * 4096) | 0] * sub; sp += sf; if (sp >= 1) sp -= 1; }
        y *= gg; L[i + j] += y; if (!st) R[i + j] += y; gg += dg;
      }
      this.a = a; this.b = b; this.sp = sp;
      if (st) {
        a = this.c; b = this.d; gg = this.g; sp = this.sp2 || 0;
        for (let j = 0; j < n; j++) {
          const v3 = tR[j] - b, v1 = a1 * a + a2 * v3, v2 = b + a2 * a + a3 * v3; a = 2 * v1 - a; b = 2 * v2 - b;
          let y = ft === 0 ? v2 : ft === 1 ? v1 * k : tR[j] - k * v1 - v2;
          if (sub) { y += SIN[(sp * 4096) | 0] * sub; sp += sf; if (sp >= 1) sp -= 1; }
          R[i + j] += y * gg; gg += dg;
        }
        this.c = a; this.d = b; this.sp2 = sp;
      }
      this.g = g2; this.t = t2; i += n;
      if (g2 < 6e-4 && t2 > P.a) return false;
    }
    return true;
  }
}

// FM voice: a sine carrier, up to two modulators [ratio, index, indexDecay, indexSustain], feedback on the first one
class Fm {
  constructor(B, ch, P, m, dur, vel, delay, from) {
    this.B = B; this.ch = ch; this.P = P; this.sr = B.sr; this.delay = delay; this.dur = dur; this.vel = vel; this.t = 0; this.off = -1; this.g = 0;
    this.f = hz(m) / B.sr * Math.pow(2, (B.rand() - 0.5) * (P.det || 0) / 1200); this.gl = from ? Math.log2(hz(from) / hz(m)) : 0;
    this.pc = 0; this.q1 = 0; this.q2 = 0; this.fb = 0; this.i1 = 0; this.i2 = 0; this.lp = B.rand() * TAU;
    const pan = clamp((P.pan || 0) + (B.rand() - 0.5) * (P.spread || 0), -1, 1), a = (pan + 1) * Math.PI / 4; this.pl = Math.cos(a) * 1.414; this.pr = Math.sin(a) * 1.414;
    this.soft = clamp(Math.pow(2, (60 - m) / 24), 0.4, 1.6);   // high notes ring shorter and are less bright
  }
  render(L, R, N) {
    const P = this.P, sr = this.sr; let i = this.delay; if (i >= N) { this.delay -= N; return true; } this.delay = 0;
    const M = P.m, m1 = M && M[0], m2 = M && M[1], fbk = P.fb || 0, dist = P.dist || 0, dn = dist ? 1 / Math.tanh(dist) : 1, bright = Math.min(1.5, Math.sqrt(this.ch.cut)) * (0.55 + 0.45 * this.vel);
    while (i < N) {
      const n = Math.min(BL, N - i), t = this.t, t2 = t + n / sr;
      let c = this.gl ? this.gl * Math.exp(-t / (P.port || 0.05)) : 0;
      if (P.vib) c += P.vib / 1200 * clamp((t - 0.2) / 0.3, 0, 1) * Math.sin(t * TAU * 5 + this.lp);
      if (P.drop) c += P.drop * Math.exp(-t / (P.dt || 0.02));
      const f = c ? this.f * Math.pow(2, c) : this.f;
      const x1 = m1 ? (m1[1] * Math.exp(-t2 / (m1[2] * this.soft)) + (m1[3] || 0)) * bright / TAU : 0, x2 = m2 ? (m2[1] * Math.exp(-t2 / (m2[2] * this.soft)) + (m2[3] || 0)) * bright / TAU : 0;
      const d1 = (x1 - this.i1) / n, d2 = (x2 - this.i2) / n, f1 = m1 ? f * m1[0] : 0, f2 = m2 ? f * m2[0] : 0;
      const g2 = adsr(P, t2, this.dur, this.off) * this.vel, dg = (g2 - this.g) / n;
      let gg = this.g, pc = this.pc, q1 = this.q1, q2 = this.q2, fb = this.fb, i1 = this.i1, i2 = this.i2; const pl = this.pl, pr = this.pr;
      for (let j = 0; j < n; j++) {
        let x = pc;
        if (m1) { let z = q1 + fb * fbk + 2; z -= z | 0; fb = SIN[(z * 4096) | 0]; x += fb * i1; q1 += f1; if (q1 >= 1) q1 -= 1; i1 += d1; }
        if (m2) { x += SIN[(q2 * 4096) | 0] * i2; q2 += f2; if (q2 >= 1) q2 -= 1; i2 += d2; }
        x += 8; x -= x | 0; const u = x * 4096, k = u | 0; let y = SIN[k] + (SIN[k + 1] - SIN[k]) * (u - k);
        if (dist) y = Math.tanh(y * dist) * dn;
        y *= gg; L[i + j] += y * pl; R[i + j] += y * pr; gg += dg; pc += f; if (pc >= 1) pc -= 1;
      }
      this.pc = pc; this.q1 = q1; this.q2 = q2; this.fb = fb; this.i1 = x1; this.i2 = x2; this.g = g2; this.t = t2; i += n;
      if (g2 < 6e-4 && t2 > P.a) return false;
    }
    return true;
  }
}

// a drum sample, or a slice of a recorded break: data is one channel or { l, r }
class Hit {
  constructor(data, rate, gain, pan, delay, grp, from = 0, len = 1e9) {
    const a = (pan + 1) * Math.PI / 4; this.x = data.l || data; this.y = data.r || this.x; this.p = from; this.end = Math.min(this.x.length - 1, from + len); this.rate = rate; this.gl = Math.cos(a) * 1.414 * gain; this.gr = Math.sin(a) * 1.414 * gain; this.delay = delay; this.grp = grp; this.off = -1;
    this.fade = from ? 0 : 1; this.up = from ? 1 / 60 : 0;   // a slice fades in and out within a millisecond or two, so that no cut clicks
  }
  render(L, R, N) {
    let i = this.delay; if (i >= N) { this.delay -= N; return true; } this.delay = 0;
    const x = this.x, y = this.y, n = this.end, r = this.rate, gl = this.gl, gr = this.gr; let p = this.p, fd = this.fade, up = this.up; const df = this.off >= 0 ? 1 / 200 : 0, edge = n - 90 * r;
    for (; i < N && p < n; i++, p += r) {
      if (up) { fd += up; if (fd >= 1) { fd = 1; up = 0; } } if (df) { fd -= df; if (fd <= 0) { this.p = n; return false; } }
      const k = p | 0, q = p - k, e = p > edge ? fd * (n - p) / (n - edge) : fd; L[i] += (x[k] + (x[k + 1] - x[k]) * q) * e * gl; R[i] += (y[k] + (y[k + 1] - y[k]) * q) * e * gr;
    }
    this.p = p; this.fade = fd; this.up = up; return p < n;
  }
}

// noise through a moving band-pass: risers before a drop, falls after it
class Sweep {
  constructor(B, sec, up, gain) { this.sr = B.sr; this.n = Math.round(sec * B.sr); this.i = 0; this.up = up; this.gain = gain; this.s1 = 1 + B.rand() * 1e9 | 0; this.s2 = 1 + B.rand() * 1e9 | 0; this.z = [0, 0, 0, 0]; this.delay = 0; this.off = -1; }
  render(L, R, N) {
    const z = this.z, sr = this.sr; let s1 = this.s1, s2 = this.s2, j = 0;
    while (j < N && this.i < this.n) {
      const n = Math.min(BL, N - j, this.n - this.i), u = this.i / this.n, w = this.up ? u : 1 - u, f = 260 * Math.pow(38, w * w), g = Math.tan(Math.PI * f / sr), k = 0.55, a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2;
      const amp = this.gain * (this.up ? 0.12 + 0.88 * u * u : (1 - u) * (1 - u)) * Math.min(1, this.i / 400, (this.n - this.i) / 400);
      for (let q = 0; q < n; q++) {
        s1 = Math.imul(s1, 1664525) + 1013904223 | 0; let v3 = s1 * 4.656612e-10 - z[1], v1 = a1 * z[0] + a2 * v3, v2 = z[1] + a2 * z[0] + a3 * v3; z[0] = 2 * v1 - z[0]; z[1] = 2 * v2 - z[1]; L[j + q] += v1 * amp;
        s2 = Math.imul(s2, 1664525) + 1013904223 | 0; v3 = s2 * 4.656612e-10 - z[3]; v1 = a1 * z[2] + a2 * v3; v2 = z[3] + a2 * z[2] + a3 * v3; z[2] = 2 * v1 - z[2]; z[3] = 2 * v2 - z[3]; R[j + q] += v1 * amp;
      }
      j += n; this.i += n;
    }
    this.s1 = s1; this.s2 = s2; return this.i < this.n;
  }
}
const VOICE = { syn: Syn, fm: Fm };
// every instrument gets the same fields in the same order: the render loops then read them without lookups
const FIELDS = ['v', 'a', 'd', 's', 'r', 'vol', 'uni', 'det', 'spread', 'pan', 'phase', 'pw', 'sub', 'noise', 'dist', 'cut', 'q', 'ft', 'env', 'fa', 'fd', 'fs', 'kt', 'lfo', 'lb', 'lr', 'vib', 'drop', 'dt', 'port', 'm', 'fb', 'mono', 'center', 'gate', 'poly', 'hp', 'drive', 'sc', 'rev', 'dly', 'lift', 'iv', 'grp', 'post'];
function shapeOf(P) { const o = {}; for (const k of FIELDS) o[k] = P[k]; return o; }

/* ------------------------------------------------------------------ drums: synthesised once per sample rate */
function svf(x, sr, type, f, q = 0.7) {
  const g = Math.tan(Math.PI * Math.min(f, sr * 0.45) / sr), k = 1 / q, a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2; let a = 0, b = 0;
  for (let i = 0; i < x.length; i++) { const v0 = x[i], v3 = v0 - b, v1 = a1 * a + a2 * v3, v2 = b + a2 * a + a3 * v3; a = 2 * v1 - a; b = 2 * v2 - b; x[i] = type === 'lp' ? v2 : type === 'bp' ? v1 * k : v0 - k * v1 - v2; }
  return x;
}
function drumKit(sr) {
  const N = sec => new Float32Array(Math.round(sec * sr));
  const noise = (sec, seed) => { const o = N(sec), r = rng(seed); for (let i = 0; i < o.length; i++) o[i] = r() * 2 - 1; return o; };
  const env = (x, f) => { for (let i = 0; i < x.length; i++) x[i] *= f(i / sr); return x; };
  const mix = (d, s, g = 1, at = 0) => { const o = Math.round(at * sr); for (let i = 0; i < s.length && i + o < d.length; i++) d[i + o] += s[i] * g; return d; };
  const drive = (x, k) => { const n = 1 / Math.tanh(k); for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * k) * n; return x; };
  const tail = (x, sec = 0.012) => { const n = Math.min(x.length, Math.round(sec * sr)); for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n; return x; };
  const norm = (x, p = 1) => { let m = 1e-9; for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i])); for (let i = 0; i < x.length; i++) x[i] *= p / m; return x; };
  // a sine whose pitch falls from f0 to f1, with a much faster knock on top
  const sweep = (sec, f0, f1, ts, dec, hold = 0.015, knock = 0) => { const o = N(sec); let p = 0; for (let i = 0; i < o.length; i++) { const t = i / sr; p += (f1 + (f0 - f1) * Math.exp(-t / ts) + knock * Math.exp(-t / 0.003)) / sr; o[i] = Math.sin(TAU * p) * (t < hold ? 1 : Math.exp(-(t - hold) / dec)); } return o; };
  // clean metal: many sine partials between lo and hi, each with its own decay (no aliasing, unlike square banks)
  const metal = (sec, n, lo, hi, dec, seed) => { const o = N(sec), r = rng(seed); for (let k = 0; k < n; k++) { const f = lo * Math.pow(hi / lo, (k + r() * 0.8) / n), a = 0.4 + 0.6 * r(), d = dec * (0.5 + r()) * Math.sqrt(lo / f * 2.2), w = TAU * f / sr, ph = r() * TAU, e = Math.exp(-1 / (d * sr)); let g = a; const m = Math.min(o.length, Math.round(d * sr * 9)); for (let i = 0; i < m; i++) { o[i] += Math.sin(ph + w * i) * g; g *= e; } } return o; };
  const click = (g, f = 3000) => env(svf(noise(0.012, 7), sr, 'hp', f), t => g * Math.exp(-t / 0.0016));
  // kick: a fast knock, the fall of the pitch, a sub tail that is let through clean, the attack of a beater, saturation
  const kick = (f0, f1, ts, dec, cl, dr, sec, knock = 500, tail2 = 0) => {
    const o = sweep(sec, f0, f1, ts, dec, 0.022, knock); drive(o, dr); if (tail2) { const u = sweep(sec, f1 * 1.5, f1, 0.02, dec * 1.7, 0.03); mix(o, u, tail2); }
    const tk = env(svf(svf(noise(0.03, 7), sr, 'bp', 3600, 0.7), sr, 'hp', 1500), t => Math.exp(-t / 0.0028)); mix(o, tk, cl * 1.6); mix(o, sweep(0.02, 2600, 1100, 0.004, 0.003, 0.0005), cl * 0.5);
    const th = svf(o.slice(), sr, 'bp', 320, 0.9); mix(o, th, -0.35);   // the box between the knock and the weight is scooped out
    drive(o, 1.25); svf(o, sr, 'lp', 12000); return tail(norm(o), 0.02);
  };
  // the room around a snare: a dozen dense early slaps that are cut short, as with a gate
  const gate = (x, sec, g, seed, dark) => { const r = rng(seed), w = N(x.length / sr); for (let i = 0; i < 22; i++) { const t = 0.006 + sec * r(); mix(w, x, (r() < 0.5 ? -1 : 1) * 0.26, t); } svf(w, sr, 'lp', dark); svf(w, sr, 'hp', 260); env(w, t => t < sec ? 1 : Math.exp(-(t - sec) / 0.02)); return mix(x.slice(), w, g); };
  // snare: two drum tones that drop, the crack of the stick, wires, a few claps underneath, a gated room, saturation
  const snare = (tone, body, nd, bright, dr, sec, room = 0.6) => {
    const o = N(sec); mix(o, sweep(sec, tone * 1.9, tone, 0.011, body, 0.004, 120), 1); mix(o, sweep(sec, tone * 2.6, tone * 1.78, 0.009, body * 0.5, 0.002), 0.45);
    const wires = env(svf(svf(noise(sec, 11), sr, 'hp', 1500), sr, 'lp', bright, 0.8), t => 0.5 * Math.exp(-t / nd) + 0.7 * Math.exp(-t / (nd * 0.18))); mix(o, wires, 1.05);
    mix(o, env(svf(noise(0.06, 12), sr, 'bp', 3100, 0.6), t => Math.exp(-t / 0.007)), 1.5); for (const at of [0.006, 0.013]) mix(o, env(svf(noise(0.05, 13 + at * 1e3), sr, 'bp', 1700, 1), t => Math.exp(-t / 0.006)), 0.45, at);
    drive(o, dr); return tail(norm(drive(svf(gate(o, 0.09, room, 14, 7500), sr, 'lp', 14000), 1.3)), 0.02);
  };
  const clap = (sec, dec) => { const o = N(sec); for (const [at, g] of [[0, 0.75], [0.0085, 0.7], [0.0175, 0.85], [0.028, 1]]) { const last = at === 0.028; mix(o, env(svf(noise(0.4, 20 + at * 1000), sr, 'bp', 1250, 0.85), t => Math.exp(-t / (last ? dec : 0.005))), g, at); mix(o, env(svf(noise(0.4, 60 + at * 1000), sr, 'bp', 3400, 0.8), t => Math.exp(-t / (last ? dec * 0.55 : 0.003))), g * 0.6, at); } svf(o, sr, 'hp', 560); return tail(norm(drive(gate(drive(o, 1.8), 0.1, 0.5, 15, 6000), 1.4)), 0.03); };
  const hat = (sec, dec, seed) => { const o = metal(sec, 34, 4200, 15500, dec, seed); const nz = env(svf(noise(sec, seed + 1), sr, 'hp', 7500), t => Math.exp(-t / (dec * 0.8))); mix(o, nz, 4.5); svf(o, sr, 'hp', 6200, 0.9); for (let i = 0; i < 24 && i < o.length; i++) o[i] *= i / 24; return tail(norm(o), 0.01); };
  const K = {};
  // kicks: drum and bass (short, knocky), house (round, long), half-time (deep thump), breaks (dry)
  K.kD = () => kick(230, 53, 0.026, 0.105, 0.55, 3.2, 0.34, 900);
  K.kH = () => kick(210, 50, 0.032, 0.13, 0.6, 3, 0.38, 900, 0.1);
  K.kT = () => kick(190, 43, 0.045, 0.22, 0.45, 3, 0.6, 700, 0.3);
  K.kB = () => kick(200, 60, 0.026, 0.11, 0.7, 3.4, 0.34, 800);
  K.kS = () => kick(150, 50, 0.05, 0.16, 0.1, 1.4, 0.42, 150);                       // soft, for night and results
  // snares: drum and bass crack, big half-time snare with a clap in it, loose break snare, ghost
  K.sD = () => snare(196, 0.07, 0.1, 12000, 2, 0.4);
  K.sH = () => { const o = N(0.7); mix(o, snare(172, 0.11, 0.17, 10500, 1.8, 0.7, 0.9), 1); mix(o, clap(0.5, 0.13), 0.65, 0.002); return tail(norm(o), 0.03); };
  K.sB = () => snare(224, 0.055, 0.12, 9000, 2.6, 0.4, 0.8);
  K.gh = () => svf(snare(215, 0.04, 0.05, 6000, 1.2, 0.2, 0.3), sr, 'lp', 5200);
  K.cl = () => clap(0.5, 0.11);
  K.rim = () => { const o = N(0.12); mix(o, sweep(0.12, 1750, 1750, 1, 0.012, 0.001), 0.8); mix(o, sweep(0.12, 820, 820, 1, 0.02, 0.001), 0.6); mix(o, click(0.8, 1500)); return tail(norm(o), 0.01); };
  K.hc = () => hat(0.12, 0.022, 31);
  K.hc2 = () => hat(0.1, 0.014, 37);
  K.ho = () => hat(0.5, 0.16, 41);
  K.sh = () => { const o = svf(svf(noise(0.14, 51), sr, 'hp', 5200), sr, 'lp', 11500); env(o, t => Math.min(1, t / 0.012) * Math.exp(-Math.max(0, t - 0.012) / 0.03)); return tail(norm(o), 0.01); };
  K.rd = () => { const o = metal(1.5, 44, 2900, 14000, 0.26, 61); mix(o, env(svf(noise(1.5, 63), sr, 'hp', 5000), t => Math.exp(-t / 0.3)), 1.2); mix(o, env(svf(noise(0.05, 62), sr, 'hp', 6000), t => Math.exp(-t / 0.005)), 2.5); svf(o, sr, 'hp', 3200); return tail(norm(o), 0.2); };
  K.cr = () => { const o = metal(2.6, 60, 2300, 15000, 0.5, 71); mix(o, env(svf(noise(2.6, 72), sr, 'hp', 3600), t => Math.exp(-t / 0.7)), 9); svf(o, sr, 'hp', 2400); for (let i = 0; i < 40; i++) o[i] *= i / 40; return tail(norm(o), 0.5); };
  K.tH = () => tail(norm(drive(mix(sweep(0.4, 290, 185, 0.03, 0.13, 0.005, 200), click(0.3, 1500)), 1.5)), 0.03);
  K.tM = () => tail(norm(drive(mix(sweep(0.5, 215, 132, 0.035, 0.16, 0.005, 200), click(0.3, 1500)), 1.5)), 0.03);
  K.tL = () => tail(norm(drive(mix(sweep(0.6, 160, 92, 0.04, 0.2, 0.005, 200), click(0.3, 1500)), 1.5)), 0.03);
  K.cb = () => { const o = N(0.25); for (const f of [562, 845]) { const w = sweep(0.25, f, f, 1, 0.045, 0.002); mix(o, w, 0.6); } return tail(norm(svf(drive(o, 2.2), sr, 'bp', 900, 0.8)), 0.02); };
  // the hit that marks a new part: a long low boom with a dark splash
  K.imp = () => { const o = sweep(2.4, 95, 36, 0.09, 0.6, 0.02, 200); drive(o, 1.6); mix(o, env(svf(noise(2.4, 81), sr, 'lp', 900), t => 0.8 * Math.exp(-t / 0.35))); return tail(norm(o), 0.4); };
  // the floor drops away: a sine that falls for two seconds
  K.dn = () => tail(norm(drive(sweep(2.2, 130, 29, 0.55, 0.9, 0.3), 1.8)), 0.4);
  // a finger snap and a short filtered burst, for the slow beats
  K.snp = () => { const o = N(0.2); mix(o, env(svf(noise(0.2, 91), sr, 'bp', 2300, 2.2), t => Math.exp(-t / 0.018)), 1); mix(o, env(svf(noise(0.2, 92), sr, 'bp', 1100, 3), t => Math.exp(-t / 0.03)), 0.7, 0.006); return tail(norm(drive(gate(o, 0.08, 0.5, 93, 6000), 1.6)), 0.02); };
  // reverse cymbal: one bar of air drawn in before a change
  K.rv = () => { const c = K.cr(), n = Math.round(1.3 * sr), o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = c[n - 1 - i] * Math.pow(i / n, 1.5); return tail(o, 0.004); };
  return K;
}
const kits = new Map();
export const DRUMS = ['kD', 'sD', 'gh', 'hc', 'hc2', 'ho', 'cr', 'imp', 'rv', 'kT', 'sH', 'kH', 'cl', 'kB', 'sB', 'kS', 'rim', 'sh', 'rd', 'tH', 'tM', 'tL', 'cb', 'dn', 'snp'];
export function drumOf(name, sr) { let k = kits.get(sr); if (!k) kits.set(sr, k = { make: drumKit(sr), got: new Map() }); let x = k.got.get(name); if (!x) k.got.set(name, x = k.make[name]()); return x; }

/* ------------------------------------------------------------------ breaks: two bars of a drummer, played once with the kit above, a loose hand and a small room, squeezed hard
   and kept as a recording. The score then cuts it into sixteenths. Every figure here is our own. [kick, snare, ghosts, hats, open hat], push: how late the off-beats come */
const BREAKS = {
  brA: { k: 'X.x.......x..x..X.x....x..x.....', s: '....X.......X.......X.......X..x', g: '.i.....o.i.o...i.i.....o.o.i..o.', h: 'x.o.x.o.x.o.x.o.x.o.x.o.x.o.x.o.', o: '..............x...............x.', push: 0.16, kit: ['kB', 'sB'], rate: 1 },
  brB: { k: 'X.....x...X.....X..x......x..x..', s: '....X..o.o..X..o....X..o.o..X.x.', g: '..i..o....i..o....i..o....i..o..', h: 'xoxoxoxoxoxoxoxoxoxoxoxoxoxoxoxo', o: '..x...............x.............', push: 0.1, kit: ['kD', 'sD'], rate: 1 },
  brC: { k: 'X..x..X...x..x..X..x..x..x..x...', s: '....X.......X...x...X.....x.X...', g: '.i...i.o.i.....o.....i.o...i...o', h: 'x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.', o: '......x...............x.........', push: 0.2, kit: ['kB', 'sB'], rate: 1.06 },
};
const breaks = new Map();
// which breaks the pieces use, at which speed: the worker records them ahead of time
export const breakList = () => { const l = new Set(); for (const k in SONGS) for (const q in SONGS[k].sec) for (const p of SONGS[k].sec[q].parts) if (p.k === 'L') l.add(p.i + ':' + SONGS[k].bpm); return [...l].map(x => x.split(':')); };
export function breakOf(name, sr, bpm) {
  const id = name + sr + ':' + bpm; let b = breaks.get(id); if (b) return b; const P = BREAKS[name], st = sr * 15 / bpm, n = Math.round(st * 32), T = Math.round(sr * 0.3), l = new Float32Array(n + T), r = new Float32Array(n + T), rnd = rng(77 + name.charCodeAt(2)), V = { X: 1, x: 0.72, o: 0.42, i: 0.22 };
  const put = (d, at, g, pan) => { const x = drumOf(d, sr), rate = P.rate * (0.985 + 0.03 * rnd()), gl = g * (1 - pan), gr = g * (1 + pan); for (let i = 0, p = 0; p < x.length - 1 && at + i < l.length; i++, p += rate) { if (at + i < 0) continue; const k = p | 0, v = x[k] + (x[k + 1] - x[k]) * (p - k); l[at + i] += v * gl; r[at + i] += v * gr; } };
  for (let i = 0; i < 32; i++) { const t = Math.max(0, Math.round((i + (i & 1 ? P.push : 0) + (rnd() - 0.5) * 0.05) * st)); for (const [row, d, g, pan] of [[P.k, P.kit[0], 0.85, 0], [P.s, P.kit[1], 0.75, 0.04], [P.g, 'gh', 0.7, -0.1], [P.h, 'hc', 0.3, 0.25], [P.o, 'ho', 0.3, 0.2]]) if (V[row[i]]) put(d, t, V[row[i]] * g * (0.9 + 0.2 * rnd()), pan); }
  // the room, different left and right
  const dl = l.slice(), dr = r.slice(); for (let k = 0; k < 14; k++) { const a = Math.round(sr * (0.004 + 0.05 * rnd())), c = Math.round(sr * (0.004 + 0.05 * rnd())), g = 0.13 * (rnd() < 0.5 ? -1 : 1); for (let i = Math.max(a, c); i < l.length; i++) { l[i] += dl[i - a] * g; r[i] += dr[i - c] * g; } }
  // an old compressor turned up too far, then tape
  let e = 0; const ka = 1 - Math.exp(-1 / (0.002 * sr)), kr = 1 - Math.exp(-1 / (0.07 * sr)); for (let i = 0; i < l.length; i++) { const m = Math.max(Math.abs(l[i]), Math.abs(r[i])); e += (m - e) * (m > e ? ka : kr); const g = 2.6 / (0.35 + e * 2.2); l[i] = Math.tanh(l[i] * g * 0.62); r[i] = Math.tanh(r[i] * g * 0.62); }
  for (let i = 0; i < T; i++) { const q = 1 - i / T; l[i] += l[n + i] * q; r[i] += r[n + i] * q; }   // what rings over the end belongs to the beginning
  let m = 1e-9; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(l[i]), Math.abs(r[i])); const L = new Float32Array(n + 1), R = new Float32Array(n + 1); for (let i = 0; i <= n; i++) { L[i] = l[i % n] / m; R[i] = r[i % n] / m; }
  if (breaks.size > 11) breaks.delete(breaks.keys().next().value); breaks.set(id, b = { l: L, r: R, st }); return b;
}

/* ------------------------------------------------------------------ harmony helpers: everything is written in scale degrees */
const SCALES = { minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], phrygian: [0, 1, 3, 5, 7, 8, 10], major: [0, 2, 4, 5, 7, 9, 11], lydian: [0, 2, 4, 6, 7, 9, 11], mixo: [0, 2, 4, 5, 7, 9, 10] };
const semiOf = (sc, d) => sc[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7);
// "5+7/3": the chord on degree 5 with its seventh, bass on degree 3. 7 seventh, 9 seventh and ninth, a added ninth, s fourth instead of third
function chordOf(str) {
  const m = /^(\d)(?:\+([79asp]))?(?:\/(\d))?$/.exec(str), d = +m[1], x = m[2], t = x === 's' ? [0, 3, 4] : x === 'p' ? [0, 4] : [0, 2, 4];
  if (x === '7' || x === '9') t.push(6); if (x === '9' || x === 'a') t.push(8);
  return { d, t, b: m[3] === undefined ? d : +m[3], name: str };
}
const VEL = { X: 1, x: 0.8, o: 0.56, i: 0.34 };
const flat = p => Array.isArray(p) ? p.join('') : p.replace(/\|/g, '');
const holdOf = (p, i) => { let n = 1; while (i + n < p.length && p[i + n] === '-') n++; return n; };
function melody(str) { const at = new Map(); let t = 0; for (const w of str.split(/[\s|]+/)) { if (!w) continue; const [n, d] = w.split(':'), len = d ? +d : 1; if (n !== '.') at.set(t, [+n, len]); t += len; } return { at, len: t }; }
function prep(song) {   // parse once
  if (song.ready) return song; song.ready = true; song.sc = SCALES[song.scale || 'minor'];
  for (const k in song.sec) { const s = song.sec[k]; s.name = k; s.ch = s.prog.map(chordOf); s.cr = s.cr || song.cr || 2; for (const p of s.parts) { if (p.k === 'M') p.mel = melody(p.m); else if (p.p) p.f = flat(p.p); } }
  return song;
}

// what each drum group gains between a lonely stretch (0) and a fight for the lead (1)
const GROUPS = ['kick', 'snare', 'hats', 'perc', 'fx'];

/* ------------------------------------------------------------------ the band */
export class Band {
  constructor(sr) {
    this.sr = sr; this.rand = rng(1801); this.song = null; this.next = null; this.ch = {}; this.it = 0.6; this.frac = 0; this.step = 0; this.bar = 0; this.si = 0; this.clock = 0; this.pos = 0; this.sc = []; this.since = 9;
    this.log = null; this.stem = null; this.pre = 0; this.beat0 = 0; this.spb = sr / 2; this.tr = 0;
    const M = this.M = Math.ceil(sr * 0.36) + 8; for (const k of ['oL', 'oR', 'cL', 'cR', 'rI', 'dI', 'duck']) this[k] = new Float32Array(M);
    // ping-pong delay
    this.dn = Math.ceil(sr * 1.2); this.dl = new Float32Array(this.dn); this.dr = new Float32Array(this.dn); this.dw = 0; this.dT = 1000; this.dz = [0, 0, 0, 0];
    // reverb: pre-delay, two all-pass diffusers, eight delay lines mixed by a Householder matrix, damped
    this.rl = Int32Array.from([0.0311, 0.0373, 0.0419, 0.0479, 0.0541, 0.0613, 0.0683, 0.0751], t => Math.round(t * sr) | 1); this.ro = new Int32Array(8); { let o = 0; for (let k = 0; k < 8; k++) { this.ro[k] = o; o += this.rl[k]; } this.rb = new Float32Array(o); } this.fi = new Int32Array(8); this.fs = new Float64Array(8); this.fg = new Float64Array(8);
    this.pd = new Float32Array(Math.round(sr * 0.022)); this.pi = 0; this.ap = [0.0047, 0.0113].map(t => ({ b: new Float32Array(Math.round(t * sr)), i: 0 })); this.rh = 0; this.rt = 0;
    // master state
    this.hp = [0, 0, 0, 0]; this.lo = [0, 0]; this.env = 0; this.cg = 1; this.cgT = 1; this.lb = [new Float32Array(BL), new Float32Array(BL)]; this.lq = [new Float32Array(BL), new Float32Array(BL)]; this.lo2 = [new Float32Array(BL), new Float32Array(BL)]; this.ln = 0; this.lg = 1; this.lpk = 0; this.pk1 = 0;
    this.T3 = [0.26, 0.2, 0.09]; this.G3 = [0.82, 1.08, 0.74]; this.trim = 1;
    this.air = [0, 0]; this.mb = new Float64Array(12); this.me = [0.05, 0.05, 0.05]; this.mg = [1, 1, 1];
    for (const k of ['bL', 'bR', 'fL', 'fR']) this[k] = new Float32Array(M); this.be = 0;   // drum bus, effects bus
    this.sw = new Float64Array(8); this.tn = Math.ceil(sr * 2); this.tl = new Float32Array(this.tn); this.tr2 = new Float32Array(this.tn); this.tw = 0; this.tp = -1;   // sweeps over the whole mix, gaps, the tape
  }
  // state: menu, race, final, finish, roam, chase. opt.countdown: seconds until the race starts, the drop lands there
  play(state, track, hard, opt) { const s = songFor(state, track); this.turn = opt && opt.bar ? 16 : 4; this.next = s ? { s: prep(SONGS[s.song]), o: s, cd: opt && opt.countdown, skip: opt && opt.skip } : null; this.hard = !!hard; if (!s) this.stop(); }
  stop() { this.song = null; this.next = null; this.wipe(); }
  wipe() { for (const k in this.ch) this.ch[k].vo.length = 0; this.dl.fill(0); this.dr.fill(0); this.rb.fill(0); this.fs.fill(0); this.pd.fill(0); for (const a of this.ap) a.b.fill(0); this.sc.length = 0; this.sw.fill(0); for (const k in this.ch) this.ch[k].gg = 1; this.tp = -1; }
  get key() { return this.song ? (this.song.key + this.tr + 120) % 12 : 2; }
  get section() { return this.song ? this.form[this.si] : ''; }
  chan(n) {
    let c = this.ch[n]; if (c) return c; const P0 = INS[n] || KIT.chan[n]; if (!P0) throw new Error('no instrument ' + n); const P = shapeOf(P0);
    return this.ch[n] = { n, P, cut: 1, gg: 1, last: 0, lastEnd: -9, vo: [], z: [0, 0, 0, 0], grp: P.grp || 'music', drum: n === 'snare' || n === 'hats' || n === 'perc' || n === 'brk', q: new Float64Array(16), w: 0, dl: P.post && P.post.cho ? [new Float32Array(2048), new Float32Array(2048)] : null };
  }
  note(inst, m, len, vel, delay, who) {
    const c = this.chan(inst), P = c.P, spb = this.sl / this.sr, now = this.clock + delay / this.sr; let from = 0;
    if (P.port) { if (now - c.lastEnd < 0.04 && c.last && c.last !== m) from = c.last; c.last = m; c.lastEnd = now + len * spb; }
    if (P.mono || c.vo.length > (P.poly || 10)) { const v = P.mono ? c.vo[c.vo.length - 1] : c.vo[0]; if (v && v.off < 0) v.off = v.t + (P.mono ? delay / this.sr : 0); }
    const dur = Math.max(0.03, len * spb * (P.gate || (P.port ? 1 : 0.9)));
    c.vo.push(new VOICE[P.v](this, c, P, m, dur, vel, delay, from));
    if (this.log) this.log.push([+(now).toFixed(4), inst, m, +(len * spb).toFixed(3), who, this.bar, this.step, this.section, this.chord.name, this.key]);
  }
  // a sixteenth (or more) of a recorded break
  slice(name, at, len, vel, delay) { const b = breakOf(name, this.sr, this.song.bpm), c = this.chan('brk'); for (const v of c.vo) if (v.off < 0) v.off = 0; c.vo.push(new Hit(b, b.st / (this.sr * 15 / this.song.bpm), 0.62 * vel, 0, delay, 'k', Math.round(at * b.st), Math.round(len * b.st) + 90)); }
  hit(d, vel, delay) {
    if (d === 'gk') { this.sc.push(this.pos + delay); return; }   // a kick nobody hears: only the pumping
    const M = KIT.mix[d], c = this.chan(M[0]);
    if (M[3]) for (const v of c.vo) if (v.grp === M[3] && v.off < 0 && v.delay <= delay) v.off = 0;   // a closed hat stops the open one
    c.vo.push(new Hit(drumOf(d, this.sr), (M[0] === 'kick' ? 1 : 0.985 + this.rand() * 0.03), M[1] * vel, M[2] || 0, delay, M[3]));
    if (M[0] === 'kick' && d !== 'imp') this.sc.push(this.pos + delay);
  }
  sweep(sec, up, gain) { this.chan('fx').vo.push(new Sweep(this, sec, up, gain)); }
  degMidi(base, d) { return base + semiOf(this.song.sc, d); }
  events() {
    const s = this.song, sec = s.sec[this.form[this.si]], st = this.step, bar = this.bar, at = bar * 16 + st, len = sec.bars * 16, I = this.it, sl = this.sl, r = this.rand;
    const chd = this.chord = sec.ch[Math.floor((bar + st / 16) / sec.cr) % sec.ch.length], key = s.key + this.tr, sc = s.sc;
    const swing = (st & 1) ? (s.swing || 0) * sl : 0, acc = st % 4 === 0 ? 1 : st % 2 === 0 ? 0.88 : 0.78;
    if (at === 0) { if (sec.crash) this.hit('cr', sec.crash, 0); if (sec.imp) this.hit('imp', sec.imp, 0); if (sec.dn) this.hit('dn', sec.dn, 0); if (sec.fall) this.sweep(sec.fall * 16 * sl / this.sr, false, 0.3); }
    if (sec.rise && at === len - sec.rise * 16) this.sweep(sec.rise * 16 * sl / this.sr, true, 0.3 + 0.12 * I);
    if (sec.rev && at === len - Math.round(1.3 * this.sr / sl)) this.hit('rv', sec.rev, 0);
    // the voicing: chord tones gathered into one octave above the register, so that chords move by small steps
    const reg = (s.reg || 55) + this.tr, V = chd.t.map(t => { const pc = key + semiOf(sc, chd.d + t); return reg + ((pc - reg) % 12 + 12) % 12; }).sort((a, b) => a - b);
    const bl = s.bl || 29, root = bl + ((key + semiOf(sc, chd.b) - bl) % 12 + 12) % 12, tonic = 60 + ((s.key + 5) % 12 + 12) % 12 - 5 + this.tr;
    for (const p of sec.parts) {
      const o = p.o; let v = p.v;
      if (o.per || o.on || o.off) { const b = bar % (o.per || sec.bars); if (o.on && !o.on.includes(b)) continue; if (o.off && o.off.includes(b)) continue; }
      if (o.min !== undefined) { const g = clamp((I - o.min) / 0.1 + 0.5, 0, 1); if (g <= 0) continue; v *= g; }
      const dl = Math.min(this.n - 1, Math.round(o.st ? 0 : swing));
      if (p.k === 'D') {
        const c = p.f[at % p.f.length]; if (c === '.') continue; const h = 0.9 + 0.2 * r();
        if (c === 'r' || c === 't' || c === 'q') { const k = c === 'r' ? 2 : c === 't' ? 3 : 4; for (let q = 0; q < k; q++) this.hit(p.i, v * (0.5 + 0.2 * q) * h, Math.round(q * sl / k)); }   // rolls inside one sixteenth
        else if (VEL[c]) this.hit(p.i, v * VEL[c] * h, Math.min(this.n - 1, dl + (c === 'X' || acc === 1 ? 0 : Math.round(r() * 0.004 * this.sr))));
      } else if (p.k === 'L') {   // the break: hex digits name the sixteenth it is cut from (of the first bar, in capitals of the second), - lets it run
        const i = at % p.f.length, c = p.f[i]; if (c === '.' || c === '-') continue; const w = c >= 'G' && c <= 'V' ? c.charCodeAt(0) - 55 : parseInt(c, 16); this.slice(p.i, w, holdOf(p.f, i), v, 0);
      } else if (p.k === 'R') {   // snare roll that gets denser and louder towards the end of the section
        const a = at - (len - p.bars * 16); if (a < 0) continue; const u = a / (p.bars * 16), g = u < 0.5 ? 4 : u < 0.75 ? 2 : 1; if (a % g === 0) this.hit(p.i, v * (0.3 + 0.7 * u), 0); if (u > 0.9) this.hit(p.i, v * 0.7 * u, Math.round(sl / 2));
      } else if (p.k === 'M') {
        const x = o.x || 1; if (at % x) continue; const e = p.mel.at.get((at / x) % p.mel.len); if (e) this.note(p.i, tonic + (o.oct || 0) + semiOf(sc, e[0] + (o.rel ? chd.d > 3 ? chd.d - 7 : chd.d : 0)), e[1] * x, v * (0.88 + 0.12 * acc), dl, 'M');
      } else {
        const i = at % p.f.length, c = p.f[i]; if (c === '.' || c === '-') continue; const h = holdOf(p.f, i);
        if (p.k === 'A') { const n = parseInt(c, 36); this.note(p.i, V[n % V.length] + 12 * Math.floor(n / V.length) + (o.oct || 0), h, v * acc, dl, 'A'); }
        else if (p.k === 'C') { const g = VEL[c] || 0.8; for (let q = 0; q < V.length; q++) this.note(p.i, V[q] + (o.oct || 0), h, v * g, dl, 'C'); if (o.top) this.note(p.i, V[0] + 12 + (o.oct || 0), h, v * g * 0.8, dl, 'C'); }
        else { const n = c >= 'a' ? 96 - c.charCodeAt(0) : +c; this.note(p.i, root + semiOf(sc, chd.b + n) - semiOf(sc, chd.b) + (o.oct || 0), h, v * (0.85 + 0.15 * acc), dl, 'B'); }
      }
    }
    // filters: written automation times how hard the race is
    const u = at / len; for (const k in this.ch) { const c = this.ch[k], a = sec.cut && sec.cut[k], w = (a ? a[0] * Math.pow(a[1] / a[0], u) : 1) * (1 + (c.P.iv || 0) * (I - 0.6)); c.cut += (w - c.cut) * 0.4; }
  }
  start(nx) {
    for (const k in this.ch) for (const v of this.ch[k].vo) if (v.off < 0) v.off = v.t === undefined ? 0 : v.t;
    if (this.hard) { this.wipe(); this.frac = 0; }
    const s = this.song = nx.s, o = nx.o; this.form = o.form || s.form; this.loop = o.loop === undefined ? s.loop || 0 : o.loop; this.tr = o.tr || 0; this.vol = s.vol || 1; this.trim = (s.trim || 1) * (o.vol || 1); this.floor = o.floor === undefined ? s.floor || 0 : o.floor; this.fix = o.fix === undefined ? s.fix : o.fix;
    this.step = this.bar = this.si = 0; this.pre = 0; this.next = null; this.hard = false; if (nx.skip && this.form.length > 1) this.si = 1;   // straight into the drop
    this.dT = Math.min(this.dn - 2, Math.round(this.sr * 60 / s.bpm * (s.dly || 0.75)));
    const rt = s.rev || 1.8; if (rt !== this.rt) { this.rt = rt; for (let k = 0; k < 8; k++) this.fg[k] = Math.pow(10, -3 * this.rl[k] / this.sr / rt); }
    // a countdown: the first section is entered late and stretched a little, so that its last sixteenth ends exactly on "go"
    if (nx.cd > 0.5 && o.pre) { const S = s.sec[this.form[0]], sl = 15 / s.bpm, K = clamp(Math.round(nx.cd / sl), 8, S.bars * 16); this.pre = K; this.preSl = nx.cd * this.sr / K; const at = S.bars * 16 - K; this.bar = at >> 4; this.step = at & 15; }
  }
  render(inten) {   // one sixteenth: fills oL/oR, returns the number of samples
    if (this.next && (!this.song || this.hard || this.step % this.turn === 0)) this.start(this.next);
    if (!this.song) return 0;
    const s = this.song, sr = this.sr, goal = Math.max(this.fix === undefined ? clamp(Number.isFinite(inten) ? inten : 0.6, 0, 1) : this.fix, this.floor); this.it += (goal - this.it) * 0.1;
    this.sl = this.pre > 0 ? this.preSl : sr * 15 / s.bpm; if (this.pre > 0) this.pre--;
    this.frac += this.sl; const n = this.n = Math.floor(this.frac); this.frac -= n; this.spb = this.sl * 4; this.beat0 = this.bar * 4 + this.step / 4;
    this.events();
    const { oL, oR, cL, cR, rI, dI, duck } = this; oL.fill(0, 0, n); oR.fill(0, 0, n); rI.fill(0, 0, n); dI.fill(0, 0, n); const { bL, bR, fL, fR } = this; bL.fill(0, 0, n); bR.fill(0, 0, n); fL.fill(0, 0, n); fR.fill(0, 0, n);
    const sect = s.sec[this.form[this.si]], left = sect.bars * 16 - (this.bar * 16 + this.step), quiet = sect.gap && left <= sect.gap; let holeM = quiet, holeD = quiet; if (sect.holes) for (const [b, from, to, who] of sect.holes) if (b === this.bar && this.step >= from && this.step < to) { if (who === 'd') holeD = true; else holeM = true; }   // moments when the band or the drummer holds its breath
    // sidechain: every kick pushes the music down for a moment
    { let q = this.since; const Q = this.sc, p0 = this.pos, rel = (s.scRel || 0.4) * this.spb / sr; let j = 0; for (let i = 0; i < n; i++) { while (j < Q.length && Q[j] <= p0 + i) { q = 0; j++; } duck[i] = q < 0.004 ? q / 0.004 : q < 0.03 ? 1 : q < rel ? (z => z * z * (3 - 2 * z))(1 - (q - 0.03) / (rel - 0.03)) : 0; q += 1 / sr; } Q.splice(0, j); this.since = q; }
    const race = this.fix === undefined;
    for (const k in this.ch) {
      const c = this.ch[k], P = c.P; if (!c.vo.length) { c.gg = 1; continue; } cL.fill(0, 0, n); cR.fill(0, 0, n);
      let w = 0; for (let i = 0; i < c.vo.length; i++) if (c.vo[i].render(cL, cR, n)) c.vo[w++] = c.vo[i]; c.vo.length = w;
      if (this.stem && !this.stem.includes(k)) continue;
      const lift = P.lift && race ? P.lift[0] + (P.lift[1] - P.lift[0]) * this.it : 1, vol = P.vol * lift, scA = P.sc || 0, rev = P.rev || 0, dly = P.dly || 0, dr = P.drive || 0, dn = dr ? 1 / Math.tanh(dr) : 1, hp = P.hp ? 1 - Math.exp(-TAU * P.hp / sr) : 0, mono = !!P.center; const z = c.z;
      if (mono) for (let i = 0; i < n; i++) cL[i] = cR[i] = (cL[i] + cR[i]) * 0.5;
      if (hp) { let [a, b, d, e] = z; for (let i = 0; i < n; i++) { let x = cL[i], y = cR[i]; a += (x - a) * hp; x -= a; b += (y - b) * hp; y -= b; d += (x - d) * hp; x -= d; e += (y - e) * hp; y -= e; cL[i] = x; cR[i] = y; } z[0] = a; z[1] = b; z[2] = d; z[3] = e; }
      if (dr) for (let i = 0; i < n; i++) { cL[i] = Math.tanh(cL[i] * dr) * dn; cR[i] = Math.tanh(cR[i] * dr) * dn; }
      if (P.post) this.insert(c, P.post, cL, cR, n);
      const A = k === 'fx' ? fL : c.drum ? bL : oL, B = k === 'fx' ? fR : c.drum ? bR : oR; let h = c.gg; const hush = k === 'fx' ? 1 : (c.drum || k === 'kick' ? holeD : holeM) ? 0 : 1, hs = k === 'fx' ? 0 : 1 / (0.004 * sr);
      for (let i = 0; i < n; i++) { if (hs && h !== hush) h = hush ? Math.min(1, h + hs) : Math.max(0, h - hs); const g = vol * (1 - scA * duck[i]) * h, x = cL[i] * g, y = cR[i] * g; A[i] += x; B[i] += y; if (rev || dly) { const m = (x + y) * 0.5; rI[i] += m * rev; dI[i] += m * dly; } }
      c.gg = h;
    }
    // drum bus: the drums as they are, plus the same drums squeezed flat underneath: loud between the hits, not louder on them
    { let e = this.be; const ka = 1 - Math.exp(-1 / (0.0015 * sr)), kr = 1 - Math.exp(-1 / (0.06 * sr)), am = (s.squash === undefined ? 0.5 : s.squash) * 0.34; for (let i = 0; i < n; i++) { const x = bL[i], y = bR[i], ax = Math.abs(x), ay = Math.abs(y), m = ax > ay ? ax : ay; e += (m - e) * (m > e ? ka : kr); const g = 3.2 / (0.16 + e * 3.2) * am; oL[i] += x + Math.tanh(x * g); oR[i] += y + Math.tanh(y * g); } this.be = e < 1e-9 ? 0 : e; }
    // delay: dotted eighths bouncing left and right, band-limited in the loop
    { const { dl, dr, dn, dT, dz } = this; let w = this.dw, [a, b, c, d] = dz; const kl = 1 - Math.exp(-TAU * 4200 / sr), kh = 1 - Math.exp(-TAU * 320 / sr), fb = s.dfb || 0.42; for (let i = 0; i < n; i++) { let q = w - dT; if (q < 0) q += dn; let x = dl[q], y = dr[q]; a += (x - a) * kl; c += (a - c) * kh; x = a - c; b += (y - b) * kl; d += (b - d) * kh; y = b - d; dl[w] = dI[i] + y * fb; dr[w] = x; if (++w === dn) w = 0; const g = 1 - 0.4 * duck[i]; oL[i] += x * g; oR[i] += y * g; rI[i] += (x + y) * 0.1; } this.dw = w; dz[0] = a; dz[1] = b; dz[2] = c; dz[3] = d; }
    // reverb
    { const { rb, ro, rl, fi, fs, fg, pd, ap } = this; let pi = this.pi, rh = this.rh; const kd = 1 - Math.exp(-TAU * (s.damp || 5200) / sr), kh = 1 - Math.exp(-TAU * 260 / sr), wet = s.wet === undefined ? 0.7 : s.wet;
      const A0 = ap[0].b, A1 = ap[1].b, n0 = A0.length, n1 = A1.length; let i0 = ap[0].i, i1 = ap[1].i;
      for (let i = 0; i < n; i++) {
        let e = pd[pi]; pd[pi] = rI[i]; if (++pi === pd.length) pi = 0; rh += (e - rh) * kh; e -= rh;
        let d = A0[i0], v = e - 0.6 * d; A0[i0] = v; if (++i0 === n0) i0 = 0; e = d + 0.6 * v; d = A1[i1]; v = e - 0.6 * d; A1[i1] = v; if (++i1 === n1) i1 = 0; e = (d + 0.6 * v) * 0.5;
        let sum = 0; for (let k = 0; k < 8; k++) { const y = fs[k] + (rb[ro[k] + fi[k]] * fg[k] - fs[k]) * kd; fs[k] = y; sum += y; } sum *= 0.25;
        const l = fs[0] - fs[2] + fs[4] - fs[6], r = fs[1] - fs[3] + fs[5] - fs[7];
        for (let k = 0; k < 8; k++) { rb[ro[k] + fi[k]] = (k & 2 ? -e : e) + fs[k] - sum; if (++fi[k] === rl[k]) fi[k] = 0; }
        const g = wet * (1 - 0.3 * duck[i]); oL[i] += l * g; oR[i] += r * g;
      }
      this.pi = pi; this.rh = rh; ap[0].i = i0; ap[1].i = i1; }
    // sweeps over everything but the effects: [from, to] in Hz across the section; and the tape that is stopped by hand
    { const at = (this.bar * 16 + this.step) / (sect.bars * 16), at2 = at + 1 / (sect.bars * 16), w = this.sw; for (const [q, k, type] of [[sect.hpf, 0, 1], [sect.lpf, 4, 0]]) if (q) { let f = q[0] * Math.pow(q[1] / q[0], at); const m = Math.pow(q[1] / q[0], (at2 - at) * BL / n); for (let o = 0; o < n; o += BL) { const g = Math.tan(Math.PI * Math.min(f, sr * 0.45) / sr), kk = 1.1, a1 = 1 / (1 + g * (g + kk)), a2 = g * a1, a3 = g * a2, e = Math.min(n, o + BL); for (let c = 0; c < 2; c++) { const X = c ? oR : oL; let a = w[k + c * 2], b = w[k + c * 2 + 1]; for (let i = o; i < e; i++) { const v0 = X[i], v3 = v0 - b, v1 = a1 * a + a2 * v3, v2 = b + a2 * a + a3 * v3; a = 2 * v1 - a; b = 2 * v2 - b; X[i] = type ? v0 - kk * v1 - v2 : v2; } w[k + c * 2] = a; w[k + c * 2 + 1] = b; } f *= m; } } }
    if (sect.stop && left <= sect.stop) { const { tl, tr2, tn } = this; if (left === sect.stop || this.tp < 0) { this.tw = 0; this.tp = 0; this.ts = 0; this.tt = sect.stop * this.sl; } for (let i = 0; i < n; i++) { const w = this.tw++ % tn, u = Math.min(1, this.ts++ / this.tt), v = Math.pow(1 - u, 1.4), p = this.tp, k = p | 0, q = p - k; tl[w] = oL[i]; tr2[w] = oR[i]; const k1 = Math.min(k + 1, this.tw - 1), g = Math.min(1, (1 - u) * 5); oL[i] = (tl[k % tn] * (1 - q) + tl[k1 % tn] * q) * g; oR[i] = (tr2[k % tn] * (1 - q) + tr2[k1 % tn] * q) * g; this.tp += v; } } else this.tp = -1;
    for (let i = 0; i < n; i++) { oL[i] += fL[i]; oR[i] += fR[i]; }
    this.master(oL, oR, n, this.vol);
    this.clock += n / sr; this.pos += n;
    if (++this.step > 15) { this.step = 0; if (++this.bar >= s.sec[this.form[this.si]].bars) { this.bar = 0; if (++this.si >= this.form.length) this.si = this.loop; } }
    return n;
  }
  // what sits behind the drive of a channel. f: a filter that moves with the beat { t, cut, q, lfo (octaves), lb: wobbles per beat, one number per beat of the phrase }
  // vow: two resonances that move between "o" and "a" with the same motion; ph: a slow phaser; cho: a wide chorus
  insert(c, P, L, R, n) {
    const sr = this.sr, z = c.q, F = P.f, V = P.vow;
    if (F || V) for (let o = 0; o < n; o += BL) {
      const e = Math.min(n, o + BL), beat = this.beat0 + (o + BL / 2) / this.spb, lb = (F || V).lb, b = Math.floor(beat), rate = Array.isArray(lb) ? lb[((b % lb.length) + lb.length) % lb.length] : lb || 0.25, u = 0.5 - 0.5 * Math.cos(TAU * (rate < 1 ? beat * rate : (beat - b) * rate));
      if (V) {   // o: 420, 800; a: 760, 1500; with a little of the dry sound
        const f1 = 420 + 340 * u, f2 = 800 + 900 * u, k = 0.22; for (let ch = 0; ch < 2; ch++) { const X = ch ? R : L, j = 4 + ch * 4; let a = z[j], b1 = z[j + 1], d = z[j + 2], e1 = z[j + 3]; const g = Math.tan(Math.PI * f1 / sr), h = Math.tan(Math.PI * f2 / sr), a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2, h1 = 1 / (1 + h * (h + k)), h2 = h * h1, h3 = h * h2; for (let i = o; i < e; i++) { const x = X[i]; let v3 = x - b1, v1 = a1 * a + a2 * v3, v2 = b1 + a2 * a + a3 * v3; a = 2 * v1 - a; b1 = 2 * v2 - b1; let y = v1 * k * 1.5; v3 = x - e1; v1 = h1 * d + h2 * v3; v2 = e1 + h2 * d + h3 * v3; d = 2 * v1 - d; e1 = 2 * v2 - e1; y += v1 * k * 1.3; X[i] = x * (1 - V.mix) + y * V.mix * 2.4; } z[j] = a; z[j + 1] = b1; z[j + 2] = d; z[j + 3] = e1; }
      }
      if (F) { const cut = clamp(F.cut * c.cut * Math.pow(2, F.lfo * u), 40, sr * 0.42), g = Math.tan(Math.PI * cut / sr), k = 1 / (F.q || 0.8), a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2, bp = F.t === 'bp', no = F.t === 'no'; for (let ch = 0; ch < 2; ch++) { const X = ch ? R : L, j = ch * 2; let a = z[j], b1 = z[j + 1]; for (let i = o; i < e; i++) { const v0 = X[i], v3 = v0 - b1, v1 = a1 * a + a2 * v3, v2 = b1 + a2 * a + a3 * v3; a = 2 * v1 - a; b1 = 2 * v2 - b1; X[i] = bp ? v1 * k : no ? v0 - k * v1 : v2; } z[j] = a; z[j + 1] = b1; } }
    }
    if (c.dl) { const [A, B] = c.dl, m = P.cho; let w = c.w, t = this.clock; const dp = 0.0032 * sr, base = 0.0105 * sr; for (let o = 0; o < n; o += BL) { const e = Math.min(n, o + BL), s1 = Math.sin(TAU * 0.31 * t), s2 = Math.sin(TAU * 0.31 * (t + BL / sr)), d1 = base + dp * s1, d2 = base + dp * s2; for (let i = o; i < e; i++) { const u = (i - o) / BL, d = d1 + (d2 - d1) * u; A[w] = L[i]; B[w] = R[i]; let p = w - d + 4096, k = p | 0; const x = A[k & 2047] + (A[(k + 1) & 2047] - A[k & 2047]) * (p - k); p = w - (2 * base - d) * 1.3 + 4096; k = p | 0; const y = B[k & 2047] + (B[(k + 1) & 2047] - B[k & 2047]) * (p - k); L[i] += (y - x * 0.25) * m; R[i] += (x - y * 0.25) * m; w = (w + 1) & 2047; } t += BL / sr; } c.w = w; }
  }
  // subsonics out, bass to the middle, glue, a rounded top and a limiter that knows what is coming
  master(L, R, n, vol) {
    const sr = this.sr, hp = this.hp, lo = this.lo, kh = 1 - Math.exp(-TAU * 24 / sr), kl = 1 - Math.exp(-TAU * 160 / sr), ka = 1 - Math.exp(-1 / (0.012 * sr)), kr = 1 - Math.exp(-1 / (0.16 * sr)), air = this.air, kair = 1 - Math.exp(-TAU * 2400 / sr);
    const { mb, me, mg } = this, tg = this.tg ??= [1, 1, 1], k1 = 1 - Math.exp(-TAU * 150 / sr), k2 = 1 - Math.exp(-TAU * 2600 / sr), k3 = TAU * 450 / sr, trim = this.trim * 1.12, kA = 1 - Math.exp(-1 / (0.006 * sr)), kR = 1 - Math.exp(-1 / (0.09 * sr)), kR0 = 1 - Math.exp(-1 / (0.14 * sr)), T3 = this.T3, G3 = this.G3;
    const thr = 0.42, [pv0, pv1] = this.lb, [cu0, cu1] = this.lq, [oL, oR] = this.lo2; let env = this.env, cg = this.cg, cgT = this.cgT, ln = this.ln, lg = this.lg, pk = this.lpk, pk1 = this.pk1;
    for (let i = 0; i < n; i++) {
      let x = L[i] * vol * 0.5, y = R[i] * vol * 0.5;
      hp[0] += (x - hp[0]) * kh; x -= hp[0]; hp[1] += (y - hp[1]) * kh; y -= hp[1]; hp[2] += (x - hp[2]) * kh; x -= hp[2]; hp[3] += (y - hp[3]) * kh; y -= hp[3];
      const sd = (x - y) * 0.5; lo[0] += (sd - lo[0]) * kl; lo[1] += (lo[0] - lo[1]) * kl; x -= lo[1]; y += lo[1];
      air[0] += (x - air[0]) * kair; x += (x - air[0]) * 0.4; air[1] += (y - air[1]) * kair; y += (y - air[1]) * 0.4;   // presence and air: a 3 dB shelf from 2.4 kHz
      { // three bands, split at 150 Hz and 2.6 kHz; each is pushed towards its own level, up as well as down, and mixed back at a part
        mb[0] += (x - mb[0]) * k1; mb[1] += (mb[0] - mb[1]) * k1; mb[2] += (y - mb[2]) * k1; mb[3] += (mb[2] - mb[3]) * k1; const l0 = mb[1], l1 = mb[3]; let hx = x, hy = y; mb[4] += (hx - mb[4]) * k2; hx -= mb[4]; mb[5] += (hy - mb[5]) * k2; hy -= mb[5]; const wd = (hx - hy) * 0.3; hx += wd; hy -= wd; let mx = x - l0 - hx + wd, my = y - l1 - hy - wd; const wm = (mx - my) * 0.16; mx += wm; my -= wm;   // a little wider the higher it gets
        mb[6] += (mx - mb[6] - mb[7]) * k3; mb[7] += mb[6] * k3; mb[8] += (my - mb[8] - mb[9]) * k3; mb[9] += mb[8] * k3; mx += mb[6] * 0.32; my += mb[8] * 0.32;   // body: a broad bell round 450 Hz
        const p0 = Math.abs(l0 + l1) * 0.5, p1 = Math.max(Math.abs(mx), Math.abs(my)), p2 = Math.max(Math.abs(hx), Math.abs(hy)); me[0] += (p0 - me[0]) * (p0 > me[0] ? kA : kR0); me[1] += (p1 - me[1]) * (p1 > me[1] ? kA : kR); me[2] += (p2 - me[2]) * (p2 > me[2] ? kA : kR);
        if ((i & 15) === 0) for (let q = 0; q < 3; q++) { const u = me[q] / T3[q]; tg[q] = clamp(Math.pow(u + 0.02, u > 1 ? -0.4 : -0.26), 0.5, 1.75); } for (let q = 0; q < 3; q++) mg[q] += (tg[q] - mg[q]) * 0.02; x = l0 * mg[0] * G3[0] + mx * mg[1] * G3[1] + hx * mg[2] * G3[2]; y = l1 * mg[0] * G3[0] + my * mg[1] * G3[1] + hy * mg[2] * G3[2]; }
      const m = Math.max(Math.abs(x), Math.abs(y)); env += (m - env) * (m > env ? ka : kr);
      if ((i & 15) === 0) cgT = env > thr ? Math.pow(env / thr, -0.45) : 1;   // about 1.8 to 1 above -7.5 dB
      cg += (cgT - cg) * 0.05;
      x *= cg * trim; y *= cg * trim;
      let ax = Math.abs(x), ay = Math.abs(y); if (ax > 0.6) { ax = 0.6 + 0.4 * Math.tanh((ax - 0.6) / 0.4); x = x < 0 ? -ax : ax; } if (ay > 0.6) { ay = 0.6 + 0.4 * Math.tanh((ay - 0.6) / 0.4); y = y < 0 ? -ay : ay; }
      // limiter with two blocks of look-ahead. Block k leaves with a gain that ramps from G(k-1) to G(k); both allow for the peaks of k and k+1,
      // so nothing ever passes the ceiling and the gain never jumps
      L[i] = oL[ln]; R[i] = oR[ln]; cu0[ln] = x; cu1[ln] = y; const a = ax > ay ? ax : ay; if (a > pk) pk = a;
      if (++ln === BL) {
        ln = 0; const pm = pk > pk1 ? pk : pk1, want = pm > CEIL ? CEIL / pm : 1, g1 = Math.min(want, lg + (1 - lg) * 0.012), dg = (g1 - lg) / BL;
        for (let j = 0; j < BL; j++) { const g = lg + dg * (j + 1); oL[j] = pv0[j] * g; oR[j] = pv1[j] * g; }
        pv0.set(cu0); pv1.set(cu1); pk1 = pk; pk = 0; lg = g1;
      }
    }
    this.env = env; this.cg = cg; this.cgT = cgT; this.ln = ln; this.lg = lg; this.lpk = pk; this.pk1 = pk1;
  }
}
export { SONGS, TITLES, TRACK_IDS, songFor };
