// node test/detail.mjs name "q1|q2" [w h]
import { createRequire } from 'module'; import fs from 'fs'; const { chromium } = createRequire('/opt/npm-tools/node_modules/')('playwright');
const [name, q = '', w = 1280, h = 720] = process.argv.slice(2), b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +w, height: +h } }); p.on('console', m => { if (!/GL Driver/.test(m.text())) console.log(m.text().slice(0, 1500)); }); p.on('pageerror', e => console.log('ERR', e.stack.slice(0, 900)));
const qs = q.split('|'); await p.goto('http://localhost:8124/test/detail.html?' + qs[0], { waitUntil: 'load' }); await p.waitForFunction('window.ready', null, { timeout: 280000 });
for (let i = 0; i < qs.length; i++) { if (i) await p.evaluate(s => window.go(s), qs[i]); const d = await p.evaluate(() => { window.draw(); return document.querySelector('canvas').toDataURL('image/jpeg', .92); }); fs.writeFileSync(`shots/detail/${name}${i}.jpg`, Buffer.from(d.split(',')[1], 'base64')); console.log(name + i, await p.evaluate(() => window.info)); } await b.close();
