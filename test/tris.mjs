// node test/tris.mjs : triangles per lod and build time for every car
import { createRequire } from 'module'; const { chromium } = createRequire('/opt/npm-tools/node_modules/')('playwright');
const b = await chromium.launch(), p = await b.newPage(); p.on('pageerror', e => console.log('ERR', e.stack.slice(0, 600)));
await p.goto(`http://localhost:${process.env.PORT || 8127}/test/audio.html`).catch(() => { });
console.log(await p.evaluate(async () => { const C = await import('/js/cars.js'); let o = ''; const cnt = c => { let t = 0; c.root.traverse(m => { if (m.isMesh && m.visible && !['contact', 'pool'].includes(m.name)) t += m.geometry.index.count / 3 * (m.isInstancedMesh ? m.count : 1); }); return t; }; C.createCar('lyn', { lod: 2 }); for (const id of C.CAR_IDS) { o += id; for (const lod of ['show', 0, 1, 2]) { const t = performance.now(), c = C.createCar(id, { lod }); o += `  ${lod}: ${cnt(c)} (${(performance.now() - t) | 0} ms)`; } o += '\n'; } return o; })); await b.close();
