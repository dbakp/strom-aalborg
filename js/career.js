// The career: districts, the people who own them at night, what you race for and what it is worth.
import { TRACKS } from './config.js';
export const TYPES = {
  race: ['Race', 'Six cars. Third place gives a star, first gives three.'],
  sprint: ['Short race', 'One lap, six cars, no time to recover.'],
  drift: ['Drift', 'No rivals. Slide, link the slides, stay off the walls.'],
  knockout: ['Knockout', 'Every few seconds the last car is out. Be the one left.'],
  traps: ['Speed cameras', 'Your speed past every camera is added up. For once, that is the point.'],
  clock: ['Against the clock', 'Alone with the road and the ghost of your best run.'],
  duel: ['Duel', 'One against one.'],
};
// bosses: nickname, car, paint, looks, what they say, what you win
export const CH = [
  { track: 'harbour', boss: { name: 'Kaj', nick: 'Kranen', car: 'klit', paint: 6, tune: { rim: 7, spoiler: 2, glow: 0xffc21a, livery: 2, color2: 0x0c0d0f }, who: 'Thirty years in the harbour crane. Parks containers to the centimetre and drives the same way.', pre: 'I lift forty tonnes before breakfast. You I can manage.', win: 'Fine. The harbour is yours. Mind the ropes.', lose: 'Come back when you have eaten something.', prize: ['glow', 0xffc21a, 'Crane yellow neon'] },
    ev: [['race', 0, 0, 1, -.35], ['drift', 0, 0, 1, 0], ['traps', 0, 0, 1, 0], ['knockout', 0, 0, 0, -.1], ['race', 0, 1, 2, 0]], duel: [0, 0, 2, .15] },
  { track: 'oldtown', boss: { name: 'Smilla', nick: 'Brosten', car: 'rav', paint: 7, tune: { rim: 2, spoiler: 3, glow: 0xff2a6d, livery: 4, color2: 0xb5121b, rimColor: 0xa8762c }, who: 'Knows every cobble in Midtbyen by its first name. Has not driven in a straight line since spring.', pre: 'The straights are for tourists. See you in the corners.', win: 'You were sideways and in front. I respect both.', lose: 'You brake like a guided tour.', prize: ['rimColor', 0xc46a2e, 'Copper rims'] },
    ev: [['drift', 0, 1, 2, 0], ['race', 0, 1, 2, .12], ['clock', 0, 0, 2, 0], ['knockout', 1, 1, 0, .2], ['race', 1, 0, 3, .32]], duel: [0, 1, 3, .42] },
  { track: 'hills', boss: { name: 'Carl-Emil', nick: 'Arvingen', car: 'fjord', paint: 0, tune: { rim: 5, spoiler: 2, glow: 0x18e0ff, finish: 'chrome', kit: 1, drop: .6 }, who: 'His father owns the hill. He owns the view from it, and a car that cost more than the house next door.', pre: 'Try not to scratch it. Mine, I mean. Yours can take it.', win: 'It must be the tyres. I will have someone look at the tyres.', lose: 'It is nothing personal. It is just the car. And the driver.', prize: ['finish', 'chrome', 'Chrome finish'] },
    ev: [['race', 0, 0, 1, .4], ['traps', 1, 0, 1, 0], ['drift', 0, 1, 2, 0], ['knockout', 0, 1, 0, .5], ['clock', 1, 1, 2, 0]], duel: [0, 1, 2, .65] },
  { track: 'bridge', boss: { name: 'Bodil', nick: 'Linje 2', car: 'storm', paint: 4, tune: { rim: 1, spoiler: 4, glow: 0xff5a1f, livery: 1, color2: 0xe9e7e1, kit: 2 }, who: 'Seventy-one. Drove the city bus over Limfjordsbroen for forty years and was never once late.', pre: 'Hold on to something, dear. I only stop at the end.', win: 'Well driven. Tell your mother you ate properly.', lose: 'The next one leaves in ten minutes, dear.', prize: ['livery', 6, 'Fjord contours'] },
    ev: [['race', 0, 0, 0, .35], ['traps', 0, 1, 0, 0], ['clock', 1, 0, 0, 0], ['race', 1, 1, 0, .5], ['drift', 0, 1, 0, 0]], duel: [0, 1, 0, .6] },
  { track: 'harbour', final: true, title: 'Hele byen', boss: { name: 'Nova', nick: 'Nordlys', car: 'rav', paint: 3, tune: { rim: 6, spoiler: 3, glow: 0xfffffe, finish: 'pearl', kit: 2, drop: 1 }, who: 'Nobody knows where she lives. Everybody knows her tail lights.', pre: 'You took the city one street at a time. This is all of them.', win: 'So that is what my view looks like from behind. Keep the lights.', lose: 'Again?', prize: ['glow', 0xfffffe, 'Neon that changes colour'] },
    ev: [['knockout', 1, 0, 0, .8, 'harbour'], ['race', 1, 1, 3, .9, 'oldtown'], ['drift', 1, 0, 2, 0, 'hills'], ['traps', 1, 0, 0, 0, 'bridge'], ['race', 1, 1, 2, 1, 'hills']], duel: [1, 0, 2, 1.15, 'harbour'] },
];
export const events = []; CH.forEach((c, ci) => { c.i = ci; c.list = c.ev.map((e, i) => mk(c, ci, i, e)); c.list.push({ ...mk(c, ci, 5, ['duel', ...c.duel]), boss: c.boss }); events.push(...c.list); });
function mk(c, ci, i, [type, rev, alt, laps, lv, track]) { return { id: `${ci}.${i}`, ch: ci, i, type, rev: !!rev, alt, laps, lv, track: track || c.track }; }
export const NEED = 7; // stars in a district before its boss turns up
export class Career {
  constructor(S) { this.s = S.cr ??= { st: {}, fail: {}, won: {}, seen: {} }; }
  stars(e) { return this.s.st[e.id] || 0; }
  sum(ci) { return CH[ci].list.reduce((a, e) => a + this.stars(e), 0); }
  get total() { return events.reduce((a, e) => a + this.stars(e), 0); }
  // the next district opens when the boss is beaten, or when you have gathered stars enough anyway
  open(ci) { return ci === 0 || !!this.s.won[ci - 1] || this.total >= ci * 12; }
  can(e) { return this.open(e.ch) && (e.type !== 'duel' || this.sum(e.ch) >= NEED); }
  next() { for (const c of CH) if (this.open(c.i)) for (const e of c.list) if (!this.stars(e) && this.can(e)) return e; return events.find(e => this.can(e) && this.stars(e) < 3) || events[events.length - 1]; }
  // rivals let go a little when you keep losing, and forget it again when you win
  strength(e, level) { const f = this.s.fail[e.id] || 0; return Math.max(-.5, Math.min(1.85, .75 + e.lv + { easy: -.75, normal: 0, hard: .55 }[level]) - Math.min(.75, Math.max(0, f - 1) * .15)); }
  done(e, stars) { const was = this.stars(e), gain = Math.max(0, stars - was), out = { gain, first: null, open: null }, op = CH.map((c, i) => this.open(i)); if (stars) { delete this.s.fail[e.id]; this.s.st[e.id] = Math.max(was, stars); } else this.s.fail[e.id] = (this.s.fail[e.id] || 0) + 1; if (e.type === 'duel' && stars && !this.s.won[e.ch]) { this.s.won[e.ch] = 1; out.first = CH[e.ch].boss.prize; } out.bossReady = e.type !== 'duel' && this.sum(e.ch) >= NEED && this.sum(e.ch) - gain < NEED; CH.forEach((c, i) => { if (!op[i] && this.open(i)) out.open = i; }); return out; }
}
export const place = e => TRACKS[e.track].name + (e.rev ? ', the other way' : '');
export const title = e => e.type === 'duel' ? `Duel: ${CH[e.ch].boss.name}` : e.type === 'race' && e.laps === 1 ? TYPES.sprint[0] : TYPES[e.type][0];
export const chName = c => c.title || TRACKS[c.track].name;
// one event a day, the same for everybody who plays that day
export function daily(d = new Date()) { const k = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); let s = k * 7919 % 2147483647; const R = () => (s = s * 16807 % 2147483647) / 2147483647; R(); R(); const T = Object.keys(TRACKS), track = T[R() * T.length | 0], types = ['clock', 'traps', 'drift'], type = types[R() * 3 | 0]; return { id: 'd' + k, ch: -1, type, rev: R() < .5, alt: R() < .5 ? 1 : 0, laps: 0, lv: 0, track, car: ['lyn', 'klit', 'fjord', 'rav', 'storm'][R() * 5 | 0], day: k }; }
