// node test/prof3.mjs [ids] [lods] : generation cost as CPU time (the box is shared, wall time lies), and triangle counts
import * as cars from '../js/cars.js';
const ids = (process.argv[2] || 'lyn,klit,fjord,rav,storm').split(','), lods = (process.argv[3] || '0,1,show').split(',').map(x => x === 'show' ? x : +x);
cars.createCar('lyn', { lod: 1 }); // warm the compiler
for (const id of ids) for (const lod of lods) { const t = process.cpuUsage(), c = cars.createCar(id, { lod, rich: lod === 1 }); const u = process.cpuUsage(t); let k = 0, m = 0; c.root.traverse(x => { if (x.isMesh && x.name !== 'pool' && x.name !== 'contact' && x.visible) { m++; k += x.geometry.index.count / 3 * (x.isInstancedMesh ? x.count : 1); } }); console.log(id, lod, Math.round((u.user + u.system) / 1000) + ' ms cpu', k + ' tris', m + ' meshes'); }
