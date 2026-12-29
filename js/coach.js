// The first race teaches by waiting: one thing at a time, ticked off when you have done it. The clock never runs slow for it (slow stays 1): before a sharp bend that felt like being braked.
export class Coach {
  constructor(touch, two, slide) {
    const T = slide === 'tilt', k = (t, d, l) => T && l ? l : touch ? t : d; this.i = 0; this.t = 0; this.ok = 0; this.slow = 1; this.hold = 0; this.end = false;
    this.steps = [
      { say: k('Hold right', 'Hold →', 'Tilt right'), ok: (c, u) => u.steer > .5, need: .25, after: .6 },
      { say: k('Hold left', 'Hold ←', 'Tilt left'), ok: (c, u) => u.steer < -.5, need: .25 },
      { say: T ? 'Hold it level' : 'Let go', ok: (c, u) => Math.abs(u.steer) < .1, need: .8 },
      { say: T ? 'Tilt and hold a finger: slide!' : 'Keep holding, slide!', wait: (c, T) => { const k = sharp(c, T, 8 + c.v * .9); if (k) this.side = k; return k; }, ok: c => c.D, need: .45 },
      { say: k('Tap Boost', 'Shift: boost', 'Flick up: boost'), wait: (c, T) => c.batt > .28 && !sharp(c, T, 30 + c.v * 1.2) && !c.D, ok: c => c.boost, need: .1 },
      { say: 'Now catch them', ok: () => true, need: 2.2 },
    ];
  }
  // returns the line to show, or '' for nothing
  step(c, T, u, dt, t) {
    const s = this.steps[this.i]; this.slow = 1; if (!s || t < .8) return ''; if (this.good > 0) { this.good -= dt; if (this.good <= 0) { this.i++; this.t = this.ok = 0; } return '✓ ' + s.say; }
    if (s.wait && !this.go) { if (!s.wait(c, T)) return ''; this.go = true; } this.t += dt; if (s.ok(c, u)) this.ok += dt; else this.ok = Math.max(0, this.ok - dt * .5);
    if (this.ok >= s.need) { this.good = s.need > 2 ? .01 : .9; this.go = false; this.tick = true; } else if (this.t > 9) { this.go = false; if (this.i === 3 || this.i === 4) { this.t = 0; this.miss = (this.miss || 0) + 1; if (this.miss > 2) { this.i++; this.miss = 0; } } else { this.i++; this.t = this.ok = 0; } } return s.say;
  }
  // which arrow should glow, for those who do not read yet
  get pad() { return this.i === 0 ? [1] : this.i === 1 ? [-1] : this.i === 3 && this.go ? [this.side || 1] : null; }
  get over() { return this.i >= this.steps.length; }
}
const sharp = (c, T, look) => { for (let q = 6; q < look; q += 4) if (Math.abs(T.at(T.k, c.s + q)) > .030) return Math.sign(T.at(T.k, c.s + q)); return 0; };
