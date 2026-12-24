// STRØM: the band. A streaming synthesiser for the soundtrack. No files, no DOM: it runs in the audio worker,
// on the page as a fallback, and in node for the offline renders (test/music.mjs).
//   voices   Syn (band-limited saws and pulses with unison, stereo filter with envelope and tempo-locked LFO),
//            Fm (sine carrier with two modulators and feedback: sub, 808, neuro bass, keys, bells),
//            Hit (drum samples that are synthesised once per sample rate), Sweep (noise risers and falls)
//   mixer    channel strips with high-pass, drive, sidechain from the kick, reverb and delay sends
//   master   FDN reverb, ping-pong delay, mono below 120 Hz, glue compressor, soft clip, look-ahead limiter
// The score itself lives in songs.js.
import { SONGS, INS, KIT, TITLES, TRACK_IDS, songFor } from './songs.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const hz = m => 440 * Math.pow(2, (m - 69) / 12);
export function rng(s) { s = (s * 2654435761) >>> 0 || 1; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const SIN = new Float32Array(4098); for (let i = 0; i < 4098; i++) SIN[i] = Math.sin(i / 4096 * TAU);
const BL = 64, tL = new Float32Array(BL), tR = new Float32Array(BL);
const CEIL = 0.84;   // -1.5 dBFS sample peak, leaves room for peaks between samples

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

// a drum sample
class Hit {
  constructor(data, rate, gain, pan, delay, grp) { const a = (pan + 1) * Math.PI / 4; this.x = data; this.p = 0; this.rate = rate; this.gl = Math.cos(a) * 1.414 * gain; this.gr = Math.sin(a) * 1.414 * gain; this.delay = delay; this.grp = grp; this.off = -1; this.fade = 1; }
  render(L, R, N) {
    let i = this.delay; if (i >= N) { this.delay -= N; return true; } this.delay = 0;
    const x = this.x, n = x.length - 1, r = this.rate, gl = this.gl, gr = this.gr; let p = this.p, fd = this.fade; const df = this.off >= 0 ? 1 / 200 : 0;
    for (; i < N && p < n; i++, p += r) { const k = p | 0, y = (x[k] + (x[k + 1] - x[k]) * (p - k)) * fd; L[i] += y * gl; R[i] += y * gr; if (df) { fd -= df; if (fd <= 0) { this.p = n; return false; } } }
    this.p = p; this.fade = fd; return p < n;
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
const FIELDS = ['v', 'a', 'd', 's', 'r', 'vol', 'uni', 'det', 'spread', 'pan', 'phase', 'pw', 'sub', 'noise', 'dist', 'cut', 'q', 'ft', 'env', 'fa', 'fd', 'fs', 'kt', 'lfo', 'lb', 'lr', 'vib', 'drop', 'dt', 'port', 'm', 'fb', 'mono', 'center', 'gate', 'poly', 'hp', 'drive', 'sc', 'rev', 'dly', 'lift', 'iv', 'grp'];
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
  const kick = (f0, f1, ts, dec, cl, dr, sec, knock = 500) => { const o = sweep(sec, f0, f1, ts, dec, 0.02, knock); mix(o, click(cl)); drive(o, dr); svf(o, sr, 'lp', 9000); return tail(norm(o), 0.02); };
  const snare = (tone, body, nd, bright, dr, sec) => {
    const o = N(sec); mix(o, sweep(sec, tone * 1.7, tone, 0.012, body, 0.004), 0.9); mix(o, sweep(sec, tone * 2.9, tone * 1.78, 0.01, body * 0.5, 0.002), 0.4);
    const nz = svf(svf(noise(sec, 11), sr, 'hp', 1100), sr, 'lp', bright, 0.9); env(nz, t => 0.55 * Math.exp(-t / nd) + 0.6 * Math.exp(-t / (nd * 0.22))); mix(o, nz, 0.95);
    mix(o, click(0.7, 2000)); drive(o, dr); svf(o, sr, 'lp', 13000); return tail(norm(o), 0.02);
  };
  const clap = (sec, dec) => { const o = N(sec); for (const [at, g] of [[0, 0.7], [0.009, 0.8], [0.019, 0.9], [0.03, 1]]) mix(o, env(svf(noise(0.3, 20 + at * 1000), sr, 'bp', 1350, 1.1), t => Math.exp(-t / (at === 0.03 ? dec : 0.006))), g, at); svf(o, sr, 'hp', 650); return tail(norm(drive(o, 1.4))); };
  const hat = (sec, dec, seed) => { const o = metal(sec, 22, 4200, 15500, dec, seed); const nz = env(svf(noise(sec, seed + 1), sr, 'hp', 7500), t => Math.exp(-t / (dec * 0.8))); mix(o, nz, 2.2); svf(o, sr, 'hp', 6200, 0.9); for (let i = 0; i < 24 && i < o.length; i++) o[i] *= i / 24; return tail(norm(o), 0.01); };
  const K = {};
  // kicks: drum and bass (short, knocky), house (round, long), half-time (deep thump), breaks (dry)
  K.kD = () => kick(210, 54, 0.028, 0.11, 0.5, 2.6, 0.34, 700);
  K.kH = () => kick(170, 47, 0.045, 0.2, 0.35, 2.0, 0.5, 400);
  K.kT = () => kick(180, 44, 0.05, 0.26, 0.4, 2.4, 0.6, 500);
  K.kB = () => kick(190, 58, 0.03, 0.13, 0.6, 3.0, 0.36, 600);
  K.kS = () => kick(150, 50, 0.05, 0.16, 0.1, 1.4, 0.42, 150);                       // soft, for night and results
  // snares: drum and bass crack, big half-time snare with a clap in it, loose break snare, ghost
  K.sD = () => snare(205, 0.075, 0.105, 11000, 1.7, 0.42);
  K.sH = () => { const o = N(0.7); mix(o, snare(178, 0.11, 0.19, 9000, 1.5, 0.7), 1); mix(o, clap(0.5, 0.13), 0.5, 0.002); return tail(norm(o), 0.03); };
  K.sB = () => snare(232, 0.06, 0.13, 8500, 2.2, 0.4);
  K.gh = () => svf(snare(215, 0.04, 0.05, 6000, 1.2, 0.2), sr, 'lp', 5200);
  K.cl = () => clap(0.5, 0.11);
  K.rim = () => { const o = N(0.12); mix(o, sweep(0.12, 1750, 1750, 1, 0.012, 0.001), 0.8); mix(o, sweep(0.12, 820, 820, 1, 0.02, 0.001), 0.6); mix(o, click(0.8, 1500)); return tail(norm(o), 0.01); };
  K.hc = () => hat(0.12, 0.022, 31);
  K.hc2 = () => hat(0.1, 0.014, 37);
  K.ho = () => hat(0.5, 0.16, 41);
  K.sh = () => { const o = svf(svf(noise(0.14, 51), sr, 'hp', 5200), sr, 'lp', 11500); env(o, t => Math.min(1, t / 0.012) * Math.exp(-Math.max(0, t - 0.012) / 0.03)); return tail(norm(o), 0.01); };
  K.rd = () => { const o = metal(1.5, 26, 2900, 13000, 0.5, 61); mix(o, env(svf(noise(0.05, 62), sr, 'hp', 6000), t => Math.exp(-t / 0.005)), 2.5); svf(o, sr, 'hp', 3200); return tail(norm(o), 0.2); };
  K.cr = () => { const o = metal(2.6, 44, 2300, 15000, 0.85, 71); mix(o, env(svf(noise(2.6, 72), sr, 'hp', 4200), t => Math.exp(-t / 0.5)), 5); svf(o, sr, 'hp', 2400); for (let i = 0; i < 40; i++) o[i] *= i / 40; return tail(norm(o), 0.5); };
  K.tH = () => tail(norm(drive(mix(sweep(0.4, 290, 185, 0.03, 0.13, 0.005, 200), click(0.3, 1500)), 1.5)), 0.03);
  K.tM = () => tail(norm(drive(mix(sweep(0.5, 215, 132, 0.035, 0.16, 0.005, 200), click(0.3, 1500)), 1.5)), 0.03);
  K.tL = () => tail(norm(drive(mix(sweep(0.6, 160, 92, 0.04, 0.2, 0.005, 200), click(0.3, 1500)), 1.5)), 0.03);
  K.cb = () => { const o = N(0.25); for (const f of [562, 845]) { const w = sweep(0.25, f, f, 1, 0.045, 0.002); mix(o, w, 0.6); } return tail(norm(svf(drive(o, 2.2), sr, 'bp', 900, 0.8)), 0.02); };
  // the hit that marks a new part: a long low boom with a dark splash
  K.imp = () => { const o = sweep(2.4, 95, 36, 0.09, 0.6, 0.02, 200); drive(o, 1.6); mix(o, env(svf(noise(2.4, 81), sr, 'lp', 900), t => 0.8 * Math.exp(-t / 0.35))); return tail(norm(o), 0.4); };
  // reverse cymbal: one bar of air drawn in before a change
  K.rv = () => { const c = K.cr(), n = Math.round(1.3 * sr), o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = c[n - 1 - i] * Math.pow(i / n, 1.5); return tail(o, 0.004); };
  return K;
}
const kits = new Map();
export const DRUMS = ['kD', 'sD', 'gh', 'hc', 'hc2', 'ho', 'cr', 'imp', 'rv', 'kT', 'sH', 'kH', 'cl', 'kB', 'sB', 'kS', 'rim', 'sh', 'rd', 'tH', 'tM', 'tL', 'cb'];
export function drumOf(name, sr) { let k = kits.get(sr); if (!k) kits.set(sr, k = { make: drumKit(sr), got: new Map() }); let x = k.got.get(name); if (!x) k.got.set(name, x = k.make[name]()); return x; }

/* ------------------------------------------------------------------ harmony helpers: everything is written in scale degrees */
const SCALES = { minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], phrygian: [0, 1, 3, 5, 7, 8, 10], major: [0, 2, 4, 5, 7, 9, 11], lydian: [0, 2, 4, 6, 7, 9, 11], mixo: [0, 2, 4, 5, 7, 9, 10] };
const semiOf = (sc, d) => sc[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7);
// "5+7/3": the chord on degree 5 with its seventh, bass on degree 3. 7 seventh, 9 seventh and ninth, a added ninth, s fourth instead of third
function chordOf(str) {
  const m = /^(\d)(?:\+([79as]))?(?:\/(\d))?$/.exec(str), d = +m[1], x = m[2], t = x === 's' ? [0, 3, 4] : [0, 2, 4];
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
    this.air = [0, 0];
  }
  // state: menu, race, final, finish, roam, chase. opt.countdown: seconds until the race starts, the drop lands there
  play(state, track, hard, opt) { const s = songFor(state, track); this.next = s ? { s: prep(SONGS[s.song]), o: s, cd: opt && opt.countdown, skip: opt && opt.skip } : null; this.hard = !!hard; if (!s) this.stop(); }
  stop() { this.song = null; this.next = null; this.wipe(); }
  wipe() { for (const k in this.ch) this.ch[k].vo.length = 0; this.dl.fill(0); this.dr.fill(0); this.rb.fill(0); this.fs.fill(0); this.pd.fill(0); for (const a of this.ap) a.b.fill(0); this.sc.length = 0; }
  get key() { return this.song ? (this.song.key + this.tr + 120) % 12 : 2; }
  get section() { return this.song ? this.form[this.si] : ''; }
  chan(n) {
    let c = this.ch[n]; if (c) return c; const P0 = INS[n] || KIT.chan[n]; if (!P0) throw new Error('no instrument ' + n); const P = shapeOf(P0);
    return this.ch[n] = { n, P, cut: 1, last: 0, lastEnd: -9, vo: [], z: [0, 0, 0, 0], grp: P.grp || 'music' };
  }
  note(inst, m, len, vel, delay, who) {
    const c = this.chan(inst), P = c.P, spb = this.sl / this.sr, now = this.clock + delay / this.sr; let from = 0;
    if (P.port) { if (now - c.lastEnd < 0.04 && c.last && c.last !== m) from = c.last; c.last = m; c.lastEnd = now + len * spb; }
    if (P.mono || c.vo.length > (P.poly || 10)) { const v = P.mono ? c.vo[c.vo.length - 1] : c.vo[0]; if (v && v.off < 0) v.off = v.t + (P.mono ? delay / this.sr : 0); }
    const dur = Math.max(0.03, len * spb * (P.gate || (P.port ? 1 : 0.9)));
    c.vo.push(new VOICE[P.v](this, c, P, m, dur, vel, delay, from));
    if (this.log) this.log.push([+(now).toFixed(4), inst, m, +(len * spb).toFixed(3), who, this.bar, this.step, this.section, this.chord.name, this.key]);
  }
  hit(d, vel, delay) {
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
    if (at === 0) { if (sec.crash) this.hit('cr', sec.crash, 0); if (sec.imp) this.hit('imp', sec.imp, 0); if (sec.fall) this.sweep(sec.fall * 16 * sl / this.sr, false, 0.3); }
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
        if (c === 'r' || c === 't') { const k = c === 'r' ? 2 : 3; for (let q = 0; q < k; q++) this.hit(p.i, v * (0.5 + 0.2 * q) * h, Math.round(q * sl / k)); }   // rolls inside one sixteenth
        else if (VEL[c]) this.hit(p.i, v * VEL[c] * h, dl);
      } else if (p.k === 'R') {   // snare roll that gets denser and louder towards the end of the section
        const a = at - (len - p.bars * 16); if (a < 0) continue; const u = a / (p.bars * 16), g = u < 0.5 ? 4 : u < 0.75 ? 2 : 1; if (a % g === 0) this.hit(p.i, v * (0.3 + 0.7 * u), 0); if (u > 0.9) this.hit(p.i, v * 0.7 * u, Math.round(sl / 2));
      } else if (p.k === 'M') {
        const x = o.x || 1; if (at % x) continue; const e = p.mel.at.get((at / x) % p.mel.len); if (e) this.note(p.i, tonic + (o.oct || 0) + semiOf(sc, e[0]), e[1] * x, v * (0.88 + 0.12 * acc), dl, 'M');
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
    const s = this.song = nx.s, o = nx.o; this.form = o.form || s.form; this.loop = o.loop === undefined ? s.loop || 0 : o.loop; this.tr = o.tr || 0; this.vol = (s.vol || 1) * (o.vol || 1); this.floor = o.floor === undefined ? s.floor || 0 : o.floor; this.fix = o.fix === undefined ? s.fix : o.fix;
    this.step = this.bar = this.si = 0; this.pre = 0; this.next = null; this.hard = false; if (nx.skip && this.form.length > 1) this.si = 1;   // straight into the drop
    this.dT = Math.min(this.dn - 2, Math.round(this.sr * 60 / s.bpm * (s.dly || 0.75)));
    const rt = s.rev || 1.8; if (rt !== this.rt) { this.rt = rt; for (let k = 0; k < 8; k++) this.fg[k] = Math.pow(10, -3 * this.rl[k] / this.sr / rt); }
    // a countdown: the first section is entered late and stretched a little, so that its last sixteenth ends exactly on "go"
    if (nx.cd > 0.5 && o.pre) { const S = s.sec[this.form[0]], sl = 15 / s.bpm, K = clamp(Math.round(nx.cd / sl), 8, S.bars * 16); this.pre = K; this.preSl = nx.cd * this.sr / K; const at = S.bars * 16 - K; this.bar = at >> 4; this.step = at & 15; }
  }
  render(inten) {   // one sixteenth: fills oL/oR, returns the number of samples
    if (this.next && (!this.song || this.hard || this.step % 4 === 0)) this.start(this.next);
    if (!this.song) return 0;
    const s = this.song, sr = this.sr, goal = Math.max(this.fix === undefined ? clamp(Number.isFinite(inten) ? inten : 0.6, 0, 1) : this.fix, this.floor); this.it += (goal - this.it) * 0.1;
    this.sl = this.pre > 0 ? this.preSl : sr * 15 / s.bpm; if (this.pre > 0) this.pre--;
    this.frac += this.sl; const n = this.n = Math.floor(this.frac); this.frac -= n; this.spb = this.sl * 4; this.beat0 = this.bar * 4 + this.step / 4;
    this.events();
    const { oL, oR, cL, cR, rI, dI, duck } = this; oL.fill(0, 0, n); oR.fill(0, 0, n); rI.fill(0, 0, n); dI.fill(0, 0, n);
    // sidechain: every kick pushes the music down for a moment
    { let q = this.since; const Q = this.sc, p0 = this.pos, rel = (s.scRel || 0.4) * this.spb / sr; let j = 0; for (let i = 0; i < n; i++) { while (j < Q.length && Q[j] <= p0 + i) { q = 0; j++; } duck[i] = q < 0.004 ? q / 0.004 : q < 0.03 ? 1 : q < rel ? (z => z * z * (3 - 2 * z))(1 - (q - 0.03) / (rel - 0.03)) : 0; q += 1 / sr; } Q.splice(0, j); this.since = q; }
    const race = this.fix === undefined;
    for (const k in this.ch) {
      const c = this.ch[k], P = c.P; if (!c.vo.length) continue; cL.fill(0, 0, n); cR.fill(0, 0, n);
      let w = 0; for (let i = 0; i < c.vo.length; i++) if (c.vo[i].render(cL, cR, n)) c.vo[w++] = c.vo[i]; c.vo.length = w;
      if (this.stem && !this.stem.includes(k)) continue;
      const lift = P.lift && race ? P.lift[0] + (P.lift[1] - P.lift[0]) * this.it : 1, vol = P.vol * lift, scA = P.sc || 0, rev = P.rev || 0, dly = P.dly || 0, dr = P.drive || 0, dn = dr ? 1 / Math.tanh(dr) : 1, hp = P.hp ? Math.exp(-TAU * P.hp / sr) : 0, mono = !!P.center; const z = c.z;
      for (let i = 0; i < n; i++) {
        let x = cL[i], y = cR[i]; if (mono) x = y = (x + y) * 0.5;
        if (hp) { z[0] += (x - z[0]) * (1 - hp); x -= z[0]; z[1] += (y - z[1]) * (1 - hp); y -= z[1]; z[2] += (x - z[2]) * (1 - hp); x -= z[2]; z[3] += (y - z[3]) * (1 - hp); y -= z[3]; }
        if (dr) { x = Math.tanh(x * dr) * dn; y = Math.tanh(y * dr) * dn; }
        const g = vol * (1 - scA * duck[i]); x *= g; y *= g; oL[i] += x; oR[i] += y; if (rev || dly) { const m = (x + y) * 0.5; rI[i] += m * rev; dI[i] += m * dly; }
      }
    }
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
    this.master(oL, oR, n, this.vol);
    this.clock += n / sr; this.pos += n;
    if (++this.step > 15) { this.step = 0; if (++this.bar >= s.sec[this.form[this.si]].bars) { this.bar = 0; if (++this.si >= this.form.length) this.si = this.loop; } }
    return n;
  }
  // subsonics out, bass to the middle, glue, a rounded top and a limiter that knows what is coming
  master(L, R, n, vol) {
    const sr = this.sr, hp = this.hp, lo = this.lo, kh = 1 - Math.exp(-TAU * 24 / sr), kl = 1 - Math.exp(-TAU * 120 / sr), ka = 1 - Math.exp(-1 / (0.012 * sr)), kr = 1 - Math.exp(-1 / (0.16 * sr)), air = this.air, kair = 1 - Math.exp(-TAU * 2400 / sr);
    const thr = 0.42, [pv0, pv1] = this.lb, [cu0, cu1] = this.lq, [oL, oR] = this.lo2; let env = this.env, cg = this.cg, cgT = this.cgT, ln = this.ln, lg = this.lg, pk = this.lpk, pk1 = this.pk1;
    for (let i = 0; i < n; i++) {
      let x = L[i] * vol * 0.5, y = R[i] * vol * 0.5;
      hp[0] += (x - hp[0]) * kh; x -= hp[0]; hp[1] += (y - hp[1]) * kh; y -= hp[1]; hp[2] += (x - hp[2]) * kh; x -= hp[2]; hp[3] += (y - hp[3]) * kh; y -= hp[3];
      const sd = (x - y) * 0.5; lo[0] += (sd - lo[0]) * kl; lo[1] += (lo[0] - lo[1]) * kl; x -= lo[1]; y += lo[1];
      air[0] += (x - air[0]) * kair; x += (x - air[0]) * 0.4; air[1] += (y - air[1]) * kair; y += (y - air[1]) * 0.4;   // presence and air: a 3 dB shelf from 2.4 kHz
      const m = Math.max(Math.abs(x), Math.abs(y)); env += (m - env) * (m > env ? ka : kr);
      if ((i & 15) === 0) cgT = env > thr ? Math.pow(env / thr, -0.45) : 1;   // about 1.8 to 1 above -7.5 dB
      cg += (cgT - cg) * 0.05;
      x *= cg * 1.12; y *= cg * 1.12;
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
