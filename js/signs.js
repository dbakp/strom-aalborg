// Street name signs: the real names of Aalborg on white plates at the corners. One atlas, one draw for the plates near the player.
import * as THREE from '../lib/three.module.min.js';
import { U, hook } from './gfx.js';
const PH = .46, ROW = 46, FONT = 34, PAD = 13, AW = 2048, SLOT = 512, MAX = 192, FAR = 150, H0 = 2.62, GROW = 1.9; // GROW: plates far away are drawn bigger, so that the name can be read from a car that still has time to turn
// how wide the plate of a name is, in metres
export const plateW = (() => { let g = null; return n => { g ??= Object.assign(document.createElement('canvas').getContext('2d'), { font: `680 ${FONT}px Archivo, "Helvetica Neue", Arial, sans-serif` }); return (Math.ceil(g.measureText(n).width) + PAD * 2) / ROW * PH; }; })();
// the names that hang near the player, on one grey picture with a place for each: a name that comes near is written where the one stood that has been away longest
class Atlas {
  constructor(K) { // K: a phone gets the sheet at half size
    this.K = K; this.cols = AW / SLOT; this.n = this.cols * 44; const W = AW * K, H = 2048 * K, u = new Uint8Array(W * H), t = this.t = new THREE.DataTexture(u, W, H, THREE.RedFormat); t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; t.onUpdate = () => { t.onUpdate = null; t.image = { data: null, width: W, height: H }; t.source.data = t.image; };
    this.at = new Map(); this.use = new Array(this.n).fill(null); this.age = new Float64Array(this.n); this.tick = this.wrote = 0; const c = this.c = document.createElement('canvas'); c.width = SLOT * K; c.height = ROW * K; this.g = c.getContext('2d', { willReadFrequently: true }); this.buf = new Uint8Array(SLOT * K * ROW * K); this.src = new THREE.DataTexture(this.buf, SLOT * K, ROW * K, THREE.RedFormat); this.pos = new THREE.Vector2();
  }
  // where a name stands [u, v, du, dv], written there if it is new and r (the renderer) may do it now; null: not yet
  slot(n, w, r) { let i = this.at.get(n); if (i === undefined) { if (!r) return null; let old = 1e18; for (let k = 0; k < this.n; k++) if (this.age[k] < old) { old = this.age[k]; i = k; } if (this.use[i] !== null) this.at.delete(this.use[i]); this.use[i] = n; this.at.set(n, i); this.write(i, n, w, r); } this.age[i] = ++this.tick; const px = Math.min(SLOT - 4, w / PH * ROW); return [(i % this.cols) * SLOT / AW, (i / this.cols | 0) * ROW / 2048, px / AW, ROW / 2048]; }
  write(i, n, w, r) { this.wrote++; const K = this.K, g = this.g, px = Math.min(SLOT - 4, w / PH * ROW), full = w / PH * ROW; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, this.c.width, this.c.height); g.setTransform(K * px / full, 0, 0, K, 0, 0); g.font = `680 ${FONT}px Archivo, "Helvetica Neue", Arial, sans-serif`; g.fillStyle = '#fff'; g.textBaseline = 'alphabetic'; g.textAlign = 'center'; g.fillText(n, full / 2, ROW * .5 + FONT * .36);
    const d = g.getImageData(0, 0, this.c.width, this.c.height).data, u = this.buf; for (let k = 0; k < u.length; k++) u[k] = d[k * 4]; this.pos.set((i % this.cols) * SLOT * K, (i / this.cols | 0) * ROW * K); this.src.needsUpdate = true; r.copyTextureToTexture(this.src, this.t, null, this.pos); }
}
// a post (part 0) and a plate that hangs from it like a flag (part 1 the faces with the name, part 2 its rim)
function shape() {
  const P = [], N = [], T = [], K = [], I = [], quad = (a, b, c, d, n, k, uv) => { const o = P.length / 3; P.push(...a, ...b, ...c, ...d); for (let i = 0; i < 4; i++) { N.push(...n); K.push(k); } T.push(...(uv || [0, 0, 0, 0, 0, 0, 0, 0])); I.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  const r = .038; for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, b = a + Math.PI / 2, m = a + Math.PI / 4; quad([Math.sin(a) * r, 0, Math.cos(a) * r], [Math.sin(b) * r, 0, Math.cos(b) * r], [Math.sin(b) * r, 1, Math.cos(b) * r], [Math.sin(a) * r, 1, Math.cos(a) * r], [Math.sin(m), 0, Math.cos(m)], 0); }
  const t = .014; quad([0, 0, t], [1, 0, t], [1, 1, t], [0, 1, t], [0, 0, 1], 1, [0, 0, 1, 0, 1, 1, 0, 1]); quad([1, 0, -t], [0, 0, -t], [0, 1, -t], [1, 1, -t], [0, 0, -1], 1, [0, 0, 1, 0, 1, 1, 0, 1]);
  quad([0, 1, t], [1, 1, t], [1, 1, -t], [0, 1, -t], [0, 1, 0], 2); quad([0, 0, -t], [1, 0, -t], [1, 0, t], [0, 0, t], [0, -1, 0], 2); quad([1, 0, t], [1, 0, -t], [1, 1, -t], [1, 1, t], [1, 0, 0], 2);
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setAttribute('part', new THREE.Float32BufferAttribute(K, 1)); g.setIndex(I); return g;
}
// metres from a spot to the edge of the nearest carriageway (below zero: on it). A pedestrian street is pavement, but for its middle
export function kerb(S, x, z) { let best = 99; const cx = Math.floor(x / S.G), cz = Math.floor(z / S.G); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const L = S.g.get((cx + a + 2048) * 4096 + cz + b + 2048); if (!L) continue; for (let q = 0; q < L.length; q += 2) { const e = S.e[L[q]], j = L[q + 1], x0 = e.p[j * 2 - 2], z0 = e.p[j * 2 - 1], dx = e.p[j * 2] - x0, dz = e.p[j * 2 + 1] - z0, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / l2)), d = Math.hypot(x - x0 - dx * t, z - z0 - dz * t) - (e.k === 4 ? Math.max(0, e.w / 2 - 1.2) : e.w / 2); if (d < best) best = d; } } return best; }
// where the plates go. S: Streets (js/streets.js). o: { solid(x,z) metres to a wall, ground(x,z), road(x,z) true on a race route, things(x,z) metres to the nearest parked car, tree, post or fence }. W(name): how wide its plate is.
// Worked out once for the whole town by data/signs_pre.mjs
export function placeSigns(S, o, W) {
  const names = S.names, id = new Map(names.map((n, i) => [n, i])), solid = o.solid || (() => 9), road = o.road || (() => false), L = [], seen = new Map(), q = {}, key = (x, z, c) => (Math.floor(x / c) + 2048) * 4096 + Math.floor(z / c) + 2048;
  const things = o.things || (() => 2), free = (x, z) => solid(x, z) >= .7 && kerb(S, x, z) >= .45 && !road(x, z) && !road(x + .6, z) && !road(x - .6, z) && !road(x, z + .6) && !road(x, z - .6) && things(x, z) >= .55;
  // which way a plate may point from its post without running into a wall: along the street away from the corner, else the other way. 0: neither
  const room = (x, z, hx, hz, len) => { for (const sg of [1, -1]) { let ok = true; for (let t = .34; t <= 1.01 && ok; t += .33) if (solid(x + hx * sg * len * t, z + hz * sg * len * t) < .3) ok = false; if (ok) return sg; } return 0; };
  // the way the street of that name runs where it passes the post: a plate hangs parallel to that
  const byNm = new Map(); for (const e of S.e) if (e.nm && e.k < 5) { let a = byNm.get(e.nm); if (!a) byNm.set(e.nm, a = []); a.push(e); } const q1 = {}, q2 = {};
  const along = (nm, x, z, hx, hz) => { let bd = 1e9, be = null, bs = 0; for (const e of byNm.get(nm)) for (let j = 1; j < e.c; j++) { const x0 = e.p[j * 2 - 2], z0 = e.p[j * 2 - 1], dx = e.p[j * 2] - x0, dz = e.p[j * 2 + 1] - z0, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / l2)), d = (x - x0 - dx * t) ** 2 + (z - z0 - dz * t) ** 2; if (d < bd) { bd = d; be = e; bs = e.l[j - 1] + Math.sqrt(l2) * t; q1.sx = dx / Math.sqrt(l2); q1.sz = dz / Math.sqrt(l2); } } S.at(be, bs - 4, q1); S.at(be, bs + 4, q2); let ax = q2.x - q1.x, az = q2.z - q1.z; const l = Math.hypot(ax, az); if (l < 7) { ax = q1.sx; az = q1.sz; } else { ax /= l; az /= l; } const sg = ax * hx + az * hz < 0 ? -1 : 1; return [ax * sg, az * sg]; };
  const PG = new Map(), crowded = (x, z) => { const kx = Math.floor(x / 18), kz = Math.floor(z / 18); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const L = PG.get((kx + a + 2048) * 4096 + kz + b + 2048); if (L) for (let i = 0; i < L.length; i += 2) if ((L[i] - x) ** 2 + (L[i + 1] - z) ** 2 < 324) return true; } return false; };
  for (let n = 0; n < S.out.length; n++) {
    const out = S.out[n]; if (out.length < 2) continue; const arm = []; for (const [e, d] of out) { S.at(e, d > 0 ? Math.min(7, e.L) : Math.max(0, e.L - 7), q); arm.push({ e, hx: q.hx * d, hz: q.hz * d, a: Math.atan2(q.hx * d, -q.hz * d) }); }
    const nm = [...new Set(arm.map(a => a.e.nm).filter(Boolean))]; if (nm.length < 2) continue;
    const [x, z] = S.n[n], tag = nm.slice().sort().join('|'), kk = key(x, z, 26); let dup = false; for (let a = -1; a < 2 && !dup; a++) for (let b = -1; b < 2; b++) if (seen.get(kk + a * 4096 + b)?.has(tag)) { dup = true; break; } if (dup) continue;
    // every corner of the junction: out along the line between two arms until the spot is pavement (not road, not a route, clear of walls, cars and posts)
    arm.sort((a, b) => a.a - b.a); const C = []; for (let i = 0; i < arm.length; i++) { const a = arm[i], b = arm[(i + 1) % arm.length]; let da = b.a - a.a; if (da <= 0) da += Math.PI * 2; if (da > Math.PI * 1.02 || da < .5) continue; const m = a.a + da / 2, sx = Math.sin(m), sz = -Math.cos(m), d0 = Math.min(11, (Math.max(a.e.w, b.e.w) / 2 + .9) / Math.max(.34, Math.sin(da / 2))); let px = 0, pz = 0, t = -1;
      for (let u = 0; u <= 7; u += .5) { const X = x + sx * (d0 + u), Z = z + sz * (d0 + u); if (solid(X, Z) < -.5) break; if (free(X, Z)) { px = X; pz = Z; t = u; break; } } if (t < 0) continue;
      const two = []; for (const r of [a, b, ...arm]) if (r.e.nm && !two.some(w => w.e.nm === r.e.nm)) two.push(r); two.length = Math.min(2, two.length); if (crowded(px, pz)) continue; const way = two.map(r => along(r.e.nm, px, pz, r.hx, r.hz)), dir = two.map((r, i) => room(px, pz, way[i][0], way[i][1], W(r.e.nm) * GROW + .05)); if (dir.includes(0)) continue;
      C.push({ sc: (a.e.nm !== b.e.nm && a.e.nm && b.e.nm ? 0 : 6) + t * .5 + d0 * .2 + (a.e.k + b.e.k) * .2 + (dir[0] < 0 ? 1 : 0) + (dir[1] < 0 ? 1 : 0), px, pz, m, two, dir, way }); }
    if (!C.length) continue; C.sort((a, b) => a.sc - b.sc); let s = seen.get(kk); if (!s) seen.set(kk, s = new Set()); s.add(tag);
    // a second post across a big junction, so that whoever comes the other way reads it too
    const P = [C[0]]; if (arm.length > 2 && arm.filter(a => a.e.k < 3).length > 2) { const c = C.find(c => Math.abs(Math.atan2(Math.sin(c.m - C[0].m), Math.cos(c.m - C[0].m))) > 2.2 && c.sc < 7 && Math.hypot(c.px - C[0].px, c.pz - C[0].pz) > 15); if (c) P.push(c); }
    for (const c of P) { const k = (Math.floor(c.px / 18) + 2048) * 4096 + Math.floor(c.pz / 18) + 2048; let g = PG.get(k); if (!g) PG.set(k, g = []); g.push(c.px, c.pz); } for (const c of P) c.two.forEach((r, i) => { const sg = c.dir[i], w = c.way[i], it = { x: c.px, z: c.pz, y: null, a: Math.atan2(-w[1] * sg, w[0] * sg), h: H0 + i * (PH + .05), post: i ? 0 : H0 + c.two.length * (PH + .05) + .06 , d: 0, nm: r.e.nm, id: id.get(r.e.nm) }; L.push(it); });
  }
  return L;
}
export class Signs {
  // list: every plate { x, z, a, h, post, nm, R: [0, 0, 0, 0, width] }; o.r: the renderer
  constructor(scene, list, o = {}) {
    this.o = o; const A = this.at = new Atlas(o.lean ? .5 : 1), G = this.grid = new Map(); this.list = list; for (const s of list) { s.y = null; const k = (Math.floor(s.x / 64) + 2048) * 4096 + Math.floor(s.z / 64) + 2048; let g = G.get(k); if (!g) G.set(k, g = []); g.push(s); }
    const g = this.g = shape(); this.A = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.B = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.C = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3); for (const a of [this.A, this.B, this.C]) a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('ia', this.A); g.setAttribute('ib', this.B); g.setAttribute('ic', this.C); g.instanceCount = 0;
    const m = this.mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .62, metalness: 0 }); m.onBeforeCompile = sh => {
      sh.uniforms.uAtlas = { value: A.t }; // uNight is declared by the game's own patch (gfx.js hook)
      sh.vertexShader = 'attribute vec4 ia, ib; attribute vec3 ic; attribute float part; varying vec2 vT, vL; varying float vK, vW;\n' + sh.vertexShader.replace('#include <beginnormal_vertex>', 'float sc = cos(ia.w), ss = sin(ia.w); vec3 objectNormal = vec3(sc * normal.x + ss * normal.z, normal.y, -ss * normal.x + sc * normal.z);')
        .replace('#include <begin_vertex>', `vec3 tp = position; float grow = clamp(distance(cameraPosition.xz, ia.xz) / 12.5, 1., ${GROW.toFixed(1)}); if (part > .5) { tp.x = tp.x * ic.x * grow + .05; tp.y = tp.y * ${PH.toFixed(2)} + ic.y; } else tp.y *= ic.z; if (part < .5 && ic.z < .1) tp = vec3(0.); tp.y = 2.5 + (tp.y - 2.5) * (tp.y > 2.5 ? grow : 1.); vec3 transformed = vec3(sc * tp.x + ss * tp.z, tp.y, -ss * tp.x + sc * tp.z) + ia.xyz; vK = part; vW = ic.x; vL = uv; vT = ib.xy + vec2(uv.x, 1. - uv.y) * ib.zw;`);
      sh.fragmentShader = 'uniform sampler2D uAtlas; varying vec2 vT, vL; varying float vK, vW;\n' + sh.fragmentShader.replace('#include <map_fragment>', `float sPl = step(.5, vK), sIn = 0.; if (vK > .5 && vK < 1.5) { float t = texture2D(uAtlas, vT).r, ex = min(vL.x, 1. - vL.x) * vW, ey = min(vL.y, 1. - vL.y) * ${PH.toFixed(2)}, ed = min(ex, ey); sIn = max(smoothstep(.25, .6, t), smoothstep(.034, .028, ed) * smoothstep(.014, .02, ed)); } diffuseColor.rgb = mix(vec3(.30, .32, .33), mix(vec3(.90, .90, .87), vec3(.012), sIn), sPl);`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * sPl * (.05 + .30 * uNight);').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = sPl > .5 ? 0. : .55;');
    }; m.customProgramCacheKey = () => 'gadeskilt'; hook(m);
    const M = this.mesh = new THREE.Mesh(g, m); M.frustumCulled = false; M.castShadow = false; M.receiveShadow = true; M.visible = false; M.name = 'signs'; scene.add(M); this.ax = this.az = 1e9; this.near = [];
  }
  // called every frame; refills the buffers only when the player has moved on
  update(cams, force) {
    const c = cams[0]; if (!c) return; if (!force && !this.more && (c.x - this.ax) ** 2 + (c.z - this.az) ** 2 < 400) return; this.ax = c.x; this.az = c.z; const N = this.near; N.length = 0; const g0 = Math.floor((c.x - FAR) / 64), g1 = Math.floor((c.x + FAR) / 64), h0 = Math.floor((c.z - FAR) / 64), h1 = Math.floor((c.z + FAR) / 64);
    for (let i = g0; i <= g1; i++) for (let j = h0; j <= h1; j++) { const L = this.grid.get((i + 2048) * 4096 + j + 2048); if (L) for (const s of L) { let d = 1e9; for (const k of cams) d = Math.min(d, (s.x - k.x) ** 2 + (s.z - k.z) ** 2); if (d < FAR * FAR) { s.d = d; N.push(s); } } }
    if (N.length > MAX) { N.sort((a, b) => a.d - b.d); N.length = MAX; } const A = this.A.array, B = this.B.array, C = this.C.array, gr = this.o.ground; let n = 0, left = force ? 40 : 2; this.more = false; N.sort((a, b) => a.d - b.d);
    for (let q = 0; q < N.length; q++) { const s = N[q], w0 = this.at.wrote, R = this.at.slot(s.nm, s.R[4], left > 0 ? this.o.r : null); left -= this.at.wrote - w0; if (!R) { this.more = true; continue; } const i = n++; s.R[0] = R[0]; s.R[1] = R[1]; s.R[2] = R[2]; s.R[3] = R[3]; if (s.y === null) s.y = gr ? gr(s.x, s.z) : 0; A[i * 4] = s.x; A[i * 4 + 1] = s.y; A[i * 4 + 2] = s.z; A[i * 4 + 3] = s.a; B[i * 4] = s.R[0]; B[i * 4 + 1] = s.R[1]; B[i * 4 + 2] = s.R[2]; B[i * 4 + 3] = s.R[3]; C[i * 3] = s.R[4]; C[i * 3 + 1] = s.h; C[i * 3 + 2] = s.post; }
    for (const a of [this.A, this.B, this.C]) { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(a.itemSize, n * a.itemSize)); a.needsUpdate = true; } this.g.instanceCount = n; this.mesh.visible = n > 0;
  }
}

// ---- names on the big map (never on the driving HUD) ----
// where each street name may be written: the middle of the street, and again every 550 m on long ones (main roads every 170 m: the map leaves out those that come too close to the same name)
function labels(S) {
  if (S._lab) return S._lab; const by = new Map(), o = {}; for (const e of S.e) { if (!e.nm || e.k > 4 || S.bad?.has(e.i) && !e.br) continue; let a = by.get(e.nm); if (!a) by.set(e.nm, a = []); a.push(e); }
  const L = []; for (const [nm, E] of by) {
    let len = 0, k = 9, cx = 0, cz = 0, xx = 0, zz = 0, xz = 0; for (const e of E) { len += e.L; k = Math.min(k, e.k); S.at(e, e.L / 2, o); cx += o.x * e.L; cz += o.z * e.L; } cx /= len; cz /= len; for (const e of E) { S.at(e, e.L / 2, o); xx += (o.x - cx) ** 2 * e.L; zz += (o.z - cz) ** 2 * e.L; xz += (o.x - cx) * (o.z - cz) * e.L; }
    const th = .5 * Math.atan2(2 * xz, xx - zz), ax = Math.cos(th), az = Math.sin(th), P = E.map(e => { S.at(e, e.L / 2, o); return { e, t: (o.x - cx) * ax + (o.z - cz) * az, x: o.x, z: o.z, hx: o.hx, hz: o.hz }; }).sort((a, b) => a.t - b.t), span = P[P.length - 1].t - P[0].t, n = Math.max(1, Math.round(span / (k < 2 && len > 500 ? 170 : 550)));
    for (let i = 0; i < n; i++) { const t = P[0].t + span * (i + .5) / n; let b = P[0]; for (const p of P) if (Math.abs(p.t - t) - Math.min(p.e.L, 60) * .2 < Math.abs(b.t - t) - Math.min(b.e.L, 60) * .2) b = p; let a = Math.atan2(b.hz, b.hx); if (a > Math.PI / 2) a -= Math.PI; if (a <= -Math.PI / 2) a += Math.PI; L.push({ nm, k, len: len / (E.some(e => e.ow) && k < 2 ? 1.6 : 1), x: b.x, z: b.z, a, i: n > 1 ? (i === (n >> 1) ? 0 : 1) : 0 }); }
  }
  L.sort((a, b) => (a.i ? 1 : 0) - (b.i ? 1 : 0) || a.k - b.k || b.len - a.len); return S._lab = L;
}
// g: 2d context of the map; a point (x,z) lands at ((x-X)*k, (z-Z)*k); u: size of a css pixel times the map's own scale; keep: boxes [x0,y0,x1,y1] to stay off
export function mapNames(g, S, X, Z, k, u, W, H, keep = []) {
  const used = [], same = [], fs = [11.5, 10.5, 9.5, 9, 9.5], pts = []; g.save(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; let last = -1;
  for (const l of labels(S)) {
    const x = (l.x - X) * k, y = (l.z - Z) * k; if (x < -40 || y < -20 || x > W + 40 || y > H + 20) continue; const f = fs[l.k] * u; if (l.k !== last) { g.font = `${l.k < 2 ? 620 : 540} ${f}px Archivo, sans-serif`; last = l.k; }
    const w = g.measureText(l.nm).width; if (w > l.len * k * 1.15 + 6 * u) continue; { let nearSame = false; const m = (l.k < 2 ? 130 : 300) * u + w; for (let j = 0; j < same.length; j += 3) if (same[j] === l.nm && (same[j + 1] - x) ** 2 + (same[j + 2] - y) ** 2 < m * m) { nearSame = true; break; } if (nearSame) continue; } const n = Math.max(2, Math.ceil(w / f)), co = Math.cos(l.a), si = Math.sin(l.a), r = f * .72; let hit = false; pts.length = 0;
    for (let i = 0; i < n && !hit; i++) { const t = (i / (n - 1) - .5) * (w - f * .6), px = x + co * t, py = y + si * t; for (let j = 0; j < used.length; j += 3) if ((used[j] - px) ** 2 + (used[j + 1] - py) ** 2 < (used[j + 2] + r) ** 2) { hit = true; break; } for (const b of keep) if (px > b[0] - r && px < b[2] + r && py > b[1] - r && py < b[3] + r) { hit = true; break; } pts.push(px, py, r); }
    if (hit) continue; same.push(l.nm, x, y); for (const v of pts) used.push(v); g.translate(x, y); g.rotate(l.a); g.lineWidth = 3 * u; g.strokeStyle = '#0b1114e6'; g.strokeText(l.nm, 0, 0); g.fillStyle = l.k < 2 ? '#f3efe6' : l.k === 4 ? '#c9d6d2' : '#d5dbdb'; g.fillText(l.nm, 0, 0); g.rotate(-l.a); g.translate(-x, -y);
  }
  g.restore();
}
// pinch or wheel on the map: zoom between the whole town and street level. R: the Roam object (R.bz is the zoom, R.drawBig() redraws)
export function mapZoom(cv, R) {
  if (cv._z) return; cv._z = 1; const P = new Map(); let d0 = 0, z0 = 1; const set = z => { z = Math.max(1, Math.min(14, z)); if (Math.abs(z - (R.bz || 1)) > .004) { R.bz = z; R.drawBig(); } }, dist = () => { const [a, b] = [...P.values()]; return Math.hypot(a.x - b.x, a.y - b.y) || 1; };
  cv.addEventListener('wheel', e => { e.preventDefault(); set((R.bz || 1) * Math.exp(-e.deltaY * .0016)); }, { passive: false });
  cv.addEventListener('pointerdown', e => { P.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (P.size === 2) { d0 = dist(); z0 = R.bz || 1; } });
  cv.addEventListener('pointermove', e => { const p = P.get(e.pointerId); if (!p) return; p.x = e.clientX; p.y = e.clientY; if (P.size === 2) set(z0 * dist() / d0); });
  for (const n of ['pointerup', 'pointercancel', 'pointerleave']) cv.addEventListener(n, e => P.delete(e.pointerId));
}
