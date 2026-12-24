// Cameras, cars on their wheels, headlights, and what each player sees.
import * as THREE from '../lib/three.module.min.js';
import { U, hook, CONES } from './gfx.js';
import { wrapA } from './track.js';
const ease = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt)), V = new THREE.Vector3(), E = new THREE.Euler(0, 0, 0, 'YXZ');
export class CarView {
  constructor(cars, id, color, lod, scene, live, seed = 0) { this.id = id; this.lod = lod; const n0 = cars.MATERIALS.length, m = this.m = cars.createCar(id, { color, lod, seed: id.length + seed * 17 }); m.root.rotation.order = 'YXZ'; m.root.traverse(o => { if (!o.isMesh) return; if (o.name === 'contact') { o.visible = false; o.userData.off = 1; } o.frustumCulled = false; for (const x of [].concat(o.material)) { if (x.isMeshBasicMaterial) x.fog = false; if (live && x.isMeshPhysicalMaterial) x.defines = { ...(x.defines || {}), LIVECUBE: '' }; hook(x, true); } o.userData.noBake = true; }); scene.add(m.root); this.dims = m.dims; this.sm = 0; this.st = {}; }
  sync(c, tr, dt, night) { const r = this.m.root; r.position.set(c.x, c.y + .02, c.z); const sl = tr ? tr.slope(c.s) : 0; this.sm = ease(this.sm, sl, 8, dt); const rel = c.hd - (c.hr ?? c.hd); r.rotation.set(Math.atan(this.sm) * Math.cos(rel), -c.hd, Math.atan(this.sm) * Math.sin(rel)); const s = this.st; const cs = c.D ? -c.phi * .9 + c.st * .12 : c.st * .34 / (1 + c.v * .035); s.steer = -Math.max(-.6, Math.min(.6, cs)); s.spin = c.spin % 6283.18; s.brake = c.brake; s.boost = ease(s.boost || 0, c.boost, 10, dt); s.roll = c.roll; s.pitch = c.pitch; s.heave = c.heave; s.night = night; this.m.update(s); }
  dispose(scene) { scene.remove(this.m.root); this.m.dispose?.(); }
}
export function cones(list, cams, night) { // the nearest cars get real light
  const P = U.uConeP.value, D = U.uConeD.value, B = U.uBlob.value; list.forEach(c => { let d = 1e9; for (const k of cams) d = Math.min(d, (c.x - k.x) ** 2 + (c.z - k.z) ** 2); c.cd = d; }); const s = list.slice().sort((a, b) => a.cd - b.cd); for (let i = 0; i < CONES; i++) { const c = s[i]; if (!c || night < .05) { P[i].w = 0; continue; } const fx = Math.sin(c.hd), fz = -Math.cos(c.hd), l = c.len || 2.2; P[i].set(c.x + fx * l * .9, c.y + .72, c.z + fz * l * .9, 1.35 * (.35 + .65 * night)); D[i].set(fx, -.045, fz, l * 1.95 * (c.brake ? 1 : 1.02)); } for (let i = 0; i < 8; i++) { const c = s[i]; if (c) B[i].set(c.x, c.z, c.y, c.hd); else B[i].set(0, -999, 0, 0); }
}
export class Cam {
  constructor() { this.c = new THREE.PerspectiveCamera(60, 1, .3, 4600); this.reset(); this.sh = 0; }
  reset(c) { this.yaw = c ? c.hd : 0; this.fov = 60; this.dist = 6; this.has = false; this.lean = 0; this.t = 0; }
  chase(c, tr, dt, asp, race) {
    if (!this.has) { this.yaw = c.a; this.has = true; this.px = c.x; this.pz = c.z; this.py = c.y; } const port = asp < .9, sp = Math.min(1, c.v / 60), want = c.a + c.phi * .30 + Math.max(-.16, Math.min(.16, tr.at(tr.k, c.s + 10 + c.v * .5) * 3.2)); this.yaw += wrapA(want - this.yaw) * (1 - Math.exp(-dt * (c.D ? 5.0 : 7.0))); this.lean = ease(this.lean, -c.roll * .32, 4, dt);
    this.dist = ease(this.dist, (port ? 6.9 : 5.7) + sp * .7 + (c.boost ? .75 : 0) - (c.brake ? .5 : 0), 3.5, dt); this.fov = ease(this.fov, (port ? 74 : asp < 1.2 ? 68 : 58) + sp * 13 + (c.boost ? 7 : 0), 4, dt); this.py = ease(this.py, c.y, 14, dt); let h = (port ? 2.35 : 1.95) + sp * .08, d = this.dist, yaw = this.yaw;
    if (race && race.t < -.1) { const u = Math.max(0, Math.min(1, (race.t + 3.9) / 3.1)), e = 1 - (1 - u) ** 3; yaw = c.hd + (1 - e) * 2.75; d *= 1 - .22 * Math.sin(u * 3.14); h = h * (.42 + .58 * e); }
    let x = c.x - Math.sin(yaw) * d, z = c.z + Math.cos(yaw) * d; const n = tr.near(x, z, c.s, this.q ??= {}, 16), L = tr.at(n.d > 0 ? tr.r : tr.l, n.s) - .55, lim = tr.at(tr.lim[n.d > 0 ? 1 : 0], n.s) + 1.2; const mx = Math.max(1.5, Math.min(L, lim)); if (Math.abs(n.d) > mx) { const p = tr.pos(n.s, Math.sign(n.d) * mx, this.q3 ??= {}); x = p.x; z = p.z; } const gy = Math.max(this.py, n.y - .1); this.sh = ease(this.sh, 0, 7, dt); this.t += dt; const S = this.sh + (c.surf ? .010 : .003) * sp + (c.boost ? .010 : 0), jx = Math.sin(this.t * 61) * S, jy = Math.sin(this.t * 73 + 1) * S;
    const k = this.c; k.position.set(x + jx, gy + h + jy, z); const ah = port ? 5 : 6.5, tx = c.x + Math.sin(yaw) * ah, tz = c.z - Math.cos(yaw) * ah, ty = this.py + (port ? .7 : .95) + tr.slope(c.s) * ah * .6; k.up.set(Math.cos(yaw) * Math.sin(this.lean), Math.cos(this.lean), Math.sin(yaw) * Math.sin(this.lean)); k.lookAt(tx, ty, tz); this.set(asp, this.fov); return k;
  }
  orbit(c, a, d, h, asp, fov, shift = 0, up = .62) { const k = this.c; k.up.set(0, 1, 0); const y = c.hd + a; k.position.set(c.x + Math.sin(y) * d, c.y + h, c.z - Math.cos(y) * d); k.lookAt(c.x, c.y + up, c.z); this.set(asp, fov); if (shift) { const w = 1000, H = w / asp; k.setViewOffset(w, H, shift[0] * w, shift[1] * H, w, H); } else k.clearViewOffset(); k.updateProjectionMatrix(); this.has = false; return k; }
  set(asp, fov) { const k = this.c; k.clearViewOffset(); k.aspect = asp; k.fov = fov; k.updateProjectionMatrix(); k.updateMatrixWorld(); }
}
// what the paint reflects: the street around the car, one side per frame
export class LiveCube {
  constructor(size) { this.rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.cc = new THREE.CubeCamera(.6, 420, this.rt); this.cc.coordinateSystem = THREE.WebGLCoordinateSystem; this.cc.updateCoordinateSystem(); this.f = 0; U.uCube.value = this.rt.texture; this.rt.texture.generateMipmaps = false; }
  draw(r, scene, x, y, z, hide, all) { const vis = hide.map(o => o.visible); hide.forEach(o => o.visible = false); this.cc.position.set(x, y, z); this.cc.updateMatrixWorld(true); const au = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; for (let i = 0; i < (all ? 6 : 1); i++) { const f = this.f = (this.f + 1) % 6; this.rt.texture.generateMipmaps = f === 5; r.setRenderTarget(this.rt, f); r.clear(); r.render(scene, this.cc.children[f]); } r.setRenderTarget(null); r.shadowMap.autoUpdate = au; hide.forEach((o, i) => o.visible = vis[i]); }
}
