// node test/models.mjs name "query" [name "query" ...]  writes shots/NAME.jpg from test/models.html; env PORT, SIZE=1280x720, Q
import { createRequire } from 'module'; import fs from 'fs'; const { chromium } = createRequire('/opt/npm-tools/node_modules/')('playwright');
const a = process.argv.slice(2), size = (process.env.SIZE || '1280x720').split('x').map(Number);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: size[0], height: size[1] } }); const seen = new Set();
p.on('console', m => { const t = m.text().slice(0, 1500); if (!/GL Driver|GPU stall|Mismatch between texture/.test(t) && !seen.has(t)) { seen.add(t); console.log(t); } }); p.on('pageerror', e => console.log('ERR', e.stack.slice(0, 900)));
await p.goto(`http://localhost:${process.env.PORT || 8143}/test/models.html?q=${process.env.Q || 'high'}`, { waitUntil: 'load' }); await p.waitForFunction('window.ready', null, { timeout: 270000 });
for (let i = 0; i < a.length; i += 2) { const d = await p.evaluate(s => { window.go(s); const n = window.draw(); return [document.querySelector('canvas').toDataURL('image/jpeg', .93), n]; }, a[i + 1]); fs.mkdirSync('shots/' + a[i].replace(/[^/]*$/, ''), { recursive: true }); fs.writeFileSync(`shots/${a[i]}.jpg`, Buffer.from(d[0].split(',')[1], 'base64')); console.log(a[i], d[1]); }
await b.close();
