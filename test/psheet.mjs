// node test/psheet.mjs TAG [set] : the standing sheets of people for one round, shots/people/TAG-name.jpg. env PORT, Q
import { createRequire } from 'module'; import fs from 'fs'; const { chromium } = createRequire('/opt/npm-tools/node_modules/')('playwright'); const port = process.env.PORT || 8153;
const [tag, set = 'all', w = 1280, h = 720] = process.argv.slice(2);
const S = { face: 'm=line&n=4&gap=.5&s=1&cam=0,1.56,1.25&at=0,1.5,0&f=38', face2: 'm=line&n=4&gap=.5&s=5&cam=0,1.56,1.25&at=0,1.5,0&f=38', face3: 'm=line&n=4&gap=.5&s=9&cam=.5,1.56,1.2&at=0,1.5,0&f=38',
  n2a: 'm=line&n=4&gap=.7&s=1&cam=0,1.2,2.3&at=0,.95,0&f=48', n2b: 'm=line&n=4&gap=.7&s=5&cam=0,1.2,2.3&at=0,.95,0&f=48', n2c: 'm=line&n=4&gap=.7&s=9&cam=.6,1.2,2.2&at=0,.95,0&f=48', n2n: 'm=line&n=4&gap=.7&s=1&cam=0,1.2,2.3&at=0,.95,0&f=48&l=harbour',
  m6: 'm=line&n=12&gap=.8&s=1&cam=0,1.5,6.5&at=0,.9,0&f=46', m6w: 'm=line&n=12&gap=.8&s=1&cam=0,1.5,6.5&at=0,.9,0&f=46&pose=walk&v=1.35&a=1.9', m6n: 'm=line&n=12&gap=.8&s=1&cam=0,1.5,6.5&at=0,.9,0&f=46&l=harbour', f15: 'm=line&n=12&gap=.9&s=1&cam=0,1.6,15&at=0,.9,0&f=22',
  back: 'm=line&n=4&gap=.7&s=1&cam=0,1.2,-2.3&at=0,.95,0&f=48', poses: 'm=poses&cam=0,1.3,5.2&at=0,.9,0&f=44', walk: 'm=walk&cam=0,1.1,6&at=0,.9,0&f=44&s=3', riders: 'm=riders&n=4&gap=2.2&cam=0,1.2,5&at=0,.8,0&f=46', rider2: 'm=riders&n=2&gap=2.2&s=4&cam=.6,1.2,2.6&at=0,.9,0&f=48',
  pram: 'm=line&n=3&gap=1.3&s=13&pose=walk&v=1.3&a=2.2&cam=0,1.2,3.4&at=0,.8,0&f=46', lod: 'm=lod&cam=0,1.3,6&at=0,.9,0&f=44&s=2' };
const sets = { all: Object.keys(S), quick: ['face', 'n2a', 'm6'], near: ['face', 'face2', 'n2a', 'n2b', 'back'] }, names = sets[set] || set.split(',');
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: +w, height: +h } });
const seen = new Set(); p.on('console', m => { const t = m.text(); if (!/GL Driver|404/.test(t)) { const e = t.match(/ERROR: .*/)?.[0] || t.slice(0, 400); if (!seen.has(e) && seen.size < 8) { seen.add(e); console.log(e); } } }); p.on('pageerror', e => console.log('ERR', e.stack.slice(0, 900)));
await p.goto(`http://localhost:${port}/test/people.html?q=${process.env.Q || 'mid'}&` + S[names[0]], { waitUntil: 'load' }); await p.waitForFunction('window.ready', null, { timeout: 270000 });
for (const k of names) { const q = S[k] || k; const r = await p.evaluate(s => { window.go(s); const n = window.draw(); return [document.querySelector('canvas').toDataURL('image/jpeg', .92), n]; }, q); fs.writeFileSync(`shots/people/${tag}-${k.replace(/\W/g, '').slice(0, 14)}.jpg`, Buffer.from(r[0].split(',')[1], 'base64')); console.log(k, r[1]); }
await b.close();
