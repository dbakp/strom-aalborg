// STRØM: the score. Eleven original pieces of electronic racing music, written in scale degrees so that every note is in key by construction.
// What carries them is drums and bass: the hooks are short, low and rhythmic (two or three pitches), and there are no tunes to hum.
//   degrees     0 is the tonic, 7 the tonic an octave up, -1 the note below the tonic
//   chords      '5+7' is the chord on degree 5 with its seventh ('+9' seventh and ninth, '+a' added ninth, '+s' fourth for third, '+p' root, fifth and octave, '/3' other bass)
//   bass (B)    digits are scale steps above the chord root (0 root, 2 third, 4 fifth, 7 octave), a b c are steps below, - holds, . rests
//   chords (C)  x plays the whole chord in a close voicing, - holds
//   arps (A)    digits pick chord tones from the bottom of the voicing, past the top they continue an octave up
//   hooks (M)   'degree:length' in sixteenths, '.' is a rest; { rel } makes the hook move with the root of the chord
//   drums (D)   X x o i are four loudnesses, r t q are rolls of two, three and four inside one sixteenth; gk is a kick that only pumps
//   breaks (L)  slices of a recorded break: 0 to f is the sixteenth of its first bar, G to V of its second, - lets it run on
// One bar is 16 characters. Parts may list several bars; they repeat. { per, on, off } picks bars inside a cycle (fills),
// { min } lets a part in only when the race is intense enough.
// A section may also have: crash imp dn (cymbal, impact, falling sub on its first beat), fall (noise that sinks, bars), rise (noise and tone that climb, bars before the end),
// rev (reversed cymbal into the next one), hpf lpf ([from, to] Hz over everything), gap (sixteenths of silence at the end), stop (the tape is stopped over so many sixteenths), cut (filters of single instruments)
const D = (i, p, v = 1, o = {}) => ({ k: 'D', i, p, v, o }), B = (i, p, v = 1, o = {}) => ({ k: 'B', i, p, v, o }), C = (i, p, v = 1, o = {}) => ({ k: 'C', i, p, v, o });
const A = (i, p, v = 1, o = {}) => ({ k: 'A', i, p, v, o }), M = (i, m, v = 1, o = {}) => ({ k: 'M', i, m, v, o }), R = (i, bars, v = 1) => ({ k: 'R', i, bars, v, o: {} }), L = (i, p, v = 1, o = {}) => ({ k: 'L', i, p, v, o });
const S = (bars, prog, parts, o = {}) => ({ bars, prog, parts: parts.flat(9).filter(Boolean), ...o });
const HOLD2 = ['x---------------', '----------------'], ROOT2 = ['0---------------', '----------------'];
const F8 = { per: 8, on: [7] }, N8 = { per: 8, off: [7] }, F4 = { per: 4, on: [3] }, N4 = { per: 4, off: [3] }, late = { per: 16, on: [8, 9, 10, 11, 12, 13, 14, 15] }, four = { per: 8, on: [4, 5, 6, 7] };
const and = (o, ...l) => l.flat(9).map(p => ({ ...p, o: { ...p.o, ...o } }));   // the same parts under one more condition

/* ------------------------------------------------------------------ instruments
   a d s r amplitude, cut q env fa fd fs filter, lfo depth in octaves (lb: cycles per beat, locked to the bar), drive, post (what comes after the drive), sc sidechain, rev dly sends,
   lift: level at low and high race intensity, iv: how far the filter opens with intensity */
export const INS = {
  // low end: always in the middle
  sub: { v: 'fm', dist: 1.15, a: 0.004, d: 0.3, s: 1, r: 0.04, vol: 0.4, mono: 1, center: 1, sc: 0.92, port: 0.035, gate: 0.96, lift: [0.94, 1] },
  b808: { v: 'fm', m: [[1, 1.3, 0.2, 0.28]], drop: 0.6, dt: 0.02, dist: 2.2, a: 0.002, d: 1.2, s: 0.35, r: 0.09, vol: 0.46, mono: 1, center: 1, sc: 0.85, port: 0.07, gate: 1 },
  // mid basses: the sub carries the weight, these carry the character and are what a phone lets you hear
  reese: { v: 'syn', uni: 4, det: 36, spread: 0.6, cut: 3200, q: 0.6, a: 0.004, d: 0.2, s: 1, r: 0.045, kt: 0, vol: 0.27, hp: 105, drive: 3, post: { f: { t: 'lp', cut: 380, q: 1.5, lfo: 2.7, lb: 0.5 }, cho: 0.3 }, sc: 0.85, port: 0.05, mono: 1, lift: [0.85, 1.05], iv: 0.7 },
  neuro: { v: 'fm', m: [[1, 4.6, 0.16, 2.2], [2, 2.4, 0.1, 0.7]], fb: 0.45, dist: 3, a: 0.003, d: 0.25, s: 0.8, r: 0.035, vol: 0.25, hp: 110, drive: 1.6, post: { vow: { lb: [2, 1, 3, 2, 4, 1, 2, 3], mix: 0.6 }, f: { t: 'lp', cut: 900, q: 1.1, lfo: 2.2, lb: [2, 1, 3, 2, 4, 1, 2, 3] }, cho: 0.22 }, sc: 0.8, mono: 1, lift: [0.85, 1.05], iv: 0.6 },
  wob: { v: 'syn', uni: 3, det: 18, spread: 0.4, cut: 5200, q: 0.6, a: 0.004, d: 0.2, s: 1, r: 0.05, kt: 0, dist: 1.5, vol: 0.27, hp: 95, drive: 2.6, post: { f: { t: 'lp', cut: 170, q: 2.8, lfo: 4, lb: [2, 2, 3, 1, 2, 4, 3, 3] }, cho: 0.25 }, sc: 0.75, port: 0.04, mono: 1, lift: [0.85, 1.05], iv: 0.6 },
  knock: { v: 'fm', m: [[1, 3.6, 0.07, 1.1], [3, 1.6, 0.045, 0.2]], fb: 0.35, dist: 2.6, drop: 0.35, dt: 0.012, a: 0.002, d: 0.14, s: 0.42, r: 0.035, vol: 0.3, hp: 90, drive: 1.5, post: { vow: { lb: [1, 2, 1, 4], mix: 0.42 }, cho: 0.16 }, sc: 0.8, mono: 1, lift: [0.88, 1.05], iv: 0.7 },
  ebass: { v: 'syn', uni: 3, det: 15, spread: 0.35, cut: 420, q: 1.5, env: 3.1, fd: 0.11, fs: 0.12, a: 0.002, d: 0.22, s: 0.55, r: 0.04, kt: 0.2, vol: 0.3, hp: 85, drive: 2.3, sc: 0.9, mono: 1, lift: [0.88, 1.05], iv: 0.8 },
  chug: { v: 'syn', uni: 2, det: 9, spread: 0.3, pw: 0, sub: 0.25, cut: 330, q: 1.3, env: 2.5, fd: 0.1, fs: 0.1, a: 0.002, d: 0.16, s: 0.4, r: 0.04, kt: 0.2, vol: 0.34, hp: 70, drive: 1.6, sc: 0.75, mono: 1, lift: [0.9, 1.05], iv: 0.7 },
  // guitars that never saw a guitar: root and fifth through a very hot amplifier and a closed cabinet
  grit: { v: 'syn', uni: 3, det: 11, spread: 0.5, cut: 2600, q: 0.7, env: 0.8, fd: 0.06, fs: 0.4, noise: 0.05, a: 0.002, d: 0.35, s: 0.8, r: 0.03, vol: 0.155, hp: 120, drive: 4.2, post: { f: { t: 'lp', cut: 3600, q: 0.9, lfo: 0.4, lb: 0.125 }, cho: 0.5 }, sc: 0.7, rev: 0.06, poly: 5, lift: [0.75, 1.08], iv: 0.4 },
  // harmony
  super: { v: 'syn', uni: 7, det: 24, spread: 1, cut: 5200, q: 0.55, env: 0.9, fd: 0.3, fs: 0.5, a: 0.004, d: 0.4, s: 0.8, r: 0.1, vol: 0.15, hp: 170, drive: 1.1, sc: 0.95, rev: 0.22, dly: 0.05, iv: 0.8, poly: 5, lift: [0.75, 1.05] },
  pad: { v: 'syn', uni: 5, det: 19, spread: 1, cut: 900, q: 0.5, lfo: 0.7, lb: 0.0625, a: 0.25, d: 1, s: 0.9, r: 0.6, vol: 0.15, hp: 180, post: { cho: 0.2 }, sc: 0.8, rev: 0.4, poly: 5 },
  gated: { v: 'syn', uni: 5, det: 21, spread: 1, cut: 2200, q: 0.8, a: 0.003, d: 0.1, s: 0.85, r: 0.03, vol: 0.13, hp: 220, post: { f: { t: 'lp', cut: 900, q: 1.2, lfo: 2.4, lb: 0.0625 } }, sc: 0.8, rev: 0.25, dly: 0.1, poly: 5, iv: 0.9, lift: [0.7, 1.1] },
  stab: { v: 'syn', uni: 5, det: 22, spread: 0.9, cut: 900, q: 1.3, env: 3.2, fd: 0.085, a: 0.002, d: 0.17, s: 0, r: 0.08, vol: 0.2, hp: 210, drive: 1.5, sc: 0.6, rev: 0.32, dly: 0.24, iv: 0.8, poly: 5, lift: [0.75, 1.1] },
  // the old warehouse sound: five wide saws whose pitch falls into place
  hoov: { v: 'syn', uni: 5, det: 38, spread: 0.8, pw: 0, sub: 0.2, drop: -0.7, dt: 0.035, cut: 2400, q: 0.8, env: 0.9, fd: 0.2, fs: 0.5, a: 0.004, d: 0.3, s: 0.85, r: 0.06, vol: 0.18, hp: 170, drive: 1.8, post: { cho: 0.4 }, sc: 0.65, rev: 0.2, dly: 0.16, port: 0.06, mono: 1, lift: [0.7, 1.08] },
  // hooks: a low, dirty stack. Two or three notes, played like a drum
  riff: { v: 'syn', uni: 5, det: 20, spread: 0.6, cut: 1100, q: 1.1, env: 2.1, fd: 0.13, fs: 0.25, a: 0.002, d: 0.24, s: 0.35, r: 0.06, vol: 0.2, hp: 150, drive: 2.2, sc: 0.6, dly: 0.14, rev: 0.14, iv: 0.7, mono: 1, lift: [0.7, 1.08] },
  pluck: { v: 'syn', uni: 3, det: 14, spread: 0.8, cut: 480, q: 1.4, env: 3.8, fd: 0.07, a: 0.002, d: 0.16, s: 0, r: 0.09, vol: 0.19, hp: 240, drive: 1.2, sc: 0.5, dly: 0.36, rev: 0.25, iv: 0.8, poly: 6, lift: [0.65, 1.1] },
  arp: { v: 'syn', uni: 3, det: 11, spread: 0.9, cut: 620, q: 1.7, env: 2.7, fd: 0.06, a: 0.002, d: 0.1, s: 0, r: 0.06, vol: 0.15, hp: 300, dly: 0.34, rev: 0.2, sc: 0.5, iv: 1, poly: 6, lift: [0.5, 1.15] },
  keys: { v: 'fm', m: [[1, 1.4, 0.5, 0.25], [7, 0.35, 0.05]], a: 0.003, d: 1.2, s: 0.12, r: 0.25, vol: 0.17, spread: 0.7, det: 6, hp: 240, post: { cho: 0.4 }, rev: 0.3, dly: 0.14, sc: 0.6, poly: 6 },
  bell: { v: 'fm', m: [[3.5, 1.6, 0.3, 0.08], [7.02, 0.4, 0.06]], a: 0.002, d: 0.9, s: 0, r: 0.4, vol: 0.11, spread: 0.8, hp: 400, dly: 0.4, rev: 0.5, sc: 0.4, poly: 6 },
  // the tone that climbs two octaves into a drop
  climb: { v: 'syn', uni: 5, det: 30, spread: 1, cut: 700, q: 1, env: 3, fa: 5, drop: -2, dt: 2.6, a: 3, d: 1, s: 1, r: 0.03, vol: 0.12, hp: 260, sc: 0.5, rev: 0.4, mono: 1 },
};
// drums: name -> [channel, level, pan, choke group]
export const KIT = {
  chan: {
    kick: { vol: 1, grp: 'kick', lift: [0.95, 1.02] }, snare: { vol: 1, rev: 0.09, lift: [0.88, 1.03] }, hats: { vol: 1, hp: 500, rev: 0.03, lift: [0.6, 1.12] },
    perc: { vol: 1, rev: 0.14, lift: [0.65, 1.12] }, brk: { vol: 1, hp: 150, rev: 0.05, sc: 0.35, lift: [0.75, 1.08] }, fx: { vol: 1, rev: 0.35, sc: 0.3 },
  },
  mix: {
    kD: ['kick', 0.92], kH: ['kick', 0.92], kT: ['kick', 0.92], kB: ['kick', 0.88], kS: ['kick', 0.7],
    sD: ['snare', 0.6], sH: ['snare', 0.64], sB: ['snare', 0.56], gh: ['snare', 0.26, 0.1], cl: ['snare', 0.48, -0.05], snp: ['snare', 0.36, 0.12], rim: ['perc', 0.26, -0.3],
    hc: ['hats', 0.21, 0.25, 'h'], hc2: ['hats', 0.18, -0.35, 'h'], ho: ['hats', 0.22, 0.15, 'h'], sh: ['hats', 0.18, -0.4], rd: ['hats', 0.19, 0.35],
    cr: ['fx', 0.32], tH: ['perc', 0.44, -0.45], tM: ['perc', 0.44, 0], tL: ['perc', 0.48, 0.45], cb: ['perc', 0.16, 0.35], imp: ['fx', 0.6], rv: ['fx', 0.34], dn: ['fx', 0.42],
  },
};

/* ------------------------------------------------------------------ drums that several pieces share; the last bar of eight is a fill */
// two-step drum and bass with a cut-up break underneath
const dnb = (b = 'brB', k = 'kD', s = 'sD') => ({
  a: [D(k, ['X.........X.....', 'X.....x...X.....'], 1, N8), D(k, 'X.....x...X..x..', 1, F8), D(s, '....X.......X...', 1, N8), D(s, '....X..o..x.X.XX', 1, F8), D('gh', ['.......i.o......', '..i....i.o.....i'], 1, N8), D('hc', 'x.o.x.o.x.o.x.o.')],
  b: [D(k, ['X..x......X.....', 'X.........X..x..'], 1, N8), D(k, 'X..x..x...X.....', 1, F8), D(s, '....X.......X...', 1, N8), D(s, '....X.....X.rrtq', 1, F8), D('gh', ['.......i.o...i..', '.......i.o.....i'], 1, N8), D('hc', 'x.o.x.o.x.o.x.o.')],
  cut: [L(b, ['0-------8-------', 'G-------O-------'], 0.8, N4), L(b, '0---4---4---c-c-', 0.85, F4)], cut2: [L(b, ['0-----6-8-------', 'G---4---O-e-e---'], 0.85, N4), L(b, '4---4-4-c-ccSSSS', 0.9, F4)],
  hot: [D('hc2', '.i.o.i.o.i.o.i.o', 1, { min: 0.45 }), D('ho', '..x...x...x...x.', 0.8, { min: 0.55 }), D('rd', 'x...x...x...x...', 1, { min: 0.7 })],
  half: [D(k, 'X.........x.....', 1, N8), D(s, '........X.......', 1, N8), D(k, 'X.....x.........', 1, F8), D(s, '........X...x.XX', 1, F8)], tom: [D('tH', '..........x.....', 0.8, F8), D('tM', '............x...', 0.8, F8), D('tL', '..............xx', 0.8, F8)],
});
// four on the floor
const floor = (sn = 'cl') => ({
  a: [D('kH', 'X...X...X...X...', 1, N8), D('kH', 'X...X...X...X.x.', 1, F8), D(sn, '....X.......X...', 1, N8), D(sn, '....X.......X.xX', 1, F8), D('ho', '..x...x...x...x.'), D('hc', ['x.io.xio.xio.xio', 'x.io.xio.xio.xir'], 0.9)],
  b: [D('kH', 'X...X...X...X...', 1, N8), D('kH', 'X...X...X.......', 1, F8), D(sn, '....X.......X...', 1, N8), D(sn, '....X.....x.X.rr', 1, F8), D('ho', '..x...x...x...x.'), D('sh', 'xioxxioxxioxxiox', 0.9)],
  hot: [D('hc2', '.o.i.o.i.o.i.o.i', 1, { min: 0.45 }), D('rd', '..x...x...x...x.', 0.9, { min: 0.68 }), D('sB', '....X.......X...', 0.4, { min: 0.55 })], tom: [D('tM', '..........x..x..', 0.8, F8), D('tL', '..............x.', 0.8, F8)],
});
// what a build is made of: a kick that doubles, a roll that tightens, everything thins out from below, then nothing, then the drop
const build = (k, s, n = 8) => [D(k, 'X...X...X...X...', 0.9, { per: 8, on: n > 4 ? [0, 1, 2, 3] : [0, 1] }), n > 4 && D(k, 'X.X.X.X.X.X.X.X.', 0.75, { per: 8, on: [4, 5] }), R(s, Math.min(4, n), 0.75)];
const RISE = n => ({ rise: Math.min(4, n), rev: 0.7, hpf: [22, 330], gap: 2 }), DROP = { crash: 1, imp: 0.9, dn: 0.8, fall: 2 };
// where in sixteen bars the band stops for a beat and leaves the drums alone (m), or the drums stop and leave the bass alone (d)
const HOLE = [[7, 12, 16, 'm'], [11, 12, 16, 'd'], [15, 8, 16, 'm']], HOLE2 = [[3, 14, 16, 'd'], [7, 8, 16, 'm'], [15, 12, 16, 'd']], OPEN = ['reese', 'neuro', 'wob', 'ebass', 'knock', 'grit'];

/* the shape of a race. pre is the countdown: its last sixteenth ends on "go" and the first drop lands there */
function race(o) {
  const { d, pa, pb = pa, k, s, bassA, bassB, chA = [], chB = [], hookA, hookB, pads = [], arp = [], soft = [], pp = [pb[pb.length - 1]], x = {} } = o, op = (a, b) => ({ cut: Object.fromEntries(OPEN.map(i => [i, [a, b]])) }), ho = o.holes || HOLE, ho2 = o.holes2 || HOLE2, cl = m => ({ cut: Object.fromEntries((o.open || ['riff', 'gated', 'arp', 'pluck']).map(i => [i, m])) });
  return {
    fix: undefined, loop: 1, swing: 0, form: ['pre', 'A', 'A2', 'brk', 'bld', 'B', 'B2', 'brg', 'A3', 'B3', 'brk2', 'bld2'], fin: ['fin', 'B2', 'A3', 'B3', 'A2'], ...o.song,
    sec: {
      pre: S(4, pp, [pads, and({ per: 4, on: [1, 2, 3] }, arp), D(k, 'X...X...X...X...', 0.9, { per: 4, on: [0, 1, 2] }), D('hc', 'x.x.x.x.x.x.x.x.', 0.8), R(s, 2, 0.8), B('climb', ['0---------------', '----------------', '----------------', '----------------'], 0.9, { oct: 36 })], { rise: 3, rev: 0.6, gap: 2, hpf: [25, 260], ...cl([0.4, 2]) }),
      A: S(16, pa, [d.a, d.cut, d.hot, d.tom, bassA, chA, and(late, hookA), arp], { ...DROP, holes: ho, ...op(0.65, 1.5), ...x.A }),
      A2: S(16, pa, [d.b, d.cut2, d.hot, d.tom, bassA, chA, hookA, and(late, arp)], { crash: 0.7, holes: ho2, ...op(0.9, 1.8), ...x.A2 }),
      brk: S(8, pb, [pads, soft, D('gk', 'X...X...X...X...'), arp, and(four, D('hc', 'x.o.x.o.x.o.x.o.', 0.6))], { fall: 2, rev: 0.6, imp: 0.6, lpf: [900, 9000], ...x.brk }),
      bld: S(8, pa, [pads, hookA, arp, build(k, s), B('climb', ['0---------------', '----------------', '----------------', '----------------'], 1, { oct: 36, per: 8, on: [4, 5, 6, 7] })], { ...RISE(8), ...cl([0.5, 2.6]) }),
      B: S(16, pb, [d.b, d.cut, d.hot, d.tom, bassB, chB, and(late, hookB)], { ...DROP, holes: ho, ...op(0.7, 1.5), ...x.B }),
      B2: S(16, pb, [d.a, d.cut2, d.hot, bassB, chB, hookB, arp], { crash: 0.8, holes: ho2, ...op(0.9, 1.8), ...x.B2 }),
      brg: S(8, pa, [d.half || d.a, d.tom, pads, arp, bassA.slice(0, 1), D('sh', 'x.xxx.xxx.xxx.xx', 0.7)], { fall: 2, rev: 0.6, stop: 8, ...x.brg }),
      A3: S(16, pa, [d.a, d.cut2, d.hot, d.tom, bassA, chA, chB.slice(0, 1), hookA, arp], { ...DROP, holes: ho2, ...op(0.9, 1.9), ...x.A }),
      B3: S(16, pb, [d.b, d.cut, d.hot, d.tom, bassB, chB, chA.slice(0, 1), hookB, and(late, arp)], { crash: 0.8, imp: 0.6, holes: ho, ...op(1, 2), ...x.B }),
      brk2: S(8, pa, [pads, soft, arp, D('gk', 'X...X...X...X...'), D('snp', '........x.......', 0.7)], { fall: 2, rev: 0.5, imp: 0.6, lpf: [1400, 7000], ...x.brk }),
      bld2: S(8, pb, [pads, hookB, build(k, s), arp, B('climb', ['0---------------', '----------------', '----------------', '----------------'], 1, { oct: 36, per: 8, on: [4, 5, 6, 7] })], { ...RISE(8), ...cl([0.5, 2.6]) }),
      fin: S(2, pp, [pads, R(s, 2, 0.9), D(k, 'X...X...X...X...', 1), arp], { rise: 2, rev: 0.7, gap: 2, crash: 0.8, hpf: [25, 220] }),
      ...o.more,
    },
  };
}

/* ================================================================== 1. HAVNEFRONT (harbour at night). Drum and bass, 174 bpm, F sharp minor.
   One chord for six bars, then the flat second leans in: F#m F#m F#m G. A reese that breathes over two beats, a cut break, a hook of two notes and a grace note.
   Second drop: a talking FM bass that answers the snare. */
const havn = (() => {
  const d = dnb('brB'), ra = ['0-----0-..0-..2-', '0-----0-..4-2-0-', '0-----0-..0-..2-', '0--0--0---7-4-2-'], rb = ['0.0--.0-..0-.0-0', '..0-.0--7-..4-0.', '0.0--.0-..0-.0-0', '0-0-0-..7-4-2-0-'];
  return race({ d, k: 'kD', s: 'sD', pa: ['0', '0', '0', '1'], pb: ['0', '5', '0', '6'], pp: ['1'],
    song: { vol: 1, trim: 0.750, bpm: 174, key: 6, scale: 'phrygian', reg: 54, bl: 29, cr: 4, scRel: 0.3, rev: 1.6 },
    bassA: [B('sub', ra), B('reese', ra, 1, { oct: 12 })], bassB: [B('sub', rb), B('neuro', rb, 1, { oct: 12 }), B('reese', ROOT2, 0.45, { oct: 12 })],
    chA: [C('stab', ['..x..........x..', '......x.........'], 0.9), C('pad', HOLD2, 0.6)], chB: [C('stab', ['...x..x.........', '..........x..x..'], 0.9), C('gated', ['x.xx.xx.x.xx.xx.'], 0.6, { min: 0.4 })],
    hookA: [M('riff', '0:3 .:3 0:2 1:3 0:5 | .:6 0:2 -2:3 0:5', 1, { oct: 0 })], hookB: [M('riff', '4:2 .:1 4:2 .:1 5:2 4:4 .:4 | .:8 2:2 1:2 0:4', 1)],
    arp: [A('arp', ['0.20.10.2.01.20.', '0.20.10.3.21.20.'], 0.9, { min: 0.35 })], pads: [C('pad', HOLD2), C('gated', ['x..x..x.x..x..x.'], 0.7)], soft: [B('sub', ROOT2, 0.8), M('pluck', '0:3 .:3 0:2 1:3 0:5 | .:16', 0.8, { oct: 12 }), D('rim', '..x..x....x..x..', 0.6)] });
})();

/* ================================================================== 2. LIMFJORDSBROEN (the bridge at sunset). Electro house, 128 bpm, A minor. Am F C G in wide saws that the kick pushes aside;
   a bass that sits between the kicks, then runs. The hook is the chord itself, chopped in a 3 3 2 rhythm. */
const bro = (() => {
  const d = floor('cl'), ba = ['..0-..0-..0-..0-', '..0-..0-..0-0.7-'], bb = ['0.0.7.0.0.0.7.0.', '0.0.7.0.0.7.0.70'];
  return race({ d, k: 'kH', s: 'cl', pa: ['0+a', '5', '2', '6'], pb: ['0+a', '6', '5', '5+s'], pp: ['4+s'],
    song: { vol: 1, trim: 0.822, bpm: 128, key: 9, scale: 'minor', reg: 55, bl: 29, cr: 2, scRel: 0.62, rev: 2.1, form: ['pre', 'A', 'A2', 'brk', 'bld', 'B', 'B2', 'brg', 'bld2', 'A3', 'B3', 'brk2', 'bld2'] },
    bassA: [B('sub', ba, 0.9), B('ebass', ba, 1, { oct: 12 })], bassB: [B('sub', bb, 0.9), B('ebass', bb, 1, { oct: 12 }), B('knock', ['............0.0.', '..........0.00.0'], 0.8, { oct: 12, min: 0.4 })],
    chA: [C('super', ['x--x--x---x--x--', 'x--x--x---x-x-x-'])], chB: [C('super', ['x-----x-----x---', '..x---x---x-x-x-']), C('pad', HOLD2, 0.6)],
    hookA: [M('riff', '7:3 7:3 4:2 7:3 9:5 | 7:3 7:3 4:2 6:3 4:5', 0.8, { rel: 1 })], hookB: [M('riff', '.:2 7:2 .:2 7:2 .:2 9:2 7:4 | .:2 4:2 .:2 4:2 6:4 4:4', 0.85, { rel: 1 })],
    arp: [A('arp', ['0123210301232103', '0123210312321030'], 0.8, { min: 0.35 })], pads: [C('pad', HOLD2, 1.1), C('gated', ['x.xx.xx.x.xx.x.x'], 0.9)], soft: [B('sub', ROOT2, 0.7), C('super', ['x-----x---------', '..x---------x---'], 0.7), D('snp', '....x.......x...', 0.7)],
    more: { }, x: { brk: { lpf: [500, 12000] } } });
})();

/* ================================================================== 3. GAMMEL BY (the old town). Breakbeat drum and bass, 170 bpm, B dorian. The break itself is the lead: cut, turned round, pulled apart.
   Under it a rolling bass that never sits on the one, over it the short minor stabs of the early warehouse days. */
const gammelby = (() => {
  const base = dnb('brA', 'kB', 'sB'), d = { ...base, a: [L('brA', ['0-------8-------', 'G-------O-------'], 1.1, N4), L('brA', '0-0-4---8-8-c-cc', 1.1, F4), D('kB', ['X.........X.....', 'X.x.......X.....']), D('sB', '....X.......X...', 0.8), D('hc', 'x.o.x.o.x.o.x.o.', 0.8)], b: [L('brA', ['0---4---0-2-c---', 'G-I-4-4-O---e-e-'], 1.1, N4), L('brA', '4-4-4444c-c-SSSS', 1.1, F4), D('kB', ['X..x......X.....', 'X.....x...X..x..']), D('sB', '....X.......X...', 0.8), D('hc', 'x.o.x.o.x.o.x.o.', 0.8)], cut: [], cut2: [L('brC', ['....4-----..c---', '..........O-e---'], 0.5, { min: 0.4 })] };
  const ra = ['..0-0-..0--.7-0-', '..0-0-..0--.4-2-'], rb = ['0--.0-..0-7-..0-', '..0-..0-4--.2-0.'];
  return race({ d, k: 'kB', s: 'sB', pa: ['0+7', '0+7', '3', '0+7'], pb: ['5', '6', '0+7', '0+7'], pp: ['6'],
    song: { vol: 1, trim: 0.741, bpm: 170, key: 11, scale: 'dorian', reg: 54, bl: 30, cr: 2, scRel: 0.3, rev: 1.5, squash: 0.7 },
    bassA: [B('sub', ra, 1.3), B('reese', ra, 1, { oct: 12 })], bassB: [B('sub', rb, 1.3), B('reese', rb, 0.95, { oct: 12 }), B('neuro', ['............0-0.', '......0-0.......'], 0.8, { oct: 12, min: 0.4 })],
    chA: [C('stab', ['x..x..x.........', '..........x..x..'], 1.15)], chB: [C('stab', ['x..x..x...x..x..', '................'], 1.15), C('pad', HOLD2, 0.8)],
    hookA: [M('hoov', '0:6 .:2 0:2 3:2 .:4 | 0:6 .:2 -1:4 .:4', 0.8)], hookB: [M('hoov', '4:4 .:2 4:2 5:2 4:2 .:4 | 2:4 .:2 2:2 0:6 .:2', 0.8)],
    arp: [A('pluck', ['0..1..2...1..0..', '..3..2..1...0...'], 0.7, { min: 0.4, oct: 12 })], pads: [C('pad', HOLD2, 1.1), C('gated', ['x..x..x.x..x..x.'], 0.7)], soft: [B('sub', ROOT2, 0.8), L('brA', ['0-------8-------', 'G-------O-------'], 0.55), C('stab', ['x..x..x.........', '................'], 0.8)] });
})();

/* ================================================================== 4. SKOVBAKKEN (the hills). Bass house, 126 bpm, G minor. A knocking bass that talks in short words and a dry kick;
   the hook is a question on beat four and its answer in the next bar. Chords only as flashes. */
const bakker = (() => {
  const d = floor('cl'), ba = ['0..0..0...7.0.0.', '..0..0..4.4.2.0.'], bb = ['0.00..7...0.0..2', '0.00..7.4-4.2-0.'], sa = ['0--0--0---..0-0-', '..0--0--4-4-2-0-'];
  return race({ d: { ...d, cut: [L('brC', ['....4-------c---', '....4-----6-c---'], 0.45)], cut2: [L('brC', ['....4-----6-c-e-', '..2-4-------S---'], 0.5)] }, k: 'kH', s: 'cl', pa: ['0', '0', '0', '5'], pb: ['3', '0', '6', '0'], pp: ['5'],
    song: { vol: 1, trim: 0.841, bpm: 126, key: 7, scale: 'minor', reg: 55, bl: 31, cr: 2, scRel: 0.55, rev: 1.5, swing: 0.14, form: ['pre', 'A', 'A2', 'brk', 'bld', 'B', 'B2', 'brg', 'A3', 'B3', 'brk2', 'bld2'] },
    bassA: [B('sub', sa), B('knock', ba, 1.1, { oct: 12 })], bassB: [B('sub', sa), B('knock', bb, 1.05, { oct: 12 }), B('wob', ['........0-------', '................'], 0.75, { oct: 12, min: 0.35 })],
    chA: [C('stab', ['...x............', '......x..x......'], 1)], chB: [C('super', ['..x--.....x--...', '..x--..x--......'], 0.75), C('pad', HOLD2, 0.5)],
    hookA: [M('riff', '.:12 4:2 3:2 | 0:3 .:3 0:2 .:8', 0.9, { oct: 0 })], hookB: [M('riff', '7:1 .:2 7:1 .:2 6:2 .:4 4:4 | .:16', 0.9)],
    arp: [A('arp', ['0..2..1.0..2..3.'], 0.8, { min: 0.4 })], pads: [C('pad', HOLD2), C('gated', ['x.x.xx.xx.x.xx.x'], 0.8)], soft: [B('sub', ROOT2, 0.7), D('snp', '....x.......x.x.', 0.8), M('pluck', '.:12 4:2 3:2 | 0:3 .:3 0:2 .:8', 0.9, { oct: 12 })] });
})();

/* ================================================================== 5. ØSTRE HAVN (the docks). Trap and half-time bass music, 146 bpm, C sharp minor. Three beats of 808 and a snare like a container door;
   hats that roll in threes and fours; in the drop a wobble that changes speed on every beat. */
const ostby = (() => {
  const kk = ['X.....x...x.....', 'X..x......x..x..'], d = {
    a: [D('kT', kk, 1, N8), D('kT', 'X..x..x.........', 1, F8), D('sH', '........X.......', 1, N8), D('sH', '........X..xX.rr', 1, F8), D('hc', ['x.x.x.xrx.x.xtx.', 'x.xrx.x.x.qqx.xr', 'x.x.x.xtx.x.x.x.', 'xrx.x.x.x.ttx.qq'], 1, { st: 1 }), D('ho', '..............x.', 1, { per: 4, on: [1, 3] })],
    b: [D('kT', ['X..x..x...x.....', 'X.....x..xx..x..'], 1, N8), D('kT', 'X.x.x.x.........', 1, F8), D('sH', '........X.......', 1, N8), D('sH', '....X...X.X.XXrr', 1, F8), D('hc', ['x.xtx.x.x.x.xrx.', 'x.x.xqx.x.xrx.x.'], 1, { st: 1 }), D('sh', '..x...x...x...x.')],
    cut: [L('brC', ['........4-------', '........4-----e-'], 0.4)], cut2: [L('brA', ['....6---4---e---', '..6-..6-4---e-e-'], 0.45)], hot: [D('hc2', 'x...x...x...x...', 1, { min: 0.4 }), D('rd', 'x...x...x...x...', 1.2, { min: 0.65 }), D('snp', '...x......x..x..', 0.8, { min: 0.5 })],
    half: [D('sH', '........X.......'), D('kT', 'X...............'), D('hc', ['x.x.x.x.x.x.xtx.'])], tom: [D('tH', '........x.......', 0.7, F8), D('tM', '..........x.....', 0.9, F8), D('tL', '............x.x.', 0.9, F8)] };
  const ra = ['0-----0---4-..2-', '0--0------0-..b-'], rb = ['0-------..0---7-', '0---4---..2-0-b-'];
  return race({ d, k: 'kT', s: 'sH', pa: ['0', '5', '0', '4'], pb: ['0', '0', '5', '6'], pp: ['4'],
    song: { vol: 1, trim: 0.813, bpm: 146, key: 1, scale: 'minor', reg: 52, bl: 29, cr: 2, scRel: 0.45, rev: 2.2, form: ['pre', 'A', 'A2', 'brk', 'bld', 'B', 'B2', 'A3', 'brk2', 'bld2', 'B3', 'brg', 'bld2'] },
    bassA: [B('b808', ra), B('neuro', ['0---..0---4-..2-', '..0-0-....0-..b-'], 0.75, { oct: 12, min: 0.3 })], bassB: [B('sub', rb), B('wob', rb, 1.15, { oct: 12 })],
    chA: [C('stab', ['x.....x...x.....', '................'], 1), C('pad', HOLD2, 0.7)], chB: [C('super', ['x---..x---..x---', '................'], 0.9), C('gated', ['x.x.x.x.x.x.xxxx'], 0.5, { min: 0.45 })],
    hookA: [M('riff', '0:2 .:4 0:2 .:2 2:2 1:4 | .:6 0:2 -1:4 0:4', 1)], hookB: [M('hoov', '7:4 .:4 .:4 5:2 4:2 | 7:4 .:12', 0.75)],
    arp: [A('pluck', ['0..2..1..0..3.2.', '..1..0..2..1..0.'], 0.8, { min: 0.35, oct: 12 })], pads: [C('pad', HOLD2, 1.1), C('gated', ['x..x..x..x..x.x.'], 0.6)], soft: [B('b808', ROOT2, 0.7), D('snp', '........x.......')] });
})();

/* ================================================================== 6. VESTBYEN (Vestbyen, along the railway). Big beat, 134 bpm, D minor. A heavy break, amplifiers that growl on root and fifth, a sixteenth bass that drives.
   Stops and starts: the band falls silent for half a bar and comes back in with everything. */
const vestby = (() => {
  const d = { a: [L('brC', ['0-------8-------', 'G-------O-------'], 1.15, N4), L('brC', '0---4-4-8---c-cc', 1.15, F4), D('kB', ['X..x..X...x..x..', 'X..x..x..x..x...']), D('sB', '....X.......X...'), D('ho', 'x...x...x...x...', 0.8)], b: [L('brC', ['0---4---6-6-c---', 'G---4---O---e-ee'], 1.15, N4), L('brC', '4-4-c-c-4444SSSS', 1.15, F4), D('kH', 'X...X...X...X...'), D('sB', '....X.......X...'), D('ho', '..x...x...x...x.')],
    cut: [], cut2: [], hot: [D('cr', 'x...............', 0.5, { min: 0.6, per: 4, on: [0] }), D('rd', 'x.x.x.x.x.x.x.x.', 0.9, { min: 0.6 }), D('hc2', '.o.o.o.o.o.o.o.o', 1, { min: 0.4 })], tom: [D('tH', '........x.x.....', 0.9, F8), D('tM', '...........xx...', 0.9, F8), D('tL', '.............xxx', 0.9, F8)] };
  const ra = ['00.00.00.00.0070', '00.00.00.00.7.40'], rb = ['0--0--0---..0-2-', '0--0--0-4-..2-0-'];
  return race({ d, holes: [[3, 8, 16, 'd'], [7, 8, 16, 'm'], [11, 12, 16, 'd'], [15, 4, 16, 'm']], k: 'kB', s: 'sB', pa: ['0+p', '0+p', '5+p', '6+p'], pb: ['0+p', '3+p', '5+p', '4+p'], pp: ['4+p'], open: ['grit', 'riff', 'arp'],
    song: { vol: 1, trim: 0.759, bpm: 134, key: 2, scale: 'minor', reg: 50, bl: 29, cr: 2, scRel: 0.4, rev: 1.3, squash: 0.8 },
    bassA: [B('sub', ra, 0.9), B('ebass', ra, 1, { oct: 12 })], bassB: [B('sub', rb), B('reese', rb, 0.95, { oct: 12 })],
    chA: [C('grit', ['x--x--x---..x-x-', 'x--x--x-........'])], chB: [C('grit', ['x-----x-x-----x-', 'x-----x-x-x-x-x-']), C('super', HOLD2, 0.4, { min: 0.5 })],
    hookA: [M('riff', '.:8 .:4 6:2 7:2 | .:8 3:2 2:2 0:4', 1, { rel: 1 })], hookB: [M('hoov', '4:6 .:2 3:2 2:2 0:4 | .:12 0:2 2:2', 0.8, { rel: 1 })],
    arp: [A('arp', ['0101201010120102'], 0.8, { min: 0.4 })], pads: [C('pad', HOLD2, 1.1), C('grit', ['x.x.x.x.x.x.x.x.'], 0.5)], soft: [B('ebass', ['0.0.0.0.0.0.0.0.'], 0.7, { oct: 12 }), D('sB', '....x.......x...', 0.6)] });
})();

/* ================================================================== 7. BLÅ BLINK (the police are after you). Breakbeat, 160 bpm, E phrygian. Two notes a semitone apart, over and over: that is the whole threat.
   Reese and hoover, a break that trips over itself, toms at the end of every phrase. Never less than hard. */
const jagt = (() => {
  const base = dnb('brC', 'kB', 'sB'), toms = [D('tH', '........x.x.....', 0.9, F4), D('tM', '...........x.x..', 0.9, F4), D('tL', '..............xx', 0.9, F4)], ra = ['0--0--0-1---0---', '0--0--0-..1-0-b-'], rb = ['0-------1-------', '0---..0-4---1---'];
  const o = race({ d: { ...base, tom: toms }, k: 'kB', s: 'sB', pa: ['0', '0', '1', '0'], pb: ['0', '6', '1', '1'], pp: ['0'],
    song: { vol: 1, trim: 0.708, bpm: 160, key: 4, scale: 'phrygian', reg: 55, bl: 28, cr: 2, scRel: 0.3, rev: 1.3, floor: 0.7, squash: 0.7, form: ['in', 'A', 'A2', 'B', 'brg', 'bld', 'A3', 'B2', 'brk', 'bld2', 'B3'] },
    bassA: [B('sub', ra), B('reese', ra, 1, { oct: 12 })], bassB: [B('sub', rb), B('wob', rb, 1, { oct: 12 })],
    chA: [C('stab', ['X.....x...x.....', '................'], 1)], chB: [C('grit', ['x..x..x.........', '................'], 0.9), C('gated', ['x.xx.xx.x.xx.xx.'], 0.8)],
    hookA: [M('hoov', '0:3 0:3 1:2 0:8 | 0:3 0:3 1:2 -2:8', 0.9)], hookB: [M('hoov', '7:6 8:2 7:8 | 5:6 4:2 1:8', 0.9)],
    arp: [A('arp', ['0202020102020201', '0202020112121212'], 1)], pads: [C('pad', HOLD2), C('gated', ['xxx.xxx.xxx.xxx.'], 0.8)], soft: [B('reese', ROOT2, 0.7, { oct: 12 }), L('brC', ['0-------8-------', 'G-------O-------'], 0.6), toms] });
  o.sec.in = S(2, ['0'], [C('gated', ['xxx.xxx.xxx.xxx.']), B('reese', ROOT2, 0.8, { oct: 12 }), R('sB', 2, 0.9), D('kB', 'X...X...X...X...')], { rise: 2, imp: 1, crash: 0.8, gap: 1, cut: { gated: [0.5, 2.4], reese: [0.5, 1.6] } }); return o;
})();

/* ================================================================== 8. VÆRKSTED (garage and menus). Half-time beat, 140 bpm, F minor. The same family as the races with the pressure taken off: long 808 notes,
   pads that breathe with a kick nobody hears, a low hook every other bar. The drops are there, but they do not shout. */
const garage = (() => {
  const pa = ['0+9', '0+9', '5+7', '3+7'], pb = ['5+7', '6', '0+9', '0+9'], hook = M('riff', '0:3 .:3 0:2 2:3 0:5 | .:16 | 0:3 .:3 0:2 -1:3 0:5 | .:8 3:3 2:5', 0.75), pump = D('gk', 'X.....X...X.....', 1), pad = C('pad', HOLD2, 1.1);
  const kick = D('kT', ['X.........x.....', 'X.....x...x..x..'], 0.95), sn = [D('sH', '........X.......', 0.85, N8), D('sH', '........X...x.rr', 0.85, F8)], hats = D('hc', ['x.x.x.x.x.x.xrx.', 'x.x.xtx.x.x.x.x.', 'x.x.x.x.xrx.x.x.', 'x.x.x.x.x.x.ttq.'], 1, { st: 1 }), oh = D('ho', '..............x.', 1, { per: 4, on: [1, 3] });
  const b8 = B('b808', ['0-------..0-..0-', '0-----..4---2-0-'], 0.95), b9 = B('b808', ['0---------0-..2-', '0-----0-....4-2-'], 0.95), arp = A('arp', ['0..1..2..3..2.1.', '0..2..1..3..4.2.'], 1), gate = C('gated', ['x..x..x.x..x..x.'], 0.8), snp = D('snp', ['...x......x.....', '...x..x......x..'], 0.8);
  return {
    vol: 0.95, trim: 0.933, bpm: 140, key: 5, scale: 'minor', reg: 53, bl: 29, cr: 2, scRel: 0.5, rev: 2.4, fix: 0.6, loop: 1, form: ['intro', 'v1', 'v2', 'bld', 'drop', 'brk', 'v3', 'bld2', 'drop2', 'out'],
    sec: {
      intro: S(8, pa, [pad, pump, gate, and(four, arp, hats)], { rev: 0.6, cut: { gated: [0.4, 1.3], arp: [0.4, 1] } }),
      v1: S(16, pa, [kick, sn, hats, oh, b8, pad, and(late, hook, snp)], { imp: 0.6, dn: 0.5, crash: 0.5 }),
      v2: S(16, pb, [kick, sn, hats, oh, snp, b9, pad, hook, arp], { crash: 0.5 }),
      bld: S(8, pa, [pad, gate, arp, D('kT', 'X...X...X...X...', 0.8, { per: 8, on: [0, 1, 2, 3] }), R('sH', 4, 0.6), hats], { ...RISE(8), cut: { gated: [0.6, 2.2], arp: [0.6, 2] } }),
      drop: S(16, pa, [kick, sn, hats, oh, snp, B('b808', ['0-------..0-..0-', '0-----..4---2-0-']), B('wob', ['0-------..0-..0-', '0-----..4---2-0-'], 0.7, { oct: 12 }), C('super', ['x---..x---..x---', '................'], 0.8), and(late, hook)], { crash: 0.8, imp: 0.8, dn: 0.7, fall: 2, holes: HOLE }),
      brk: S(8, pb, [pad, pump, C('keys', ['x-----x---------', '..........x-----']), D('sh', '..x...x...x...x.', 0.7), D('snp', '........x.......', 0.8), B('b808', ROOT2, 0.7)], { fall: 2, rev: 0.6, lpf: [1200, 9000] }),
      v3: S(16, pb, [D('kT', ['X..x......x.....', 'X.....x...x..x..'], 0.95), sn, hats, oh, b9, L('brC', ['........4-------', '........4-----e-'], 0.35), pad, gate, and(late, hook)], { imp: 0.5, crash: 0.5 }),
      bld2: S(8, pb, [pad, gate, hook, R('sH', 4, 0.6), D('kT', 'X...X...X...X...', 0.8, { per: 8, on: [0, 1, 2, 3, 4, 5] })], { ...RISE(8), cut: { gated: [0.6, 2.2] } }),
      drop2: S(16, pa, [D('kT', ['X..x......x.....', 'X.....x...x..x..'], 0.95), sn, hats, oh, snp, b9, B('neuro', ['0---....0---..2-', '..0---..4---2-0-'], 0.6, { oct: 12 }), C('super', ['x---..x---..x---', '........x-----x-'], 0.8), arp, hook], { crash: 0.8, imp: 0.8, dn: 0.7, fall: 2, holes: HOLE }),
      out: S(8, pa, [pad, pump, arp, hats, B('b808', ROOT2, 0.8)], { crash: 0.5, stop: 8, cut: { arp: [1.4, 0.6] } }),
    },
  };
})();

/* ================================================================== 9. DAGSLYS (free drive by day). House, 124 bpm, E minor seventh chords. Lighter: electric piano stabs off the beat, an open hat,
   a round bass that walks round the kick, wide saws only in the two choruses. */
const dag = (() => {
  const pa = ['0+9', '3+7', '5+7', '6'], pb = ['5+7', '6', '0+7', '0+9'], d = floor('cl'), kick = D('kH', 'X...X...X...X...', 0.95), hats = [D('ho', '..x...x...x...x.', 0.9), D('sh', 'xioxxioxxioxxiox', 0.9)], cl = [D('cl', '....X.......X...', 0.9, N8), D('cl', '....X.......X.xx', 0.9, F8)];
  const bp = ['0..0..0-..0.7.0.', '..0-..0-..4-..2-'], bass = [B('sub', bp, 0.9), B('chug', bp, 1.05, { oct: 12 })], bp2 = ['0.0.7.0.0.7.0.4.', '0.0.7.0.4.4.2.0.'], run = [B('sub', bp2, 0.9), B('ebass', bp2, 0.9, { oct: 12 })];
  const ep = C('keys', ['...x..x...x.....', '..x...x..x......'], 1.2), stab = C('stab', ['...x..x...x.....', '..x...x..x......'], 0.8), pad = C('pad', HOLD2), arp = A('arp', ['0.2.1.3.0.2.1.3.', '0.2.1.3.4.3.2.1.'], 0.9), sup = C('super', ['x--x--x---x--x--', 'x--x--x-........'], 0.9), hook = M('riff', '4:2 .:1 4:2 .:3 6:2 4:2 .:4 | .:16', 0.7, { rel: 1 }), rim = D('rim', ['...x..x.....x...', '...x..x...x..x..'], 0.8);
  return {
    vol: 0.97, trim: 0.851, bpm: 124, key: 4, scale: 'minor', reg: 55, bl: 28, cr: 2, scRel: 0.55, rev: 1.9, swing: 0.1, loop: 1, floor: 0.5, form: ['intro', 'v1', 'v2', 'bld', 'drop', 'brk', 'v3', 'bld2', 'drop2', 'out'],
    sec: {
      intro: S(8, pa, [pad, kick, D('sh', 'x.xxx.xxx.xxx.xx', 0.7), and(four, ep, d.a.slice(4))], { hpf: [260, 25], rev: 0.5, crash: 0.5 }),
      v1: S(16, pa, [kick, cl, hats, bass, ep, pad, and(late, arp)], { crash: 0.7, imp: 0.5 }),
      v2: S(16, pa, [kick, cl, hats, rim, d.tom, bass, ep, stab, arp, and(late, hook)], { crash: 0.6, stop: 4 }),
      bld: S(8, pa, [pad, arp, ep, build('kH', 'cl')], { ...RISE(8), cut: { arp: [0.6, 2.4], pad: [1, 2.4] } }),
      drop: S(16, pa, [kick, cl, hats, d.hot, d.tom, run, sup, arp, and(late, hook)], { crash: 0.9, imp: 0.8, dn: 0.6, fall: 2, holes: HOLE2 }),
      brk: S(8, pb, [pad, ep, D('gk', 'X...X...X...X...'), rim, B('sub', ROOT2, 0.7), D('snp', '....x.......x...')], { fall: 2, rev: 0.5, lpf: [900, 10000] }),
      v3: S(16, pb, [kick, cl, hats, rim, bass, C('keys', ['x-----x---..x---', '......x---......'], 1.2), pad, arp], { crash: 0.7, imp: 0.5 }),
      bld2: S(8, pb, [pad, hook, arp, build('kH', 'cl')], { ...RISE(8), cut: { arp: [0.6, 2.4], riff: [0.5, 2] } }),
      drop2: S(16, pa, [kick, cl, hats, d.hot, d.tom, rim, run, sup, stab, hook, arp], { crash: 0.9, imp: 0.8, dn: 0.6, fall: 2, holes: HOLE2 }),
      out: S(8, pa, [kick, cl, hats, bass, ep], { crash: 0.6, stop: 8, hpf: [25, 200] }),
    },
  };
})();

/* ================================================================== 10. NATKØRSEL (free drive at night). Synthwave, 104 bpm, C minor. Cm Ab Eb Bb the slow way round, a sixteenth bass that never stops, a snare in a very large room,
   wide pads, an arpeggio with long echoes. No tune: the road is the tune. */
const nat = (() => {
  const pa = ['0', '5+7', '2', '6'], pb = ['3+7', '5+7', '0+a', '0+a'], kick = D('kH', 'X...X...X...X...', 0.95), kick2 = D('kH', ['X.....X...X.....', 'X.....X...X..x..'], 0.95), sn = [D('sH', '....X.......X...', 0.9, N8), D('sH', '....X.......X.xx', 0.9, F8)], hh = D('hc', 'x.o.x.o.x.o.x.o.', 1), h16 = D('hc2', '.i.o.i.o.i.o.i.o', 1), oh = D('ho', '..x...x...x...x.', 0.7);
  const run = ['0.00000.0.000070', '0.00000.0.007.4.'], bass = [B('sub', ['0---0---0---0---'], 0.8), B('chug', run, 1.1, { oct: 12 })], pad = C('pad', HOLD2, 1.25), arp = A('arp', ['0.1.2.3.4.3.2.1.', '0.2.1.3.2.4.3.5.'], 1.2), arp2 = A('pluck', ['0123210301232103', '0123432112343210'], 0.9, { oct: 12 }), sup = C('super', ['x---------------', '------x---------'], 0.8), toms = [D('tH', '........x.x.....', 1, F8), D('tM', '...........x.x..', 1, F8), D('tL', '..............xx', 1, F8)], hook = M('riff', '7:6 .:2 4:4 .:4 | .:16 | 7:6 .:2 6:4 .:4 | .:16', 0.7);
  return {
    vol: 0.97, trim: 0.902, bpm: 104, key: 0, scale: 'minor', reg: 55, bl: 29, cr: 2, scRel: 0.5, rev: 3, damp: 4600, dfb: 0.5, loop: 1, floor: 0.5, form: ['intro', 'a', 'a2', 'brk', 'b', 'b2', 'brk2', 'a3', 'out'],
    sec: {
      intro: S(8, pa, [pad, arp, and(four, B('chug', run, 0.8, { oct: 12 }))], { rev: 0.5, cut: { chug: [0.4, 1], arp: [0.5, 1.2] }, crash: 0.4 }),
      a: S(16, pa, [kick, sn, hh, bass, pad, and(late, arp)], { imp: 0.7, crash: 0.6, dn: 0.4 }),
      a2: S(16, pa, [kick2, sn, hh, h16, oh, toms, bass, pad, sup, arp], { crash: 0.7 }),
      brk: S(8, pb, [pad, arp2, D('gk', 'X...X...X...X...'), B('sub', ROOT2, 0.8), and(four, R('sH', 2, 0.6))], { fall: 2, rise: 2, rev: 0.6, lpf: [800, 9000] }),
      b: S(16, pb, [kick, sn, hh, h16, bass, sup, pad, and(late, hook)], { imp: 0.8, crash: 0.8, dn: 0.5, fall: 2 }),
      b2: S(16, pb, [kick2, sn, hh, h16, oh, toms, bass, sup, arp2, hook], { crash: 0.7 }),
      brk2: S(8, pa, [pad, arp, B('chug', run, 0.9, { oct: 12 }), D('gk', 'X...X...X...X...'), hh], { fall: 2, rise: 4, rev: 0.6, cut: { chug: [0.4, 1.8] } }),
      a3: S(16, pa, [kick, sn, hh, h16, oh, toms, bass, pad, sup, arp, and(late, hook)], { imp: 0.8, crash: 0.8, dn: 0.5, fall: 2 }),
      out: S(8, pa, [kick, hh, bass, pad, arp2], { crash: 0.5, stop: 8 }),
    },
  };
})();

/* ================================================================== 11. MÅLSTREG (results). Half-time drum and bass, 172 bpm felt as 86, G minor going to its relative major. The race is over: pads, electric piano,
   a deep slow bass, the break far away in the next room. */
const maal = (() => {
  const pa = ['5+7', '6', '0+9', '0+9'], pb = ['3+7', '5+7', '2', '6'], pad = C('pad', HOLD2, 1.2), ep = C('keys', ['x-----..x-------', '................', '..x-----....x---', '................'], 1.2), kick = D('kD', ['X...............', '..........x.....'], 0.9), sn = D('sH', ['................', 'X...............'].map((x, i) => i ? 'X...............' : x), 0.8), sn2 = D('sH', '........X.......', 0.75);
  const hh = D('hc', ['x...x...x...x.x.', 'x...x...x..rx...'], 1.1), sh = D('sh', 'x.xxx.xxx.xxx.xx', 0.6), bass = [B('sub', ['0-------------..', '......0---4---..']), B('reese', ['0-------------..', '......0---4---..'], 0.6, { oct: 12 })], far = L('brA', ['0-------8-------', 'G-------O-------'], 0.4), arp = A('pluck', ['0...2...1...3...', '..4...2...1.....'], 1, { oct: 12 }), bell = A('bell', ['0.....2.......4.', '................'], 1), pump = D('gk', 'X.........X.....');
  void sn; return {
    vol: 0.9, trim: 0.977, bpm: 172, key: 7, scale: 'minor', reg: 57, bl: 29, cr: 4, scRel: 0.5, rev: 2.8, fix: 0.6, loop: 1, form: ['fA', 'fB', 'fC', 'fD', 'fB2', 'fC2', 'fE'],
    sec: {
      fA: S(16, pa, [pad, ep, pump, B('sub', ROOT2, 0.8), and(late, arp, sh)], { crash: 0.6, imp: 0.8, rev: 0.5 }),
      fB: S(32, pa, [kick, sn2, hh, sh, bass, pad, ep, and({ per: 32, on: [16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31] }, arp, far)], { crash: 0.5, imp: 0.5 }),
      fC: S(32, pb, [kick, sn2, hh, sh, far, bass, pad, C('gated', ['x..x..x.x..x..x.'], 0.6), and({ per: 32, on: [16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31] }, bell)], { crash: 0.5, fall: 2 }),
      fD: S(16, pa, [pad, ep, pump, arp, B('sub', ROOT2, 0.8), D('snp', '........x.......', 0.7)], { fall: 2, rev: 0.5, lpf: [1500, 9000] }),
      fB2: S(32, pa, [kick, sn2, hh, sh, far, bass, pad, C('super', HOLD2, 0.4), ep, arp], { crash: 0.6, imp: 0.6 }),
      fC2: S(32, pb, [kick, sn2, hh, far, bass, pad, bell, C('gated', ['x..x..x.x..x..x.'], 0.6), ep], { crash: 0.5 }),
      fE: S(16, pb, [pad, arp, pump, sh, B('sub', ROOT2, 0.8)], { fall: 2, rev: 0.5, stop: 16 }),
    },
  };
})();

export const SONGS = { garage, havn, bro, gammelby, bakker, ostby, vestby, dag, nat, jagt, maal };
// names for a track list, should the game want to show one
export const TITLES = { garage: 'Værksted', havn: 'Havnefront', bro: 'Limfjordsbroen', gammelby: 'Gammel By', bakker: 'Skovbakken', ostby: 'Østre Havn', vestby: 'Vestbyen', dag: 'Dagslys', nat: 'Natkørsel', jagt: 'Blå Blink', maal: 'Målstreg' };
export const GENRES = { garage: 'half-time beat', havn: 'drum and bass', bro: 'electro house', gammelby: 'breakbeat drum and bass', bakker: 'bass house', ostby: 'trap', vestby: 'big beat', dag: 'house', nat: 'synthwave', jagt: 'breakbeat', maal: 'half-time drum and bass' };
const RACE = { harbour: 'havn', ostby: 'ostby', bridge: 'bro', vestby: 'vestby', oldtown: 'gammelby', hills: 'bakker' }, NIGHT = { harbour: 1, ostby: 1, night: 1 };
export const TRACK_IDS = Object.keys(RACE);
// which piece plays for a state of the game
export function songFor(state, track) {
  const n = RACE[track] || RACE.harbour, s = SONGS[n];
  if (state === 'menu') return { song: 'garage' };
  if (state === 'race') return { song: n, form: s.form, pre: 1 };
  // last lap: two bars of drum roll, then the second drop a tone higher with every layer in
  if (state === 'final') return { song: n, form: s.fin, loop: 1, tr: 2, floor: 0.85, vol: 1.04 };
  if (state === 'finish') return { song: 'maal' };
  if (state === 'roam') return { song: NIGHT[track] ? 'nat' : 'dag' };
  if (state === 'chase') return { song: 'jagt' };
  return null;
}
