// Steering by tilting the phone like a wheel. Works from the direction of gravity as the screen sees it:
// the angle of "down" round the axis that points out of the glass. That angle is the same however far the phone is tipped back,
// in both landscapes and in portrait, and has no gimbal jumps. No three.js, no DOM in the maths: tiltSteer runs in node (test/tilt.mjs).
const R2D = 180 / Math.PI, cl = (v, a, b) => v < a ? a : v > b ? b : v, wrap = d => { d %= 360; return d > 180 ? d - 360 : d < -180 ? d + 360 : d; }, ss = (a, b, x) => { x = cl((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
// dead zone and curve; full: degrees of tilt for full lock at low speed, SENSE below makes it wider or narrower (Settings: Steering sensitivity); fast: how much wider the lock is at top speed
// powV: how much gentler the middle gets at top speed (added to pow), so that the same tilt gives less wheel the faster it goes; the full lock hardly moves (fast)
// far, farRate, farWait: held steady further out on a road the game knows is straight: the hands have moved to another place, the middle follows slowly
// slew: most steering a second; gone, fade: when the phone stops telling (Low Power Mode, a call), the wheel goes back to straight after this many seconds, over this many
// fmin, beta: One Euro filter (Hz at rest, Hz per degree per second); mend: how the neutral angle creeps back while the hands hold still near the middle: never while the car turns, nor in the 2.2 s after (straight = 0 starts the wait again), nor while the tilt is changing
// soft: the last part of the way to full lock is rounded off, so that the wheel does not run into a stop
export const TILT = { soft: .1, dead: 1.75, full: 29, pow: 1.56, powV: .16, fast: .035, v0: 14, v1: 50, far: 8, farRate: .12, farWait: 2.5, slew: 8, gone: .4, fade: .4, fmin: 2.4, beta: .09, dcut: 1.5, mendBand: 3.5, mendRate: .22, mendWait: 2.2, mendDx: 3, tau: .045 };
// the game tells the hands how fast the car goes and whether the road is straight (sim.js and roamsim.js write, Tilt reads)
export const FEEL = { v: 0, straight: -1 };
// Steering sensitivity, five steps: the tilt for full lock is this many times as wide, and a key or a held side takes this many times as long
export const SENSE = [1.35, 1.16, 1, .87, .76];
// ---------------------------------------------------------------- the one car of races and free drive (data/HANDLING.md has the targets, test/nfs.mjs measures them). Vehicles differ by their numbers only (DRIVE in sim.js: top, acc, grip, and lock, brk, mass)
// A tilt, a thumb or a key asks for a position of the steering wheel. hands: s, the wheel follows a tilt; rate: most locks a second; key: s to full lock and back for what is only on or off; tau: s, the body follows the wheel. A turn begins at once and ends when the hands end it: nothing in here turns the car by itself.
// lock: tightest circle when slow (m), yaw: fastest turn (rad/s), slideYaw, slideLat: the same with the handbrake; ask: sideways pull the full lock asks for, in grips of the tyres. The three are joined smoothly (lockAsk): much lock when slow, little at speed.
// limit, give, more: the tyres follow the wheel up to limit (in grips; 1.1 to 1.25 g for these cars). Past it each further bit of wheel gives only the share give, and less and less of it: the front washes wide, bit by bit
export const STEER = { hands: .026, rate: 16, key: [.27, .155], tau: .094, lock: 5, yaw: 2.2, ask: 1.9, slideYaw: 2.45, slideLat: 1.3, limit: .6, give: .6, more: 1.1 };
const EX = Math.exp, join = (a, b, c) => 1 / Math.cbrt(a * a * a + b * b * b + c * c * c);
// what the tyres make of an asked for sideways pull (both in grips), and back
export const wash = a => a <= STEER.limit ? a : STEER.limit + STEER.more * (1 - EX(-STEER.give * (a - STEER.limit) / STEER.more));
export const unwash = y => y <= STEER.limit ? y : STEER.limit - STEER.more / STEER.give * Math.log(Math.max(.02, 1 - (y - STEER.limit) / STEER.more));
// the most the tyres give, at full lock, in grips. (lat: the same for every steering help, kept as a list for the tests)
STEER.full = wash(STEER.ask); STEER.lat = [STEER.full, STEER.full, STEER.full];
// the curve (1/m) the full lock asks for at speed v with tyres of g m/s2
export const lockAsk = (v, g, lock = STEER.lock, yaw = STEER.yaw) => join(lock, v * v / (STEER.ask * g), v / yaw);
// the curve the car really takes with the wheel at sa (-1..1)
export const pathOf = (sa, v, g, lock, yaw) => { const k = Math.abs(sa) * lockAsk(v, g, lock, yaw), q = v * v / g, a = k * q; return Math.sign(sa) * (a > STEER.limit ? wash(a) / q : k); };
// where the wheel has to stand for the curve k (more than 1: past the lock)
export const wheelFor = (k, v, g, lock, yaw) => { const q = v * v / g, a = Math.abs(k) * q; return Math.sign(k) * (a > STEER.limit ? unwash(a) / q : Math.abs(k)) / lockAsk(v, g, lock, yaw); };
// the tightest curve at speed v with a sideways pull of at most g m/s2
export const lockAt = (v, g, yaw, lock) => pathOf(1, v, g / STEER.full, lock, yaw);
// sideways with the handbrake
export const slideAt = (v, g, lock = STEER.lock) => join(lock, v * v / (STEER.slideLat * g), v / STEER.slideYaw);
// the hands: a tilt is followed at once, a key or a thumb on a side turns the wheel at a steady pace and back a little faster. c.st: where the hands have the wheel. sense: SENSE, h: heavier vehicles, slower wheel
export function handle(c, steer, ana, dt, sense = 1, h = 1) {
  let to = steer; if (ana) c.key = steer; else { const k = c.key || 0, out = steer * k >= 0 && Math.abs(steer) > Math.abs(k), r = dt / (STEER.key[out ? 0 : 1] * sense * h), d = (steer * k < 0 ? 0 : steer) - k; to = c.key = Math.abs(d) <= r ? k + d : k + Math.sign(d) * r; }
  const m = STEER.rate * dt / h; c.st += cl((to - c.st) * (1 - EX(-dt / (STEER.hands * h))), -m, m); return c.st;
}
// the body follows the wheel. tight: lifting the gas or braking in a bend helps the nose in. c.ask, c.wash: what is asked of the tyres, and how much of it they cannot give, in grips
export function turnWheel(c, sa, v, g, dt, o) { const S = STEER; c.sa = cl(sa, -1, 1); const k = pathOf(c.sa, v, g, o?.lock, o?.yaw), a = Math.abs(c.sa) * lockAsk(v, g, o?.lock, o?.yaw) * v * v / g; c.ask = a; c.wash = a > S.limit ? a - wash(a) : 0; c.k += (k * (o?.tight || 1) - c.k) * (1 - EX(-dt / (S.tau * (o?.h || 1)))); }
// what a bend costs, the same for everybody. load 0..1: sideways pull against the most there is. The tyres that hold the car in the bend cannot push it as well (pullIn), and they rub: drag (m/s2 per m/s2 sideways), and slip for what the front washes wide. With the foot down the motor makes up for a part of that (cover).
// So with the foot down the speed stays or drops a little in a bend, and never rises more than on a straight
export const BEND = { from: .15, full: .85, drag: .013, slip: .05, cover: .5 };
export const pullIn = load => 1 - ss(BEND.from, BEND.full, load);
export const scrub = (v, lat, washed) => Math.abs(lat) * BEND.drag + washed * BEND.slip * Math.min(1.3, v / 40);
// the push that is left of the motor's in a bend, rubbing taken off. m: m/s2
export const pushIn = (m, load, rub) => { if (m <= 0) return m - rub; const p = m * pullIn(load); return p - rub + Math.min(BEND.cover * rub, m - p); };
// the motor: less and less push towards the top speed, and a short gap at each change of gear (at these shares of the car's own top speed). own: the car's top speed without Boost
export const GEAR = { at: [.17, .33, .51, .72], gap: .62, wide: .014, boost: 1.55, kick: 6, kickT: .4 };
export const motor = (v, acc, top, own, boost) => { let m = acc * (boost ? GEAR.boost : 1) * Math.max(-1, 1 - Math.pow(Math.max(0, v) / top, 2.1)); if (m > 0) { const x = v / own; for (const s of GEAR.at) { const d = (x - s) / (GEAR.wide * (1.05 - s * s)); if (d < 1 && d > -1) m *= 1 - GEAR.gap * (1 - d * d) ** 2; } } return m; };
// how high the motor sings, 0..1: it climbs in every gear and drops at the change
export const note = (v, own) => { const x = Math.abs(v) / own, A = GEAR.at; let i = 0; while (i < A.length && x > A[i]) i++; const lo = i ? A[i - 1] : 0, hi = A[i] ?? 1.15; return Math.min(1.05, x / 1.15 * (.84 + .34 * cl((x - lo) / (hi - lo), 0, 1))); };
// off the gas: m/s2
export const coast = v => 1.3 + .05 * Math.abs(v);
// touching a wall: the share of the speed that is left. into: the part of the speed that goes into the wall, 0..1
export const glance = into => Math.max(.06, 1 - .13 * Math.min(1, into / .1) - .76 * into);
// the body leans out of its path in a slide (c.phi), and comes back quicker than it went, without swinging past
export function yawOut(c, to, dt) { const w = c.D ? 5 : 8, z = c.D ? .85 : .95; c.phv = (c.phv || 0) + ((to - c.phi) * w * w - (c.phv || 0) * 2 * w * z) * dt; c.phi += c.phv * dt; }
export const slideBody = (D, st, v, loose) => D * (.24 + .34 * cl(.35 + .65 * st * D, 0, 1)) * Math.min(1, v / 18) * (loose ? 1.12 : 1);
export const SLIDE = { drag: 2.6, in: [.58, .5] };
// the brake pedal, for both sims: how hard (m/s2) at speed v when full strength is `full`. Softer at town speeds, and the last metre is eased so the car does not nod
export const brakeForce = (v, full) => Math.min(full * (.55 + .45 * ss(0, 14, v)), 2.5 + Math.max(0, v) * 3);
// degrees of tilt to steering -1..1. v: speed in m/s, sens: a place in a list T.full of old callers, k: SENSE. Number as T: old callers that pass their own table { dead, full, pow }
export function curve(deg, T = TILT, v = 0, sens = 1, k = 1) { const a = Math.abs(deg), q = cl((v - (T.v0 || 14)) / ((T.v1 || 55) - (T.v0 || 14)), 0, 1), f0 = typeof T.full === 'number' ? T.full : T.full[sens] ?? T.full[1], full = f0 * k * (1 + (T.fast || 0) * q); if (a <= T.dead) return 0; let y = Math.pow((a - T.dead) / (full - T.dead), T.pow + (T.powV || 0) * q); const s = T.soft || 0; if (y > 1 - s) y = y >= 1 + s ? 1 : y - (y - 1 + s) ** 2 / (4 * s || 1); return Math.sign(deg) * y; }
// the direction of "down" in the phone's own axes (x right, y to the top edge, z out of the glass) from what deviceorientation says
export function downOf(beta, gamma, o) { const b = beta / R2D, g = gamma / R2D; o[0] = Math.cos(b) * Math.sin(g); o[1] = -Math.sin(b); o[2] = -Math.cos(b) * Math.cos(g); return o; }
// "down" (any length) and how the picture is turned -> o[0] wheel angle in degrees (0: down is at the bottom of the picture, + right side down),
// o[1] how far the right hand edge dips, o[2] 0..1 how well the wheel angle is known (0: lying flat, where the dip steers instead), o[3] the part of gravity in the plane of the glass
export function wheel(dx, dy, dz, turn, o) { const l = Math.hypot(dx, dy, dz) || 1, t = turn / R2D, c = Math.cos(t), s = Math.sin(t), sx = (c * dx - s * dy) / l, sy = (s * dx + c * dy) / l, m = Math.hypot(sx, sy); o[0] = Math.atan2(sx, -sy) * R2D; o[1] = Math.asin(cl(sx, -1, 1)) * R2D; o[2] = ss(.10, .22, Math.abs(sy)); o[3] = m; return o; }
export const fresh = () => ({ t: -1, zero: 0, zf: 0, need: 1, x: 0, dx: 0, raw: 0, steer: 0, still: 0, turn: 0, n: 0, q: 1, deg: 0, inv: 1, sens: 1, v: 0, straight: -1, cn: 0, cs: 0, cc: 0, cf: 0 });
const W = [0, 0, 0, 0];
// samples: [{ t seconds, x, y, z (devicemotion accelerationIncludingGravity, or "down" from downOf with st.inv = 1), turn degrees }], oldest first.
// st.now (seconds, optional): the time the steering is asked for. st: from fresh(); st.inv -1 where the browser reports the push of the ground instead of the pull of the earth, st.sens 0..2, st.v m/s,
// st.need = 1 asks for a new neutral angle (taken as the mean of the next few samples). Returns the steering, also kept in st.steer.
export function tiltSteer(samples, st, T = TILT) {
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i], turn = s.turn || 0; wheel(s.x * st.inv, s.y * st.inv, s.z * st.inv, turn, W); if (turn !== st.turn && st.n) st.need = 1; st.turn = turn; const q = st.q = st.need ? W[2] : st.q + (W[2] - st.q) * Math.min(1, cl(s.t - st.t, .001, .1) * 5);
    // a new neutral: the mean over a sixth of a second, as a vector so that it also works across +-180
    if (st.need) { if (st.need === 1) { st.need = 2; st.cn = st.cs = st.cc = st.cf = 0; st.ct = s.t; } const r = W[0] / R2D; st.cs += Math.sin(r) * W[3]; st.cc += Math.cos(r) * W[3]; st.cf += W[1]; st.cq = (st.cn ? st.cq : 0) + W[2]; st.cn++; if (st.cn >= 3 && s.t - st.ct >= .16 || st.cn > 40) { st.zero = Math.atan2(st.cs, st.cc) * R2D; st.zf = st.cq / st.cn < .5 ? st.cf / st.cn : 0; st.need = 0; st.x = st.dx = st.raw = 0; st.still = 0; st.t = s.t; st.n = 1; st.steer = 0; st.deg = 0; } else { st.n++; st.t = s.t; } continue; }
    const raw = q * wrap(W[0] - st.zero) + (1 - q) * (W[1] - st.zf), dt = cl(s.t - st.t, .001, .1); st.t = s.t; st.n++;
    // One Euro: calm for the tremble of a hand, quick when the hand really moves
    const ad = 1 - Math.exp(-dt * 6.2832 * T.dcut), d = (raw - st.raw) / dt; st.raw = raw; st.dx += (d - st.dx) * ad; st.sl = (st.sl || 0) + (st.dx - (st.sl || 0)) * Math.min(1, dt * 4); /* on the way somewhere, or only trembling */ const fc = (T.fmin + T.beta * Math.abs(st.dx)) * (.45 + .55 * q), a = 1 - Math.exp(-dt * 6.2832 * fc); st.x += (raw - st.x) * a;
    // held still close to the middle (and the road is straight and the car not turning, where the game knows): that is the new middle, slowly
    if (Math.abs(st.x) < T.mendBand && Math.abs(st.dx) < 12 && Math.abs(st.sl) < T.mendDx && st.straight !== 0) { st.still += dt; if (st.still > T.mendWait) { const m = st.x * (1 - Math.exp(-dt * T.mendRate)); st.zero = wrap(st.zero + m * q); st.zf += m * (1 - q); st.x -= m; st.raw -= m; } } else if (st.straight === 1 && Math.abs(st.x) < T.far && Math.abs(st.dx) < 7) { st.still += dt; if (st.still > T.farWait) { const m = st.x * (1 - Math.exp(-dt * T.farRate)); st.zero = wrap(st.zero + m * q); st.zf += m * (1 - q); st.x -= m; st.raw -= m; } } else st.still = 0;
    st.deg = st.x;
  }
  let w = st.need ? 0 : curve(st.deg, T, st.v, st.sens, st.k || 1);
  if (st.now !== undefined && st.n) { const age = st.now - st.t; if (age > T.gone) w *= Math.max(0, 1 - (age - T.gone) / T.fade); const d = T.slew * cl(st.now - (st.lt ?? st.now), 0, .1); st.lt = st.now; if (!st.need) w = cl(w, st.steer - d, st.steer + d); }
  return st.steer = w;
}
// The phone itself. main.js makes one, calls early() and tap(); input.js reads it and asks for a new middle with centre()
export class Tilt {
  constructor() {
    this.live = false; this.state = 'off'; this.sens = 2; this.st = fresh(); this.q = []; this.pool = []; this.d = [0, 0, 0]; this.mo = 0; this.agree = 0; this.has = typeof DeviceOrientationEvent !== 'undefined' && matchMedia('(pointer:coarse)').matches; const now = () => performance.now() / 1000, turn = () => screen.orientation?.angle ?? window.orientation ?? 0;
    const put = (x, y, z) => { if (this.q.length > 30) this.pool.push(this.q.shift()); const s = this.pool.pop() || { t: 0, x: 0, y: 0, z: 0, turn: 0 }; s.t = now(); s.x = x; s.y = y; s.z = z; s.turn = turn(); this.q.push(s); this.live = true; this.state = 'live'; };
    // iPhones report the pull of the earth, the others the push of the ground. Start from the kind of phone, and let the orientation event settle it
    this.st.inv = typeof navigator !== 'undefined' && (/iP(hone|ad|od)/.test(navigator.userAgent) || /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? 1 : -1;
    this.onM = e => { const g = e.accelerationIncludingGravity; if (!g || g.x == null || g.y == null || g.z == null || !(Math.abs(g.x) + Math.abs(g.y) + Math.abs(g.z) > 1)) return; this.mo = now(); this.gx = g.x; this.gy = g.y; this.gz = g.z; put(g.x, g.y, g.z); };
    this.onO = e => { if (e.beta == null || e.gamma == null) return; const d = downOf(e.beta, e.gamma, this.d); if (now() - this.mo < .3) { if (Math.abs(this.agree) < 40) { this.agree += Math.sign(d[0] * this.gx + d[1] * this.gy + d[2] * this.gz); if (Math.abs(this.agree) >= 12) { const v = Math.sign(this.agree); if (v !== this.st.inv) { this.st.inv = v; this.st.need = 1; } } } return; } const i = this.st.inv; put(d[0] * i, d[1] * i, d[2] * i); };
  }
  // before anything heavy is loaded: Claude asks once whether this page may feel the phone move, and reloads it after a yes
  async early() { if (!this.has || !window.claude?.use) return; const slow = ms => new Promise(r => setTimeout(r, ms)); try { const p = await Promise.race([window.claude.use('permissions'), slow(2500)]); if (!p) return; const s = await Promise.race([p.state?.('motion'), slow(1200)]); this.perm = s; if (s === 'unavailable' || s === 'denied') { this.state = 'none'; return; } if (s && s !== 'granted') await p.request(['motion']); } catch { this.state = 'none'; } }
  // from a tap: iPhones ask here, once for both kinds of event
  async tap() { if (!this.has || this.started) return; this.started = true; try { const D = window.DeviceOrientationEvent, M = window.DeviceMotionEvent; let ok = true; if (M?.requestPermission) { try { ok = await M.requestPermission() === 'granted'; } catch { } } if (D.requestPermission) { const r = await D.requestPermission(); if (r !== 'granted' && !ok) { this.state = 'none'; return; } } } catch { this.state = 'none'; return; } addEventListener('devicemotion', this.onM); addEventListener('deviceorientation', this.onO); setTimeout(() => { if (!this.live) this.state = 'none'; }, 1500); }
  // how far the phone is turned against straight ahead, in radians, for a level horizon: nothing when it has stopped telling
  get turned() { const st = this.st; return !this.live || st.need || performance.now() / 1000 - st.t > .5 ? 0 : cl(st.deg, -40, 40) / R2D; }
  // the way the phone is held now is straight ahead
  centre() { this.st.need = 1; }
  read() { const st = this.st; st.k = SENSE[this.sens] ?? 1; st.v = FEEL.v; st.straight = FEEL.straight; st.now = performance.now() / 1000; const v = cl(tiltSteer(this.q, st), -.999, .999); while (this.q.length) this.pool.push(this.q.pop()); return Math.abs(v) < .004 ? 0 : v; }
}
// kept for old tests: the dip of the right hand edge from beta and gamma
export function lean(beta, gamma, turn) { const d = downOf(beta, gamma, [0, 0, 0]), t = turn / R2D; return Math.asin(cl(Math.cos(t) * d[0] - Math.sin(t) * d[1], -1, 1)) * R2D; }
