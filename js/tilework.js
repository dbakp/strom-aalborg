// Worker: fetches a piece of the wide town, unpacks it and hands over arrays that go to the chip as they are. Nothing of this runs beside the picture. Written by data/tiles.py and data/wide_pack.py, a PNG only by its shell (data/pngwrap.py)
const unwrap = async url => { // the bytes inside the PNG, row by row
  let r; for (let k = 0; ; k++) { try { r = await fetch(url); if (r.ok) break; if (r.status === 404 || k > 5) throw Error(url + ' ' + r.status); } catch (e) { if (k > 5 || /404/.test(e.message)) throw e; } await new Promise(f => setTimeout(f, 400 << Math.min(k, 4))); }
  const b = new Uint8Array(await r.arrayBuffer()), d = new DataView(b.buffer), z = []; let o = 8; for (; o < b.length;) { const n = d.getUint32(o), t = d.getUint32(o + 4); if (t === 0x49444154) z.push(b.subarray(o + 8, o + 8 + n)); o += 12 + n; if (t === 0x49454e44) break; }
  const out = new Uint8Array(await new Response(new Blob(z).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()), rows = out.length / 4097 | 0; for (let y = 0; y < rows; y++) out.copyWithin(y * 4096, y * 4097 + 1, y * 4097 + 4097); const n = Number(new DataView(out.buffer).getBigUint64(0, true)); return [out.subarray(8, 8 + n), b.length];
};
const parse = b => { const n = new DataView(b.buffer, b.byteOffset).getUint32(0, true), J = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))); let o = 4 + n; const A = {}; for (const a of J.arrays) { A[a.k] = un(b.subarray(o, o + a.n), a); o += a.n; } delete J.arrays; return [J, A]; };
// what data/pack.py did to make the numbers small, undone (as in js/city.js)
function un(u, a) {
  const m = a.c; switch (a.t) {
    case 'u8': return u; case 'i8': return new Int8Array(u.slice().buffer);
    case 'i16': { const n = a.n / 2, r = new Int16Array(n); for (let i = 0; i < n; i++) r[i] = u[i] | u[n + i] << 8; if (!a.w) return r; return r; }
    case 'd16': { const n = a.n / 2, r = new Int16Array(n); let s = 0; for (let i = 0; i < n; i++) r[i] = s = s + (u[i] | u[n + i] << 8) << 16 >> 16; return r; }
    case 'd32': { const n = a.n / 4, r = new Int32Array(n); let s = 0; for (let i = 0; i < n; i++) r[i] = s = s + (u[i] | u[n + i] << 8 | u[2 * n + i] << 16 | u[3 * n + i] << 24) | 0; return r; }
    case 'h16': { const n = a.n / 2, r = new Int16Array(n); for (let i = 0; i < n; i++) r[i] = u[i] | u[n + i] << 8; return r; }
    case 'bk': { const r = new Int16Array(m), K = a.K, n = (a.n - m) / 2; let q = m; for (let i = 0; i < m; i++) { const c = u[i]; if (c < K) r[i] = r[i - c - 1]; else { r[i] = (i ? r[i - 1] : 0) + (u[q] | u[q + n] << 8); q++; } } return r; }
    case 'rw': { const w = a.w, f = m + 7 >> 3, n = (a.n - f) / w, r = new Uint8Array(m * 4), l = new Uint32Array(r.buffer); let q = f - 1; for (let i = 0; i < m; i++) if (u[i >> 3] >> (i & 7) & 1) { q++; for (let k = 0; k < w; k++) r[i * 4 + k] = u[q + n * k]; } else l[i] = l[i - 1]; return r; }
    default: { const r = new Uint32Array(m), n = (a.n - m) / 4; let i = 0, q = m; for (const l of a.r) { let hi = 0; for (const e = i + l; i < e; i++) { let d = u[i]; if (d === 255) { d = u[q] | u[q + n] << 8 | u[q + 2 * n] << 16 | u[q + 3 * n] << 24; q++; } const v = r[i] = hi - d; if (v === hi) hi++; } } return r; }
  }
}
// houses, cell by cell, in the layout of buildCity (js/city.js)
function houses(cells, A) {
  let v = 0, o = 0; return cells.map(c => { const n = c.n, pos = new Int16Array(n * 3), uv = new Uint16Array(n * 2), mm = A.M.slice(v * 4, (v + n) * 4), N = new Int8Array(A.N.slice(v * 4, (v + n) * 4).buffer), C = A.C.slice(v * 4, (v + n) * 4), ix = n > 65535 ? new Uint32Array(c.c) : new Uint16Array(c.c); const { px, py, pz, u, v: w, i } = A; for (let k = 0, q = v, a = 0, b = 0; k < n; k++, q++) { pos[a++] = px[q]; pos[a++] = py[q]; pos[a++] = pz[q]; uv[b++] = u[q]; uv[b++] = w[q]; } for (let k = 0, q = o; k < c.c; k++) ix[k] = i[q++]; for (let k = c.f; k < c.c; k++) mm[ix[k] * 4] |= 64; v += n; o += c.c; return { x: c.x, z: c.z, n, c: c.c, f: c.f, b: c.b, pos, uv, mm, N, C, ix }; });
}
function tile(J, A) {
  const T = [], o = { i: J.i, j: J.j, core: J.core, near: J.near, quay: J.quay }; o.cells = J.cells.length ? houses(J.cells, A) : [];
  let v = 0, rn = 0, ci = 0; o.streets = J.streets.map(([x, z, nv, ni, road, nr, nc]) => { // js/road.js make()
    let y0 = 32767, y1 = -32768; for (let k = 0; k < nv; k++) { const y = A.sy[v + k]; if (y < y0) y0 = y; if (y > y1) y1 = y; } const P = new Int16Array(nv * 4), R = new Uint8Array(nv * 4), I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); for (let k = 0, q = 0; k < nv; k++, q += 4) { P[q] = A.spx[v + k]; P[q + 1] = A.sy[v + k] - y0; P[q + 2] = A.spz[v + k]; R[q] = A.st[v + k]; R[q + 1] = A.sa[v + k]; R[q + 3] = 9; }
    let q = 0, kb = -1; for (let k = 0; k < nr; k++) { const n = A.sn[rn++], a = A.si[ci]; if (kb < 0 && A.st[v + a] > 7) kb = q; for (let j = 1; j < n - 1; j++) { I[q++] = a; I[q++] = A.si[ci + j]; I[q++] = A.si[ci + j + 1]; } ci += n; } v += nv; return { x, z, y0: y0 / 100, y1: y1 / 100, ni, road, kb: kb < 0 || kb > road ? road : kb, P, R, I }; });
  { const s = o.solid = new Uint8Array(A.solid), w = 398; for (let j = 0, k = 0; j < w; j++) { let q = 0; for (let i = 0; i < w; i++, k++) { q = q + s[k] & 255; s[k] = q; } } for (let k = w; k < s.length; k++) s[k] = s[k] + s[k - w] & 255; }
  const pic = s => { const n = 264 * 264, r = new Uint8Array(n * 3); for (let c = 0; c < 3; c++) for (let j = 0, k = c * n; j < 264; j++) { let q = 0; for (let i = 0; i < 264; i++, k++) { q = q + s[k] & 255; r[(k - c * n) * 3 + c] = q; } } return r; }; o.ga = pic(A.ga); o.gb = pic(A.gb); for (const k of ['trees', 'lamps', 'park', 'walls', 'bays']) o[k] = A[k]; return o;
}
// the heights of the whole area: metres for the page, half floats for the chip, and where the water is
function base(J, A) { const { w, h } = J.grid, H = A.hy, n = w * h, y = A.y = new Float32Array(n), wet = A.wet = new Uint8Array(n), half = A.half = new Uint16Array(n * 2), F = new Float32Array(1), I = new Int32Array(F.buffer), f16 = v => { if (v < 1e-4) return 0; F[0] = v; const f = I[0]; return ((f & 0x7f800000) - 0x38000000 >> 13 & 0x7c00) | f >> 13 & 0x3ff; };
  for (let j = 0, k = 0; j < h; j++) { let s = 0; for (let i = 0; i < w; i++, k++) { s = s + H[k] << 16 >> 16; H[k] = s; } } for (let k = w; k < n; k++) H[k] = H[k] + H[k - w] << 16 >> 16; for (let k = 0; k < n; k++) { y[k] = H[k] / 50; wet[k] = A.hw[k] > 4 ? 1 : 0; half[k * 2] = f16(y[k]); half[k * 2 + 1] = f16(A.hw[k] / 9); } delete A.hy; delete A.hw; return { J, A }; }
const buffers = (o, L = new Set()) => { for (const k in o) { const v = o[k]; if (ArrayBuffer.isView(v)) L.add(v.buffer); else if (v && typeof v === 'object') buffers(v, L); } return L; };
onmessage = async ({ data: [id, kind, url] }) => {
  try { const t0 = performance.now(), [b, bytes] = await unwrap(url), t1 = performance.now(), [J, A] = parse(b); let o = kind === 'near' ? { cells: houses(J.cells, A) } : kind === 'tile' ? tile(J, A) : base(J, A); if (kind === 'base') for (const k in A) A[k] = A[k].slice(); o.bytes = bytes; o.ms = [t1 - t0, performance.now() - t1]; postMessage([id, o], [...buffers(o)]); } catch (e) { postMessage([id, null, e.message]); }
};
