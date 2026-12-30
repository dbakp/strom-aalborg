// Any car in the street is yours if it stands still: parked ones, one at a red light, a police car, the bus. The drive (js/roamsim.js) is told what it is driving through one set of numbers, P below.
// Your own car stays where you left it, and what you take stays where you leave it, for a while.
import * as THREE from '../lib/three.module.min.js';
import { DRIVE } from './sim.js';
import { UP } from './streets.js';
import { body, size, MASS } from './crash.js';
const { abs, sin, cos, hypot, atan2, max, min, PI } = Math, wrap = a => atan2(sin(a), cos(a)), IDS = ['lyn', 'klit', 'fjord', 'rav', 'storm'];
// what the drive and the camera read of a vehicle, as D.p, D.c.p and car.p (all the same object). The first eight are those of the cars of the garage (js/sim.js DRIVE).
//   top m/s, acc m/s2, grip m/s2 sideways, drift, w (weight against other cars in a race), ch how fast the boost fills, hw and hl half width and half length in metres
// and, where the garage cars have nothing (undefined: as ever):
//   mass kg; lock: radius of the tightest circle in m; brk: share of the usual braking; cam: how much further back the camera stands; up: how much higher; door: where the driver gets in, metres ahead of the middle; big: too long for the co-driver of the easy steering, it is driven the sporty way
const f = (id, top, acc, grip, o) => ({ ...DRIVE[id], top: DRIVE[id].top * top, acc: DRIVE[id].acc * acc, grip: DRIVE[id].grip * grip, ...o });
export const CLASS = {
  lyn: ['Small car', f('lyn', .74, .62, .84, { mass: 1450 })], klit: ['Off-roader', f('klit', .76, .64, .80, { mass: 1950 })], fjord: ['Saloon', f('fjord', .82, .74, .86, { mass: 2000 })], rav: ['Sports car', f('rav', .95, .94, .95, { mass: 1600 })], storm: ['Estate car', f('storm', .80, .72, .86, { mass: 2050 })],
  taxi: ['Taxi', f('fjord', .84, .78, .88, { mass: 2000 })], police: ['Police car', f('storm', 1.05, 1.06, 1.04, { mass: 2000 })],
  van: ['Van', f('storm', .66, .50, .66, { w: 2.6, drift: 1.05, mass: 2600, hw: 1.0, hl: 2.85, lock: 6.4, brk: .85, cam: 1.22, up: .55, door: .9 })],
  bus: ['City bus', f('storm', .42, .28, .42, { w: 7, drift: 1, mass: 12000, hw: 1.27, hl: 6, lock: 10.5, brk: .62, cam: 2.15, up: 2.1, door: 4.9, big: true })],
};
const kindOf = o => o.kind === 'van' || o.kind === 'bus' || o.kind === 'taxi' || o.kind === 'police' ? o.kind : o.id;
// a car of the town with you in it: it looks to js/roam.js like js/view.js CarView, and is drawn with the traffic (js/fleet.js), close up, with its room and its glass
class Shell {
  constructor() { this.dims = { l: 4, w: 1.8, h: 1.5 }; this.m = { root: new THREE.Object3D(), glow: null }; this.st = { boost: 0 }; this.s = null; }
  use(s, d) { this.s = s; this.dims.l = d.len * 2; this.dims.w = d.hw * 2; this.dims.h = d.h; return this; }
  sync(c, tr, dt) { const s = this.s; c.neon = null; s.x = c.x; s.y = c.y + .02; s.z = c.z; s.a = c.hd; s.v = c.v; s.brake = c.brake; s.steer = (c.D ? -c.phi * .9 + c.st * .12 : c.st * .5 / (1 + abs(c.v) * .035)) * .9; s.spin = c.spin; s.blink = s.haz ? 2 : abs(c.st || 0) > .55 && abs(c.v) > .5 && abs(c.v) < 14 ? c.st > 0 ? 1 : -1 : 0; }
  dispose() { }
}
export class Ride {
  constructor(R) {
    this.R = R; this.shell = new Shell(); this.V = Array.from({ length: 5 }, (_, i) => ({ on: false, i, kind: 'car', id: 'lyn', color: 0, x: 0, y: 0, z: 0, a: 0, v: 0, steer: 0, brake: 0, blink: 0, spin: 0, len: 2.2, hl: 2.2, hw: .93, pn: 0, idle: false, t: 0, it: null, solid: true, haz: false }));
    this.L = [...R.town.cars, ...this.V]; this.own = null; this.cur = null; this.u = null; this.pick = { t: '', o: null, x: 0, z: 0, a: 0, hl: 0, hw: 0, name: '', d: 0 }; this.E = new THREE.Matrix4(); this.up = new THREE.Vector3(0, 1, 0); this.qt = new THREE.Quaternion(); this.one = new THREE.Vector3(1, 1, 1); this.ps = Array.from({ length: 7 }, () => ({ x: 0, y: 0, z: 0, a: 0, v: 0, hw: .93, hl: 2.2, solid: true }));
  }
  // a new drive begins: everything as the garage left it
  reset() { const R = this.R; for (const s of this.V) { s.on = s.idle = false; s.it = null; } this.own = this.cur = this.u = null; for (const u of R.watch?.U || []) u.taken = false; this.tame(R.D); }
  // back in your own car without a word: before the race, the garage, the end
  home() { const R = this.R; if (this.own) { if (this.own.it) R.parkOut(this.own.it); R.view = this.own.view; this.set(this.own.p, 'car'); this.own = null; } for (const s of this.V) { if (s.it) R.parkOut(s.it); s.it = null; s.on = s.idle = false; } if (this.u) { this.u.taken = false; this.u.v.m.root.visible = false; this.u = null; } this.cur = null; }
  get kind() { return this.cur ? kindOf(this.cur) : 'own'; }
  fare() { return !this.cur || this.cur.kind === 'taxi'; }
  // the numbers of a vehicle go into the drive
  set(p, kind) { const D = this.R.D, c = D.c; D.p = c.p = p; c.hw = p.hw; c.hl = p.hl; D.me = body(kind, p.hl, p.hw, p.mass || MASS.car); c.neon = null; }
  // What a long or heavy vehicle does differently, laid round the drive's own step so that js/roamsim.js needs to know nothing of it: the tightest circle, softer brakes, and circles against walls at its real ends
  tame(D) {
    if (D.tame) return; D.tame = 1; const step = D.step; D.step = function (u, dt = 1 / 120) {
      const p = this.p, c = this.c; if (!p.lock) return step.call(this, u, dt); const a0 = c.a, v0 = c.v; step.call(this, u, dt); const m = abs(c.v) * dt / p.lock * (1 + Math.min(1, abs(c.v) / 30) * .2) + 1e-6, d = wrap(c.a - a0); if (abs(d) > m && !c.kw) { c.a = a0 + (d < 0 ? -m : m); c.hd = c.a + c.phi; c.hr = c.a; c.k = Math.max(-1 / p.lock, Math.min(1 / p.lock, c.k)); }
      if (u.brake && v0 > 1 && c.v < v0 && !c.hitT) c.v = v0 + (c.v - v0) * (p.brk || 1); if (p.hl > 2.5) for (const q of [p.hl - p.hw, -(p.hl - p.hw), p.hl / 2, -p.hl / 2]) { const s = sin(c.hd), g = -cos(c.hd), x = c.x + s * q, z = c.z + g * q, r = p.hw + .06, w = this.W.at(x, z); if (w < r) { const n = this.W.grad(x, z, this.g2), k = min(r - w, .3), t = (n[0] * -g + n[1] * s) * (q > 0 ? 1 : -1); c.x += n[0] * k; c.z += n[1] * k; c.a += t * k * .12; if (abs(c.v) > 1.5) c.v *= 1 - min(.5, dt * (1 + 5 * abs(n[0] * s + n[1] * g))); if (r - w > .06 && abs(c.v) > 2 && !c.off) { this.ev('scrape', abs(c.v) * .4, 'wall'); c.off = .3; } } }
    };
  }
  // ---- what stands near enough to get into. fills this.pick, returns it or null. Distances are to the side of the body
  gap(x, z, o, a, hl, hw) { const dx = x - o.x, dz = z - o.z, s = sin(a), g = -cos(a); return hypot(max(0, abs(dx * s + dz * g) - hl), max(0, abs(dz * s - dx * g) - hw)); }
  near(x, z, R0 = 3) {
    const R = this.R, P = this.pick; P.t = ''; P.d = R0; const y = R.foot ? R.foot.y : R.car.y, see = (t, o, a, hl, hw, oy, k) => { if (abs(o.x - x) > 10 || abs(o.z - z) > 10 || abs((oy ?? y) - y) > 2.6) return; const d = this.gap(x, z, o, a, hl, hw) - k; if (d < P.d) { P.d = d; P.t = t; P.o = o; P.x = o.x; P.z = o.z; P.a = a; P.hl = hl; P.hw = hw; } };
    const c = R.car; see('car', c, c.a, c.p.hl, c.p.hw, c.y, .5); if (this.own) { const q = this.own.c; see('own', q, q.a, this.own.p.hl, this.own.p.hw, q.y, .5); } for (const s of this.V) if (s.on && s.idle) see('slot', s, s.a, s.hl, s.hw, s.y, .2);
    for (const m of R.town.cars) if (m.on && m.v < .6 && m.kind !== 'sweep') see('traffic', m, m.a, m.hl, m.hw, m.y, 0); for (const u of R.watch.U) if (u.on && abs(u.c.v) < 1.6) see('police', u.c, u.c.a, 2.35, .95, u.c.y, 0);
    if (R.pg) { const cx = Math.floor(x / 16), cz = Math.floor(z / 16); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const A = R.pg.get((cx + i + 512) * 1024 + cz + j + 512); if (A) for (let k = 0; k < A.length; k++) { const b = A[k]; if (!b.o.slot && !b.live) see('park', b, b.a, b.hl, b.hw, b.o.m.elements[13], 0); } } }
    if (!P.t) return null; const o = P.o; P.name = P.t === 'own' || P.t === 'car' && !this.cur ? 'Your car' : CLASS[P.t === 'police' || P.t === 'car' && this.cur.kind === 'police' ? 'police' : P.t === 'park' ? IDS[o.o.id] || 'van' : kindOf(P.t === 'car' ? this.cur : o)][0]; return P;
  }
  // get into it: true when the drive now sits in another vehicle than before (js/roam.js then walks to its door)
  take(P) {
    const R = this.R; if (!P || P.t === 'car' || R.photo) return false; const t = P.t, o = P.o; if (t === 'own') { this.leave(); this.back(); return true; } let s = null;
    if (t === 'police') { const u = R.watch.U.find(u => u.c === o); this.leave(); u.on = false; u.taken = true; u.wait = 1e9; this.u = u; R.view = u.v; this.cur = this.pol ??= { kind: 'police', id: 'storm' }; this.set(CLASS.police[1], 'guard'); this.put(o.x, o.y, o.z, o.a); R.view.m.root.visible = true; R.watch.stolen(o.x, o.z, null, 2); this.heard(); return true; }
    if (t === 'slot') { s = o; this.leave(); R.parkOut(s.it); s.it = null; s.idle = false; }
    else { this.leave(); s = this.slot(); s.on = true; s.idle = s.haz = false; s.it = null; s.spin = s.steer = 0; s.t = 0;
      if (t === 'park') { const p = o.o, e = p.m.elements, van = !IDS[p.id]; s.kind = van ? 'van' : 'car'; s.id = van ? 'fjord' : IDS[p.id]; s.color = p.c.getHex(); s.pn = p.n; s.x = p.x; s.z = p.z; s.y = e[13]; s.a = -atan2(e[8], e[10]); this.drop(p); R.watch.stolen(s.x, s.z, null, 0); }
      else { const i = R.town.cars.indexOf(o); s.kind = o.kind; s.id = o.id; s.color = o.color; s.pn = (i * 7 + (o.color ?? 0) % 13) % 56 + 56 * ((Math.imul(i * 31 + ((o.color ?? 0) & 4095) + 7, 0x9E3779B1) >>> 8) % 392); s.x = o.x; s.z = o.z; s.y = o.y; s.a = o.a; s.spin = o.spin; R.town.off(o); this.driver(s); } R.fleet.adopt(R.town.cars.length + s.i, s); }
    const id = kindOf(s), K = CLASS[id], F = R.fleet.dims[s.kind === 'van' || s.kind === 'bus' ? s.kind : s.id], p = K[1]; s.hl = s.len = p.hl; s.hw = p.hw; this.cur = s; R.view = this.shell.use(s, F); this.set(p, s.kind); this.put(s.x, s.y, s.z, s.a); this.heard(); return true;
  }
  put(x, y, z, a) { const R = this.R, D = R.D, c = D.c, k = c.km; D.put(x, z, a, y - R.ground(x, z) > 2.2 ? UP : undefined); c.km = k; c.brake = c.boost = c.spin = 0; c.batt = max(c.batt, .5); c.hw = D.p.hw; c.hl = D.p.hl; c.len = R.view.dims.l / 2; c.empty = false; R.cruise = false; R.acc = 0; R.stopped = null; R.view.sync(c, R.tl, 1 / 60, R.lt.night); }
  heard() { const R = this.R, k = this.kind; R.x.audio()?.setCar?.(0, !this.cur ? R.gid : k === 'police' ? 'storm' : k === 'van' || k === 'bus' || k === 'taxi' ? 'fjord' : k); R.fresh2 = 1; if (R.taxi.ride && !this.fare()) R.taxi.stop(0); if (!this.fare()) { R.taxi.offers.length = 0; } R.bus?.took(); }
  // what you drove last stays where it is
  leave() {
    const R = this.R, c = R.car; if (this.cur) { const s = this.cur; if (s.kind !== 'police') { s.idle = true; s.t = 0; s.x = c.x; s.z = c.z; s.y = c.y; s.a = c.a; s.v = s.brake = s.blink = 0; s.haz = false; s.it = this.item(s.x, s.y, s.z, s.a, s.kind, s.hl, s.hw, CLASS[kindOf(s)][1].mass); s.it.slot = s; } else { const u = this.u; u.c.x = c.x; u.c.y = c.y; u.c.z = c.z; u.c.a = u.c.hd = u.c.hr = c.a; u.c.v = 0; u.left = 1; } this.cur = null; return; }
    if (this.own) return; const v = R.view, k = Object.assign({}, c, { v: 0, st: 0, phi: 0, D: 0, brake: 0, boost: 0, roll: 0, pitch: 0, heave: 0, h: 0, bank: 0 }); this.own = { c: k, view: v, p: R.D.p, it: this.item(c.x, c.y, c.z, c.a, 'parked', c.p.hl, c.p.hw, 1800) }; this.own.it.slot = this.own; v.sync(k, R.tl, 1, 0);
  }
  back() { const R = this.R, o = this.own; R.parkOut(o.it); this.own = null; R.view = o.view; this.set(o.p, 'car'); this.put(o.c.x, o.c.y, o.c.z, o.c.a); this.heard(); }
  // as a parked car: it can be pushed, and people walk round it
  item(x, y, z, a, kind, hl, hw, mass) { const R = this.R, m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(this.up, -a), this.one), it = { x, z, m }; R.parkIn(it); size(it.b, kind, hl, hw, mass); return it; }
  // a car of the parking list goes out of it, at once
  drop(p) { const R = this.R, P = R.x.props, cut = L => { const i = L ? L.indexOf(p) : -1; if (i >= 0) L.splice(i, 1); return i >= 0; }; R.parkOut(p); if (!cut(R.fine.park)) for (const t of R.wd.t.values()) if (t.thing && cut(t.thing.park)) break; cut(P.parkOn); p.m.elements[13] = -500; p.z += 1e5; R.wd.dirty = true; }
  slot() { let b = null, bv = -1; const c = this.R.foot || this.R.car; for (const s of this.V) { if (!s.on) return s; if (!s.idle) continue; const v = hypot(s.x - c.x, s.z - c.z) + s.t * .5; if (v > bv) { bv = v; b = s; } } if (b.it) this.R.parkOut(b.it); b.it = null; return b; }
  // whoever sat in it gets out, says what they think of it, and is off to the pavement
  driver(s) {
    const R = this.R, T = R.town, r = T.r; let p = T.idle(); if (!p) { let d = 0; for (const q of T.people) { const e = (q.x - s.x) ** 2 + (q.z - s.z) ** 2; if (q.st !== 6 && e > d) { d = e; p = q; } } T.rise(p); } T.fresh(p); for (let k = 0; k < 12; k++) { T.who(p, false); if (!T.pram?.(p.seed) && !T.kid?.(p.seed)) break; } p.on = true; p.kid = false; const al = s.kind === 'bus' ? 4.9 : s.kind === 'van' ? .9 : .1; const f = R.foot; let sd = s.kind === 'bus' ? 1 : f && (f.x - s.x) * cos(s.a) + (f.z - s.z) * sin(s.a) < 0 ? 1 : -1; const at = k => [s.x + sin(s.a) * al + cos(s.a) * (s.hw + .6) * k, s.z - cos(s.a) * al + sin(s.a) * (s.hw + .6) * k]; let q = at(sd); if (T.solid(...q) < .4) q = at(sd = -sd); // out on the side where you do not stand
    p.x = p.cx = q[0]; p.z = p.cz = q[1]; p.y = R.ground(p.x, p.z, s.y); p.a = s.a + PI / 2 * sd; p.cool = 40; p.wit = true; p.sp = 1.6; let bx = 0, bz = 0, bd = -1; for (let k = 0; k < 14; k++) { const a = s.a + PI / 2 * sd + (k & 1 ? 1 : -1) * (k >> 1) * .32, D = 9 + (k % 3) * 3, X = p.x + sin(a) * D, Z = p.z - cos(a) * D; let ok = true; for (let d = 1; d <= D && ok; d += 1) if (T.solid(p.x + sin(a) * d, p.z - cos(a) * d) < .5) ok = false; if (!ok) continue; const v = (T.net.road(X, Z) ? 0 : 5) - k * .1; if (v > bd) { bd = v; bx = X; bz = Z; } }
    if (bd >= 0) { p.hurry = 2.7 + r() * .9; T.go(p, bx, bz, atan2(s.x - bx, -(s.z - bz)), r() < .5 ? 'phone' : 'point', 7 + r() * 6); } else T.stay(p, 'point', 6, atan2(s.x - p.x, -(s.z - p.z))); T.ev('shout', p.x, p.z, p); R.x.sfx('hey', { vol: .8 }); R.speak(['Hey! That is mine!', 'Hey! I was sitting there!', 'Excuse me?!', 'Hey! Come back!'][r() * 4 | 0], 2.4); this.last = p; R.watch.stolen(s.x, s.z, p, 1);
  }
  // ---- every frame
  step(dt) {
    const R = this.R, c = R.foot || R.car, own = this.own; for (const s of this.V) { if (!s.idle) continue; s.t += dt; const b = s.it.b; if (b.live) { const e = s.it.m.elements; s.x = b.x; s.z = b.z; s.y = e[13]; s.a = -atan2(e[8], e[10]); } const d = hypot(s.x - c.x, s.z - c.z); if (d > 330 && s.t > 45 || d > 700) { R.parkOut(s.it); s.it = null; s.on = s.idle = false; } }
    if (own?.it.b.live) { const b = own.it.b, e = own.it.m.elements, k = own.c; k.x = b.x; k.z = b.z; k.y = e[13]; k.a = k.hd = k.hr = -atan2(e[8], e[10]); k.roll = b.rl; k.pitch = b.pt; own.view.sync(k, R.tl, dt, 0); }
    const u = this.u; if (u && this.cur?.kind !== 'police' && hypot(u.c.x - c.x, u.c.z - c.z) > 170) { u.taken = false; u.left = 0; u.wait = 2; u.v.m.root.visible = false; this.u = null; }
  }
  // what the traffic has to know of: it goes round them
  bodies(P) { const R = this.R, c = R.foot || R.car; let n = 0; const put = (o, hl, hw) => { if (n < 7 && abs(o.x - c.x) + abs(o.z - c.z) < 190) { const q = this.ps[n++]; q.x = o.x; q.y = o.y; q.z = o.z; q.a = o.a; q.hl = hl; q.hw = hw; P.push(q); } }; if (this.own) put(this.own.c, this.own.p.hl, this.own.p.hw); for (const s of this.V) if (s.on && s.idle) put(s, s.hl, s.hw); if (this.u && this.cur?.kind !== 'police') put(this.u.c, 2.35, .96); }
}
