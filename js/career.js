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
  chase: ['The police', 'Two police cars on your tail. Reach the finish without being boxed in.'],
};
// bosses: nickname, car, paint, looks, what they say, what you win
export const CH = [
  { track: 'harbour', boss: { name: 'Kaj', nick: 'Kranen', car: 'klit', paint: 6, tune: { rim: 7, spoiler: 2, glow: 0xffc21a, livery: 2, color2: 0x0c0d0f }, who: 'Thirty years in the harbour crane. Parks containers to the centimetre and drives the same way.', pre: 'I lift forty tonnes before breakfast. You I can manage.', win: 'Fine. The harbour is yours. Mind the ropes.', lose: 'Come back when you have eaten something.', prize: ['glow', 0xffc21a, 'Crane yellow neon'] },
    ev: [['race', 0, 0, 1, -.35], ['drift', 0, 0, 1, 0], ['traps', 0, 0, 1, 0], ['knockout', 0, 0, 0, -.1], ['race', 0, 1, 2, 0]], chase: [0, 0, 1], duel: [0, 0, 2, .15] },
  { track: 'oldtown', boss: { name: 'Smilla', nick: 'Brosten', car: 'rav', paint: 7, tune: { rim: 2, spoiler: 3, glow: 0xff2a6d, livery: 4, color2: 0xb5121b, rimColor: 0xa8762c }, who: 'Knows every cobble in Midtbyen by its first name. Has not driven in a straight line since spring.', pre: 'The straights are for tourists. See you in the corners.', win: 'You were sideways and in front. I respect both.', lose: 'You brake like a guided tour.', prize: ['rimColor', 0xc46a2e, 'Copper rims'] },
    ev: [['drift', 0, 1, 2, 0], ['race', 0, 1, 2, .12], ['clock', 0, 0, 2, 0], ['knockout', 1, 1, 0, .2], ['race', 1, 0, 3, .32]], chase: [1, 1, 1], duel: [0, 1, 3, .42] },
  { track: 'vestby', boss: { name: 'Viggo', nick: 'Ekspres', car: 'lyn', paint: 6, tune: { rim: 5, spoiler: 3, glow: 0x4dff6a, livery: 5, color2: 0x0c0d0f, drop: .5 }, who: 'Delivers pizza in Vestbyen. Eleven minutes, or you get it free. Nobody has ever got it free.', pre: 'You have eleven minutes. I only need nine.', win: 'First time anyone got it free.', lose: 'Still warm. Want a slice?', prize: ['color2', 0xc9a227, 'Gold as second colour'] },
    ev: [['race', 0, 0, 1, .25], ['knockout', 0, 1, 0, .3], ['drift', 1, 0, 2, 0], ['traps', 0, 1, 0, 0], ['race', 1, 0, 2, .4]], chase: [0, 0, 1], duel: [0, 1, 2, .5] },
  { track: 'hills', boss: { name: 'Carl-Emil', nick: 'Arvingen', car: 'fjord', paint: 0, tune: { rim: 5, spoiler: 2, glow: 0x18e0ff, finish: 'chrome', kit: 1, drop: .6 }, who: 'His father owns the hill. He owns the view from it, and a car that cost more than the house next door.', pre: 'Try not to scratch it. Mine, I mean. Yours can take it.', win: 'It must be the tyres. I will have someone look at the tyres.', lose: 'It is nothing personal. It is just the car. And the driver.', prize: ['finish', 'chrome', 'Chrome finish'] },
    ev: [['race', 0, 0, 1, .4], ['traps', 1, 0, 1, 0], ['drift', 0, 1, 2, 0], ['knockout', 0, 1, 0, .5], ['clock', 1, 1, 2, 0]], chase: [0, 1, 1], duel: [0, 1, 2, .65] },
  { track: 'ostby', boss: { name: 'Ragnhild', nick: 'Svejseren', car: 'klit', paint: 1, tune: { rim: 6, spoiler: 4, glow: 0xff5a1f, livery: 3, kit: 2, finish: 'matte' }, who: 'Welds ships by day. Welded her own car at night and left out everything it did not need.', pre: 'I built mine from leftovers. Let us see what is left of you.', win: 'Good line. Clean as a weld.', lose: 'You came apart at the seams.', prize: ['glow', 0xeef4ff, 'White-hot neon'] },
    ev: [['clock', 0, 0, 2, 0], ['race', 0, 1, 2, .5], ['drift', 1, 0, 2, 0], ['knockout', 1, 1, 0, .55], ['race', 1, 0, 1, .6]], chase: [1, 0, 1], duel: [0, 1, 2, .7] },
  { track: 'bridge', boss: { name: 'Bodil', nick: 'Linje 2', car: 'storm', paint: 4, tune: { rim: 1, spoiler: 4, glow: 0x2b6bff, livery: 1, color2: 0xe9e7e1, kit: 2 }, who: 'Seventy-one. Drove the city bus over Limfjordsbroen for forty years and was never once late.', pre: 'Hold on to something, dear. I only stop at the end.', win: 'Well driven. Tell your mother you ate properly.', lose: 'The next one leaves in ten minutes, dear.', prize: ['livery', 6, 'Fjord contours'] },
    ev: [['race', 0, 0, 0, .4], ['traps', 0, 1, 0, 0], ['clock', 1, 0, 0, 0], ['race', 1, 1, 0, .34], ['drift', 0, 1, 0, 0]], chase: [1, 1, 0], duel: [0, 1, 0, .34] },
  { track: 'harbour', final: true, title: 'Hele byen', boss: { name: 'Nova', nick: 'Nordlys', car: 'rav', paint: 3, tune: { rim: 6, spoiler: 3, glow: 0xfffffe, finish: 'pearl', kit: 2, drop: 1 }, who: 'Nobody knows where she lives. Everybody knows her tail lights.', pre: 'You took the city one street at a time. This is all of them.', win: 'So that is what my view looks like from behind. Keep the lights.', lose: 'Again?', prize: ['glow', 0xfffffe, 'Neon that changes colour'] },
    ev: [['knockout', 1, 0, 0, .8, 'harbour'], ['race', 1, 1, 3, .85, 'oldtown'], ['drift', 1, 0, 2, 0, 'hills'], ['traps', 1, 0, 0, 0, 'bridge'], ['race', 0, 0, 2, .95, 'ostby']], chase: [0, 0, 1, 'ostby'], duel: [1, 0, 2, 1.15, 'harbour'] },
];
// the regulars of every district: name, car, paint, neon, and how brave they are
const CREW = [
  [['Ida', 'lyn', 0, 0x18e0ff, .4], ['Magnus', 'klit', 2, 0, -.3], ['Bent', 'storm', 5, 0, -.8], ['Freja', 'rav', 3, 0xff2a6d, .7], ['Oskar', 'fjord', 7, 0x2b6bff, .1]],
  [['Signe', 'rav', 4, 0xff5a1f, .8], ['Villads', 'lyn', 6, 0, .1], ['Alma', 'storm', 3, 0xb02bff, .3], ['Poul', 'fjord', 2, 0, -.7], ['Asta', 'klit', 5, 0x4dff6a, -.1]],
  [['Mikkel', 'lyn', 7, 0x4dff6a, .5], ['Karla', 'klit', 4, 0, 0], ['Sofus', 'rav', 0, 0x18e0ff, .7], ['Lis', 'storm', 1, 0, -.6], ['Emil', 'fjord', 3, 0xff2a6d, .2]],
  [['Clara', 'fjord', 3, 0, .5], ['Bertil', 'storm', 5, 0, -.4], ['Agnes', 'rav', 6, 0xff5a1f, .8], ['Valdemar', 'fjord', 7, 0x2b6bff, .3], ['Olga', 'lyn', 1, 0, -.1]],
  [['Hugo', 'klit', 1, 0xff5a1f, .4], ['Ellen', 'rav', 2, 0x18e0ff, .7], ['Ib', 'storm', 7, 0, -.5], ['Nanna', 'lyn', 3, 0xb02bff, .5], ['Kaspar', 'fjord', 4, 0, .1]],
  [['Thyra', 'storm', 0, 0x18e0ff, .6], ['Anker', 'fjord', 5, 0, -.2], ['Liva', 'rav', 4, 0xff2a6d, .9], ['Otto', 'klit', 6, 0, 0], ['Merle', 'lyn', 2, 0x4dff6a, .5]],
  [['Freja', 'rav', 3, 0xff2a6d, .9], ['Signe', 'rav', 4, 0xff5a1f, .9], ['Sofus', 'rav', 0, 0x18e0ff, .8], ['Clara', 'fjord', 3, 0xb02bff, .8], ['Thyra', 'storm', 0, 0x18e0ff, .8]],
];
// what the bosses shout: when you pass, when they pass, on the last stretch
const TALK = [
  ['Hey. I was parked there.', 'Clear the berth.', 'Last lift of the shift.'],
  ['Cute. Now do it sideways.', 'Mind the cobbles.', 'I can hear your tyres crying.'],
  ['Hey, I have the right of way.', 'Delivery coming through.', 'Two streets left. Still hot.'],
  ['Did you just touch my car?', 'Excuse me. Owner coming through.', 'My father is watching.'],
  ['Weld that shut.', 'You left a gap.', 'Sparks at the end. Always.'],
  ['Did you ring the bell, dear?', 'Next stop, second place.', 'Terminus coming up.'],
  ['There you are.', 'Look at the lights.', 'Do not blink now.'],
];
// the cars: yours from the start, won from a boss, or bought before that
export const CARS = { lyn: null, klit: [0, 24000], rav: [1, 38000], fjord: [3, 60000], storm: [4, 52000] };
export const events = []; CH.forEach((c, ci) => { c.i = ci; c.crew = CREW[ci]; c.boss.talk = TALK[ci]; c.list = c.ev.map((e, i) => mk(c, ci, i, e)); { const [rev, alt, laps, track] = c.chase; c.list.push(mk(c, ci, 6, ['chase', rev, alt, laps, 0, track])); } c.list.push({ ...mk(c, ci, 5, ['duel', ...c.duel]), boss: c.boss }); events.push(...c.list); });
function mk(c, ci, i, [type, rev, alt, laps, lv, track]) { return { id: `${ci}.${i}`, ch: ci, i, type, rev: !!rev, alt, laps, lv, track: track || c.track }; }
export const steep = e => e.quick || e.ch < 1 ? 1 : 1 + .09 * e.ch; // later districts ask for more style
// the strength at which an average driver wins half the time, measured with test/career.mjs solve
const EVEN = { duel: [-.1, -.22, -.63, -.72, -1.26, -.28, -.83], race: { harbour: .3, oldtown: 1.1, vestby: .62, hills: 1.1, ostby: -.5, bridge: .5 } };
export const chaseLevel = (e, l) => [.04, 0, .1, -.05, -.5, .14, -.75][Math.max(0, e.ch)] + { easy: .1, normal: 0, hard: .3 }[l];
export const NEED = 7; // stars in a district before its boss turns up
export class Career {
  constructor(S) { this.s = S.cr ??= { st: {}, fail: {}, won: {}, seen: {} }; }
  has(id) { const c = CARS[id]; return !c || !!this.s.won[c[0]] || !!this.s.cars?.[id]; }
  stars(e) { return this.s.st[e.id] || 0; }
  sum(ci) { return CH[ci].list.reduce((a, e) => a + this.stars(e), 0); }
  get total() { return events.reduce((a, e) => a + this.stars(e), 0); }
  // the next district opens when the boss is beaten, or when you have gathered stars enough anyway
  open(ci) { return ci === 0 || !!this.s.won[ci - 1] || this.total >= ci * 12; }
  can(e) { return this.open(e.ch) && (e.type !== 'duel' || this.sum(e.ch) >= NEED); }
  next() { for (const c of CH) if (this.open(c.i)) for (const e of c.list) if (!this.stars(e) && this.can(e)) return e; return events.find(e => this.can(e) && this.stars(e) < 3) || events[events.length - 1]; }
  // rivals let go a little when you keep losing, and forget it again when you win
  strength(e, level) { const f = this.s.fail[e.id] || 0, d = e.type === 'duel', b = d ? EVEN.duel[e.ch] + e.ch * .06 : EVEN.race[e.track] - .42 + e.ch * .06 + e.i * .03; return b + { easy: d ? -.3 : 0, normal: 0, hard: .28 }[level] - Math.min(.9, Math.max(0, f - (level === 'hard' ? 1 : 0)) * .15); }
  done(e, stars) { const was = this.stars(e), gain = Math.max(0, stars - was), out = { gain, first: null, open: null }, op = CH.map((c, i) => this.open(i)); if (stars) { delete this.s.fail[e.id]; this.s.st[e.id] = Math.max(was, stars); } else this.s.fail[e.id] = (this.s.fail[e.id] || 0) + 1; if (e.type === 'duel' && stars && !this.s.won[e.ch]) { this.s.won[e.ch] = 1; out.first = CH[e.ch].boss.prize; for (const k in CARS) if (CARS[k]?.[0] === e.ch) out.car = k; } out.bossReady = e.type !== 'duel' && this.sum(e.ch) >= NEED && this.sum(e.ch) - gain < NEED; CH.forEach((c, i) => { if (!op[i] && this.open(i)) out.open = i; }); return out; }
}
export const place = e => TRACKS[e.track].name + (e.rev ? ', the other way' : '');
export const title = e => e.type === 'duel' ? `Duel: ${CH[e.ch].boss.name}` : e.type === 'race' && e.laps === 1 ? TYPES.sprint[0] : TYPES[e.type][0];
export const chName = c => c.title || TRACKS[c.track].name;
// one event a day, the same for everybody who plays that day
export function daily(d = new Date()) { const k = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); let s = k * 7919 % 2147483647; const R = () => (s = s * 16807 % 2147483647) / 2147483647; R(); R(); const T = Object.keys(TRACKS), track = T[R() * T.length | 0], types = ['clock', 'traps', 'drift'], type = types[R() * 3 | 0]; return { id: 'd' + k, ch: -1, type, rev: R() < .5, alt: R() < .5 ? 1 : 0, laps: 0, lv: 0, track, car: ['lyn', 'klit', 'fjord', 'rav', 'storm'][R() * 5 | 0], day: k }; }
