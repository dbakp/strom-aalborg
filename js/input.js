// Keys, gamepads and thumbs. Each player gets {steer, drift, brake, boost}. The car drives forward by itself.
export class Input {
  constructor(root) {
    this.k = {}; this.two = false; this.out = [0, 1].map(() => ({ steer: 0, drift: false, brake: false, boost: false })); this.t = new Map(); this.btn = { drift: false, boost: false }; this.touch = matchMedia('(pointer:coarse)').matches; this.on = false; this.press = () => { }; this.root = root; if (this.touch) document.body.classList.add('touch');
    addEventListener('keydown', e => { if (e.repeat && /^(Space|Enter|NumpadEnter)$/.test(e.code)) e.preventDefault(); if (e.ctrlKey || e.metaKey || e.altKey) return; if (/^(Arrow|Space)/.test(e.code) && this.on) e.preventDefault(); if (!e.repeat) this.press(e.code, e); this.k[e.code] = true; });
    addEventListener('keyup', e => { this.k[e.code] = false; }); addEventListener('blur', () => this.clear()); addEventListener('pointerdown', e => { if (e.pointerType === 'touch') { this.touch = true; document.body.classList.add('touch'); } }, true);
    root.addEventListener('pointerdown', e => { if (!this.on || e.pointerType === 'mouse' || e.target.closest('button')) return; const p = this.side(e); if (!this.two && p.x > .55) return; this.t.set(e.pointerId, { p: this.two ? p.i : 0, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, drift: false, up: false }); });
    root.addEventListener('pointermove', e => { const t = this.t.get(e.pointerId); if (!t) return; t.x = e.clientX; t.y = e.clientY; const R = this.reach(); if (t.x - t.x0 > R) t.x0 = t.x - R; if (t.x0 - t.x > R) t.x0 = t.x + R; if (this.two) { const dy = t.y - t.y0; t.drift = dy > (t.drift ? 14 : 28); if (dy > 58) t.y0 = t.y - 58; t.up = dy < (t.up ? -12 : -26); if (dy < -50) t.y0 = t.y + 50; } });
    const end = e => this.t.delete(e.pointerId); root.addEventListener('pointerup', end); root.addEventListener('pointercancel', end); root.addEventListener('contextmenu', e => e.preventDefault());
  }
  clear() { this.k = {}; this.t.clear(); this.btn.drift = this.btn.boost = false; for (const b of document.querySelectorAll('#thumbs .on')) b.classList.remove('on'); }
  reach() { return Math.max(38, Math.min(70, innerWidth * (this.two ? .07 : .085))); }
  side(e) { const x = e.clientX / innerWidth, y = e.clientY / innerHeight; return { x, i: innerWidth >= innerHeight ? (x < .5 ? 0 : 1) : (y < .5 ? 0 : 1) }; }
  hold(el, name) { const set = v => e => { e.preventDefault(); this.btn[name] = v; el.classList.toggle('on', v); if (v) try { el.setPointerCapture(e.pointerId); } catch { } }; el.addEventListener('pointerdown', set(true)); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, set(false)); }
  read() {
    const k = this.k, [a, b] = this.out, x = (l, r) => (k[r] ? 1 : 0) - (k[l] ? 1 : 0); b.steer = 0; b.drift = b.brake = b.boost = false;
    if (this.two) { a.steer = x('KeyA', 'KeyD'); a.drift = !!k.KeyS; a.boost = !!(k.KeyW || k.ShiftLeft); a.brake = false; b.steer = x('ArrowLeft', 'ArrowRight'); b.drift = !!k.ArrowDown; b.boost = !!(k.ArrowUp || k.ShiftRight); }
    else { a.steer = Math.max(-1, Math.min(1, x('KeyA', 'KeyD') + x('ArrowLeft', 'ArrowRight'))); a.drift = !!(k.Space || this.btn.drift); a.brake = !!(k.KeyS || k.ArrowDown); a.boost = !!(k.ShiftLeft || k.ShiftRight || k.KeyE || k.Enter || this.btn.boost); }
    const R = this.reach(); for (const t of this.t.values()) { const o = this.out[t.p], v = Math.max(-1, Math.min(1, (t.x - t.x0) / R)); o.steer = Math.sign(v) * Math.pow(Math.abs(v), 1.2); if (t.drift) o.drift = true; if (t.up) o.boost = true; }
    let g = []; try { g = [...(navigator.getGamepads?.() || [])].filter(p => p && p.connected); } catch { } g.slice(0, this.two ? 2 : 1).forEach((p, i) => { const o = this.out[this.two && g.length === 1 ? 1 : i], B = n => p.buttons[n]?.pressed, v = Math.abs(p.axes[0]) > .14 ? p.axes[0] : (B(15) ? 1 : 0) - (B(14) ? 1 : 0); if (v) o.steer = Math.max(-1, Math.min(1, v * 1.08)); if (B(0) || B(5)) o.drift = true; if (B(6)) o.brake = true; if (B(1) || B(2) || B(4)) o.boost = true; });
    return this.out;
  }
}
