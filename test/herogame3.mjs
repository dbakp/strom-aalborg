// the hero cars inside the real game at phone size: garage, tune view, free drive chase camera by day and at night, photo mode, a race start.
// node test/herogame.mjs NAME [ids] ; writes shots/cars3/r7/NAME-*.jpg ; env PORT, Q (default mid)
import { createRequire } from 'module'; import fs from 'fs'; const { chromium } = createRequire('/opt/npm-tools/node_modules/')('playwright'); const [name = 'game', ids = 'lyn'] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 844, height: 390 } }); let errs = 0; p.on('pageerror', e => { errs++; console.log('ERR', e.stack.slice(0, 700)); }); p.on('console', m => { if (m.type() === 'error' || /THREE|shader/i.test(m.text()) && !/GL Driver|KHR_par/.test(m.text())) { errs++; console.log(m.type(), m.text().slice(0, 1500)); } });
await p.goto(`http://localhost:${process.env.PORT || 8152}/index.html?still&lang=en&q=${process.env.Q || 'mid'}`); await p.waitForFunction('window.__ready', null, { timeout: 280000 }); fs.mkdirSync('shots/cars3/r7', { recursive: true });
const shot = n => p.screenshot({ path: `shots/cars3/r7/${name}-${n}.jpg`, type: 'jpeg', quality: 90 }), fr = n => p.evaluate(n => { for (let i = 0; i < n; i++) STROM.frame(1 / 60); }, n);
await p.evaluate(() => { document.getElementById('who').hidden = true; document.getElementById('menu').inert = false; });
let col = 0; for (const id of ids.split(',')) { await p.evaluate(([id, c]) => STROM.sel(id, c), [id, col++ % 8]); await fr(3); await shot(id + '-garage'); }
// the tune view (the close-up car)
if (!process.env.NOTUNE) { await p.evaluate(() => document.getElementById('tuneBtn').click()); await p.waitForTimeout(1500); for (let i = 0; i < 8; i++) { await fr(20); await p.waitForTimeout(300); } await shot('tune'); console.log('tune lod', await p.evaluate(() => STROM.views[0].lod));
await p.keyboard.press('Escape'); await p.waitForTimeout(1200); await fr(5); }
// free drive: chase camera by day and at night, photo mode
for (const [li, n] of process.env.NIGHT ? [[0, 'night']] : process.env.NOROAM ? [] : [[5, 'day'], [0, 'night']]) { await p.evaluate(li => { STROM.S.rl = li; if (STROM.state !== 'roam') STROM.free(); else return STROM.roam.light(li); }, li); await p.waitForFunction("STROM.state==='roam'", null, { timeout: 280000 }); await p.waitForTimeout(3000); await fr(30); await p.addStyleTag({ content: '#veil{display:none!important}' }); await shot('chase-' + n); console.log('chase', n, await p.evaluate(() => [STROM.roam.view.lod, STROM.g.r.info.render.calls, STROM.g.r.info.render.triangles].join(' '))); }
console.log('errors', errs); await b.close();
