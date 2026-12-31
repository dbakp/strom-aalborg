// The time of day in free drive. The six lights of the game stand at their hours on a dial, with their mirror images at dawn, and every number between two of them is worked out here:
// the way of the sun, colours, haze, exposure, wet streets. Cheap numbers go to the chip every frame, the pictures of the sky, the light on all surfaces and the far shadows
// follow in small pieces (js/gfx.js skyLive, bakeStep), and nothing is translated or built while you drive. Races keep the light they were given.
import { TRACKS } from './config.js';
import { AIR } from './gfx.js';
const { abs, sqrt, min, max, exp, log, PI, sin, cos } = Math, cl = (v, a, b) => v < a ? a : v > b ? b : v, ss = (a, b, v) => { v = cl((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
// hour, light, where the sun stands: heading in degrees and height. 0: no sun, the moon of the night
export const KEYS = [[0, 'harbour', 0], [4.5, 'harbour', 0], [5.4, 'ostby', 52, .15], [6.3, 'bridge', 60, .19], [7.4, 'vestby', 76, .32], [10.2, 'oldtown', 165, .476], [15, 'hills', 235, .504], [18.6, 'vestby', 291, .338], [20.2, 'bridge', 303, .191], [21.3, 'ostby', 309, .15], [22.3, 'harbour', 0], [24, 'harbour', 0]];
// where the six choices of the garage stand (js/roam.js LIGHTS)
export const TIMES = [23, 21.3, 20.2, 18.6, 10.2, 15];
export const ON = 20.75, OFF = 5.85; // the hour at which the lamps of the town come on, and go off
const MOON = [.42, .52, .34], M3 = ['zen', 'midA', 'midB', 'horA', 'horB', 'glow', 'cloudA', 'cloudB', 'sunCol', 'bnc'], NUM = ['wet', 'env', 'cl', 'haze', 'ao'], GR = ['sat', 'con', 'toe', 'bloom', 'thr', 'streak', 'vig', 'grn', 'skyRef'], G3 = ['lo', 'hi', 'hal'];
// a light with all it leaves unsaid written out (the same words as in js/gfx.js shade)
const full = p => { const n = p.night > .5, g = p.grade; return { ...p, cl: p.cl || 0, bnc: p.bnc || [0, 0, 0], fill: p.fill || [1, 1, 1, 0], ao: p.ao ?? .34, air: p.air || AIR, airC: p.airC || p.sunCol, grade: { ...g, vig: g.vig ?? (n ? .40 : .24), toe: g.toe ?? 0, grn: g.grn ?? (n ? .016 : .010), skyRef: g.skyRef ?? 1, hal: g.hal || (n ? [1.18, .95, .80] : [1.12, .98, .86]), bloom: g.bloom ?? (n ? .115 : .07), thr: g.thr ?? (n ? .9 : 1.7), streak: g.streak ?? (p.wet > .5 ? 1 : .6) } }; };
const F = {}; for (const [, k] of KEYS) F[k] ??= full(TRACKS[k]);
const copy = p => { const o = {}; for (const k in p) o[k] = Array.isArray(p[k]) ? p[k].slice() : p[k]; o.grade = { ...p.grade, lo: p.grade.lo.slice(), hi: p.grade.hi.slice(), hal: p.grade.hal.slice() }; return o; };
const mix3 = (o, a, b, s) => { for (let i = 0; i < o.length; i++) { const q = sqrt(a[i]), v = q + (sqrt(b[i]) - q) * s; o[i] = v * v; } }, lin = (a, b, s) => a + (b - a) * s, geo = (a, b, s) => exp(log(a) + (log(b) - log(a)) * s);
// the light at an hour, into L. Nothing is allocated. Returns which two lights it lies between and how far
export function lightAt(t, L) {
  t = cl(t, 0, 24); let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1][0] <= t) i++; const A = KEYS[i], B = KEYS[i + 1], a = F[A[1]], b = F[B[1]], w = (t - A[0]) / (B[0] - A[0]), s = w * w * (3 - 2 * w);
  for (const k of M3) mix3(L[k], a[k], b[k], s); for (const k of NUM) L[k] = lin(a[k], b[k], s); for (let j = 0; j < 4; j++) L.fill[j] = lin(a.fill[j], b.fill[j], s); for (let j = 0; j < 3; j++) { L.air[j] = lin(a.air[j], b.air[j], s); L.airC[j] = lin(a.airC[j], b.airC[j], s); }
  for (const k of GR) L.grade[k] = lin(a.grade[k], b.grade[k], s); for (const k of G3) for (let j = 0; j < 3; j++) L.grade[k][j] = lin(a.grade[k][j], b.grade[k][j], s); L.expo = geo(a.expo, b.expo, s); L.sunI = geo(a.sunI, b.sunI, s);
  // clouds and stars: with the first star another kind of cloud is drawn, so that changes once, half way, and the new sky comes through the old
  L.sky[0] = lin(a.sky[0], b.sky[0], s); L.sky[2] = lin(a.sky[2], b.sky[2], s); L.sky[1] = a.sky[1] > 0 && b.sky[1] > 0 ? lin(a.sky[1], b.sky[1], s) : s > .5 ? b.sky[1] * (b.sky[1] > 0 ? ss(.5, 1, s) * .8 + .2 : 1) : a.sky[1] * (a.sky[1] > 0 ? ss(.5, 0, s) * .8 + .2 : 1);
  // where it comes from. The sun sinks into the houses and only its glow stays; between dusk and the moon there is a moment without a direction, and there the two change places
  const sa = A[2], sb = B[2]; L.dark = 0; L.sky[3] = lin(a.sky[3], b.sky[3], s); if (a.sky[3] !== b.sky[3]) { const d = a.sky[3] ? w : 1 - w; L.sky[3] = 1 - ss(.15, .5, d); }
  if (sa && sb) { const h = lin(sa, sb, w) * PI / 180; let y = lin(A[3], B[3], w); if (a.sky[3] !== b.sky[3]) { const d = a.sky[3] ? w : 1 - w; y = lin(a.sky[3] ? A[3] : B[3], a.sky[3] ? B[3] : A[3], d) - .06 * sin(PI * d); } const r = sqrt(1 - y * y); L.sun[0] = sin(h) * r; L.sun[1] = y; L.sun[2] = -cos(h) * r; }
  else { const sun = sa && s < .5 ? A : sb && s >= .5 ? B : null; if (sun) { const h = sun[2] * PI / 180, r = sqrt(1 - sun[3] ** 2); L.sun[0] = sin(h) * r; L.sun[1] = sun[3]; L.sun[2] = -cos(h) * r; } else for (let j = 0; j < 3; j++) L.sun[j] = MOON[j];
    if (sa || sb) { const m = abs(2 * s - 1), q = m * m * (3 - 2 * m); L.dark = 1 - q; L.sunI *= q; for (let j = 0; j < 3; j++) { L.glow[j] *= q; const h = (L.horA[j] + L.horB[j]) / 2, d = (L.midA[j] + L.midB[j]) / 2; L.horA[j] = lin(h, L.horA[j], q); L.horB[j] = lin(h, L.horB[j], q); L.midA[j] = lin(d, L.midA[j], q); L.midB[j] = lin(d, L.midB[j], q); } } }
  let n = lin(a.night, b.night, s); if (t > OFF && t < ON) n = min(n, .30); else n = max(n, .56); L.lamps = n; L.pair = i; L.still = A[1] === B[1]; return L;
}
export const text = t => { let m = Math.round(t * 60); if (m > 1440) m -= 1440; return `${m / 60 < 10 ? '0' : ''}${m / 60 | 0}:${m % 60 < 10 ? '0' : ''}${m % 60}`; };
const now = () => { const d = new Date(); return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; };
export const PASS = ['Off', 'Slow', 'Real'];
export class Clock {
  // R: Roam. get and set: where the hour is kept with the rest of the game
  constructor(R, get, set) { this.R = R; this.get = get; this.put = set; const s = get(); this.t = this.to = TIMES[0]; this.mode = s?.m | 0; this.L = copy(F.harbour); this.L.night = 1; this.at = -9; this.skyT = -9; this.skyN = -9; this.fs = [0, 0, 0]; this.q = [0, 0, 0]; this.day = null; this.wait = 0; this.quiet = 9; this.wire(); }
  // the hour the game was left at, or that of the light chosen in the garage. li: which of the six the garage shows
  start(li) { const s = this.get(); let t = s && s.li === li ? s.t : TIMES[li]; if (this.mode === 2) t = now(); this.t = this.to = t; lightAt(t, this.L); this.L.night = this.L.lamps; this.at = this.skyT = t; this.skyN = this.L.night; this.day = null; this.show(); }
  // which of the six is nearest
  near() { let b = 0, d = 99; TIMES.forEach((t, i) => { let e = abs(t - this.to); if (e > 12) e = 24 - e; if (e < d) { d = e; b = i; } }); if (this.to < 5) b = 0; return b; }
  // the player says: this hour. It goes there within a second or two, the lamps take their time
  want(t) { this.to = cl(t, 0, 24); this.quiet = 0; if (this.mode === 2) this.pass(0); this.keep(); this.show(); }
  // at once, with all pictures: behind a curtain, or for a test
  jump(t) { this.t = this.to = t; lightAt(t, this.L); this.L.night = this.L.lamps; this.at = this.skyT = t; this.skyN = this.L.night; this.keep(); this.show(); }
  pass(m) { this.mode = m % 3; if (this.mode === 2) this.to = now(); this.quiet = 0; this.keep(); this.show(); }
  keep() { clearTimeout(this.kt); this.kt = setTimeout(() => this.put({ t: +this.to.toFixed(2), m: this.mode, li: this.near() }), 500); }
  // still: the game is paused. The light still goes to where the slider is, but no time passes
  step(dt, still) {
    if (dt <= 0) return; const R = this.R, g = R.x.g, L = this.L; dt = min(dt, .1); this.quiet += dt; if (!still && this.mode === 1) { this.to += dt / 60; if (this.to >= 24) { this.to -= 24; this.t -= 24; } if ((this.wait += dt) > 20) { this.wait = 0; this.keep(); } } else if (this.mode === 2) { if ((this.wait -= dt) < 0) { this.wait = 1; const t = now(); if (this.to - t > 12) this.t -= 24; this.to = t; } }
    let d = this.to - this.t; if (d > 16) { this.t += 24; d -= 24; } else if (d < -16) { this.t -= 24; d += 24; } this.t += abs(d) < .002 ? d : cl(d * (1 - exp(-dt * 3.2)), -9 * dt, 9 * dt); const t = this.t < 0 ? this.t + 24 : this.t > 24 ? this.t - 24 : this.t, fast = abs(d) > .02;
    if (abs(t - this.at) > 1e-4 || abs(L.night - L.lamps) > 1e-4) {
      this.at = t; const n = L.night; lightAt(t, L); L.night = n + cl(L.lamps - n, -.17 * dt, .17 * dt); // the lamps of a town come on one after another: some three seconds
      // the sun goes in steps of a fifth of a degree, or its near shadows would crawl
      const S = this.q, u = L.sun; if (S[0] * u[0] + S[1] * u[1] + S[2] * u[2] < .999994 || L.dark > 0) { S[0] = u[0]; S[1] = u[1]; S[2] = u[2]; } else { u[0] = S[0]; u[1] = S[1]; u[2] = S[2]; }
      g.shade(L); R.x.props.night(L.night); R.lamplit(L.expo); const day = L.night < (this.day ? .5 : .4); if (day !== this.day) { if (this.day !== null) R.x.audio()?.music('roam', { track: day ? 'hills' : 'harbour' }); this.day = day; } if (R.tick % 10 === 0) this.show(); }
    // the pictures: a new sky when the hour has moved two minutes under a finger, four while time passes, and once more when it has come to rest
    if (!g.sj && g.skyM < 0) { const e = abs(t - this.skyT), n = abs(L.night - this.skyN), rest = !fast && this.mode !== 1; if (n > .04 || e > 1e-3 && !(L.still && e < 1) && (rest ? e > (this.mode ? .07 : .001) : e > (fast ? .035 : .07)) || rest && n > .001) { this.skyT = t; this.skyN = L.night; g.skyAsk(fast || n > .02 ? .4 : 2.6); } } else g.skyLive(dt);
    if (!g.fj && L.night < .9 && (R.tick & 3) === 0) { const u = L.sun, f = this.fs, c = f[0] * u[0] + f[1] * u[1] + f[2] * u[2], q = L.dark > 0 && L.dark < 1; if (c < (fast ? .9995 : this.mode === 1 ? .99966 : .99999) && !q) { f[0] = u[0]; f[1] = u[1]; f[2] = u[2]; R.sunFar(!fast && this.mode !== 1); } }
    const kb = this.mode === 1 || this.quiet < 6; if (kb !== !!g.keepB && (kb || !g.sj)) { g.keepB = kb; if (!kb) { g.skyRest(); if (g.o.lean && g.farB && !g.fj) { g.farB.dispose(); g.farB.depthTexture?.dispose(); g.farB = null; } } } // while the hour moves the pictures on the way are kept, afterwards a phone lets them go
  }
  // the free drive ends: what only it needs goes
  off() { const g = this.R.x.g; this.open(false); g.sj = g.fj = null; g.keepB = false; g.skyM = -1; g.sky.material.uniforms.uSkyM.value = 0; g.sky.material.uniforms.tSky.value = g.sky.material.uniforms.tSky2.value = g.skyRT.texture; g.skyRest(); g.skyB?.dispose(); }
  sunNow() { const f = this.fs, u = this.L.sun, l = Math.hypot(...u) || 1; for (let i = 0; i < 3; i++) this.q[i] = f[i] = u[i] / l; }
  // ---- the slider: the same one in the pause menu and in the strip under the light button
  wire() {
    this.ui = []; for (const e of document.querySelectorAll('.tod')) { const r = e.querySelector('input'), o = e.querySelector('output'), b = [...e.querySelectorAll('.seg button')]; r.addEventListener('input', () => { this.want(r.value / 60); this.touch(); }); r.addEventListener('keydown', k => k.stopPropagation()); b.forEach((q, i) => q.addEventListener('click', () => { this.pass(i); this.R.x.sfx('ui'); this.touch(); })); this.ui.push([r, o, b]); } this.strip = document.getElementById('rclock');
  }
  touch() { if (this.strip.hidden) return; clearTimeout(this.ht); this.ht = setTimeout(() => this.open(false), 5200); }
  open(on = this.strip.hidden) { this.strip.hidden = !on; clearTimeout(this.ht); document.getElementById('rLight').setAttribute('aria-expanded', on); if (on) { this.show(); this.touch(); } }
  show() { const s = text(this.to), v = Math.round(this.to * 60); for (const [r, o, b] of this.ui) { if (o.textContent !== s) o.textContent = s; if (+r.value !== v) r.value = v; r.setAttribute('aria-valuetext', s); for (let i = 0; i < 3; i++) if (b[i].classList.contains('on') !== (i === this.mode)) { b[i].classList.toggle('on', i === this.mode); b[i].setAttribute('aria-pressed', i === this.mode); } } }
}

