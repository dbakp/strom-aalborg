// The race road itself: asphalt or stone, paint, kerbs, and the barriers that close it off.
import * as THREE from '../lib/three.module.min.js';
import { surface, GROUND_FN, stretch, HILB } from './city.js';
import { U, ph, raw } from './gfx.js';
export const MASK = { n: 4096 }; // side of the picture that says where the road is; a phone gets a smaller one (main sets it)
const GROUND = /* glsl */`
    vec2 u=picUv(xz); vec4 a=texture2D(uGA,u); vec3 sd=(a.rgb*2.-1.)*8.; float yd=texture2D(uGB,u).b; vec2 q=vec2(vR.x,vR.y);`;
export function roadMask() { return new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }); } // free drive: the street mesh lies on the land, nothing has to give way
const roadMat = (tr, T, roam) => {
  const wide = tr.id === 'bridge' || tr.id === 'harbour';
  return surface({ side: THREE.DoubleSide }, { name: 'roadN', reflects: true, uniforms: { ...T, uWide: { value: wide ? 1 : 0 }, uStart: { value: roam ? new THREE.Vector4(-1e5, 1e5, 0, tr.len) : new THREE.Vector4(tr.start, tr.finish, tr.loop ? 1 : 0, tr.len) } }, vn: 'objectNormal=vec3(0.,1.,0.);', wn: 'vec3(0.,1.,0.)', vp: 'attribute vec4 aR;attribute float aZ;varying vec4 vR;varying float vZ;', vs: 'vR=aR;vZ=aZ;', fp: 'varying vec4 vR;varying float vZ;uniform vec4 uStart;uniform float uWide;' + GROUND_FN, fs: /* glsl */`
    vec2 xz=vFogW.xz; sW=vec3(0.,1.,0.); float low=0.;
    if(vR.w>8.5){ float ty=floor(vR.x+.5),an=vR.y*.012566371,ca=cos(an),sa=sin(an); sT=vec3(ca,0.,-sa); sB=vec3(-sa,0.,-ca); vec2 e=vec2(xz.x,-xz.y),q=vec2(e.x*ca+e.y*sa,e.y*ca-e.x*sa),u=picUv(xz); gDx=dFdx(q); gDy=dFdy(q); bool in_=uGrid.w>1.5e5?max(abs(xz.x-cameraPosition.x),abs(xz.y-cameraPosition.z))<uPic.z*.5-134.:u.x>.002&&u.x<.998&&u.y>.002&&u.y<.998; float k=in_?(texture2D(uGA,u).r*2.-1.)*8.:3.,aa=fwidth(xz.x)+fwidth(xz.y)+.02,nr=smoothstep(95.,32.,length(vFogW-cameraPosition)),fi=smoothstep(.05,.03,aa);
#ifndef LOWQ
 gCf=gN(xz*.06+19.)-.5; gCw=fwidth(gCf)+1e-5;
#endif
      bool cy=ty>2.5&&ty<3.5; if(ty<1.5||ty>6.5&&ty<7.5||ty>8.5||cy){ asphalt(q*(cy?1.6:1.),xz); // every kind of asphalt in one place: each surface is translated once
        if(ty<.5||ty>8.5){ driven(xz,max(k,0.),aa,nr); if(in_) sCol*=1.-.40*bx(-.6,.40,k,.12); low=k<1.6?.02+.10*smoothstep(1.6,.2,k):-.05; if(uWet<.5) low-=.05; // the carriageway, dark along the kerb
          if(ty>8.5){ float worn=(.55+.45*smoothstep(.22,.62,nf(xz*.9)))*(.74+.26*smoothstep(.2,.5,gN(xz*.23+41.))); vec2 sd=fract(xz/.06)-.5; sCol=mix(sCol,vR.y>250.?vec3(.05,.14,.34):vR.y>240.?vec3(.34,.33,.30)*(1.2-.5*mix(.5,smoothstep(.3,.4,length(sd)),fi)):vec3(.52,.515,.50),worn*.92); sR=mix(sR,.55,worn); sN.xy*=.5; low-=.02; } }
        else if(cy){ sCol*=.79; sN.xy*=.6; low=-.10; } // cycle track: fine black asphalt
        else { sCol*=1.13+.16*nf(xz*.12); low=ty>6.?-.08:0.; } } // lanes, yards, car parks and paths: older, paler
      else if(ty<5.5){ float f=fract(q.y/7.2),b=ty>4.5?step(f,.105)+step(.5,f)*step(f,.605)+step(fract(q.x/9.6),.065):0.; if(ty<2.5||b>.5||ty<4.5&&(k>-.36&&in_||mod(vR.y+1.,10.)>3.)) setts(q,xz); else slabs(q*(ty>4.5?.8:1.),xz); low=ty<2.5?.02:-.08; if(ty>4.5) sCol*=vec3(1.12,1.06,.98); } // stone streets, pavements, and streets for walking: large slabs with bands of setts
      else if(ty<6.5){ vec4 t=gtc(10,q); sCol=vec3(.30,.265,.21)*t.rgb*2.*(.72+.45*nf(xz*.3)); sR=.95; sN=vec3(gtn(10,q).xy*.5,1.); low=-.12; }
      else { vec2 c=floor(xz/1.1); vec4 t=gtc(5,q*1.9); sCol=vec3(.27,.265,.255)*(.76+.40*ih(c,9.))*(.35+t.rgb*1.7); sR=.78; sN=vec3(gtn(5,q*1.9).xy*.35,1.); low=-.1; }
    } else {
    vec2 gx=vec2(dFdx(vR.x),dFdy(vR.x)); sT=vec3(1.,0.,0.); sB=vec3(0.,0.,-1.); { vec3 px=dFdx(vFogW),py=dFdy(vFogW); float dt=dFdx(vR.x)*dFdy(vR.y)-dFdx(vR.y)*dFdy(vR.x); if(abs(dt)>1e-9){ vec3 t=(px*dFdy(vR.y)-py*dFdx(vR.y))/dt; if(length(t)>.2){ sT=normalize(vec3(t.x,0.,t.z)); sB=cross(sW,sT); if(sT.x!=sT.x){sT=vec3(1.,0.,0.);sB=vec3(0.,0.,-1.);} } } }
    ${GROUND}
    gDx=dFdx(q); gDy=dFdy(q);
#ifndef LOWQ
 gCf=gN(xz*.06+19.)-.5; gCw=fwidth(gCf)+1e-5;
#endif
    float rcf=nf(vec2(vR.y*.045,vR.x*.35)+9.)-.5,rcw=length(vec2(dFdx(rcf),dFdy(rcf)))+1e-5;
    float d=vR.x,s=vR.y,hw=vR.z,ad=abs(d),gv=step(1.5,vR.w)*step(vR.w,2.5); float ax=fwidth(d)*.6+.004, as=fwidth(s)*.6+.004, mk=0.; bool only=vR.w>2.5;
    if(only){ sCol=vec3(.1); } else if(gv>.5&&ad<hw+.5){ // packed gravel, two ruts, grass creeping in from the edges
      float g1=nf(q*3.1),g2=ns(q*26.),rut=exp(-pow(abs((ad-hw*.36)*1.5),2.)); sCol=mix(vec3(.20,.165,.12),vec3(.36,.31,.24),g1*.6+g2*.4)*(1.-.22*rut); sR=.95; sN.xy=vec2(ns(q*21.)-.5,ns(q*21.+7.)-.5)*.5; float gr=smoothstep(hw-1.3,hw+.1,ad+(g1-.5)*1.6); sCol=mix(sCol,vec3(.075,.125,.03)*(.7+.6*g2),gr); low+=.05*rut-.04; }
    else if(ad<hw){
      { asphalt(q,xz); driven(xz,hw-ad,ax+as,smoothstep(95.,32.,length(vFogW-cameraPosition))); // two worn wheel tracks per lane
        
#ifndef LOWQ
        { float of=ad-hw*.42; sCol*=1.-.20*exp(-of*of*4.5)*(.5+.6*nf(vec2(s*.05,2.))); // oil down the middle of each lane
          vec2 pc=vec2(floor(s/19.),floor(d/(hw*.5)+4.)); float h1=n1(pc+.7); vec2 bA=uBr.zw-uBr.xy; float bT=dot(xz-uBr.xy,bA)/max(dot(bA,bA),1.); bool deck=bT>-.02&&bT<1.02&&abs(dot(xz-uBr.xy,vec2(-bA.y,bA.x)))<14.*length(bA); if(h1<.24&&!deck){ float h2=n1(pc+5.3),ps=s-pc.x*19.-1.-6.*h2,pd=fract(d/(hw*.5)+4.)*hw*.5; float e=max(max(-ps,ps-4.-9.*h2),max(.25-pd,pd-hw*.5+.2+h2)); float in_=smoothstep(as+ax,-as-ax,e); sCol*=mix(1.,h2<.6?.80:1.14,in_)*(1.-.20*smoothstep(.05+ax+as,.01,abs(e))); } } // squares cut out and filled again
#endif

        float cf=rcf,cw=rcw; float cr=smoothstep(1.3,.3,abs(cf)/max(cw,.0016))*smoothstep(.10,.02,ax+as); sCol*=1.-.42*cr*step(.5,ns(vec2(s*.02,3.))); // a thin seam of tar, not a broad dark band that reads as a shadow
        float worn=.55+.45*smoothstep(.25,.6,nf(q*.9)), pa=0.; float seg=fract(s/12.);
        if(uWide>.5){ float ln=abs(ad-hw*.5); pa+=smoothstep(.06+ax,.06-ax,ln)*step(seg,.33); pa+=smoothstep(.055+ax,.055-ax,abs(ad-.17)); pa+=smoothstep(.07+ax,.07-ax,abs(ad-hw+.42)); } else { pa+=smoothstep(.055+ax,.055-ax,ad)*step(seg,.36); }
        pa=clamp(pa,0.,1.)*worn; sCol=mix(sCol,vec3(.52,.515,.50),pa*.9); sR=mix(sR,.55,pa); sN.xy*=1.-.6*pa; }
      sCol*=1.-.30*smoothstep(hw-.7,hw-.05,ad); low+=.13*smoothstep(1.5,.15,hw-ad);
    } else {
      slabs(q,xz);
      float cu=smoothstep(hw+.22+ax,hw+.22-ax,ad); vec3 ks=vec3(.255,.25,.243)*(.74+.44*ih(vec2(floor(s),step(0.,d)),9.))*(.8+.3*nf(xz*.9))*(.4+gtc(5,q*1.9).rgb*1.7); sCol=mix(sCol,ks,cu); sN.xy*=1.-.6*cu; low-=.05;
    }
    if(ad<hw){
      // chequered start and finish, grid boxes
      float ss=s; if(uStart.z>.5&&ss>uStart.w*.5) ss-=uStart.w; float a0=ss-uStart.x; float l1=uStart.z>.5?a0:ss-uStart.y; if(abs(l1)<.9){ vec2 c=floor(vec2(d/.6,(l1+.9)/.6)); float ck=mix(mod(c.x+c.y,2.),.5,smoothstep(.35,1.1,(ax+as)*2.)); sCol=mix(vec3(.025),vec3(.62),ck)*(.8+.3*nf(q*2.)); sR=.6; mk=1.; }
      float gb=-a0-4.; if(gb>0.&&gb<46.){ float row=floor(gb/7.5),f=gb-row*7.5; float side=mod(row,2.)<.5?-1.:1.; float dx=abs(d-side*hw*.42); float bxm=smoothstep(.06+ax,.06-ax,abs(dx-1.25))*step(f,2.6)+step(dx,1.25)*smoothstep(.09+as,.09-as,abs(f-.1)); if(row<6.){ bxm=clamp(bxm,0.,1.); sCol=mix(sCol,vec3(.55),bxm*.85); mk=max(mk,bxm); } }
    }
    if(only&&mk<.4) discard; }
    wetten(xz,low,V);` }); };
const barrierMat = (tr, T, tex) => surface({ side: THREE.DoubleSide }, { name: 'barrier' + (tr.id.startsWith('hills') ? 'H' : ''), uniforms: { ...T, uAd: { value: tex } }, vp: 'attribute vec4 aB;varying vec4 vB;', vs: 'vB=aB;', fp: 'varying vec4 vB;uniform sampler2D uAd;', fs: tr.id.startsWith('hills') ? /* glsl */`
      sW=normalize(vWN)*(gl_FrontFacing?1.:-1.); sT=normalize(cross(vec3(0.,1.,0.),sW)); sB=vec3(0.,1.,0.); float s=vB.x*sign(vB.w),h=vB.y,c=vB.z; float post=step(abs(fract(s/2.)-.5)*2.,.07); if(h<.44&&post<.5)discard; float ph=(h-.44)/.36; float w=cos(ph*12.566); sCol=vec3(.42,.43,.43)*(.85+.25*nf(vec2(s,h*3.))); sM=.65; sR=.42; if(h>=.44)sN=normalize(vec3(0.,-sin(ph*12.566)*.8,1.)); else {sCol*=.6;}  if(c>.5&&h>.47&&h<.77){ float k=step(.5,fract((s+h*1.2)/1.6)); sCol=mix(vec3(.55,.05,.04),vec3(.62),k); sM=0.; } float rf=smoothstep(.05,.03,length(vec2((fract(s/8.)-.5)*8.,h-.62))); sEm+=rf*vec3(1.,.35,.05)*(.25+uNight*1.4);` : /* glsl */`
      sW=normalize(vWN); sT=normalize(cross(vec3(0.,1.,0.),sW)+1e-5); sB=cross(sW,sT); float s=vB.x*sign(vB.w),h=vB.y,c=vB.z; vec4 t=tc(2,vec2(s,h)); sCol=vec3(.36,.355,.34)*t.rgb*2.*(.78+.4*nf(vec2(s*.8,h*2.)))*mix(.5,1.,smoothstep(.0,.25,h)); sR=.85; float jt=smoothstep(.03,.05,abs(fract(s/3.)-.5)*0.+abs(fract(s/3.+.5)-.5)*3.); sCol*=mix(.35,1.,jt);
      float hy=(h-.38)/.42; if(hy>0.&&hy<1.&&jt>.5){ if(c>.5){ float a=abs(fract(s/3.)-.5); float k=step(.5,fract(s/1.5-abs(hy-.5)*.55*1.)); sCol=mix(vec3(.56,.045,.035),vec3(.66,.65,.62),k)*(.86+.2*nf(vec2(s*2.,h*5.))); sR=.5; sEm+=sCol*uNight*.10; } else { float b=floor(abs(s)/12.),r=n1(vec2(b,3.3)); if(r<.62){ float fs=dFdx(s)<0.?-1.:1.; vec4 e=texture2D(uAd,vec2(fract(fs*s/6.),(floor(fract(r*9.7)*4.)+clamp(1.-hy,.02,.98))/4.)); sCol=e.rgb*e.rgb*.72*(.85+.2*nf(vec2(s*2.,h*5.))); sR=.45; sEm+=sCol*uNight*.12; } } }
      if(h>.835){ float rf=step(abs(fract(s/3.+.5)-.5)*3.,.0)*0.; }
      float am=smoothstep(.07,.045,length(vec2((fract(s/6.)-.5)*6.,h-.60)*vec2(1.,1.)))*step(.5,c)*0.; sEm+=am*vec3(1.,.4,.05)*3.;` });
export const roadMats = (id, T) => { const tr = { id, start: 0, finish: 0, loop: 1, len: 1 }; return [roadMat(tr, T), barrierMat(tr, T, null)]; }; // the same programs as the real road's, to be asked for early
// the raised part of Limfjordsbroen, row by row
const deck = (tr, land, i) => { if (tr.id !== 'bridge' || !land.br) return false; const j = tr.rev ? tr.n - 1 - i : i; return j >= land.br.i0 - 55 && j <= land.br.i1 + 50; };
// ---- the real streets: every carriageway, cycle track, pavement, square, path, kerb and painted line of the map as one mesh on the land (data/net.py, data/streets_mesh.py), in tiles
let SG = null; const LIFT = .04;
// where each tile begins in the lists; its geometry is made when somebody comes near (make)
function streetTiles(land) {
  if (SG) return SG; const S = land.streets, L = SG = []; if (!S) return L; for (const k of ['t', 'a', 'n']) S[k] = S[k].slice(); land.streets = null; let v = 0, rn = 0, ci = 0, yo = 0; // slice: these three were windows on the whole unpacked file
  for (const [x, z, nv, ni, road, nr, nc, up] of S.head) { L.push({ S, land, x, z, nv, ni, road, nr, v, rn, ci, r: 281, g: null, p: null, yo: up ? yo : -1 }); v += nv; rn += nr; ci += nc; if (up) yo += nv; } /* up: a street above the land, with heights of its own (data/decks.py) */ return L;
}
function make(t) {
  if (t.g) return; const { S, land, nv, ni, road, nr, v } = t; let rn = t.rn, ci = t.ci, y0 = 1e9, y1 = -1e9; const h = new Float32Array(nv); for (let k = 0; k < nv; k++) { const y = h[k] = t.yo >= 0 ? S.y[t.yo + k] * .01 - .01 : land.h(t.x + S.x[v + k] * .02, t.z + S.z[v + k] * .02); if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const P = new Int16Array(nv * 4), A = new Uint8Array(nv * 4), I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); for (let k = 0, o = 0; k < nv; k++, o += 4) { P[o] = S.x[v + k]; P[o + 1] = Math.round((h[k] - y0) * 100) + (S.t[v + k] > 8 ? 1 : 0); /* paint a centimetre up: that much the rounding can take from it */ P[o + 2] = S.z[v + k]; A[o] = S.t[v + k]; A[o + 1] = S.a[v + k]; A[o + 3] = 9; }
  // the pieces of a tile lie along the same Hilbert line as the houses of a cell (js/city.js), 8 x 8 blocks of 49.5 m: surfaces first, then kerb stones, then paint. Only the stretch that a camera sees is drawn
  const [HX, HZ] = HILB, H8 = make.h ??= (() => { const a = new Uint8Array(64); for (let d = 0; d < 64; d++) a[HX[d] * 8 + HZ[d]] = d; return a; })(), bk = new Uint8Array(nr), E = t.E = new Uint32Array(192), B8 = v => Math.max(0, Math.min(7, (v * .02 + 198) / 49.5 | 0)), r0 = rn, c0 = ci;
  for (let k = 0, q = ci; k < nr; k++) { const n = S.n[rn + k], a = v + S.i[q], ty = S.t[a], c = (ty > 8 ? 128 : ty > 7 ? 64 : 0) + H8[B8(S.x[a]) * 8 + B8(S.z[a])]; bk[k] = c; E[c] += (n - 2) * 3; q += n; } const at = new Uint32Array(192); for (let c = 1; c < 192; c++) at[c] = E[c] += E[c - 1]; for (let c = 191; c > 0; c--) at[c] = at[c - 1]; at[0] = 0; rn = r0; ci = c0;
  for (let k = 0; k < nr; k++) { const n = S.n[rn++], a = S.i[ci]; let o = at[bk[k]]; for (let j = 1; j < n - 1; j++) { I[o++] = a; I[o++] = S.i[ci + j]; I[o++] = S.i[ci + j + 1]; } at[bk[k]] = o; ci += n; } t.y1 = y1;
  const pb = new THREE.InterleavedBuffer(P, 4), pa = new THREE.InterleavedBufferAttribute(pb, 3, 0, false), aa = new THREE.BufferAttribute(A, 4), ix = new THREE.BufferAttribute(I, 1), sp = new THREE.Sphere(new THREE.Vector3(0, (y1 - y0) * 50, 0), 285 / .01);
  const mk = (a, n) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', pa); g.setAttribute('aR', aa); g.setIndex(ix); g.setDrawRange(a, n); g.boundingSphere = sp; g.dispose = () => { }; return g; }; t.y = y0 + LIFT; t.g = mk(0, road); t.p = ni > road ? mk(road, ni - road) : null;
}
let SM = null, PM = null;
export const RING = { on: false }; // free drive: the outermost squares of the middle come with the tiles (js/tiles.js), where the map is whole
const ringed = t => t.yo < 0 && (t.x < -1944 || t.x > 2016 || t.z < -1620 || t.z > 1548);
function mats(T) { if (!SM || SM.T !== T) { const tr = { id: 'x', start: -1e5, finish: 1e5, loop: 0, len: 1 }; SM = roadMat(tr, T, true); PM = roadMat(tr, T, true); SM.T = T; SM.side = PM.side = THREE.FrontSide; for (const [m, f, u] of [[SM, -1, -4], [PM, -2, -10]]) { m.polygonOffset = true; m.polygonOffsetFactor = f; m.polygonOffsetUnits = u; } } return [SM, PM]; }
export const streetMats = mats; // for the tiles of the wide town (js/tiles.js)
const EDGE = new Array(64).fill(13); // no piece is longer than the 12 m grid it was cut on
function streets(T, land, x0, z0) {
  const G = new THREE.Group(); G.name = 'streets'; mats(T);
  // tiles far off are not drawn at all: a small thing that is drawn with every picture looks where the eye is and settles it for the next one (two eyes on a split screen: seen lately by either counts)
  const lean = MASK.n < 4096, all = [], F = lean ? [620, 150] : [1700, 300]; let tick = 0; const L = streetTiles(land).map(t => ({ t, m: null, p: null, n: -9 }));
  const lay = o => { const t = o.t; make(t); const put = (g, mat, ro) => { const m = new THREE.Mesh(g, mat); m.scale.set(.02, .01, .02); m.position.set(t.x, t.y, t.z); m.updateMatrix(); m.matrixAutoUpdate = false; m.updateMatrixWorld(true); m.receiveShadow = true; m.renderOrder = ro; G.add(m); const R = g.drawRange, E = t.E, S = HILB[2], from = c => c ? E[c - 1] : 0; m.onBeforeRender = (_, __, cam) => { if (!stretch(cam, t.x - 198, t.z - 198, 49.5, EDGE, t.y - 1, t.y1 + 1)) { R.start = 0; R.count = -1; return; } const e = cam.matrixWorld.elements, near = Math.hypot(e[12] - t.x, e[14] - t.z) < t.r + F[1], a = ro > 1 ? from(128 + S[0]) : from(S[0]), b = ro > 1 ? E[128 + S[1]] : near ? E[64 + S[1]] : E[S[1]]; /* far off without kerb stones */ R.start = a; R.count = b - a || -1; }; return m; }; o.m = put(t.g, SM, 1); if (t.p) o.p = put(t.p, PM, 1.2); };
  for (const o of L) if (!(RING.on && ringed(o.t)) && (o.t.x - x0) ** 2 + (o.t.z - z0) ** 2 < 520 ** 2) lay(o); // what is near the start is there at once, the rest comes one tile a picture, nearest first (all that touch the spot at once, after a jump across town)
  const eye = new THREE.Mesh(new THREE.BufferGeometry(), SM); eye.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); eye.geometry.setAttribute('aR', new THREE.BufferAttribute(new Uint8Array(12), 4)); eye.frustumCulled = false; eye.renderOrder = -5;
  // a phone hands the tiles it has left behind back to the chip
  const away = o => { for (const m of [o.m, o.p]) if (m) { G.remove(m); THREE.BufferGeometry.prototype.dispose.call(m.geometry); } o.m = o.p = o.t.g = o.t.p = null; };
  const close = []; let next = null, gone = null; eye.onBeforeRender = (_, __, cam) => { const e = cam.matrixWorld.elements; tick++; let best = null, bd = 1e18; close.length = 0; for (const o of L) { if (RING.on && ringed(o.t)) { if (o.m) o.m.visible = false; if (o.p) o.p.visible = false; continue; } const dx = e[12] - o.t.x, dz = e[14] - o.t.z, d = Math.sqrt(dx * dx + dz * dz) - o.t.r; if (!o.m) { if (d < 130) close.push(o); if (d < F[0] && d < bd) { bd = d; best = o; } continue; } if (d < F[0]) o.n = tick; o.m.visible = tick - o.n < 6; if (lean && d > F[0] + 180 && tick - o.n > 240) gone = o; if (o.p) { if (d < F[1]) o.pn = tick; o.p.visible = tick - (o.pn ?? -9) < 6; } } if (gone && next === null) { const q = gone; gone = null; next = close; Promise.resolve().then(() => { away(q); next = null; }); } else if (best && next === null) next = close.length ? close.slice() : [best], Promise.resolve().then(() => { next.forEach(lay); next = null; }); }; G.add(eye); // laid after the picture is done: the scene must not grow while it is drawn
  return G;
}
// main: this is a way round, belonging to that track. roam: only the street itself, no race around it
export function buildRoad(tr, T, r, land, main, roam) {
  ph('build: road');
  const near = {}, inMain = (x, z, m) => { main.near(x, z, null, near); return Math.abs(near.d) < main.at(main.lim[near.d > 0 ? 1 : 0], near.s) - m; }; // a way round (main given) gives way to the main road
  const g = new THREE.Group(), n = tr.n, rows = tr.loop ? n + 1 : n, P = [], N = [], A = [], B = [], I = [], cols = 10; const p = {}; const zs = tr.zs;
  for (let i = 0; i < rows; i++) { const j = tr.i(i), s = i * 2, h = tr.h[j], hw = tr.hw[j], L = Math.max(hw * .6, tr.l[j]), R = Math.max(hw * .6, tr.r[j]), c = Math.cos(h), q = Math.sin(h), y = tr.y[j]; const hl = Math.min(hw, L - .05), hr = Math.min(hw, R - .05); let zd = 99; for (const z of zs) { let e = s - z; if (tr.loop) { if (e > tr.len / 2) e -= tr.len; if (e < -tr.len / 2) e += tr.len; } if (Math.abs(e) < Math.abs(zd)) zd = e; } zd = Math.max(-99, Math.min(99, zd));
    const over = tr.r[j] < 7.6 && tr.id === 'bridge' && land.wm[Math.round((tr.z[j] - land.g.z0) / land.g.s) * land.g.w + Math.round((tr.x[j] - land.g.x0) / land.g.s)] > .3; let ed = over ? .02 : .12, eL = ed, eR = ed, dy = 0; if (main) { if (inMain(tr.x[j], tr.z[j], -4)) { dy = inMain(tr.x[j], tr.z[j], .5) ? -.12 : -.05; eL = eR = .01; } } else if (tr.alts.length) { const M = d => tr.onAlt(tr.x[j] + c * d, tr.z[j] + q * d, .6); if (M(-tr.lim[0][j] - .4)) eL = .015; if (M(tr.lim[1][j] + .4)) eR = .015; }
    const D = [-L - .02, -L, -hl - .02, -hl, -hl * .45, hr * .45, hr, hr + .02, R, R + .02], Y = [-1.2, eL, eL, 0, .035, .035, 0, eR, eR, -1.2];
    zd = Math.abs(zd); for (let k = 0; k < cols; k++) { const d = D[k]; P.push(tr.x[j] + c * d, y + Y[k] + .02 + dy, tr.z[j] + q * d); const t = k === 2 ? -.0 : k === 7 ? .0 : 0; N.push(c * t, 1, q * t); A.push(d, s, hw, tr.sf[j]); B.push(zd); } }
  for (let i = 0; i < rows - 1; i++) for (let k = 0; k < cols - 1; k++) { const o = i * cols + k; I.push(o, o + 1, o + cols, o + 1, o + cols + 1, o + cols); }
  // the ribbon itself is drawn on the deck of Limfjordsbroen, on the ways round, and as paint at the start and the finish. Everywhere else the street is the real one
  if (!main) { const J2 = [], n0 = P.length / 3, near = s => { let e = Math.abs(s); return tr.loop ? Math.min(e, tr.len - e) : e; }; if (!roam) for (let i = 0; i < rows - 1; i++) { const s = i * 2, a = tr.loop ? ((s - tr.start + tr.len / 2) % tr.len + tr.len) % tr.len - tr.len / 2 : s - tr.start; if ((a > -53 && a < 3) || (!tr.loop && near(s - tr.finish) < 3)) for (let k = 3; k < 6; k++) { const o = i * cols + k; J2.push([o, o + 1, o + cols, o + 1, o + cols + 1, o + cols]); } }
    const map = new Map(), dup = o => { let q = map.get(o); if (q === undefined) { q = P.length / 3; map.set(o, q); const x = P[o * 3], z = P[o * 3 + 2]; P.push(x, Math.max(P[o * 3 + 1], land.h(x, z) + LIFT) + .012, z); N.push(0, 1, 0); A.push(A[o * 4], A[o * 4 + 1], A[o * 4 + 2], 3); B.push(B[o]); } return q; }; const keep = []; for (let q = 0; q < I.length; q += 6 * (cols - 1)) { const i = q / (6 * (cols - 1)); if (deck(tr, land, i) && deck(tr, land, i + 1)) for (let k = 0; k < 6 * (cols - 1); k++) keep.push(I[q + k]); } I.length = 0; for (const k of keep) I.push(k); for (const f of J2) for (const o of f) I.push(dup(o)); if (!roam || tr.id === 'harbour') g.add(streets(T, land, tr.x[tr.i(tr.start / 2 | 0)], tr.z[tr.i(tr.start / 2 | 0)])); }
  const ge = new THREE.BufferGeometry(); ge.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); ge.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); ge.setAttribute('aR', new THREE.Float32BufferAttribute(A, 4)); ge.setAttribute('aZ', new THREE.Float32BufferAttribute(B, 1)); ge.setIndex(I);
  const mat = roadMat(tr, T, roam);
  mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -4;
  const road = new THREE.Mesh(ge, mat); road.receiveShadow = true; road.frustumCulled = false; road.renderOrder = 1; g.add(road);
  // where the land must give way
  if (!main && !roam) { const Pm = [], Im = []; for (let i = 0, was = false; i < rows; i++) { const on = deck(tr, land, i), j = tr.i(i), h = tr.h[j], c = Math.cos(h), q = Math.sin(h), L = Math.max(tr.hw[j] * .55, tr.l[j] - 1.3), R = Math.max(tr.hw[j] * .55, tr.r[j] - 1.3); for (const d of [-L, R]) { const x = tr.x[j] + c * d, z = tr.z[j] + q * d, u = U.uPic.value; Pm.push((x - u.x) / u.z * 2 - 1, (z - u.y) / u.z * 2 - 1, 0); } if (i && on && was) { const o = i * 2; Im.push(o - 2, o - 1, o, o - 1, o + 1, o); } was = on; } const gm = new THREE.BufferGeometry(); if (!main) for (const b of tr.alts) { const o0 = Pm.length / 3; for (let i = 0; i < b.n; i++) { const h = b.h[i], c = Math.cos(h), q = Math.sin(h), u = U.uPic.value; for (const d of [-Math.max(b.hw[i] * .55, b.l[i] - 1.1), Math.max(b.hw[i] * .55, b.r[i] - 1.1)]) Pm.push((b.x[i] + c * d - u.x) / u.z * 2 - 1, (b.z[i] + q * d - u.y) / u.z * 2 - 1, 0); if (i) { const o = o0 + i * 2; Im.push(o - 2, o - 1, o, o - 1, o + 1, o); } } } gm.setAttribute('position', new THREE.Float32BufferAttribute(Pm, 3)); gm.setIndex(Im); const m = new THREE.Mesh(gm, raw(new THREE.ShaderMaterial({ side: THREE.DoubleSide, depthTest: false, vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'void main(){gl_FragColor=vec4(1.);}' }))); m.frustumCulled = false; const s = new THREE.Scene(); s.add(m); const rt = new THREE.WebGLRenderTarget(MASK.n, MASK.n, { format: THREE.RedFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); r.setRenderTarget(rt); r.clear(); r.render(s, new THREE.Camera()); r.setRenderTarget(null); gm.dispose(); m.material.dispose(); g.userData.mask = rt; }
  if (roam) { /* the ways round are for races: no street, no ribbon */ if (main) { mat.polygonOffsetFactor = 0; mat.polygonOffsetUnits = -1; road.renderOrder = 1.5; } g.userData.mat = mat; return g; }
  // barriers
  const PR = tr.id.startsWith('hills') ? [[0, .02], [0, .80]] : [[-.03, 0], [.02, .14], [.17, .36], [.21, .84], [.37, .84], [.42, 0]]; const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 256; { const c = cv.getContext('2d'), W = [['STRØM', '#0b1418', '#7df3ea'], ['FJORDLYS', '#e9e5da', '#15323f'], ['NORDVIND', '#17324a', '#f0ece2'], ['SALT & VIND', '#b9402c', '#f6ecdc']]; W.forEach(([t, b, f], i) => { c.fillStyle = b; c.fillRect(0, i * 64, 1024, 64); c.fillStyle = f; c.font = '800 44px Archivo,Arial,sans-serif'; try { c.fontStretch = 'expanded'; } catch { } c.textAlign = 'center'; c.textBaseline = 'middle'; for (let k = 0; k < 2; k++) c.fillText(t, 256 + k * 512, i * 64 + 35); }); }
  const tex = new THREE.CanvasTexture(cv); tex.wrapS = THREE.RepeatWrapping; tex.anisotropy = 8; tex.colorSpace = THREE.NoColorSpace; tex.flipY = false;
  const bm = barrierMat(tr, T, tex);
  for (const sd of [0, 1]) { const Pb = [], Nb = [], Ab = [], Ib = [], sg = sd ? 1 : -1, m = PR.length, gate = new Map(); let was = null; for (let i = 0; i < rows; i++) { const j = tr.i(i), h = tr.h[j], c = Math.cos(h), q = Math.sin(h), s = i * 2; const ov = tr.id === 'bridge' && tr.r[j] < 7.6 && tr.y[j] > 9.5; let kk = 0; for (let e = -8; e < 9; e++) kk = Math.max(kk, Math.abs(tr.k[tr.i(i + e)])); const cur = kk > .022 ? 1 : 0; const dir = tr.k[j] >= 0 ? 1 : -1; for (let k = 0; k < m; k++) { const d = sg * (tr.lim[sd][j] + PR[k][0]), a = PR[Math.max(0, k - 1)], b = PR[Math.min(m - 1, k + 1)], tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1; const nd = -ty / l * sg, ny = tx / l; Pb.push(tr.x[j] + c * d, tr.y[j] + (ov ? -3 : 0) + PR[k][1], tr.z[j] + q * d); Nb.push(c * nd, ny, q * nd); Ab.push(s, PR[k][1], cur, cur ? dir : -sg); } const ex = tr.x[j] + c * sg * tr.lim[sd][j], ez = tr.z[j] + q * sg * tr.lim[sd][j], cut = main ? inMain(ex, ez, .1) : tr.alts.length ? tr.onAlt(ex, ez, .15) : null, gap = cut || was; was = cut; if (gap === true) continue; let IX = Ib; if (gap) { if (!gate.has(gap)) gate.set(gap, []); IX = gate.get(gap); } if (i) for (let k = 0; k < m - 1; k++) { const o = (i - 1) * m + k; if (sd) IX.push(o, o + 1, o + m, o + 1, o + m + 1, o + m); else IX.push(o, o + m, o + 1, o + 1, o + m, o + m + 1); } }
    const gb = new THREE.BufferGeometry(); gb.setAttribute('position', new THREE.Float32BufferAttribute(Pb, 3)); gb.setAttribute('normal', new THREE.Float32BufferAttribute(Nb, 3)); gb.setAttribute('aB', new THREE.Float32BufferAttribute(Ab, 4)); gb.setIndex(Ib); const w = new THREE.Mesh(gb, bm); w.frustumCulled = false; w.castShadow = w.receiveShadow = true; g.add(w); for (const [b, I2] of gate) { const g2 = new THREE.BufferGeometry(); for (const k in gb.attributes) g2.setAttribute(k, gb.attributes[k]); g2.setIndex(I2); const m2 = new THREE.Mesh(g2, bm); m2.frustumCulled = false; m2.castShadow = m2.receiveShadow = true; g.add(m2); (g.userData.gates ??= []).push({ b, m: m2 }); } }
  if (!main) for (const b of tr.alts) { const s = buildRoad(b, T, r, land, tr); g.add(s); g.userData.subs = [...(g.userData.subs || []), s.userData.tex]; } else { mat.polygonOffsetFactor = 0; mat.polygonOffsetUnits = -1; road.renderOrder = 1.5; }
  g.userData.mat = mat; g.userData.tex = tex; return g;
}
