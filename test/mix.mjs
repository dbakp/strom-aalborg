// The soundtrack, measured. node test/mix.mjs [name ...]   env: SEC=90, OLD=<git ref> (renders that version too and prints both), OUT=/tmp/strom-mix, PNG=0 (no pictures), SR=44100
// Every piece is rendered by the very Band that plays in the audio worker, then test/mixcheck.py measures the result and prints one table.
// This is judged by numbers, not by ear. Exit code 1 if a new piece misses a hard limit (clipping, true peak, clicks, mono bass, tempo, loudness, voices).
import fs from 'fs'; import path from 'path'; import { execFileSync, spawnSync } from 'child_process'; import { fileURLToPath, pathToFileURL } from 'url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), OUT = process.env.OUT || '/tmp/strom-mix', SEC = +(process.env.SEC || 90), SR = +(process.env.SR || 44100), only = process.argv.slice(2); fs.mkdirSync(OUT, { recursive: true });
const STATE = { garage: ['menu', 'harbour'], havn: ['race', 'harbour'], bro: ['race', 'bridge'], gammelby: ['race', 'oldtown'], bakker: ['race', 'hills'], ostby: ['race', 'ostby'], vestby: ['race', 'vestby'], dag: ['roam', 'hills'], nat: ['roam', 'harbour'], jagt: ['chase', 'harbour'], maal: ['finish', 'harbour'] };
async function render(dir, tag) {
  const { Band, SONGS } = await import(pathToFileURL(path.join(dir, 'js/band.js'))), list = [];
  for (const [n, [st, tr]] of Object.entries(STATE)) {
    if (only.length && !only.includes(n) || !SONGS[n]) continue; const b = new Band(SR), N = Math.round(SEC * SR), pcm = new Float32Array(N * 2); b.play(st, tr, true); let o = 0, max = 0, sum = 0, k = 0, cpu = 0; const marks = [], seams = [];
    while (o < N) { const t0 = process.cpuUsage(), m = b.render(0.75), t1 = process.cpuUsage(t0); cpu += (t1.user + t1.system) / 1e6; if (b.bar === 0 && b.step === 1) marks.push([o / SR, b.section]); if (k % 4 === 0) seams.push(o); let v = 0; for (const c in b.ch) v += b.ch[c].vo.length; max = Math.max(max, v); sum += v; k++; for (let i = 0; i < m && o + i < N; i++) { pcm[(o + i) * 2] = b.oL[i]; pcm[(o + i) * 2 + 1] = b.oR[i]; } o += m; }
    const f = `${OUT}/${tag}_${n}`; fs.writeFileSync(f + '.f32', Buffer.from(pcm.buffer)); fs.writeFileSync(f + '.json', JSON.stringify({ name: n, tag, sr: SR, bpm: b.song.bpm, marks, seams, voices: max, mean: sum / k, cpu: cpu / SEC * 100 })); list.push(f);
  }
  return list;
}
const list = []; if (process.env.OLD) { const d = `${OUT}/old`; fs.mkdirSync(d + '/js', { recursive: true }); fs.writeFileSync(d + '/package.json', '{"type":"module"}'); for (const f of ['band.js', 'songs.js']) fs.writeFileSync(`${d}/js/${f}`, execFileSync('git', ['show', `${process.env.OLD}:js/${f}`], { cwd: root, maxBuffer: 1e8 })); list.push(...await render(d, 'old')); }
list.push(...await render(root, 'new')); const r = spawnSync('python3', [path.join(root, 'test/mixcheck.py'), ...list], { stdio: 'inherit', env: { ...process.env, PNG: process.env.PNG ?? '1' } }); process.exit(r.status || 0);
