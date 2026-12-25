// What hangs over the narrow streets: strings of lamps, bunting, and in December woven hearts and a little snow.
import * as THREE from '../lib/three.module.min.js';
import { U, hook, lite } from './gfx.js';
const now = new Date(), m = now.getMonth(), q = new URLSearchParams(location.search).get('jul');
export const JUL = q != null ? q !== '0' : m === 11 || (m === 0 && now.getDate() < 7);
const RED = [.52, .018, .03], WHITE = [.80, .78, .73], WIRE = [.02, .022, .025], FIR = [.018, .06, .028];
let cloth, bulbs, flakes;
function mats(low) {
  cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, side: THREE.DoubleSide }); cloth.name = 'overhead';
  cloth.onBeforeCompile = s => { s.uniforms.uT2 = U.uTime; s.vertexShader = 'uniform float uT2;attribute vec4 wind;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.xz+=wind.xy*(sin(uT2*2.3+wind.w)*.6+sin(uT2*5.1+wind.w*2.7)*.3)*wind.z;'); };
  cloth.customProgramCacheKey = () => 'overhead'; if (low) lite(cloth); hook(cloth);
  const add = { transparent: true, depthWrite: false, fog: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
  bulbs = new THREE.ShaderMaterial({ ...add, uniforms: { uNight: U.uNight, uTime: U.uTime, uPx: U.uPx }, vertexShader: 'attribute vec4 aP;attribute vec3 aC;varying vec2 v;varying vec3 c;uniform float uNight,uTime,uPx;void main(){v=position.xy;vec4 p=viewMatrix*vec4(aP.xyz,1.);float d=-p.z,o=.13+d*.0042,s=max(o,d*uPx*6.);float tw=.86+.14*sin(uTime*(1.5+fract(aP.w*7.3)*2.)+aP.w*40.);c=aC*tw*o*o/(s*s)*smoothstep(.6,3.,d)*exp(-d*.0065)*(.10+.90*smoothstep(.05,.6,uNight));p.xy+=position.xy*s;gl_Position=d<.5||d>420.?vec4(2.,2.,2.,1.):projectionMatrix*p;}', fragmentShader: 'varying vec2 v;varying vec3 c;void main(){float r=dot(v,v);if(r>1.)discard;gl_FragColor=vec4(c*(exp(-r*26.)*7.+exp(-r*5.)*.50*(1.-r)),0.);}' });
  flakes = new THREE.ShaderMaterial({ ...add, uniforms: { uNight: U.uNight, uTime: U.uTime, uLamp: U.uLamp }, vertexShader: 'attribute vec4 aP;varying vec2 v;varying float k;uniform float uNight,uTime;void main(){v=position.xy;const vec3 B=vec3(44.,16.,44.);vec3 w=aP.xyz*B+vec3(sin(uTime*.7+aP.w*30.)*.8+uTime*.9,-uTime*(1.1+aP.w*.8),cos(uTime*.6+aP.w*21.)*.8);vec3 o=mod(w-cameraPosition,B)-B*.5;vec4 p=viewMatrix*vec4(cameraPosition+o,1.);float d=-p.z;k=smoothstep(1.6,5.,d)*smoothstep(22.,12.,length(o.xz));p.xy+=position.xy*(.018+.014*aP.w+d*.0009);gl_Position=uNight<.3||d<1.?vec4(2.,2.,2.,1.):projectionMatrix*p;}', fragmentShader: 'varying vec2 v;varying float k;uniform float uNight;uniform vec3 uLamp;void main(){float r=dot(v,v);if(r>1.)discard;gl_FragColor=vec4((uLamp*.16+.10)*(1.-r)*k*uNight,0.);}' });
}
const quads = (P, C) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(P), 4)); if (C) g.setAttribute('aC', new THREE.InstancedBufferAttribute(new Float32Array(C), 3)); g.instanceCount = P.length / 4; return g; };
// where a street is narrow and straight enough, with a house on both sides
export function spots(tr) {
  const o = []; let last = -99; for (let a = 20; a < tr.len - 20; a += 2) {
    if (a - last < 30 || Math.abs(a - tr.start) < 16 || Math.abs(a - tr.finish) < 16 || Math.abs(tr.at(tr.k, a)) > .012) continue; const l = tr.at(tr.l, a), r = tr.at(tr.r, a); if (l + r > 27 || l + r < 9) continue;
    let ok = true; for (const e of [-6, -4, -2, 2, 4, 6]) if (Math.abs(tr.at(tr.l, a + e) - l) > .7 || Math.abs(tr.at(tr.r, a + e) - r) > .7) ok = false; if (!ok) continue; o.push(a); last = a;
  } return o;
}
export const overheadMat = q => { if (!cloth) mats(q.taps); return cloth; };
export function overhead(tr, q) { const low = q.part < 200;
  if (!cloth) mats(q.taps); const out = [], P = [], N = [], C = [], W = [], I = [], B = [], K = []; let s = 5; const R = () => (s = s * 16807 % 2147483647) / 2147483647;
  const v = (x, y, z, n, c, w = [0, 0, 0, 0]) => { P.push(x, y, z); N.push(...n); C.push(...c); W.push(...w); return P.length / 3 - 1; };
  if (tr.id !== 'hills') spots(tr).forEach((a, i) => {
    const l = tr.at(tr.l, a), r = tr.at(tr.r, a), A = tr.pos(a + (R() - .5) * 4, -l - .1), E = tr.pos(a + (R() - .5) * 4, r + .1), hy = 6.3 + R() * .7, sag = .55 + (l + r) * .022, L = Math.hypot(E.x - A.x, E.z - A.z), dx = (E.x - A.x) / L, dz = (E.z - A.z) / L, f = [-dz, 0, dx], at = t => [A.x + (E.x - A.x) * t, A.y + (E.y - A.y) * t + hy - sag * 4 * t * (1 - t), A.z + (E.z - A.z) * t], ph = i * 2.1, heart = JUL && i % 2 === 0, flags = !JUL && i % 3 === 1, wk = JUL ? .045 : .016, col = JUL ? FIR : WIRE, n = 14;
    for (const [ox, oy, oz, nn] of [[0, wk, 0, f], [f[0] * wk, 0, f[2] * wk, [0, -1, 0]]]) { let b = -1; for (let k = 0; k <= n; k++) { const p = at(k / n), c = v(p[0] - ox, p[1] - oy, p[2] - oz, nn, col), d = v(p[0] + ox, p[1] + oy, p[2] + oz, nn, col); if (b >= 0) I.push(b, c, b + 1, b + 1, c, d); b = c; } }
    const nb = Math.round(L / (flags ? 2.2 : JUL ? .85 : 1.05)); for (let k = 1; k < nb; k++) { const p = at(k / nb); B.push(p[0], p[1] - (JUL ? .06 : .12), p[2], R()); K.push(1, .66, .30); }
    if (flags) { const m = Math.round(L / .62); for (let k = 1; k < m; k++) { const p = at(k / m), q = at((k + .72) / m), c = k % 2 ? RED : WHITE, x = (p[0] + q[0]) / 2, z = (p[2] + q[2]) / 2, o = v(...p, f, c), e = v(...q, f, c), t = v(x, p[1] - .52, z, f, c, [f[0], f[2], .16, ph + k * .5]); I.push(o, t, e); } }
    if (heart) { // a woven paper heart, red and white, as on every Danish tree
      const c0 = at(.5), S = .62, H = [], pt = (u, w) => { const X = (u - w) * .7071 * S, Y = (u + w - 2) * .7071 * S; return v(c0[0] + dx * X, c0[1] - .62 + Y, c0[2] + dz * X, f, H, [f[0], f[2], .10, ph]); }, set = c => { H.length = 0; H.push(...c); }, M = 4; // the point is at u=w=0 below, the lobes sit on the two upper edges
      for (let x = 0; x < M; x++) for (let y = 0; y < M; y++) { set((x + y) % 2 ? RED : WHITE); const g = (x, y) => pt(x / M * 1.5, y / M * 1.5), o = g(x, y), e = g(x + 1, y), t = g(x + 1, y + 1), h = g(x, y + 1); I.push(o, e, t, o, t, h); }
      for (const w of [0, 1]) { set(w ? WHITE : RED); const g = (x, y) => w ? pt(x, y) : pt(y, x), o = g(1.5, .75); let b = g(1.5, 0); for (let k = 1; k <= 10; k++) { const t = k / 10 * Math.PI, e = g(1.5 + .75 * Math.sin(t), .75 - .75 * Math.cos(t)); I.push(o, b, e); b = e; } }
      for (let k = 0; k < 22; k++) { const t = k / 22 * 4; let u, w; if (t < 1) { u = 1.5 * t; w = 0; } else if (t < 2) { const e = (t - 1) * Math.PI; u = 1.5 + .75 * Math.sin(e); w = .75 - .75 * Math.cos(e); } else if (t < 3) { const e = (3 - t) * Math.PI; w = 1.5 + .75 * Math.sin(e); u = .75 - .75 * Math.cos(e); } else { w = 1.5 * (4 - t); u = 0; } const X = (u - w) * .7071 * S * 1.06, Y = (u + w - 2) * .7071 * S * 1.04; B.push(c0[0] + dx * X, c0[1] - .62 + Y, c0[2] + dz * X, R()); K.push(1, .16, .10); }
      const top = at(.5); const o = v(top[0] - dx * .02, top[1], top[2] - dz * .02, f, WIRE), e = v(top[0] + dx * .02, top[1], top[2] + dz * .02, f, WIRE), t = v(top[0], top[1] - .42, top[2], f, WIRE); I.push(o, t, e);
    }
  });
  if (I.length) { const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', P, 3], ['normal', N, 3], ['color', C, 3], ['wind', W, 4]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); g.setIndex(I); const o = new THREE.Mesh(g, cloth); o.name = 'overhead'; out.push(o); const h = new THREE.Mesh(quads(B, K), bulbs); h.renderOrder = 21; out.push(h); }
  if (JUL) { const F = []; for (let i = 0; i < (low ? 350 : 900); i++) F.push(R(), R(), R(), R()); const o = new THREE.Mesh(quads(F), flakes); o.renderOrder = 24; out.push(o); }
  for (const o of out) { o.frustumCulled = false; o.userData.noBake = true; } return out;
}
