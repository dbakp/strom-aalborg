// Times of day, tracks and quality levels.
export const mulberry = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const TRACKS = {
  harbour: { name: 'Havnefronten', when: 'Night, just after rain', alt: 'oldtown', altWhen: 'Early morning', laps: 2, text: 'Wide and fast along the fjord, then into the stone streets where every mistake has a wall.', stops: [['musikkens', 'Musikkens Hus', 2.95], ['nordkraft', 'Nordkraft', 1.2], ['utzon', 'Utzon Center', 0.1], ['slot', 'Aalborghus Slot', 1.4], ['stenhus', 'Jens Bangs Stenhus', 0.1], ['budolfi', 'Budolfi', 2.2]], wet: 1, gold: 104,
    sun: [.42, .52, .34], sunCol: [.42, .56, .95], sunI: .6, env: 1.7, night: 1, expo: 1.45,
    zen: [.0045, .0085, .022], midA: [.010, .015, .032], midB: [.012, .016, .034], horA: [.115, .072, .058], horB: [.135, .080, .060], glow: [.05, .07, .12], sky: [.55, 1, .35, 0], cloudA: [.050, .038, .042], cloudB: [.13, .085, .070], haze: 1.15, grade: { sat: 1.12, lo: [.93, .98, 1.10], hi: [1.04, 1.0, .95], con: .26 } },
  bridge: { pace: .972, name: 'Vesterbro til Nørresundby', when: 'Sunset over the fjord', alt: 'harbour', altWhen: 'Night, just after rain', laps: 1, text: 'One long pull down Vesterbro and flat out over Limfjordsbroen. No laps, no second chance.', stops: [['hvidehus', 'Hvide Hus', 2.3], ['ansgar', 'Ansgars Kirke', 2.9], ['bull', 'Cimbrertyren', 3.0], ['bridge', 'Limfjordsbroen'], ['nsb', 'Nørresundby']], wet: .0, gold: 118,
    sun: [-.80, .150, -.52], sunCol: [1.0, .60, .32], sunI: 6.8, env: 2.3, night: .30, expo: .98,
    zen: [.110, .200, .46], midA: [.42, .37, .56], midB: [.92, .52, .38], horA: [.58, .42, .50], horB: [1.65, .82, .34], glow: [1.0, .46, .15], sky: [.8, 0, 1, 1], cloudA: [.42, .33, .50], cloudB: [2.3, 1.15, .55], haze: .52, grade: { sat: 1.10, lo: [1.0, .98, 1.03], hi: [1.05, 1.0, .93], con: .24 } },
  oldtown: { name: 'Midtbyen', when: 'Early, before the shops open', alt: 'harbour', altWhen: 'Night, just after rain', laps: 3, text: 'Short, tight and paved in stone. The best place in town to go sideways.', stops: [['stenhus', 'Jens Bangs Stenhus', 0.1], ['raadhus', 'Rådhuset', 0.9], ['budolfi', 'Budolfi', 2.2], ['slot', 'Aalborghus Slot', 3.8], ['bull', 'Cimbrertyren', 3.0]], wet: .22, gold: 118,
    sun: [.62, .50, .46], sunCol: [1.0, .84, .64], sunI: 5.8, env: 2.0, night: .0, expo: .92,
    zen: [.13, .27, .58], midA: [.36, .52, .78], midB: [.62, .66, .76], horA: [.62, .70, .82], horB: [1.25, 1.02, .80], glow: [.75, .52, .30], sky: [.55, 0, .35, 1], cloudA: [.70, .74, .84], cloudB: [1.7, 1.45, 1.2], haze: 1.0, grade: { sat: 1.10, lo: [1.02, 1.0, .98], hi: [1.04, 1.0, .95], con: .22 } },
  hills: { name: 'Hasseris og Skovbakken', when: 'A clear afternoon', alt: 'harbour', altWhen: 'Night, just after rain', laps: 2, text: 'Up through the villas, over the hill under the tower and down again faster than you planned.', stops: [['kunsten', 'Kunsten', 2.3], ['tower', 'Aalborgtårnet', 0.7], ['hvidehus', 'Hvide Hus', 2.2]], wet: .0, gold: 92,
    sun: [-.58, .74, .42], sunCol: [1.0, .94, .84], sunI: 5.4, env: 1.45, night: .0, expo: .86,
    zen: [.10, .25, .62], midA: [.24, .46, .86], midB: [.36, .56, .90], horA: [.60, .76, .98], horB: [.82, .90, 1.0], glow: [.55, .48, .36], sky: [.85, 0, .5, 1], cloudA: [.72, .78, .90], cloudB: [1.9, 1.85, 1.75], haze: .45, grade: { sat: 1.12, lo: [1.02, 1.0, .98], hi: [1.03, 1.01, .97], con: .22 } },
};
export const lightOf = (id, alt) => { const t = TRACKS[id]; if (!alt) return t; const l = TRACKS[t.alt], o = {}; for (const k of ['wet', 'sun', 'sunCol', 'sunI', 'env', 'night', 'expo', 'zen', 'midA', 'midB', 'horA', 'horB', 'glow', 'sky', 'cloudA', 'cloudB', 'haze', 'grade']) o[k] = l[k]; return { ...t, ...o, when: t.altWhen, isAlt: true }; };
export const ORDER = ['harbour', 'bridge', 'oldtown', 'hills'];
export const Q = {
  high: { dpr: 1.5, msaa: 4, shadow: 2048, shadowR: 70, far: 4096, ssr: 34, ssrDiv: 2, blur: 1, tex: 512, trees: 210, view: 4200, cube: 160, cones: 6, part: 420, grid: 1 },
  mid: { taps: 5, nearR: 46, cast: 0, dpr: 1.25, msaa: 4, shadow: 1536, shadowR: 52, far: 3072, ssr: 18, ssrDiv: 2, blur: 1, tex: 512, trees: 120, view: 3200, cube: 96, cones: 6, part: 300, grid: 1 },
  low: { taps: 4, nearR: 34, cast: 0, dpr: 1.0, msaa: 2, shadow: 1024, shadowR: 42, far: 2048, ssr: 14, ssrDiv: 3, blur: 0, tex: 256, trees: 90, view: 2200, cube: 0, cones: 3, part: 160, grid: 1 },
};
