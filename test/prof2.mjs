// node test/prof2.mjs [ids] [lods] : generation time and triangle counts outside the browser (no canvas: textures are blank)
import * as cars from '../js/cars.js';
const ids = (process.argv[2] || 'lyn,klit,fjord,rav,storm').split(','), lods = (process.argv[3] || '0,1,show').split(',').map(x => x === 'show' ? x : +x);
for (const id of ids) for (const lod of lods) { const t = performance.now(), c = cars.createCar(id, { lod, rich: lod === 1 }); const dt = performance.now() - t; let k = 0, m = 0; c.root.traverse(x => { if (x.isMesh && x.name !== 'pool' && x.name !== 'contact' && x.visible) { m++; k += x.geometry.index.count / 3 * (x.isInstancedMesh ? x.count : 1); } }); console.log(id, lod, Math.round(dt) + ' ms', k + ' tris', m + ' meshes'); }
