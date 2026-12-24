// node test/fleet.mjs studio|city name "picture" [name "picture" ...]   writes shots/fleet/name.jpg; node test/fleet.mjs check  counts draw calls and triangles
import { createRequire } from 'module'; import fs from 'fs'; const { chromium } = createRequire('/opt/npm-tools/node_modules/')('playwright');
const a = process.argv.slice(2), mode = a.shift(), size = (process.env.SIZE || '1200x675').split('x').map(Number); fs.mkdirSync('shots/fleet', { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: size[0], height: size[1] } });
p.on('console', m => { if (!/GL Driver|GPU stall/.test(m.text())) console.log(m.text().slice(0, 1800)); }); p.on('pageerror', e => console.log('ERR', e.stack.slice(0, 900)));
const load = async m => { await p.goto(`http://localhost:${process.env.PORT || 8132}/test/fleet.html?m=${m}&q=${process.env.Q || 'high'}`, { waitUntil: 'load' }); await p.waitForFunction('window.ready', null, { timeout: 270000 }); };
const shot = async (n, q) => { await p.evaluate(s => window.go(s), q); const d = await p.evaluate(() => { window.draw(); return document.querySelector('canvas').toDataURL('image/jpeg', .92); }); fs.writeFileSync(`shots/fleet/${n}.jpg`, Buffer.from(d.split(',')[1], 'base64')); const i = JSON.parse(await p.evaluate(() => window.info)); console.log(n, JSON.stringify(i)); return i; };
if (mode !== 'check') { await load(mode); for (let i = 0; i < a.length; i += 2) await shot(a[i], a[i + 1]); }
await b.close();
