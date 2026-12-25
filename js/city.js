// The real city: 7,000 buildings, the ground they stand on, streets, quays and the fjord, all from map data.
import * as THREE from '../lib/three.module.min.js';
import { U, attach } from './gfx.js';
import { makeTextures, METRES, L } from './tex.js';
export async function loadCity(url, onP) {
  const res = await fetch(url), total = +res.headers.get('content-length') || 7.6e6, rd = res.body.getReader(), ch = []; let got = 0; for (; ;) { const { done, value } = await rd.read(); if (done) break; ch.push(value); got += value.length; onP?.(Math.min(1, got / total)); }
  const { gz } = JSON.parse(await new Blob(ch).text()), raw = Uint8Array.fromBase64 ? Uint8Array.fromBase64(gz) : Uint8Array.from(atob(gz), c => c.charCodeAt(0)); const blob = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).blob();
  const buf = await blob.arrayBuffer(), n = new DataView(buf).getUint32(0, true), J = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))); let o = 4 + n; const A = {};
  for (const a of J.arrays) { const u = new Uint8Array(buf, o, a.n); o += a.n; if (a.t === 'u8') A[a.k] = u; else if (a.t === 'd16') { const m = a.n / 2, r = new Int16Array(m); let s = 0; for (let i = 0; i < m; i++) { s = (s + (u[i] | u[m + i] << 8)) & 65535; r[i] = s; } A[a.k] = r; } else { const m = a.n / 4, r = new Uint32Array(m); let s = 0; for (let i = 0; i < m; i++) { s = (s + (u[i] | u[m + i] << 8 | u[2 * m + i] << 16 | u[3 * m + i] << 24)) | 0; r[i] = s; } A[a.k] = r; } }
  J.A = A; return J;
}
export function image(url) { return fetch(url).then(r => r.blob()).then(b => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })).then(b => { const t = new THREE.Texture(b); t.flipY = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t; }); }
// ---------------------------------------------------------------- one way to write surfaces
const COMMON = /* glsl */`uniform highp sampler2DArray uTc,uTn; uniform float uTime;
vec3 sCol,sN,sEm; float sR,sM,sRef; vec3 sT,sB,sW;
const float MET[11]=float[11](${METRES.map(m => m.toFixed(2)).join(',')});
float n1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ih(vec2 p,float k){uvec2 q=uvec2(ivec2(floor(p*8.+.5)));uint n=q.x*1597334677u^q.y*3812015801u^uint(k*16.)*2654435769u;n=(n^(n>>16))*2246822519u;n=(n^(n>>13))*3266489917u;n^=n>>16;return float(n>>8)/16777216.;}
vec3 ware(float h){return h<.25?vec3(.44,.37,.27):h<.42?vec3(.30,.085,.055):h<.57?vec3(.055,.10,.18):h<.70?vec3(.05,.048,.045):h<.86?vec3(.36,.22,.08):vec3(.07,.145,.095);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(n1(i),n1(i+vec2(1,0)),f.x),mix(n1(i+vec2(0,1)),n1(i+vec2(1,1)),f.x),f.y);}
float nf(vec2 p){return ns(p)*.55+ns(p*2.13+3.1)*.28+ns(p*4.7+9.)*.17;}
vec4 tc(int l,vec2 m){return texture(uTc,vec3(m/MET[l],float(l)));} vec3 tn(int l,vec2 m){vec3 t=texture(uTn,vec3(m/MET[l],float(l))).xyz;return vec3(t.xy*2.-1.,t.z);}
float bx(float a,float b,float x,float w){return smoothstep(a-w,a+w,x)*(1.-smoothstep(b-w,b+w,x));}
`;
const WET = /* glsl */`
// rain: dark damp stone, and standing water that mirrors the street
void wetten(vec2 xz,float low,vec3 V){ if(uWet<=.01){
#ifdef DRYREF
 sRef=.11*pow(1.-max(dot(V,vec3(0.,1.,0.)),0.),7.);
#endif
 return; } float p=nf(xz*.13+4.)+low; if(uWet<.5) p=mix(p,nf(xz*.43+9.)+low,.38); float pud=smoothstep(uWet<.5?.66:.60,uWet<.5?.80:.70,p)*step(.1,uWet), damp=uWet*(.62+.3*smoothstep(.3,.6,p)); pud*=smoothstep(.12,.3,uWet)*.35+.65*smoothstep(.12,.5,uWet)+.0;
  float nv=max(dot(V,vec3(0.,1.,0.)),0.), f=.035+.965*pow(1.-nv,4.2); sCol*=mix(1.,uWet<.5?.74:.55,max(damp,pud)); sR=mix(sR,mix(.42,.09,pud),max(damp,pud)); sN.xy*=mix(1.,mix(.55,.05,pud),max(damp,pud)); sRef=clamp(f*mix(uWet>.5?damp*.62:0.,1.,pud)*1.15,0.,.92); }`;
export function surface(params, o) {
  const m = new THREE.MeshStandardMaterial({ roughness: .8, metalness: 0, ...params }); m.name = o.name; m.defines = { STANDARD: '', ...(surface.dry ? { DRYREF: '' } : {}), ...(o.reflects ? { REFLECTS: '' } : {}), ...(o.defines || {}) };
  m.onBeforeCompile = sh => {
    attach(sh); Object.assign(sh.uniforms, o.uniforms || {});
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWN;\n' + (o.vp || '')).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + (o.vn || '')).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (o.vs || '') + '\nvWN=' + (o.wn || 'normalize(mat3(modelMatrix)*objectNormal)') + ';');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWN;\n' + COMMON).replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>\n' + (o.reflects ? WET : '') + (o.fp || ''))
      .replace('#include <color_fragment>', `#include <color_fragment>\nsCol=vec3(.5);sN=vec3(0.,0.,1.);sEm=vec3(0.);sR=.8;sM=0.;sRef=0.;{vec3 V=normalize(cameraPosition-vFogW);\n${o.fs}\n}diffuseColor.rgb=sCol;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(sR,.045,1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=sM;')
      .replace('#include <normal_fragment_maps>', 'normal=normalize(mat3(viewMatrix)*normalize(sT*sN.x+sB*sN.y+sW*max(sN.z,.2)));').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=sEm;')
      .replace('#include <lights_fragment_end>', (o.reflects ? 'radiance*=1.-smoothstep(0.,.10,sRef);\n' : '') + '#include <lights_fragment_end>').replace('#include <opaque_fragment>', '#include <opaque_fragment>' + (o.reflects ? '\ngl_FragColor.a=1.-sRef;' : ''));
  };
  m.customProgramCacheKey = () => 's_' + o.name; return m;
}
// ---------------------------------------------------------------- rooms behind the shop windows, one for each trade on the signs
export const SHOPS = ['BAGERI', 'CYKLER', 'FRISØR', 'CAFÉ NORD', 'BLOMSTER', 'BOGHANDEL', 'OPTIK', 'VINHUS', 'APOTEK', 'SKO & TØJ', 'ISENKRAM', 'KAFFEBAR', 'FRUGT & GRØNT', 'LEGETØJ', 'LAMPER', 'TØJHUSET'];
const ROOMS = /* glsl */`
float zA; vec3 zG,zR,zL; float zK;
float zE(float d){return smoothstep(zA,-zA,d);}
float zB(vec2 p,vec2 c,vec2 h){vec2 q=abs(p-c)-h;return zE(max(q.x,q.y));}
float zS(vec2 p,vec2 a,vec2 b,float r){vec2 q=p-a,e=b-a;return zE(length(q-e*clamp(dot(q,e)/dot(e,e),0.,1.))-r);}
void zP(vec3 c,float m){zG=mix(zG,c,m);zK=max(zK,m);}
void zW(vec3 c,float m){zR=mix(zR,c,m);}
vec3 cloth(float h){return h<.18?vec3(.40,.05,.05):h<.34?vec3(.05,.09,.20):h<.48?vec3(.55,.47,.33):h<.60?vec3(.05,.05,.055):h<.72?vec3(.10,.22,.13):h<.84?vec3(.60,.30,.07):h<.93?vec3(.60,.58,.54):vec3(.30,.16,.30);}
vec3 bloom(float h){return h<.22?vec3(.72,.05,.06):h<.42?vec3(.80,.24,.40):h<.60?vec3(.82,.78,.70):h<.76?vec3(.85,.52,.05):h<.88?vec3(.42,.16,.55):vec3(.85,.30,.08);}
// g: a point just behind the glass, m: half way in, b: on the back wall. metres from the middle of the window, up from its sill
void shopIn(int T,vec2 g,vec2 m,vec2 b,vec2 id,float sd,float wh){
  zG=vec3(0.);zK=0.;zL=vec3(0.);float x=g.x+9.,y=g.y,h1=ih(id,41.);
  if(T==0){ // bakery: loaves on wooden shelves
    zR=vec3(.40,.25,.13)*(.85+.15*step(.08,fract(b.x*4.)));zW(vec3(.05,.045,.04),zB(vec2(fract(b.x/1.9)*1.9-.95,b.y),vec2(0.,1.62),vec2(.62,.24)));zW(vec3(.7,.66,.55),zB(vec2(fract(b.x/1.9)*1.9-.95,b.y),vec2(-.1,1.62),vec2(.42,.17))*step(.55,fract(b.y*13.))*step(.3,ih(vec2(floor(b.x*9.),floor(b.y*13.)),4.)));
    if(y<1.36&&y>-.06){float r=floor((y+.06)/.44),v=y+.06-r*.44-.06;vec2 c=vec2(floor(x/.25),r+sd);float h=ih(c,31.),q=(fract(x/.25)-.5)*.25;float lo=zE(length(vec2(q,(v-.075)*(1.05+.8*h)))-.100-.018*h)*step(-.004,v);zP(mix(vec3(.46,.22,.07),vec3(.74,.46,.19),ih(c,32.))*(.75+2.2*v),lo);zP(vec3(.86,.68,.42),lo*step(.66,fract((q+v*.7)*12.))*step(.45,h)*step(.07,v));zP(vec3(.22,.13,.065),zE(abs(v+.022)-.020));}
  }else if(T==1){ // bicycles
    zR=vec3(.52,.51,.48);{vec2 q=vec2((fract(b.x/.82)-.5)*.82,b.y-1.38);float r=length(q);zW(vec3(.05),zE(abs(r-.31)-.022));zW(vec3(.33),zE(abs(r-.05)-.02)+.35*zE(r-.30)*step(.93,cos(atan(q.y,q.x+1e-5)*14.)));}zW(vec3(.30,.27,.22),step(b.y,.42));zW(cloth(ih(vec2(floor(b.x/.34),7.),5.)),zB(vec2((fract(b.x/.34)-.5)*.34,b.y),vec2(0.,.56),vec2(.12,.13)));
    vec2 p=g/min(1.,wh*.5)-vec2((h1-.5)*.25,.03);if(h1>.5)p.x=-p.x;vec3 c=h1<.25?vec3(.62,.05,.04):h1<.5?vec3(.03,.22,.30):h1<.75?vec3(.72,.42,.05):vec3(.10,.30,.16);float w=0.;for(int i=0;i<2;i++){float r=length(p-vec2(i==0?-.52:.52,.335));w=max(w,zE(abs(r-.318)-.021));zP(vec3(.30),zE(r-.31)*.18+zE(r-.035));}zP(vec3(.022),w);for(int i=0;i<2;i++)zP(vec3(.62),zE(abs(length(p-vec2(i==0?-.52:.52,.335))-.292)-.009));
    float f=max(max(zS(p,vec2(-.52,.335),vec2(-.09,.30),.014),zS(p,vec2(-.09,.30),vec2(.35,.74),.020)),max(zS(p,vec2(-.23,.72),vec2(.34,.82),.018),zS(p,vec2(-.09,.30),vec2(-.25,.86),.018)));f=max(f,max(zS(p,vec2(-.52,.335),vec2(-.22,.72),.012),zS(p,vec2(.52,.335),vec2(.33,.90),.018)));zP(c,f);zP(vec3(.04),max(zS(p,vec2(-.36,.88),vec2(-.16,.88),.026),zS(p,vec2(.33,.94),vec2(.20,1.0),.017)));zP(vec3(.36,.34,.31),zE(abs(y+.03)-.035));
  }else if(T==2){ // hairdresser: mirrors with light round them, a chair at each
    zR=vec3(.50,.47,.43);float n=1.25,q=(fract(b.x/n)-.5)*n;zL+=vec3(1.,.86,.66)*.55*(zB(vec2(q,b.y),vec2(0.,1.16),vec2(.36,.53))-zB(vec2(q,b.y),vec2(0.,1.16),vec2(.31,.48)));zW(vec3(.80,.70,.55),zB(vec2(q,b.y),vec2(0.,1.16),vec2(.36,.53)));zW(mix(vec3(.13,.16,.18),vec3(.42,.47,.50),clamp(b.y-.55+q*.6,0.,1.)),zB(vec2(q,b.y),vec2(0.,1.16),vec2(.31,.48)));zW(vec3(.17,.10,.055),zB(vec2(q,b.y),vec2(0.,.50),vec2(.50,.035)));{float k=floor(b.x/.10),u=(fract(b.x/.10)-.5)*.10;zW(mix(vec3(.62,.30,.08),vec3(.10,.30,.36),ih(vec2(k,3.),9.)),zB(vec2(u,b.y),vec2(0.,.60),vec2(.026,.07))*step(.45,ih(vec2(k,5.),9.)));}
    float u=(fract(m.x/n)-.5)*n;vec2 p=vec2(u,m.y);vec3 c=fract(sd*.37)<.5?vec3(.26,.03,.03):vec3(.035,.035,.04);zP(vec3(.45),max(zB(p,vec2(0.,-.12),vec2(.028,.20)),zE(length((p-vec2(0.,-.32))*vec2(1.,4.))-.24)));zP(c,zE(length(max(abs(p-vec2(0.,.42))-vec2(.17,.24),0.))-.055));zP(c*1.7,zE(length(max(abs(p-vec2(0.,.10))-vec2(.24,.035),0.))-.045));zP(c*1.3,zE(length(max(abs(p-vec2(0.,.80))-vec2(.08,.04),0.))-.03));zP(vec3(.5),max(zB(p,vec2(-.28,.27),vec2(.02,.12)),zB(p,vec2(.28,.27),vec2(.02,.12))));
  }else if(T==3){ // cafe: small tables, warm lamps low over them, a bar at the back
    zR=mix(vec3(.21,.115,.065),vec3(.055,.10,.085),step(.5,fract(sd*.29)));{float r=floor(b.y/.34),v=b.y-r*.34;vec2 c=vec2(floor(b.x/.13),r);if(b.y>.72&&b.y<1.72){zW(vec3(.11,.065,.035),zE(abs(v-.02)-.02));zW(mix(vec3(.75,.72,.66),vec3(.10,.17,.10),step(.6,ih(c,6.))),zB(vec2((fract(b.x/.13)-.5)*.13,v),vec2(0.,.04+.05*ih(c,7.)),vec2(.042,.05*ih(c,7.)+.02))*step(.2,ih(c,8.)));}}zW(vec3(.15,.085,.045)*(.7+.3*step(.06,fract(b.x*3.2))),step(b.y,.62));zW(vec3(.46,.36,.24),zE(abs(b.y-.64)-.03));
    vec2 p=vec2(g.x-(h1-.5)*.35,y);zP(vec3(.045),max(zB(p,vec2(0.,.02),vec2(.018,.37)),zB(p,vec2(0.,-.02),vec2(.17,.02))));zP(vec3(.50,.30,.14),zB(p,vec2(0.,.385),vec2(.33,.020)));zP(vec3(.82,.80,.74),max(zB(p,vec2(-.13,.44),vec2(.036,.034)),zB(p,vec2(.15,.44),vec2(.036,.034))));vec3 cc=h1<.5?vec3(.40,.06,.04):vec3(.06,.055,.05);vec2 q=vec2(abs(p.x)-.62,y);zP(cc,max(zB(q,vec2(0.,.10),vec2(.18,.022)),max(zS(q,vec2(.17,.10),vec2(.22,.52),.018),max(zS(q,vec2(.16,.1),vec2(.20,-.3),.013),zS(q,vec2(-.16,.1),vec2(-.20,-.3),.013)))));
    float u=(fract(m.x/.92)-.5)*.92,v=m.y-1.30;zP(vec3(.05),zB(vec2(u,v),vec2(0.,.6),vec2(.006,.5)));float sh=zE(max(abs(u)-.19+v*.75,abs(v-.09)-.09));zP(vec3(.42,.20,.07),sh);zL+=vec3(1.,.62,.26)*(1.1*zE(length(vec2(u,(v+.005)*2.2))-.10)+.55*exp(-(u*u+(v+.10)*(v+.10))*26.)*(1.-sh));
  }else if(T==4){ // flowers in zinc buckets, three steps up
    zR=vec3(.44,.47,.40);{vec2 c=floor(b*7.);float f=ns(b*3.1+sd)+.35*ns(b*11.);zW(mix(vec3(.03,.10,.03),vec3(.11,.24,.07),ih(c,3.)),smoothstep(.62,.80,f)*step(b.y,2.1));}
    if(y<1.42){float r=max(floor(y/.40),0.),v=y-r*.40;r=min(r,2.);v=y-r*.40;vec2 c=vec2(floor((x+r*.15)/.30),r);float q=(fract((x+r*.15)/.30)-.5)*.30,h=ih(c+vec2(0.,sd),33.);vec3 bl=bloom(h);vec2 p=vec2(q,v-.31);vec2 k=floor(vec2(q*26.+40.,v*26.));float hh=ih(k+c*13.,34.);float d=length(p*vec2(1.,.95))-.135-.03*hh;zP(mix(vec3(.05,.14,.035),vec3(.10,.24,.06),hh),zE(max(abs(q)-.10,abs(v-.23)-.08)));zP(mix(bl*(.55+.65*hh),vec3(.06,.16,.04),step(hh,.20)),zE(d));zP(vec3(.36,.38,.39)*(.75+.5*step(0.,q)),zE(max(abs(q)-.075-v*.16,abs(v-.10)-.10)));}
  }else if(T==5){ // books: spines on shelves, new ones on show in front
    zR=vec3(.13,.08,.045);{float r=floor(b.y/.40),v=fract(b.y/.40)*.40,w=.034+.030*ih(vec2(floor(b.x/1.05),r+sd),16.);vec2 c=vec2(floor(b.x/w),r+sd);float h=ih(c,15.);zW(ware(ih(c,17.))*1.25,step(v,.24+.09*h)*step(.03,v)*step(.05,fract(b.x/1.05)));zW(vec3(.70,.60,.36),step(abs(v-.19),.012)*step(.4,h)*step(.05,fract(b.x/1.05))*(1.-smoothstep(.006,.02,zA)));}
    if(y<.92){float r=floor(max(y,0.)/.46),v=y-r*.46;vec2 c=vec2(floor(x/.29),r+sd);float q=(fract(x/.29)-.5)*.29,h=ih(c,35.);vec2 p=vec2(q+v*(ih(c,36.)-.5)*.16,v);zP(ware(h)*1.7+.02,zB(p,vec2(0.,.17),vec2(.088,.135)));zP(vec3(.80,.74,.60),zB(p,vec2(0.,.20),vec2(.055,.022+.02*h)));zP(vec3(.28,.17,.09),zE(abs(v-.012)-.020));}
  }else if(T==6){ // optician: frames in rows on lit panels
    zR=vec3(.60,.61,.60);zL+=vec3(.85,.93,1.)*.20*zB(vec2((fract(b.x/1.3)-.5)*1.3,b.y),vec2(0.,1.1),vec2(.52,.85));{vec2 p=vec2((fract(b.x/.26)-.5)*.26,fract(b.y/.21)*.21-.10);zW(vec3(.07),zE(abs(length(vec2(abs(p.x)-.058,p.y))-.040)-.009)*step(.2,b.y)*step(b.y,1.95));}
    if(y<1.05){float r=floor(max(y,0.)/.35),v=y-r*.35;vec2 c=vec2(floor(x/.33),r+sd);float q=(fract(x/.33)-.5)*.33,h=ih(c,37.);vec3 cc=h<.4?vec3(.03):h<.65?vec3(.32,.13,.04):h<.85?vec3(.55,.38,.10):vec3(.42,.05,.06);zP(vec3(.66,.65,.62),zE(abs(v-.012)-.016));zP(vec3(.55,.62,.66),zE(length(vec2(abs(q)-.076,v-.13))-.050)*.5);zP(cc,max(zE(abs(length(vec2(abs(q)-.076,v-.13))-.056)-.012),zB(vec2(q,v),vec2(0.,.145),vec2(.026,.009))));zP(vec3(.6),zB(vec2(q,v),vec2(0.,.05),vec2(.012,.035)));}
  }else if(T==7){ // wine: bottles standing on shelves, more lying in the rack behind
    zR=vec3(.17,.095,.05);{vec2 c=floor(b/.125),q=(fract(b/.125)-.5)*.125;zW(mix(vec3(.05,.12,.06),vec3(.28,.04,.05),step(.55,ih(c,5.))),zE(length(q)-.046)*step(b.y,1.75));zW(vec3(.55,.42,.22),zE(length(q)-.016)*step(b.y,1.75));zW(vec3(.30,.18,.09),step(.94,fract(b.x/1.0)));}
    if(y<1.42&&y>-.05){float r=floor((y+.03)/.45),v=y-r*.45;vec2 c=vec2(floor(x/.112),r+sd);float q=(fract(x/.112)-.5)*.112,h=ih(c,38.);vec3 cc=h<.34?vec3(.035,.11,.05):h<.62?vec3(.20,.025,.035):h<.84?vec3(.42,.36,.12):vec3(.30,.13,.03);float w=v<.19?.037:v<.26?mix(.037,.013,(v-.19)/.07):.013;float bt=zE(max(abs(q)-w,abs(v-.165)-.165))*step(.07,ih(c,39.));zP(cc*(.7+1.3*step(abs(q+.016),.006)),bt);zP(mix(vec3(.80,.76,.64),vec3(.70,.55,.25),step(.7,ih(c,40.))),bt*step(abs(v-.105),.044));zP(vec3(.52,.08,.06),bt*step(.295,v));zP(vec3(.27,.155,.075),zE(abs(v+.012)-.020));}
  }else if(T==8){ // pharmacy: white shelves, small boxes, a green cross
    zR=vec3(.60,.62,.60);{vec2 p=vec2((fract(b.x/2.4)-.5)*2.4,b.y-1.55);float c=max(zB(p,vec2(0.),vec2(.07,.21)),zB(p,vec2(0.),vec2(.21,.07)));zW(vec3(.03,.42,.16),c);zL+=vec3(.05,.9,.30)*c*.8;}{float r=floor(b.y/.30);vec2 c=vec2(floor(b.x/.12),r);zW(mix(vec3(.75),vec3(.20,.48,.42),step(.6,ih(c,6.))),step(fract(b.y/.30)*.30,.10+.12*ih(c,7.))*step(b.y,1.18)*step(.1,fract(b.x/.12)));}
    if(y<1.1){float r=floor(max(y,0.)/.37),v=y-r*.37;vec2 c=vec2(floor(x/.165),r+sd);float q=(fract(x/.165)-.5)*.165,h=ih(c,42.),hh=.055+.065*h;vec3 cc=ih(c,43.)<.5?vec3(.80,.80,.76):ih(c,43.)<.75?vec3(.22,.50,.40):vec3(.30,.46,.66);float bb=zB(vec2(q,v),vec2(0.,hh+.02),vec2(.066,hh));zP(cc,bb);zP(vec3(.08,.42,.24),bb*step(abs(v-.02-hh*1.2),.014));zP(vec3(.74,.75,.73),zE(abs(v-.008)-.014));}
  }else if(T==9||T==14){ // clothes on a rail, shoes on steps or a figure in the window
    zR=T==9?vec3(.44,.40,.35):vec3(.36,.39,.40);zW(vec3(.62,.66,.68),zB(vec2((fract(b.x/2.3)-.5)*2.3,b.y),vec2(.5,.85),vec2(.26,.80)));
    {float u=m.x+9.,k=floor(u/.105),q=(fract(u/.105)-.5)*.105,h=ih(vec2(k,sd),44.);float lo=.46+.30*h,top=1.50-abs(q)*.5;zP(cloth(ih(vec2(k,sd),45.))*(.60+.55*smoothstep(-.05,.045,q)),step(lo,m.y)*zE(m.y-top)*step(.14,fract(u/2.1)));zP(vec3(.62,.60,.56),max(zE(abs(m.y-1.56)-.013),zB(vec2((fract(u/2.1))*2.1,m.y),vec2(.15,.5),vec2(.013,1.06))));}
    if(T==9){if(y<.60){float r=floor(max(y,0.)/.30),v=y-r*.30;vec2 c=vec2(floor(x/.33),r+sd);float q=(fract(x/.33)-.5)*.33,h=ih(c,46.);vec3 cc=h<.3?vec3(.035):h<.55?vec3(.33,.15,.06):h<.72?vec3(.48,.05,.05):h<.86?vec3(.70,.68,.63):vec3(.10,.16,.28);float tall=step(.62,ih(c,47.))*.10;zP(cc,max(zE(length(vec2(q-.02,(v-.035)*1.9))-.105)*step(.028,v),zE(max(abs(q+.055)-.042,abs(v-.09-tall*.5)-.055-tall*.5))));zP(cc*.4+.02,zB(vec2(q,v),vec2(.0,.024),vec2(.112,.011)));zP(vec3(.50,.47,.42),zE(abs(v-.002)-.013));}}
    else{float q=g.x-(h1-.5)*.5;vec3 cc=cloth(h1),c2=cloth(fract(h1*5.3));float w=y<.62?.13:y<1.02?.11+.05*(y-.62):y<1.28?.17:.0;zP(c2,zB(vec2(abs(q)-.065,y),vec2(0.,.30),vec2(.048,.34)));zP(cc,zE(max(abs(q)-w-.03,abs(y-.93)-.35)));zP(cc*.8,zS(vec2(abs(q),y),vec2(.20,1.22),vec2(.24,.74),.040));zP(vec3(.62,.54,.46),max(zE(length((vec2(q,y-1.47))*vec2(1.2,.9))-.095),zB(vec2(q,y),vec2(0.,1.33),vec2(.035,.07))));zP(vec3(.4),zB(vec2(q,y),vec2(0.,-.02),vec2(.18,.02)));}
  }else if(T==10){ // ironmonger: tools on a board, pots and tins on the shelf
    zR=vec3(.47,.38,.25)*(.9+.1*step(.12,length(fract(b*14.)-.5)));{vec2 c=floor(b/vec2(.30,.56)),q=(fract(b/vec2(.30,.56))-.5)*vec2(.30,.56);float h=ih(c,5.);vec3 hd=h<.5?vec3(.42,.07,.04):vec3(.05,.16,.28);if(b.y>.5&&b.y<1.7){zW(hd,zB(q,vec2(0.,-.06),vec2(.018,.15)));zW(vec3(.09),h<.33?zB(q,vec2(.01,.12),vec2(.09,.032)):h<.66?zE(abs(length(q-vec2(0.,.15))-.045)-.018):zB(q,vec2(.03,.10),vec2(.03,.12)));}}
    if(y<.98){float r=floor(max(y,0.)/.48),v=y-r*.48;vec2 c=vec2(floor(x/.31),r+sd);float q=(fract(x/.31)-.5)*.31,h=ih(c,48.);if(h<.5){vec3 cc=h<.17?vec3(.55,.56,.57):h<.34?vec3(.58,.09,.05):vec3(.05,.16,.22);zP(cc*(.65+.7*smoothstep(-.12,.05,q)),zB(vec2(q,v),vec2(0.,.11),vec2(.105,.085)));zP(cc*1.25,zB(vec2(q,v),vec2(0.,.205),vec2(.115,.012)));zP(vec3(.04),zB(vec2(q,v),vec2(0.,.235),vec2(.022,.018)));}else{vec3 cc=bloom(ih(c,49.));zP(vec3(.52,.53,.53),zB(vec2(q,v),vec2(0.,.12),vec2(.082,.10)));zP(cc,zB(vec2(q,v),vec2(0.,.11),vec2(.082,.055)));}zP(vec3(.26,.18,.11),zE(abs(v-.004)-.018));}
  }else if(T==11){ // greengrocer: fruit in sloping crates
    zR=vec3(.20,.30,.18);{float r=floor(b.y/.36);vec2 c=vec2(floor(b.x/.15),r);zW(mix(vec3(.55,.18,.05),vec3(.50,.45,.16),ih(c,6.)),zB(vec2((fract(b.x/.15)-.5)*.15,fract(b.y/.36)*.36),vec2(0.,.11),vec2(.050,.085))*step(.55,b.y));zW(vec3(.33,.21,.11),step(fract(b.y/.36)*.36,.028));}
    if(y<1.05){float r=floor(max(y,0.)/.35),v=y-r*.35,u=x+r*.23;vec2 c=vec2(floor(u/.48),r+sd);float q=(fract(u/.48)-.5)*.48,h=ih(c,50.);vec3 cc=h<.2?vec3(.85,.34,.03):h<.38?vec3(.62,.05,.035):h<.56?vec3(.34,.50,.08):h<.70?vec3(.85,.66,.08):h<.84?vec3(.17,.05,.18):vec3(.42,.27,.13);vec2 p=vec2(q,v-.10)/.078;p.x+=.5*mod(floor(p.y),2.);vec2 f=fract(p)-.5;float hh=ih(floor(p)+c*9.,51.);zP(cc*.35,zB(vec2(q,v),vec2(0.,.17),vec2(.215,.10)));zP(cc*(.75+.35*hh+.7*max(0.,.25-length(f-vec2(-.15,.18)))),zE((length(f)-.47)*.078)*zB(vec2(q,v),vec2(0.,.17),vec2(.215,.10)));zP(vec3(.48,.32,.17)*(.85+.2*step(.5,fract(v*22.))),zB(vec2(q,v),vec2(0.,.055),vec2(.230,.050)));zP(vec3(.82,.80,.70),zB(vec2(q,v),vec2(.09,.10),vec2(.055,.034)));}
  }else if(T==12){ // toys: a bear, bricks and a ball
    zR=vec3(.42,.50,.54);{float r=floor(b.y/.40);vec2 c=vec2(floor(b.x/.27),r);zW(mix(vec3(.40),bloom(ih(c,6.)),.55)*.7,zB(vec2((fract(b.x/.27)-.5)*.27,fract(b.y/.40)*.40),vec2(0.,.11),vec2(.10,.085*(.5+.6*ih(c,7.))))*step(.38,ih(c,8.)));zW(vec3(.66,.63,.56),step(fract(b.y/.40)*.40,.026));}
    float s=h1<.5?1.:-1.;vec2 p=vec2(g.x*s+.42,y);vec3 br=vec3(.36,.20,.08);zP(br,max(max(zE(length(p-vec2(0.,.20))-.175),zE(length(p-vec2(0.,.47))-.125)),max(zE(length(vec2(abs(p.x)-.10,p.y-.57))-.048),max(zE(length(vec2(abs(p.x)-.17,p.y-.24))-.058),zE(length(vec2(abs(p.x)-.12,p.y-.05))-.072)))));zP(vec3(.62,.44,.24),max(zE(length(p-vec2(0.,.19))-.10),zE(length((p-vec2(0.,.435))*vec2(1.,1.25))-.055)));zP(vec3(.02),max(zE(length(vec2(abs(p.x)-.045,p.y-.50))-.013),zE(length(p-vec2(0.,.455))-.018)));
    {vec2 q=vec2(g.x*s,y),c=floor(q/.15);float t=c.x<-.5||c.x>2.5?0.:c.x<.5?2.:c.x<1.5?4.:1.;if(y>0.&&c.y<t){vec2 f=fract(q/.15)-.5;zP(bloom(ih(c+id,52.))*(.8+.3*f.y),zE((max(abs(f.x),abs(f.y))-.47)*.15));}}{vec2 q=vec2(g.x*s-.62,y-.15);zP(mix(vec3(.75,.72,.66),vec3(.70,.06,.05),step(0.,sin(atan(q.y,q.x+1e-5)*3.+length(q)*9.))),zE(length(q)-.15));}
  }else{ // lamps
    zR=mix(vec3(.055,.12,.14),vec3(.24,.19,.15),step(.5,fract(sd*.31)));for(int i=0;i<2;i++){vec2 p=i==0?m:g;float n=i==0?.62:.78,k=floor((p.x+9.)/n)+float(i)*50.,u=(fract((p.x+9.)/n)-.5)*n,h=ih(vec2(k,sd),53.),yy=p.y-(i==0?.95:1.18)-.42*h;vec3 c=h<.4?vec3(1.,.66,.30):h<.7?vec3(1.,.82,.58):vec3(1.,.50,.22);zP(vec3(.03),zB(vec2(u,yy),vec2(0.,1.1),vec2(.006,1.)));float r=length(vec2(u,yy));float d=h<.5?zE(r-.125):zE(max(r-.20,-yy));zP(h<.5?vec3(.80,.72,.58):cloth(fract(h*7.))*1.1,d);zL+=c*(h<.5?d*.75:.9*zB(vec2(u,yy),vec2(0.,-.012),vec2(.16,.016)))+c*.22*exp(-r*r*18.);}
    if(y<.62){float u=(fract(x/.55)-.5)*.55,h=ih(vec2(floor(x/.55),sd),54.);zP(vec3(.42,.32,.18),max(zB(vec2(u,y),vec2(0.,.13),vec2(.016,.13)),zB(vec2(u,y),vec2(0.,.012),vec2(.08,.014))));float d=zE(max(abs(u)-.145+(y-.27)*.32,abs(y-.36)-.10));zP(vec3(.74,.62,.44),d);zL+=vec3(1.,.70,.38)*d*(.35+.4*h);}
  }
}
`;
// ---------------------------------------------------------------- walls and roofs
const FACADE = /* glsl */`
 float mt=floor(vMt.x+.5),seed=vMt.y,nfl=vMt.z,fl=floor(vMt.w+.5); vec3 wp=vFogW; sW=normalize(vWN); sT=abs(sW.y)>.995?vec3(1.,0.,0.):normalize(cross(vec3(0.,1.,0.),sW)); sB=cross(sW,sT); vec3 base=vCol.rgb*vCol.rgb; base=mix(vec3(dot(base,vec3(.33,.5,.17))),base,mix(mt<8.5?.72:.74,.57,uNight))*1.10; float s1=n1(vec2(seed,1.7)),s2=n1(vec2(seed,5.3)),s3=n1(vec2(seed,9.1)),s4=n1(vec2(seed,12.9));
 float al=dot(wp,sT),up=dot(wp,sB);
 if(mt>8.5){ // roofs
   vec2 q=vec2(al,up); int l=mt<9.5?4:mt<10.5?3:10; vec4 t=tc(l,q); vec3 nn=tn(l,q); sN=vec3(nn.xy*(l==3?1.1:.6),1.); sCol=base*t.rgb*2.*(.82+.36*nf(q*.35+seed)); sR=t.a; 
#ifndef LOWQ
 if(uNight<.5){ float w=ns(vec2(q.x*.9,q.y*.16)+seed); sCol*=mix(vec3(.66,.70,.66),vec3(1.12,1.0,.88),smoothstep(.30,.62,w)); }
#endif

   if(l==10){ sCol*=.8+.3*nf(wp.xz*.2); } else { float y=up*1.; vec2 c=vec2(al/3.6+s1,y/3.3+s2),i=floor(c),f=(fract(c)-.5)*vec2(3.6,3.3); if(n1(i+seed)<.16&&abs(sW.y)<.94){ float d=max(abs(f.x)-.42,abs(f.y)-.62),aa=fwidth(al)+fwidth(up); float fr=smoothstep(aa,-aa,d),gl=smoothstep(aa,-aa,d+.07); sCol=mix(sCol,vec3(.10),fr); sN=mix(sN,vec3(0.,0.,1.),fr); sR=mix(sR,.08,gl); sM=.35*gl; sCol=mix(sCol,vec3(.12),gl); sEm+=gl*uNight*step(.55,n1(i+seed+.7))*vec3(1.,.62,.30)*1.1; } }
 } else {
   float ub=vU.x,v=vU.y-2.,bw=max(vCol.a*255.*.02,.6),code=mod(floor(fl/32.),4.),fh=code<.5?3.2:code<1.5?2.9:4.2; float blank=mod(fl,2.),shop=mod(floor(fl/2.),2.),va=mod(floor(fl/4.),8.)+8.*step(127.5,fl); float rw=mod(va+5.*floor(ub/2.),16.); int kind=rw<10.5?int(rw+.5):rw<11.5?3:int(rw-.5); bool flats=va>.5&&shop<.5;
   float aa=max(fwidth(v),fwidth(al))*.75+.002; vec2 q=vec2(al,wp.y); float fi=floor(v/fh); bool brick=mt<1.5; bool old=(mt<2.5||mt>7.5)&&!flats;
   int l=brick?0:mt<2.5||mt>7.5?1:mt<3.5?2:mt<4.5?2:9; if(mt>4.5&&mt<5.5)l=0; vec4 t=tc(l,q); vec3 nn=tn(l,l==9?q.xy:q); float far=smoothstep(.02,.14,aa); sN=vec3(nn.xy*(l==0?.75:l==9?1.2:.35)*(1.-far),1.); vec3 tx=mix(t.rgb*2.,vec3(l==0?.90:.97),far*.9); sCol=base*tx; sR=t.a;
   float grime=nf(vec2(al*.45,v*.12)+seed); float day=1.-min(uNight*2.,1.); sCol*=(.86-.10*day+(.26+.18*day)*grime)*(1.+day*.10*vec3(s1-.5,.4*(s2-.5),.5-s1));
#ifndef LOWQ
 if(!brick)sCol*=1.-day*.22*smoothstep(.45,.8,ns(vec2(al*1.9+seed,v*.10)))*smoothstep(3.,0.,nfl*fh-v)*(1.-far);
#endif
 // each house its own tone, rain runs under the eaves
   // day glass shows what stands opposite: sky above the roofs, sunlit walls below
   vec3 gsky=vec3(0.); float gm=0.; if(day>0.&&aa<.9){ vec3 R=reflect(-V,sW); float lim=clamp((21.-wp.y)*.045,.10,.75)*(.70+.6*s2); gm=smoothstep(-.05,.05,R.y-lim); float op=max(dot(-sW,uSun),0.); vec3 wall=mix(uHorA*.16,vec3(.62,.40,.24)*op,op*.75); gsky=mix(wall,mix(uMidA,uHorB,.35)*1.05,gm)*day; float g4=1.-max(dot(V,sW),0.); g4*=g4; gsky*=.115+.85*g4*g4; }
   float dark=0.; // fine shade lines
   // blocks from the fifties to the seventies: a bay with the stairs every so often, a joint and a pipe between the sections, a plinth, a roof edge
   float per=6.+floor(s2*2.99),bay=floor(ub),bk=mod(bay+floor(s3*2.),per),stair=0.; vec3 pan=vec3(0.);
   if(!flats&&(mt>6.5&&mt<7.5||mt>2.5&&mt<3.5)){ // sheds and halls: panels of slightly different age, a plinth, a coloured band under the roof
     float ev=nfl*fh+.62,sec=floor(ub/3.),jx=fract(ub/3.)*3.*bw; sCol*=.88+.24*ih(vec2(sec,seed),21.); dark+=.40*bx(-.01,.04,jx,aa); float pl=smoothstep(.50+aa,.50-aa,v); sCol=mix(sCol,vec3(.185,.18,.175)*(.8+.4*grime),pl); sN.xy*=1.-.8*pl; float qp=ih(vec2(seed,3.),22.),ed=bx(ev-.75,ev-.05,v,aa); vec3 ec=qp<.30?vec3(.10,.17,.27):qp<.5?vec3(.33,.07,.05):qp<.7?vec3(.10,.21,.15):vec3(.11,.115,.12); sCol=mix(sCol,ec,ed*step(6.5,mt)*.9); dark+=.35*bx(ev-.85,ev-.75,v,aa)*step(6.5,mt); }
   if(flats){ float sec=floor(ub/(per*2.)),jx=(fract(ub/(per*2.))*per*2.)*bw,ev=nfl*fh+.62; stair=blank<.5&&nfl>1.5&&abs(bk-floor(per*.5))<.1?1.:0.; sCol*=.90+.20*ih(vec2(sec,seed),21.); float qp=ih(vec2(seed,3.),22.); pan=qp<.26?vec3(.58,.57,.53):qp<.44?vec3(.16,.24,.30):qp<.60?vec3(.50,.36,.13):qp<.76?vec3(.17,.26,.20):qp<.88?vec3(.34,.12,.08):vec3(.13,.13,.14);
     if(stair>.5&&v<ev-.2){ float ex=min(fract(ub),1.-fract(ub))*bw; sCol=mix(sCol,mt<1.5?mix(base*vec3(.70,.66,.64)*tx,vec3(.50,.48,.44)*(.8+.3*grime),step(.55,s1)):sCol*mix(.74,1.18,step(.5,s1)),.9); dark+=.5*smoothstep(.05+aa,.0,ex); }
     if(ub>.6){ dark+=.55*bx(-.01,.035,jx,aa); float pp=bx(.12,.22,jx,aa)*step(v,ev-.2); sCol=mix(sCol,vec3(.20,.21,.215),pp*.9); dark+=.3*bx(.22,.32,jx,aa)*step(v,ev-.2); }
     float pl=smoothstep(.62+aa,.62-aa,v); sCol=mix(sCol,mix(vec3(.20,.195,.185),vec3(.115,.115,.12),step(.6,s4))*(.8+.4*grime),pl); sN.xy*=1.-.8*pl; dark+=.35*bx(.62,.68,v,aa);
     float ed=bx(ev-.24,ev+.02,v,aa); sCol=mix(sCol,s4<.55?vec3(.52,.51,.47):vec3(.12,.12,.125),ed); sN.xy*=1.-ed; dark+=.55*smoothstep(ev-.85,ev-.24,v)*step(v,ev-.24); if(blank>.5)sCol=mix(sCol,vec3(.30,.31,.32),bx(ev+.33,ev+.7,v,aa)*step(2.5,mt)); }
   if(old&&s3>.52&&v<fh-.12&&blank<.5){ vec3 g=mix(vec3(.30,.29,.27),vec3(.13,.13,.14),step(.6,s4)); sCol=g*(.86+.2*grime)*mix(vec3(1.),tc(1,q).rgb*2.,.7); sN.xy*=.3; }
   if(old){ float band=bx(fh-.16,fh+.02,v,aa); sCol=mix(sCol,mix(sCol*1.25,vec3(.46,.43,.37),step(.5,s2)*.7),band*step(.35,s1)); dark+=.4*bx(fh-.24,fh-.16,v,aa)*step(.35,s1); float ev=nfl*fh+.62; float co=bx(ev-.34,ev+.1,v,aa); sCol=mix(sCol,mix(sCol*1.2,vec3(.52,.49,.43),step(.4,s4)*.6),co); dark+=.55*bx(ev-.52,ev-.34,v,aa); }
   sCol*=mix(.55,1.,smoothstep(-.1,.42,v)*.45+.55*smoothstep(.0,1.6,v+grime)); 
   if(old&&blank<.5&&nfl>1.5){ float px=ub*bw; float pp=bx(.10,.21,px,aa); sCol=mix(sCol,vec3(.16,.17,.175),pp*.9); dark+=.35*bx(.21,.30,px,aa); }
   if(blank<.5&&fi>=0.&&fi<nfl){
     float cx=(fract(ub)-.5)*bw, cy=v-fi*fh; vec2 id=vec2(floor(ub),fi); float r=n1(id*1.7+seed*.31),r2=n1(id*2.3+seed*.77+4.); bool sh=shop>.5&&fi<.5; float ww=1.12*(s1<.33?.90:s1>.72?1.12:1.),wh=s2<.3?1.38:s2>.72?1.78:1.55,si=s2>.72?.74:.88,fr=.075; float cross_=1.; vec3 fc=s2<.66?vec3(.80,.80,.77):s2<.80?vec3(.10,.16,.12):vec3(.09,.09,.10); float keep=1.;
     if(mt>2.5&&mt<3.5){ ww=bw*.74;wh=1.45;si=.85;cross_=0.;fc=s2<.5?vec3(.62):vec3(.11); }
     if(mt>3.5&&mt<4.5){ ww=bw-.10;wh=fh-.34;si=.17;cross_=2.;fc=vec3(.13,.14,.15);fr=.05; }
     if(mt>4.5&&mt<5.5){ ww=bw*.46;wh=fh-.75;si=.35;cross_=0.;fc=vec3(.05); }
     if(mt>5.5&&mt<6.5){ ww=.8;wh=.7;si=1.1;keep=step(.55,r); }
     if(mt>6.5&&mt<7.5){ ww=bw*.8;wh=.9;si=fh-1.5;keep=step(.45,n1(vec2(fi,seed)));cross_=0.;fc=vec3(.15); }
     float asym=0.,balc=0.; if(flats){ ww=1.35;wh=1.35;si=.92;cross_=.25;asym=1.;fr=.06; fc=s4<.62?vec3(.78,.78,.75):s4<.8?vec3(.22,.13,.07):vec3(.10,.10,.11); float alt=mod(bay,2.);
       if(va<1.5){ if(alt<.5){ww=min(bw-.45,2.10);asym=0.;}else ww=.92; }                                            // a wide one of three lights, a narrow one
       else if(va<2.5){ ww=min(bw*.60,1.8); float ri=bx(si-.02,si+wh+.02,cy,aa); sCol=mix(sCol,pan*(.85+.25*grime),ri*(1.-stair)); sN.xy*=1.-ri; dark+=.3*bx(si-.09,si-.02,cy,aa); } // bands of windows and coloured panels
       else if(va<3.5){ if(mod(bk,3.)<.5&&fi>.5){ balc=1.;ww=bw-.14;si=.02;wh=fh-.30;asym=0.; } }                     // set back balconies one above the other
       else if(va<4.5){ float px=(fract(ub*.5)-.5)*2.*bw; cx=px-sign(px)*.66; ww=1.08; }                               // in pairs with wide piers
       else if(va<5.5){ ww=1.04;asym=0.;cross_=2.; float pn=bx(.10,si-.05,cy,aa)*smoothstep(aa,-aa,abs(cx)-ww*.5); sCol=mix(sCol,pan*(.85+.25*grime),pn); sN.xy*=1.-pn; dark+=.28*smoothstep(.09+aa,.09-aa,abs(abs(cx)-bw*.5+.16)); } // tall lights with a panel under them
       else if(va<6.5){ ww=min(bw-.70,1.95); float sl=bx(fh-.26,fh+.01,cy,aa); sCol=mix(sCol,vec3(.47,.46,.43)*(.85+.25*grime),sl); sN.xy*=1.-sl; dark+=.35*bx(fh-.33,fh-.26,cy,aa); }  // floors that show as bands
       else { float a3=mod(bay+fi*step(.5,s1),3.); ww=a3<.5?min(bw-.5,1.95):a3<1.5?.62:1.25; if(a3>.5&&a3<1.5){wh=.72;si=1.55;asym=0.;} if(a3<.5)asym=0.; }
       if(stair>.5){ balc=0.; float vs=v+fh*.5,f2=floor(vs/fh); cx=(fract(ub)-.5)*bw; cy=vs-f2*fh; id.y=f2+40.; asym=0.; if(s3<.45){ww=1.30;si=.0;wh=fh;cross_=2.;}else{ww=1.15;si=.95;wh=1.15;cross_=.25;} if(f2>nfl-.5)keep=0.; if(v<fh*.5+.9){ cy=v; id.y=0.; if(v<2.62){keep=1.;ww=1.12;si=.06;wh=2.2;cross_=3.;}else keep=0.; float cn=bx(2.42,2.58,v,aa)*smoothstep(1.05+aa,1.05-aa,abs(cx)); sCol=mix(sCol,vec3(.50,.49,.46),cn); dark+=.5*bx(2.0,2.42,v,.12)*smoothstep(1.0,.8,abs(cx)); } }
       if(ww>bw-.12)ww=bw-.12; r=n1(id*1.7+seed*.31); r2=n1(id*2.3+seed*.77+4.); }
     if(sh){ ww=bw-.34;wh=fh-1.05;si=.36;fr=.06;cross_=0.;fc=s4<.5?vec3(.05,.055,.06):vec3(.16,.13,.10); if(r2<.16){ww=1.3;si=.06;wh=2.35;} }
     else if(old&&fi<.5&&r2<.13&&shop<.5){ ww=1.05;si=.05;wh=2.35;cross_=3.; }
     else if(old&&bw<2.1) ww=min(ww,bw*.5);
     float hx=ww*.5,x=abs(cx),y=cy-si; float d=max(x-hx,max(-y,y-wh)); float win=smoothstep(aa,-aa,d)*keep;
     // stone sill, arch of standing bricks, soot below
     if(flats&&cross_<2.5&&balc<.5){ float sl=smoothstep(aa,-aa,max(x-hx-.05,abs(y+.035)-.035))*keep; sCol=mix(sCol,vec3(.40,.39,.36),sl*.9); dark+=.3*smoothstep(aa,-aa,max(x-hx-.05,abs(y+.11)-.045))*keep; }
     if(old&&!sh&&cross_<2.5){ float sl=smoothstep(aa,-aa,max(x-hx-.09,abs(y+.045)-.05)); sCol=mix(sCol,vec3(.38,.36,.33),sl*.9); dark+=.45*smoothstep(aa,-aa,max(x-hx-.09,abs(y+.15)-.05)); if(brick){ float ar=smoothstep(aa,-aa,max(x-hx-.06,abs(y-wh-.12)-.12)); float stp=smoothstep(.06,.2,abs(fract(cx/.075)-.5)); sCol=mix(sCol,base*mix(.52,.80,mix(stp,.7,far)),ar); } dark+=.16*bx(-hx*.9,hx*.9,cx,.1)*smoothstep(-1.1,-.1,y)*step(y,-.1)*grime; }
     if(win>0.&&aa>.085){ // far off: a dark pane, or a lit one
       float litp=sh?.72:mt>3.5&&mt<5.5?.44:.34; float on=step(1.-litp,n1(id*3.1+seed*1.3))*uNight; vec3 lc=mix(vec3(1.,.55,.22),vec3(1.,.80,.56),r2); if(sh)lc=mix(vec3(1.,.74,.44),vec3(.9,.92,1.),step(.7,s1)); float w=win*(cross_>2.5?.6:1.); float qf=ih(id+vec2(seed,0.),3.); { float qv=ih(id+vec2(seed,2.),7.); if(!sh){ lc=qv>.90?vec3(.46,.66,1.)*.7:lc*(.38+1.25*qv*qv); } } vec3 pane=mix(vec3(.085,.09,.095),fc,cross_<.5?.10:.30); pane=mix(pane,mix(vec3(.34,.33,.30),vec3(.16,.14,.12),step(.8,qf)),day*step(.55,qf)*(sh?.0:.55)); if(sh)pane=mix(pane,vec3(.30,.22,.13),day*.6*(.5+qf)); sCol=mix(sCol,pane,w*.92); sR=mix(sR,.22,w*.8); sM=.25*w; sEm+=on*lc*w*(sh?.62:.72)+gsky*w*(cross_<.5?.95:.72)*(.55+.9*ih(id+vec2(seed,4.),5.))+(sh?day*w*vec3(.10,.068,.036):vec3(0.)); sM*=1.-.6*day; dark*=1.-w; }
     else if(win>0.){
       vec3 vt=vec3(dot(V,sT),dot(V,sB),max(dot(V,sW),.08)); vec2 pr=clamp(vt.xy/vt.z,-3.,3.); float rec=.11; vec2 g=vec2(cx,y)-pr*rec*(1.-far); // set back into the wall
       float ex=max(abs(g.x)-hx,max(-g.y,g.y-wh)); float reveal=smoothstep(-aa,aa,ex); vec2 e=vec2(hx-abs(g.x),min(g.y,wh-g.y)); float fm=1.-smoothstep(fr-aa,fr+aa,min(e.x,e.y));
       if(cross_>.5&&cross_<1.5){ fm=max(fm,smoothstep(.035+aa,.035-aa,abs(g.x))); fm=max(fm,smoothstep(.03+aa,.03-aa,abs(g.y-wh*.64))); } else if(cross_>1.5&&cross_<2.5){ fm=max(fm,smoothstep(.03+aa,.03-aa,abs(g.y-wh*.72))); } else if(cross_<.5){ fm=max(fm,smoothstep(.03+aa,.03-aa,abs(asym>.5?g.x-hx*.30:abs(g.x)-hx*(sh?.0:.36)))); }
       vec3 S=vec3(dot(uSun,sT),dot(uSun,sB),dot(uSun,sW)); float shd=1.; if(S.z>.02){ vec2 so=S.xy/S.z*rec; shd=1.-smoothstep(-aa,aa,max(abs(cx+so.x)-hx,y+so.y-wh)); }
       // the room behind: a back wall, ceiling light, curtains
       vec2 rm=vec2(cx,y)-pr*(sh?2.6:1.5); float cur=(sh?0.:1.)*max(smoothstep(hx*.52,hx*.62,abs(g.x))*step(.35,r),step(g.y,wh*.30)*step(.6,r2)*.6); vec3 room=mix(vec3(.20,.17,.14),vec3(.34,.32,.30),r2)*(.30+.55*clamp(rm.y/wh,0.,1.)); room*=.6+.8*step(.5,fract(rm.x*.43+r*7.))*step(rm.y,wh*.55)+.2;
       float wq=ih(id+vec2(seed,1.),1.),wr=ih(id+vec2(seed,2.),2.),home=mt>3.5&&mt<8.?0.:1.; vec3 cuc=mix(vec3(.55,.52,.47),mix(vec3(.50,.30,.18),vec3(.24,.32,.40),step(.5,wr)),step(.72,ih(vec2(seed,id.y),7.))*.7); vec3 goods=vec3(0.),lg=vec3(0.); float gk=0.;
       if(!sh&&cross_<2.5){ if(wq<.30&&aa<.06){ float yb=wh*(.42+.42*wr); cur=max(cur,step(yb,g.y)*.95); if(g.y>yb)cuc=mix(vec3(.60,.58,.53),vec3(.30,.31,.32),step(.6,wr))*(.93+.07*step(.5,fract(g.y*22.))); if(abs(g.y-yb)<.018)cuc*=.55; }
         else if(home>.5&&wq>.62&&aa<.05){ float ox=(wr-.5)*hx*1.1; vec2 pp=vec2(g.x-ox,g.y-.10); float pot=step(max(abs(pp.x)-.065+pp.y*-.10,abs(pp.y)-.075),0.); vec2 lp=pp-vec2(0.,.24); float an=atan(lp.x,lp.y); float leaf=step(length(lp*vec2(1.,.82)),.115+.075*abs(sin(an*3.5+wr*9.))); if(wq>.90){ leaf=0.; pot=max(step(max(abs(pp.x)-.018,abs(pp.y-.05)-.15),0.),step(max(abs(pp.x)-.11+(pp.y-.28)*.35,abs(pp.y-.28)-.09),0.)); } gk=max(pot,leaf); goods=pot>leaf?mix(vec3(.42,.20,.12),vec3(.60,.58,.54),step(.4,wr)):mix(vec3(.025,.075,.022),vec3(.055,.125,.035),fract(an*2.)); } }
       else if(sh){ // the shop: things on show right behind the glass, shelves on the back wall
         zA=aa*.8; vec2 bb=vec2(fract(ub/2.)*2.*bw-pr.x*2.6+40.,rm.y); float fz=(y+si+.02)/max(-(rm.y-y)/2.6,1e-3); float ys=y+si-.36; bb.y+=si-.36; shopIn(kind,vec2(cx,ys)-pr*.42,vec2(fract(ub/2.)*2.*bw-pr.x*1.35+40.,ys-pr.y*1.35),bb,id,mod(seed+floor(ub*.5)*3.,97.),wh); goods=zG; gk=zK*(1.-far); room=zR; lg=zL;
         if(rm.y<y&&fz<2.6){ vec2 fq=vec2(bb.x+pr.x*(2.6-fz),fz); room=mix(vec3(.23,.17,.115),vec3(.30,.29,.27),step(.5,s3))*(.78+.22*step(.5,fract(floor(fq.x*2.6)*.5+floor(fq.y*2.6)*.5)))*(1.-.18*fz); lg*=.0; }
         room*=(.62+.5*clamp(rm.y/wh,0.,1.)); }
       float litp=sh?.72:mt>3.5&&mt<5.5?.44:.34; float on=step(1.-litp,n1(id*3.1+seed*1.3))*(sh?max(uNight,.30*step(.5,s4+s1*.3)):uNight); vec3 lc=mix(vec3(1.,.55,.22),vec3(1.,.80,.56),r2); if(r>.93)lc=vec3(.50,.70,1.)*.8; if(sh)lc=mix(vec3(1.,.74,.44),vec3(.9,.92,1.),step(.7,s1));
       vec3 inside=mix(room*(sh?.62:.35),cuc*(.6+.4*clamp(g.y/wh,0.,1.)),cur*.8); inside=mix(inside,goods*(sh?1.5:.9),gk*.92); float dq=ih(id+vec2(seed,6.),8.); vec3 door=dq<.22?vec3(.055,.15,.11):dq<.42?vec3(.30,.055,.045):dq<.60?vec3(.055,.12,.22):dq<.74?vec3(.045,.047,.05):dq<.88?vec3(.34,.20,.10):vec3(.50,.36,.10); { vec2 pn=vec2(abs(g.x)-hx*.46,abs(g.y-wh*.31)-wh*.20); float pd=max(pn.x,pn.y); door*=1.-.35*smoothstep(aa+.012,.0,abs(pd))+.10*step(pd,0.); door=mix(door,vec3(.62,.56,.40),step(length(vec2(g.x-hx*.72,g.y-1.02)),.035)); }
       vec3 em=on*lc*(room*3.1*(1.-cur)+cur*.62*(.55+.6*clamp(g.y/wh,0.,1.)))*(sh?.52:1.25)*(1.-gk*.75)+gk*on*lc*goods*(sh?1.5:1.6); if(sh)em+=day*inside*(.30+.22*step(.4,s4))+lg*(day*.55+on*2.6)*(1.-reveal); if(sh)em/=1.+.26*em; float gl=1.-fm; if(cross_>2.5){ gl*=step(wh*.62,g.y); inside=mix(door,inside,gl); }
       vec3 wc=mix(inside*.55,fc*(cross_>2.5?1.:.9)*mix(.55,1.,shd),fm); if(cross_>2.5&&gl<.5)wc=mix(door*mix(.55,1.,shd),wc,fm); wc=mix(wc,sCol*.42,reveal);
       float w=win; sCol=mix(sCol,wc,w); sN=mix(sN,vec3((n1(id+.5)-.5)*.035,(n1(id+.9)-.5)*.03,1.),w*(1.-reveal)); float gg=gl*w*(1.-reveal); sR=mix(sR,mix(.55,.05,gl),w*(1.-reveal)); sM=.42*gg*(1.-cur*.35); sCol=mix(sCol,sCol+vec3(.05,.06,.065),gg); sEm+=em*gg+gsky*gg*(1.-.4*cur)*(.45+1.1*n1(id+seed)); sM*=1.-.6*day*gg; dark*=1.-w;
     }
     if(sh){ float fb=fh-.61,fa=bx(fb,fh-.10,cy,aa); vec2 bi=vec2(floor(ub/2.),seed);  vec2 tu=vec2((fract(ub/2.)-.5)*2.*bw/4.4+.5,clamp(1.-(cy-fb)/.51,0.,1.)); float tx2=(tu.x>.01&&tu.x<.99&&n1(bi+3.)<.93&&bw>2.1&&far<.95)?texture2D(uSign,vec2(tu.x,(rw+tu.y)/16.)).r:0.; float sq=ih(bi,61.); vec3 sg=sq<.26?vec3(.045,.05,.055):sq<.42?vec3(.21,.045,.035):sq<.58?vec3(.035,.105,.075):sq<.72?vec3(.04,.07,.13):sq<.86?vec3(.60,.56,.47):vec3(.30,.20,.09); sg*=.9+.2*grime; sN=mix(sN,vec3(0.,0.,1.),fa); sg=mix(sg,sq>.72&&sq<.86?vec3(.05,.045,.04):s1<.5?vec3(.78,.75,.66):vec3(.80,.62,.28),tx2); sCol=mix(sCol,sg,fa*.95); sEm+=tx2*fa*uNight*(s2<.5?vec3(1.,.85,.62):vec3(.62,.88,1.))*1.5; sR=mix(sR,.4,fa); if(uNight>0.){ float up=smoothstep(.45,.0,fh-.1-cy)*fa; sEm+=up*vec3(1.,.72,.45)*.32*step(.3,s2); } }
     if(mt>6.5&&mt<7.5&&fi<.5&&ih(vec2(bay,seed),23.)<.24&&bw>2.2){ float gh=min(fh-.45,3.4),dg=smoothstep(aa,-aa,max(abs(cx)-bw*.44,max(-cy,cy-gh))); float rb=mix(1.,.78+.22*step(.12,fract(cy/.42)),1.-far); vec3 gc=s4<.5?vec3(.40,.41,.41):s4<.75?vec3(.12,.18,.24):vec3(.34,.09,.06); sCol=mix(sCol,gc*rb*(.85+.25*grime),dg); sEm*=1.-dg; sM*=1.-dg; sR=mix(sR,.6,dg); dark*=1.-dg; dark+=.45*bx(gh,gh+.12,cy,aa)*smoothstep(aa,-aa,abs(cx)-bw*.46); } // a roller door
     if(balc>.5){ float dp=smoothstep(aa,-aa,abs(cx)-bw*.5+.05),bal=bx(-.12,.98,cy,aa)*dp; vec3 bc=s4<.4?pan:s4<.7?vec3(.56,.55,.51):base*.9; float rb=mix(1.,.80+.20*step(.18,fract(al/.11)),step(.7,s4)*(1.-far)); sCol=mix(sCol*mix(1.,.62,dp*(1.-bal)*step(.98,cy)),bc*rb*(.85+.25*grime),bal); sEm*=1.-bal; sM*=1.-bal; sR=mix(sR,.7,bal); dark*=1.-bal; dark+=.4*bx(.98,1.04,cy,aa)*dp+.45*bx(-.20,-.12,cy,aa)*dp; }
     if(!flats&&mt>2.5&&mt<3.5&&s1<.5&&nfl>3.5&&fi>.5){ float bal=bx(-.1,.85,cy,aa)*step(.5,fract(floor(ub)*.5+.25)); vec3 bc=mix(vec3(.30,.33,.34),vec3(.55,.54,.50),s2); sCol=mix(sCol,bc,bal*.85); dark+=.4*bx(.85,1.15,cy,aa)*step(.5,fract(floor(ub)*.5+.25)); sR=mix(sR,.35,bal); }
   }
   sCol*=1.-min(dark,.8);
 }
`;
function signs() { const W = SHOPS, c = document.createElement('canvas'); c.width = 512; c.height = 1024; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 512, 1024); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; W.forEach((t, i) => { x.font = `${i % 3 === 1 ? 'italic ' : ''}${[700, 600, 800][i % 3]} ${i % 2 ? 38 : 42}px Archivo,Arial,sans-serif`; try { x.fontStretch = i % 3 ? 'normal' : 'expanded'; x.letterSpacing = i % 2 ? '3px' : '0px'; } catch { } x.fillText(t, 256, i * 64 + 35, 490); }); const t = new THREE.CanvasTexture(c); t.flipY = false; t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace; return t; }
export function buildCity(J, T, scene) {
  const A = J.A, n = J.nv, pos = new Int16Array(n * 3), uv = new Uint16Array(n * 2), no = new Int8Array(n * 4), mm = new Uint8Array(n * 4), co = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { pos[i * 3] = A.px[i]; pos[i * 3 + 1] = A.py[i]; pos[i * 3 + 2] = A.pz[i]; uv[i * 2] = A.u[i]; uv[i * 2 + 1] = A.v[i]; for (let k = 0; k < 3; k++) no[i * 4 + k] = A['n' + k][i]; for (let k = 0; k < 4; k++) { mm[i * 4 + k] = A['m' + k][i]; co[i * 4 + k] = A['c' + k][i]; } }
  const ix = A.i, mat = surface({}, { name: 'city', uniforms: { ...T, uSign: { value: signs() } }, vp: 'attribute vec2 aU;attribute vec4 aM;attribute vec4 aC;varying vec2 vU;flat varying vec4 vMt;flat varying vec4 vCol;', vn: 'objectNormal=normal*vec3(.08,.02,.08);', wn: 'normalize(normal)', vs: 'vU=aU*.02;vMt=aM;vCol=aC;', fp: 'varying vec2 vU;flat varying vec4 vMt;flat varying vec4 vCol;uniform sampler2D uSign;' + ROOMS, fs: FACADE });
  const at = { position: new THREE.BufferAttribute(pos, 3), normal: new THREE.BufferAttribute(no, 4, true), aU: new THREE.BufferAttribute(uv, 2), aM: new THREE.BufferAttribute(mm, 4), aC: new THREE.BufferAttribute(co, 4, true) }; delete J.A;
  const g = new THREE.Group(); let off = 0; for (const c of J.world.cells) for (let k = c.i; k < c.i + c.c; k++) ix[k] += c.v; const ib = new THREE.BufferAttribute(ix, 1);
  for (const c of J.world.cells) { const ge = new THREE.BufferGeometry(); for (const k in at) ge.setAttribute(k, at[k]); ge.setIndex(ib); ge.setDrawRange(c.i, c.c); const b = c.b, ce = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], r = Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2 + 2; ge.boundingSphere = new THREE.Sphere(new THREE.Vector3(ce[0] / .08, ce[1] / .02, ce[2] / .08), r / .08); const m = new THREE.Mesh(ge, mat); m.scale.set(.08, .02, .08); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); m.userData.c = ce; m.userData.r = r; g.add(m); }
  scene.add(g); return { group: g, mat };
}
// ---------------------------------------------------------------- ground, quays, water
export class Land {
  constructor(J) { const g = J.world.grid; this.g = g; this.y = Float32Array.from(g.y); this.wm = Float32Array.from(g.wm, v => v / 9); const d = new Uint16Array(g.w * g.h * 2), hf = THREE.DataUtils.toHalfFloat; for (let i = 0; i < g.w * g.h; i++) { d[i * 2] = hf(this.y[i]); d[i * 2 + 1] = hf(this.wm[i]); } const t = this.tex = new THREE.DataTexture(d, g.w, g.h, THREE.RGFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; U.uHgt.value = t; U.uGrid.value.set(g.x0, g.z0, g.s, 0); U.uPic.value.set(J.world.pic.x0, J.world.pic.z0, J.world.pic.size); }
  h(x, z) { const g = this.g, u = Math.max(0, Math.min(g.w - 1.001, (x - g.x0) / g.s)), v = Math.max(0, Math.min(g.h - 1.001, (z - g.z0) / g.s)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * g.w + i, y = this.y; return (y[k] * (1 - a) + y[k + 1] * a) * (1 - b) + (y[k + g.w] * (1 - a) + y[k + g.w + 1] * a) * b; }
}
const GROUND_FN = /* glsl */`
// smooth noise on whole numbers only, safe on every chip
float gN(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(ih(i,3.),ih(i+vec2(1.,0.),3.),f.x),mix(ih(i+vec2(0.,1.),3.),ih(i+vec2(1.,1.),3.),f.x),f.y); }
void asphalt(vec2 q,vec2 xz){ vec4 t=tc(5,q),t2=tc(5,q*.31+.7); vec3 n=tn(5,q); float f=nf(xz*.21),pt=smoothstep(.62,.66,nf(xz*.055+30.)),big=gN(xz*.031+7.); // stretches laid in different years
 sCol=vec3(.132,.131,.133)*mix(vec3(1.10,1.07,1.01),vec3(1.),min(uNight*1.6,1.))*mix(t.rgb,t2.rgb,.35)*2.*(.80+.42*f)*mix(1.,.74,pt)*mix(.76,1.22,smoothstep(.30,.70,big)); sR=mix(.80,.88,uNight); sN=vec3(n.xy*.55,1.); }
// what traffic and weather do to a street. d: metres in from the kerb, nr: 1 near the eye, 0 far off
void driven(vec2 xz,float d,float aa,float nr){ float lane=gN(xz*.11+3.),in_=smoothstep(7.6,5.6,d);
 float w=(exp(-pow(abs((d-1.05)*2.1),2.))+exp(-pow(abs((d-2.65)*2.1),2.)))*in_*(.55+.55*lane); sCol*=1.-.27*w; sR-=.20*w; sN.xy*=1.-.45*w; // wheel tracks, polished dark
 float mid=exp(-pow(abs((d-1.85)*1.8),2.))*in_; sCol*=1.+.16*mid*(1.-lane); // the strip between them stays pale
#ifndef LOWQ
 if(nr>0.){ float oil=smoothstep(.60,.82,gN(xz*.85+11.))*mid*nr; sCol*=1.-.34*oil; sR-=.22*oil; // oil drips
  float cf=gN(xz*.06+19.)-.5,cw=fwidth(cf)+1e-5; float seam=smoothstep(1.5,.4,abs(cf)/max(cw,.0012))*smoothstep(.12,.02,aa)*step(.42,gN(xz*.021+5.))*nr; sCol*=1.-.48*seam; sR-=.26*seam; // tar seams
  vec2 pc=floor(xz/17.); float h1=ih(pc,5.); if(h1<.34&&d>.5){ float h2=ih(pc,6.),h3=ih(pc,7.); vec2 c=xz-pc*17.-vec2(3.+11.*h2,3.+11.*h3); vec2 hs=h1<.17?vec2(.42+.5*h3,1.6+3.6*h2):vec2(1.6+3.6*h3,.42+.5*h2); float e=max(abs(c.x)-hs.x,abs(c.y)-hs.y); float pin=smoothstep(aa,-aa,e); sCol*=mix(1.,h2<.55?.76:1.17,pin*nr)*(1.-.30*nr*smoothstep(.05+aa,.008,abs(e))); sN.xy*=1.-.3*pin; } // trenches dug and filled again
  vec2 mc=floor(xz/23.); float m1=ih(mc,8.); if(m1<.5&&d>1.2){ vec2 c=xz-mc*23.-vec2(4.+15.*ih(mc,9.),4.+15.*ih(mc,10.)); float r=length(c),cov=smoothstep(.31+aa,.31-aa,r)*nr; if(r<1.2){ float rib=step(.5,fract(r*9.))*step(.4,fract(atan(c.y,c.x+1e-5)*1.91)); sCol*=1.-.22*nr*smoothstep(.75,.33,r)*step(.31,r); sCol=mix(sCol,vec3(.060,.052,.046)*(.7+.6*rib),cov); sCol*=1.-.6*cov*smoothstep(.022+aa,.006,abs(r-.275)); sR=mix(sR,.52,cov); sM=.55*cov; sN.xy*=1.-cov; } } } // manhole covers
#endif
}
// the way along a kerb, snapped to the nearest of four compass lines so that it holds still
float along(vec2 xz,vec2 g){ vec2 a=abs(g); return a.x*a.y>.354?(g.x*g.y>0.?xz.x-xz.y:xz.x+xz.y)*.7071:a.x>a.y?xz.y:xz.x; }
void slabs(vec2 q,vec2 xz){ vec4 t=tc(6,q); vec3 n=tn(6,q); vec2 g=q/2.5*vec2(4.,3.); float r=floor(g.x); g.y+=mod(r,2.)*.5; vec2 id=floor(g),c=fract(g); float tone=ih(id,1.),e=min(min(c.x,1.-c.x)*.625,min(c.y,1.-c.y)*.833),aw=fwidth(q.x)+fwidth(q.y);
 sCol=vec3(.165,.161,.156)*(1.14-.14*uNight)*t.rgb*2.*(.78+.4*nf(xz*.3))*(.83+.32*tone)*(tone>.93?1.20:1.)*mix(vec3(.97,1.,1.03),vec3(1.05,1.,.94),ih(id,2.)); // every slab its own tone, a new one here and there
 sCol*=1.-.42*smoothstep(.011+aw,.003,e)*clamp(.035/(aw+.004),0.,1.)*smoothstep(.6,.2,aw); // joints that still read from across the street
#ifndef LOWQ
 { vec2 sc=floor(xz/.31); float gh=ih(sc,4.); sCol*=1.-.45*step(.972,gh)*smoothstep(.38,.2,length(fract(xz/.31)-.5-.2*(vec2(ih(sc,5.),ih(sc,6.))-.5)))*smoothstep(.1,.02,aw); } // old chewing gum
#endif
 sR=t.a; sN=vec3(n.xy*.5,1.); }
void setts(vec2 q,vec2 xz){ vec4 t=tc(7,q); vec3 n=tn(7,q); float big=gN(xz*.045+31.),worn=smoothstep(.30,.66,gN(xz*.16+5.)); sCol=vec3(.185,.182,.180)*mix(vec3(1.10,1.06,1.0),vec3(1.),uNight)*t.rgb*2.*(.8+.35*nf(xz*.27))*mix(.80,1.16,big); sR=t.a*mix(1.,.50,worn*smoothstep(.85,.70,t.a)); sN=vec3(n.xy*1.35,1.); } // stones worn to a shine where people walk
void grass(vec2 q,vec2 xz){ vec4 t=tc(8,q),t2=tc(8,q*.23+.4); vec3 n=tn(8,q); float dry=nf(xz*.035+3.); sCol=mix(vec3(.072,.094,.040),vec3(.118,.108,.062),smoothstep(.48,.74,dry)*.7)*mix(t.rgb,t2.rgb,.45)*2.*(.66+.62*nf(xz*.13)); if(uNight<.6){ vec3 v=normalize(cameraPosition-vFogW); float g=1.-max(v.y,0.),b=max(dot(-normalize(v.xz+1e-4),normalize(uSun.xz)),0.); 
#ifdef LOWQ
 float m=t2.g;
#else
 float m=ns(xz*.42+7.);
#endif
 sCol*=mix(vec3(.80,.92,.76),vec3(1.40,1.34,.98),m)*(1.+.30*g*g*g+.55*b*b*g); }
 { float sc=xz.x*.94+xz.y*.34,aw=fwidth(sc); sCol*=1.+.13*(smoothstep(-.3,.3,sin(sc*4.6))-.5)*smoothstep(.5,.15,aw); // mown in stripes
#ifndef LOWQ
  float dC=length(vFogW-cameraPosition); if(dC<48.){ float k=smoothstep(48.,22.,dC); vec2 dc=floor(xz/.12),df=fract(xz/.12)-.5; float cl=smoothstep(.50,.78,gN(xz*.10+17.)); sCol*=mix(1.,.78+.44*ih(dc,2.),k*.6); sCol=mix(sCol,vec3(.50,.50,.42),k*.85*step(1.-.07*cl,ih(dc,7.))*smoothstep(.34,.16,length(df))); sCol=mix(sCol,vec3(.05,.085,.03),k*.35*smoothstep(.55,.75,gN(xz*1.4+3.))); } // blades, daisies and clover
#endif
 }
 sR=.95; sN=vec3(n.xy*.5,1.); }`;
export function buildLand(J, T, land, scene, stride = 1) {
  const g = land.g, mask = { uMask: { value: null }, uMaskOn: { value: 0 } };
  const mat = surface({}, { name: 'ground', reflects: true, uniforms: { ...T, ...mask }, fp: 'uniform sampler2D uMask;uniform float uMaskOn;' + GROUND_FN, fs: /* glsl */`
    vec2 xz=vFogW.xz,u=picUv(xz); vec2 lw=landAt(xz); bool in_=u.x>.002&&u.x<.998&&u.y>.002&&u.y<.998; vec4 a=in_?texture2D(uGA,u):vec4(0.,1.,step(.5,lw.y),1.); vec3 sd=(a.rgb*2.-1.)*8.; if(!in_)sd=vec3(-8.,lw.y<.5?4.:-4.,lw.y>.5?4.:-4.);
    if(sd.b>.0||(uMaskOn>.5&&in_&&texture2D(uMask,u).r>.5)) discard;
    sW=normalize(vWN); sT=vec3(1.,0.,0.); sB=vec3(0.,0.,-1.); float aa=fwidth(xz.x)+fwidth(xz.y)+.02; float yd=in_?texture2D(uGB,u).b:0.; vec2 q=vec2(xz.x,-xz.y);
    // yards and back courts
    float patchy=nf(xz*.06+11.); float opn=in_?texture2D(uGB,u).g:1.; if(yd>.4+.3*(patchy-.5)||(opn>.90+.12*(patchy-.5)&&lw.x>13.)){ grass(q,xz); sCol*=vec3(.95,.95,1.); } else { vec4 t=tc(10,q); sCol=vec3(.185,.180,.172)*t.rgb*2.*(.7+.55*patchy); sR=.93; sN=vec3(tn(10,q).xy*.5,1.); if(patchy>.56){ asphalt(q,xz); sCol*=1.25; } }
    if(sd.g>-.1){ vec3 c0=sCol; grass(q,xz); float e=smoothstep(-aa*.5,aa*.5,sd.g+.25*(ns(xz*1.7)-.5)); sCol=mix(sCol,vec3(.115,.098,.070)*(.7+.6*ns(xz*3.)),.55*smoothstep(.9,.1,sd.g+.6*(ns(xz*.8)-.5))); sCol=mix(c0,sCol,e); }
    float cu=0.; if(sd.r>-3.2){ float dC=length(vFogW-cameraPosition),nr=smoothstep(95.,32.,dC); vec2 dx=dFdx(xz),dy=dFdy(xz),g2=vec2(dFdx(sd.r),dFdy(sd.r)); float det=dx.x*dy.y-dx.y*dy.x; vec2 gw=abs(det)>1e-10?vec2(dy.y*g2.x-dx.y*g2.y,dx.x*g2.y-dy.x*g2.x)/det:vec2(1.,0.); gw=normalize(gw+1e-6); float al=along(xz,gw);
      if(sd.r<0.){ if(sd.g<.6){ if(sd.r>-.75||sd.r<-2.75) setts(q,xz); else slabs(q,xz); } cu=bx(-.22,-.02,sd.r,aa*.5)*smoothstep(150.,60.,dC); }
      else { asphalt(q,xz); driven(xz,sd.r,aa,nr); sCol*=1.-.45*bx(0.,.40,sd.r,.12);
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
  mat.side = THREE.FrontSide; const grp = new THREE.Group(), CH = 33;
  for (let j = 0; j < g.h - 1; j += CH) for (let i = 0; i < g.w - 1; i += CH) {
    const w = Math.min(CH, g.w - 1 - i), h = Math.min(CH, g.h - 1 - j), xs = [], zs = []; for (let a = 0; a < w; a += stride) xs.push(a); xs.push(w); for (let a = 0; a < h; a += stride) zs.push(a); zs.push(h); let dry = false; const P = [], N = [], I = []; for (const b of zs) for (const a of xs) { const k = (j + b) * g.w + i + a, y = land.y[k]; if (land.wm[k] < .95) dry = true; P.push(g.x0 + (i + a) * g.s, y, g.z0 + (j + b) * g.s); const l = land.y[k - 1] ?? y, r = land.y[k + 1] ?? y, u = land.y[k - g.w] ?? y, d = land.y[k + g.w] ?? y; const nx = (l - r) / (2 * g.s), nz = (u - d) / (2 * g.s), q = 1 / Math.hypot(nx, 1, nz); N.push(nx * q, q, nz * q); } if (!dry) continue; const W = xs.length; for (let b = 0; b < zs.length - 1; b++) for (let a = 0; a < W - 1; a++) { const o = b * W + a; I.push(o, o + W, o + 1, o + 1, o + W, o + W + 1); }
    const ge = new THREE.BufferGeometry(); ge.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); ge.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); ge.setIndex(I); const m = new THREE.Mesh(ge, mat); m.receiveShadow = true; m.renderOrder = 2; grp.add(m);
  }
  scene.add(grp);
  // granite quays
  const P = [], N = [], I = []; for (const [x0, z0, x1, z1] of J.world.quay) { const l = Math.hypot(x1 - x0, z1 - z0); if (l < .05) continue; const st = Math.max(1, Math.ceil(l / 24)); for (let k = 0; k < st; k++) { const ax = x0 + (x1 - x0) * k / st, az = z0 + (z1 - z0) * k / st, bx = x0 + (x1 - x0) * (k + 1) / st, bz = z0 + (z1 - z0) * (k + 1) / st, nx = -(bz - az) / l * st, nz = (bx - ax) / l * st, o = P.length / 3; P.push(ax, -2, az, bx, -2, bz, bx, land.h(bx, bz) + .02, bz, ax, land.h(ax, az) + .02, az); for (let q = 0; q < 4; q++) N.push(nx, 0, nz); I.push(o, o + 1, o + 2, o, o + 2, o + 3); } }
  const qg = new THREE.BufferGeometry(); qg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); qg.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); qg.setIndex(I);
  const qm = surface({ side: THREE.DoubleSide }, { name: 'quay', uniforms: T, fs: 'sW=normalize(vWN)*(gl_FrontFacing?1.:-1.);sT=normalize(cross(vec3(0.,1.,0.),sW));sB=vec3(0.,1.,0.);vec2 q=vec2(dot(vFogW,sT),vFogW.y);vec4 t=tc(2,q);sCol=vec3(.25,.245,.235)*t.rgb*2.*mix(.32,1.,smoothstep(.15,1.1,vFogW.y+nf(q)*.5));sCol*=mix(1.,.7,step(.93,fract(q.y*1.4)));sR=.85;sN=vec3(tn(2,q).xy*.5,1.);' }); const qw = new THREE.Mesh(qg, qm); qw.receiveShadow = true; scene.add(qw);
  // the fjord
  const wm = surface({}, { name: 'water', reflects: true, uniforms: T, fs: /* glsl */`sW=vec3(0.,1.,0.);sT=vec3(1.,0.,0.);sB=vec3(0.,0.,-1.);vec2 p=vFogW.xz;float d=length(vFogW-cameraPosition),f=1./(1.+d*.010);vec2 g=vec2(ns(p*.55+uTime*vec2(.5,.3))-.5,ns(p*.5+7.-uTime*vec2(.4,.5))-.5)*.32+vec2(ns(p*2.3-uTime*1.1)-.5,ns(p*2.3+9.-uTime)-.5)*.22;sN=vec3(g*(.35+.65*f),1.);sCol=vec3(.010,.028,.034)*(1.-.6*uNight);sR=mix(.10,.30,1.-f);float nv=max(dot(V,normalize(vec3(sN.x,1.,-sN.y))),0.);sRef=clamp(.03+.97*pow(1.-nv,4.6),0.,.86);` });
  const wa = new THREE.Mesh(new THREE.PlaneGeometry(9000, 7000).rotateX(-Math.PI / 2), wm); wa.position.y = .15; wa.renderOrder = 3; scene.add(wa);
  // painted dashes on the other streets
  { const P = [], I = []; for (const [x0, z0, x1, z1] of J.things.dash) { const l = Math.hypot(x1 - x0, z1 - z0) || 1, nx = -(z1 - z0) / l * .06, nz = (x1 - x0) / l * .06, o = P.length / 3, a = land.h(x0, z0) + .05, b = land.h(x1, z1) + .05; P.push(x0 - nx, a, z0 - nz, x0 + nx, a, z0 + nz, x1 + nx, b, z1 + nz, x1 - nx, b, z1 - nz); I.push(o, o + 1, o + 2, o, o + 2, o + 3); } const ge = new THREE.BufferGeometry(); ge.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); ge.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); ge.setIndex(I); const m = new THREE.Mesh(ge, new THREE.MeshStandardMaterial({ color: 0xb9b8b2, roughness: .7, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 })); m.receiveShadow = true; m.renderOrder = 4; scene.add(m); }
  return { mat, mask, water: wa, group: grp, quay: qw };
}
export { GROUND_FN, L, makeTextures };
