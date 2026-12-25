// the soundtrack inside the running game: which piece plays in the menu, a race, the pause, the last lap, the results, free drive and a police chase.
// flock /tmp/browser2.lock timeout 550 node test/musicgame.mjs   (PORT=8161)
import { createRequire } from 'module'; const { chromium } = createRequire('/opt/npm-tools/node_modules/')('playwright');
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const cx = await b.newContext({ viewport: { width: 480, height: 270 }, deviceScaleFactor: 1 }), p = await cx.newPage(); let errs = 0, fails = 0;
p.on('pageerror', e => { errs++; console.log('ERR', e.stack.slice(0, 500)); }); p.on('console', m => { if (m.type() === 'error') { errs++; console.log('CON', m.text().slice(0, 400)); } });
await p.goto(`http://localhost:${process.env.PORT || 8145}/index.html?q=low&lang=en`); await p.waitForFunction('window.__ready', null, { timeout: 280000 });
await p.evaluate(() => { const v = STROM.g.view.bind(STROM.g); let n = 0; STROM.g.view = (...a) => { if (n++ % 15 === 0) v(...a); }; document.getElementById('who').hidden = true; document.getElementById('menu').inert = false; STROM.S.who = 'pro'; });
const w = ms => p.waitForTimeout(ms), st = () => p.evaluate(() => ({ game: STROM.state, ...(window.STROM_AUDIO ? STROM_AUDIO.stats() : {}), ctx: window.STROM_AUDIO?.ctx?.state, t: STROM.race ? +STROM.race.t.toFixed(2) : null }));
const until = async (f, ms = 15000) => { const t0 = Date.now(); let s; while (Date.now() - t0 < ms) { s = await st(); if (f(s)) return s; await w(150); } return s; };
const check = (name, s, ok) => { if (!ok) fails++; console.log(ok ? 'ok  ' : 'FAIL', name.padEnd(34), `game=${s.game} music=${s.music} want=${s.want} song=${s.song} section=${s.section} key=${s.key} ctx=${s.ctx} worker=${s.worker} live=${s.live}${s.t !== null ? ' t=' + s.t : ''}`); };
await p.click('#tGo'); await p.mouse.click(240, 30); let s = await until(s => s.music === 'menu' && s.section);
check('menu after the first tap', s, s.music === 'menu' && s.song === 'garage' && s.ctx === 'running' && s.worker);
// a race: the piece of the track starts with the countdown, the drop section is reached around "go"
await p.evaluate(() => { STROM.setTrack?.('harbour'); STROM.start(); }); s = await until(s => s.game === 'race' && s.music === 'race' && s.section, 60000);
check('race starts', s, s.game === 'race' && s.music === 'race' && ['havn', 'bro', 'gammelby', 'bakker'].includes(s.song)); const raceSong = s.song, key0 = s.key;
s = await until(s => s.section && s.section !== 'pre', 20000); check('drop reached near go (t about -0.7)', s, s.section === 'A' || s.section === 'B');
// pause as the game does it today (suspend), then the new way (low-pass, music stays)
// pause works at any time: here it falls in the countdown, which must stand still and go on where it was
await p.click('#pauseBtn'); await w(500); s = await st(); check('pause (game: suspend)', s, s.game === 'pause' && (s.ctx === 'suspended' || s.paused)); { const t0 = s.t; await w(700); s = await st(); check('countdown stands still in the pause', s, s.game === 'pause' && Math.abs(s.t - t0) < .02 && t0 < .3); }
{ const t0 = s.t; await p.click('#resume'); await w(600); s = await st(); check('resume', s, s.game === 'race' && s.ctx === 'running' && s.music === 'race' && s.t > t0 + .02 && s.t < t0 + 1.2); }
const lp = await p.evaluate(async () => { const a = STROM_AUDIO; a.pause(true); await new Promise(r => setTimeout(r, 900)); const on = a.stats().paused, st = a.ctx.state; a.pause(false); await new Promise(r => setTimeout(r, 300)); return { on, st, off: a.stats().paused }; });
check('audio.pause(true/false)', await st(), lp.on && lp.st === 'running' && !lp.off);
// last lap
await p.evaluate(() => { const R = STROM.race; for (const c of R.cars) if (c.human) c.lap = R.laps - 1; STROM_AUDIO.music('final', { track: STROM.tr.id, intensity: .9 }); }); s = await until(s => s.music === 'final' && (s.section === 'fin' || s.section === 'B2'), 8000);
check('last lap: final, a tone higher', s, s.music === 'final' && s.song === raceSong && s.key === (key0 + 2) % 12);
// finish
await p.evaluate(() => { const R = STROM.race; for (const c of R.cars) if (c.human) c.prog = Math.max(c.prog, R.mode === 'knockout' ? 1e5 : R.total - 20); }); s = await until(s => s.game === 'end' && s.music === 'finish', 40000);
check('results', s, s.game === 'end' && s.music === 'finish' && s.song === 'maal');
await p.click('#eGar', { force: true }); s = await until(s => s.game === 'garage' && s.music === 'menu', 30000); check('back in the garage', s, s.game === 'garage' && s.music === 'menu' && s.song === 'garage');
// free drive: the game still says "menu"; the audio hears that somebody drives
await p.evaluate(() => { STROM.S.rh = 9; STROM.free(); }); s = await until(s => s.game === 'roam' && s.music === 'roam', 280000); check('free drive', s, s.game === 'roam' && s.music === 'roam' && (s.song === 'dag' || s.song === 'nat'));
await p.evaluate(() => STROM_AUDIO.music('roam', { track: 'harbour' })); s = await until(s => s.song === 'nat', 5000); check('free drive at night (explicit)', s, s.song === 'nat');
await p.evaluate(() => STROM_AUDIO.music('menu', { track: 'oldtown' })); s = await until(s => s.song === 'dag', 5000); check('free drive by day (as the game calls)', s, s.music === 'roam' && s.song === 'dag');
// the police
await p.evaluate(() => { const W = STROM.roam.watch; W.rest = 0; W.start('test'); }); s = await until(s => s.music === 'chase', 8000); check('police chase', s, s.music === 'chase' && s.song === 'jagt');
await w(2500); s = await st(); check('chase holds', s, s.music === 'chase');
await p.evaluate(() => STROM.roam.watch.end(true)); s = await until(s => s.music === 'roam', 8000); check('got away: back to free drive', s, s.music === 'roam');
// music off and on
await p.evaluate(() => STROM_AUDIO.music('off')); s = await until(s => s.music === 'off', 4000); check('music off', s, s.music === 'off');
await p.evaluate(() => STROM_AUDIO.music('menu')); s = await until(s => s.music === 'roam', 4000); check('music on again', s, s.music === 'roam' && s.live < 60);
for (const n of ['newCar', 'rankUp', 'win', 'lose', 'go', 'count']) await p.evaluate(n => STROM_AUDIO.sfx(n), n); await w(400); s = await st(); check('stingers play', s, s.live < 60);
console.log('errors', errs, 'failed checks', fails); await b.close(); process.exit(errs || fails ? 1 : 0);
