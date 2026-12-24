// STRØM: the score. Nine original pieces, written in scale degrees so that every note is in key by construction.
//   degrees     0 is the tonic, 7 the tonic an octave up, -1 the note below the tonic
//   chords      '5+7' is the chord on degree 5 with its seventh ('+9' seventh and ninth, '+a' added ninth, '+s' fourth for third, '/3' other bass)
//   bass (B)    digits are scale steps above the chord root (0 root, 2 third, 4 fifth, 7 octave), a b c are steps below, - holds, . rests
//   chords (C)  x plays the whole chord in a close voicing, - holds
//   arps (A)    digits pick chord tones from the bottom of the voicing, past the top they continue an octave up
//   melody (M)  'degree:length' in sixteenths, '.' is a rest
//   drums (D)   X x o i are four loudnesses, r is a roll of two and t of three inside one sixteenth
// One bar is 16 characters. Parts may list several bars; they repeat. { per, on, off } picks bars inside a cycle (fills),
// { min } lets a part in only when the race is intense enough.
const D = (i, p, v = 1, o = {}) => ({ k: 'D', i, p, v, o }), B = (i, p, v = 1, o = {}) => ({ k: 'B', i, p, v, o }), C = (i, p, v = 1, o = {}) => ({ k: 'C', i, p, v, o });
const A = (i, p, v = 1, o = {}) => ({ k: 'A', i, p, v, o }), M = (i, m, v = 1, o = {}) => ({ k: 'M', i, m, v, o }), R = (i, bars, v = 1) => ({ k: 'R', i, bars, v, o: {} });
const S = (bars, prog, parts, o = {}) => ({ bars, prog, parts, ...o });
const HOLD2 = ['x---------------', '----------------'], HOLD1 = ['x---------------'];
const F8 = { per: 8, on: [7] }, N8 = { per: 8, off: [7] }, F4 = { per: 4, on: [3] }, N4 = { per: 4, off: [3] };

/* ------------------------------------------------------------------ instruments
   a d s r amplitude, cut q env fa fd fs filter, lfo depth in octaves (lb: cycles per beat, locked to the bar), sc sidechain, rev dly sends,
   lift: level at low and high race intensity, iv: how far the filter opens with intensity */
export const INS = {
  // low end: always in the middle
  sub: { v: 'fm', a: 0.005, d: 0.3, s: 1, r: 0.045, vol: 0.5, mono: 1, center: 1, sc: 0.9, port: 0.04, gate: 0.96, lift: [0.9, 1] },
  b808: { v: 'fm', m: [[1, 1.1, 0.22, 0.22]], drop: 0.5, dt: 0.022, dist: 1.5, a: 0.003, d: 1.1, s: 0.35, r: 0.1, vol: 0.5, mono: 1, center: 1, sc: 0.85, port: 0.07, gate: 1 },
  hbass: { v: 'syn', uni: 1, phase: 0, sub: 0.55, cut: 240, q: 1.3, env: 2.6, fd: 0.1, a: 0.003, d: 0.2, s: 0.3, r: 0.05, kt: 0.2, vol: 0.5, mono: 1, center: 1, sc: 0.92, lift: [0.9, 1], iv: 0.6 },
  // mid basses: the sub carries the weight, these carry the character
  reese: { v: 'syn', uni: 3, det: 27, spread: 0.3, cut: 560, q: 1.1, env: 0.9, fd: 0.2, fs: 0.4, lfo: 0.85, lb: 0.5, a: 0.006, d: 0.2, s: 0.9, r: 0.05, kt: 0.15, vol: 0.34, hp: 100, drive: 2.2, sc: 0.75, port: 0.035, mono: 1, lift: [0.75, 1.08], iv: 1 },
  neuro: { v: 'fm', m: [[1, 4.0, 0.09, 0.9], [2.01, 1.4, 0.18, 0.3]], fb: 0.3, dist: 2, a: 0.003, d: 0.25, s: 0.65, r: 0.045, vol: 0.3, hp: 105, sc: 0.7, mono: 1, lift: [0.75, 1.08], iv: 0.8 },
  wob: { v: 'syn', uni: 2, det: 16, spread: 0.25, pw: 0.5, cut: 330, q: 2, lfo: 1.9, lb: 2, a: 0.005, d: 0.2, s: 1, r: 0.05, kt: 0, dist: 1.4, vol: 0.3, hp: 95, drive: 1.8, sc: 0.7, mono: 1 },
  // harmony
  saws: { v: 'syn', uni: 5, det: 20, spread: 0.95, cut: 3600, q: 0.6, env: 1.1, fd: 0.25, fs: 0.3, a: 0.006, d: 0.35, s: 0.7, r: 0.09, vol: 0.17, hp: 190, sc: 0.75, rev: 0.22, dly: 0.06, iv: 0.8, poly: 9, lift: [0.7, 1.08] },
  pad: { v: 'syn', uni: 3, det: 14, spread: 1, cut: 1000, q: 0.5, lfo: 0.35, lr: 0.11, a: 0.4, d: 1, s: 0.9, r: 0.7, vol: 0.18, hp: 200, sc: 0.55, rev: 0.5, poly: 9 },
  keys: { v: 'fm', m: [[1, 1.5, 0.5, 0.25], [14, 0.45, 0.06]], a: 0.003, d: 1.4, s: 0.15, r: 0.25, vol: 0.2, spread: 0.5, det: 6, hp: 240, rev: 0.3, dly: 0.12, sc: 0.45, poly: 9 },
  stab: { v: 'syn', uni: 5, det: 18, spread: 0.85, cut: 1400, q: 1, env: 2.4, fd: 0.09, a: 0.003, d: 0.16, s: 0, r: 0.1, vol: 0.22, hp: 200, sc: 0.5, rev: 0.3, dly: 0.2, iv: 0.8, lift: [0.7, 1.1] },
  // lines
  pluck: { v: 'syn', uni: 2, det: 9, spread: 0.5, pw: 0.32, cut: 520, q: 1.2, env: 3.6, fd: 0.1, a: 0.002, d: 0.2, s: 0, r: 0.15, vol: 0.26, hp: 220, sc: 0.4, dly: 0.38, rev: 0.25, iv: 0.6 },
  arp: { v: 'syn', uni: 1, pw: 0.28, cut: 850, q: 1.6, env: 2.8, fd: 0.07, a: 0.002, d: 0.11, s: 0, r: 0.08, vol: 0.17, pan: 0.25, hp: 300, dly: 0.42, rev: 0.2, sc: 0.35, iv: 0.9, lift: [0.5, 1.15] },
  bell: { v: 'fm', m: [[3.5, 2.0, 0.35, 0.1], [7.02, 0.5, 0.08]], a: 0.002, d: 1.1, s: 0, r: 0.5, vol: 0.17, spread: 0.6, hp: 300, dly: 0.3, rev: 0.45, sc: 0.3 },
  lead: { v: 'syn', uni: 3, det: 13, spread: 0.45, cut: 2000, q: 0.9, env: 1.4, fd: 0.3, fs: 0.5, vib: 14, port: 0.05, a: 0.01, d: 0.3, s: 0.8, r: 0.14, vol: 0.19, hp: 260, dly: 0.3, rev: 0.28, sc: 0.4, mono: 1, iv: 0.5, lift: [0.6, 1.1] },
  whistle: { v: 'fm', m: [[1, 0.5, 0.3, 0.2]], vib: 16, port: 0.06, a: 0.03, d: 0.4, s: 0.85, r: 0.2, vol: 0.2, hp: 300, dly: 0.35, rev: 0.4, sc: 0.3, mono: 1 },
  brass: { v: 'syn', uni: 2, det: 10, spread: 0.4, cut: 850, q: 0.8, env: 2.2, fa: 0.05, fd: 0.35, fs: 0.45, a: 0.02, d: 0.3, s: 0.85, r: 0.2, vol: 0.2, hp: 200, sc: 0.45, rev: 0.3, dly: 0.2, mono: 1 },
};
// drums: name -> [channel, level, pan, choke group]
export const KIT = {
  chan: {
    kick: { vol: 1, grp: 'kick', lift: [0.92, 1.02] }, snare: { vol: 1, rev: 0.1, lift: [0.8, 1.05] }, hats: { vol: 1, hp: 500, rev: 0.03, lift: [0.45, 1.15] },
    perc: { vol: 1, rev: 0.16, lift: [0.6, 1.15] }, fx: { vol: 1, rev: 0.4, sc: 0.3 },
  },
  mix: {
    kD: ['kick', 0.8], kH: ['kick', 0.8], kT: ['kick', 0.85], kB: ['kick', 0.8], kS: ['kick', 0.62],
    sD: ['snare', 0.5], sH: ['snare', 0.52], sB: ['snare', 0.5], gh: ['snare', 0.26, 0.1], cl: ['snare', 0.42, -0.05], rim: ['perc', 0.3, -0.25],
    hc: ['hats', 0.2, 0.15, 'h'], hc2: ['hats', 0.17, -0.22, 'h'], ho: ['hats', 0.18, 0.1, 'h'], sh: ['hats', 0.16, -0.3], rd: ['hats', 0.16, 0.3],
    cr: ['fx', 0.26], tH: ['perc', 0.42, -0.3], tM: ['perc', 0.42, 0], tL: ['perc', 0.46, 0.3], cb: ['perc', 0.22, 0.3], imp: ['fx', 0.6], rv: ['fx', 0.26],
  },
};

/* ================================================================== 1. VÆRKSTED (garage and menus)
   140 bpm half-time bass music in F minor. i(add9) VI7 iv7 v7, two bars each: Fm(add9) Dbmaj7 Bbm7 Cm7. Middle part: Dbmaj7 Eb Fm7 Abmaj7.
   Hook (pluck): a three-note fall in a 3+3+2 rhythm that lands on a chord tone and answers itself one step lower each time.
   Lead (drop): long notes over the top, F Eb C / Db C Ab / Bb C Db F / Eb C G Eb C. */
const garage = (() => {
  const pa = ['0+a', '5+7', '3+7', '4+7'], pb = ['5+7', '6', '0+7', '2+7'];
  const hookA = '4:3 2:3 1:2 2:6 .:2 4:3 2:3 1:2 0:8 | 5:3 2:3 0:2 2:6 .:2 5:3 2:3 0:2 4:8 | 3:3 2:3 0:2 2:6 .:2 7:3 5:3 3:2 2:8 | 4:3 6:3 8:2 6:6 .:2 8:3 6:3 4:2 1:4 4:4';
  const hookB = '5:3 7:3 9:2 7:8 .:4 4:4 2:4 4:4 | 6:3 8:3 10:2 8:8 .:4 6:4 3:4 1:4 | 7:3 9:3 11:2 9:8 .:4 7:4 6:4 4:4 | 9:3 8:3 6:2 4:8 .:4 2:4 4:4 1:4';
  const leadA = '7:12 6:4 4:16 | 5:12 4:4 2:16 | 3:12 4:4 5:8 7:8 | 6:12 4:4 8:8 6:4 4:4';
  const kick = D('kT', ['X.....x...x.....', 'X......x..x...x.']), kick2 = D('kT', ['X..x......x.....', 'X......x..x..x..']);
  const snare = D('sH', '........X.......', 1, N8), fill = D('sH', '........X...x.xX', 1, F8), toms = D('tM', '..........x..x..', 0.7, F8);
  const hats = D('hc', ['x.x.x.x.x.x.xrx.', 'x.x.xtx.x.x.x.xr', 'x.x.x.x.x.xrx.x.', 'x.xrx.x.x.x.xtxr'], 1, { st: 1 }), open = D('ho', '..............x.', 0.8, { per: 4, on: [1, 3] });
  const rim = D('rim', ['...x......x..x..', '...x..x......x..']), shk = D('sh', '..x...x...x...x.', 0.7);
  const b8 = B('b808', ['0-------..0-..0-', '0-----..7---4-0-']), b8d = B('sub', ['0-----0-..0-7-..', '0---0-..4-..0-2-']);
  const wob = B('wob', ['0--.0--.0-..0-0.', '0--.0--.4-..0-..'], 1, { oct: 12 }), pad = C('pad', HOLD2), stabs = C('saws', ['x--.....x--.....', '..x--.....x--...'], 0.9);
  return {
    vol: 0.66, bpm: 140, key: 5, scale: 'minor', reg: 53, bl: 29, cr: 2, scRel: 0.5, rev: 2.2, fix: 0.7, loop: 1,
    form: ['intro', 'v1', 'bld', 'drop', 'brk', 'v2', 'bld2', 'drop2', 'drop3', 'out'],
    sec: {
      intro: S(8, pa, [pad, M('pluck', hookA, 0.9), D('sh', '..x...x...x...x.', 0.5, { per: 8, on: [4, 5, 6, 7] })], { cut: { pluck: [0.5, 1.3], pad: [0.6, 1.2] }, rev: 0.6 }),
      v1: S(16, pa, [kick, snare, fill, hats, open, b8, pad, M('pluck', hookA), D('rim', '...x......x..x..', 0.8, { per: 16, on: [8, 9, 10, 11, 12, 13, 14, 15] })], { imp: 0.6 }),
      bld: S(8, pa, [pad, M('pluck', hookA, 1, { oct: 12 }), D('hc', 'x.x.x.x.x.x.x.x.', 0.8), D('kT', 'X.......x.......', 0.9, { per: 8, on: [0, 1, 2, 3] }), R('sH', 4, 0.8), B('b808', ['0---------------', '----------------'], 0.8)], { rise: 4, cut: { pluck: [0.7, 2.6], pad: [1, 2.2] } }),
      drop: S(16, pa, [kick, snare, fill, toms, hats, open, rim, b8d, wob, stabs, M('lead', leadA), M('pluck', hookA, 0.6, { per: 16, on: [8, 9, 10, 11, 12, 13, 14, 15] })], { crash: 0.9, imp: 0.9, fall: 2 }),
      brk: S(8, pb, [pad, C('keys', ['x-----x---------', '......x---x-----']), A('bell', ['0.2.4.2.1.3.5.3.', '0.2.4.2.6.5.3.1.'], 0.8), shk, D('rim', '....x.......x...', 0.7)], { fall: 2, rev: 0.6 }),
      v2: S(16, pb, [kick2, snare, fill, hats, open, shk, B('b808', ['0-------..0-..4-', '0-----..0-..7-4-']), pad, M('pluck', hookB), C('keys', ['......x---......', '..........x-----'], 0.8)], { imp: 0.5 }),
      bld2: S(8, pb, [pad, M('pluck', hookB, 1, { oct: 12 }), D('hc', 'x.x.x.x.x.x.x.x.', 0.8), R('sH', 4, 0.8), D('kT', 'X...X...X...X...', 0.85, { per: 8, on: [4, 5] }), B('b808', ['0---------------', '----------------'], 0.8)], { rise: 4, cut: { pluck: [0.7, 2.6], pad: [1, 2.2] } }),
      drop2: S(16, pa, [kick2, snare, fill, toms, hats, open, rim, shk, B('sub', ['0-----0-..0-7-..', '0-0-..0-4-..0-2-']), B('wob', ['0--.0--.0-0.0-0.', '0--.0-0.4-..7-..'], 1, { oct: 12 }), stabs, M('lead', leadA), M('pluck', hookA, 0.75, { oct: 12 })], { crash: 0.9, imp: 0.9, fall: 2 }),
      drop3: S(8, pb, [kick, snare, fill, hats, open, shk, b8d, wob, C('saws', ['x--.....x--.....', '..x--...x--.x--.'], 0.9), M('pluck', hookB, 0.8, { oct: 12 })], { crash: 0.7 }),
      out: S(8, pa, [pad, M('pluck', hookA, 0.85), D('hc', 'x.x.x.x.x.x.x.x.', 0.6), B('b808', ['0---------------', '----------------'], 0.8), D('rim', '...x......x..x..', 0.6)], { crash: 0.6, rev: 0.5, cut: { pluck: [1.2, 0.6] } }),
    },
  };
})();

/* shared drum and bass grooves: two-step kick and snare with ghost notes, the last bar of eight is a fill */
const dnb = (k = 'kD', s = 'sD') => ({
  k1: D(k, ['X.........X.....', 'X.........X..x..'], 1, N8), k2: D(k, ['X..x......X.....', 'X.....x...X.....'], 1, N8), kf: D(k, 'X.....x...x.....', 1, F8),
  sn: D(s, '....X.......X...', 1, N8), sf: D(s, '....X..x.x..XxXX', 1, F8), sf2: D(s, '....X.....x.x.xX', 1, F8),
  gh: D('gh', ['.......i.o......', '.......i.o.....i', '..i....i.o......', '.......i.o...i.i'], 1, N8),
  hh: D('hc', 'x.x.x.x.x.x.x.x.', 1), h16: D('hc2', '.i.o.i.o.i.o.i.o', 1, { min: 0.5 }), ho: D('ho', '..x...x...x...x.', 0.7, { min: 0.6 }), rd: D('rd', 'x.x.x.x.x.x.x.x.', 0.9, { min: 0.72 }),
  sh: D('sh', 'x.xxx.xxx.xxx.xx', 0.6), tom: D('tH', '..........x.....', 0.8, F8), tom2: D('tL', '.............x.x', 0.8, F8), rim: D('rim', ['..x.....x....x..', '..x..x......x...'], 0.8, { min: 0.45 }),
});

/* ================================================================== 2. HAVNEFRONT (harbour at night, Østre Havn)
   172 bpm dark drum and bass in G minor. Gm Gm Eb F, two bars each. Second part: Cm Eb Gm F.
   Riff: a falling triad in a 2+3+3 rhythm (D Bb G, then G F D an octave up), answered by a rise on the fourth bar.
   Second hook: long notes G Bb C Eb / Eb D Bb G / D Bb G Bb / C A F A C F. Reese bass on the roots with a filter that breathes twice a bar. */
const havn = (() => {
  const pa = ['0', '0', '5', '6'], pb = ['3', '5', '0', '6'], d = dnb();
  const riff = '4:2 2:3 0:3 .:8 4:2 2:3 0:3 2:4 4:4 | 7:2 6:3 4:3 .:8 7:2 6:3 4:3 2:4 4:4 | 9:2 7:3 5:3 .:8 9:2 7:3 5:3 7:4 9:4 | 10:2 8:3 6:3 .:8 10:2 8:3 6:3 8:4 10:4';
  const long = '7:6 9:6 10:4 12:12 10:4 | 12:6 11:6 9:4 7:12 9:4 | 11:6 9:6 7:4 9:12 7:4 | 10:6 8:6 6:4 8:8 10:4 13:4';
  const ba = ['0-----0-..0---..', '0---..0-4-..2-0.'], bb = ['0--0--0-....0-7-', '0--0--0-..4-0-..'];
  const reese = B('reese', ba, 1, { oct: 12 }), sub = B('sub', ba), reeseB = B('neuro', bb, 1, { oct: 12 }), subB = B('sub', bb);
  const pad = C('pad', HOLD2), stabs = C('stab', ['..x..x....x.....', '..x..x......x.x.'], 0.9), arp = A('arp', ['0.2.1.2.0.2.1.3.', '0.2.1.2.4.3.2.1.'], 1, { min: 0.5 });
  const core = [d.k1, d.kf, d.sn, d.sf, d.gh, d.hh, d.h16, d.ho, d.tom];
  return {
    vol: 0.59, bpm: 172, key: 7, scale: 'minor', reg: 55, bl: 29, cr: 2, scRel: 0.3, rev: 1.7, swing: 0.06, loop: 1,
    form: ['pre', 'A', 'A2', 'brk', 'bld', 'B', 'B2', 'brg', 'A3', 'B3', 'brk2', 'bld'],
    alt: ['pre', 'B', 'A2', 'brk2', 'bld', 'A', 'B2', 'brg', 'B3', 'A3', 'brk', 'bld'],
    fin: ['fin', 'B2', 'A3', 'B3', 'A3'],
    sec: {
      pre: S(4, ['0'], [pad, A('arp', ['0.2.1.2.0.2.1.3.'], 1), B('sub', ['0---------------', '----------------'], 0.8), D('hc', 'x.x.x.x.x.x.x.x.', 0.7, { per: 4, on: [2, 3] }), R('sD', 2, 0.8), D('kD', 'X.......X.......', 0.9, { per: 4, on: [0, 1] })], { rise: 3, cut: { arp: [0.5, 2.4], pad: [0.7, 2] }, rev: 0.5 }),
      A: S(16, pa, [...core, reese, sub, stabs, arp, M('lead', riff, 1, { per: 16, on: [8, 9, 10, 11, 12, 13, 14, 15] })], { crash: 0.9, imp: 0.8, fall: 2 }),
      A2: S(16, pa, [d.k2, d.kf, d.sn, d.sf2, d.gh, d.hh, d.h16, d.ho, d.rd, d.tom2, reese, sub, stabs, M('lead', riff), arp], { crash: 0.7 }),
      brk: S(8, pb, [pad, C('keys', ['x-----x---------', '......x---x-----']), M('bell', long, 0.9), d.sh, B('sub', ['0---------------', '----------------'], 0.8), d.rim], { fall: 2, rev: 0.5, cut: { pad: [0.8, 1.4] } }),
      bld: S(8, pa, [pad, M('pluck', riff, 1, { oct: 12 }), D('kD', 'X...X...X...X...', 0.85, { per: 8, on: [0, 1, 2, 3, 4, 5] }), R('sD', 4, 0.85), d.hh, B('reese', ['0---------------', '----------------'], 0.8, { oct: 12 })], { rise: 4, cut: { pluck: [0.6, 2.6], reese: [0.4, 1.6], pad: [1, 2] } }),
      B: S(16, pb, [d.k2, d.kf, d.sn, d.sf, d.gh, d.hh, d.h16, d.ho, d.tom, reeseB, subB, C('saws', ['x-----x---......', 'x---..x---..x---'], 0.85), M('lead', long, 1, { oct: -12 })], { crash: 0.9, imp: 0.8, fall: 2 }),
      B2: S(16, pb, [d.k1, d.kf, d.sn, d.sf2, d.gh, d.hh, d.h16, d.ho, d.rd, d.tom2, reeseB, subB, C('saws', ['x-----x---......', 'x---..x---..x---'], 0.85), M('lead', long), arp, d.rim], { crash: 0.7 }),
      brg: S(8, pa, [D('kD', 'X.........X.....', 1, N8), d.kf, D('sD', '........X.......', 1, N8), d.sf, d.sh, d.rim, B('sub', ['0-------..0-....', '0-------4-..2-..']), pad, M('pluck', riff, 0.9), arp], { fall: 2, rev: 0.5 }),
      A3: S(16, pa, [...core, d.rd, d.rim, reese, sub, stabs, C('saws', HOLD2, 0.6, { min: 0.55 }), M('lead', riff), M('pluck', long, 0.7, { oct: 0 })], { crash: 0.9, imp: 0.8 }),
      B3: S(16, pb, [d.k2, d.kf, d.sn, d.sf, d.gh, d.hh, d.h16, d.ho, d.rd, d.tom, reeseB, subB, stabs, M('lead', long), M('pluck', riff, 0.7, { oct: 12, per: 16, on: [8, 9, 10, 11, 12, 13, 14, 15] })], { crash: 0.8 }),
      brk2: S(8, pa, [pad, M('pluck', riff, 0.9), A('bell', ['0.2.4.2.1.3.5.3.', '0.2.4.2.6.5.3.1.'], 0.7), d.sh, d.rim, B('sub', ['0---------------', '----------------'], 0.8)], { fall: 2, rev: 0.5 }),
      fin: S(2, ['6'], [pad, R('sD', 2, 0.9), D('kD', 'X...X...X...X...', 0.9), B('reese', ['0---------------', '----------------'], 0.8, { oct: 12 })], { rise: 2, cut: { reese: [0.5, 2] } }),
    },
  };
})();

/* ================================================================== 3. LIMFJORDSBROEN (bridge at sunset, Vestbyen)
   174 bpm liquid drum and bass in A minor. Fmaj7 G Am7 Em7, two bars each. Second part: Dm7 Em7 Fmaj9 G.
   Tune (whistle): E C E A E / D B D G D / C E A C A E / B G E D E, every phrase a third down and back up to the fifth.
   Electric piano chords, a warm sub that walks to the fifth and the octave, bells that climb the chord. */
const bro = (() => {
  const pa = ['5+7', '6', '0+7', '4+7'], pb = ['3+7', '4+7', '5+9', '6'], d = dnb();
  const tune = '4:8 2:4 4:4 7:12 4:4 | 3:8 1:4 3:4 6:12 3:4 | 2:8 4:4 7:4 9:8 7:4 4:4 | 8:8 6:4 4:4 3:8 4:8';
  const tune2 = '3:2 5:2 7:2 9:2 7:4 5:4 9:6 7:6 5:4 | 4:2 6:2 8:2 10:2 8:4 6:4 10:6 8:6 6:4 | 5:2 7:2 9:2 11:2 9:4 7:4 12:6 11:6 9:4 | 6:2 8:2 10:2 13:2 10:4 8:4 10:8 8:8';
  const ba = ['0-----..0-..4-7-', '0---....2-..4-0.'], bb = ['0-----0-....4-2-', '0---..0-4-..7-..'];
  const ep = C('keys', ['x-----x---..x---', '..x---..x-----..']), ep2 = C('keys', ['x---..x---..x---', '......x---x-----']), pad = C('pad', HOLD2);
  const bells = A('bell', ['0.2.1.3.2.4.3.5.', '4.3.2.1.3.2.1.0.'], 0.8, { min: 0.45 }), sub = B('sub', ba), subB = B('sub', bb), mid = B('hbass', ba, 0.6, { oct: 12 }), midB = B('hbass', bb, 0.6, { oct: 12 });
  const core = [d.k1, d.kf, d.sn, d.sf, d.gh, d.hh, d.h16, d.ho, d.tom];
  return {
    vol: 0.58, bpm: 174, key: 9, scale: 'minor', reg: 57, bl: 29, cr: 2, scRel: 0.3, rev: 2.3, swing: 0.08, loop: 1,
    form: ['pre', 'A', 'A2', 'brk', 'bld', 'B', 'B2', 'brg', 'A3', 'B3', 'brk2', 'bld'],
    alt: ['pre', 'B', 'A2', 'brk2', 'bld', 'A', 'B2', 'brg', 'B3', 'A3', 'brk', 'bld'],
    fin: ['fin', 'B2', 'A3', 'B3', 'A3'],
    sec: {
      pre: S(4, ['4+7'], [pad, C('keys', ['x-----x---..x---']), A('bell', ['0.2.1.3.2.4.3.5.'], 0.7), D('sh', 'x.xxx.xxx.xxx.xx', 0.6), R('sD', 2, 0.7), D('kD', 'X.......X.......', 0.8, { per: 4, on: [0, 1] })], { rise: 3, cut: { keys: [0.5, 1.6], pad: [0.7, 2] }, rev: 0.5 }),
      A: S(16, pa, [...core, sub, mid, ep, pad, bells, M('whistle', tune, 1, { per: 16, on: [8, 9, 10, 11, 12, 13, 14, 15] })], { crash: 0.8, imp: 0.7, fall: 2 }),
      A2: S(16, pa, [d.k2, d.kf, d.sn, d.sf2, d.gh, d.hh, d.h16, d.ho, d.rd, d.tom2, sub, mid, ep, pad, M('whistle', tune), C('saws', HOLD2, 0.55, { min: 0.6 }), bells], { crash: 0.6 }),
      brk: S(8, pb, [pad, ep2, M('pluck', tune2, 0.9), d.sh, B('sub', ['0---------------', '----------------'], 0.8), d.rim], { fall: 2, rev: 0.5 }),
      bld: S(8, pa, [pad, ep, M('whistle', tune, 0.9), D('kD', 'X...X...X...X...', 0.8, { per: 8, on: [0, 1, 2, 3, 4, 5] }), R('sD', 4, 0.8), d.hh, B('sub', ['0---------------', '----------------'], 0.8)], { rise: 4, cut: { keys: [0.7, 2], pad: [1, 2] } }),
      B: S(16, pb, [d.k2, d.kf, d.sn, d.sf, d.gh, d.hh, d.h16, d.ho, d.tom, subB, midB, ep2, pad, M('pluck', tune2), C('saws', ['x-----x---......', 'x---..x---..x---'], 0.7)], { crash: 0.8, imp: 0.7, fall: 2 }),
      B2: S(16, pb, [d.k1, d.kf, d.sn, d.sf2, d.gh, d.hh, d.h16, d.ho, d.rd, d.tom2, subB, midB, ep2, pad, M('pluck', tune2), M('whistle', tune2, 0.8, { oct: 0, x: 1, per: 16, on: [8, 9, 10, 11, 12, 13, 14, 15] }), C('saws', ['x-----x---......', 'x---..x---..x---'], 0.7), d.rim], { crash: 0.6 }),
      brg: S(8, pa, [D('kD', 'X.........X.....', 1, N8), d.kf, D('sD', '........X.......', 1, N8), d.sf, d.sh, d.rim, B('sub', ['0-------..0-....', '0-------4-..2-..']), pad, ep, bells], { fall: 2, rev: 0.5 }),
      A3: S(16, pa, [...core, d.rd, d.rim, sub, mid, ep, pad, C('saws', ['x-----x---......', 'x---..x---..x---'], 0.7), M('whistle', tune), M('pluck', tune, 0.7, { oct: 12 }), bells], { crash: 0.8, imp: 0.7 }),
      B3: S(16, pb, [d.k2, d.kf, d.sn, d.sf, d.gh, d.hh, d.h16, d.ho, d.rd, d.tom, subB, midB, ep2, pad, M('whistle', tune2), C('saws', HOLD2, 0.6), bells], { crash: 0.7 }),
      brk2: S(8, pa, [pad, ep, M('bell', tune, 0.9), d.sh, d.rim, B('sub', ['0---------------', '----------------'], 0.8)], { fall: 2, rev: 0.5 }),
      fin: S(2, ['6'], [pad, R('sD', 2, 0.9), D('kD', 'X...X...X...X...', 0.9), C('keys', HOLD1)], { rise: 2 }),
    },
  };
})();

/* ================================================================== 4. GAMMEL BY (old town in the morning)
   170 bpm nimble break in B dorian. Bm7 E Bm7 A, two bars each (the major IV is the dorian colour). Second part: D E Bm7 F#m7.
   Riff (pluck, eighths): F# A B A F# D / F# A B D B, then the same shape on each chord. A bouncing FM bass that jumps to the octave,
   chord stabs off the beat, a busier break with the kick on the "and" of two. */
const gammelby = (() => {
  const pa = ['0+7', '3', '0+7', '6'], pb = ['2', '3', '0+7', '4+7'], d = dnb('kB', 'sB');
  const riff = '4:2 6:2 7:2 6:2 4:4 2:4 4:2 6:2 7:2 9:2 7:8 | 5:2 7:2 10:2 7:2 5:4 3:4 5:2 7:2 10:2 12:2 10:8 | 4:2 6:2 7:2 6:2 4:4 2:4 9:2 7:2 6:2 4:2 2:8 | 8:2 6:2 10:2 8:2 6:4 3:4 8:2 10:2 13:2 10:2 8:8';
  const riffB = '9:4 7:2 9:2 11:4 9:4 7:6 4:2 7:8 | 10:4 7:2 10:2 12:4 10:4 7:6 5:2 7:8 | 11:4 9:2 11:2 13:4 11:4 9:6 7:2 9:8 | 11:4 8:2 11:2 13:4 11:4 8:6 6:2 4:8';
  const ba = ['0..0..7.0...0.2.', '0..0..7.4.2.0...'], bb = ['0.0...7.0..0..4.', '0..0..4.7...0...'];
  const kb = D('kB', ['X.....x...X.....', 'X..x......X..x..'], 1, N8), kb2 = D('kB', ['X.....x...X...x.', 'X.x.......X.....'], 1, N8);
  const bass = B('neuro', ba, 1, { oct: 12 }), sub = B('sub', ba), bassB = B('neuro', bb, 1, { oct: 12 }), subB = B('sub', bb);
  const stabs = C('stab', ['..x..x....x..x..', '..x..x..x...x...']), pad = C('pad', HOLD2), arp = A('arp', ['0.1.2.3.4.3.2.1.', '0.2.1.3.2.4.3.5.'], 1, { min: 0.5 });
  const core = [kb, d.kf, d.sn, d.sf, d.gh, d.hh, d.h16, d.ho, d.tom, D('cb', '......x.......x.', 0.6, { min: 0.6 })];
  return {
    vol: 0.545, bpm: 170, key: 11, scale: 'dorian', reg: 54, bl: 30, cr: 2, scRel: 0.3, rev: 1.5, swing: 0.12, loop: 1,
    form: ['pre', 'A', 'A2', 'brk', 'bld', 'B', 'B2', 'brg', 'A3', 'B3', 'brk2', 'bld'],
    fin: ['fin', 'B2', 'A3', 'B3', 'A3'],
    sec: {
      pre: S(4, ['0+7'], [pad, A('arp', ['0.1.2.3.4.3.2.1.']), D('rim', '..x.....x....x..', 0.8), D('sh', 'x.xxx.xxx.xxx.xx', 0.6), R('sB', 2, 0.8), D('kB', 'X.......X.......', 0.9, { per: 4, on: [0, 1] })], { rise: 3, cut: { arp: [0.5, 2.4], pad: [0.7, 2] }, rev: 0.5 }),
      A: S(16, pa, [...core, bass, sub, stabs, M('pluck', riff), arp], { crash: 0.8, imp: 0.7, fall: 2 }),
      A2: S(16, pa, [kb2, d.kf, d.sn, d.sf2, d.gh, d.hh, d.h16, d.ho, d.rd, d.tom2, d.rim, bass, sub, stabs, M('pluck', riff), M('lead', riff, 0.8, { oct: 12, min: 0.5 }), arp], { crash: 0.6 }),
      brk: S(8, pb, [pad, C('keys', ['x-----x---------', '......x---x-----']), M('bell', riffB, 0.9), d.sh, d.rim, B('sub', ['0---------------', '----------------'], 0.8)], { fall: 2, rev: 0.5 }),
      bld: S(8, pa, [pad, M('pluck', riff, 1, { oct: 12 }), D('kB', 'X...X...X...X...', 0.85, { per: 8, on: [0, 1, 2, 3, 4, 5] }), R('sB', 4, 0.85), d.hh, B('neuro', ['0.0.0.0.0.0.0.0.'], 0.8, { oct: 12 })], { rise: 4, cut: { pluck: [0.6, 2.6], neuro: [0.3, 1.6], pad: [1, 2] } }),
      B: S(16, pb, [kb2, d.kf, d.sn, d.sf, d.gh, d.hh, d.h16, d.ho, d.tom, bassB, subB, C('saws', ['x--...x--.....x-', '..x--.....x--...'], 0.8), M('lead', riffB), arp], { crash: 0.8, imp: 0.7, fall: 2 }),
      B2: S(16, pb, [kb, d.kf, d.sn, d.sf2, d.gh, d.hh, d.h16, d.ho, d.rd, d.tom2, d.rim, bassB, subB, C('saws', ['x--...x--.....x-', '..x--.....x--...'], 0.8), stabs, M('lead', riffB), M('pluck', riffB, 0.7, { oct: 12 }), arp], { crash: 0.6 }),
      brg: S(8, pa, [D('kB', 'X.........X.....', 1, N8), d.kf, D('sB', '........X.......', 1, N8), d.sf, d.sh, d.rim, B('sub', ['0-------..0-....', '0-------4-..2-..']), pad, M('pluck', riff, 0.9), arp], { fall: 2, rev: 0.5 }),
      A3: S(16, pa, [...core, d.rd, d.rim, bass, sub, stabs, C('saws', HOLD2, 0.55, { min: 0.55 }), M('pluck', riff), M('lead', riffB, 0.85), arp], { crash: 0.8, imp: 0.7 }),
      B3: S(16, pb, [kb2, d.kf, d.sn, d.sf, d.gh, d.hh, d.h16, d.ho, d.rd, d.tom, bassB, subB, stabs, M('lead', riffB), M('pluck', riff, 0.7, { oct: 12, per: 16, on: [8, 9, 10, 11, 12, 13, 14, 15] })], { crash: 0.7 }),
      brk2: S(8, pa, [pad, M('bell', riff, 0.8), C('keys', ['x-----x---------', '......x---x-----']), d.sh, d.rim, B('sub', ['0---------------', '----------------'], 0.8)], { fall: 2, rev: 0.5 }),
      fin: S(2, ['6'], [pad, R('sB', 2, 0.9), D('kB', 'X...X...X...X...', 0.9), B('neuro', ['0.0.0.0.0.0.0.0.'], 0.8, { oct: 12 })], { rise: 2, cut: { neuro: [0.4, 2] } }),
    },
  };
})();

/* ================================================================== 5. SKOVBAKKEN (the hills on a clear afternoon)
   174 bpm uplifting drum and bass in D major. D A Bm7 G(add9), two bars each. Second part: Bm7 G D A.
   Anthem (lead): F# A F# D E / A C# A E C# / F# D F# A F# / G B G B D, held notes that fall back on the chord every bar.
   Wide saw chords, a piano-like pluck that climbs, a sub that pushes to the fifth before every change. */
const bakker = (() => {
  const pa = ['0', '4', '5+7', '3+a'], pb = ['5+7', '3', '0', '4'], d = dnb();
  const anthem = '2:6 4:2 2:4 0:2 1:2 0:6 2:2 4:8 | 4:6 6:2 4:4 8:2 6:2 8:6 6:2 4:8 | 9:6 7:2 9:4 11:2 9:2 7:6 5:2 4:8 | 7:6 5:2 3:4 5:2 7:2 8:6 7:2 5:8';
  const climb = '5:2 7:2 9:2 11:2 12:4 9:4 11:6 9:2 7:8 | 3:2 5:2 7:2 10:2 12:4 10:4 7:6 5:2 3:8 | 0:2 2:2 4:2 7:2 9:4 7:4 4:6 2:2 0:8 | 4:2 6:2 8:2 11:2 13:4 11:4 8:6 6:2 4:8';
  const ba = ['0-----..0-..0-4-', '0---..0-....2-4-'], bb = ['0-----0-..0-7-..', '0---0-..4-..2-0-'];
  const saws = C('saws', ['x-------x---x---', 'x-----x-----x---'], 1, { top: 1 }), pad = C('pad', HOLD2), keys = C('keys', ['x---..x---..x---', '..x---..x-----..']);
  const arp = A('pluck', ['0.2.1.3.2.4.3.5.', '4.3.2.1.3.2.1.0.'], 0.6, { min: 0.45, oct: 12 }), sub = B('sub', ba), mid = B('hbass', ba, 0.6, { oct: 12 }), subB = B('sub', bb), midB = B('hbass', bb, 0.6, { oct: 12 });
  const core = [d.k1, d.kf, d.sn, d.sf, d.gh, d.hh, d.h16, d.ho, d.tom];
  return {
    vol: 0.59, bpm: 174, key: 2, scale: 'major', reg: 57, bl: 31, cr: 2, scRel: 0.3, rev: 2.2, swing: 0.07, loop: 1,
    form: ['pre', 'A', 'A2', 'brk', 'bld', 'B', 'B2', 'brg', 'A3', 'B3', 'brk2', 'bld'],
    fin: ['fin', 'B2', 'A3', 'B3', 'A3'],
    sec: {
      pre: S(4, ['4'], [pad, keys, D('sh', 'x.xxx.xxx.xxx.xx', 0.6), R('sD', 2, 0.75), D('kD', 'X.......X.......', 0.85, { per: 4, on: [0, 1] }), A('pluck', ['0.2.1.3.2.4.3.5.'], 0.6, { oct: 12 })], { rise: 3, cut: { pluck: [0.5, 2], pad: [0.7, 2] }, rev: 0.5 }),
      A: S(16, pa, [...core, sub, mid, saws, keys, arp, M('lead', anthem, 1, { per: 16, on: [8, 9, 10, 11, 12, 13, 14, 15] })], { crash: 0.8, imp: 0.7, fall: 2 }),
      A2: S(16, pa, [d.k2, d.kf, d.sn, d.sf2, d.gh, d.hh, d.h16, d.ho, d.rd, d.tom2, sub, mid, saws, keys, M('lead', anthem), arp], { crash: 0.6 }),
      brk: S(8, pb, [pad, keys, M('pluck', climb, 0.9), d.sh, d.rim, B('sub', ['0---------------', '----------------'], 0.8)], { fall: 2, rev: 0.5 }),
      bld: S(8, pa, [pad, keys, M('pluck', anthem, 1, { oct: 12 }), D('kD', 'X...X...X...X...', 0.8, { per: 8, on: [0, 1, 2, 3, 4, 5] }), R('sD', 4, 0.8), d.hh, C('saws', HOLD2, 0.7)], { rise: 4, cut: { pluck: [0.6, 2.4], saws: [0.15, 1], pad: [1, 2] } }),
      B: S(16, pb, [d.k2, d.kf, d.sn, d.sf, d.gh, d.hh, d.h16, d.ho, d.tom, subB, midB, saws, M('pluck', climb), pad], { crash: 0.8, imp: 0.7, fall: 2 }),
      B2: S(16, pb, [d.k1, d.kf, d.sn, d.sf2, d.gh, d.hh, d.h16, d.ho, d.rd, d.tom2, d.rim, subB, midB, saws, keys, M('pluck', climb), M('lead', climb, 0.85, { per: 16, on: [8, 9, 10, 11, 12, 13, 14, 15] })], { crash: 0.6 }),
      brg: S(8, pa, [D('kD', 'X.........X.....', 1, N8), d.kf, D('sD', '........X.......', 1, N8), d.sf, d.sh, d.rim, B('sub', ['0-------..0-....', '0-------4-..2-..']), pad, keys, M('bell', anthem, 0.8)], { fall: 2, rev: 0.5 }),
      A3: S(16, pa, [...core, d.rd, d.rim, sub, mid, saws, keys, M('lead', anthem), M('bell', anthem, 0.6, { oct: 12 }), arp], { crash: 0.8, imp: 0.7 }),
      B3: S(16, pb, [d.k2, d.kf, d.sn, d.sf, d.gh, d.hh, d.h16, d.ho, d.rd, d.tom, subB, midB, saws, keys, M('lead', climb), arp], { crash: 0.7 }),
      brk2: S(8, pa, [pad, keys, M('bell', anthem, 0.9), d.sh, d.rim, B('sub', ['0---------------', '----------------'], 0.8)], { fall: 2, rev: 0.5 }),
      fin: S(2, ['4'], [pad, R('sD', 2, 0.9), D('kD', 'X...X...X...X...', 0.9), C('saws', HOLD1, 0.7)], { rise: 2, cut: { saws: [0.2, 1] } }),
    },
  };
})();

/* ================================================================== 6. DAGSLYS (free drive by day)
   124 bpm house with a synthwave tint in F# minor. D(add9) E F#m7 F#m7, two bars each. Second part: Bm7 E A Dmaj7.
   Brass hook: F# A D A / E G# B G# / F# A C# A, a rising third and a fifth that hangs. Four on the floor, off-beat open hat,
   a bass that sits between the kicks in the verse and runs in octaves in the drop. */
const dag = (() => {
  const pa = ['5+a', '6', '0+7', '0+7'], pb = ['3+7', '6', '2', '5+7'];
  const hook = '7:4 9:4 12:6 9:2 7:8 6:4 5:4 | 6:4 8:4 10:6 8:2 6:8 8:4 10:4 | 7:4 9:4 11:6 9:2 7:8 6:4 4:4 | 4:4 6:4 7:6 6:2 4:12 .:4';
  const hookB = '3:2 5:2 7:2 9:2 7:4 5:4 7:8 9:8 | 6:2 8:2 10:2 13:2 10:4 8:4 10:8 8:8 | 2:2 4:2 7:2 9:2 7:4 4:4 7:8 9:8 | 5:2 7:2 9:2 11:2 9:4 7:4 5:12 .:4';
  const kick = D('kH', 'X...X...X...X...'), clap = D('cl', '....X.......X...', 1, N8), clapF = D('cl', '....X.......X.xx', 1, F8), oh = D('ho', '..x...x...x...x.', 0.9), hh = D('hc', ['x.i.x.i.x.i.x.i.', 'x.i.x.i.x.i.x.ix'], 1.1), sh = D('sh', 'x.xxx.xxx.xxx.xx', 0.9, { min: 0.4 });
  const rim = D('rim', ['...x..x.....x...', '...x..x...x..x..'], 0.8), tom = D('tM', '..........x..x.x', 0.8, F8);
  const bv = B('hbass', ['..0-..0-..0-..0-', '..0-..0-..0-..4-']), bd = B('hbass', ['0.0.7.0.0.0.7.0.', '0.0.7.0.0.4.7.4.']), subv = B('sub', ['..0-..0-..0-..0-'], 0.6), subd = B('sub', ['0---..0-0---..0-'], 0.7);
  const pad = C('pad', HOLD2), arp = A('arp', ['0.2.1.3.0.2.1.3.', '0.2.1.3.4.3.2.1.']), stabs = C('stab', ['..x...x...x...x.', '..x...x..x..x...'], 0.9), saws = C('saws', ['x-----x---......', 'x---..x---..x---'], 0.9);
  return {
    vol: 0.675, bpm: 124, key: 6, scale: 'minor', reg: 54, bl: 30, cr: 2, scRel: 0.45, rev: 2.1, loop: 1, floor: 0.6,
    form: ['intro', 'v1', 'bld', 'drop', 'brk', 'v2', 'bld2', 'drop2', 'drop3', 'out'],
    sec: {
      intro: S(8, pa, [pad, arp, D('kH', 'X...X...X...X...', 0.9, { per: 8, on: [4, 5, 6, 7] }), D('hc', 'x.i.x.i.x.i.x.i.', 0.7), D('rim', '...x..x.....x...', 0.6)], { cut: { arp: [0.5, 1.4], pad: [0.7, 1.3] }, rev: 0.5 }),
      v1: S(16, pa, [kick, clap, clapF, oh, hh, bv, subv, pad, arp, stabs, M('brass', hook, 0.9, { per: 16, on: [8, 9, 10, 11, 12, 13, 14, 15] })], { crash: 0.7, imp: 0.5 }),
      bld: S(8, pa, [pad, arp, M('pluck', hook, 1, { oct: 0 }), D('kH', 'X...X...X...X...', 0.9, { per: 8, on: [0, 1, 2, 3] }), R('cl', 4, 0.8), hh, B('hbass', ['0.0.0.0.0.0.0.0.'], 0.8)], { rise: 4, cut: { pluck: [0.7, 2.6], arp: [1, 2.4], hbass: [0.6, 2], pad: [1, 2] } }),
      drop: S(16, pa, [kick, clap, clapF, oh, hh, sh, tom, bd, subd, saws, arp, M('brass', hook), M('lead', hook, 0.6, { oct: 12, per: 16, on: [8, 9, 10, 11, 12, 13, 14, 15] })], { crash: 0.9, imp: 0.8, fall: 2 }),
      brk: S(8, pb, [pad, C('keys', ['x-----x---------', '......x---x-----']), M('bell', hookB, 0.9), sh, rim, B('sub', ['0---------------', '----------------'], 0.7)], { fall: 2, rev: 0.5 }),
      v2: S(16, pb, [kick, clap, clapF, oh, hh, rim, B('hbass', ['..0-..0-..0-..0-', '..0-..0-..4-..7-']), subv, pad, stabs, M('pluck', hookB), C('keys', ['......x---......', '..........x-----'], 0.8)], { crash: 0.6, imp: 0.5 }),
      bld2: S(8, pb, [pad, M('pluck', hookB, 1, { oct: 12 }), D('kH', 'X...X...X...X...', 0.9, { per: 8, on: [0, 1, 2, 3, 4, 5] }), R('cl', 4, 0.8), hh, B('hbass', ['0.0.0.0.0.0.0.0.'], 0.8)], { rise: 4, cut: { pluck: [0.7, 2.6], hbass: [0.6, 2], pad: [1, 2] } }),
      drop2: S(16, pa, [kick, clap, clapF, oh, hh, sh, rim, tom, B('hbass', ['0.0.7.0.0.7.0.7.', '0.0.7.0.4.4.7.4.']), subd, saws, stabs, M('brass', hook), M('lead', hook, 0.7, { oct: 12 }), arp], { crash: 0.9, imp: 0.8, fall: 2 }),
      drop3: S(8, pb, [kick, clap, clapF, oh, hh, sh, bd, subd, saws, M('brass', hookB), arp], { crash: 0.7 }),
      out: S(8, pa, [pad, arp, D('hc', 'x.i.x.i.x.i.x.i.', 0.6), kick, bv, D('rim', '...x..x.....x...', 0.6)], { crash: 0.6, rev: 0.5, cut: { arp: [1.2, 0.6] } }),
    },
  };
})();

/* ================================================================== 7. NATKØRSEL (free drive at night and in the blue hour)
   120 bpm, deep and sparse, in C minor. Cm9 Abmaj7 Fm7 Gm7, four bars each: the harmony moves like street lamps going by.
   Motif (bell): G Eb D, then nothing for a bar, then G Eb Bb G. Soft kick, rim, a sub that leaves holes, electric piano with long echoes. */
const nat = (() => {
  const pa = ['0+9', '5+7', '3+7', '4+7'], pb = ['5+7', '6', '0+9', '0+9'];
  const motif = '4:6 2:6 1:4 .:16 4:6 2:6 6:4 4:12 .:4 | 4:6 2:6 0:4 .:16 7:6 4:6 2:4 0:12 .:4 | 2:6 0:6 -2:4 .:16 5:6 3:6 2:4 0:12 .:4 | 3:6 1:6 -1:4 .:16 4:6 6:6 8:4 8:12 .:4';
  const line = '7:8 9:8 11:12 9:4 7:16 .:16 | 8:8 10:8 13:12 10:4 8:16 .:16 | 9:8 7:8 4:12 7:4 8:16 .:16 | 7:8 4:8 2:12 4:4 1:16 .:16';
  const kick = D('kS', 'X...X...X...X...'), rim = D('rim', ['....x..x....x...', '....x.......x.x.']), sh = D('sh', 'i.xii.xii.xii.xi', 1), hh = D('hc', '..x...x...x...x.', 1.1), oh = D('ho', '..............x.', 0.8, { per: 4, on: [3] });
  const sub = B('sub', ['0-------..0-....', '........0---4-..', '0-------..0-....', '..0-..7-....4-0-']), mid = B('hbass', ['0-------..0-....', '........0---4-..', '0-------..0-....', '..0-..7-....4-0-'], 0.45, { oct: 12 });
  const ep = C('keys', ['x-------......x-', '................', '..x-----....x---', '................']), pad = C('pad', ['x---------------', '----------------', '----------------', '----------------'], 0.9);
  return {
    vol: 0.86, bpm: 120, key: 0, scale: 'minor', reg: 55, bl: 29, cr: 4, scRel: 0.5, rev: 3, damp: 3800, dfb: 0.5, loop: 1, floor: 0.55,
    form: ['intro', 'a', 'a2', 'b', 'a3', 'b2', 'out'],
    sec: {
      intro: S(8, pa, [pad, ep, M('bell', motif, 0.8), D('sh', 'i.xii.xii.xii.xi', 0.4)], { cut: { pad: [0.6, 1], keys: [0.6, 1] } }),
      a: S(16, pa, [kick, rim, sh, sub, pad, ep, M('bell', motif, 1.25)], { imp: 0.5 }),
      a2: S(16, pa, [kick, rim, sh, hh, oh, sub, mid, pad, ep, M('bell', motif, 1.25), A('arp', ['0...2...1...3...', '..4...2...1.....'], 0.8)], { rev: 0.4 }),
      b: S(16, pb, [kick, rim, hh, sh, D('cl', '............X...', 0.6, { per: 2, on: [1] }), B('sub', ['0-------..0-....', '........0---4-..', '0---..0-..0-....', '..0-..7-....2-0-']), pad, C('keys', ['..x---....x-----', '................', 'x-----..x-......', '................']), M('whistle', line, 0.8)], { imp: 0.5, fall: 2 }),
      a3: S(16, pa, [kick, rim, sh, hh, oh, sub, mid, pad, ep, M('bell', motif, 0.9), M('whistle', motif, 0.6, { oct: 12, per: 16, on: [8, 9, 10, 11, 12, 13, 14, 15] }), A('arp', ['0...2...1...3...', '..4...2...1.....'], 0.8), C('stab', ['......x.........', '................', '..........x.....', '................'], 0.7)], { crash: 0.5 }),
      b2: S(16, pb, [kick, rim, hh, sh, oh, D('cl', '....X.......X...', 0.6), sub, mid, pad, ep, M('whistle', line, 0.85), M('bell', line, 0.6, { oct: 12 }), A('arp', ['0.2.1.3.0.2.1.3.', '0.2.1.3.4.3.2.1.'], 0.7)], { imp: 0.5, rev: 0.4 }),
      out: S(8, pa, [pad, ep, M('bell', motif, 0.8), rim, D('sh', 'i.xii.xii.xii.xi', 0.5), B('sub', ['0---------------', '----------------', '----------------', '................'], 0.8)], { fall: 2 }),
    },
  };
})();

/* ================================================================== 8. BLÅ BLINK (the police are after you)
   150 bpm tense breakbeat in A phrygian. Am Am Bb Am, two bars each: the flat second is the threat. Second part: Am Gm Bb Bb.
   Ostinato (pluck, eighths): A E A Bb A E A E, the Bb is the nervous note; it climbs to E C A E at the end of the phrase.
   A bass that hammers the root in sixteenths, short chord stabs, toms that tumble at the end of every eight bars. */
const jagt = (() => {
  const pa = ['0', '0', '1', '0'], pb = ['0', '6', '1', '1'];
  const ost = '7:2 4:2 7:2 8:2 7:2 4:2 7:2 4:2 7:2 4:2 7:2 8:2 7:2 4:2 2:2 4:2 | 7:2 4:2 7:2 8:2 7:2 4:2 7:2 4:2 7:2 4:2 7:2 8:2 7:2 4:2 9:2 7:2 | 8:2 5:2 8:2 10:2 8:2 5:2 8:2 5:2 8:2 5:2 8:2 10:2 12:2 10:2 8:2 5:2 | 7:2 4:2 7:2 8:2 7:2 4:2 7:2 4:2 11:4 9:4 7:4 4:4';
  const call = '11:8 9:4 7:4 11:8 14:8 | 6:8 8:4 10:4 13:8 10:8 | 12:8 10:4 8:4 12:8 15:8 | 12:6 10:6 8:4 5:8 8:8';
  const kb = D('kB', ['X.....x...X.....', 'X..x......X..x..'], 1, N8), kf = D('kB', 'X..x..x...x.....', 1, F8), sn = D('sB', '....X.......X...', 1, N8), sf = D('sB', '....X..x....X.x.', 1, F8);
  const gh = D('gh', ['.......i.o......', '..i....i.o.....i'], 1, N8), hh = D('hc', 'xixoxixoxixoxixo', 0.9), oh = D('ho', '..x...x...x...x.', 0.7, { min: 0.6 }), toms = [D('tH', '........x.x.....', 0.9, F8), D('tM', '...........x.x..', 0.9, F8), D('tL', '..............xx', 0.9, F8)];
  const bass = B('neuro', ['0.00.0.00.00.0.7', '0.00.0.00.00.4.2'], 1, { oct: 12 }), sub = B('sub', ['0--0--0-0--0--0-', '0--0--0-0--0-4-2']), bassB = B('reese', ['0-----0-..0---..', '0---..0-4-..0-0.'], 1, { oct: 12 }), subB = B('sub', ['0-----0-..0---..', '0---..0-4-..0-0.']);
  const stabs = C('stab', ['X.......x..x....', '......x.....x.x.']), pad = C('pad', HOLD2, 0.8), cb = D('cb', '..x...x...x...x.', 0.6);
  return {
    vol: 0.51, bpm: 150, key: 9, scale: 'phrygian', reg: 57, bl: 31, cr: 2, scRel: 0.32, rev: 1.5, swing: 0.05, loop: 1, floor: 0.7,
    form: ['in', 'A', 'A2', 'B', 'brk', 'A3', 'B2', 'A4'],
    sec: {
      in: S(4, ['0'], [pad, M('pluck', '7:2 4:2 7:2 8:2 7:2 4:2 7:2 4:2'), R('sB', 2, 0.9), D('kB', 'X.......X.......', 0.9), B('sub', ['0---------------', '----------------'], 0.8), ...toms.map(t => ({ ...t, o: { per: 4, on: [3] } }))], { rise: 3, imp: 0.8, cut: { pluck: [0.5, 2.4] } }),
      A: S(16, pa, [kb, kf, sn, sf, gh, hh, ...toms, bass, sub, stabs, M('pluck', ost)], { crash: 0.9, imp: 0.8, fall: 2, cut: { neuro: [0.6, 1.5] } }),
      A2: S(16, pa, [kb, kf, sn, sf, gh, hh, oh, cb, ...toms, bass, sub, stabs, M('pluck', ost), M('lead', ost, 0.7, { oct: 12, per: 16, on: [8, 9, 10, 11, 12, 13, 14, 15] })], { crash: 0.6, cut: { neuro: [0.6, 1.6] } }),
      B: S(16, pb, [kb, kf, sn, sf, gh, hh, oh, ...toms, bassB, subB, C('saws', ['x-----x---......', 'x---..x---..x---'], 0.8), M('brass', call), M('pluck', ost, 0.6, { per: 16, on: [0, 1, 2, 3] })], { crash: 0.8, imp: 0.7, fall: 2 }),
      brk: S(8, pa, [pad, M('pluck', ost), D('kB', 'X.......X.......', 0.9), D('rim', '..x..x....x..x..', 0.9), hh, B('sub', ['0---------------', '----------------'], 0.8), R('sB', 2, 0.9), ...toms], { rise: 4, fall: 2, cut: { pluck: [0.5, 2.2] } }),
      A3: S(16, pa, [D('kB', ['X.....x...X...x.', 'X.x.......X..x..'], 1, N8), kf, sn, sf, gh, hh, oh, cb, ...toms, bass, sub, stabs, M('pluck', ost), M('lead', ost, 0.75, { oct: 12 }), C('saws', HOLD2, 0.5)], { crash: 0.9, imp: 0.8, cut: { neuro: [0.7, 1.7] } }),
      B2: S(16, pb, [kb, kf, sn, sf, gh, hh, oh, cb, ...toms, bassB, subB, C('saws', ['x-----x---......', 'x---..x---..x---'], 0.8), stabs, M('brass', call), M('lead', call, 0.7, { oct: 12 })], { crash: 0.8, fall: 2 }),
      A4: S(16, pa, [kb, kf, sn, sf, gh, hh, oh, ...toms, B('neuro', ['0.00.0.70.00.0.7', '0.00.0.70.07.4.2'], 1, { oct: 12 }), sub, stabs, M('pluck', ost, 1, { oct: 12 }), M('brass', call, 0.8)], { crash: 0.8, imp: 0.7, cut: { neuro: [0.7, 1.8] } }),
    },
  };
})();

/* ================================================================== 9. MÅLSTREG (results)
   87 bpm, half the speed of the race, in Bb major. Bb(add9) Gm7 Ebmaj7 F, two bars each. Second part: Ebmaj7 F Gm7 Bb.
   Tune (bell): F D C D F Bb / F D Bb D G F / Eb G Bb D Bb G / C A F A C: the tension is gone, everything resolves downwards.
   Electric piano, a round bass, a slow swung beat. */
const maal = (() => {
  const pa = ['0+a', '5+7', '3+7', '4'], pb = ['3+7', '4', '5+7', '0+a'];
  const tune = '4:4 2:4 1:4 2:4 4:8 7:8 | 4:4 2:4 0:4 2:4 5:8 4:8 | 3:4 5:4 7:4 9:4 7:8 5:8 | 8:4 6:4 4:4 6:4 8:12 .:4';
  const tuneB = '7:6 5:6 3:4 5:8 7:8 | 8:6 6:6 4:4 6:8 8:8 | 9:6 7:6 5:4 7:8 4:8 | 7:6 4:6 2:4 1:8 0:8';
  const kick = D('kS', ['X......x..X.....', 'X.....x...X..x..'], 1.2), sn = D('cl', '....X.......X...', 0.8), rim = D('rim', '....x.......x...', 0.9), hh = D('hc', 'x.x.x.x.x.x.x.xi', 1.1), sh = D('sh', '..x...x...x...x.', 0.9), oh = D('ho', '..............x.', 0.8, { per: 2, on: [1] });
  const bass = B('hbass', ['0-----..0-..4-7-', '0---....2-..4-0.'], 0.75), sub = B('sub', ['0-----..0-......', '0---............'], 0.7), ep = C('keys', ['x-----x---..x---', '..x---..x-----..'], 0.8), pad = C('pad', HOLD2, 0.85);
  return {
    vol: 0.94, bpm: 87, key: 10, scale: 'major', reg: 58, bl: 29, cr: 2, scRel: 0.25, rev: 2.6, swing: 0.14, fix: 0.7, loop: 1,
    form: ['fA', 'fB', 'fC', 'fB2', 'fD'],
    sec: {
      fA: S(8, pa, [pad, ep, M('bell', tune), sub, D('sh', '..x...x...x...x.', 0.5, { per: 8, on: [4, 5, 6, 7] })], { imp: 0.8, crash: 0.6 }),
      fB: S(16, pa, [kick, sn, rim, hh, oh, bass, sub, pad, ep, M('bell', tune), A('pluck', ['0...2...1...3...', '..4...2...1.....'], 0.6, { oct: 12 })], { crash: 0.4 }),
      fC: S(16, pb, [kick, sn, hh, sh, oh, B('hbass', ['0-----..0-..0-4-', '0---..0-....2-4-']), sub, pad, C('keys', ['x---..x---..x---', '......x---x-----']), M('whistle', tuneB, 0.8), A('bell', ['0.2.1.3.2.4.3.5.', '4.3.2.1.3.2.1.0.'], 0.5)], { imp: 0.5 }),
      fB2: S(16, pa, [kick, sn, rim, hh, sh, oh, bass, sub, pad, ep, M('bell', tune), M('whistle', tune, 0.6, { oct: 12, per: 16, on: [8, 9, 10, 11, 12, 13, 14, 15] }), C('saws', HOLD2, 0.5), A('pluck', ['0.2.1.3.0.2.1.3.', '0.2.1.3.4.3.2.1.'], 0.5, { oct: 12 })], { crash: 0.5 }),
      fD: S(8, pb, [pad, ep, M('bell', tuneB, 0.9), sh, rim, sub], { fall: 2 }),
    },
  };
})();

export const SONGS = { garage, havn, bro, gammelby, bakker, dag, nat, jagt, maal };
// names for a track list, should the game want to show one
export const TITLES = { garage: 'Værksted', havn: 'Havnefront', bro: 'Limfjordsbroen', gammelby: 'Gammel By', bakker: 'Skovbakken', dag: 'Dagslys', nat: 'Natkørsel', jagt: 'Blå Blink', maal: 'Målstreg' };
const RACE = { harbour: { song: 'havn' }, ostby: { song: 'havn', alt: 1, tr: -3 }, bridge: { song: 'bro' }, vestby: { song: 'bro', alt: 1, tr: 2 }, oldtown: { song: 'gammelby' }, hills: { song: 'bakker' } };
const NIGHT = { harbour: 1, ostby: 1, night: 1 };
export const TRACK_IDS = Object.keys(RACE);
// which piece plays for a state of the game
export function songFor(state, track) {
  const r = RACE[track] || RACE.harbour, s = SONGS[r.song];
  if (state === 'menu') return { song: 'garage' };
  if (state === 'race') return { song: r.song, form: r.alt ? s.alt : s.form, tr: r.tr || 0, pre: 1 };
  // last lap: two bars of drum roll, then the second drop a tone higher with every layer in
  if (state === 'final') return { song: r.song, form: s.fin, loop: 1, tr: (r.tr || 0) + 2, floor: 0.85, vol: 1.04 };
  if (state === 'finish') return { song: 'maal' };
  if (state === 'roam') return { song: NIGHT[track] ? 'nat' : 'dag' };
  if (state === 'chase') return { song: 'jagt' };
  return null;
}
