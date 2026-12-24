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
   float ub=vU.x,v=vU.y-2.,bw=max(vCol.a*255.*.02,.6),code=mod(floor(fl/32.),4.),fh=code<.5?3.2:code<1.5?2.9:4.2; float blank=mod(fl,2.),shop=mod(floor(fl/2.),2.);
   float aa=max(fwidth(v),fwidth(al))*.75+.002; vec2 q=vec2(al,wp.y); float fi=floor(v/fh); bool brick=mt<1.5; bool old=mt<2.5||mt>7.5;
   int l=brick?0:mt<2.5||mt>7.5?1:mt<3.5?2:mt<4.5?2:9; if(mt>4.5&&mt<5.5)l=0; vec4 t=tc(l,q); vec3 nn=tn(l,l==9?q.xy:q); float far=smoothstep(.02,.14,aa); sN=vec3(nn.xy*(l==0?.75:l==9?1.2:.35)*(1.-far),1.); vec3 tx=mix(t.rgb*2.,vec3(l==0?.90:.97),far*.9); sCol=base*tx; sR=t.a;
   float grime=nf(vec2(al*.45,v*.12)+seed); float day=1.-min(uNight*2.,1.); sCol*=(.86-.10*day+(.26+.18*day)*grime)*(1.+day*.10*vec3(s1-.5,.4*(s2-.5),.5-s1));
#ifndef LOWQ
 if(!brick)sCol*=1.-day*.22*smoothstep(.45,.8,ns(vec2(al*1.9+seed,v*.10)))*smoothstep(3.,0.,nfl*fh-v)*(1.-far);
#endif
 // each house its own tone, rain runs under the eaves
   // day glass shows what stands opposite: sky above the roofs, sunlit walls below
   vec3 gsky=vec3(0.); float gm=0.; if(day>0.&&aa<.9){ vec3 R=reflect(-V,sW); float lim=clamp((21.-wp.y)*.045,.10,.75)*(.70+.6*s2); gm=smoothstep(-.05,.05,R.y-lim); float op=max(dot(-sW,uSun),0.); vec3 wall=mix(uHorA*.16,vec3(.62,.40,.24)*op,op*.75); gsky=mix(wall,mix(uMidA,uHorB,.35)*1.05,gm)*day; float g4=1.-max(dot(V,sW),0.); g4*=g4; gsky*=.115+.85*g4*g4; }
   float dark=0.; // fine shade lines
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
     if(sh){ ww=bw-.34;wh=fh-1.05;si=.36;fr=.06;cross_=0.;fc=s4<.5?vec3(.05,.055,.06):vec3(.16,.13,.10); if(r2<.16){ww=1.3;si=.06;wh=2.35;} }
     else if(old&&fi<.5&&r2<.13&&shop<.5){ ww=1.05;si=.05;wh=2.35;cross_=3.; }
     else if(old&&bw<2.1) ww=min(ww,bw*.5);
     float hx=ww*.5,x=abs(cx),y=cy-si; float d=max(x-hx,max(-y,y-wh)); float win=smoothstep(aa,-aa,d)*keep;
     // stone sill, arch of standing bricks, soot below
     if(old&&!sh&&cross_<2.5){ float sl=smoothstep(aa,-aa,max(x-hx-.09,abs(y+.045)-.05)); sCol=mix(sCol,vec3(.38,.36,.33),sl*.9); dark+=.45*smoothstep(aa,-aa,max(x-hx-.09,abs(y+.15)-.05)); if(brick){ float ar=smoothstep(aa,-aa,max(x-hx-.06,abs(y-wh-.12)-.12)); float stp=smoothstep(.06,.2,abs(fract(cx/.075)-.5)); sCol=mix(sCol,base*mix(.52,.80,mix(stp,.7,far)),ar); } dark+=.16*bx(-hx*.9,hx*.9,cx,.1)*smoothstep(-1.1,-.1,y)*step(y,-.1)*grime; }
     if(win>0.&&aa>.085){ // far off: a dark pane, or a lit one
       float litp=sh?.72:mt>3.5&&mt<5.5?.44:.34; float on=step(1.-litp,n1(id*3.1+seed*1.3))*uNight; vec3 lc=mix(vec3(1.,.55,.22),vec3(1.,.80,.56),r2); if(sh)lc=mix(vec3(1.,.74,.44),vec3(.9,.92,1.),step(.7,s1)); float w=win*(cross_>2.5?.6:1.); float qf=ih(id+vec2(seed,0.),3.); vec3 pane=mix(vec3(.085,.09,.095),fc,cross_<.5?.10:.30); pane=mix(pane,mix(vec3(.34,.33,.30),vec3(.16,.14,.12),step(.8,qf)),day*step(.55,qf)*(sh?.0:.55)); if(sh)pane=mix(pane,vec3(.30,.22,.13),day*.6*(.5+qf)); sCol=mix(sCol,pane,w*.92); sR=mix(sR,.22,w*.8); sM=.25*w; sEm+=on*lc*w*(sh?.62:.72)+gsky*w*(cross_<.5?.95:.72)*(.55+.9*ih(id+vec2(seed,4.),5.))+(sh?day*w*vec3(.10,.068,.036):vec3(0.)); sM*=1.-.6*day; dark*=1.-w; }
     else if(win>0.){
       vec3 vt=vec3(dot(V,sT),dot(V,sB),max(dot(V,sW),.08)); vec2 pr=clamp(vt.xy/vt.z,-3.,3.); float rec=.11; vec2 g=vec2(cx,y)-pr*rec*(1.-far); // set back into the wall
       float ex=max(abs(g.x)-hx,max(-g.y,g.y-wh)); float reveal=smoothstep(-aa,aa,ex); vec2 e=vec2(hx-abs(g.x),min(g.y,wh-g.y)); float fm=1.-smoothstep(fr-aa,fr+aa,min(e.x,e.y));
       if(cross_>.5&&cross_<1.5){ fm=max(fm,smoothstep(.035+aa,.035-aa,abs(g.x))); fm=max(fm,smoothstep(.03+aa,.03-aa,abs(g.y-wh*.64))); } else if(cross_>1.5&&cross_<2.5){ fm=max(fm,smoothstep(.03+aa,.03-aa,abs(g.y-wh*.72))); } else if(cross_<.5){ fm=max(fm,smoothstep(.03+aa,.03-aa,abs(abs(g.x)-hx*(sh?.0:.36)))); }
       vec3 S=vec3(dot(uSun,sT),dot(uSun,sB),dot(uSun,sW)); float shd=1.; if(S.z>.02){ vec2 so=S.xy/S.z*rec; shd=1.-smoothstep(-aa,aa,max(abs(cx+so.x)-hx,y+so.y-wh)); }
       // the room behind: a back wall, ceiling light, curtains
       vec2 rm=vec2(cx,y)-pr*(sh?2.6:1.5); float cur=(sh?0.:1.)*max(smoothstep(hx*.52,hx*.62,abs(g.x))*step(.35,r),step(g.y,wh*.30)*step(.6,r2)*.6); vec3 room=mix(vec3(.20,.17,.14),vec3(.34,.32,.30),r2)*(.30+.55*clamp(rm.y/wh,0.,1.)); room*=.6+.8*step(.5,fract(rm.x*.43+r*7.))*step(rm.y,wh*.55)+.2;
       float wq=ih(id+vec2(seed,1.),1.),wr=ih(id+vec2(seed,2.),2.),home=mt>3.5&&mt<8.?0.:1.; vec3 cuc=mix(vec3(.55,.52,.47),mix(vec3(.50,.30,.18),vec3(.24,.32,.40),step(.5,wr)),step(.72,ih(vec2(seed,id.y),7.))*.7); vec3 goods=vec3(0.); float gk=0.;
       if(!sh&&cross_<2.5){ if(wq<.30&&aa<.06){ float yb=wh*(.42+.42*wr); cur=max(cur,step(yb,g.y)*.95); if(g.y>yb)cuc=mix(vec3(.60,.58,.53),vec3(.30,.31,.32),step(.6,wr))*(.93+.07*step(.5,fract(g.y*22.))); if(abs(g.y-yb)<.018)cuc*=.55; }
         else if(home>.5&&wq>.62&&aa<.05){ float ox=(wr-.5)*hx*1.1; vec2 pp=vec2(g.x-ox,g.y-.10); float pot=step(max(abs(pp.x)-.065+pp.y*-.10,abs(pp.y)-.075),0.); vec2 lp=pp-vec2(0.,.24); float an=atan(lp.x,lp.y); float leaf=step(length(lp*vec2(1.,.82)),.115+.075*abs(sin(an*3.5+wr*9.))); if(wq>.90){ leaf=0.; pot=max(step(max(abs(pp.x)-.018,abs(pp.y-.05)-.15),0.),step(max(abs(pp.x)-.11+(pp.y-.28)*.35,abs(pp.y-.28)-.09),0.)); } gk=max(pot,leaf); goods=pot>leaf?mix(vec3(.42,.20,.12),vec3(.60,.58,.54),step(.4,wr)):mix(vec3(.025,.075,.022),vec3(.055,.125,.035),fract(an*2.)); } }
       else if(sh){ // the shop: things on show right behind the glass, shelves on the back wall
         vec2 dp=vec2(cx,y)-pr*.42; float ty=ih(vec2(seed,floor(ub*.5)),11.); float cw=ty<.4?.30:ty<.54?.62:.42; vec2 ci=vec2(floor((dp.x+9.)/cw)+floor(ub)*16.,ty*8.); float ca=ih(ci,12.),cb=ih(ci,13.),cc=ih(ci,14.),lx=(fract((dp.x+9.)/cw)-.5)*cw,ly=dp.y-.30; float hh=ty<.4?.16+.42*ca:ty<.54?1.42:.22+.62*ca*ca; float it;
         if(ty>=.4&&ty<.54){ float bw2=ly<.62?.05:ly<1.18?.15+.05*sin((ly-.62)*5.):.0; it=max(step(abs(lx),bw2)*step(0.,ly),step(length(vec2(lx,ly-1.34)*vec2(1.15,.85)),.095)); it*=step(cb,.72); } else it=step(abs(lx),cw*(.28+.16*cb))*step(0.,ly)*step(ly,hh); 
         goods=ware(cc)*(.45+.6*cb); if(ty>=.4&&ty<.54&&ly>1.2)goods=vec3(.36,.30,.25); if(ly<0.&&ly>-.34){ it=1.; goods=mix(vec3(.16,.105,.065),vec3(.28,.27,.255),step(.5,ty)); } if(cc>.86&&ly<hh&&ty<.4){ goods*=.6+.7*step(.5,fract(ly*14.)); }
         gk=it*(1.-far)*step(abs(g.x),hx)*step(abs(dp.x),bw*.5); float sf2=fract(rm.y/.46),iw=.055+.09*ih(vec2(floor(rm.x/1.1),floor(rm.y/.46)+ty*9.),16.),si2=ih(vec2(floor(rm.x/iw)+40.,floor(rm.y/.46)+ty*9.),15.); room=mix(vec3(.33,.265,.185),mix(vec3(.105,.075,.048),mix(vec3(.17,.135,.10),ware(si2)*.55,1.-smoothstep(.03,.10,aa)),step(.09,sf2)*step(sf2,.45+.45*fract(si2*7.))*step(.16,fract(rm.x/1.1+.08))),step(rm.y,wh*.80)); if(ih(vec2(seed,floor(ub*.25)),17.)<.55){ vec2 fq=vec2(fract(rm.x/1.7)-.5,rm.y-1.45); float fd=max(abs(fq.x)*1.7-.34,abs(fq.y)-.26); float fh2=ih(vec2(floor(rm.x/1.7)+9.,seed),18.); room=mix(mix(vec3(.34,.29,.22),vec3(.20,.235,.22),step(.5,ty)),vec3(.13,.085,.05),step(rm.y,.95)); room=mix(room,mix(vec3(.05),ware(fh2)*.9,step(fd,-.05)),step(fd,0.)*step(.3,fh2)); }
         room*=(.62+.5*clamp(rm.y/wh,0.,1.)); }
       float litp=sh?.72:mt>3.5&&mt<5.5?.44:.34; float on=step(1.-litp,n1(id*3.1+seed*1.3))*(sh?max(uNight,.30*step(.5,s4+s1*.3)):uNight); vec3 lc=mix(vec3(1.,.55,.22),vec3(1.,.80,.56),r2); if(r>.93)lc=vec3(.50,.70,1.)*.8; if(sh)lc=mix(vec3(1.,.74,.44),vec3(.9,.92,1.),step(.7,s1));
       vec3 inside=mix(room*(sh?.62:.35),cuc*(.6+.4*clamp(g.y/wh,0.,1.)),cur*.8); inside=mix(inside,goods*(sh?1.5:.9),gk*.92); float dq=ih(id+vec2(seed,6.),8.); vec3 door=dq<.22?vec3(.055,.15,.11):dq<.42?vec3(.30,.055,.045):dq<.60?vec3(.055,.12,.22):dq<.74?vec3(.045,.047,.05):dq<.88?vec3(.34,.20,.10):vec3(.50,.36,.10); { vec2 pn=vec2(abs(g.x)-hx*.46,abs(g.y-wh*.31)-wh*.20); float pd=max(pn.x,pn.y); door*=1.-.35*smoothstep(aa+.012,.0,abs(pd))+.10*step(pd,0.); door=mix(door,vec3(.62,.56,.40),step(length(vec2(g.x-hx*.72,g.y-1.02)),.035)); }
       vec3 em=on*lc*(room*3.1*(1.-cur)+cur*.62*(.55+.6*clamp(g.y/wh,0.,1.)))*(sh?.85:1.25)*(1.-gk*.75)+gk*on*lc*goods*1.6; if(sh)em+=day*inside*(.22+.25*step(.4,s4)); float gl=1.-fm; if(cross_>2.5){ gl*=step(wh*.62,g.y); inside=mix(door,inside,gl); }
       vec3 wc=mix(inside*.55,fc*(cross_>2.5?1.:.9)*mix(.55,1.,shd),fm); if(cross_>2.5&&gl<.5)wc=mix(door*mix(.55,1.,shd),wc,fm); wc=mix(wc,sCol*.42,reveal);
       float w=win; sCol=mix(sCol,wc,w); sN=mix(sN,vec3((n1(id+.5)-.5)*.035,(n1(id+.9)-.5)*.03,1.),w*(1.-reveal)); float gg=gl*w*(1.-reveal); sR=mix(sR,mix(.55,.05,gl),w*(1.-reveal)); sM=.42*gg*(1.-cur*.35); sCol=mix(sCol,sCol+vec3(.05,.06,.065),gg); sEm+=em*gg+gsky*gg*(1.-.4*cur)*(.45+1.1*n1(id+seed)); sM*=1.-.6*day*gg; dark*=1.-w;
     }
     if(sh){ float fa=bx(si+wh+.08,fh-.10,cy,aa); vec2 bi=vec2(floor(ub/2.),seed); float rw=floor(n1(bi)*12.); vec2 tu=vec2((fract(ub/2.)-.5)*2.*bw/4.4+.5,clamp(1.-(cy-si-wh-.08)/max(fh-.18-si-wh,.1),0.,1.)); float tx2=(tu.x>.01&&tu.x<.99&&n1(bi+3.)<.8&&bw>2.1&&far<.95)?texture2D(uSign,vec2(tu.x,(rw+tu.y)/12.)).r:0.; vec3 sg=mix(vec3(.05,.06,.07),mix(vec3(.25,.06,.05),vec3(.06,.16,.20),step(.5,s1)),step(.55,s4)); sg=mix(sg,s1<.5?vec3(.78,.75,.66):vec3(.80,.62,.28),tx2); sCol=mix(sCol,sg,fa*.95); sEm+=tx2*fa*uNight*(s2<.5?vec3(1.,.85,.62):vec3(.62,.88,1.))*1.5; sR=mix(sR,.4,fa); if(uNight>0.){ float up=smoothstep(.45,.0,fh-.1-cy)*fa; sEm+=up*vec3(1.,.72,.45)*.32*step(.3,s2); } }
     if(mt>2.5&&mt<3.5&&s1<.5&&nfl>3.5&&fi>.5){ float bal=bx(-.1,.85,cy,aa)*step(.5,fract(floor(ub)*.5+.25)); vec3 bc=mix(vec3(.30,.33,.34),vec3(.55,.54,.50),s2); sCol=mix(sCol,bc,bal*.85); dark+=.4*bx(.85,1.15,cy,aa)*step(.5,fract(floor(ub)*.5+.25)); sR=mix(sR,.35,bal); }
   }
   sCol*=1.-min(dark,.8);
 }
`;
function signs() { const W = ['BAGERI', 'CYKLER', 'FRISØR', 'CAFÉ NORD', 'BLOMSTER', 'BOGHANDEL', 'OPTIK', 'VINHUS', 'APOTEK', 'SKO & TØJ', 'ISENKRAM', 'KAFFEBAR'], c = document.createElement('canvas'); c.width = 512; c.height = 768; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 512, 768); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; W.forEach((t, i) => { x.font = `${i % 3 === 1 ? 'italic ' : ''}${[700, 600, 800][i % 3]} ${i % 2 ? 38 : 42}px Archivo,Arial,sans-serif`; try { x.fontStretch = i % 3 ? 'normal' : 'expanded'; x.letterSpacing = i % 2 ? '3px' : '0px'; } catch { } x.fillText(t, 256, i * 64 + 35); }); const t = new THREE.CanvasTexture(c); t.flipY = false; t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace; return t; }
export function buildCity(J, T, scene) {
  const A = J.A, n = J.nv, pos = new Int16Array(n * 3), uv = new Uint16Array(n * 2), no = new Int8Array(n * 4), mm = new Uint8Array(n * 4), co = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { pos[i * 3] = A.px[i]; pos[i * 3 + 1] = A.py[i]; pos[i * 3 + 2] = A.pz[i]; uv[i * 2] = A.u[i]; uv[i * 2 + 1] = A.v[i]; for (let k = 0; k < 3; k++) no[i * 4 + k] = A['n' + k][i]; for (let k = 0; k < 4; k++) { mm[i * 4 + k] = A['m' + k][i]; co[i * 4 + k] = A['c' + k][i]; } }
  const ix = A.i, mat = surface({}, { name: 'city', uniforms: { ...T, uSign: { value: signs() } }, vp: 'attribute vec2 aU;attribute vec4 aM;attribute vec4 aC;varying vec2 vU;flat varying vec4 vMt;flat varying vec4 vCol;', vn: 'objectNormal=normal*vec3(.08,.02,.08);', wn: 'normalize(normal)', vs: 'vU=aU*.02;vMt=aM;vCol=aC;', fp: 'varying vec2 vU;flat varying vec4 vMt;flat varying vec4 vCol;uniform sampler2D uSign;', fs: FACADE });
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
void asphalt(vec2 q,vec2 xz){ vec4 t=tc(5,q),t2=tc(5,q*.31+.7); vec3 n=tn(5,q); float f=nf(xz*.21),pt=smoothstep(.62,.66,nf(xz*.055+30.)); sCol=vec3(.132,.131,.133)*mix(vec3(1.10,1.07,1.01),vec3(1.),min(uNight*1.6,1.))*mix(t.rgb,t2.rgb,.35)*2.*(.80+.42*f)*mix(1.,.74,pt); sR=mix(.80,.88,uNight); sN=vec3(n.xy*.55,1.); }
void slabs(vec2 q,vec2 xz){ vec4 t=tc(6,q); vec3 n=tn(6,q); sCol=vec3(.165,.161,.156)*(1.14-.14*uNight)*t.rgb*2.*(.78+.4*nf(xz*.3)); sR=t.a; sN=vec3(n.xy*.5,1.); }
void setts(vec2 q,vec2 xz){ vec4 t=tc(7,q); vec3 n=tn(7,q); sCol=vec3(.185,.182,.180)*mix(vec3(1.10,1.06,1.0),vec3(1.),uNight)*t.rgb*2.*(.8+.35*nf(xz*.27)); sR=t.a; sN=vec3(n.xy*.8,1.); }
void grass(vec2 q,vec2 xz){ vec4 t=tc(8,q),t2=tc(8,q*.23+.4); vec3 n=tn(8,q); float dry=nf(xz*.035+3.); sCol=mix(vec3(.072,.094,.040),vec3(.118,.108,.062),smoothstep(.48,.74,dry)*.7)*mix(t.rgb,t2.rgb,.45)*2.*(.66+.62*nf(xz*.13)); if(uNight<.6){ vec3 v=normalize(cameraPosition-vFogW); float g=1.-max(v.y,0.),b=max(dot(-normalize(v.xz+1e-4),normalize(uSun.xz)),0.); 
#ifdef LOWQ
 float m=t2.g;
#else
 float m=ns(xz*.42+7.);
#endif
 sCol*=mix(vec3(.80,.92,.76),vec3(1.40,1.34,.98),m)*(1.+.30*g*g*g+.55*b*b*g); } sR=.95; sN=vec3(n.xy*.5,1.); }`;
export function buildLand(J, T, land, scene, stride = 1) {
  const g = land.g, mask = { uMask: { value: null }, uMaskOn: { value: 0 } };
  const mat = surface({}, { name: 'ground', reflects: true, uniforms: { ...T, ...mask }, fp: 'uniform sampler2D uMask;uniform float uMaskOn;' + GROUND_FN, fs: /* glsl */`
    vec2 xz=vFogW.xz,u=picUv(xz); vec2 lw=landAt(xz); bool in_=u.x>.002&&u.x<.998&&u.y>.002&&u.y<.998; vec4 a=in_?texture2D(uGA,u):vec4(0.,1.,step(.5,lw.y),1.); vec3 sd=(a.rgb*2.-1.)*8.; if(!in_)sd=vec3(-8.,lw.y<.5?4.:-4.,lw.y>.5?4.:-4.);
    if(sd.b>.0||(uMaskOn>.5&&in_&&texture2D(uMask,u).r>.5)) discard;
    sW=normalize(vWN); sT=vec3(1.,0.,0.); sB=vec3(0.,0.,-1.); float aa=fwidth(xz.x)+fwidth(xz.y)+.02; float yd=in_?texture2D(uGB,u).b:0.; vec2 q=vec2(xz.x,-xz.y);
    // yards and back courts
    float patchy=nf(xz*.06+11.); float opn=in_?texture2D(uGB,u).g:1.; if(yd>.4+.3*(patchy-.5)||(opn>.90+.12*(patchy-.5)&&lw.x>13.)){ grass(q,xz); sCol*=vec3(.95,.95,1.); } else { vec4 t=tc(10,q); sCol=vec3(.185,.180,.172)*t.rgb*2.*(.7+.55*patchy); sR=.93; sN=vec3(tn(10,q).xy*.5,1.); if(patchy>.56){ asphalt(q,xz); sCol*=1.25; } }
    if(sd.g>-.1){ vec3 c0=sCol; grass(q,xz); float e=smoothstep(-aa*.5,aa*.5,sd.g+.25*(ns(xz*1.7)-.5)); sCol=mix(sCol,vec3(.115,.098,.070)*(.7+.6*ns(xz*3.)),.55*smoothstep(.9,.1,sd.g+.6*(ns(xz*.8)-.5))); sCol=mix(c0,sCol,e); }
    float cu=0.; if(sd.r>-3.2){ vec2 gd=vec2(dFdx(sd.r),dFdy(sd.r)); if(sd.r<0.){ if(sd.g<.6){ if(sd.r>-.75||sd.r<-2.75) setts(q,xz); else slabs(q,xz); } cu=bx(-.34,-.02,sd.r,aa*.5)*smoothstep(150.,60.,length(vFogW-cameraPosition)); } else { asphalt(q,xz); sCol*=1.-.35*bx(0.,.35,sd.r,.12); } sCol=mix(sCol,vec3(.34,.335,.32),cu*.85); sN=mix(sN,vec3(0.,0.,1.),cu); }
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
