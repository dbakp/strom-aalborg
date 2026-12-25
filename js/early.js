// The programs of the street, asked for before the street is there. A phone takes a fifth of a second to translate each of some forty programs, and the town takes seconds to come down the line:
// small stand-ins with the real materials and the same corner layout as the real things let the chip start at once. A stand-in that no longer matches the real thing costs a little time and nothing else.
import * as THREE from '../lib/three.module.min.js';
import { cityMat, landMats } from './city.js';
import { roadMats } from './road.js';
import { yardMats } from './yards.js';
import { overheadMat } from './life.js';
const F = Float32Array, U1 = Uint8Array;
function piece(m, layout, o = {}) { // three corners of nothing
  const g = o.inst ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry(); for (const [k, n, A = F, norm = false, each] of layout) g.setAttribute(k, each ? new THREE.InstancedBufferAttribute(new A(n), n, norm) : new THREE.BufferAttribute(new A(n * 3), n, norm)); if (o.inst) g.instanceCount = 1; if (!o.flat) g.setIndex([0, 1, 2]);
  const q = o.many ? new THREE.InstancedMesh(g, m, 1) : new THREE.Mesh(g, m); if (o.many) q.count = 1; q.frustumCulled = false; q.castShadow = !!o.cast; q.receiveShadow = o.recv !== false; q.userData.noBake = true; return q; }
const group = L => { const G = new THREE.Group(); G.name = 'stand-ins'; G.add(...L); return G; };
const P = ['position', 3], N = ['normal', 3], V = ['uv', 2], C = ['color', 3], S = ['aSurf', 4];
// the town's own materials: they need nothing but the textures' names
export function townStandIns(id, T, bm) {
  const L = [], c = { cast: 1 }, put = (...a) => L.push(piece(...a)), land = landMats(T), [road, wall] = roadMats(id, T);
  put(cityMat(T), [['position', 3, Int16Array], ['normal', 4, Int8Array, true], ['aU', 2, Uint16Array], ['aM', 4, U1], ['aC', 4, U1, true]], c); put(land.mat, [P, N]); put(road, [P, N, ['aR', 4], ['aZ', 1]]); put(wall, [P, N, ['aB', 4]], c);
  put(land.wm, [P, N, V], { recv: false }); put(land.qm, [P, N]);
  put(bm, [['position', 3, Int16Array]], { recv: false }); put(bm, [P], { recv: false }); put(bm, [P], { many: 1, recv: false }); // the far shadows
  return group(L); }
// the materials shared with the models along the street: after Props has set them up
export function streetStandIns(T, q, place) {
  const L = [], c = { cast: 1 }, put = (...a) => L.push(piece(...a)), yard = yardMats(T, q);
  put(place.opaque, [P, N, V, C, S], c); put(overheadMat(q), [P, N, C, ['wind', 4]], { recv: false }); put(place.glass, [P, N, V, C, S, ['aSize', 2]], c); put(place.distant, [P, N, V, C, S]);
  put(yard.hedge, [P, N, ['aK', 4, F, false, 1]], { many: 1 }); put(yard.paint, [P, N, ['aA', 4, F, false, 1], ['aB', 4, F, false, 1]], { inst: 1 });
  return group(L); }
