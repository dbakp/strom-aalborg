// every vehicle you can take, on an empty plain with the pedals of the free drive: pull, brake, tightest circle, backing up, a slide, Boost. No browser. node test/vehicles.mjs
globalThis.matchMedia ??= () => ({ matches: false }); globalThis.document ??= { querySelectorAll: () => [], getElementById: () => null, createElement: () => ({}) }; globalThis.localStorage ??= { getItem: () => null, setItem() { } };
const { Drive, STEP } = await import('../js/roamsim.js'), { CLASS } = await import('../js/ride.js'), { DRIVE } = await import('../js/sim.js'); let bad = 0; const ok = (c, s) => { console.log((c ? '  ok   ' : '  FAIL ') + s); if (!c) bad++; };
const free = { at: () => 99, grad: (x, z, g) => (g[0] = g[1] = 0, g) }, u0 = { steer: 0, gas: 0, brake: 0, slide: false, boost: false, top: 0, dig: true };
const D = new Drive({ ...DRIVE.lyn }, null, free, () => 0, null), c = D.c, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)); D.ev = () => { };
const sit = p => { D.p = c.p = p; c.hl = p.hl; c.hw = p.hw; D.put(0, 0, 0); c.batt = 1; }, go = (u, s) => { let turn = 0, way = 0; for (let i = 0; i < s / STEP; i++) { const a = c.a; D.step({ ...u0, ...u }); turn += wrap(c.a - a); way += Math.abs(c.v) * STEP; } return { turn, way }; };
for (const [id, [name, p]] of [['own', ['Your car', DRIVE.lyn]], ...Object.entries(CLASS), ['own', ['Your car again', DRIVE.lyn]]]) {
  sit(p); go({ gas: 1 }, 3); const v3 = c.v; go({ gas: 1 }, 30); const vm = c.v; // the pull, and the speed it ends at
  sit(p); c.v = 14; let t = 0; while (c.v > .1 && t < 9) { D.step({ ...u0, brake: 1 }); t += STEP; } // 50 km/h to a stand
  sit(p); let r = 1e9; c.v = 3; for (let k = 0; k < 40; k++) { c.v = 3; const q = go({ steer: 1, gas: .2 }, .1); if (k > 12) r = Math.min(r, q.way / Math.abs(q.turn)); } const lock = p.lock || 4.6;
  sit(p); c.v = 14; const w = go({ steer: 1, gas: 1 }, 1); // how it answers the wheel at 50
  sit(p); go({ brake: 1 }, 2.5); const back = c.v; const b0 = go({ brake: 1, steer: 1 }, 1); // backwards, then with the wheel over
  sit(p); c.v = 16; go({ gas: 1, slide: true, steer: 1 }, .6); const slid = c.D !== 0, phi = Math.abs(c.phi); go({ gas: 1 }, 1.2); const out = c.D === 0 && Math.abs(c.phi) < .12;
  sit(p); go({ gas: 1, boost: true }, 3); const vb = c.v;
  console.log(`${name}: ${(v3 * 3.6).toFixed(0)} km/h after 3 s, ${(vm * 3.6).toFixed(0)} at most, Boost ${(vb * 3.6).toFixed(0)} | 50 to 0 in ${t.toFixed(2)} s | circle ${r.toFixed(1)} m | 1 s of full wheel at 50: ${(w.turn * 57.3).toFixed(0)} deg | backs up at ${(-back * 3.6).toFixed(0)} km/h, turns ${(b0.turn * 57.3).toFixed(0)} deg | slides ${(phi * 57.3).toFixed(0)} deg`);
  ok(v3 > 3 && vm > v3, 'it pulls'); ok(t < 3.5, 'it stops'); ok(r > lock * .97 && r < lock * 1.35, `its circle is its own (${lock} m)`); ok(back < -2 && Math.abs(b0.turn) > .1, 'it backs up and turns doing so'); ok(slid && out, 'it slides and comes out of it'); ok(vb > v3, 'Boost pushes'); ok([c.x, c.z, c.a, c.v, c.k].every(Number.isFinite), 'numbers'); if (p.brk) { const own = 14 / 16.5; ok(t > own * 1.1, 'softer brakes'); }
}
// a bus along a wall: its real ends stay out of it. The wall stands at x = 3, the bus runs beside it and turns into it, forwards and backwards
{ const W = { at: x => 3 - x, grad: (x, z, g) => (g[0] = -1, g[1] = 0, g) }; D.W = W; const p = CLASS.bus[1]; for (const [n, v, s] of [['forwards', 8, 1], ['backwards', -4, -1]]) { sit(p); c.v = v; let m = -9; for (let i = 0; i < 360; i++) { D.step({ ...u0, steer: s, gas: v > 0 ? .5 : 0, brake: v > 0 ? 0 : 1 }); if (i > 60) for (const q of [p.hl - .3, 0, .3 - p.hl]) for (const k of [-1, 1]) m = Math.max(m, c.x + Math.sin(c.hd) * q + Math.cos(c.hd) * (p.hw - .1) * k); } ok(m < 3.45, `a bus into a wall ${n}: ${(m - 3).toFixed(2)} m of it past the wall at worst`); } }
// changed on the way: the next step already drives the other one
{ D.W = free; sit(DRIVE.lyn); c.v = 14; D.p = c.p = CLASS.bus[1]; go({ gas: 1, steer: 1 }, 1); const a = c.v; sit(CLASS.bus[1]); c.v = 14; go({ gas: 1, steer: 1 }, 1); ok(Math.abs(a - c.v) < .3, 'nothing of the last vehicle is remembered'); }
console.log(bad ? `FAIL ${bad}` : 'all vehicles drive'); process.exit(bad ? 1 : 0);
