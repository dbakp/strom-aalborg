// Every part of the wide town out of the packed files of assets/w, through the reader of js/tilework.js, against the same part as a file of its own: the same bytes.
// node test/tilepack.mjs [folder with the loose files, else a git commit that had them: default 0881f3d]
import fs from 'fs'; import vm from 'vm'; import os from 'os'; import { createHash } from 'crypto'; import { execFileSync } from 'child_process';
let old = process.argv[2] || '0881f3d'; if (!fs.existsSync(old)) { const d = fs.mkdtempSync(os.tmpdir() + '/tilepack-'); execFileSync('sh', ['-c', 'git archive "$1" assets/w | tar x -C "$2"', 'sh', old, d]); old = d + '/assets/w'; }
const box = { fetch: async u => { const b = fs.readFileSync(new URL(u).pathname); return { ok: true, status: 200, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }; }, DecompressionStream, Response, Blob, TextDecoder, DataView, performance, setTimeout }; vm.createContext(box); vm.runInContext(fs.readFileSync('js/tilework.js', 'utf8') + '\nglobalThis.unwrap = unwrap;', box);
const read = async (file, at) => (await box.unwrap('file://' + file, false, at))[0], sha = b => createHash('sha256').update(b).digest('hex');
const split = b => { const n = new DataView(b.buffer, b.byteOffset).getUint32(0, true); return [JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))), b.subarray(4 + n)]; };
const now = process.cwd() + '/assets/w', [J, rest] = split(await read(now + '/base.png')), pk = J.pk || {}; delete J.pk;
let n = 0, bad = []; const names = fs.readdirSync(old).filter(f => f.endsWith('.png') && f !== 'map.png' && f !== 'base.png').map(f => f.slice(0, -4));
for (const k of names) { n++; const p = pk[k]; try { if (sha(await read(old + '/' + k + '.png')) !== sha(await read(`${now}/${p ? p[0] : k}.png`, p && [p[1], p[2]]))) bad.push(k); } catch (e) { bad.push(k + ' ' + e.message); } }
for (const k in pk) if (!names.includes(k)) bad.push(k + ' is new');
{ n++; const [A, a] = split(await read(old + '/base.png')); if (JSON.stringify(A) !== JSON.stringify(J) || sha(a) !== sha(rest)) bad.push('base (but for its list of packed parts)'); }
for (const f of ['map.png', 'stops.json']) { n++; if (sha(fs.readFileSync(old + '/' + f)) !== sha(fs.readFileSync(now + '/' + f))) bad.push(f); }
console.log(`${n} parts compared (${Object.keys(pk).length} of them out of ${new Set(Object.values(pk).map(p => p[0])).size} packed files), ${bad.length} different`, bad.slice(0, 10).join(' | ')); process.exit(bad.length ? 1 : 0);
