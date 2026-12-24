// Where a track gets its surprises: roadworks with a ramp over them, a jump on the long straight, and the ways round.
const RL = 9; // ramp length
export function feats(T) {
  if (T.fe) return T.fe; const gap = (a, b) => { const d = Math.abs(a - b); return T.loop ? Math.min(d, T.len - d) : d; }, used = [], out = { works: [], jumps: [], cuts: T.alts || [] };
  for (const b of out.cuts) used.push([b.A + b.m0, 95], [b.A + b.m1 * b.ratio, 85]);
  const flat = (s, a, b, m) => { for (let q = a; q <= b; q += 4) if (Math.abs(T.at(T.k, s + q)) > m) return false; return true; }, wide = (s, a, b) => { let l = 99, r = 99; for (let q = a; q <= b; q += 4) { l = Math.min(l, T.at(T.lim[0], s + q)); r = Math.min(r, T.at(T.lim[1], s + q)); } return [l, r]; }, free = (s, m) => (T.loop ? gap(s, 0) > 150 : s > T.start + 240 && s < T.finish - 190) && used.every(([p, d]) => gap(s, p) > Math.max(d, m));
  const find = (n, m, ok) => { const L = []; for (let s = 0; s < T.len; s += 4) { const v = ok(s); if (v > 0) L.push([v, s]); } L.sort((a, b) => b[0] - a[0]); const o = []; for (const [, s] of L) { if (o.length >= n) break; if (free(s, m)) { o.push(s); used.push([s, m]); } } return o; };
  const n = T.len > 2900 ? 2 : 1;
  for (const s of find(n, 330, s => { if (!flat(s, -60, 84, .012)) return 0; const [l, r] = wide(s, -12, 34); return l + r < 13 ? 0 : l + r - Math.abs(l - r) * .4; })) { const [l, r] = wide(s, -12, 34), w = Math.min(7.2, (l + r) * .42); out.works.push({ kind: 'works', s, len: 26, l, r, w, e: [-l + w, r - w], ramp: [0, 1].map(sd => ({ s, d: sd ? r - w / 2 : -l + w / 2, w: 2.2, h: 1.3, id: 'w' + s + sd })), i: out.works.length }); }
  for (const s of find(n, 260, s => { if (!flat(s, -50, 96, .010)) return 0; const [l, r] = wide(s, -12, 60); return Math.min(l, r) < 6 ? 0 : Math.min(l, r); })) out.jumps.push({ kind: 'jump', s, d: 0, w: 2.3, h: 1.35, id: 'j' + s, i: out.jumps.length });
  if (!out.jumps.length) for (const s of find(2, 200, s => { if (!flat(s, -34, 80, .015)) return 0; const [l, r] = wide(s, -12, 50); return Math.min(l, r) < 4.7 ? 0 : Math.min(l, r) + Math.max(0, T.slope(s - 4) - T.slope(s + 30)) * 60; })) out.jumps.push({ kind: 'jump', s, d: 0, w: 1.9, h: 1.2, id: 'j' + s, i: out.jumps.length });
  return T.fe = out;
}
export { RL };
