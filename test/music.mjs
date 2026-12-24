// node test/music.mjs [outdir] [name ...]: renders the soundtrack offline with the same Band the audio worker runs.
// Writes 16 bit stereo WAV files and the list of notes (for the harmony checks) to shots/music/, prints what the render cost.
//   names: garage havn bro gammelby bakker dag nat jagt maal, plus final (last lap), go (countdown into the drop), adapt (intensity sweep)
import fs from 'fs'; import { Band, SONGS, songFor } from '../js/band.js';
const out = process.argv[2] || 'shots/music', only = process.argv.slice(3), SR = +(process.env.SR || 48000), INT = +(process.env.INT || 0.7); fs.mkdirSync(out, { recursive: true });
const STATE = { garage: ['menu', 'harbour'], havn: ['race', 'harbour'], bro: ['race', 'bridge'], gammelby: ['race', 'oldtown'], bakker: ['race', 'hills'], dag: ['roam', 'hills'], nat: ['roam', 'harbour'], jagt: ['chase', 'harbour'], maal: ['finish', 'harbour'] };

// the score must be well formed: bars of 16, tunes that fill whole bars, known instruments
let bad = 0; const fail = m => { bad++; console.log('SCORE', m); };
for (const [n, s] of Object.entries(SONGS)) for (const [k, sec] of Object.entries(s.sec)) {
  for (const f of [...s.form, ...(s.alt || []), ...(s.fin || [])]) if (!s.sec[f]) fail(`${n}: no section ${f}`);
  for (const p of sec.parts) {
    if (p.k === 'M') { let t = 0; for (const w of p.m.split(/[\s|]+/)) { if (!w) continue; const [a, d] = w.split(':'); if (a !== '.' && !Number.isInteger(+a)) fail(`${n}.${k}: note ${w}`); t += d ? +d : 1; } if (t % 16) fail(`${n}.${k}: tune of ${t} sixteenths`); }
    else if (p.p) for (const b of (Array.isArray(p.p) ? p.p : [p.p])) if (b.length !== 16) fail(`${n}.${k}: bar "${b}" (${p.i}) has ${b.length}`);
  }
}
if (bad) process.exit(1);

function wav(file, L, R, sr) {
  const n = L.length, b = Buffer.alloc(44 + n * 4); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(L[i] * 32767))), 44 + i * 4); b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(R[i] * 32767))), 46 + i * 4); }
  fs.writeFileSync(file, b);
}
// script(t, band) may change the state while it plays; returns the intensity
function render(name, sec, first, script) {
  const b = new Band(SR), n = Math.round(sec * SR), L = new Float32Array(n), R = new Float32Array(n); b.log = []; first(b);
  let o = 0, cpu = 0, loops = 0; const marks = [];
  while (o < n) { const inten = script ? script(o / SR, b) : INT, t0 = process.cpuUsage(), k = b.render(inten), t1 = process.cpuUsage(t0); cpu += (t1.user + t1.system) / 1e6; if (!k) break; if (b.bar === 0 && b.step === 1) marks.push([+(o / SR).toFixed(3), b.section]); const m = Math.min(k, n - o); L.set(b.oL.subarray(0, m), o); R.set(b.oR.subarray(0, m), o); o += k; loops++; }
  wav(`${out}/${name}.wav`, L, R, SR); fs.writeFileSync(`${out}/${name}.json`, JSON.stringify({ sr: SR, bpm: b.song.bpm, key: b.song.key, scale: b.song.scale, marks, notes: b.log }));
  console.log(name.padEnd(9), `${sec}s`, 'cpu', cpu.toFixed(2) + 's', 'x' + (sec / cpu).toFixed(1), 'realtime,', (cpu / sec * 100).toFixed(2) + '% of this core,', 'sections', marks.map(m => m[1]).join(' '));
  return cpu / sec;
}
const want = n => !only.length || only.includes(n); let worst = 0;
for (const [n, [st, tr]] of Object.entries(STATE)) if (want(n)) { const s = SONGS[n], bars = s.form.reduce((a, f) => a + s.sec[f].bars, 0), len = Math.min(240, Math.ceil(bars * 240 / s.bpm) + 6); worst = Math.max(worst, render(n, len, b => b.play(st, tr, true))); }
if (want('final')) render('final', 60, b => b.play('race', 'hills', true), (t, b) => { if (t > 20 && !render.f) { render.f = 1; b.play('final', 'hills', false); } return t > 20 ? 0.9 : 0.6; });
if (want('go')) render('go', 16, b => b.play('race', 'harbour', true, { countdown: 3.9 }));
if (want('adapt')) render('adapt', 60, b => b.play('race', 'harbour', true, { countdown: 3.9 }), t => t < 20 ? 0.35 : t < 40 ? 0.65 : 1);
if (want('alt')) { render('ostby', 60, b => b.play('race', 'ostby', true)); render('vestby', 60, b => b.play('race', 'vestby', true)); }
if (worst) console.log('worst', (worst * 100).toFixed(2) + '% of this core');
