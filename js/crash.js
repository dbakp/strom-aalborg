// What happens when two bodies meet: turned boxes, masses, an impulse at the point of contact with friction, so that an offset hit spins a car.
// Pure numbers, no three.js, no DOM, nothing is allocated while it runs. Metres, kilograms, x east, z south, heading 0 = north, clockwise.
// A turning body moves a point r = (rx, rz) away from its middle at w * (-rz, rx); the turning effect of a push J at r is rx * Jz - rz * Jx.
const { abs, sin, cos, sqrt, min, max } = Math;
export const MASS = { car: 1800, taxi: 1800, van: 2600, bus: 12000, bike: 95, guard: 1900, parked: 1700 };
export const REST = .2, GRIP = .45; // how much of the closing speed comes back, and how hard metal drags along metal
export const inertia = (m, hl, hw) => m * (hl * hl + hw * hw) / 3;
// a body as the solver wants it. im, ii: one over mass and over inertia (0: cannot be moved)
export const body = (kind = 'car', hl = 2.2, hw = .93, m = MASS[kind] || 1800) => ({ x: 0, z: 0, a: 0, vx: 0, vz: 0, w: 0, hl, hw, m, im: 1 / m, ii: 1 / inertia(m, hl, hw), kind, o: null, hit: 0, dv: 0 });
export const size = (b, kind, hl, hw, m = MASS[kind] || 1800) => { b.kind = kind; b.hl = hl; b.hw = hw; b.m = m; b.im = 1 / m; b.ii = 1 / inertia(m, hl, hw); return b; };
export const energy = b => .5 * b.m * (b.vx * b.vx + b.vz * b.vz) + .5 * inertia(b.m, b.hl, b.hw) * b.w * b.w;
const C = { nx: 0, nz: 0, d: 0, px: 0, pz: 0, n: 0 };
// corners of box A that lie inside box B are added to the contact point
function inside(ax, az, sa, ca, al, aw, bx, bz, sb, cb, bl, bw, t) { for (let i = 0; i < 4; i++) { const l = i < 2 ? al : -al, s = i & 1 ? aw : -aw, x = ax + sa * l + ca * s, z = az - ca * l + sa * s, dx = x - bx, dz = z - bz; if (abs(dx * sb - dz * cb) <= bl + t && abs(dx * cb + dz * sb) <= bw + t) { C.px += x; C.pz += z; C.n++; } } }
// do two turned boxes overlap? Returns null, or { nx, nz: the way out for B, d: how deep, px, pz: where they touch } (one shared object)
export function touch(ax, az, aa, al, aw, bx, bz, ba, bl, bw) {
  const dx = bx - ax, dz = bz - az, R = al + aw + bl + bw; if (dx * dx + dz * dz > R * R) return null; const sa = sin(aa), ca = cos(aa), sb = sin(ba), cb = cos(ba), c = abs(sa * sb + ca * cb), s = abs(sa * cb - ca * sb);
  let d = dx * sa - dz * ca, g = al + bl * c + bw * s - abs(d), best = g, nx = d < 0 ? -sa : sa, nz = d < 0 ? ca : -ca; if (g <= 0) return null;
  d = dx * ca + dz * sa; g = aw + bl * s + bw * c - abs(d); if (g <= 0) return null; if (g < best) { best = g; nx = d < 0 ? -ca : ca; nz = d < 0 ? -sa : sa; }
  d = dx * sb - dz * cb; g = bl + al * c + aw * s - abs(d); if (g <= 0) return null; if (g < best) { best = g; nx = d < 0 ? -sb : sb; nz = d < 0 ? cb : -cb; }
  d = dx * cb + dz * sb; g = bw + al * s + aw * c - abs(d); if (g <= 0) return null; if (g < best) { best = g; nx = d < 0 ? -cb : cb; nz = d < 0 ? -sb : sb; }
  C.nx = nx; C.nz = nz; C.d = best; C.px = C.pz = 0; C.n = 0; inside(ax, az, sa, ca, al, aw, bx, bz, sb, cb, bl, bw, .02); inside(bx, bz, sb, cb, bl, bw, ax, az, sa, ca, al, aw, .02);
  if (C.n) { C.px /= C.n; C.pz /= C.n; } else { C.px = (ax + bx) / 2; C.pz = (az + bz) / 2; } return C;
}
// the knock itself. A and B: { x, z, vx, vz, w, im, ii }. c from touch(A, B). Changes the speeds and the spin of both, moves them apart by their masses.
// Returns the closing speed at the point of contact (0: they were already parting). A.dv and B.dv: how much the speed of each changed, m/s.
export function knock(A, B, c, e = REST, mu = GRIP) {
  const nx = c.nx, nz = c.nz, ax = c.px - A.x, az = c.pz - A.z, bx = c.px - B.x, bz = c.pz - B.z, im = A.im + B.im;
  if (im > 0) { const k = max(0, c.d - .01) * .8 / im; A.x -= nx * k * A.im; A.z -= nz * k * A.im; B.x += nx * k * B.im; B.z += nz * k * B.im; }
  let rx = B.vx - B.w * bz - A.vx + A.w * az, rz = B.vz + B.w * bx - A.vz - A.w * ax; const vn = rx * nx + rz * nz; if (vn >= 0 || im <= 0) return 0;
  const an = ax * nz - az * nx, bn = bx * nz - bz * nx, j = -(1 + (vn > -1 ? 0 : e)) * vn / (im + an * an * A.ii + bn * bn * B.ii); // a soft touch does not bounce
  const a0x = A.vx, a0z = A.vz, b0x = B.vx, b0z = B.vz; A.vx -= nx * j * A.im; A.vz -= nz * j * A.im; A.w -= an * j * A.ii; B.vx += nx * j * B.im; B.vz += nz * j * B.im; B.w += bn * j * B.ii;
  // metal on metal along the side
  const tx = -nz, tz = nx; rx = B.vx - B.w * bz - A.vx + A.w * az; rz = B.vz + B.w * bx - A.vz - A.w * ax; const vt = rx * tx + rz * tz, at = ax * tz - az * tx, bt = bx * tz - bz * tx, jt = max(-mu * j, min(mu * j, -vt / (im + at * at * A.ii + bt * bt * B.ii)));
  A.vx -= tx * jt * A.im; A.vz -= tz * jt * A.im; A.w -= at * jt * A.ii; B.vx += tx * jt * B.im; B.vz += tz * jt * B.im; B.w += bt * jt * B.ii;
  A.dv = sqrt((A.vx - a0x) ** 2 + (A.vz - a0z) ** 2); B.dv = sqrt((B.vx - b0x) ** 2 + (B.vz - b0z) ** 2); return -vn;
}
// a loose body with its brakes on (a parked car, a car that was hit): slides, turns, and comes to rest. drag in m/s2. Returns false when it stands
export function coast(b, dt, drag = 7) { const v = sqrt(b.vx * b.vx + b.vz * b.vz); if (v < .05 && abs(b.w) < .05) { b.vx = b.vz = b.w = 0; return false; } const f = max(0, v - drag * dt) / (v || 1); b.vx *= f; b.vz *= f; const aw = abs(b.w), g = max(0, aw - (2.2 + aw * 1.6) * dt) / (aw || 1); b.w *= g; b.x += b.vx * dt; b.z += b.vz * dt; b.a += b.w * dt; return true; }
