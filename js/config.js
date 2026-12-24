// Times of day, tracks and quality levels.
export const mulberry = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const TRACKS = {
  harbour: { name: 'Harbour', when: 'Night, just after rain', laps: 2, wet: 1, gold: 104,
    sun: [.42, .52, .34], sunCol: [.42, .56, .95], sunI: .55, env: 1.0, night: 1, expo: 1.32,
    zen: [.0045, .0085, .022], midA: [.010, .015, .032], midB: [.012, .016, .034], horA: [.040, .034, .040], horB: [.052, .040, .042], glow: [.05, .07, .12], sky: [.55, 1, .35, 0], cloudA: [.028, .025, .032], cloudB: [.052, .042, .044], haze: 1.15, grade: { sat: 1.12, lo: [.93, .98, 1.10], hi: [1.04, 1.0, .95], con: .26 } },
  bridge: { name: 'Bridge', when: 'Sunset over the fjord', laps: 1, wet: .0, gold: 118,
    sun: [-.80, .150, -.52], sunCol: [1.0, .60, .32], sunI: 6.6, env: 1.75, night: .30, expo: .98,
    zen: [.110, .200, .46], midA: [.42, .37, .56], midB: [.92, .52, .38], horA: [.58, .42, .50], horB: [1.65, .82, .34], glow: [1.0, .46, .15], sky: [.8, 0, 1, 1], cloudA: [.42, .33, .50], cloudB: [2.3, 1.15, .55], haze: .85, grade: { sat: 1.10, lo: [1.0, .98, 1.03], hi: [1.05, 1.0, .93], con: .24 } },
  oldtown: { name: 'Old town', when: 'Early, before the shops open', laps: 3, wet: .22, gold: 118,
    sun: [.62, .50, .46], sunCol: [1.0, .84, .64], sunI: 5.6, env: 1.75, night: .0, expo: .92,
    zen: [.13, .27, .58], midA: [.36, .52, .78], midB: [.62, .66, .76], horA: [.62, .70, .82], horB: [1.25, 1.02, .80], glow: [.75, .52, .30], sky: [.55, 0, .35, 1], cloudA: [.70, .74, .84], cloudB: [1.7, 1.45, 1.2], haze: 1.0, grade: { sat: 1.10, lo: [1.02, 1.0, .98], hi: [1.04, 1.0, .95], con: .22 } },
  hills: { name: 'Hills', when: 'A clear afternoon', laps: 2, wet: .0, gold: 92,
    sun: [-.58, .74, .42], sunCol: [1.0, .94, .84], sunI: 5.4, env: 1.45, night: .0, expo: .86,
    zen: [.10, .25, .62], midA: [.24, .46, .86], midB: [.36, .56, .90], horA: [.60, .76, .98], horB: [.82, .90, 1.0], glow: [.55, .48, .36], sky: [.85, 0, .5, 1], cloudA: [.72, .78, .90], cloudB: [1.9, 1.85, 1.75], haze: .7, grade: { sat: 1.12, lo: [1.02, 1.0, .98], hi: [1.03, 1.01, .97], con: .22 } },
};
export const ORDER = ['harbour', 'bridge', 'oldtown', 'hills'];
export const Q = {
  high: { dpr: 1.5, msaa: 4, shadow: 2048, shadowR: 70, far: 4096, ssr: 34, ssrDiv: 2, blur: 1, tex: 512, trees: 210, view: 4200, cube: 160, cones: 6, part: 420, grid: 1 },
  mid: { dpr: 1.25, msaa: 4, shadow: 1536, shadowR: 52, far: 4096, ssr: 20, ssrDiv: 2, blur: 1, tex: 512, trees: 120, view: 3200, cube: 96, cones: 6, part: 300, grid: 1 },
  low: { dpr: 1.0, msaa: 2, shadow: 1024, shadowR: 42, far: 2048, ssr: 14, ssrDiv: 3, blur: 0, tex: 256, trees: 90, view: 2200, cube: 0, cones: 3, part: 160, grid: 1 },
};
