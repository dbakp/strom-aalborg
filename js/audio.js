// STRØM: all sound. No files: everything is synthesised here.
//  - The music is a streaming synthesiser (band.js, the score is in songs.js). It runs in a worker and hands over short stereo chunks,
//    so the whole score costs the page two audio nodes and no frame time. Without workers it runs on the page in small slices.
//  - Effects and road noise are calculated once (in the same worker) into sample arrays.
//  - The powertrain is live: oscillators whose waves are built from motor and gear-mesh orders.
// The same code runs in an OfflineAudioContext for the tests: createAudio({context}).
// All tunes are original.
import { Band, SONGS, TITLES, TRACK_IDS, DRUMS, songFor, drumOf, breakOf, breakList } from './band.js';
const SR = 44100, TAU = Math.PI * 2, STATES = ['menu', 'race', 'final', 'finish', 'roam', 'chase'], GRID = 3.9;   // GRID: seconds from the start of a race to "go" (sim.js)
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
  finish: () => [(() => { const o = F(4); add(o, drumOf('imp', SR), 0, 1.5); add(o, drumOf('cr', SR), 0, 0.7); const s = swell([50, 57, 62, 69, 74, 76], 3.4, false); shape(s, [[0, 0], [0.01, 1], [1.2, 0.6], [3.4, 0]]); add(o, s, 0, 0.16); seq(o, [[69, 0, 0.8, 0.6], [74, 1, 0.85, 0.6], [81, 2, 1, 2]], 0.16, (m, l) => syn(m, l, l * 0.35, 5600, 1000)); return room(fadeEnd(o, 0.8), 1.1, 0.8, 8); })()],
  win: () => [(() => { const o = F(4.6), q = 0.125; seq(o, [[69, 0, 0.8, 0.5], [74, 3, 0.85, 0.5], [76, 6, 0.85, 0.35], [78, 8, 0.9, 0.5], [76, 11, 0.8, 0.35], [81, 13, 1, 2.4]], q, (m, l) => { const x = syn(m, l, l * 0.42, 5200, 1100); add(x, syn(m - 12, l, l * 0.42, 2800, 600), 0, 0.7); add(x, chime(m + 12, l, l * 0.3, 0.25)); return x; }); [[[50, 57, 62], 0, 0.95], [[55, 59, 62], 8, 0.62], [[50, 57, 62, 66, 69], 13, 2.6]].forEach(([c, t, l]) => add(o, fadeEnd(fadeIn(swell(c, l, false), 0.01), l * 0.5), t * q, 0.17)); for (const t of [0, 8, 13]) add(o, thud(50, 0.16, 0.8), t * q, 1.1); add(o, DR.crash(), 13 * q, 0.5); return room(fadeEnd(o, 0.9), 1, 0.8, 9); })()],
  lose: () => [(() => { const o = F(3.6), q = 0.17; seq(o, [[74, 0, 0.7, 0.7], [72, 3, 0.65, 0.7], [69, 6, 0.65, 0.7], [67, 9, 0.6, 0.6], [64, 11, 0.7, 1.7]], q, (m, l) => { const x = syn(m, l, l * 0.4, 1900, 420); add(x, chime(m, l, l * 0.35, 0.3)); return x; }); add(o, fadeEnd(fadeIn(swell([45, 52, 57, 62], 3.2, false), 0.2), 1.6), 0, 0.12); return room(fadeEnd(o, 0.9), 1.1, 0.8, 10); })()],
  // stingers. A new car: the cover comes off (low hit, four rising notes, a chord that opens). A new rank: a quick run up to a bright chord
  newCar: () => [(() => { const o = F(4.2), q = 0.11; add(o, drumOf('imp', SR), 0, 0.9); seq(o, [[62, 0, 0.7, 0.5], [69, 1, 0.75, 0.5], [74, 2, 0.85, 0.5], [78, 3, 0.9, 0.5], [81, 4, 1, 2.2]], q, (m, l) => { const x = syn(m, l, l * 0.4, 5200, 900); add(x, syn(m - 12, l, l * 0.4, 2600, 500), 0, 0.6); add(x, chime(m + 12, l, l * 0.3, 0.22)); return x; }); const s = swell([50, 57, 62, 66, 69, 74], 3.2, false); shape(s, [[0, 0], [0.4, 0.3], [0.5, 1], [1.6, 0.6], [3.2, 0]]); add(o, s, 0, 0.13); return room(o, 0.9, 0.8, 21); })()],
  rankUp: () => [(() => { const o = F(3), q = 0.075; seq(o, [[69, 0, 0.6, 0.3], [74, 1, 0.65, 0.3], [76, 2, 0.7, 0.3], [78, 3, 0.75, 0.3], [81, 4, 0.9, 0.5], [86, 6, 1, 1.8]], q, (m, l) => { const x = syn(m, l, l * 0.4, 5600, 1000); add(x, chime(m + 12, l, l * 0.3, 0.25)); return x; }); for (const m of [62, 66, 69, 74]) add(o, syn(m, 1.6, 0.5, 4200, 800), 6 * q, 0.4); add(o, thud(50, 0.16, 0.8), 6 * q, 1.1); return room(o, 0.7, 0.8, 22); })()],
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
const LOUD = { newCar: -16.5, rankUp: -17, shot: -20, hey: -26, step: -34, honk: -19, tune: -19, bell: -24, siren: -24, count: -19, go: -15, boostOn: -17, boostEmpty: -23, drift: -24, driftEnd: -25, regenFull: -23, bumpSoft: -18, bumpHard: -16, cones: -19, jump: -19, land: -17, scrape: -23, wall: -16, pass: -21, overtaken: -22, lap: -18, finalLap: -15.5, finish: -14.5, win: -15.5, lose: -18, ui: -24, uiSelect: -24, uiBack: -24, garage: -21, gull: -33, horn: -31, rainStart: -28, joint: -21 };
const TUNED = new Set(['newCar', 'rankUp', 'count', 'go', 'boostOn', 'regenFull', 'overtaken', 'lap', 'finalLap', 'finish', 'win', 'lose', 'uiSelect', 'uiBack', 'driftEnd']), DUCK = { newCar: 0.45, rankUp: 0.55, go: 0.6, finish: 0.35, win: 0.4, lose: 0.45, finalLap: 0.5, bumpHard: 0.75, wall: 0.7, lap: 0.75 };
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
  ['ui', 'uiSelect', 'uiBack', 'garage', 'count', 'go'].forEach(f); Object.keys(LOOP).forEach(lo); Object.keys(FX).forEach(f); return l;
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
    G.master = gain(muted ? 0 : 1, lim); G.duck = gain(1, G.master); G.lp = c.createBiquadFilter(); G.lp.type = 'lowpass'; G.lp.frequency.value = 18000; G.lp.Q.value = 0.5; G.lp.connect(G.duck); G.hs = c.createBiquadFilter(); G.hs.type = 'highshelf'; G.hs.frequency.value = 2400; G.hs.gain.value = 0; G.hs.connect(G.lp); G.music = gain(0.68 * musicVol, G.hs); G.fx = gain(1, G.master); G.drive = gain(0.58, G.master);
    if (opt.small ?? globalThis.STROM_SMALL) { // phone speakers cannot play bass: let its overtones carry the line, the ear fills in the rest
      const lo = c.createBiquadFilter(), sh = c.createWaveShaper(), hp = c.createBiquadFilter(), lp = c.createBiquadFilter(), k = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; k[i] = Math.tanh(x * 2.4 + 0.4) - Math.tanh(0.4); } sh.curve = k; sh.oversample = '2x';
      lo.type = 'lowpass'; lo.frequency.value = 140; hp.type = 'highpass'; hp.frequency.value = 230; hp.Q.value = 0.7; lp.type = 'lowpass'; lp.frequency.value = 800; G.lp.connect(lo); lo.connect(sh); sh.connect(hp); hp.connect(lp); lp.connect(gain(0.34, G.duck));
      const pr = c.createBiquadFilter(); pr.type = 'highpass'; pr.frequency.value = 500; G.lp.connect(pr); pr.connect(gain(0.12, G.duck));
    }
    // the street: hard early slaps from the house fronts, then a short dark tail
    const n = Math.round(c.sampleRate * 1.25), ir = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch), r = rng(500 + ch); let lp = 0; for (let i = 0; i < n; i++) { const t = i / c.sampleRate; lp += ((r() * 2 - 1) - lp) * (0.6 - 0.36 * t); d[i] = lp * Math.exp(-t / 0.24) * Math.min(1, t / 0.03) * 0.5; } for (let k = 0; k < 9; k++) { const p = Math.round((0.012 + 0.021 * k + 0.012 * r()) * c.sampleRate); for (let j = 0; j < 12; j++) d[p + j] += (k & 1 ? -1 : 1) * 0.16 * Math.exp(-k * 0.28) * (1 - j / 12); } }
    const rev = c.createConvolver(); rev.buffer = ir; rev.connect(G.master); G.tun = gain(0, rev); G.drive.connect(G.tun); G.fx.connect(gain(0.16, rev)); G.base = 13;
  }

  /* ---- music: chunks glued sample to sample */
  const LOOK = 0.7;   // the worker sends a beat at a time, the page itself works in single sixteenths
  let boost = 0; const heat = () => Math.min(1, inten + 0.25 * boost);   // full power brings the last layers in
  function chunkFrom(b) { const k = b.render(heat()); return ['m', 0, b.oL.slice(0, k), b.oR.slice(0, k)]; }
  function gotChunk(d) {
    const p = song; if (!p || d[1] !== p.id) return; if (p.pending) p.pending--; const n = d[2].length, sr = ctx.sampleRate; if (!n) return; p.len = n;
    if (d[4]) p.section = d[4];
    const min = Math.ceil((now() + (offline ? 0 : 0.03)) * sr); if (p.end < min) p.end = min;   // late: carry on from here, never skip notes
    const b = ctx.createBuffer(2, n, sr); b.getChannelData(0).set(d[2]); b.getChannelData(1).set(d[3]); const s = ctx.createBufferSource(); s.buffer = b; s.connect(p.bus); s.start(p.end / sr); p.end += n; nLive++; s.onended = () => { nLive--; s.disconnect(); };
  }
  function pump(until) {
    const p = song; if (!p) return; const sr = ctx.sampleRate; let guard = offline ? 1e9 : wk ? 3 : 2;
    while (guard-- > 0 && (p.end + p.pending * p.len) / sr < until) { p.pending++; if (wk) wk.postMessage({ q: 'need', id: p.id, inten: heat() }); else { const c = chunkFrom(band()); c[1] = p.id; c[4] = own.section; gotChunk(c); } }
  }
  let ids = 0;
  // which piece a state means, as one string: asking for the piece that already plays changes nothing
  const keyOf = s => ((SONGS[s.song].key + (s.tr || 0)) % 12 + 12) % 12, sig = (state, trk) => { const s = songFor(state, trk); return s ? s.song + (s.tr || 0) + (state === 'final' ? 'f' : '') : ''; };
  function switchTo(state, trk, cd, skip) {
    const s = songFor(state, trk); playing = sig(state, trk);
    const drive = x => x === 'roam' || x === 'chase'; if (song && s && ((state === 'final' && song.track === trk && song.state === 'race') || (state === 'chase' && song.state !== 'menu' && song.state !== 'finish') || (drive(state) && drive(song.state)))) {   // the band turns the page itself, on the next bar line
      const opt = { bar: 1, skip: state === 'roam' ? 1 : 0 }; song.state = state; song.track = trk; song.key = keyOf(s); song.dropAt = 0; if (wk) wk.postMessage({ q: 'play', state, track: trk, hard: false, id: song.id, opt }); else band().play(state, trk, false, opt); return;
    }
    const t = now(); if (song) { const b = song.bus, f = skip ? 0.03 : state === 'off' ? 0.25 : state === 'finish' || state === 'chase' ? 0.05 : 0.14; b.gain.setValueAtTime(1, t); b.gain.setTargetAtTime(0, t, f); if (!offline) setTimeout(() => b.disconnect(), 1600); song = null; }
    if (!s) return;
    const lead = offline ? 0 : 0.06, opt = skip ? { skip: 1 } : cd > 1 ? { countdown: cd - lead } : undefined;   // the drop of a race piece lands on "go"
    song = { id: ++ids, state, track: trk, key: keyOf(s), bus: gain(1, G.music), end: Math.ceil((t + lead) * ctx.sampleRate), pending: 0, len: ctx.sampleRate * (wk ? 0.44 : 0.11), section: '', dropAt: cd > 1 && !skip ? t + cd : 0 };
    if (wk) { if (!wkInit) { wkInit = true; wk.postMessage({ q: 'init', sr: ctx.sampleRate }); } wk.postMessage({ q: 'play', state, track: trk, hard: true, id: song.id, opt }); } else band().play(state, trk, true, opt);
    pump(t + LOOK);
  }
  // What the game asked for, and what that means right now: sirens in free drive or in a race mean the chase piece until somebody wins or loses.
  let playing = '', siren = -9, sirenRace = false, held = false, cdown = 0, pausedAt = 0;
  const effective = () => { if (!G) return want; if (want === 'roam') return now() - siren < 8 ? 'chase' : want; if ((want === 'race' || want === 'final') && sirenRace) return 'chase'; return want; };
  const follow = () => { if (!G || held || !want) return; const e = effective(); if (e === 'off' ? song : sig(e, track) !== playing || !song) { const cd = e === 'race' ? cdown : 0; cdown = 0; if (e === 'off') { playing = ''; switchTo('off', track); } else switchTo(e, track, cd); } };
  const tick = safe(() => {
    if (!G) return; if (!offline && ctx.state !== 'running') { if (!asleep && !document.hidden && ++nap % 16 === 0) wake(); return; }   // a phone call or an alarm took the sound: ask for it back, about once a second
    if (!offline) { follow(); if (now() - lastUp > 0.3) hush(); } pump(now() + LOOK);
  });

  /* ---- the street falls silent. Motors, tyres, wind and rivals only know their level from update(), sixty times a second: when nobody drives any more
     (a menu, a curtain, a pause, a page put away) no update comes, and whatever sounded last would sound for ever. So every sustained voice is let go
     here: a short fade, and its oscillator or loop is stopped for good. The next race makes new ones. */
  const dying = new Set(), shots = new Set(), KEEP = /^(ui|garage|win|lose|newCar|rankUp|finish|shot)/;
  let asleep = false, nap = 0, lastUp = -9, shut = false, shutTill = -9;
  function letGo(key, o, quick) {
    if (!o || !o.s) return; const t = now(), d = { k: key, s: o.s, g: o.g, p: o.p, n: o.n, out: o.out }; o.g.gain.cancelScheduledValues(t); o.g.gain.setTargetAtTime(0, t, quick ? 0.004 : 0.035); dying.add(d);
    d.s.onended = () => { if (!dying.delete(d)) return; nLive -= d.n; d.s.disconnect(); d.g.disconnect(); if (d.p) d.p.disconnect(); }; d.s.stop(t + (quick ? 0.03 : 0.32)); o.s = o.g = o.p = o.par = null; o.v = 0; o.quiet = 0;
  }
  function hush(quick) { if (boost) { boost = 0; G.hs.gain.setTargetAtTime(0, now(), 0.1); } for (let i = 0; i < 2; i++) motorOff(i, quick); for (const k in vs) letGo(k, vs[k], quick); }
  // effects that belong to the street (sirens, squeals, rain) end too; the sounds of the menus go on
  function endShots() { const t = now(); for (const q of shots) if (!KEEP.test(q.name)) { q.g.gain.cancelScheduledValues(t); q.g.gain.setTargetAtTime(0, t, 0.05); try { q.s.stop(t + 0.32); } catch (e) { } } }
  function close() { shut = true; if (G) { hush(); endShots(); } }

  /* ---- continuous sounds: the nodes exist only while they can be heard */
  const vs = {};
  function voice(key, make, g, rate, dest, pan) {
    let o = vs[key]; const t = now(), on = g >= 0.0025; if (!o) { if (!on) return; o = vs[key] = { s: null, g: null, p: null, v: 0, r: 0, pv: 0, quiet: 0, n: 0, par: null }; }
    if (on && !o.s && nLive + G.base > 55) return; if (on && !o.s) { o.out = dest; o.p = pan === undefined ? null : panner(pan, dest); o.g = gain(0, o.p || dest); o.s = make(rate); o.par = o.s.frequency || o.s.playbackRate; o.par.value = o.r = rate; o.s.connect(o.g); if (o.s.loop) o.s.start(t, rand() * 1.5); else o.s.start(t); o.n = o.p ? 3 : 2; nLive += o.n; o.v = 0; o.pv = pan || 0; }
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
  function motorOff(i, quick) {
    const m = M[i]; if (!m.out) return; for (const k in KEY[i]) letGo(KEY[i][k], vs[KEY[i][k]], quick); m.out.gain.setTargetAtTime(0, now(), 0.05); const q = [m.filt, m.out, m.pan], n = m.n; m.out = m.filt = m.pan = null; m.idle = m.load = m.slip = m.boost = 0;
    if (!offline) setTimeout(() => { nLive -= n; for (const x of q) if (x) x.disconnect(); }, 700); else nLive -= n;
  }
  const single = [null]; let acc = 1, tunnel = 0;
  function update(dt, st) {
    if (!G) return; lastUp = now(); tick(); if (shut || held || lastUp < shutTill) return; dt = clamp(num(dt, 0.016), 0, 0.2); acc += dt; if (acc < 0.032 || muted) return; const e = Math.min(acc, 0.12), t = now(); acc = 0;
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
    { const b = Math.max(st[0] ? M[0].boost : 0, st[1] ? M[1].boost : 0); if (Math.abs(b - boost) > 0.04 || (b < 0.01 && boost)) { boost = b < 0.01 ? 0 : b; G.hs.gain.setTargetAtTime(4 * boost, t, 0.09); } }   // and opens the top of the music at once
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
    if (!G || muted || !FX[name] || ((shut || now() < shutTill) && !KEEP.test(name))) return; if (typeof o === 'number') o = { n: o }; o = o || {}; if (nLive + G.base > (DUCK[name] ? 55 : 51)) return; const t = now() + Math.max(0, num(o.delay)), last = lastAt[name]; if (!o.twin && last !== undefined && Math.abs(t - last) < (REPEAT[name] || 0.02)) return; lastAt[name] = t;
    // "go" is the truth: if the countdown took longer or shorter than planned (a slow frame), the drop is started again right here, under the horn
    if (name === 'go' && song && song.state === 'race' && song.dropAt && Math.abs(song.dropAt - now()) > 0.12 && effective() === 'race') switchTo('race', song.track, 0, true);
    if (name === 'siren') { siren = now(); if (want === 'race' || want === 'final') sirenRace = true; } else if ((name === 'win' || name === 'lose') && want !== 'race' && want !== 'final') siren = -9;
    const v = fx(name); let i = Math.floor(rand() * v.length); if (v.length > 1 && i === lastVar[name]) i = (i + 1) % v.length; lastVar[name] = i;
    let rate = 0.96 + rand() * 0.08; if (TUNED.has(name)) { const k = song ? song.key : 2; rate = semi((((k - 2) % 12) + 18) % 12 - 6); } if (o.rate) rate *= clamp(num(o.rate, 1), 0.25, 4); const vol = clamp(num(o.vol, 1), 0, 1.5), pan = num(o.pan);
    const s = ctx.createBufferSource(), g = gain(vol); s.buffer = bufferOf(v[i]); s.playbackRate.value = rate; s.connect(g); const p = pan ? panner(pan, G.fx) : null; if (p && (name === 'pass' || name === 'overtaken')) { p.pan.setValueAtTime(clamp(pan * 0.3, -1, 1), t); p.pan.linearRampToValueAtTime(clamp(pan, -1, 1), t + 0.5); } g.connect(p || G.fx); s.start(t);
    const k = p ? 3 : 2, q = { name, g, s }; shots.add(q); nLive += k; s.onended = () => { shots.delete(q); nLive -= k; s.disconnect(); g.disconnect(); if (p) p.disconnect(); };
    if (DUCK[name] && vol > 0.6) { const q = G.duck.gain, d = v[i].length / SR / rate; q.cancelScheduledValues(t); q.setTargetAtTime(DUCK[name], t, 0.02); q.setTargetAtTime(1, t + Math.min(d * 0.55, 2.2), 0.3); }
  }
  const wake = () => { if (ctx && !offline && ctx.state !== 'running' && ctx.state !== 'closed') { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } };

  const api = {
    // call from a tap or key press: phones only allow sound after that
    start: safe(() => {
      if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; try { ctx = new C({ latencyHint: 'interactive' }); } catch (e) { ctx = new C(); } }
      if (!G) { build(); if (!offline) { const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(ctx.destination); s.start(0); setInterval(tick, 60); } }
      asleep = false; wake(); follow();
    }),
    setMuted: safe(m => { muted = !!m; if (G) { const g = G.master.gain, t = now(); g.cancelScheduledValues(t); g.setTargetAtTime(muted ? 0 : 1, t, 0.03); } }),
    setMusic: safe(v => { musicVol = clamp(num(v, 1), 0, 1); if (G) G.music.gain.setTargetAtTime(0.68 * musicVol * (held ? 0.6 : 1), now(), 0.05); }),
    setCar: safe((i, id) => { if (!CAR[id] || (i !== 0 && i !== 1) || cars[i] === id) return; motorOff(i); cars[i] = id; }),
    suspend: safe(() => { asleep = true; if (G) { hush(true); G.drive.gain.cancelScheduledValues(now()); G.drive.gain.setValueAtTime(held ? 0 : 0.58, now()); } if (ctx && !offline && ctx.state === 'running') { const p = ctx.suspend(); if (p && p.catch) p.catch(() => {}); } }),
    resume: safe(() => { asleep = false; wake(); }), update: safe(update), sfx: safe(sfx),
    // state: menu, race, final, finish, roam (free drive; track is the light: harbour and ostby are night), chase (police), off.
    // { track, intensity 0..1, countdown: seconds until "go" (restarts a race piece so that its drop lands there) }
    music: safe((state, o) => {
      if (o && o.intensity !== undefined) inten = clamp(num(o.intensity, 0.5), 0, 1); const trk = o && TRACK_IDS.includes(o.track) ? o.track : track; if (!STATES.includes(state)) state = 'off';
      if (state !== 'race' && state !== 'final') sirenRace = false; if (state !== want && (state === 'menu' || state === 'finish' || state === 'off')) siren = -9;
      const cd = state === 'race' ? num(o && o.countdown, want === 'race' ? 0 : GRID) : 0; if (cd > 1) { cdown = cd; if (o && o.countdown) playing = ''; }
      want = state; track = trk; if (state === 'menu' || state === 'finish') { if (!shut) close(); } else if (state !== 'off') { if (shut) shutTill = -9; shut = false; if (cd > 1) shutTill = -9; } follow();
    }),
    // the pause menu: the music stays, far away behind a low-pass; the car falls silent. Use instead of suspend/resume
    pause: safe(on => { on = !!on; if (on === held) return; held = on; if (!G) return; const t = now(); if (on) pausedAt = t; else siren += t - pausedAt; if (on) endShots(); G.lp.frequency.cancelScheduledValues(t); G.lp.frequency.setTargetAtTime(on ? 380 : 18000, t, on ? 0.12 : 0.2); G.music.gain.setTargetAtTime(0.68 * musicVol * (on ? 0.6 : 1), t, 0.15); G.drive.gain.setTargetAtTime(on ? 0 : 0.58, t, 0.06); if (!on) wake(); }),
    // somebody leaves by a button: the street is silent at once and stays so while the curtain falls (or until the next race or drive begins)
    leave: safe(() => { if (G) { shutTill = now() + 1.5; hush(); endShots(); } }),
    titles: TITLES,
    // for tests: every sustained voice and street effect that still exists, with the gain it has right now all the way to the master
    voices: () => { const l = [], a = (k, g, out) => l.push({ k, g: g.gain.value * (out && out !== G.drive ? out.gain.value : 1) * G.drive.gain.value }); if (!G) return l; for (const k in vs) if (vs[k].s) a(k, vs[k].g, vs[k].out && vs[k].out.gain ? vs[k].out : null); for (const d of dying) a('~' + d.k, d.g, null); for (const q of shots) if (!KEEP.test(q.name)) l.push({ k: 'fx ' + q.name, g: q.g.gain.value }); return l; }, get buses() { return G; },
    // for tests: pump(time) fills an offline render
    pump: safe(pump), stats: () => ({ live: nLive + (G ? G.base : 0) + (song ? 1 : 0), music: song ? song.state : 'off', want, song: song ? songFor(song.state, song.track).song : '', key: song ? song.key : -1, paused: held, track, section: song ? song.section : '', intensity: inten, ready, worker: wkOk, samples: fxBank.size + loopBank.size, state: ctx ? ctx.state : 'none' }),
    get ctx() { return ctx; }, get muted() { return muted; },
  };
  if (!offline && typeof window !== 'undefined') window.STROM_AUDIO = api;   // for the tests
  return api;
}

// The same file runs once more as a worker, so that neither the sounds nor the band ever cost the game a frame.
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope && self.name === 'strom-audio') {
  let b = null; const jobs = warmList(true), sent = new Set(); let j = 0;
  const flush = (m, tag) => { for (const [k, v] of m) if (!sent.has(tag + k)) { sent.add(tag + k); postMessage([tag, k, v]); } };
  const work = () => { try { jobs[j](); } catch (e) { /* the page tries again when it needs it */ } j++; flush(fxBank, 'fx'); flush(loopBank, 'loop'); if (j < jobs.length) setTimeout(work, 0); else postMessage(['ready']); };
  self.onmessage = e => {
    const d = e.data; if (d.q === 'init') { b = new Band(d.sr); let k = 0; const br = breakList(), more = () => { try { if (k < DRUMS.length) drumOf(DRUMS[k], d.sr); else breakOf(br[k - DRUMS.length][0], d.sr, +br[k - DRUMS.length][1]); } catch (e) { } if (++k < DRUMS.length + br.length) setTimeout(more, 4); }; setTimeout(more, 0); }   // the drum kit and the breaks are made between two chunks, long before a race needs it
    else if (d.q === 'play') b.play(d.state, d.track, d.hard, d.opt);
    else if (d.q === 'need') { const p = []; let n = 0; for (let i = 0; i < 4; i++) { const k = b.render(d.inten); p.push([b.oL.slice(0, k), b.oR.slice(0, k)]); n += k; } const l = new Float32Array(n), r = new Float32Array(n); let o = 0; for (const [x, y] of p) { l.set(x, o); r.set(y, o); o += x.length; } postMessage(['m', d.id, l, r, b.section], [l.buffer, r.buffer]); }
  };
  postMessage(['hello']); setTimeout(work, 0);
}
export const SFX_NAMES = Object.keys(FX), TRACKS = TRACK_IDS, MUSIC_STATES = [...STATES, 'off'], CARS = Object.keys(CAR);
export const _test = { Band, SONGS, songFor, fx, loopData, loud, FX, LOOP, LOUD, SR };
