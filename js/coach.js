// The first race teaches by waiting: one thing at a time, ticked off when you have done it.
export class Coach {
  constructor(touch, two, slide) {
    const k = (t, d) => touch ? t : d; this.i = 0; this.t = 0; this.ok = 0; this.slow = 1; this.hold = 0; this.end = false;
    this.steps = [
      { say: k('The car drives by itself. Hold the right side of the screen', 'The car drives by itself. Hold → to steer right'), ok: (c, u) => u.steer > .5, need: .25, after: .6 },
      { say: k('Now hold the left side', 'Now hold ← to steer left'), ok: (c, u) => u.steer < -.5, need: .25 },
      { say: 'Let go, and it straightens up by itself', ok: (c, u) => Math.abs(u.steer) < .1, need: .8 },
      { say: 'Sharp corner coming. Keep holding into it and the car slides', wait: (c, T) => { const k = sharp(c, T, 8 + c.v * .9); if (k) this.side = k; return k; }, ok: c => c.D, need: .45, slow: .6 },
      { say: k('Sliding charged your boost. Flick up, or tap Boost', 'Sliding charged your boost. Press Shift'), wait: (c, T) => c.batt > .28 && !sharp(c, T, 30 + c.v * 1.2) && !c.D, ok: c => c.boost, need: .1, slow: .6 },
      { say: 'That is all there is to it. Go and catch them', ok: () => true, need: 3 },
    ];
  }
  // returns the line to show, or '' for nothing
  step(c, T, u, dt, t) {
    const s = this.steps[this.i]; this.slow = 1; if (!s || t < .8) return ''; if (this.good > 0) { this.good -= dt; if (this.good <= 0) { this.i++; this.t = this.ok = 0; } return '✓ ' + s.say; }
    if (s.wait && !this.go) { if (!s.wait(c, T)) return ''; this.go = true; } this.t += dt; if (s.slow && this.t < 2.2) this.slow = s.slow; if (s.ok(c, u)) this.ok += dt; else this.ok = Math.max(0, this.ok - dt * .5);
    if (this.ok >= s.need) { this.good = s.need > 2 ? .01 : .9; this.go = false; this.tick = true; } else if (this.t > 9) { this.go = false; if (this.i === 3 || this.i === 4) { this.t = 0; this.miss = (this.miss || 0) + 1; if (this.miss > 2) { this.i++; this.miss = 0; } } else { this.i++; this.t = this.ok = 0; } } return s.say;
  }
  // which arrow should glow, for those who do not read yet
  get pad() { return this.i === 0 ? [1] : this.i === 1 ? [-1] : this.i === 3 && this.go ? [this.side || 1] : null; }
  get over() { return this.i >= this.steps.length; }
}
const sharp = (c, T, look) => { for (let q = 6; q < look; q += 4) if (Math.abs(T.at(T.k, c.s + q)) > .030) return Math.sign(T.at(T.k, c.s + q)); return 0; };
