// The driving. No drawing in here, so races can be run and measured without a screen.
import { Track, wrapA, lerp } from './track.js';
import { mulberry } from './config.js';
const cl = (v, a, b) => v < a ? a : v > b ? b : v, sgn = Math.sign, abs = Math.abs;
export const DT = 1 / 120;
// top m/s, acc m/s2, grip m/s2, drift: how much tighter it turns sideways, w weight, ch charge rate
export const DRIVE = {
  lyn: { top: 58.0, acc: 14.6, grip: 17.8, drift: 1.17, w: 1.55, ch: 1.0, hw: .93, hl: 2.05 },
  klit: { top: 56.5, acc: 14.9, grip: 17.0, drift: 1.17, w: 1.95, ch: 1.22, hw: .93, hl: 2.1 },
  fjord: { top: 61.5, acc: 13.6, grip: 17.0, drift: 1.14, w: 2.0, ch: .95, hw: .95, hl: 2.4 },
  rav: { top: 60.5, acc: 13.9, grip: 16.6, drift: 1.27, w: 1.6, ch: 1.12, hw: .97, hl: 2.15 },
  storm: { top: 59.5, acc: 14.2, grip: 17.3, drift: 1.16, w: 1.9, ch: 1.02, hw: .96, hl: 2.35 },
};
export const LEVEL = { easy: { g: 1.22, a: .94, t: .955 }, normal: { g: 1.62, a: 1.02, t: 1.0 }, hard: { g: 1.95, a: 1.08, t: 1.04 } };
export class Car {
  constructor(i, id, o = {}) { this.i = i; this.id = id; this.p = DRIVE[id]; this.name = o.name || id; this.color = o.color; this.human = !!o.human; this.pl = o.pl ?? -1; this.help = o.help ?? 1; Object.assign(this, { v: 0, a: 0, phi: 0, k: 0, D: 0, dt: 0, batt: .35, boost: 0, empty: false, spin: 0, s: 0, d: 0, y: 0, prog: 0, lap: 0, best: 0, lapT: 0, time: 0, done: false, place: i + 1, roll: 0, pitch: 0, heave: 0, hv: 0, brake: 0, slip: 0, draft: 0, load: 0, st: 0, off: 0, hits: 0, driftT: 0, air: 0, laps: [], ev: [] }); }
}
export class Race {
  constructor(track, cars, o = {}) {
    this.tr = track; this.cars = cars; this.t = -3.9; this.level = LEVEL[o.level || 'normal']; this.wet = track.cfg.wet; this.G = this.wet > .5 ? .90 : this.wet > .1 ? .97 : 1; this.order = cars.slice(); this.r = mulberry(o.seed || 7); this.q = {}; this.over = false; this.onEv = () => { };
    this.total = track.loop ? track.len * track.laps : track.finish - track.start; const n = track.n;
    cars.forEach((c, i) => { const hw = track.at(track.hw, track.start), back = 4 + i * 7.5 + 2.3, d = (i % 2 ? 1 : -1) * hw * .42, p = track.pos(track.start - back, d); Object.assign(c, { x: p.x, z: p.z, y: p.y, a: p.h, s: (track.start - back + track.len) % track.len, d, prog: -back, i, hd: p.h }); c.ai = { bias: (this.r() - .5) * 1.4, nerve: .97 + this.r() * .05, show: this.r() < .75, t: 0 }; c.prof = track.profile(c.p.grip * this.G * (c.human ? .97 : this.level.g * c.ai.nerve) * 1.05, 14.5, c.p.top); });
  }
  ev(c, k, v) { this.onEv(c, k, v); }
  drive(c) { // the rivals, and a player's car after the finish
    const T = this.tr, look = 6 + c.v * .40, s = c.s, L = this.level; let td = T.at(T.rl, s + look) * .92 + c.ai.bias; const lead = c.lead;
    for (const o of this.cars) if (o !== c) { let g = o.prog - c.prog; if (g > 0 && g < 5 + c.v * .55 && abs(o.d - c.d) < 2.3 && o.v < c.v + 3) { const L0 = T.at(T.lim[0], o.s), R0 = T.at(T.lim[1], o.s); const l = o.d + L0, r = R0 - o.d; td = l > r ? Math.min(td, o.d - 2.5) : Math.max(td, o.d + 2.5); } }
    const lo = -T.at(T.lim[0], s + look) + 1.35, hi = T.at(T.lim[1], s + look) - 1.35; td = cl(td, lo, hi); const p = T.pos(s + look, td, this.q), al = wrapA(Math.atan2(p.x - c.x, -(p.z - c.z)) - c.a), kd = 2 * Math.sin(al) / look; const G = c.p.grip * this.G * 1.03, km = Math.min(1 / 6.5, G / Math.max(9, c.v * c.v)); let vt = lerp(1, this.pace(c), 1) * T.at(c.prof, s + c.v * .10); const o = c.in; o.brake = c.v > vt + 1.2; o.gas = c.v < vt + .4 ? 1 : 0; o.boost = false; const kr = abs(T.at(T.rk, s + 5 + c.v * .35));
    if (!c.D) { o.steer = cl(kd / km, -1, 1); o.drift = c.ai.show && c.v > 13 && kr > .030 && abs(o.steer) > .75; if (o.drift) o.brake = false; }
    else { const u = kd * c.D / (G * c.p.drift / Math.max(60, c.v * c.v)); o.steer = cl((u - .60) / .52, -1, 1) * c.D; o.drift = u > .28 && c.dt < 4.5; }
    if (c.batt > .5 && kr < .006 && abs(T.at(T.rk, s + 60)) < .01 && c.v > 20 && c.prog > 30) c.ai.b = 1; if (c.ai.show && this.t < 3 && this.t > .5) c.ai.b = 1; if (c.batt < .06 || kr > .02) c.ai.b = 0; o.boost = !!c.ai.b; return o;
  }
  pace(c) { if (c.human) return 1; let h = -1e9; for (const o of this.cars) if (o.human && !o.done) h = Math.max(h, o.prog); if (h < -1e8) return 1; let g = h - c.prog; g -= cl(g, -45, 25); return 1 + cl(g / 600, -.07, .10); }
  step(inputs) {
    const dt = DT, T = this.tr; this.t += dt; const go = this.t >= 0;
    for (const c of this.cars) {
      const I = c.human && !c.done ? inputs[c.pl] : null; c.in ??= { steer: 0, drift: false, brake: false, boost: false, gas: 1 }; const u = I ? Object.assign(c.in, { steer: I.steer, drift: I.drift, brake: I.brake, boost: I.boost, gas: 1 }) : this.drive(c);
      if (I && u.drift && abs(u.steer) < .16 && !c.D) u.brake = true; if (!go) { u.gas = 0; u.drift = u.brake = u.boost = false; c.st += (u.steer - c.st) * Math.min(1, dt * 9); c.v = 0; c.load = Math.max(0, Math.min(1, (this.t + 1) * .6)); continue; }
      const P = c.p, bump = c.human ? 1 : this.level.a * lerp(1, this.pace(c), 1.2), G = P.grip * this.G * 1.03; if (c.done) u.gas *= .55;
      c.st += (u.steer - c.st) * Math.min(1, dt * (abs(u.steer) > abs(c.st) ? 9 : 13)); const st = c.st, v2 = Math.max(9, c.v * c.v);
      // into and out of a slide: hold drift (or brake) and steer
      const want = u.drift || (u.brake && abs(u.steer) > .45 && c.human); if (!c.D && want && abs(u.steer) > .22 && c.v > 10) { c.D = sgn(u.steer); c.dt = 0; this.ev(c, 'drift'); } if (c.D) { c.dt += dt; if (!want || c.v < 7) { if (c.dt > .7) this.ev(c, 'driftEnd', c.dt); c.D = 0; } }
      // slipstream
      let dr = 0; for (const o of this.cars) if (o !== c) { const g = o.prog - c.prog; if (g > 4.5 && g < 24 && abs(o.d - c.d) < 1.5) dr = Math.max(dr, 1 - (g - 4.5) / 26); } c.draft += ((dr && c.v > 20 ? dr : 0) - c.draft) * Math.min(1, dt * 3);
      // battery
      const wantB = u.boost && !c.empty && c.batt > .01; if (!u.boost) c.empty = false; if (wantB) { if (!c.boost) this.ev(c, 'boostOn'); c.batt = Math.max(0, c.batt - dt * .27); if (c.batt <= .01) { c.empty = true; this.ev(c, 'boostEmpty'); } } c.boost = wantB ? 1 : 0; const b0 = c.batt; c.batt = Math.min(1, c.batt + dt * P.ch * ((c.D ? .06 + .30 * Math.min(1, abs(c.phi) / .5) : 0) + c.draft * .10 + (u.brake && c.v > 8 ? .10 : 0) + .008)); if (b0 < 1 && c.batt === 1 && c.human) this.ev(c, 'regenFull');
      // forward
      const top = P.top * (c.human ? 1 : this.level.t * lerp(1, this.pace(c), 1)) * (c.boost ? 1.17 : 1) * (1 + c.draft * .05); let ac = u.gas * P.acc * bump * (c.boost ? 1.55 : 1) * Math.max(-1, 1 - Math.pow(c.v / top, 2.1)); if (c.D) ac = ac * .80 - 1.0; if (u.brake) ac = c.D ? ac - 6 : -17.5; if (!u.gas && !u.brake) ac -= 3.2; ac += c.draft * 1.6; const sl = T.slope(c.s); ac -= sl * 6 * sgn(Math.cos(c.a - (c.hr ?? c.a))); c.load += ((u.brake ? -1 : u.gas ? cl(ac / 12 + .25, .15, 1) : -.3) - c.load) * Math.min(1, dt * 10);
      // the path it takes
      const hr = T.head(c.s + c.v * .10), e = wrapA(c.a - hr); let kt;
      if (c.D) { const Gd = G * P.drift; kt = c.D * Math.min(1 / 7.2, Gd / v2) * cl(.60 + .52 * st * c.D, .06, 1.14); }
      else kt = st * Math.min(1 / 6.3, G / v2) * (c.v < 6 ? c.v / 6 : 1);
      if (I && c.help > 0) { const kr = T.at(T.k, c.s + c.v * .16), h = c.help * (1 - .45 * abs(st)); const edge = c.d / Math.max(1, T.at(T.lim[c.d > 0 ? 1 : 0], c.s)); kt += h * cl((c.D ? .22 : .50) * kr - e * (c.D ? .010 : .032) * Math.min(1, c.v / 12) - (abs(edge) > .55 ? (edge - sgn(edge) * .55) * .020 : 0), -.8 * G / v2, .8 * G / v2); }
      c.k += (kt - c.k) * Math.min(1, dt * (c.D ? 6.5 : 9)); const lat = c.k * c.v * c.v; c.lat = lat; ac -= abs(lat) * (c.D ? .012 : .055) + (c.D ? cl(c.v / 21 - 1, 0, 1.2) * 8.5 * (.35 + .65 * abs(st)) : 0) + (c.rub > 0 ? 19 : 0); c.rub = Math.max(0, (c.rub || 0) - dt); c.v = Math.max(0, c.v + ac * dt); c.a += c.k * c.v * dt; c.off = Math.max(0, c.off - dt);
      const pt = c.D ? c.D * (.24 + .34 * cl(.35 + .65 * st * c.D, 0, 1)) * Math.min(1, c.v / 19) * (P.drift > 1.2 ? 1.16 : 1) : cl(lat / G, -1, 1) * .055; const pr = c.D ? 4.6 : 3.9; c.phv = (c.phv || 0) + ((pt - c.phi) * pr * pr - (c.phv || 0) * 2 * pr * .82) * dt; c.phi += c.phv * dt;
      const vx = Math.sin(c.a) * c.v, vz = -Math.cos(c.a) * c.v; c.x += vx * dt; c.z += vz * dt; this.place_(c); this.wall(c);
      c.slip = lerp(c.slip, cl((abs(c.phi) - .10) * 2.4 + (u.brake && c.v > 6 ? .25 : 0) + (c.boost && c.v < 14 ? .5 : 0) + (u.gas && c.v < 9 && c.v > .5 ? .55 : 0), 0, 1), Math.min(1, dt * 12)); c.brake = u.brake || (!u.gas && c.v > 3) ? 1 : 0; c.spin += c.v * dt / .35; c.lapT += dt; if (!c.done) c.time = this.t;
      // body on its springs
      const sf = T.sf[T.i(Math.round(c.s / 2))], rough = (sf ? .010 : .003) * Math.min(1, c.v / 25); c.surf = sf; c.hv += ((-c.heave) * 190 - c.hv * 15 + (this.r() - .5) * rough * 5200) * dt; c.heave = cl(c.heave + c.hv * dt, -.05, .05); c.roll += (cl(lat / G, -1.2, 1.2) * -.052 - c.roll) * Math.min(1, dt * 6); c.pitch += (cl(ac / 15, -1.2, 1) * .022 - c.pitch) * Math.min(1, dt * 6);
    }
    if (go) this.bumpCars(); this.rank();
  }
  place_(c) { const T = this.tr, n = T.near(c.x, c.z, c.s, this.q2 ??= {}, 10); let ds = n.s - c.s; if (T.loop) { if (ds > T.len / 2) ds -= T.len; if (ds < -T.len / 2) ds += T.len; } c.prog += ds; c.s = n.s; c.d = n.d; c.hr = n.h; c.y = n.y; c.hd = c.a + c.phi; }
  wall(c) {
    const T = this.tr, q = wrapA(c.a + c.phi - c.hr), ex = Math.min(1.75, c.p.hw * abs(Math.cos(q)) + c.p.hl * abs(Math.sin(q)) * .82), sd = c.d > 0 ? 1 : 0, L = T.at(T.lim[sd], c.s) - ex, over = abs(c.d) - L; const e = wrapA(c.a - c.hr); if (abs(e) > 1.15) { c.a = c.hr + sgn(e) * 1.15; c.k = 0; }
    if (over <= 0) return; const sg = sd ? 1 : -1, o = T.pos(c.s, sg * L, this.q); c.x += (o.x - c.x) * Math.min(1, over > .6 ? 1 : .5); c.z += (o.z - c.z) * Math.min(1, over > .6 ? 1 : .5); c.d = sg * L; const vn = c.v * Math.sin(e) * sg; let vt = c.v * Math.cos(e);
    if (vn > 0) { const hard = vn; vt = Math.max(vt - hard * .95 - (c.off ? 0 : .6), vt * .45); c.rub = .16; const back = -Math.min(hard * .30 + .5, 4.5); const nv = Math.hypot(vt, back); c.a = c.hr + Math.atan2(back * sg, Math.max(.1, vt)); c.v = nv; c.k *= .2; if (hard > 1.6 && !c.off) { this.ev(c, hard > 6 ? 'bumpHard' : 'wall', hard); c.off = .25; c.hits++; } else if (!c.off) { this.ev(c, 'scrape', hard); c.off = .12; } if (hard > 7) c.D = 0; c.hv -= hard * .02; }
  }
  bumpCars() {
    const C = this.cars; for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) { const a = C[i], b = C[j]; if (abs(a.x - b.x) > 6 || abs(a.z - b.z) > 6) continue; let best = 0, nx = 0, nz = 0; for (const p of [-1.2, 0, 1.2]) for (const q of [-1.2, 0, 1.2]) { const dx = b.x + Math.sin(b.hd) * q - a.x - Math.sin(a.hd) * p, dz = b.z - Math.cos(b.hd) * q - a.z + Math.cos(a.hd) * p, d = Math.hypot(dx, dz), o = 1.94 - d; if (o > best) { best = o; nx = dx / (d || 1); nz = dz / (d || 1); } } if (best <= 0) continue;
      const wa = b.p.w / (a.p.w + b.p.w), wb = 1 - wa; a.x -= nx * best * wa * .6; a.z -= nz * best * wa * .6; b.x += nx * best * wb * .6; b.z += nz * best * wb * .6; const V = c => [Math.sin(c.a) * c.v, -Math.cos(c.a) * c.v], va = V(a), vb = V(b), rv = (va[0] - vb[0]) * nx + (va[1] - vb[1]) * nz; if (rv > 0) { const J = rv * 1.25; const put = (c, v, s) => { v[0] += nx * J * s; v[1] += nz * J * s; const n = Math.hypot(v[0], v[1]); if (n > .5) { const h = Math.atan2(v[0], -v[1]); c.a = c.a + cl(wrapA(h - c.a), -.35, .35); } c.v = Math.min(n, c.v + 4); }; put(a, va, -wa); put(b, vb, wb); if (rv > .9 && !a.off && !b.off) { const h = rv > 5 ? 'bumpHard' : 'bumpSoft'; if (a.human) this.ev(a, h, rv); else if (b.human) this.ev(b, h, rv); a.off = b.off = .25; } } this.place_(a); this.place_(b); this.wall(a); this.wall(b); }
  }
  rank() {
    const T = this.tr; for (const c of this.cars) if (!c.done && this.t > 0) { const lap = T.loop ? Math.floor(Math.max(0, c.prog) / T.len) : 0; if (lap > c.lap) { c.lap = lap; c.laps.push(c.lapT); if (!c.best || c.lapT < c.best) c.best = c.lapT; c.lapT = 0; if (c.prog < this.total) this.ev(c, lap === T.laps - 1 ? 'finalLap' : 'lap', c.laps.at(-1)); } if (c.prog >= this.total) { c.done = true; c.time = this.t; this.fin = (this.fin || 0) + 1; c.finish = this.fin; if (!T.loop) { c.laps.push(c.time); c.best = c.time; } this.ev(c, 'finish', c.finish); } }
    this.order.sort((a, b) => (a.finish || 99) - (b.finish || 99) || b.prog - a.prog); this.order.forEach((c, i) => { if (c.place !== i + 1) { if (c.human && this.t > 2 && !c.done) this.ev(c, c.place > i + 1 ? 'pass' : 'overtaken'); c.place = i + 1; } }); this.over = this.cars.every(c => !c.human || c.done);
  }
  estimate(c) { if (c.done) return c.time; const v = Math.max(18, c.prog / Math.max(1, this.t)); return this.t + (this.total - c.prog) / v; }
}
export { Track };
// stand-ins for people: they see late, steer roughly and drift when a corner looks sharp
export class Fake { constructor(skill, seed, help = true) { this.k = skill; this.r = mulberry(seed); this.o = { steer: 0, drift: false, brake: false, boost: false }; this.t = 0; }
  read(race, c) { this.t -= DT; if (this.t > 0) return this.o; const T = race.tr, k = this.k; this.t = .05 + .16 * (1 - k); const look = 9 + c.v * (.40 + .12 * k), p = T.pos(c.s + look, T.at(T.rl, c.s + look) * (.3 + .5 * k), this.q ??= {}), al = wrapA(Math.atan2(p.x - c.x, -(p.z - c.z)) - c.a) + (this.r() - .5) * .10 * (1 - k); let s = cl(al * 3.6, -1, 1); if (this.keys !== false) s = abs(s) < .22 ? 0 : sgn(s) * (abs(s) < .5 && this.r() < .5 ? 0 : 1); const kr = T.at(T.k, c.s + 8 + c.v * .42), akr = abs(kr); const vs = Math.sqrt(c.p.grip * 1.15 / Math.max(.002, akr)); const o = this.o; o.steer = s; o.drift = (c.D ? abs(T.at(T.k, c.s + 4)) > .012 || akr > .02 : akr > .024 && c.v > 13); if (o.drift && !c.D && !s) o.steer = sgn(kr); o.brake = c.v > vs * (1.18 + .25 * (1 - k)); o.boost = c.batt > .3 && akr < .008 || (c.boost && akr < .012 && c.batt > .02); return o; } }
