// node test/p3gait.mjs : foot contact of the walk cycles, measured from the joint angles the shader gets. Heights and slip in mm for a 1.76 m figure.
import { act, stride, N } from '../js/gait.js'; import { J } from '../js/clay.js';
const q = new Float32Array(N), { sin, cos, abs, max, min } = Math;
// heel and ball of one foot in the world, at phase u of the walk (the body has gone u * C forward)
function foot(m, V, u, k) { act(q, 'walk', 0, 9, V, u % 1, m); const o = k * 4, a = q[o], b = a - q[o + 1], x0 = k ? J.hx : -J.hx, C = stride(V) * (m.pace || 1), ax = J.l1 * sin(a) + J.l2 * sin(b) - x0 * sin(q[18]) + u * C, ay = J.hy + q[16] - (J.l1 * cos(a) + J.l2 * cos(b)) * cos(q[o + 3]), p = q[o + 2] + a - q[o + 1], c = cos(p), s = sin(p);
  return { heel: [ax - (.07 * c - J.ay * s), ay - (.07 * s + J.ay * c)], ball: [ax + (.13 * c + J.ay * s), ay + (.13 * s - J.ay * c)], C }; }
const kinds = { adult: { pace: 1 }, child: { pace: 1, kid: 1 }, 'child skipping': { pace: 1, kid: 1, skip: 1 }, teenager: { pace: 1.04, teen: 1 }, elderly: { pace: .86, old: 1 }, 'pram pusher': { pace: .93, pram: 1 }, 'adult running': { pace: 1, run: 1 } };
let worst = 0; for (const [name, m0] of Object.entries(kinds)) { const m = { arms: 1, ph: .3, side: 1, mask: 0, ...m0 }, V = m.run ? 3.4 : m.old ? 1.0 : m.kid ? 1.5 : 1.35, rows = []; let slipMax = 0, low = 9, fly = 0;
  for (let f = 0; f < 8; f++) { const u = f / 8, cell = []; for (const k of [0, 1]) { const A = foot(m, V, u, k), hh = A.heel[1] * 1000, bh = A.ball[1] * 1000; // slip of what touches the ground over the next eighth, in 40 small steps
      let sl = 0, on = 0; for (let i = 0; i < 40; i++) { const u0 = u + i / 320, u1 = u0 + 1 / 320, P = foot(m, V, u0, k), Q = foot(m, V, u1, k); for (const pt of ['heel', 'ball']) if (P[pt][1] < .002 && Q[pt][1] < .002) { sl += abs(Q[pt][0] - P[pt][0]) * 1000; on = 1; } } if (on) slipMax = max(slipMax, sl); low = min(low, hh, bh); cell.push(`${hh.toFixed(0).padStart(4)}/${bh.toFixed(0).padStart(4)} ${on ? sl.toFixed(2).padStart(5) : '  air'}`); }
    rows.push(`  ${f}  L heel/ball ${cell[0]}   R heel/ball ${cell[1]}`); }
  for (let i = 0; i < 400; i++) { const A = foot(m, V, i / 400, 0), B = foot(m, V, i / 400, 1); if (min(A.heel[1], A.ball[1], B.heel[1], B.ball[1]) > .004) fly++; }
  console.log(`${name}: ${V} m/s, ${(stride(V) * m.pace).toFixed(2)} m per cycle of two steps, both feet off the ground ${(fly / 4).toFixed(0)} % of the cycle\n  frame: height of heel/ball above ground mm, slip of the planted point during the following 1/8 cycle mm\n${rows.join('\n')}\n  worst slip in any eighth ${slipMax.toFixed(2)} mm, lowest point ${low.toFixed(1)} mm`); worst = max(worst, slipMax); }
console.log('worst slip overall mm', worst.toFixed(2)); process.exitCode = worst < 3 ? 0 : 1;
