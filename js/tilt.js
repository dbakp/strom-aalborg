// Steering by tilting the phone. Works from the direction of gravity, so it does not matter how upright the phone is held.
export const TILT = { dead: 1.6, full: 26, pow: 1.2, tau: .045 };
// degrees of tilt to steering
export const curve = (deg, T = TILT) => { const a = Math.abs(deg); return a < T.dead ? 0 : Math.sign(deg) * Math.min(1, Math.pow((a - T.dead) / (T.full - T.dead), T.pow)); };
// which way is down along the screen's right hand edge, in degrees. beta and gamma as the browser gives them, turn = how the picture is turned
export function lean(beta, gamma, turn) { const r = Math.PI / 180, b = beta * r, g = gamma * r, t = turn * r, x = Math.cos(b) * Math.sin(g), y = -Math.sin(b); return Math.asin(Math.max(-1, Math.min(1, Math.cos(t) * x - Math.sin(t) * y))) / r; }
export class Tilt {
  constructor() { this.live = false; this.raw = 0; this.v = 0; this.t = 0; this.has = typeof DeviceOrientationEvent !== 'undefined' && matchMedia('(pointer:coarse)').matches; this.state = 'off'; this.on = e => { if (e.beta == null || e.gamma == null) return; this.raw = lean(e.beta, e.gamma, screen.orientation?.angle ?? window.orientation ?? 0); this.t = performance.now(); this.live = true; this.state = 'live'; }; }
  // before anything heavy is loaded: Claude asks once whether this page may feel the phone move, and reloads it after a yes
  async early() { if (!this.has || !window.claude?.use) return; const slow = ms => new Promise(r => setTimeout(r, ms)); try { const p = await Promise.race([window.claude.use('permissions'), slow(2500)]); if (!p) return; const s = await Promise.race([p.state?.('motion'), slow(1200)]); this.perm = s; if (s === 'unavailable' || s === 'denied') { this.state = 'none'; return; } if (s && s !== 'granted') await p.request(['motion']); } catch { this.state = 'none'; } }
  // from a tap: iPhones ask here
  async tap() { if (!this.has || this.started) return; this.started = true; try { const D = window.DeviceOrientationEvent; if (D.requestPermission) { const r = await D.requestPermission(); if (r !== 'granted') { this.state = 'none'; return; } } } catch { this.state = 'none'; return; } addEventListener('deviceorientation', this.on); setTimeout(() => { if (!this.live) this.state = 'none'; }, 1500); }
  read() { const n = performance.now(), dt = Math.max(0, Math.min(.1, (n - (this.lt || n)) / 1000)); this.lt = n; this.v += (curve(this.raw) - this.v) * (1 - Math.exp(-dt / TILT.tau)); this.v = Math.max(-1, Math.min(1, this.v || 0)); return Math.abs(this.v) < .01 ? 0 : this.v; }
}
