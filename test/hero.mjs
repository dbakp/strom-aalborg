// node test/hero.mjs OUT 'json'  : OUT is a path under shots/cars/, json = {id, lod, color, tune, cells:[...], cols, single:1}. Several pairs allowed. env PORT, Q
import { createRequire } from 'module'; import fs from 'fs'; const { chromium } = createRequire('/opt/npm-tools/node_modules/')('playwright');
const a = process.argv.slice(2), b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1280, height: 720 } }); const seen = new Set(); let errs = 0;
p.on('console', m => { const t = m.text().slice(0, 1800); if (!/GL Driver|GPU stall|Mismatch between texture/.test(t) && !seen.has(t)) { seen.add(t); if (m.type() === 'error' || /ERR|THREE/.test(t)) errs++; console.log(t); } }); p.on('pageerror', e => { errs++; console.log('ERR', e.stack.slice(0, 900)); });
await p.goto(`http://localhost:${process.env.PORT || 8152}/test/hero.html?q=${process.env.Q || 'high'}`, { waitUntil: 'load' }); await p.waitForFunction('window.ready', null, { timeout: 270000 });
const save = (n, d) => { const f = `shots/cars/${n}.jpg`; fs.mkdirSync(f.replace(/[^/]*$/, ''), { recursive: true }); fs.writeFileSync(f, Buffer.from(d.split(',')[1], 'base64')); };
for (let i = 0; i < a.length; i += 2) { const o = JSON.parse(a[i + 1]), t = Date.now();
  if (o.time) { for (const id of o.ids || ['lyn', 'klit', 'fjord', 'rav', 'storm']) for (const lod of o.lods || [0, 1, 'show']) console.log((await p.evaluate(([id, lod]) => window.time(id, lod), [id, lod])).join(' ')); continue; }
  if (o.single) { for (const n of o.cells) { const r = await p.evaluate(([n, o]) => window.cell(n, o), [n, o]); save(a[i] + '-' + n, r[0]); console.log(a[i] + '-' + n, r[1], 'calls', r[2]); } }
  else { const r = await p.evaluate(o => window.sheet(o), o); save(a[i], r[0]); console.log(a[i], r[1], Date.now() - t, 'ms'); } }
console.log('errors', errs); await b.close();
