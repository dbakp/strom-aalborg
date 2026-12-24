// What stands along the streets: trees, lamps and their glow, signals, parked cars, corner boards, the gantry and the landmarks.
import * as THREE from '../lib/three.module.min.js';
import { U, hook } from './gfx.js';
const M4 = new THREE.Matrix4(), QT = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), P3 = new THREE.Vector3(), S3 = new THREE.Vector3();
const mat = (x, y, z, r, s) => M4.compose(P3.set(x, y, z), QT.setFromAxisAngle(UP, r), typeof s === 'number' ? S3.set(s, s, s) : S3.set(...s));
class Bunch { // one kind of thing in many places, only the near ones drawn
  constructor(parts, max, scene, shadow = true) { this.max = max; this.m = parts.map(([g, m, o = {}]) => { const i = new THREE.InstancedMesh(g, m, max); i.instanceMatrix.setUsage(THREE.DynamicDrawUsage); i.count = 0; i.frustumCulled = false; i.castShadow = shadow && !o.noShadow; i.receiveShadow = true; scene.add(i); return i; }); this.n = 0; }
  begin() { this.n = 0; } put(m) { if (this.n >= this.max) return false; for (const i of this.m) m.toArray(i.instanceMatrix.array, this.n * 16); this.n++; return true; } end() { for (const i of this.m) { i.count = this.n; i.visible = this.n > 0; i.instanceMatrix.needsUpdate = true; } }
}
const geoOf = g => g.isBufferGeometry ? g : g.geo;
export class Props {
  constructor(J, land, scene, q, place, cars, bridge) {
    this.J = J; this.land = land; this.scene = scene; this.q = q; this.place = place; this.cars = cars; const T = J.things, k = q.trees; this.tracked = new THREE.Group(); scene.add(this.tracked);
    for (const m of place.MATERIALS) hook(m); const O = place.opaque;
    const tk = place.treeKinds(); this.tNear = tk.map(v => v.map(t => new Bunch([[t.near.trunk, place.bark], [t.near.leaves, place.leaf]], Math.ceil(k * .55), scene))); this.tFar = tk.map(v => v.map(t => new Bunch([[t.far, place.leaf]], 900, scene)));
    const rng = i => { const s = Math.sin(i * 127.1 + 3.3) * 43758.5453; return s - Math.floor(s); };
    this.trees = T.trees.map(([x, z, y, h, kd], i) => ({ x, z, y, k: kd, v: rng(i) > .5 ? 1 : 0, m: mat(x, y - .05, z, rng(i + .5) * 6.28, [h / 10 * (.92 + .16 * rng(i + .1)), h / 10, h / 10 * (.92 + .16 * rng(i + .2))]).clone(), d: 0 }));
    const lk = [place.lampStreet(), place.lampOld(), place.lampTall()]; this.lampY = lk.map(l => l.light); this.lb = lk.map(l => new Bunch([[l.geo, O]], 200, scene)); this.lamps = T.lamps.map(([x, z, y, a, kd]) => { const m = mat(x, y, z, a, 1).clone(), l = lk[kd].light, p = new THREE.Vector3(...l).applyMatrix4(m); return { x, z, k: kd, m, p, d: 0 }; });
    this.halos(); const tl = place.trafficLight(); this.sb = new Bunch([[geoOf(tl), O]], 60, scene); this.sig = T.signals.map(([x, z, y, a]) => ({ x, z, m: mat(x, y, z, a, 1).clone() }));
    if (cars) { const lm = hook(cars.lodMaterial()); this.lodMat = lm; this.pb = cars.CAR_IDS.map(id => { const b = new Bunch([[cars.lodGeometry(id), lm]], q.trees > 100 ? 26 : 14, scene); b.m[0].instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(b.max * 3).fill(1), 3); return b; }); const pc = cars.PAINTS.map(p => new THREE.Color(p.hex)); this.park = T.park.map(([x, z, a, id, c]) => ({ x, z, id: id % cars.CAR_IDS.length, c: pc[c % pc.length], m: mat(x, this.land.h(x, z) + .13, z, -a, 1).clone() })); }
    this.cam = []; this.tick = 0;
  }
  halos() { // glow around every street lamp, far ones included
    const n = this.lamps.length, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const a = new Float32Array(n * 4); this.lamps.forEach((l, i) => { a[i * 4] = l.p.x; a[i * 4 + 1] = l.p.y; a[i * 4 + 2] = l.p.z; a[i * 4 + 3] = l.k === 1 ? .7 : 1; }); g.setAttribute('aP', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, uniforms: { uNight: U.uNight, uLamp: U.uLamp }, vertexShader: 'attribute vec4 aP;varying vec2 v;varying float k;uniform float uNight;void main(){v=position.xy;vec4 p=viewMatrix*vec4(aP.xyz,1.);float d=-p.z;float s=(.55+d*.0075)*aP.w;k=smoothstep(1.,4.,d)*exp(-d*.0011)*(1.+d*.004);p.xy+=position.xy*s*1.7;p.z+=.35;gl_Position=uNight<.2||d<1.?vec4(2.,2.,2.,1.):projectionMatrix*p;}', fragmentShader: 'varying vec2 v;varying float k;uniform float uNight;uniform vec3 uLamp;void main(){float r=length(v);float c=exp(-r*r*80.)*9.+exp(-r*r*7.)*.55*(1.-r);if(r>1.)discard;gl_FragColor=vec4((uLamp*.75+.25)*c*k*uNight,0.);}' });
    m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; const o = this.halo = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 20; o.userData.noBake = true; this.scene.add(o);
  }
  landmarks() { if (this.lm) return; this.lm = []; const L = this.place.buildLandmarks({ landmarks: this.J.landmarks, bridge: this.J.bridge, night: 0 }); for (const l of L) for (const m of l.meshes) { m.castShadow = m.receiveShadow = true; for (const x of [].concat(m.material)) hook(x); this.scene.add(m); this.lm.push(m); } }
  setTrack(tr) {
    const g = this.tracked; g.clear(); const pl = this.place, O = pl.opaque; this.tr = tr; const add = (ge, x, y, z, r) => { const m = new THREE.Mesh(ge, O); m.position.set(x, y, z); m.rotation.y = r; m.castShadow = m.receiveShadow = true; g.add(m); return m; };
    const gz = s => { const p = tr.pos(s), i = Math.round(s / 2), w = 2 * Math.max(tr.at(tr.lim[0], s), tr.at(tr.lim[1], s)) + 1.6, G = pl.startGantry(w); add(geoOf(G), p.x, p.y, p.z, -p.h); return p; }; gz(tr.start); if (!tr.loop) gz(tr.finish);
    // boards on the outside of the sharp corners
    const cR = this.cR ??= geoOf(pl.chevron()); if (!this.cL) { const c = this.cL = cR.clone(), p = c.attributes.position, n = c.attributes.normal; p.array = p.array.slice(); n.array = n.array.slice(); for (let i = 0; i < p.count; i++) { p.setX(i, -p.getX(i)); n.setX(i, -n.getX(i)); } const ix = c.index.array.slice(); for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } c.setIndex(new THREE.BufferAttribute(ix, 1)); }
    const at = [[], []]; let last = -99; for (let i = 0; i < tr.n; i++) { const k = tr.k[i]; if (Math.abs(k) < .034 || (i - last) < 4) continue; const sd = k > 0 ? 0 : 1, j = tr.i(i + 2), lim = tr.lim[sd][j]; if ((sd ? tr.r[j] : tr.l[j]) < lim + 1.1) continue; last = i; const p = tr.pos(j * 2, (sd ? 1 : -1) * (lim + .95)); at[k > 0 ? 0 : 1].push(mat(p.x, p.y + .42, p.z, -p.h + (k > 0 ? 1 : -1) * .95, 1).clone()); }
    at.forEach((a, i) => { if (!a.length) return; const m = new THREE.InstancedMesh(i ? this.cL : cR, O, a.length); a.forEach((q, j) => m.setMatrixAt(j, q)); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; g.add(m); });
  }
  night(v) { this.place.uNight.value = v; }
  update(cams, force) { // cams: [{x,z}]
    this.place.uTime.value = U.uTime.value; if (!force && this.tick++ % 10) return; const near = o => { let d = 1e9; for (const c of cams) d = Math.min(d, (o.x - c.x) ** 2 + (o.z - c.z) ** 2); return d; };
    for (const a of [this.tNear, this.tFar]) a.forEach(v => v.forEach(b => b.begin())); const R = this.q.view > 3000 ? 72 : 46, R2 = R * R, F2 = this.q.view > 3000 ? 950 ** 2 : 600 ** 2; for (const t of this.trees) { t.d = near(t); if (t.d < R2 && this.tNear[t.k][t.v].put(t.m)) continue; if (t.d < F2) this.tFar[t.k][t.v].put(t.m); } for (const a of [this.tNear, this.tFar]) a.forEach(v => v.forEach(b => b.end()));
    this.lb.forEach(b => b.begin()); for (const l of this.lamps) if (near(l) < 62000) this.lb[l.k].put(l.m); this.lb.forEach(b => b.end()); this.sb.begin(); for (const l of this.sig) if (near(l) < 60000) this.sb.put(l.m); this.sb.end();
    if (this.pb) { this.pb.forEach(b => b.begin()); const c = this.park, r = this.q.view > 3000 ? 150 : 90; for (const l of c) { if (near(l) < r * r) { const b = this.pb[l.id], n = b.n; if (b.put(l.m)) l.c.toArray(b.m[0].instanceColor.array, n * 3); } } this.pb.forEach(b => { b.end(); b.m[0].instanceColor.needsUpdate = true; }); }
  }
}
