// The real city: 7,000 buildings, the ground they stand on, streets, quays and the fjord, all from map data.
import * as THREE from '../lib/three.module.min.js';
import { U, attach, ph, PARTS, WAVES } from './gfx.js';
import { makeTextures, METRES, L, SHOPW, SHOPF } from './tex.js';
// assets/city.png is a PNG only so that every web host serves it (data/pngwrap.py). It is read as a stream of bytes, never as a picture: the IDAT chunks are unpacked as they come in,
// the filter byte of every row of 4096 and the 8 bytes of length are dropped, and what is left is the town, byte for byte
export async function cityBytes(res, onP) {
  const total = +res.headers.get('content-length') || 12e6, rd = res.body.getReader(), un = new DecompressionStream('deflate'), wr = un.writable.getWriter(), out = un.readable.getReader(); let got = 0, t1 = 0;
  const send = (async () => {
    const head = new Uint8Array(8); let h = 0, skip = 8, data = 0, idat = false, end = false; // the signature, then chunk after chunk: 8 bytes of length and name, the data, 4 of checksum
    for (; ;) {
      const { done, value } = await rd.read(); if (done) break; got += value.length; onP?.(Math.min(1, got / total));
      for (let i = 0; i < value.length && !end;) {
        if (data) { const n = Math.min(data, value.length - i); if (idat) await wr.write(value.subarray(i, i + n)); i += n; data -= n; }
        else if (skip) { const n = Math.min(skip, value.length - i); i += n; skip -= n; }
        else { head[h++] = value[i++]; if (h === 8) { h = 0; const type = String.fromCharCode(...head.subarray(4)); data = new DataView(head.buffer).getUint32(0); idat = type === 'IDAT'; end = type === 'IEND'; skip = 4; } }
      }
    }
    if (!end) throw Error('city.png: cut short'); t1 = performance.now(); await wr.close();
  })(); send.catch(e => wr.abort(e).catch(() => { }));
  const size = new Uint8Array(8); let pos = 0, s = 0, o = 0, all = null;
  for (; ;) {
    const { done, value } = await out.read(); if (done) break;
    for (let i = 0; i < value.length;) {
      const col = pos % 4097; if (!col) { i++; pos++; continue; }
      let n = Math.min(4097 - col, value.length - i); pos += n;
      for (; s < 8 && n; n--) size[s++] = value[i++];
      if (s === 8) { all ??= new Uint8Array(Number(new DataView(size.buffer).getBigUint64(0, true))); const k = Math.min(n, all.length - o); all.set(value.subarray(i, i + k), o); o += k; i += n; }
    }
  }
  await send; if (!all || o < all.length) throw Error('city.png: cut short'); return { all, t1 };
}
export async function loadCity(url, onP) {
  // The page asks for the file before its own scripts (index.html)
  const t0 = performance.now(), early = window.__city; window.__city = null; const res = await (early && early.catch(() => null)) || await fetch(url.replace(/\.json$/, '.png'));
  const { all, t1 } = await cityBytes(res, onP), buf = all.buffer, t2 = performance.now();
  const n = new DataView(buf).getUint32(0, true), J = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))); let o = 4 + n; const A = {};
  // undone here: what data/pack.py did to make the file small. bk: a number as one of the last few, or as a step; rw: rows that are the same as the row before; hi: corners counted down from the highest so far, afresh in every part
  const runs = { i: J.world.cells.map(c => c.c), si: J.world.streets.map(r => r[6]) }; for (const a of J.arrays) {
    const u = new Uint8Array(buf, o, a.n), m = a.c; o += a.n; if (a.t === 'u8') A[a.k] = u; else if (a.t === 'd16') { const n = a.n / 2, r = new Int16Array(n); let s = 0; for (let i = 0; i < n; i++) r[i] = s = s + (u[i] | u[n + i] << 8) << 16 >> 16; A[a.k] = r; }
    else if (a.t === 'bk') { const r = new Int16Array(m), K = a.K, n = (a.n - m) / 2, h = m + n; let q = m; for (let i = 0; i < m; i++) { const c = u[i]; if (c < K) r[i] = r[i - c - 1]; else { r[i] = (i ? r[i - 1] : 0) + (u[q] | u[q + n] << 8); q++; } } if (q !== h) throw Error('city.png: ' + a.k); A[a.k] = r; }
    else if (a.t === 'rw') { const w = a.w, f = m + 7 >> 3, n = (a.n - f) / w, r = new Uint8Array(m * 4), l = new Uint32Array(r.buffer); let q = f - 1; for (let i = 0; i < m; i++) if (u[i >> 3] >> (i & 7) & 1) { q++; for (let k = 0; k < w; k++) r[i * 4 + k] = u[q + n * k]; } else l[i] = l[i - 1]; A[a.k] = r; }
    else { const r = new Uint32Array(m), R = runs[a.k], n = (a.n - m) / 4; let i = 0, q = m; for (const l of R) { let hi = 0; for (const e = i + l; i < e; i++) { let d = u[i]; if (d === 255) { d = u[q] | u[q + n] << 8 | u[q + 2 * n] << 16 | u[q + 3 * n] << 24; q++; } const v = r[i] = hi - d; if (v === hi) hi++; } } A[a.k] = r; }
  }
  J.streets = { head: J.world.streets, x: A.spx, z: A.spz, t: A.st, a: A.sa, n: A.sn, i: A.si, y: A.sy }; for (const k of ['sy', 'spx', 'spz', 'st', 'sa', 'sn', 'si']) delete A[k]; // for js/road.js
  J.A = A; if (PARTS.on) PARTS.L.push(['town: down the line', t0, t1 - t0, 1], ['town: unpacking', t1, t2 - t1, 1], ['town: reading', t2, performance.now() - t2, 1]); return J;
}
export function image(url) { const t0 = performance.now(); return fetch(url).then(r => r.blob()).then(b => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })).then(b => { const t = new THREE.Texture(b); t.flipY = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; if (PARTS.on) PARTS.L.push([url.replace(/^.*\/|\.png$/g, ''), t0, performance.now() - t0, 1]); return t; }); }
// ---------------------------------------------------------------- one way to write surfaces
const COMMON = /* glsl */`uniform highp sampler2DArray uTc,uTn; uniform float uTime;
vec3 sCol,sN,sEm; float sR,sM,sRef,sAO=1.,sH=.5; vec3 sT,sB,sW;
const float MET[${METRES.length}]=float[${METRES.length}](${METRES.map(m => m.toFixed(2)).join(',')});
float n1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ih(vec2 p,float k){uvec2 q=uvec2(ivec2(floor(p*8.+.5)));uint n=q.x*1597334677u^q.y*3812015801u^uint(k*16.)*2654435769u;n=(n^(n>>16))*2246822519u;n=(n^(n>>13))*3266489917u;n^=n>>16;return float(n>>8)/16777216.;}
vec3 ware(float h){return h<.25?vec3(.44,.37,.27):h<.42?vec3(.30,.085,.055):h<.57?vec3(.055,.10,.18):h<.70?vec3(.05,.048,.045):h<.86?vec3(.36,.22,.08):vec3(.07,.145,.095);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(n1(i),n1(i+vec2(1,0)),f.x),mix(n1(i+vec2(0,1)),n1(i+vec2(1,1)),f.x),f.y);}
float nf(vec2 p){return ns(p)*.55+ns(p*2.13+3.1)*.28+ns(p*4.7+9.)*.17;}
vec4 tc(int l,vec2 m){return texture(uTc,vec3(m/MET[l],float(l)));} vec3 tn(int l,vec2 m){vec4 t=texture(uTn,vec3(m/MET[l],float(l)));sAO=t.a;return vec3(t.xy*2.-1.,t.z);}
float bx(float a,float b,float x,float w){return smoothstep(a-w,a+w,x)*(1.-smoothstep(b-w,b+w,x));}
`;
const WET = /* glsl */`
// rain: dark damp stone, and standing water that mirrors the street
void wetten(vec2 xz,float low,vec3 V){ if(uWet<=.01){
#ifdef DRYREF
 sRef=.11*pow(1.-max(dot(V,vec3(0.,1.,0.)),0.),7.);
#endif
 return; } float p=nf(xz*.13+4.)+low+clamp(.52-sH,-.25,.45)*.16; if(uWet<.5) p=mix(p,nf(xz*.43+9.)+low,.38); float pud=smoothstep(uWet<.5?.66:.60,uWet<.5?.80:.70,p)*step(.1,uWet), damp=uWet*(.62+.3*smoothstep(.3,.6,p)); pud*=smoothstep(.12,.3,uWet)*.35+.65*smoothstep(.12,.5,uWet)+.0;
  float nv=max(dot(V,vec3(0.,1.,0.)),0.), f=.035+.965*pow(1.-nv,4.2); sCol*=mix(1.,uWet<.5?.74:.55,max(damp,pud)); sR=mix(sR,mix(.42,.09,pud),max(damp,pud)); sN.xy*=mix(1.,mix(.6,.04,pud),max(damp,pud)); sAO=mix(sAO,1.,pud); sRef=clamp(f*mix(uWet>.5?damp*.62:0.,1.,pud)*1.15,0.,.92); }`;
export function surface(params, o) {
  const m = new THREE.MeshStandardMaterial({ roughness: .8, metalness: 0, ...params }); m.name = o.name; m.defines = { STANDARD: '', LIVEAO: 'sAO', ...(surface.dry ? { DRYREF: '' } : {}), ...(o.reflects ? { REFLECTS: '' } : {}), ...(o.defines || {}) };
  m.onBeforeCompile = sh => {
    attach(sh); Object.assign(sh.uniforms, o.uniforms || {});
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWN;\n' + (o.vp || '')).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + (o.vn || '')).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (o.vs || '') + '\nvWN=' + (o.wn || 'normalize(mat3(modelMatrix)*objectNormal)') + ';');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWN;\n' + COMMON).replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>\n' + (o.reflects ? WET : '') + (o.fp || ''))
      .replace('#include <color_fragment>', `#include <color_fragment>\nsCol=vec3(.5);sN=vec3(0.,0.,1.);sEm=vec3(0.);sR=.8;sM=0.;sRef=0.;{vec3 V=normalize(cameraPosition-vFogW);\n${o.fs}\n}diffuseColor.rgb=sCol*(.45+.55*sAO);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(sR,.045,1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=sM;')
      .replace('#include <normal_fragment_maps>', 'normal=normalize(mat3(viewMatrix)*normalize(sT*sN.x+sB*sN.y+sW*max(sN.z,.2)));').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=sEm;')
      .replace('#include <lights_fragment_end>', (o.reflects ? 'radiance*=1.-smoothstep(0.,.10,sRef);reflectedLight.directSpecular/=1.+max(reflectedLight.directSpecular.r,0.)*.55;\n' : '') + '#include <lights_fragment_end>').replace('#include <opaque_fragment>', '#include <opaque_fragment>' + (o.reflects ? '\ngl_FragColor.a=1.-sRef;' : ''));
  };
  m.customProgramCacheKey = () => 's_' + o.name; return m;
}
// ---------------------------------------------------------------- rooms behind the shop windows, one for each trade on the signs
export const SHOPS = ['Bageriet', 'Cykelhuset', 'Salon Klip', 'Café Nord', 'Blomster', 'Boghandel', 'Optik', 'Vinhuset', 'Apotek', 'Sko & Tøj', 'Isenkram', 'Kaffebar', 'Frugt & Grønt', 'Legetøj', 'Lamper', 'Tøjhuset'];
// ---------------------------------------------------------------- walls and roofs
const FACADE = /* glsl */`
 float mt=floor(vMt.x+.5),seed=vMt.y,nfl=vMt.z,s1=vS.x,s2=vS.y,s3=vS.z,s4=vS.w; vec3 wp=vFogW; sW=normalize(vWN); sT=abs(sW.y)>.995?vec3(1.,0.,0.):normalize(cross(vec3(0.,1.,0.),sW)); sB=cross(sW,sT); vec3 base=vCol.rgb*vCol.rgb; base=mix(vec3(dot(base,vec3(.33,.5,.17))),base,mix(.73,.57,uNight))*1.10;
 float al=dot(wp,sT),up=dot(wp,sB),v=vU.y-2.; vec2 q=vec2(al,up),qx=dFdx(q),qy=dFdy(q); // every slope is taken here, so the branches below stay real branches on Direct3D
 float aw=abs(qx.x)+abs(qy.x)+abs(qx.y)+abs(qy.y);
 if(mt>8.5){ // roofs: 9 red tile, 10 dark tile, 11 felt, 12 sheet metal with standing seams, 13 glass (roof lights, solar panels, balcony fronts)
   int l=mt<9.5?3:mt<10.5?(s3<.55?3:4):10; vec4 t=tcg(l,q,qx,qy); vec3 nn=tng(l,q,qx,qy); sN=vec3(nn.xy*(l==3?1.1:.6),1.); sCol=base*t.rgb*2.*(.82+.36*nf(q*.35+seed)); sR=t.a;
   if(mt>12.5){ float g=bx(.03,.97,fract(al/1.04),aw)*bx(.02,.98,fract(up/1.7),aw); sCol=mix(vec3(.11),base*.42,g); sR=mix(.5,.06,g); sM=.55*g; sN=ZN; }
   else if(mt>11.5){ float sm=smoothstep(.035+aw,.035-aw,abs(fract(al/.52)-.5)); sCol=base*(.80+.25*nf(q*.3+seed))*(1.-.35*sm); sR=.40; sM=.5; sN=ZN; }
   else if(l==10){ bool f=sW.y<.4; sCol=(f?base:sCol)*(.8+.3*nf(q*.2)); if(f) sN=ZN; }
   else { vec2 c=vec2(al/3.6+s1,up/3.3+s2),i=floor(c),f=(fract(c)-.5)*vec2(3.6,3.3); if(n1(i+seed)<.16){ float d=max(abs(f.x)-.42,abs(f.y)-.62),fr=smoothstep(aw,-aw,d),gl=smoothstep(aw,-aw,d+.07); sCol=mix(sCol,vec3(.10),fr); sR=mix(sR,.08,gl); sEm+=gl*uNight*step(.55,n1(i+seed+.7))*vec3(1.,.62,.30)*1.1; } }
 } else {
   float ub=vU.x,fh=vP.x,bw=vP.y,va=vP.z,blank=mod(vP.w,2.),ev=nfl*fh+.62; bool sh0=mod(vP.w,4.)>1.5,flats=mod(vP.w,8.)>3.5,old=vP.w>7.5,brick=mt<1.5,hall=!flats&&(mt>6.5&&mt<7.5||mt>2.5&&mt<3.5);
   float aa=max(abs(qx.y)+abs(qy.y),abs(qx.x)+abs(qy.x))*.75+.002,fi=floor(v/fh),far=smoothstep(.02,.14,aa),day=1.-min(uNight*2.,1.);
   int l=brick||mt>4.5&&mt<5.5?0:mt<2.5||mt>7.5?1:mt<4.5?2:9; vec4 t=tcg(l,q,qx,qy); vec3 nn=tng(l,q,qx,qy); if(l==0&&aa<.012){ q-=vec2(dot(V,sT),dot(V,sB))/max(dot(V,sW),.35)*(.8-nn.z)*.014; t=tcg(l,q,qx,qy); nn=tng(l,q,qx,qy); } sN=vec3(nn.xy*(l==0?1.25:l==9?1.3:.7)*(1.-far),1.); vec3 tx=mix(t.rgb*2.,vec3(l==0?.90:.97),far*.9); sCol=l==0?mix(base*tx,vec3(.33,.31,.28),mix(clamp(t.a*7.7-6.3,0.,1.),.15,far)*.72):base*tx; sR=t.a;
   float gr=nf(vec2(al*.45,v*.12)+seed); sCol*=(.86-.10*day+(.26+.18*day)*gr)*(1.+day*.10*vec3(s1-.5,.4*(s2-.5),.5-s1)); // each house its own tone
   // day glass shows what stands opposite: sky above the roofs, sunlit walls below
   vec3 gsky=vec3(0.); if(day>0.&&aa<.9){ vec3 R=reflect(-V,sW); float lim=clamp((21.-wp.y)*.045,.10,.75)*(.70+.6*s2),op=max(dot(-sW,uSun),0.),g4=1.-max(dot(V,sW),0.); g4*=g4; gsky=mix(mix(uHorA*.16,vec3(.62,.40,.24)*op,op*.75),mix(uMidA,uHorB,.35)*1.05,smoothstep(-.05,.05,R.y-lim))*day*(.115+.85*g4*g4); }
   float wA=0.,dark=0.,bay=floor(ub),per=6.+floor(s2*2.99),bk=mod(bay+floor(s3*2.),per); bool stair=false;
   if(flats||hall){ // blocks from the fifties on, sheds and halls: sections of slightly different age with a joint between, a plinth, a band under the roof
     float sn=flats?per*2.:3.,jx=fract(ub/sn)*sn*bw,ph=flats?.62:.50,pl=smoothstep(ph+aa,ph-aa,v),eh=flats?.24:.75,ed=bx(ev-eh,ev+.02,v,aa)*(flats||mt>6.5?1.:0.); sCol*=.89+.22*ih(vec2(floor(ub/sn),seed),21.); dark+=.5*bx(-.01,.035,jx,aa)*step(.6,ub)+.5*smoothstep(ev-eh-.6,ev-eh,v)*step(v,ev-eh);
     sCol=mix(sCol,vec3(.19,.185,.18)*(.8+.4*gr),pl); sCol=mix(sCol,flats?mix(vec3(.52,.51,.47),vec3(.12),step(.55,s4)):vPan,ed*.95); sN.xy*=1.-max(pl,ed);
     stair=flats&&blank<.5&&nfl>1.5&&abs(bk-floor(per*.5))<.1; }
   if(old){ if(s3>.52&&v<fh-.12&&blank<.5){ sCol=(s4<.45?vec3(.47,.46,.43):s4<.65?vec3(.26,.29,.32):vec3(.075,.08,.088))*(.86+.2*gr); sN.xy*=.3; } // a ground floor of its own, a string course, a cornice
     float band=bx(fh-.16,fh+.02,v,aa)*step(.35,s1),co=bx(ev-.34,ev+.1,v,aa); sCol=mix(sCol,mix(sCol*1.25,vec3(.46,.43,.37),step(.5,s2)*.7),band); sCol=mix(sCol,mix(sCol*1.2,vec3(.52,.49,.43),step(.4,s4)*.6),co); dark+=.55*bx(ev-.52,ev-.34,v,aa); }
   sCol*=mix(.55,1.,smoothstep(-.1,.42,v)*.45+.55*smoothstep(.0,1.6,v+gr));
   if(blank<.5&&fi>=0.&&fi<nfl){
     float cx=(fract(ub)-.5)*bw,cy=v-fi*fh,ww=vWin.x,wh=vWin.y,si=vWin.z,cr=vWin.w,fr=vFc.a,keep=1.,asym=0.; vec2 id=vec2(bay,fi); vec3 fc=vFc.rgb; bool sh=sh0&&fi<.5;
     if(flats){ // seven rhythms from one table: width on even and odd bays, what lies between the windows (1 a band of panels, 2 a panel under each, 3 the floor as a band), the glazing bars
       vec4 F=FW[int(va+.5)]; ww=min(mod(bay,2.)<.5?F.x:F.y,bw-.4); asym=step(ww,1.5); cr=F.w;
       float pm=F.z<.5?0.:F.z<1.5?bx(si-.02,si+wh+.02,cy,aa):F.z<2.5?bx(.10,si-.05,cy,aa)*smoothstep(aa,-aa,abs(cx)-ww*.5):bx(fh-.26,fh+.01,cy,aa); sCol=mix(sCol,(F.z>2.5?vec3(.47,.46,.43):vPan)*(.85+.25*gr),pm);
       if(stair){ cy=mod(v+fh*.5,fh); id.y=floor((v+fh*.5)/fh)+40.; ww=1.2; asym=0.; keep=step(v+fh*.5,nfl*fh); if(v<fh*.5+.9){ cy=v; id.y=0.; keep=step(v,2.62); ww=1.12; si=.06; wh=2.2; cr=3.; } } }
     float r=n1(id*1.7+seed*.31),r2=n1(id*2.3+seed*.77+4.);
     if(sh){ ww=bw-.34;wh=fh-1.05;si=.36;fr=.06;cr=0.;fc=s4<.5?vec3(.05,.055,.06):vec3(.16,.13,.10); if(r2<.16){ww=1.3;si=.06;wh=2.35;} }
     else if(old&&fi<.5&&r2<.13&&!sh0){ ww=1.05;si=.05;wh=2.35;cr=3.; }
     float hx=ww*.5,x=abs(cx),y=cy-si,win=smoothstep(aa,-aa,max(x-hx,max(-y,y-wh)))*keep;
     if(!sh&&cr<2.5&&(old||flats)){ float sl=smoothstep(aa,-aa,max(x-hx-.08,abs(y+.04)-.045))*keep; sCol=mix(sCol,vec3(.39,.37,.34),sl*.9); dark+=(.4*smoothstep(aa,-aa,max(x-hx-.08,abs(y+.14)-.05))+.3*gr*smoothstep(.09,.0,abs(x-hx))*smoothstep(-1.2,-.1,y)*step(y,-.09))*keep; // stone sill, and on brick an arch of standing bricks
       if(brick&&old){ float ar=smoothstep(aa,-aa,max(x-hx-.06,abs(y-wh-.12)-.12)); sCol=mix(sCol,base*mix(.52,.80,mix(smoothstep(.06,.2,abs(fract(cx/.075)-.5)),.7,far)),ar); } }
     wA=win; if(win>0.){
       float on=step(sh?.28:mt>3.5&&mt<5.5?.56:.66,n1(id*3.1+seed*1.3))*(sh?max(uNight,.30*step(.5,s4+s1*.3)):uNight),qv=ih(id+vec2(seed,2.),7.); vec3 lc=sh?mix(vec3(1.,.74,.44),vec3(.9,.92,1.),step(.7,s1)):qv>.92?vec3(.40,.56,.80):mix(vec3(1.,.55,.22),vec3(1.,.80,.56),r2)*(.38+1.25*qv*qv);
       if(aa>.12){ // far off: a dark pane, or a lit one
         float w=win*(cr>2.5?.6:1.); vec3 pane=mix(vec3(.06,.065,.07),fc,cr<.5?.10:.28)+day*(sh?.17:.05*step(.35,r)); sCol=mix(sCol,pane,w*.92); sR=mix(sR,.22,w*.8); sEm+=(on*lc*(sh?.62:.72)+gsky*(.25+.75*r2))*w; dark*=1.-w; }
       else {
         vec3 vt=vec3(dot(V,sT),dot(V,sB),max(dot(V,sW),.08)),S=vec3(dot(uSun,sT),dot(uSun,sB),dot(uSun,sW)); vec2 pr=clamp(vt.xy/vt.z,-3.,3.),g=vec2(cx,y)-pr*.11*(1.-far),e=vec2(hx-abs(g.x),min(g.y,wh-g.y)); // set back into the wall
         float reveal=smoothstep(-aa,aa,max(abs(g.x)-hx,max(-g.y,g.y-wh))),fm=1.-smoothstep(fr-aa,fr+aa,min(e.x,e.y)),shd=1.; fm=max(fm,max(smoothstep(.033+aa,.033-aa,cr<.5?abs(asym>.5?g.x-hx*.30:abs(g.x)-hx*(sh?.0:.36)):cr<1.5?abs(g.x):9.),smoothstep(.03+aa,.03-aa,cr>.5&&cr<2.5?abs(g.y-wh*(cr<1.5?.64:.72)):9.)));
         if(S.z>.02){ vec2 so=S.xy/S.z*.11; shd=1.-smoothstep(-aa,aa,max(abs(cx+so.x)-hx,y+so.y-wh)); }
         // the room behind: a back wall, ceiling light, curtains
         vec2 rm=vec2(cx,y)-pr*(sh?2.6:1.5); float cur=sh?0.:smoothstep(hx*.52,hx*.62,abs(g.x))*step(.35,r),gk=0.,hg=clamp(g.y/wh,0.,1.); vec3 room=mix(vec3(.20,.17,.14),vec3(.34,.32,.30),r2)*(.30+.55*clamp(rm.y/wh,0.,1.))*(.8+.8*step(.5,fract(rm.x*.43+r*7.))*step(rm.y,wh*.55)),cuc=mix(vec3(.55,.52,.47),vec3(.37,.31,.29),step(.8,qv)),goods=vec3(0.),lg=vec3(0.);
         if(sh){ // the shop: things on show right behind the glass, shelves on the back wall
           float rw=(abs(va-3.)<.2?3.+4.*mod(floor(ub/2.),2.):mod(va+5.*floor(ub/2.),16.)); int kind=rw<10.5?int(rw+.5):rw<11.5?3:int(rw-.5);
           vec2 bb=vec2(fract(ub/2.)*2.*bw-pr.x*2.6+40.,rm.y+si-.36); float fz=(y+si+.02)/max(-(rm.y-y)/2.6,1e-3),ys=y+si-.36,sdd=mod(seed+floor(ub*.5)*3.,97.)*.61,h1=ih(id,41.),lod=max(log2(aa*SHK),0.),kl=float(kind)*3.; vec2 sw=SHW[kind];
           vec4 tb=textureLod(uShop,vec3((bb.x+sdd)/sw.x,(bb.y+.5)/3.5,kl),lod),tm=textureLod(uShop,vec3((bb.x+pr.x*1.25+sdd)/sw.y,(ys-pr.y*1.35+.5)/3.5,kl+1.),lod); vec2 gq=vec2(cx,ys)-pr*.42; gq.x=(h1>.5?-gq.x:gq.x)-(h1-.5)*.3; vec4 tf=textureLod(uShop,vec3(clamp(gq.x/SHF+.5,.003,.997),(gq.y+.5)/3.5,kl+2.),lod);
           tb.rgb*=tb.rgb; tm.rgb*=tm.rgb; tf.rgb*=tf.rgb; float kf=min(tf.a*2.,1.); goods=tm.rgb*(1.-kf)+tf.rgb; gk=max(min(tm.a*2.,1.),kf)*(1.-far); room=tb.rgb; lg=1.2*(tb.rgb/max(max(tb.r,max(tb.g,tb.b)),.04)*tb.a+tm.rgb/max(max(tm.r,max(tm.g,tm.b)),.04)*max(tm.a*2.-1.,0.)+tf.rgb/max(max(tf.r,max(tf.g,tf.b)),.04)*max(tf.a*2.-1.,0.));
           if(rm.y<y&&fz<2.6){ vec2 fq=vec2(bb.x+pr.x*(2.6-fz),fz); room=mix(vec3(.23,.17,.115),vec3(.30,.29,.27),step(.5,s3))*(.78+.22*step(.5,fract(floor(fq.x*2.6)*.5+floor(fq.y*2.6)*.5)))*(1.-.18*fz); lg*=0.; }
           room*=(.62+.5*clamp(rm.y/wh,0.,1.)); }
         vec3 inside=mix(room*(sh?.62:.35),cuc*(.6+.4*hg),cur*.8); inside=mix(inside,goods*1.5,gk*.92);
         vec3 em=on*lc*(room*3.1*(1.-cur)+cur*.62*(.55+.6*hg))*(sh?.52:1.25)*(1.-gk*.75)+gk*on*lc*goods*1.5; if(sh){ em+=day*inside*(.30+.22*step(.4,s4))+lg*(day*.55+on*2.6)*(1.-reveal); }
         float gl=1.-fm; if(cr>2.5){ gl*=step(wh*.62,g.y); inside=mix(ware(ih(id+vec2(seed,6.),8.))*1.4*shd,inside,gl); }
         vec3 wc=mix(mix(inside*.55,fc*mix(.55,1.,shd),fm),sCol*.42,reveal); float nr=win*(1.-reveal),gg=gl*nr;
         sCol=mix(sCol,wc,win); sN=mix(sN,ZN,nr); sR=mix(sR,mix(.55,.05,gl),nr); sM=.42*gg*(1.-cur*.35)*(1.-.6*day); sEm+=em*gg+gsky*gg*(1.-.4*cur)*(.45+1.1*n1(id+seed)); dark*=1.-win; } }
     if(sh){ float fb=fh-.61,fa=bx(fb,fh-.10,cy,aa),sq=ih(vec2(floor(ub/2.),seed),61.),rw=(abs(va-3.)<.2?3.+4.*mod(floor(ub/2.),2.):mod(va+5.*floor(ub/2.),16.)); vec2 tu=vec2((fract(ub/2.)-.5)*2.*bw/4.4+.5,clamp(1.-(cy-fb)/.51,0.,1.)); float tx2=(tu.x>.01&&tu.x<.99&&sq<.93&&bw>2.1&&far<.95)?textureGrad(uSign,vec2(tu.x,(rw+tu.y)/16.),vec2(qx.x/4.4,qx.y/8.16),vec2(qy.x/4.4,qy.y/8.16)).r:0.; // the board over the shop, with its name
       int sk=int(sq*8.); vec3 sg=sk<2?base*.92:SGN[sk],lt=sk==3||sk<2&&dot(base,vec3(.4))>.42?vec3(.03):sk==4?vec3(.23,.03,.03):sk==2&&s1<.35?vec3(.55,.38,.12):vec3(.78,.76,.70); float li=ih(vec2(floor(ub/2.),seed),62.); sN=mix(sN,ZN,fa); sCol=mix(sCol,mix(sg,lt,tx2),fa*.95); sEm+=fa*uNight*(li>.86?vec3(1.,.86,.66)*(sk==3||sk==4?.30*(1.-tx2):tx2*.95):li>.60?mix(sg,lt,tx2)*vec3(1.,.80,.55)*.22*exp(-(fh-.1-cy)*2.):vec3(0.)); } // one in seven is lit from within, one in four has small lamps over it, the rest are dark
   }
   sCol*=1.-min(dark,.8); if(blank<.5&&fi>=0.&&fi<nfl)sAO=mix(sAO,1.,wA);
 }
`;
function signs() { const W = SHOPS, c = document.createElement('canvas'); c.width = 512; c.height = 1024; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 512, 1024); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; W.forEach((t, i) => { const k = i % 5; x.font = `${[700, 400, 600, 700, 500][k]} ${[44, 46, 42, 38, 42][k]}px ${k === 1 || k === 3 ? 'Georgia,"Times New Roman",serif' : 'Archivo,Arial,sans-serif'}`; try { x.fontStretch = k === 4 ? 'expanded' : 'normal'; x.letterSpacing = k === 3 ? '4px' : k === 0 ? '-1px' : '0px'; } catch { } if (k === 3 || k === 4) t = t.toUpperCase(); x.fillText(t, 256, i * 64 + 35, 490); }); const t = new THREE.CanvasTexture(c); t.flipY = false; t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace; return t; }
// how near the plain balconies of the town make way for the built ones (js/detail.js sets it, in the egg's metres)
export const RELIEF = { value: 0 };
// each of these materials is made once per set of textures, so that its program can be asked for before the town is there (early.js)
export const cityMat = T => T.uTc._city ??= surface({}, { name: 'city', uniforms: { ...T, uSign: { value: signs() }, uRelief: RELIEF }, vp: 'uniform vec2 uEgg;uniform float uRelief;attribute vec2 aU;attribute vec4 aM;attribute vec4 aC;varying vec2 vU;flat varying vec4 vMt;flat varying vec4 vCol;flat varying vec4 vS,vP,vWin,vFc;flat varying vec3 vPan;float hv(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}', vn: 'objectNormal=normal*vec3(.08,.02,.08);', wn: 'normalize(normal)', vs: `vU=aU*.02;float fine=step(63.5,aM.x),bal=step(31.5,aM.x-64.*fine);vMt=vec4(aM.x-64.*fine-32.*bal,aM.y,mod(aM.z,32.),aM.w);vCol=aC;if(fine>.5&&fract(aM.y*.61803)<modelMatrix[3].y*-100.)transformed=vec3(0.);if(bal>.5){vec2 q=aU*.1-2700.-cameraPosition.xz;float a=dot(q,uEgg),e=dot(uEgg,uEgg)>.5?length(vec2(a>0.?a*.4:a*1.5,q.x*uEgg.y-q.y*uEgg.x)):length(q);if(e<uRelief)transformed=vec3(0.);vU=vec2(.5,900.);}{float sd=aM.y,fl=floor(aM.w+.5),m=floor(vMt.x+.5),s1=hv(vec2(sd,1.7)),s2=hv(vec2(sd,5.3)),s4=hv(vec2(sd,12.9)),code=mod(floor(fl/32.),4.),bw=max(aC.a*255.*.02,.6),fh=code<.5?3.2:code<1.5?2.9:4.2,va=mod(floor(fl/4.),8.)+8.*step(127.5,fl),shop=mod(floor(fl/2.),2.);bool flats=va>.5&&shop<.5,old=(m<2.5||m>7.5)&&!flats;
vS=vec4(s1,s2,hv(vec2(sd,9.1)),s4);vP=vec4(fh,bw,va,mod(fl,2.)+2.*shop+(flats?4.:0.)+(old?8.:0.));float pq=hv(vec2(sd,3.3));vPan=pq<.40?vec3(.58,.57,.53):pq<.54?vec3(.30,.33,.35):pq<.66?vec3(.28,.20,.13):pq<.76?vec3(.19,.25,.21):pq<.86?vec3(.30,.13,.09):vec3(.13,.13,.14);
vec4 w=vec4(1.12*(s1<.33?.90:s1>.72?1.12:1.),s2<.3?1.38:s2>.72?1.78:1.55,s2>.72?.74:.88,1.);vec4 fc=vec4(s2<.80?vec3(.80,.80,.77):s2<.88?vec3(.10,.16,.12):vec3(.09,.09,.10),.075);
if(m==3.){w=vec4(bw*.74,1.45,.85,0.);fc.rgb=s2<.5?vec3(.62):vec3(.11);}else if(m==4.){w=vec4(bw-.10,fh-.34,.17,2.);fc=vec4(.13,.14,.15,.05);}else if(m==5.){w=vec4(bw*.46,fh-.75,.35,0.);fc.rgb=vec3(.05);}else if(m==6.){w.xyz=vec3(.8,.7,1.1);}else if(m==7.){w=vec4(bw*.8,.9,fh-1.5,0.);fc.rgb=vec3(.15);}
if(flats){w=vec4(1.35,1.35,.92,.25);fc=vec4(s4<.80?vec3(.78,.78,.75):s4<.88?vec3(.22,.13,.07):vec3(.10,.10,.11),.06);}else if(old&&bw<2.1)w.x=min(w.x,bw*.5);vWin=w;vFc=fc;}`, fp: 'varying vec2 vU;flat varying vec4 vMt;flat varying vec4 vCol;flat varying vec4 vS,vP,vWin,vFc;flat varying vec3 vPan;const vec3 ZN=vec3(0.,0.,1.),SGN[8]=vec3[8](vec3(0.),vec3(0.),vec3(.013),vec3(.62,.61,.57),vec3(.56,.49,.35),vec3(.016,.085,.048),vec3(.018,.034,.075),vec3(.20,.022,.025));const vec4 FW[8]=vec4[8](vec4(1.35,1.35,0.,.25),vec4(2.05,.92,0.,.25),vec4(1.7,1.7,1.,.25),vec4(1.35,1.35,0.,.25),vec4(1.6,.72,0.,.25),vec4(1.04,1.04,2.,2.),vec4(1.9,1.9,3.,.25),vec4(1.9,1.2,0.,.25));uniform sampler2D uSign;uniform highp sampler2DArray uShop;vec4 tcg(int l,vec2 m,vec2 a,vec2 b){float k=1./MET[l];return textureGrad(uTc,vec3(m*k,float(l)),a*k,b*k);} vec3 tng(int l,vec2 m,vec2 a,vec2 b){float k=1./MET[l];vec4 t=textureGrad(uTn,vec3(m*k,float(l)),a*k,b*k);sAO=t.a;return vec3(t.xy*2.-1.,t.z);}const vec2 SHW[15]=vec2[15](' + SHOPW.map(w => `vec2(${w[0].toFixed(2)},${w[1].toFixed(2)})`).join(',') + ');const float SHF=' + SHOPF.toFixed(2) + ',SHK=' + (104 * T.uShop.value.image.width / 448).toFixed(1) + ';', fs: FACADE });
export const CITY = { fineR: 330, W: null, B: null, landR: 330 }; // metres from the camera to the near edge of a 300 m cell within which the small roof and wall parts are drawn. A number for the quality tiers to set
// rows of numbers that grow: nf floats and nb bytes each
class Rows { constructor(nf, nb, cap) { this.nf = nf; this.nb = nb; this.n = 0; this.f = new Float32Array(nf * cap); this.b = new Uint8Array(nb * cap); }
  add() { const { nf, nb, n } = this; if ((n + 1) * nf > this.f.length) { const f = new Float32Array(this.f.length * 2), b = new Uint8Array(this.b.length * 2); f.set(this.f); b.set(this.b); this.f = f; this.b = b; } return this.n++; }
  done() { const { nf, nb, n } = this; this.f = this.f.slice(0, n * nf); this.b = this.b.slice(0, n * nb); return this; } }
// what js/detail.js wants to know of the house fronts, read back from their corners: nothing more has to come down the line
// walls W: f ax az bx bz (left to right as the street sees it) y0 eave gable-top low bay-width, b class(what passes in front, data/city.py) style seed floors flags r g b bays
// balconies B: f left x z right x z bottom top, middle at the wall x z; b glass r g b seed
function fronts(c, pos, uv, mm, ix, A, v, W, B) {
  const end = c.f || c.c, C = A.C; let q = -1, open = 0; // q: the wall that the next piece may go on with
  for (let t = 0; t < end;) { const a = ix[t], st = mm[a * 4]; if (st > 31) { porchOf(t); t += 24; q = -1; continue; } if (st > 8) { t += 3; q = -1; continue; } const b = ix[t + 1], d = ix[t + 2], e = ix[t + 5]; t += 6; const z = mm[a * 4 + 2], cl = z >> 5; if (!cl) { q = -1; continue; }
    const u0 = uv[a * 2] * .02, u1 = uv[b * 2] * .02, lo = uv[a * 2 + 1] * .02 - 2, y0 = pos[a * 3 + 1] * .02 - lo, h0 = pos[e * 3 + 1] * .02 - y0, h1 = pos[d * 3 + 1] * .02 - y0, sd = mm[a * 4 + 1], fl = mm[a * 4 + 3];
    if (q >= 0 && u0 > .01 && Math.abs(open - u0) < .03 && W.b[q * 9 + 2] === sd && W.b[q * 9 + 4] === fl) { const o = q * 9; W.f[o + 2] = pos[b * 3] * .08; W.f[o + 3] = pos[b * 3 + 2] * .08; W.f[o + 5] = Math.min(W.f[o + 5], h1); W.f[o + 6] = Math.max(W.f[o + 6], h0, h1); W.f[o + 7] = Math.max(W.f[o + 7], lo); W.b[o + 8] = Math.min(255, Math.round(u1)); open = u1; continue; }
    if (u0 > .01) { q = -1; continue; } q = W.add(); open = u1; const o = q * 9, f = W.f, k = W.b, w4 = (v + a) * 4; f[o] = pos[a * 3] * .08; f[o + 1] = pos[a * 3 + 2] * .08; f[o + 2] = pos[b * 3] * .08; f[o + 3] = pos[b * 3 + 2] * .08; f[o + 4] = y0; f[o + 5] = Math.min(h0, h1); f[o + 6] = Math.max(h0, h1); f[o + 7] = lo; f[o + 8] = C[w4 + 3] * .02; k[o] = cl; k[o + 1] = st; k[o + 2] = sd; k[o + 3] = z & 31; k[o + 4] = fl; k[o + 5] = C[w4]; k[o + 6] = C[w4 + 1]; k[o + 7] = C[w4 + 2]; k[o + 8] = Math.min(255, Math.round(u1)); }
  function porchOf(t) { const a = ix[t], b = ix[t + 1], d = ix[t + 2], o = B.add() * 8, k = B.n * 5 - 5, w4 = (v + a) * 4, f = B.f; f[o] = pos[a * 3] * .08; f[o + 1] = pos[a * 3 + 2] * .08; f[o + 2] = pos[b * 3] * .08; f[o + 3] = pos[b * 3 + 2] * .08; f[o + 4] = pos[a * 3 + 1] * .02; f[o + 5] = pos[d * 3 + 1] * .02; f[o + 6] = uv[a * 2] * .1 - 2700; f[o + 7] = uv[a * 2 + 1] * .1 - 2700; B.b[k] = mm[a * 4] === 45 ? 1 : 0; B.b[k + 1] = C[w4]; B.b[k + 2] = C[w4 + 1]; B.b[k + 3] = C[w4 + 2]; B.b[k + 4] = mm[a * 4 + 1]; } // front, two cheeks and the slab: eight triangles
}
// the same for one part of a tile (js/tiles.js), whose corners count from its own middle
CITY.read = c => { const W = new Rows(9, 9, 256), B = new Rows(8, 5, 8); fronts({ c: c.f || c.c, f: 0 }, c.pos, c.uv, c.mm, c.ix, { C: c.C }, 0, W, B); W.done(); for (let i = 0; i < W.n * 9; i += 9) { W.f[i] += c.x; W.f[i + 1] += c.z; W.f[i + 2] += c.x; W.f[i + 3] += c.z; } return W; };
// a cell lies in the list along a Hilbert line of 8 x 8 blocks: the stretch between the first and the last block that a camera sees is all that is drawn of it. Returns the stretch in S, false when nothing shows
const PL = new Float32Array(24), S = [0, 0], HX = [], HZ = []; { for (let d = 0; d < 64; d++) { let x = 0, y = 0, t = d; for (let s = 1; s < 8; s *= 2) { const rx = 1 & t >> 1, ry = 1 & (t ^ rx); if (!ry) { if (rx) { x = s - 1 - x; y = s - 1 - y; } const q = x; x = y; y = q; } x += s * rx; y += s * ry; t >>= 2; } HX.push(x); HZ.push(y); } }
function planes(cam) { const a = cam.projectionMatrix.elements, b = cam.matrixWorldInverse.elements; for (let i = 0; i < 4; i++) { const m = b[i * 4], n = b[i * 4 + 1], o = b[i * 4 + 2], p = b[i * 4 + 3], x = a[0] * m + a[4] * n + a[8] * o + a[12] * p, y = a[1] * m + a[5] * n + a[9] * o + a[13] * p, z = a[2] * m + a[6] * n + a[10] * o + a[14] * p, w = a[3] * m + a[7] * n + a[11] * o + a[15] * p; PL[i] = w + x; PL[4 + i] = w - x; PL[8 + i] = w + y; PL[12 + i] = w - y; PL[16 + i] = w + z; PL[20 + i] = w - z; } }
export function stretch(cam, x0, z0, side, mg, y0, y1) { planes(cam); const h = side / 2, cy = (y0 + y1) / 2, hy = (y1 - y0) / 2 + 1; let a = -1, b = -1; for (let d = 0; d < 64; d++) { const e = h + mg[d], x = x0 + (HX[d] + .5) * side, z = z0 + (HZ[d] + .5) * side; let on = true; for (let i = 0; i < 24 && on; i += 4) if (PL[i] * x + PL[i + 1] * cy + PL[i + 2] * z + PL[i + 3] + Math.abs(PL[i]) * e + Math.abs(PL[i + 1]) * hy + Math.abs(PL[i + 2]) * e < 0) on = false; if (on) { if (a < 0) a = d; b = d; } } S[0] = a; S[1] = b; return a >= 0; }
export const HILB = [HX, HZ, S];
// which stretch of a cell's list is drawn. c: e, g, m (data/city.py), k: its corner, side: of one of its 8 x 8 blocks. (Also for the tiles)
export function cellHooks(m, c, ce, r, side = 37.5) {
  const ge = m.geometry, b = c.b, dr = ge.drawRange, big = (a, b) => { const p = a ? c.e[a - 1] : 0; dr.start = p; dr.count = c.e[b] - p || -1; };
    m.onBeforeRender = (_, __, cam) => { const e = cam.matrixWorld.elements, k = c.f ? Math.max(0, Math.min(1, (Math.hypot(e[12] - ce[0], e[14] - ce[2]) - r * .7 - CITY.fineR + 75) / 70)) : 1; m.matrixWorld.elements[13] = -.01 * k; if (!stretch(cam, c.k[0], c.k[1], side, c.m, b[1], b[4])) { dr.start = 0; dr.count = -1; } else if (k >= 1 || !(c.g[S[1]] > (S[0] ? c.g[S[0] - 1] : 0))) big(S[0], S[1]); else { dr.start = S[0] ? c.e[S[0] - 1] : 0; dr.count = c.f + c.g[S[1]] - dr.start; } };
    m.onBeforeShadow = (_, __, ___, cam) => { if (stretch(cam, c.k[0], c.k[1], side, c.m, b[1], b[4])) big(S[0], S[1]); else { dr.start = 0; dr.count = -1; } };
}
// lean: a phone. Every part of town has its own buffers and they go to the chip when that part is first seen, not before; the page then lets its own copy go
export function buildCity(J, T, scene, lean) {
  ph('build: city');
  const A = J.A, mat = cityMat(T), g = new THREE.Group(), drop = function () { this.array = null; }; delete J.A; const w = new Rows(9, 9, 1 << 14), bl = new Rows(8, 5, 1 << 13);
  CITY.from = []; for (const c of J.world.cells) { CITY.from.push([w.n, bl.n]); // (from: with which wall and which balcony each part begins)
    const n = c.n, v = c.v, pos = new Int16Array(n * 3), uv = new Uint16Array(n * 2), mm = A.M.slice(v * 4, (v + n) * 4), ix = n > 65535 ? new Uint32Array(c.c) : new Uint16Array(c.c); { const { px, py, pz, u, v: w, i } = A; for (let k = 0, q = v, a = 0, b = 0; k < n; k++, q++) { pos[a++] = px[q]; pos[a++] = py[q]; pos[a++] = pz[q]; uv[b++] = u[q]; uv[b++] = w[q]; } for (let k = 0, q = c.i; k < c.c; k++) ix[k] = i[q++]; }
    fronts(c, pos, uv, mm, ix, A, v, w, bl);
    if (c.f) for (let k = c.f; k < c.c; k++) mm[ix[k] * 4] |= 64; // the corners of small parts carry a mark, so that they can go house by house
    const ge = new THREE.BufferGeometry(), at = { position: new THREE.BufferAttribute(pos, 3), normal: new THREE.BufferAttribute(new Int8Array(A.N.buffer.slice(v * 4, (v + n) * 4)), 4, true), aU: new THREE.BufferAttribute(uv, 2), aM: new THREE.BufferAttribute(mm, 4), aC: new THREE.BufferAttribute(A.C.slice(v * 4, (v + n) * 4), 4, true) }; for (const k in at) { ge.setAttribute(k, at[k]); if (lean) at[k].onUpload(drop); } ge.setIndex(new THREE.BufferAttribute(ix, 1)); if (lean) ge.index.onUpload(drop); ge.setDrawRange(0, c.c); const b = c.b, ce = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], r = Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2 + 2; ge.boundingSphere = new THREE.Sphere(new THREE.Vector3(ce[0] / .08, ce[1] / .02, ce[2] / .08), r / .08); const m = new THREE.Mesh(ge, mat); m.scale.set(.08, .02, .08); m.layers.enable(6); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); m.userData.c = ce; m.userData.r = r; cellHooks(m, c, ce, r); g.add(m); } // a far cell is drawn without its chimneys, eaves, dormers and balconies. They go one house after another over 70 m: the share that is gone goes to the shader as a hundredth of that in metres of height
  CITY.W = w.done(); CITY.B = bl.done(); scene.add(g); return { group: g, mat };
}
// ---------------------------------------------------------------- ground, quays, water
export class Land {
  constructor(J) { const g = J.world.grid; this.g = g; this.streets = J.streets; J.streets = null; this.br = J.bridge; this.y = Float32Array.from(g.y); this.wm = Float32Array.from(g.wm, v => v / 9); const d = new Uint16Array(g.w * g.h * 2), hf = THREE.DataUtils.toHalfFloat; for (let i = 0; i < g.w * g.h; i++) { d[i * 2] = hf(this.y[i]); d[i * 2 + 1] = hf(this.wm[i]); } const t = this.tex = new THREE.DataTexture(d, g.w, g.h, THREE.RGFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; U.uHgt.value = t; U.uGrid.value.set(g.x0, g.z0, g.s, 0); U.uPic.value.set(J.world.pic.x0, J.world.pic.z0, J.world.pic.size); }
  h(x, z) { const g = this.g, u = Math.max(0, Math.min(g.w - 1.001, (x - g.x0) / g.s)), v = Math.max(0, Math.min(g.h - 1.001, (z - g.z0) / g.s)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * g.w + i, y = this.y; return (y[k] * (1 - a) + y[k + 1] * a) * (1 - b) + (y[k + g.w] * (1 - a) + y[k + g.w + 1] * a) * b; }
}
const GROUND_FN = /* glsl */`
// the slopes of q are taken once at the top of main and handed down, so that no picture is read by its own slope inside a branch: Direct3D keeps such branches as branches and translates far faster
vec2 gDx,gDy; vec4 gts(int l,vec2 m,float s){float k=1./MET[l];return textureGrad(uTc,vec3(m*k,float(l)),gDx*(k*s),gDy*(k*s));} vec4 gtc(int l,vec2 m){return gts(l,m,1.);} vec3 gtn(int l,vec2 m){float k=1./MET[l];vec4 t=textureGrad(uTn,vec3(m*k,float(l)),gDx*k*1.6,gDy*k*1.6);sAO=t.a;sH=t.z;return vec3(t.xy*2.-1.,t.z);} float gCf,gCw;
// smooth noise on whole numbers only, safe on every chip
float gN(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(ih(i,3.),ih(i+vec2(1.,0.),3.),f.x),mix(ih(i+vec2(0.,1.),3.),ih(i+vec2(1.,1.),3.),f.x),f.y); }
void asphalt(vec2 q,vec2 xz){ vec4 t=gts(5,q,1.9),t2=gts(11,q,1.3); vec3 n=gtn(5,q); float cd=length(vFogW-cameraPosition),ck=.18+.55*smoothstep(5.,18.,cd); t.rgb=mix(t.rgb,vec3(.40),ck); // the grain goes quiet with distance, so that nothing glitters as you drive
 float f=nf(xz*.21),pt=smoothstep(.62,.66,nf(xz*.055+30.)),big=gN(xz*.031+7.); // stretches laid in different years
 sCol=vec3(.132,.131,.133)*mix(vec3(1.10,1.07,1.01),vec3(.86),min(uNight*1.6,1.))*t.rgb*t2.rgb*5.4*(.84+.34*f)*mix(1.,.74,pt)*mix(.76,1.22,smoothstep(.30,.70,big)); sR=clamp(t.a+(t2.a-.5)*.55+.06*uNight,.40,1.); sN=vec3(n.xy*.95*(1.-ck),1.); }
// what traffic and weather do to a street. d: metres in from the kerb, nr: 1 near the eye, 0 far off
void driven(vec2 xz,float d,float aa,float nr){ float lane=gN(xz*.11+3.),in_=smoothstep(7.6,5.6,d);
 float w=(exp(-pow(abs((d-1.05)*2.1),2.))+exp(-pow(abs((d-2.65)*2.1),2.)))*in_*(.55+.55*lane); sCol*=1.-.27*w; sR-=.20*w; sN.xy*=1.-.45*w; // wheel tracks, polished dark
 float mid=exp(-pow(abs((d-1.85)*1.8),2.))*in_; sCol*=1.+.16*mid*(1.-lane); // the strip between them stays pale
#ifndef LOWQ
 if(nr>0.){ float oil=smoothstep(.60,.82,gN(xz*.85+11.))*mid*nr; sCol*=1.-.34*oil; sR-=.22*oil; // oil drips
  float cf=gCf,cw=gCw; float seam=smoothstep(1.5,.4,abs(cf)/max(cw,.0012))*smoothstep(.12,.02,aa)*step(.42,gN(xz*.021+5.))*nr; sCol*=1.-.48*seam; sR-=.26*seam; // tar seams
  vec2 pc=floor(xz/17.); float h1=ih(pc,5.); if(h1<.34&&d>.5){ float h2=ih(pc,6.),h3=ih(pc,7.); vec2 c=xz-pc*17.-vec2(3.+11.*h2,3.+11.*h3); vec2 hs=h1<.17?vec2(.42+.5*h3,1.6+3.6*h2):vec2(1.6+3.6*h3,.42+.5*h2); float e=max(abs(c.x)-hs.x,abs(c.y)-hs.y); float pin=smoothstep(aa,-aa,e); sCol*=mix(1.,h2<.55?.76:1.17,pin*nr)*(1.-.30*nr*smoothstep(.05+aa,.008,abs(e))); sN.xy*=1.-.3*pin; } // trenches dug and filled again
  vec2 mc=floor(xz/23.); float m1=ih(mc,8.); if(m1<.5&&d>1.2){ vec2 c=xz-mc*23.-vec2(4.+15.*ih(mc,9.),4.+15.*ih(mc,10.)); float r=length(c),cov=smoothstep(.31+aa,.31-aa,r)*nr; if(r<1.2){ float rib=step(.5,fract(r*9.))*step(.4,fract(atan(c.y,c.x+1e-5)*1.91)); sCol*=1.-.22*nr*smoothstep(.75,.33,r)*step(.31,r); sCol=mix(sCol,vec3(.060,.052,.046)*(.7+.6*rib),cov); sCol*=1.-.6*cov*smoothstep(.022+aa,.006,abs(r-.275)); sR=mix(sR,.52,cov); sM=.55*cov; sN.xy*=1.-cov; } } } // manhole covers
#endif
}
// the way along a kerb, snapped to the nearest of four compass lines so that it holds still
float along(vec2 xz,vec2 g){ vec2 a=abs(g); return a.x*a.y>.354?(g.x*g.y>0.?xz.x-xz.y:xz.x+xz.y)*.7071:a.x>a.y?xz.y:xz.x; }
void slabs(vec2 q,vec2 xz){ vec4 t=gtc(6,q); vec3 n=gtn(6,q); vec2 g=q/2.5*vec2(4.,3.); float r=floor(g.x); g.y+=mod(r,2.)*.5; vec2 id=floor(g),c=fract(g); float tone=ih(id,1.),e=min(min(c.x,1.-c.x)*.625,min(c.y,1.-c.y)*.833),aw=abs(gDx.x)+abs(gDy.x)+abs(gDx.y)+abs(gDy.y);
 sCol=vec3(.165,.161,.156)*(1.14-.14*uNight)*t.rgb*2.*(.78+.4*nf(xz*.3))*(.83+.32*tone)*(tone>.93?1.20:1.)*mix(vec3(.97,1.,1.03),vec3(1.05,1.,.94),ih(id,2.)); // every slab its own tone, a new one here and there
 sCol*=1.-.30*smoothstep(.006+aw*.8,.001,e)*clamp(.030/(aw+.004),0.,1.)*smoothstep(.6,.2,aw); // joints that still read from across the street
#ifndef LOWQ
 { vec2 sc=floor(xz/.31); float gh=ih(sc,4.); sCol*=1.-.45*step(.972,gh)*smoothstep(.13,.06,length(fract(xz/.31)-.5-.2*(vec2(ih(sc,5.),ih(sc,6.))-.5)))*smoothstep(.1,.02,aw); } // old chewing gum
#endif
 sR=t.a; sN=vec3(n.xy*1.2,1.); }
vec2 deep(int l,vec2 q,float k){ vec3 v=cameraPosition-vFogW; if(dot(v,v)<320.){ gtn(l,q); q-=vec2(dot(v,sT),dot(v,sB))/max(dot(v,sW),.6)*clamp(.62-sH,-.4,.6)*k; } return q; }
void setts(vec2 q,vec2 xz){ q=deep(7,q,.024); vec4 t=gts(7,q,1.7); t.rgb=mix(t.rgb,vec3(.34),.22); vec3 n=gtn(7,q); float big=gN(xz*.045+31.),worn=smoothstep(.30,.66,gN(xz*.16+5.)); sCol=vec3(.185,.182,.180)*mix(vec3(1.10,1.06,1.0),vec3(1.),uNight)*t.rgb*2.*(.8+.35*nf(xz*.27))*mix(.80,1.16,big); sR=t.a*mix(1.,.50,worn*smoothstep(.85,.70,t.a)); sN=vec3(n.xy*1.5*smoothstep(26.,5.,length(vFogW-cameraPosition)),1.); } // stones worn to a shine where people walk
void grass(vec2 q,vec2 xz){ vec4 t=gtc(8,q),t2=gts(8,q*.23+.4,.23); vec3 n=gtn(8,q); float dry=nf(xz*.035+3.); sCol=mix(vec3(.072,.094,.040),vec3(.118,.108,.062),smoothstep(.48,.74,dry)*.7)*mix(t.rgb,t2.rgb,.45)*2.*(.66+.62*nf(xz*.13)); if(uNight<.6){ vec3 v=normalize(cameraPosition-vFogW); float g=1.-max(v.y,0.),b=max(dot(-normalize(v.xz+1e-4),normalize(uSun.xz)),0.); 
#ifdef LOWQ
 float m=t2.g;
#else
 float m=ns(xz*.42+7.);
#endif
 sCol*=mix(vec3(.80,.92,.76),vec3(1.40,1.34,.98),m)*(1.+.30*g*g*g+.55*b*b*g); }
 { float sc=xz.x*.94+xz.y*.34,aw=abs(gDx.x*.94-gDx.y*.34)+abs(gDy.x*.94-gDy.y*.34); sCol*=1.+.13*(smoothstep(-.3,.3,sin(sc*4.6))-.5)*smoothstep(.5,.15,aw); // mown in stripes
#ifndef LOWQ
  float dC=length(vFogW-cameraPosition); if(dC<48.){ float k=smoothstep(48.,22.,dC); vec2 dc=floor(xz/.12),df=fract(xz/.12)-.5; float cl=smoothstep(.50,.78,gN(xz*.10+17.)); sCol*=mix(1.,.78+.44*ih(dc,2.),k*.6); sCol=mix(sCol,vec3(.50,.50,.42),k*.85*step(1.-.07*cl,ih(dc,7.))*smoothstep(.34,.16,length(df))); sCol=mix(sCol,vec3(.05,.085,.03),k*.35*smoothstep(.55,.75,gN(xz*1.4+3.))); } // blades, daisies and clover
#endif
 }
 sR=.95; sN=vec3(n.xy*.5,1.); }`;
export function landMats(T) { if (T.uTc._land) return T.uTc._land; const mask = { uMask: { value: null }, uMaskOn: { value: 0 } };
  const mat = surface({}, { name: 'ground', reflects: true, uniforms: { ...T, ...mask }, fp: 'uniform sampler2D uMask;uniform float uMaskOn;' + GROUND_FN, fs: /* glsl */`
    vec2 xz=vFogW.xz,u=picUv(xz); vec2 lw=landAt(xz); bool in_=uGrid.w>1.5e5?max(abs(xz.x-cameraPosition.x),abs(xz.y-cameraPosition.z))<uPic.z*.5-134.:u.x>.002&&u.x<.998&&u.y>.002&&u.y<.998; vec4 a=texture2D(uGA,u),gb4=texture2D(uGB,u); float mk=texture2D(uMask,u).r; if(!in_)a=vec4(0.,1.,step(.5,lw.y),1.); vec3 sd=(a.rgb*2.-1.)*8.; if(!in_)sd=vec3(-8.,lw.y<.5?4.:-4.,lw.y>.5?4.:-4.);
    if(sd.b>.0||(uMaskOn>.5&&in_&&mk>.5)) discard;
    sW=normalize(vWN); sT=vec3(1.,0.,0.); sB=vec3(0.,0.,-1.); float aa=fwidth(xz.x)+fwidth(xz.y)+.02; float yd=in_?gb4.b:0.; vec2 q=vec2(xz.x,-xz.y); gDx=dFdx(q); gDy=dFdy(q); vec2 dx=dFdx(xz),dy=dFdy(xz),g2=vec2(dFdx(sd.r),dFdy(sd.r)); float mF=in_?(a.a-.5)*3.:1.5,mZ=in_?gb4.a:.5; vec2 g3=vec2(dFdx(mF),dFdy(mF));
#ifndef LOWQ
 gCf=gN(xz*.06+19.)-.5; gCw=fwidth(gCf)+1e-5;
#endif

    // yards and back courts
    float patchy=nf(xz*.06+11.); float opn=in_?gb4.g:1.; if(yd>.4+.3*(patchy-.5)||(opn>.90+.12*(patchy-.5)&&lw.x>13.)){ grass(q,xz); sCol*=vec3(.95,.95,1.); } else { vec4 t=gtc(10,q); sCol=vec3(.185,.180,.172)*t.rgb*2.*(.7+.55*patchy); sR=.93; sN=vec3(gtn(10,q).xy*.5,1.); if(patchy>.56){ asphalt(q,xz); sCol*=1.25; } }
    if(sd.g>-.1){ vec3 c0=sCol; grass(q,xz); float e=smoothstep(-aa*.5,aa*.5,sd.g+.25*(ns(xz*1.7)-.5)); sCol=mix(sCol,vec3(.115,.098,.070)*(.7+.6*ns(xz*3.)),.55*smoothstep(.9,.1,sd.g+.6*(ns(xz*.8)-.5))); sCol=mix(c0,sCol,e); }
    float cu=0.; if(sd.r>-3.2){ float dC=length(vFogW-cameraPosition),nr=smoothstep(95.,32.,dC); float det=dx.x*dy.y-dx.y*dy.x; vec2 gw=abs(det)>1e-10?vec2(dy.y*g2.x-dx.y*g2.y,dx.x*g2.y-dy.x*g2.x)/det:vec2(1.,0.); gw=normalize(gw+1e-6); float al=along(xz,gw);
      if(sd.r<0.){ if(sd.g<.6){ if(sd.r>-.75||sd.r<-2.75) setts(q,xz); else slabs(q,xz); } cu=bx(-.22,-.02,sd.r,aa*.5)*smoothstep(150.,60.,dC); }
      else { asphalt(q,xz); driven(xz,sd.r,aa,nr); sCol*=1.-.45*bx(0.,.40,sd.r,.12);
        if(abs(mF)<.4||mZ>.52){ float ap=aa*.45+.004,pa=0.,worn=(.50+.50*smoothstep(.22,.62,nf(xz*.9)))*(.72+.28*smoothstep(.2,.5,gN(xz*.23+41.))); // paint: a broken centre line, and striped crossings at the lights. Worn where the wheels go
          if(mZ>.52){ float sr=fract(sd.r); pa=smoothstep(.5,.5+ap*.5+.02,mZ)*smoothstep(.5-ap,.5+ap,abs(sr-.5)*2.)*smoothstep(.10,.30,sd.r)*mix(1.,.5,smoothstep(.25,.6,ap)); }
          else { vec2 gm=abs(det)>1e-10?vec2(dy.y*g3.x-dx.y*g3.y,dx.x*g3.y-dy.x*g3.x)/det:vec2(1.,0.); float gl=length(gm);
          if(mZ>.34&&sd.r>1.1){ float lm=along(xz,normalize(gm+1e-6)); pa=smoothstep(.055+ap,.055-ap,abs(mF))*smoothstep(.33+ap*.2,.33-ap*.2,abs(fract(lm/10.)-.5)*2.-.0)*min(1.,.11/(ap+.055))*smoothstep(.36,.46,mZ); } }
          pa*=worn*(.4+.6*nr); sCol=mix(sCol,vec3(.50,.495,.48),pa*.88); sR=mix(sR,.55,pa); sN.xy*=1.-.6*pa; }
        float gb=bx(.03,.55,sd.r,.12)*nr; if(gb>.01){ float dn=smoothstep(.30,.72,gN(xz*.085+2.)); sCol=mix(sCol,vec3(.25,.23,.19)*(.6+.8*gN(xz*6.)),.40*gb*dn); // grit washed into the gutter
#ifndef LOWQ
          vec2 lc=floor(xz/.085); float lf=step(1.-.34*dn*dn,ih(lc,13.))*gb*smoothstep(.07,.015,aa); sCol=mix(sCol,mix(vec3(.26,.16,.05),vec3(.44,.36,.10),ih(lc,14.))*(.55+.7*ih(lc,15.)),lf); // and last year's leaves
#endif
          vec2 gp=vec2((fract(al/17.)-.5)*17.,sd.r-.25); float gr=smoothstep(aa,-aa,max(abs(gp.x)-.27,abs(gp.y)-.17)); sCol*=1.-.42*nr*exp(-dot(gp*vec2(.7,1.5),gp*vec2(.7,1.5))*1.6); if(gr>0.){ float sl=step(.5,fract(gp.x/.07))*step(abs(gp.y),.13); sCol=mix(sCol,mix(vec3(.010),vec3(.070,.066,.060),sl),gr); sR=mix(sR,.5,gr); sM=.5*gr*sl; sN.xy*=1.-gr; } } } // a gully every few houses, dark where the water runs to it
      float ks=fract(al/1.25),kj=smoothstep(.014+aa*.5,.002,min(ks,1.-ks)*1.25)*smoothstep(.12,.03,aa); vec3 kc=vec3(.255,.25,.243)*(.74+.44*ih(vec2(floor(al/1.25),2.),9.))*(.88+.24*gN(xz*5.))*(1.-.6*kj); // kerb stones, each its own grey, with joints
      sCol=mix(sCol,kc,cu*.92); sN=mix(sN,vec3(0.,0.,1.),cu); float kf=bx(-.035,.055,sd.r,aa*.5)*smoothstep(110.,40.,dC); sCol=mix(sCol,kc*mix(.30,1.12,smoothstep(-.25,.35,dot(gw,normalize(uSun.xz+1e-4)))*(1.-uNight)),kf*.9); } // its face towards the street, in sun or in shade
    sCol*=1.-.50*(1.-uNight*.6)*smoothstep(-1.9,-.05,sd.b)*smoothstep(3.,0.,abs(sd.b)); // houses darken the ground at their feet
    float gut=sd.r>0.?.02+.10*smoothstep(1.6,.2,sd.r):-.05; if(uWet<.5) gut=sd.r>0.?-.05+.17*smoothstep(1.5,.25,sd.r)*smoothstep(0.,.12,sd.r):-.16; // by day the water left over lies in the gutter
    wetten(xz,gut-(sd.g>(uWet<.5?-.5:.2)||yd>(uWet<.5?.3:.5)?.5:0.),V);
    if((sd.g>-.05&&sd.r<.0)||yd>.45) sRef=0.;` });
  const qm = surface({ side: THREE.DoubleSide }, { name: 'quay', uniforms: T, fs: 'sW=normalize(vWN)*(gl_FrontFacing?1.:-1.);sT=normalize(cross(vec3(0.,1.,0.),sW));sB=vec3(0.,1.,0.);vec2 q=vec2(dot(vFogW,sT),vFogW.y);vec4 t=tc(2,q);sCol=vec3(.25,.245,.235)*t.rgb*2.*mix(.32,1.,smoothstep(.15,1.1,vFogW.y+nf(q)*.5));sCol*=mix(1.,.7,step(.93,fract(q.y*1.4)));sR=.85;sN=vec3(tn(2,q).xy*.5,1.);' });
  const wm = surface({}, { name: 'water', reflects: true, uniforms: T, fp: WAVES, fs: /* glsl */`sW=vec3(0.,1.,0.);sT=vec3(1.,0.,0.);sB=vec3(0.,0.,-1.);vec2 p=vFogW.xz;float d=length(vFogW-cameraPosition);vec2 g=waves(p,d,uTime);sN=vec3(g,1.);
    vec2 u=picUv(p);vec4 a=texture2D(uGA,u);float in_=step(max(abs(u.x-.5),abs(u.y-.5)),.498),sh=in_>.5?(a.b*2.-1.)*8.:8.; // metres out from the shore or the quay
    float lap=.35+.25*sin(uTime*.7+p.x*.13+p.y*.17),fo=1.-smoothstep(.0,.55+lap,sh+.7*(ns(p*3.1+uTime*.25)-.5)); fo*=smoothstep(.30,.62,ns(p*7.3-uTime*vec2(.3,.2))*.6+ns(p*17.)*.4)*smoothstep(90.,25.,d);
    sCol=mix(vec3(.030,.052,.044),vec3(.010,.026,.031),smoothstep(0.,7.,sh))*(1.-.6*uNight);sCol=mix(sCol,vec3(.42,.43,.41)*(1.-.45*uNight),fo*.55);sR=mix(mix(.10,.34,smoothstep(10.,260.,d)),.8,fo);
    float nv=max(dot(V,normalize(vec3(sN.x,1.,-sN.y))),0.);sRef=clamp(.022+.978*pow(1.-nv,4.8),0.,.88)*(1.-fo*.8);sAO=1.;` });
  return T.uTc._land = { mat, mask, qm, wm }; }
// one sheet of land from the corner (i, j) of the grid of heights, up to 64 cells a side (72 in blocks of nine), laid out along the Hilbert line in 8 x 8 blocks; null: all of it under water
const NM = new Array(64).fill(0);
export function landPiece(land, mat, i, j, cw0 = 64, ch0 = 64) {
  const g = land.g;
    const w = Math.min(cw0, g.w - 1 - i), h = Math.min(ch0, g.h - 1 - j), W = w + 1, bs = Math.max(cw0, ch0) > 64 ? 9 : 8, fs = bs > 8 ? 3 : 4, fb = bs > 8 ? 3 : 2, SB = bs * g.s; let dry = false, y0 = 1e9, y1 = -1e9; const P = [], N = [], I = []; for (let b = 0; b <= h; b++) for (let a = 0; a <= w; a++) { const k = (j + b) * g.w + i + a, y = land.y[k]; if (land.wm[k] < .95) dry = true; y0 = Math.min(y0, y); y1 = Math.max(y1, y); P.push(g.x0 + (i + a) * g.s, y, g.z0 + (j + b) * g.s); const l = land.y[k - 1] ?? y, r = land.y[k + 1] ?? y, u = land.y[k - g.w] ?? y, d = land.y[k + g.w] ?? y; const nx = (l - r) / (2 * g.s), nz = (u - d) / (2 * g.s), q = 1 / Math.hypot(nx, 1, nz); N.push(nx * q, q, nz * q); } if (!dry) return null;
    const E = [], F = []; for (let d = 0; d < 64; d++) { const a0 = HX[d] * bs, b0 = HZ[d] * bs; for (let b = b0; b < Math.min(h, b0 + bs); b++) for (let a = a0; a < Math.min(w, a0 + bs); a++) { const o = b * W + a; I.push(o, o + W, o + 1, o + 1, o + W, o + W + 1); } E.push(I.length); }
    // far off a sixteenth of the squares does: a second sheet a little lower than the lowest point around, so that no street sinks into it
    const n0 = I.length, b0 = P.length / 3, cw = Math.ceil(w / fs), ch = Math.ceil(h / fs); for (let b = 0; b <= ch; b++) for (let a = 0; a <= cw; a++) { const A = Math.min(w, a * fs), B = Math.min(h, b * fs); let y = 1e9; for (let q = -3; q < 4; q++) for (let p = -3; p < 4; p++) y = Math.min(y, land.y[Math.max(0, Math.min(g.h - 1, j + B + q)) * g.w + Math.max(0, Math.min(g.w - 1, i + A + p))]); const k = (B * W + A) * 3; P.push(P[k], y - .1, P[k + 2]); N.push(N[k], N[k + 1], N[k + 2]); }
    for (let d = 0; d < 64; d++) { for (let b = HZ[d] * fb; b < Math.min(ch, HZ[d] * fb + fb); b++) for (let a = HX[d] * fb; a < Math.min(cw, HX[d] * fb + fb); a++) { const o = b0 + b * (cw + 1) + a; I.push(o, o + cw + 1, o + 1, o + 1, o + cw + 1, o + cw + 2); } F.push(I.length); }
    const ge = new THREE.BufferGeometry(); ge.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); ge.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); ge.setIndex(I); const m = new THREE.Mesh(ge, mat), dr = ge.drawRange, x0 = g.x0 + i * g.s, z0 = g.z0 + j * g.s, hw = w * g.s / 2, hh = h * g.s / 2; m.receiveShadow = true; m.renderOrder = 2; m.layers.enable(6);
    m.onBeforeRender = (_, __, cam) => { if (!stretch(cam, x0, z0, SB, NM, y0, y1)) { dr.start = 0; dr.count = -1; return; } const e = cam.matrixWorld.elements, far = Math.hypot(Math.max(0, Math.abs(e[12] - x0 - hw) - hw), Math.max(0, Math.abs(e[14] - z0 - hh) - hh)) > CITY.landR, T = far ? F : E, a = S[0] ? T[S[0] - 1] : far ? n0 : 0; dr.start = a; dr.count = T[S[1]] - a || -1; };
    return m;
}
export function buildLand(J, T, land, scene) {
  ph('build: land');
  const g = land.g, { mat, mask, qm, wm } = landMats(T);
  mat.side = THREE.FrontSide; const grp = new THREE.Group(), CH = 64; // sheets of 768 m, laid out along the Hilbert line in 8 x 8 blocks of 96 m
  for (let j = 0; j < g.h - 1; j += CH) for (let i = 0; i < g.w - 1; i += CH) { const m = landPiece(land, mat, i, j); if (m) grp.add(m); }
  { // country beyond the map, so that the land does not end in the sea: the outermost row of heights drawn outwards, but not where the fjord leaves the picture
    const P = [], N = [], I = [], cx = g.x0 + (g.w - 1) * g.s / 2, cz = g.z0 + (g.h - 1) * g.s / 2, E = []; for (let i = 0; i < g.w; i++) E.push([i, 0]); for (let j = 1; j < g.h; j++) E.push([g.w - 1, j]); for (let i = g.w - 2; i >= 0; i--) E.push([i, g.h - 1]); for (let j = g.h - 2; j >= 0; j--) E.push([0, j]);
    E.forEach(([i, j], n) => { const k = j * g.w + i, x = g.x0 + i * g.s, z = g.z0 + j * g.s, y = land.y[k]; P.push(x, y, z, cx + (x - cx) * 1.75, y + 4, cz + (z - cz) * 1.75); N.push(0, 1, 0, 0, 1, 0); if (n && land.wm[k] < .5 && land.wm[E[n - 1][1] * g.w + E[n - 1][0]] < .5) { const o = n * 2; I.push(o - 2, o, o - 1, o - 1, o, o + 1); } });
    const ge = new THREE.BufferGeometry(); ge.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); ge.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); ge.setIndex(I); const m = new THREE.Mesh(ge, mat); m.frustumCulled = false; m.renderOrder = 2; grp.add(m); }
  scene.add(grp);
  // granite quays
  const P = [], N = [], I = []; for (const [x0, z0, x1, z1] of J.world.quay) { const l = Math.hypot(x1 - x0, z1 - z0); if (l < .05) continue; const st = Math.max(1, Math.ceil(l / 24)); for (let k = 0; k < st; k++) { const ax = x0 + (x1 - x0) * k / st, az = z0 + (z1 - z0) * k / st, bx = x0 + (x1 - x0) * (k + 1) / st, bz = z0 + (z1 - z0) * (k + 1) / st, nx = -(bz - az) / l * st, nz = (bx - ax) / l * st, o = P.length / 3; P.push(ax, -2, az, bx, -2, bz, bx, land.h(bx, bz) + .02, bz, ax, land.h(ax, az) + .02, az); for (let q = 0; q < 4; q++) N.push(nx, 0, nz); I.push(o, o + 1, o + 2, o, o + 2, o + 3); } }
  const qg = new THREE.BufferGeometry(); qg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); qg.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); qg.setIndex(I);
  const qw = new THREE.Mesh(qg, qm); qw.receiveShadow = true; qw.layers.enable(6); scene.add(qw);
  // the fjord

  const wa = new THREE.Mesh(new THREE.PlaneGeometry(9000, 7000).rotateX(-Math.PI / 2), wm); wa.position.y = .15; wa.renderOrder = 3; scene.add(wa);
  // painted dashes on the other streets
  { const P = [], I = []; for (const [x0, z0, x1, z1] of J.things.dash) { const l = Math.hypot(x1 - x0, z1 - z0) || 1, nx = -(z1 - z0) / l * .06, nz = (x1 - x0) / l * .06, o = P.length / 3, a = land.h(x0, z0) + .05, b = land.h(x1, z1) + .05; P.push(x0 - nx, a, z0 - nz, x0 + nx, a, z0 + nz, x1 + nx, b, z1 + nz, x1 - nx, b, z1 - nz); I.push(o, o + 1, o + 2, o, o + 2, o + 3); } const ge = new THREE.BufferGeometry(); ge.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); ge.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); ge.setIndex(I); const m = new THREE.Mesh(ge, new THREE.MeshStandardMaterial({ color: 0xb9b8b2, roughness: .7, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 })); m.receiveShadow = true; m.renderOrder = 4; m.name = 'dash'; scene.add(m); }
  return { mat, mask, water: wa, group: grp, quay: qw };
}
export { GROUND_FN, L, makeTextures };
