// The police in free drive: two guards who come after you when you have asked for it, and who can be lost.
// Knocking somebody over is the worst: one witness is enough. Every further one brings the second car, a road block and a longer search, and all of it is on the bill.
import { CarView } from './view.js';
import { Drive } from './roamsim.js';
import { Car } from './sim.js';
const cl = (v, a, b) => Math.max(a, Math.min(b, v)), wr = a => Math.atan2(Math.sin(a), Math.cos(a)), PI = Math.PI;
export const LOSE = 6, LONG = 100, FINE = { base: 800, person: 1500, pram: 6000 }, WHY = { speed: 'Speeding', dents: 'Reckless driving', run: 'Hit and run', pram: 'Pram hit', theft: 'Car taken' };
export class Watch {
  constructor(R) {
    this.R = R; this.on = false; this.t = 0; this.heat = 0; this.rest = 0; this.bad = 0; this.hits = this.prams = 0; this.call = this.tip = this.blk = 0; this.tx = this.tz = 0; this.lose = LOSE; this.kind = 'speed'; const x = R.x, g = x.guard(); this.U = [0, 1].map(i => {
      const D = new Drive({ ...new Car(0, g.id, {}).p }, R.S, R.W, R.ground, R.S.J.box); D.posts = R.D.posts; D.assist = 0; D.c.i = i; D.c.guard = true; D.ev = () => { }; const v = new CarView(x.cars, g.id, g.color, 1, x.g.scene, false, 11 + i, g.tune); v.m.root.visible = false; D.c.len = v.dims.l / 2; D.c.name = 'Unit ' + (i + 1); return { D, c: D.c, v, on: false, u: { steer: 0, gas: 0, brake: 0, slide: false, boost: false, top: 40, auto: false }, st: 0, bk: 0, r: null, rt: 0, wait: 0, hold: 0, hx: 0, hz: 0, sees: false, pan: 0 };
    });
  }
  dispose() { this.clear(); for (const u of this.U) u.v.dispose(this.R.x.g.scene); }
  clear() { this.hits = this.prams = 0; for (const u of this.U) if (u.on) u.wait = 1; this.call = this.tip = this.blk = 0; if (this.on) { this.on = false; this.R.task('', 0, 'w'); } this.show(false); for (const u of this.U) { u.on = false; if (!u.taken) u.v.m.root.visible = false; } }
  show(on) { const e = document.getElementById('rheat'); if (e && e.hidden === on) e.hidden = !on; }
  // reasons to call them: a speed camera at over 130, or three hard knocks at other people's cars in half a minute
  speed(v) { if (v >= 130) this.start('That was over 130. The police are coming', 'speed'); }
  hit(v) { if (this.on || v < 4) return; this.bad = Math.min(3, this.bad + 1); if (this.bad >= 2.4) { this.bad = 0; this.start('Too many dents. The police are coming', 'dents'); } }
  // somebody was knocked over at (x, z). A pram, or anybody who saw it: they come at once. Nobody about: it is found and reported after a while, unless you are far away by then
  struck(x, z, who, pram) {
    if (pram) this.prams++; else this.hits++; if (this.on) { const was = this.kind; this.kind = this.prams ? 'pram' : 'run'; this.more(was); return; } this.kind = this.prams ? 'pram' : 'run'; if (pram || this.hits > 1 || this.R.town?.seen(x, z, who)) { this.tip = 0; if (!(this.call > 0)) this.call = 1.1; } else if (!(this.tip > 0) && !(this.call > 0)) { this.tip = 9; this.tx = x; this.tz = z; }
  }
  // a car taken at (x, z). lvl 0: a parked one, it only counts when somebody sees it; 1: with somebody at the wheel (who), as bad as hit and run; 2: one of their own
  stolen(x, z, who, lvl) {
    const seen = lvl > 1 || this.R.town?.seen(x, z, who); if (!lvl) { if (seen && !this.on) { this.bad = Math.min(3, this.bad + .9); if (this.bad >= 2.4) { this.bad = 0; this.kind = 'theft'; this.call = 1.4; } else this.R.say('Somebody saw that', 1.8); } return; }
    if (this.on) { this.lose = Math.min(14, this.lose + (lvl > 1 ? 4 : 2)); this.heat = Math.min(.9, this.heat * .5 + .08); return; } this.kind = 'theft'; if (seen) { this.tip = 0; if (!(this.call > 0)) this.call = 1.6; } else if (!(this.tip > 0) && !(this.call > 0)) { this.tip = 9; this.tx = x; this.tz = z; }
  }
  // it gets worse while they are after you
  more(was) { this.lose = Math.min(14, this.lose + 2); this.heat = Math.min(.9, this.heat + .08); const u = this.U[1]; if (!u.on) u.wait = Math.min(u.wait, 9); if (this.hits + 2 * this.prams > 1 && !(this.blk > 0) && !this.U.some(q => q.hold > 0)) this.blk = 1.8; this.R.say(was === 'run' || was === 'pram' ? 'They call for more cars' : 'Now it is hit and run', 2); }
  // the second car stands across the street a good way ahead of you, where you cannot see it arrive
  block() {
    const R = this.R, c = R.car, u = this.U[1], S = R.S, o = this.bo ??= {}, r = S.near(c.x, c.z, Math.sin(c.a), -Math.cos(c.a), 18, this.r1 ??= { ...S.r }); if (!r || R.foot || c.v < 3 || u.on && u.d < 60) return false;
    for (let d = 150; d > 84; d -= 11) { S.ahead(r, d, o, 0); if (o.end || R.W.at(o.x, o.z) < 1.6) continue; const l = Math.hypot(o.x - c.x, o.z - c.z); if (l < 74 || l < 112 && this.free(o.x, o.z, c.x, c.z) || R.town.cars.some(q => q.on && (q.x - o.x) ** 2 + (q.z - o.z) ** 2 < 60)) continue; u.D.put(o.x, o.z, Math.atan2(o.hx, -o.hz) + PI / 2 + .25, o.e?.br ? 99 : undefined); u.c.v = 0; u.on = true; u.st = u.bk = u.rt = 0; u.r = null; u.back = 0; u.hold = 16; u.hx = o.hx; u.hz = o.hz; u.v.m.root.visible = true; R.say('Road block ahead', 1.8); return true; } return false;
  }
  start(why, kind = 'speed') {
    const run = kind === 'run' || kind === 'pram' || kind === 'theft'; if (run) this.rest = 0;
    const R = this.R; if (this.on || this.rest > 0 || R.foot && !run || R.photo) return false; this.kind = kind; this.lose = LOSE + (run ? Math.min(8, 2 * (this.hits + 2 * this.prams)) : 0); this.on = true; this.soft = R.x.easy() ? .65 : 1; this.t = 0; this.heat = 0; this.gone = 0; this.lv = 0; this.sir = .6; this.U[0].wait = 1.2; this.U[1].wait = run && this.hits + 2 * this.prams < 2 ? 1e9 : run ? 13 : 9; this.blk = run && this.hits + 2 * this.prams > 1 ? 4 : 0; // the second car first tries to get in front of you, and joins the chase if there is no place for that
    this.met = false; for (const u of this.U) { u.back = 0; u.hold = 0; } R.say(why, 3.2); R.x.sfx('siren'); return true;
  }
  // somewhere behind you or in a side street, out of the picture
  enter(u) {
    const R = this.R, c = R.foot || R.car, S = R.S; for (let k = 0; k < 26; k++) { const a = c.a + PI + (Math.random() - .5) * (k < 14 ? 1.5 : 4), d = 62 + Math.random() * 60, x = c.x + Math.sin(a) * d, z = c.z - Math.cos(a) * d, r = S.near(x, z, c.x - x, c.z - z, 26, this.r0 ??= { ...S.r }); if (!r || r.e.k > 2) continue; const p = R.fit(r); if (!p) continue; const dx = p.x - c.x, dz = p.z - c.z, al = dx * Math.sin(c.a) - dz * Math.cos(c.a), l = Math.hypot(dx, dz); if (l < 48 || al > 20 && this.free(p.x, p.z, c.x, c.z)) continue; u.D.put(p.x, p.z, p.a, p.up); u.c.v = Math.min(24, 8 + c.v * .6); u.c.batt = 1; u.on = true; u.st = u.bk = 0; u.r = null; u.rt = 0; u.v.m.root.visible = true; return true; } return false;
  }
  free(x, z, X, Z) { const l = Math.hypot(X - x, Z - z), W = this.R.W; for (let d = 2; d < l - 1;) { const w = W.at(x + (X - x) * d / l, z + (Z - z) * d / l); if (w < .3) return false; d += Math.max(1.4, w * .8); } return true; }
  step(dt) {
    const R = this.R, c = R.car, f = R.foot, T = R.town; this.bad = Math.max(0, this.bad - dt / 14); this.rest = Math.max(0, this.rest - dt); if (R.photo) return; if (!this.on) {
      if (this.tip > 0) { const f1 = f || c; this.tip -= dt; if (Math.hypot(f1.x - this.tx, f1.z - this.tz) > 150) { this.tip = 0; this.hits = 0; R.task('', 0, 'w'); R.say('Nobody saw it was you', 2); } else if (this.tip <= 0) { R.task('', 0, 'w'); this.call = .1; } else R.task(`Reported in ${Math.ceil(this.tip)}. Leave the area`, 2, 'w'); }
      if (this.call > 0 && (this.call -= dt) <= 0) this.start(this.kind === 'theft' ? 'You took a car. The police are coming' : this.kind === 'pram' ? 'You hit a pram. The police are coming' : 'You hit somebody. The police are coming', this.kind); return; }
    if (this.blk > 0 && (this.blk -= dt) <= 0 && !this.block()) this.blk = this.t < LONG ? 1.6 : 0; this.t += dt; const px = f ? f.x : c.x, pz = f ? f.z : c.z, pv = f ? 0 : Math.abs(c.v); let near = 999, sees = false;
    for (const u of this.U) {
      if (u.taken) continue; if (!u.on) { if ((u.wait -= dt) < 0) u.wait = this.enter(u) ? 0 : .7; continue; } const o = u.c, dx = px - o.x, dz = pz - o.z, d = Math.hypot(dx, dz); u.d = d; near = Math.min(near, d); if (((R.tick + o.i * 5) % 9) === 0) u.sees = d < 130 && this.free(o.x, o.z, px, pz); if (u.sees) sees = true; this.drive(u, dt, px, pz, pv, d, dx, dz);
      // whoever is left far behind gives up and comes back from another street, as long as somebody still sees you
      if (this.t < LONG && !(u.hold > 0) && (d > 210 && this.U.some(q => q !== u && q.on && q.sees) || d > 130 && !u.sees && !this.met)) { if (this.met) u.back++; u.on = false; u.v.m.root.visible = false; u.wait = 1.5; }
    }
    this.near = near; if (near < 42 && sees) this.met = true; const up = this.U.some(u => u.on); if (!up && !this.met && this.t < 14) { R.task(this.tag() + 'The police are coming', 2, 'w'); return; }
    // boxed in: close to you while you stand still or crawl
    this.heat = cl(this.heat + (near < 8.5 ? dt * (pv < 5 ? .13 : pv < 11 ? .02 : -.03) * this.soft : -dt * (near > 20 ? .24 : .1)), 0, 1); const lv = this.heat > .75 ? 2 : this.heat > .4 ? 1 : 0; if (lv > this.lv) { R.say(lv > 1 ? 'They have you' : 'Watch your back', 1.2); } this.lv = lv; this.show(true); const b = document.getElementById('rheat'); b.firstChild.style.transform = `scaleX(${this.heat.toFixed(3)})`; b.classList.toggle('hot', this.heat > .6);
    this.gone = up && !this.met && this.t < 35 ? 0 : !sees && near > 38 || near > 165 ? this.gone + dt : Math.max(0, this.gone - dt * 3); const left = Math.ceil(this.lose - this.gone); R.task(this.gone > .4 ? `Out of sight. ${left}` : `${this.tag()}Lose them, ${near < 99 ? Math.round(near) + ' m' : '100+ m'}`, this.gone > .4 ? 3 : lv ? 2 : 1, 'w');
    if ((this.sir -= dt) < 0) { this.sir = 2.0; if (near < 140) { const u = this.U.reduce((a, q) => q.on && (!a || q.d < a.d) ? q : a, null); if (u) { const X = u.c.x - px, Z = u.c.z - pz; R.x.sfx('siren', { vol: cl(1.1 / (1 + near * .045), .06, .8), pan: cl((X * Math.cos(R.va) + Z * Math.sin(R.va)) / (near + 4), -1, 1) }); } } }
    if (R.taxi?.ride?.kind === 'thrill') R.taxi.joy(5 * dt);
    if (this.heat >= 1) this.end(false); else if (this.gone >= this.lose && this.t > 8 || this.t > LONG + 30) this.end(true);
  }
  // why they are after you
  tag() { const n = this.hits; return (this.kind === 'run' && n > 1 ? `${n} people hit` : WHY[this.kind]) + '. '; }
  drive(u, dt, px, pz, pv, d, dx, dz) {
    if (u.hold > 0) { u.hold -= dt; const o = u.c; if (dx * u.hx + dz * u.hz > 5 || Math.abs(o.v) + Math.abs(o.kx) + Math.abs(o.kz) > .4 || u.sees && pv < 1.5 && d < 40) u.hold = 0; else return; } // stands across the street until you are past, or have run into it
    const R = this.R, D = u.D, o = u.c, I = u.u, c = R.car; let X, Z, bend = 0; if (u.sees || d < 14) { const l = Math.min(1.1, d / (o.v + 14)); X = px + Math.sin(c.a) * c.v * l; Z = pz - Math.cos(c.a) * c.v * l; if (d < 26 && pv > 8 && !R.foot) { const s = o.i ? 1 : -1, w = 1.7; X += Math.cos(c.a) * w * s; Z += Math.sin(c.a) * w * s; } u.r = null; u.rt = 0; } else {
      if ((u.rt -= dt) < 0) { u.rt = .8 + o.i * .13; const p = R.taxi.path(o.x, o.z, px, pz, Math.sin(o.a), -Math.cos(o.a)); u.r = p ? p.p : null; } const P = u.r; if (P) { let bi = 0, bd = 1e9; for (let i = 0; i < P.length; i += 2) { const e = (P[i] - o.x) ** 2 + (P[i + 1] - o.z) ** 2; if (e < bd) { bd = e; bi = i; } } const at = L => { let j = bi, a = 0; while (j > 0 && a < L) { a += Math.hypot(P[j - 2] - P[j], P[j - 1] - P[j + 1]); j -= 2; } return j; }; const j = at(6 + o.v * .5), q = at(12 + o.v * 1.5); X = P[j]; Z = P[j + 1]; bend = Math.abs(wr(Math.atan2(P[q] - X, -(P[q + 1] - Z)) - o.a)); if (q === j) bend = 0; } else { X = px; Z = pz; } }
    const e = wr(Math.atan2(X - o.x, -(Z - o.z)) - o.a), ae = Math.abs(e); u.st = Math.abs(o.v) < 1.4 && d > 7 ? u.st + dt : 0; if (u.st > 1.1 && u.bk <= 0) { u.bk = 1.3; u.n = (u.n || 0) + 1; if (u.n > 3 && d > 30) { u.n = 0; u.on = false; u.v.m.root.visible = false; u.wait = 1; return; } } if (o.v > 10) u.n = 0;
    if (u.bk > 0) { u.bk -= dt; I.steer = -Math.sign(e || 1); I.gas = 0; I.brake = 1; I.slide = I.boost = false; if (u.bk <= 0) { o.v = 0; o.stopT = 0; } } else {
      const want = Math.min(ae > 1.2 ? 7 : ae > .6 ? 12 : ae > .32 ? 20 : 60, bend > 1.0 ? 11 : bend > .55 ? 17 : bend > .3 ? 26 : 60, d < 9 ? Math.max(pv + 2.5, 5) : d < 30 ? pv + 5 : d < 80 ? Math.max(23, pv + 6) : Math.max(28, pv + 10)) - (this.soft < 1 ? 2.5 : 0); I.steer = cl(e * 2.4, -1, 1); I.gas = o.v < want ? 1 : 0; I.brake = o.v > want + 3 ? 1 : 0; I.top = 56; I.slide = ae > .5 && o.v > 13; I.boost = d > 70 && ae < .15 && bend < .2; if (d < 6.5 && pv < 2) { I.gas = 0; I.brake = o.v > .4 ? 1 : 0; } }
    // what is in their way: you, the traffic, each other
    const L = D.dyn; L.length = 0; const body = (q, l, w, off = 260) => { const X = q.x - o.x, Z = q.z - o.z; if (X * X + Z * Z > off || Math.abs(q.y - o.y) > 3) return; for (const k of [-1, 0, 1]) L.push(q.x + Math.sin(q.a) * (l - w) * k, q.z - Math.cos(q.a) * (l - w) * k, w - .06, 'car'); }; for (const q of this.U) if (q !== u && q.on) body(q.c, 2.3, .95); if (R.town) for (const q of R.town.cars) if (q.on) body(q, q.len || 2.2, q.hw || .93, 160);
    const n = Math.max(1, Math.round(dt * 90)); for (let i = 0; i < n; i++) D.step(I, dt / n);
  }
  // the player's car and theirs meet as two bodies with a mass: Roam.bodies hands them to the drive
  end(won) {
    const R = this.R, x = R.x, t = this.t; this.on = false; this.show(false); R.task('', 0, 'w'); this.rest = 25; const n = this.hits, m = this.prams; this.hits = this.prams = this.blk = 0; if (won && n + m) { R.say('You got away, this time', 3); for (const u of this.U) { u.on = false; u.v.m.root.visible = false; } } else if (won) { const kr = Math.round((600 + Math.min(120, t) * 25) / 50) * 50; x.prize(kr); x.sfx('win'); R.say(`You got away, +${kr} kr`, 3); for (const u of this.U) { u.on = false; u.v.m.root.visible = false; } } else { const kr = Math.min(x.money(), FINE.base + FINE.person * n + FINE.pram * m); x.prize(-kr); x.sfx('lose'); R.say(!kr ? 'Boxed in' : m ? `Caught. ${kr} kr fine, a pram hit` : n ? `Caught. ${kr} kr fine, ${n} hit` : `Boxed in. That cost ${kr} kr`, 3.8); R.cruise = false; setTimeout(() => x.veil(() => this.clear()), 2200); }
  }
  draw(dt, night) { for (const u of this.U) if (u.on) u.v.sync(u.c, u.tl ??= { slope: () => u.c.sl }, dt, Math.max(.35, night)); }
}
