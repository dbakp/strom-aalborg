// Street name signs: the real names of Aalborg on white plates at the corners. One atlas, one draw for the plates near the player.
import * as THREE from '../lib/three.module.min.js';
import { U, hook } from './gfx.js';
const PH = .4, ROW = 46, FONT = 31, PAD = 14, AW = 2048, MAX = 128, FAR = 150;
// all names on one grey picture; returns where each one sits [u, v, du, dv] and how wide its plate is
function atlas(names) {
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }), font = `640 ${FONT}px Archivo, "Helvetica Neue", Arial, sans-serif`; g.font = font; const w = names.map(n => Math.ceil(g.measureText(n).width) + PAD * 2), at = []; let x = 0, y = 0;
  for (let i = 0; i < names.length; i++) { if (x + w[i] > AW) { x = 0; y += ROW; } at.push([x, y]); x += w[i]; } let H = 64; while (H < y + ROW) H *= 2; c.width = AW; c.height = H; g.fillStyle = '#000'; g.fillRect(0, 0, AW, H); g.font = font; g.fillStyle = '#fff'; g.textBaseline = 'alphabetic'; g.textAlign = 'center';
  for (let i = 0; i < names.length; i++) g.fillText(names[i], at[i][0] + w[i] / 2, at[i][1] + ROW * .5 + FONT * .36);
  const d = g.getImageData(0, 0, AW, H).data, u = new Uint8Array(AW * H); for (let i = 0; i < u.length; i++) u[i] = d[i * 4];
  const t = new THREE.DataTexture(u, AW, H, THREE.RedFormat); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return { t, r: names.map((n, i) => [at[i][0] / AW, at[i][1] / H, w[i] / AW, ROW / H, w[i] / ROW * PH]) };
}
// a post (part 0) and a plate that hangs from it like a flag (part 1 the faces with the name, part 2 its rim)
function shape() {
  const P = [], N = [], T = [], K = [], I = [], quad = (a, b, c, d, n, k, uv) => { const o = P.length / 3; P.push(...a, ...b, ...c, ...d); for (let i = 0; i < 4; i++) { N.push(...n); K.push(k); } T.push(...(uv || [0, 0, 0, 0, 0, 0, 0, 0])); I.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  const r = .038; for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, b = a + Math.PI / 2, m = a + Math.PI / 4; quad([Math.sin(a) * r, 0, Math.cos(a) * r], [Math.sin(b) * r, 0, Math.cos(b) * r], [Math.sin(b) * r, 1, Math.cos(b) * r], [Math.sin(a) * r, 1, Math.cos(a) * r], [Math.sin(m), 0, Math.cos(m)], 0); }
  const t = .014; quad([0, 0, t], [1, 0, t], [1, 1, t], [0, 1, t], [0, 0, 1], 1, [0, 0, 1, 0, 1, 1, 0, 1]); quad([1, 0, -t], [0, 0, -t], [0, 1, -t], [1, 1, -t], [0, 0, -1], 1, [0, 0, 1, 0, 1, 1, 0, 1]);
  quad([0, 1, t], [1, 1, t], [1, 1, -t], [0, 1, -t], [0, 1, 0], 2); quad([0, 0, -t], [1, 0, -t], [1, 0, t], [0, 0, t], [0, -1, 0], 2); quad([1, 0, t], [1, 0, -t], [1, 1, -t], [1, 1, t], [1, 0, 0], 2);
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setAttribute('part', new THREE.Float32BufferAttribute(K, 1)); g.setIndex(I); return g;
}
export class Signs {
  // S: Streets (js/streets.js). o: { solid(x,z) metres to a wall, ground(x,z), road(x,z) true on a race route, taps }
  constructor(scene, S, o = {}) {
    this.o = o; const names = S.names, A = atlas(names), id = new Map(names.map((n, i) => [n, i])), solid = o.solid || (() => 9), road = o.road || (() => false), L = this.list = [], G = this.grid = new Map(), seen = new Map(), q = {}, key = (x, z, c) => (Math.floor(x / c) + 2048) * 4096 + Math.floor(z / c) + 2048;
    for (let n = 0; n < S.out.length; n++) {
      const out = S.out[n]; if (out.length < 2) continue; const arm = []; for (const [e, d] of out) { S.at(e, d > 0 ? Math.min(7, e.L) : Math.max(0, e.L - 7), q); arm.push({ e, hx: q.hx * d, hz: q.hz * d, a: Math.atan2(q.hx * d, -q.hz * d) }); }
      const nm = [...new Set(arm.map(a => a.e.nm).filter(Boolean))]; if (nm.length < 2 && !(nm.length === 1 && arm.some(a => !a.e.nm && a.e.k < 3) && arm.some(a => a.e.nm && a.e.k < 3) && arm.length > 2)) continue; if (nm.length < 2) continue;
      const [x, z] = S.n[n], tag = nm.slice().sort().join('|'), kk = key(x, z, 26); let dup = false; for (let a = -1; a < 2 && !dup; a++) for (let b = -1; b < 2; b++) if (seen.get(kk + a * 4096 + b)?.has(tag)) { dup = true; break; } if (dup) continue;
      arm.sort((a, b) => a.a - b.a); let best = null; for (let i = 0; i < arm.length; i++) { const a = arm[i], b = arm[(i + 1) % arm.length]; let da = b.a - a.a; if (da <= 0) da += Math.PI * 2; if (da > Math.PI * 1.02 || da < .5) continue; const m = a.a + da / 2, d = Math.min(11, (Math.max(a.e.w, b.e.w) / 2 + 1.5) / Math.max(.34, Math.sin(da / 2))), px = x + Math.sin(m) * d, pz = z - Math.cos(m) * d, c = solid(px, pz); if (c < .45 || road(px, pz)) continue; let near = false; for (const r of arm) if (r !== a && r !== b) { const t = (px - x) * r.hx + (pz - z) * r.hz; if (t > 0 && Math.abs((px - x) * -r.hz + (pz - z) * r.hx) < r.e.w / 2 + .6) near = true; } if (near) continue; const sc = (a.e.nm !== b.e.nm && a.e.nm && b.e.nm ? 0 : 6) + d * .3 + (c > 6 ? 1 : 0) + (a.e.k + b.e.k) * .2; if (!best || sc < best.sc) best = { sc, px, pz, a, b }; }
      if (!best) continue; let s = seen.get(kk); if (!s) seen.set(kk, s = new Set()); s.add(tag);
      // two plates: the streets of this corner first, each along its own street, away from the post
      const two = []; for (const r of [best.a, best.b, ...arm]) if (r.e.nm && !two.some(t => t.e.nm === r.e.nm)) two.push(r); two.length = Math.min(2, two.length);
      two.forEach((r, i) => { const R = A.r[id.get(r.e.nm)], it = { x: best.px, z: best.pz, y: null, a: Math.atan2(-r.hz, r.hx), h: 2.62 + i * (PH + .05), post: i ? 0 : 2.62 + two.length * (PH + .05) + .06, R, d: 0 }; L.push(it); const k = key(it.x, it.z, 64); let c = G.get(k); if (!c) G.set(k, c = []); c.push(it); });
    }
    const g = this.g = shape(); this.A = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.B = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.C = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3); for (const a of [this.A, this.B, this.C]) a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('ia', this.A); g.setAttribute('ib', this.B); g.setAttribute('ic', this.C); g.instanceCount = 0;
    const m = this.mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .62, metalness: 0 }); m.onBeforeCompile = sh => {
      sh.uniforms.uAtlas = { value: A.t }; // uNight is declared by the game's own patch (gfx.js hook)
      sh.vertexShader = 'attribute vec4 ia, ib; attribute vec3 ic; attribute float part; varying vec2 vT, vL; varying float vK, vW;\n' + sh.vertexShader.replace('#include <beginnormal_vertex>', 'float sc = cos(ia.w), ss = sin(ia.w); vec3 objectNormal = vec3(sc * normal.x + ss * normal.z, normal.y, -ss * normal.x + sc * normal.z);')
        .replace('#include <begin_vertex>', `vec3 tp = position; if (part > .5) { tp.x = tp.x * ic.x + .05; tp.y = tp.y * ${PH.toFixed(2)} + ic.y; } else tp.y *= ic.z; if (part < .5 && ic.z < .1) tp = vec3(0.); vec3 transformed = vec3(sc * tp.x + ss * tp.z, tp.y, -ss * tp.x + sc * tp.z) + ia.xyz; vK = part; vW = ic.x; vL = uv; vT = ib.xy + vec2(uv.x, 1. - uv.y) * ib.zw;`);
      sh.fragmentShader = 'uniform sampler2D uAtlas; varying vec2 vT, vL; varying float vK, vW;\n' + sh.fragmentShader.replace('#include <map_fragment>', `float sPl = step(.5, vK), sIn = 0.; if (vK > .5 && vK < 1.5) { float t = texture2D(uAtlas, vT).r, ex = min(vL.x, 1. - vL.x) * vW, ey = min(vL.y, 1. - vL.y) * ${PH.toFixed(2)}, ed = min(ex, ey); sIn = max(smoothstep(.25, .6, t), smoothstep(.034, .028, ed) * smoothstep(.014, .02, ed)); } diffuseColor.rgb = mix(vec3(.30, .32, .33), mix(vec3(.90, .90, .87), vec3(.012), sIn), sPl);`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * sPl * (.05 + .30 * uNight);').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = sPl > .5 ? 0. : .55;');
    }; m.customProgramCacheKey = () => 'gadeskilt'; hook(m);
    const M = this.mesh = new THREE.Mesh(g, m); M.frustumCulled = false; M.castShadow = false; M.receiveShadow = true; M.visible = false; M.name = 'signs'; scene.add(M); this.ax = this.az = 1e9; this.near = [];
  }
  // called every frame; refills the buffers only when the player has moved on
  update(cams, force) {
    const c = cams[0]; if (!c) return; if (!force && (c.x - this.ax) ** 2 + (c.z - this.az) ** 2 < 400) return; this.ax = c.x; this.az = c.z; const N = this.near; N.length = 0; const g0 = Math.floor((c.x - FAR) / 64), g1 = Math.floor((c.x + FAR) / 64), h0 = Math.floor((c.z - FAR) / 64), h1 = Math.floor((c.z + FAR) / 64);
    for (let i = g0; i <= g1; i++) for (let j = h0; j <= h1; j++) { const L = this.grid.get((i + 2048) * 4096 + j + 2048); if (L) for (const s of L) { let d = 1e9; for (const k of cams) d = Math.min(d, (s.x - k.x) ** 2 + (s.z - k.z) ** 2); if (d < FAR * FAR) { s.d = d; N.push(s); } } }
    if (N.length > MAX) { N.sort((a, b) => a.d - b.d); N.length = MAX; } const A = this.A.array, B = this.B.array, C = this.C.array, gr = this.o.ground;
    for (let i = 0; i < N.length; i++) { const s = N[i]; if (s.y === null) s.y = gr ? gr(s.x, s.z) : 0; A[i * 4] = s.x; A[i * 4 + 1] = s.y; A[i * 4 + 2] = s.z; A[i * 4 + 3] = s.a; B[i * 4] = s.R[0]; B[i * 4 + 1] = s.R[1]; B[i * 4 + 2] = s.R[2]; B[i * 4 + 3] = s.R[3]; C[i * 3] = s.R[4]; C[i * 3 + 1] = s.h; C[i * 3 + 2] = s.post; }
    for (const a of [this.A, this.B, this.C]) { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(a.itemSize, N.length * a.itemSize)); a.needsUpdate = true; } this.g.instanceCount = N.length; this.mesh.visible = N.length > 0;
  }
}

// ---- names on the big map (never on the driving HUD) ----
// where each street name may be written: the middle of the street, and again every 550 m on long ones
function labels(S) {
  if (S._lab) return S._lab; const by = new Map(), o = {}; for (const e of S.e) { if (!e.nm || e.k > 4 || S.bad?.has(e.i)) continue; let a = by.get(e.nm); if (!a) by.set(e.nm, a = []); a.push(e); }
  const L = []; for (const [nm, E] of by) {
    let len = 0, k = 9, cx = 0, cz = 0, xx = 0, zz = 0, xz = 0; for (const e of E) { len += e.L; k = Math.min(k, e.k); S.at(e, e.L / 2, o); cx += o.x * e.L; cz += o.z * e.L; } cx /= len; cz /= len; for (const e of E) { S.at(e, e.L / 2, o); xx += (o.x - cx) ** 2 * e.L; zz += (o.z - cz) ** 2 * e.L; xz += (o.x - cx) * (o.z - cz) * e.L; }
    const th = .5 * Math.atan2(2 * xz, xx - zz), ax = Math.cos(th), az = Math.sin(th), P = E.map(e => { S.at(e, e.L / 2, o); return { e, t: (o.x - cx) * ax + (o.z - cz) * az, x: o.x, z: o.z, hx: o.hx, hz: o.hz }; }).sort((a, b) => a.t - b.t), span = P[P.length - 1].t - P[0].t, n = Math.max(1, Math.round(span / 550));
    for (let i = 0; i < n; i++) { const t = P[0].t + span * (i + .5) / n; let b = P[0]; for (const p of P) if (Math.abs(p.t - t) - Math.min(p.e.L, 60) * .2 < Math.abs(b.t - t) - Math.min(b.e.L, 60) * .2) b = p; let a = Math.atan2(b.hz, b.hx); if (a > Math.PI / 2) a -= Math.PI; if (a <= -Math.PI / 2) a += Math.PI; L.push({ nm, k, len: len / (E.some(e => e.ow) && k < 2 ? 1.6 : 1), x: b.x, z: b.z, a, i }); }
  }
  L.sort((a, b) => (a.i ? 1 : 0) - (b.i ? 1 : 0) || a.k - b.k || b.len - a.len); return S._lab = L;
}
// g: 2d context of the map; a point (x,z) lands at ((x-X)*k, (z-Z)*k); u: size of a css pixel times the map's own scale; keep: boxes [x0,y0,x1,y1] to stay off
export function mapNames(g, S, X, Z, k, u, W, H, keep = []) {
  const used = [], fs = [11.5, 10.5, 9.5, 9, 9.5], pts = []; g.save(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; let last = -1;
  for (const l of labels(S)) {
    const x = (l.x - X) * k, y = (l.z - Z) * k; if (x < -40 || y < -20 || x > W + 40 || y > H + 20) continue; const f = fs[l.k] * u; if (l.k !== last) { g.font = `${l.k < 2 ? 620 : 540} ${f}px Archivo, sans-serif`; last = l.k; }
    const w = g.measureText(l.nm).width; if (w > l.len * k * 1.15 + 6 * u) continue; const n = Math.max(2, Math.ceil(w / f)), co = Math.cos(l.a), si = Math.sin(l.a), r = f * .72; let hit = false; pts.length = 0;
    for (let i = 0; i < n && !hit; i++) { const t = (i / (n - 1) - .5) * (w - f * .6), px = x + co * t, py = y + si * t; for (let j = 0; j < used.length; j += 3) if ((used[j] - px) ** 2 + (used[j + 1] - py) ** 2 < (used[j + 2] + r) ** 2) { hit = true; break; } for (const b of keep) if (px > b[0] - r && px < b[2] + r && py > b[1] - r && py < b[3] + r) { hit = true; break; } pts.push(px, py, r); }
    if (hit) continue; for (const v of pts) used.push(v); g.translate(x, y); g.rotate(l.a); g.lineWidth = 3 * u; g.strokeStyle = '#0b1114e6'; g.strokeText(l.nm, 0, 0); g.fillStyle = l.k < 2 ? '#f3efe6' : l.k === 4 ? '#c9d6d2' : '#d5dbdb'; g.fillText(l.nm, 0, 0); g.rotate(-l.a); g.translate(-x, -y);
  }
  g.restore();
}
// pinch or wheel on the map: zoom between the whole town and street level. R: the Roam object (R.bz is the zoom, R.drawBig() redraws)
export function mapZoom(cv, R) {
  if (cv._z) return; cv._z = 1; const P = new Map(); let d0 = 0, z0 = 1; const set = z => { z = Math.max(1, Math.min(6, z)); if (Math.abs(z - (R.bz || 1)) > .004) { R.bz = z; R.drawBig(); } }, dist = () => { const [a, b] = [...P.values()]; return Math.hypot(a.x - b.x, a.y - b.y) || 1; };
  cv.addEventListener('wheel', e => { e.preventDefault(); set((R.bz || 1) * Math.exp(-e.deltaY * .0016)); }, { passive: false });
  cv.addEventListener('pointerdown', e => { P.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (P.size === 2) { d0 = dist(); z0 = R.bz || 1; } });
  cv.addEventListener('pointermove', e => { const p = P.get(e.pointerId); if (!p) return; p.x = e.clientX; p.y = e.clientY; if (P.size === 2) set(z0 * dist() / d0); });
  for (const n of ['pointerup', 'pointercancel', 'pointerleave']) cv.addEventListener(n, e => P.delete(e.pointerId));
}
