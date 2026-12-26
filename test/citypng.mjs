// The page's reader of assets/city.png must hand on exactly the town's bytes. node test/citypng.mjs [old file, gzip or plain, to compare with]   env: PORT
// Without a file the bytes are compared with what data/pngunwrap.py reads out of the same PNG
import { createRequire } from 'module'; const { chromium } = createRequire('/opt/npm-tools/node_modules/')('playwright');
import { readFileSync } from 'fs'; import { createHash } from 'crypto'; import { gunzipSync } from 'zlib'; import { execFileSync } from 'child_process';
const port = process.env.PORT || 8124, old = process.argv[2]; let want;
if (old) { const d = readFileSync(old); want = d[0] === 0x1f && d[1] === 0x8b ? gunzipSync(d) : d; } else want = execFileSync('python3', ['-c', "import sys;sys.path.insert(0,'data');import pngunwrap;sys.stdout.buffer.write(pngunwrap.unwrap('assets/city.png'))"], { maxBuffer: 1 << 28 });
const sha = createHash('sha256').update(want).digest('hex');
const b = await chromium.launch(), p = await b.newPage(); await p.goto(`http://localhost:${port}/style.css`);
// as it comes from the server, then in awkward pieces (chunk borders nowhere near the reads)
const got = await p.evaluate(async () => { const { cityBytes } = await import('/js/city.js'), file = new Uint8Array(await (await fetch('/assets/city.png')).arrayBuffer()), R = {};
  const pieces = size => { let o = 0, k = 0; return new Response(new ReadableStream({ pull(c) { if (o >= file.length) return c.close(); const n = k++ < 64 ? 1 + k % 7 : size; c.enqueue(file.slice(o, o + n)); o += n; } })); };
  for (const [name, res] of [['served', await fetch('/assets/city.png')], ['pieces of 4093', pieces(4093)], ['pieces of 1048583', pieces(1048583)]]) { const { all } = await cityBytes(res); R[name] = [all.length, [...new Uint8Array(await crypto.subtle.digest('SHA-256', all))].map(x => x.toString(16).padStart(2, '0')).join('')]; }
  return R; });
await b.close(); let bad = 0; console.log('expected', want.length, sha);
for (const [k, [n, h]] of Object.entries(got)) { const ok = n === want.length && h === sha; if (!ok) bad++; console.log(ok ? 'same' : 'DIFFERENT', k, n, h); }
process.exit(bad ? 1 : 0);
