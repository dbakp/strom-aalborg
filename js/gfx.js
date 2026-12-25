// Light, sky, haze, shadows, street lamps, wet reflections and the finishing passes. Drawn in linear HDR, graded once at the end.
import * as THREE from '../lib/three.module.min.js';
const v3 = () => ({ value: new THREE.Vector3() }), T = v => ({ value: v ?? null });
export const sunDir = new THREE.Vector3(0, 1, 0);
export const CONES = 6;
export const JOBS = []; // pictures still being painted at start; compile() waits for them
export const U = { uSun: { value: sunDir }, uZen: v3(), uMidA: v3(), uMidB: v3(), uHorA: v3(), uHorB: v3(), uGlow: v3(), uSkyP: { value: new THREE.Vector4() }, uClA: v3(), uClB: v3(),
  uFar: T(), uFarM: { value: new THREE.Matrix4() }, uFocus: { value: new THREE.Vector4(0, 0, 0, 40) }, uHaze: T(1), uTime: T(0), uNight: T(0), uWet: T(0),
  uGA: T(), uGB: T(), uHgt: T(), uPic: { value: new THREE.Vector3(0, 0, 1) }, uGrid: { value: new THREE.Vector4(0, 0, 1, 1) }, uLamp: { value: new THREE.Vector3(1.0, .77, .50) },
  uConeP: { value: Array.from({ length: CONES }, () => new THREE.Vector4(0, -999, 0, 0)) }, uConeD: { value: Array.from({ length: CONES }, () => new THREE.Vector4(0, 0, -1, 0)) }, uBlob: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, -999, 0, 0)) }, uLs: { value: Array.from({ length: 16 }, () => new THREE.Vector4(0, 9, 0, 0)) }, uCube: T(null), uShow: T(0), uBr: { value: new THREE.Vector4(0,0,1,0) }, uNeon: { value: Array.from({ length: 8 }, () => new THREE.Vector3()) }, uNeonOn: T(0), uBnc: v3(), uClS: v3(), uFill: { value: new THREE.Vector4(1, 1, 1, 0) }, uEgg: { value: new THREE.Vector2() }, uAo: T(.3), uFadeK: { value: new THREE.Vector4(1e9, 1, -1e4, 1) }, uFadeR: T(0) }; // uFadeK here is the row of a thing that never fades
// things come and go in a dither, never at once. Each kind has a row: gone beyond x (over 1/y metres), and for the plain far model gone nearer than z (over 1/w metres).
// The distance is the same egg the lists are kept with: long ahead of the camera, short behind it (or plain metres with radial). EGG[i] is the way view i looks.
export const EGG = [], ROWS = {}; let fid = 1 << 24;
const row = k => ROWS[k] ??= new THREE.Vector4(1e9, 1, -1e4, 1);
export const fadeR = (k, out, wo = 8, inn = -1e4, wi = 1) => row(k).set(out, 1 / wo, inn, 1 / wi);
// a material of your own gets a row
export function fadeOwn(m, k, radial) { const own = m.onBeforeCompile, v = m._fk = row(k); if (m.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey) { const ck = own.toString(); m.customProgramCacheKey = () => ck; } m.defines = { ...(m.defines || {}), FADE: '' }; m.onBeforeCompile = function (sh, r) { own.call(m, sh, r); sh.uniforms.uFadeK = { value: v }; sh.uniforms.uFadeR = { value: radial ? 1 : 0 }; }; return m; }
// a shared material once more, for one kind of thing: it follows the first in everything but its row. One program serves all rows, round or egg shaped, and the first material too (it gets the row that never fades).
export function faded(m, k, radial) { const C = m._fd ??= {}, c = k + (radial ? 'r' : ''); if (C[c]) return C[c]; if (!m.defines || m.defines.FADE === undefined) { m.defines = { ...(m.defines || {}), FADE: '' }; m.needsUpdate = true; } const o = C[c] = Object.create(m), v = o._fk = row(k); Object.defineProperty(o, 'id', { value: fid++ }); o.uuid = THREE.MathUtils.generateUUID(); o._listeners = undefined; o._fd = {}; Object.defineProperty(o, 'defines', { get() { return o._df && o._ds === m.defines ? o._df : (o._ds = m.defines, o._df = { ...(m.defines || {}), FADE: '' }); }, set() { } }); o.onBeforeCompile = function (sh, r) { m.onBeforeCompile.call(m, sh, r); sh.uniforms.uFadeK = { value: v }; sh.uniforms.uFadeR = { value: radial ? 1 : 0 }; }; return o; }
export const SKY = /* glsl */`
uniform vec3 uSun,uZen,uMidA,uMidB,uHorA,uHorB,uGlow,uClA,uClB; uniform vec4 uSkyP;
vec3 skyBase(vec3 d){
  float y=max(d.y,0.), m=max(dot(d,uSun),0.), hs=dot(normalize(d.xz+1e-5),normalize(uSun.xz+1e-5))*.5+.5;
  vec3 mid=mix(uMidA,uMidB,hs*hs), hor=mix(uHorA,uHorB,hs*hs*hs);
  vec3 c=mix(hor,mid,smoothstep(0.,.18,y)); c=mix(c,uZen,smoothstep(.08,.64,y));
  return c+uGlow*(.8*pow(m,7.)*(1.-y*.6)+1.6*pow(m,60.)+3.2*pow(m,700.));
}
vec3 hazeCol(vec3 d){ d.y=abs(d.y)*.35+.012; d=normalize(d); float m=max(dot(d,normalize(vec3(uSun.x,.04,uSun.z))),0.); return skyBase(d)*.78+uGlow*.42*pow(m,6.); }
`;
const NOISE = /* glsl */`
float h21(vec2 p){uvec2 q=uvec2(ivec2(floor(p*64.+.5)));uint n=q.x*1597334677u^q.y*3812015801u;n=(n^(n>>16))*2246822519u;n=(n^(n>>13))*3266489917u;n^=n>>16;return float(n>>8)/16777216.;}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s;}`;
const CLOUDS = /* glsl */`${NOISE}
uniform float uTime;
float n3(vec3 p){ float z=floor(p.z),f=p.z-z; f=f*f*(3.-2.*f); return mix(vn(p.xy+z*vec2(37.1,17.3)),vn(p.xy+(z+1.)*vec2(37.1,17.3)),f); }
// heaped day clouds: flat underneath, boiling on top. Drawn once per light into the sky cube, so they may cost what they like
float heap(vec3 p,float cov){ float h=(p.y-1.)/.62; if(h<0.||h>1.)return 0.; vec2 b=p.xz*.62; float c=vn(b+4.2)*.62+vn(b*2.3+1.7)*.38; c=smoothstep(.70-.42*cov,.94-.30*cov,c)*(.35+.65*smoothstep(.30,.62,vn(b*.31+9.))); float top=.18+.82*c; float s=c*smoothstep(0.,.10,h)*smoothstep(top,top*.45,h); if(s<.02)return 0.;
  float e=abs(n3(p*5.3)-.5)*.9+abs(n3(p*11.7+3.)-.5)*.55+abs(n3(p*25.+7.)-.5)*.32; return max(0.,s-e*(.55+.35*h)-.03)*1.5; }
vec4 heaps(vec3 d,vec3 bg){ float inv=1./(d.y+.10); vec3 L=normalize(vec3(uSun.x,max(uSun.y,.22),uSun.z)); float T=1.,m=dot(d,uSun); vec3 c=vec3(0.); float j=h21(d.xz*913.+d.y*71.); const int N=36; float dh=.62/float(N),ds=min(dh*inv,.16);
  float ph=.62+.9*pow(max(m,0.),5.)+1.6*pow(max(m,0.),40.);
  for(int i=0;i<N;i++){ float h=1.+(float(i)+.25+j*.5)*dh; vec3 p=vec3(d.x*inv*h,h,d.z*inv*h); float r=heap(p,uSkyP.x); if(r<=0.)continue;
    float od=0.; for(int k=1;k<=4;k++) od+=heap(p+L*.055*float(k*k)*.55,uSkyP.x)*float(k)*.055; float s=max(exp(-od*9.),.42*exp(-od*2.2)); s*=1.-.45*exp(-r*7.);
    float up=(h-1.)/.62; vec3 a=uClA*(.55+.75*up)+uGlow*.10*(1.-up); vec3 e=a+uClB*s*ph; float q=exp(-r*ds*34.); c+=T*(1.-q)*e; T*=q; if(T<.02)break; }
  float f=smoothstep(.015,.17,d.y); return vec4(mix(bg*(1.-T),c,.35+.65*smoothstep(.03,.30,d.y)),1.-T)*f; }
vec3 skyFull(vec3 d,float disc){
  vec3 c=skyBase(vec3(d.x,max(d.y,0.),d.z)); float m=max(dot(d,uSun),0.);
  if(d.y>.004){
    if(uSkyP.y>0.){ vec3 q=d*190.; vec3 id=floor(q); float r=h21(id.xy+id.z*17.3); vec3 f=fract(q)-.5; c+=uSkyP.y*step(.985,r)*smoothstep(.35,.05,length(f))*(r-.985)*60.*vec3(.8,.9,1.1)*smoothstep(.1,.5,d.y)*.35; }
    vec2 p=d.xz/(d.y+.13);
    float dens=fbm(p*1.05+vec2(uTime*.004,2.3)), lit=fbm(p*1.05+vec2(uTime*.004,2.3)+uSun.xz*.22); float cv=smoothstep(.70-.26*uSkyP.x,.98-.22*uSkyP.x,dens)*smoothstep(.02,.20,d.y);
    float hi=fbm(vec2(p.x*.5+p.y*.22,p.y*1.6)*1.2+7.); if(uSkyP.y<=0.)cv*=0.; cv=max(cv,smoothstep(.55,.9,hi)*.45*uSkyP.x*smoothstep(.05,.25,d.y));
    vec3 cc=mix(uClA,uClB,clamp(.45+(dens-lit)*2.6,0.,1.)*mix(.55,1.,pow(abs(m),2.))); c=mix(c,cc,cv*.82);
    float a=atan(d.x,-d.z); vec2 q=vec2(a*4.,d.y*24.)+7.7; float b=fbm(q), b2=fbm(q+vec2(-.04,-.55)); float w=smoothstep(2.2,3.,abs(a)); if(w>0.){vec2 q2=vec2(atan(-d.x,d.z)*4.+40.,q.y);b=mix(b,fbm(q2),w);b2=mix(b2,fbm(q2+vec2(-.04,-.55)),w);}
    float band=smoothstep(.02,.06,d.y)*smoothstep(.27,.10,d.y), cl=smoothstep(.50,.66,b)*band*uSkyP.z, rim=clamp((b-b2)*5.,0.,1.); c=mix(c,uClA+rim*uClB*mix(.45,1.5,pow(abs(m),4.)),cl*(uSkyP.y>0.?.75:.55));
    if(uSkyP.y<=0.&&uSkyP.x>0.){ vec4 q=heaps(d,c); c=c*(1.-q.a)+q.rgb; }
  }
  return c+disc*uSkyP.w*vec3(70.,52.,34.)*smoothstep(.99945,.99972,dot(d,uSun));
}`;
const FULL = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
// ---- every material shares haze, far shadows, sky openness, street lamps, headlights and the soft shade under cars ----
export const WORLD = /* glsl */`
uniform float uHaze,uNight,uWet,uShow; uniform highp sampler2DShadow uFar; uniform sampler2D uGA,uGB,uHgt; uniform mat4 uFarM; uniform vec4 uFocus,uGrid; uniform vec3 uPic,uLamp;
#ifdef LIVECUBE
uniform samplerCube uCube;
#endif
uniform vec2 uEgg;
#ifdef FADE
uniform vec4 uFadeK; uniform float uFadeR;
#endif
#ifndef NC
#define NC ${CONES}
#endif
uniform vec4 uConeP[${CONES}],uConeD[${CONES}],uBlob[8],uLs[16]; uniform vec3 uNeon[8]; uniform float uNeonOn; uniform vec4 uBr; uniform vec3 uBnc,uClS; uniform vec4 uFill; uniform float uAo;
// clouds passing over the ground: one warped wave, about 300 m across
float cloudS(vec2 p){ if(uClS.x<=0.)return 1.; vec2 q=p*.0125+uClS.yz;
#ifdef LOWQ
 vec2 t=fract(vec2(q.x+.8*q.y,q.y)*.159)*2.-1.; t*=4.*(1.-abs(t)); return 1.-uClS.x*clamp((t.x*t.y-.10)*3.,0.,1.);
#endif
 q+=.8*sin(q.yx*.7+vec2(1.3,4.1)); float n=sin(q.x)*sin(q.y+.6)+.42*sin(q.x*2.3+q.y*.8)*sin(q.y*2.7+.7); return 1.-uClS.x*smoothstep(.10,.42,n); }
vec2 picUv(vec2 xz){return (xz-uPic.xy)/uPic.z;}
vec2 landAt(vec2 xz){return textureLod(uHgt,((xz-uGrid.xy)/uGrid.z+.5)/vec2(textureSize(uHgt,0)),0.).rg;}
float hazeF(vec3 w){ vec3 v=w-cameraPosition; float d=length(v),low=exp(-max(w.y-6.,0.)*.010); vec2 b=max(abs(w.xz-vec2(-115.,415.))-vec2(1520.,1520.),0.); // past the last street the air thickens
 float hz=clamp(1.-exp(-pow(d*.00118*uHaze*(.5+.8*low),1.28)-min(length(b)*.0032,1.6)*exp(-max(w.y-40.,0.)*.03)*smoothstep(60.,320.,d)),0.,.97);
#ifdef FOGWALL
 hz=max(hz,smoothstep(FOGWALL.x,FOGWALL.y,length(v.xz))); // phones: the town ends in the haze, and what lies behind it is not drawn (Gfx.far)
#endif
 return hz; }
vec3 applyHaze(vec3 c,vec3 w){ vec3 n=normalize(w-cameraPosition+1e-4); return mix(c,hazeCol(n),hazeF(w)); }
float farShade(vec3 w){ vec4 p=uFarM*vec4(w,1.); vec3 q=p.xyz*.5+.5; if(q.x<0.||q.x>1.||q.y<0.||q.y>1.)return 1.; q.z-=.0005;
#ifdef LITE
 return textureLod(uFar,q,0.);
#else
 vec2 t=1.25/vec2(textureSize(uFar,0)); return .28*textureLod(uFar,q,0.)+.18*(textureLod(uFar,q+vec3(t.x,t.y*.4,0.),0.)+textureLod(uFar,q-vec3(t.x,t.y*.4,0.),0.)+textureLod(uFar,q+vec3(-t.x*.4,t.y,0.),0.)+textureLod(uFar,q-vec3(-t.x*.4,t.y,0.),0.));
#endif
 }
// x: light from the street lamps, y: how open to the sky
#ifndef WHG_DEF
#define WHG_DEF
float wHg=9.;
#endif
vec2 street(vec3 w,vec3 n){ float h=w.y-landAt(w.xz).x; wHg=h; vec2 u=picUv(w.xz+n.xz*mix(1.6,3.5,clamp(h/8.,0.,1.))); vec2 t=texture2D(uGB,u).rg; if(u.x<0.||u.x>1.||u.y<0.||u.y>1.)return vec2(0.,1.); float up=max(n.y,0.); float l=t.r*t.r*2.*(up*smoothstep(8.5,6.,h)+(1.-up)*.30*exp(-pow(abs(max(h-3.5,0.)/4.6),2.))+(1.-up)*.03*exp(-h*.06)); { vec2 ba=uBr.zw-uBr.xy,bq=w.xz-uBr.xy; float L=length(ba); vec2 bd=ba/L; float bt=dot(bq,bd),bs=dot(bq,vec2(-bd.y,bd.x)); if(bt>-8.&&bt<L+8.&&abs(bs)<12.&&w.y>4.){ float f=mod(bt-9.,52.); vec2 p0=vec2(f>26.?f-52.:f,bs+7.3),p1=vec2(f-26.,bs-7.3); l+=(pow(1.+dot(p0,p0)/70.,-1.5)+pow(1.+dot(p1,p1)/70.,-1.5))*.7*(.35+.65*up)*smoothstep(9.,-1.,h-14.); } } return vec2(l,mix(t.g,1.,clamp(h/13.,0.,1.))); }
vec3 cones(vec3 w,vec3 n){ vec3 s=vec3(0.); { vec2 q=w.xz-cameraPosition.xz; if(dot(q,q)>13000.) return s; } for(int i=0;i<NC;i++){ vec4 p=uConeP[i]; if(p.w<=0.)continue; vec3 v=w-p.xyz; float d2=dot(v,v); if(d2>4200.)continue; float d=sqrt(d2); vec3 l=v/d; vec3 D=uConeD[i].xyz; vec3 R=normalize(vec3(-D.z,0.,D.x)); float fw=dot(l,D); if(fw>.2){ vec2 a=vec2(dot(l,R),l.y-D.y)/fw; float b=exp(-a.x*a.x*11.)*smoothstep(.055,-.015,a.y+abs(a.x)*.03)*smoothstep(-.75,-.12,a.y); b+=.35*exp(-a.x*a.x*26.)*exp(-pow(abs((a.y+.015)*16.),2.)); s+=vec3(1.,.95,.86)*b*p.w*max(dot(n,-l)*.8+.2,0.)*230./(10.+d2*.42)*smoothstep(64.,30.,d); }
  vec3 tp=p.xyz-D*uConeD[i].w-w; float t2=dot(tp,tp); if(t2<90.) s+=vec3(1.,.05,.03)*p.w*.55*max(dot(n,normalize(tp)),.08)/(1.2+t2); } return s/(1.+max(s.r,s.b)*.10); }
#if defined( REFLECTS ) || defined( CARMASK )
// what the eight nearest cars do to the ground: the soft shade under them (returned), their coloured glow (cN) and the shadow they throw in lamp light (cL). One loop for all three
float carFx(vec3 w,vec3 n,out vec3 cN,out float cL){ float s=1.; cN=vec3(0.); cL=1.; { vec2 q=w.xz-cameraPosition.xz; if(dot(q,q)>6400.) return s; }
 for(int i=0;i<8;i++){ vec4 b=uBlob[i]; vec2 v=w.xz-b.xy; float d2=dot(v,v),dy=abs(w.y-b.z); if(d2>110.||b.y<-900.)continue; vec2 f=vec2(sin(b.w),-cos(b.w)),r=vec2(-f.y,f.x),q=abs(vec2(dot(v,r),dot(v,f)));
  if(d2<16.){ vec2 e=max(q-vec2(.62,1.75),0.); s*=1.-.86*exp(-dot(e,e)*5.5)*smoothstep(.7,.0,dy); }
#if defined( REFLECTS ) && !defined( LITE )
  if(d2<40.&&uNeonOn>0.){ float rr=length(max(q-vec2(.80,1.75),0.)); cN+=uNeon[i]*(exp(-rr*rr*2.2)*1.3+.30*exp(-rr*1.4))*smoothstep(1.4,.1,dy)*(.35+.65*max(n.y,0.)); }
  if(uNight>0.&&dy<=.9){ float k=mix(16.,3.,clamp(length(max(q-vec2(.9,2.1),0.))/2.6,0.,1.)); for(int j=0;j<2;j++){ vec4 l=uLs[i*2+j]; if(l.w<.02)continue; vec2 g=(l.xz-w.xz)/max(l.y-w.y,2.); vec2 a=v+g*.42,c=v+g*1.02; vec2 qa=max(abs(vec2(dot(a,r),dot(a,f)))-vec2(.70,1.85),0.),qc=max(abs(vec2(dot(c,r),dot(c,f)+.25))-vec2(.50,.95),0.); cL*=1.-l.w*max(exp(-dot(qa,qa)*k),exp(-dot(qc,qc)*k)); } }
#endif
 } return s; }
#endif
`;
const C = THREE.ShaderChunk;
C.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogW;\n#endif';
C.fog_vertex = '#ifdef USE_FOG\n{vec4 q=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nq=instanceMatrix*q;\n#endif\nvFogW=(modelMatrix*q).xyz;}\n#endif';
C.fog_pars_fragment = `#ifdef USE_FOG\nvarying vec3 vFogW;\n${SKY}\n${WORLD}\n#endif`;
C.opaque_fragment = C.opaque_fragment.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', `gl_FragColor = vec4( outgoingLight, diffuseColor.a );
#ifdef CARMASK
 gl_FragColor.a*=2.;
#endif`);
C.fog_fragment = '#ifdef USE_FOG\n#ifdef FADE\n{vec2 fd=vFogW.xz-cameraPosition.xz;float fa=dot(fd,uEgg),fe=uFadeR<.5&&dot(uEgg,uEgg)>.5?length(vec2(fa>0.?fa*.4:fa*1.5,fd.x*uEgg.y-fd.y*uEgg.x)):length(fd);vec4 fr=uFadeK;ivec2 fp=ivec2(gl_FragCoord.xy);int fq=fp.x^fp.y;float fh=(float(((fq&1)<<3)|((fp.y&1)<<2)|(fq&2)|((fp.y&2)>>1))+.5)/16.;if(fr.y>0.&&((fr.x-fe)*fr.y<fh||(fe-fr.z)*fr.w<1.-fh))discard;}\n#endif\n{float hz=hazeF(vFogW);gl_FragColor.rgb=applyHaze(gl_FragColor.rgb,vFogW);\n#ifdef REFLECTS\ngl_FragColor.a=mix(gl_FragColor.a,1.,hz);\n#endif\n}\n#endif';
C.lights_fragment_begin = C.lights_fragment_begin.replace(/directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap[^;]*;/, m => '#ifdef USE_FOG\nif(uFocus.w>1.)\n#endif\n{ ' + m + ' }' + `
  #ifdef USE_FOG
  { float ff=smoothstep(uFocus.w*.72,uFocus.w,length(vFogW.xz-uFocus.xz)); if(ff>0.) directLight.color*=mix(1.,farShade(vFogW+inverseTransformDirection(geometryNormal,viewMatrix)*.55),ff); directLight.color*=cloudS(vFogW.xz); }
  #endif`);
// sixteen looks at the shadow picture, weighed so that its squares never show
C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.replace(/#if defined\( SHADOWMAP_TYPE_PCF \)[\s\S]*?#elif defined\( SHADOWMAP_TYPE_PCF_SOFT \)/, `#if defined( SHADOWMAP_TYPE_PCF )
 { vec2 tx=1./shadowMapSize,g=shadowCoord.xy*shadowMapSize-.5,f=fract(g),b=(floor(g)-.5)*tx; vec4 wx=vec4(1.-f.x,1.,1.,f.x),wy=vec4(1.-f.y,1.,1.,f.y); shadow=0.; for(int j=0;j<4;j++){ vec4 s; for(int i=0;i<4;i++) s[i]=texture2DCompare(shadowMap,b+vec2(float(i),float(j))*tx,shadowCoord.z); shadow+=dot(s,wx)*wy[j]; } shadow/=9.; }
#elif defined( SHADOWMAP_TYPE_PCF_SOFT )`);
// the sky and town around you, for every surface: three reads its folded cube picture with a long piece of code and four looks. Here the same picture is unfolded once per light into a small stack
// (one sheet per roughness, the sphere laid flat as an octahedron) and read with one look. 
export const ENVN = 6; const CUV0 = C.cube_uv_reflection_fragment;
C.cube_uv_reflection_fragment = CUV0.replace('#ifdef ENVMAP_TYPE_CUBE_UV', '#ifdef ENVMAP_TYPE_CUBE_UV\n#undef CUBEUV_TEXEL_WIDTH\n#undef CUBEUV_TEXEL_HEIGHT\n#undef CUBEUV_MAX_MIP\n#define CUBEUV_TEXEL_WIDTH 0.0013020833333333333\n#define CUBEUV_TEXEL_HEIGHT 0.0009765625\n#define CUBEUV_MAX_MIP 8.0').replace(/#endif\s*$/, `vec4 envQ(highp sampler3D envS,vec3 envD,float envR){
 vec3 envA=abs(envD); envD/=envA.x+envA.y+envA.z; vec2 envO=envD.y>=0.?envD.xz:(1.-abs(envD.zx))*vec2(envD.x>=0.?1.:-1.,envD.z>=0.?1.:-1.); float envN=float(textureSize(envS,0).x); return vec4(textureLod(envS,vec3(envO*(.5-.5/envN)+.5,(sqrt(clamp(envR,0.,1.))*${ENVN - 1}.+.5)/${ENVN}.),0.).rgb,1.);
}
#endif`);
C.envmap_physical_pars_fragment = C.envmap_physical_pars_fragment.replace(/textureCubeUV\( envMap,/g, 'envQ( envMap,'); C.envmap_common_pars_fragment = C.envmap_common_pars_fragment.replace('uniform sampler2D envMap;', 'uniform highp sampler3D envMap;');
if (!C.envmap_physical_pars_fragment.includes('envQ(') || !C.envmap_common_pars_fragment.includes('sampler3D') || !C.cube_uv_reflection_fragment.includes('envQ')) console.warn('sky stack hook missing');
C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.replace('texture2D( depths, uv )', 'textureLod( depths, uv, 0.0 )'); // sixteen looks in a loop: read without slopes, so Direct3D need not unroll and flatten around them
if (!C.shadowmap_pars_fragment.includes('wx=') || !C.shadowmap_pars_fragment.includes('textureLod( depths')) console.warn('shadow filter missing');
if (!C.lights_fragment_begin.includes('farShade')) console.warn('far shadow hook missing');
C.lights_fragment_end = `#if defined( USE_FOG ) && defined( RE_IndirectDiffuse ) && defined( STANDARD )
{ vec3 wN=inverseTransformDirection(geometryNormal,viewMatrix);
  #ifdef FULLBRIGHT
  vec2 st=vec2(0.,1.);
  #else
  vec2 st=street(vFogW,wN);
  #if defined( LITE ) || !( defined( REFLECTS ) || defined( CARMASK ) )
  float bl=1.;
  #else
  vec3 cN; float cL; float bl=carFx(vFogW,wN,cN,cL); st.y*=bl;
  #endif
  #ifdef LIVEAO
  st.y*=LIVEAO;
  #endif
  #endif
  st.y=mix(st.y,1.,uFill.w); // by day even a narrow street sees plenty of sky
  #ifndef FULLBRIGHT
  st.y*=1.-uAo*(1.-abs(wN.y))*exp(-max(wHg,0.)*1.5);
  #endif
  iblIrradiance=uFill.rgb*mix(vec3(dot(iblIrradiance,vec3(.3,.5,.2))),iblIrradiance,mix(.48,.5,uNight))*mix(vec3(1.,1.02,.99),vec3(1.05,1.,.94),uNight)*st.y;
  // sunlit street and walls throw warm light back into the shade
  iblIrradiance+=uBnc*(1.-max(wN.y,0.))*(.55-.45*dot(wN.xz,uSun.xz)*1.2)
  #ifndef LOWQ
  *(.35+.65*exp(-max(vFogW.y-landAt(vFogW.xz).x,0.)*.09))
  #else
  *.75
  #endif
  ; radiance*=mix(st.y,1.,.25); 
  #ifdef USE_CLEARCOAT
  #ifdef LIVECUBE
  { vec3 cR=inverseTransformDirection(reflect(-geometryViewDir,geometryClearcoatNormal),viewMatrix); vec3 cc=textureLod(uCube,cR,.4).rgb; cc=mix(cc,vec3(dot(cc,vec3(.3,.5,.2))),.62*min(uFill.w*3.,1.)); clearcoatRadiance=mix(min(cc,vec3(30.)),clearcoatRadiance,.12)*mix(bl,1.,.5); radiance=mix(radiance,textureLod(uCube,cR,3.6).rgb,.6); }
  #else
  clearcoatRadiance*=mix(st.y,1.,.45);
  #endif
  #endif
  #ifdef CARMASK
  if(uShow>0.){ vec3 sR=inverseTransformDirection(reflect(-geometryViewDir,geometryNormal),viewMatrix); vec2 q=sR.xz/max(sR.y,.05); float bxs=smoothstep(1.5,1.1,abs(q.x))*smoothstep(.62,.40,abs(q.y))*step(.05,sR.y)+.55*smoothstep(.085,.03,abs(sR.y-.20));
   #ifdef USE_CLEARCOAT
   clearcoatRadiance+=vec3(1.,.97,.92)*bxs*3.2*uShow;
   #else
   radiance+=vec3(1.,.97,.92)*bxs*1.6*uShow;
   #endif
   irradiance+=uShow*vec3(1.,.96,.90)*(1.1+1.5*max(dot(wN,normalize(vec3(.4,.8,.45))),0.)+2.2*pow(max(dot(wN.xz,normalize(cameraPosition.xz-vFogW.xz)),0.),1.5)); }
  #endif
  #if defined( REFLECTS ) && !defined( LITE )
  irradiance+=cN*uNeonOn;
  #endif
  if(uNight>0.){ 
   #if defined( LITE ) && !defined( LITECONE )
   vec3 cb=vec3(0.);
   #else
   vec3 cb=cones(vFogW,wN)*uNight*PI;
   #endif

   #ifdef CARMASK
   cb=cb*.35/(1.+cb*.12);
   #endif
   float ls=1.;
   #if defined( REFLECTS ) && !defined( LITE )
   ls=cL;
   #endif
   irradiance+=(uLamp*st.x*13.*uNight)*mix(1.,st.y,.35)*ls+cb; }
  #ifdef CARMASK
  if(uNight>.5) irradiance*=(1.-.45*smoothstep(.3,.8,dot(diffuseColor.rgb,vec3(.333))))/(1.+.16*max(irradiance.r,irradiance.g));
  #endif
}
#endif
` + C.lights_fragment_end;
// a chip that cannot draw into half floats gets pictures of eight bits. The light is then kept as the square root of a sixteenth of itself: every material writes it so (its main gets a wrapper), every pass reads it back.
// Materials that paint data and not light (patterns, masks, the passes themselves) say so with raw().
export let LDR = false; export const raw = m => { m.userData.raw = 1; return m; };
const ENCF = 'gl_FragColor.rgb=sqrt(clamp(gl_FragColor.rgb*.0625,0.,1.));', MAINRE = /void\s+main\s*\(\s*(?:void)?\s*\)/;
const enc = f => MAINRE.test(f) && !f.includes('void main0()') ? f.replace(MAINRE, 'void main0()') + `\nvoid main(){ main0(); ${ENCF} }\n` : f;
export function attach(sh, m) { for (const k in U) sh.uniforms[k] ??= U[k]; if (LDR && m && !m.userData.raw && !m.isMeshDepthMaterial && !m.isMeshDistanceMaterial && m.colorWrite !== false) sh.fragmentShader = enc(sh.fragmentShader); }
THREE.Material.prototype.onBeforeCompile = function (sh) { attach(sh, this); };
export const lite = m => { m.defines = { ...(m.defines || {}), LITE: '' }; return m; };
export function hook(mat, car) { if (mat._hk) return mat; mat._hk = 1; if (car && !mat.transparent) { mat.defines = { ...(mat.defines || {}), CARMASK: '' }; } const own = mat.onBeforeCompile, base = own === THREE.Material.prototype.onBeforeCompile, ck = mat.customProgramCacheKey; mat.onBeforeCompile = function (sh, r) { if (!base) { own.call(mat, sh, r); for (const k of ['uNight', 'uTime', 'uWet', 'uSun']) if (sh.uniforms[k] && sh.uniforms[k] !== U[k]) { const q = 'p' + k, re = new RegExp('\\b' + k + '\\b', 'g'); sh.uniforms[q] = sh.uniforms[k]; delete sh.uniforms[k]; sh.vertexShader = sh.vertexShader.replace(re, q); sh.fragmentShader = sh.fragmentShader.replace(re, q); } } attach(sh, mat); }; const key = base ? '' : (ck !== THREE.Material.prototype.customProgramCacheKey ? ck.call(mat) : own.toString().slice(0, 4000)); mat.customProgramCacheKey = () => 'h' + (car ? 1 : 0) + key; return mat; }

// ---- profiling mode. Off by default: PROF stays null and nothing below runs. F7 switches it (kept in localStorage, page reloads): 1 = A as shipped, 2 = A cold (every source gets a new number in it, so no cache anywhere knows it and the chip translates from scratch), 3 = B cold (cold, and every program translated alone and timed exactly).
// In this mode the page waits for the chip after first draws, big uploads and phases (a one pixel read), so each cost lands where it belongs. Readout top left: F2 next page, Shift+F2 back, F4 copy all pages.
let pmode = 0; try { pmode = +(localStorage.getItem('stromProf') || 0) || 0; } catch { } { const m = /[?&]prof=(\d)/.exec(location.search); if (m) pmode = +m[1]; }
export let PROF = null; export const ph = n => { if (PROF) PROF.ph(n); if (PARTS.on) part(n); };
// the parts of the start by name, on every start: what ran, from when, for how long. The diagnostics panel shows the slowest
export const PARTS = { on: true, L: [], cur: null }; const part = n => { const t = performance.now(), c = PARTS.cur; if (c) PARTS.L.push([c[0], c[1], t - c[1]]); PARTS.cur = n ? [n, t] : null; };
addEventListener('keydown', e => { if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
  if (e.code === 'F7') { e.preventDefault(); const n = (pmode + 1) % 4; let ok = false; try { n ? localStorage.setItem('stromProf', n) : localStorage.removeItem('stromProf'); ok = true; } catch { } const u = new URL(location.href); if (ok && !u.searchParams.has('prof')) location.reload(); else { n ? u.searchParams.set('prof', n) : u.searchParams.delete('prof'); location.replace(u); } }
  else if (PROF && e.code === 'F2') { e.preventDefault(); PROF.pg += e.shiftKey ? -1 : 1; PROF.show(); }
  else if (PROF && e.code === 'F4') { e.preventDefault(); PROF.copy(); } }, true);
const now = () => performance.now(), rnd = Math.round, mbs = b => (b / 1048576).toFixed(b && b < 10485760 ? 1 : 0), ZERO = { ln: 0, tn: 0, tb: 0, al: 0, bf: 0, rb: 0, mp: 0, fd: 0, fn: 0, sh: 0, w: 0 }, dif = (a, b) => { const o = {}; for (const k in ZERO) o[k] = a[k] - b[k]; return o; };
const cnt = d => [d.ln && 'p' + d.ln, d.tn && `t${d.tn}/${mbs(d.tb)}M`, d.al > 5e4 && `a${mbs(d.al)}M`, d.bf > 5e4 && `b${mbs(d.bf)}M`, d.rb > 5e4 && `r${mbs(d.rb)}M`, d.mp && 'm' + d.mp, d.fd >= 1 && `fd${rnd(d.fd)}`, d.sh >= 1 && `sh${rnd(d.sh)}`, d.w >= 1 && `w${rnd(d.w)}`].filter(Boolean).join(' ');
const SHORT = { MeshStandardMaterial: 'Std', MeshPhysicalMaterial: 'Phys', MeshBasicMaterial: 'Basic', MeshDepthMaterial: 'Depth', MeshDistanceMaterial: 'Dist', ShaderMaterial: 'Shader', RawShaderMaterial: 'Raw', PointsMaterial: 'Points', MeshLambertMaterial: 'Lamb', LineBasicMaterial: 'Line', SpriteMaterial: 'Sprite' };
const KEYF = ['USE_SHADOWMAP', 'USE_INSTANCING', 'FADE', 'FADER', 'LITE', 'CARMASK', 'REFLECTS', 'LIVECUBE', 'USE_COLOR', 'USE_MAP', 'USE_NORMALMAP', 'USE_ENVMAP', 'USE_CLEARCOAT', 'USE_TRANSMISSION', 'USE_SKINNING', 'DOUBLE_SIDED', 'USE_ALPHAHASH', 'USE_ALPHATEST', 'USE_FOG'];
const ABBR = { USE_SHADOWMAP: 'shad', USE_INSTANCING: 'inst', USE_COLOR: 'vcol', USE_NORMALMAP: 'nmap', USE_CLEARCOAT: 'coat', USE_TRANSMISSION: 'trans', USE_SKINNING: 'skin', DOUBLE_SIDED: '2side', USE_ALPHAHASH: 'ahash', USE_ALPHATEST: 'atest', USE_INSTANCING_COLOR: 'icol', USE_ENVMAP: 'env', USE_FOG: 'fog' }, abbr = k => ABBR[k] || k.replace(/^USE_/, '').toLowerCase();
class Prof {
  constructor(r, mode, o) { const x = this.x = r.getContext(), P = this, G = this.G = { ...ZERO }; this.r = r; this.mode = mode; this.o = o; this.kx = x.getExtension('KHR_parallel_shader_compile'); this.phs = []; this.ev = []; this.progs = new Map(); this.L = []; this.pend = []; this.frames = []; this.slices = []; this.ups = []; this.pg = 0; this.names = {}; this.msg = ''; this.tasks = {}; this.mem = new Map(); this.live = { tex: 0, rbuf: 0, buf: 0 }; this.peak = 0;
    this.cur = { n: 'page, script, fonts', t: 0, g: { ...G } }; const raw = this.raw = {}; for (const k of ['bindFramebuffer', 'readPixels', 'getProgramParameter']) raw[k] = x[k].bind(x);
    // one pixel of its own to read: the read comes back only when the chip has done everything before it
    { const fb = this.fb = x.createFramebuffer(), rb = x.createRenderbuffer(); x.bindRenderbuffer(x.RENDERBUFFER, rb); x.renderbufferStorage(x.RENDERBUFFER, x.RGBA8, 1, 1); x.bindFramebuffer(x.FRAMEBUFFER, fb); x.framebufferRenderbuffer(x.FRAMEBUFFER, x.COLOR_ATTACHMENT0, x.RENDERBUFFER, rb); x.bindFramebuffer(x.FRAMEBUFFER, null); x.bindRenderbuffer(x.RENDERBUFFER, null); this.px = new Uint8Array(4); }
    const W = (k, f) => { const o = x[k].bind(x); x[k] = f(o); }, cs = this.kx ? this.kx.COMPLETION_STATUS_KHR : -1, nm = {}; for (const k of ['RGBA8', 'SRGB8_ALPHA8', 'RGBA16F', 'RGBA32F', 'R8', 'RG8', 'RGB8', 'SRGB8', 'R16F', 'RG16F', 'RGB16F', 'R32F', 'RG32F', 'R11F_G11F_B10F', 'DEPTH_COMPONENT16', 'DEPTH_COMPONENT24', 'DEPTH_COMPONENT32F', 'DEPTH24_STENCIL8', 'DEPTH32F_STENCIL8', 'RGBA', 'RGB', 'RG', 'RED', 'DEPTH_COMPONENT', 'DEPTH_STENCIL', 'RGBA_INTEGER', 'RED_INTEGER']) nm[x[k]] = k.replace('DEPTH_COMPONENT', 'D').replace('DEPTH', 'D').replace('STENCIL', 'S');
    const BPI = { [x.RGBA8]: 4, [x.SRGB8_ALPHA8]: 4, [x.RGBA16F]: 8, [x.RGBA32F]: 16, [x.R8]: 1, [x.RG8]: 2, [x.RGB8]: 3, [x.SRGB8]: 3, [x.R16F]: 2, [x.RG16F]: 4, [x.RGB16F]: 6, [x.R32F]: 4, [x.RG32F]: 8, [x.R11F_G11F_B10F]: 4, [x.DEPTH_COMPONENT16]: 2, [x.DEPTH_COMPONENT24]: 4, [x.DEPTH_COMPONENT32F]: 4, [x.DEPTH24_STENCIL8]: 4, [x.DEPTH32F_STENCIL8]: 8 }, bpi = f => BPI[f] ?? 4;
    const ch = f => f === x.RGBA || f === x.RGBA_INTEGER ? 4 : f === x.RGB || f === x.RGB_INTEGER ? 3 : f === x.RG || f === x.RG_INTEGER || f === x.LUMINANCE_ALPHA ? 2 : 1, ts = t => t === x.UNSIGNED_BYTE || t === x.BYTE ? 1 : t === x.HALF_FLOAT || t === x.UNSIGNED_SHORT || t === x.SHORT ? 2 : t === x.FLOAT || t === x.UNSIGNED_INT || t === x.INT ? 4 : 0, bpp = (f, t) => ts(t) ? ch(f) * ts(t) : t === x.UNSIGNED_SHORT_5_6_5 || t === x.UNSIGNED_SHORT_4_4_4_4 || t === x.UNSIGNED_SHORT_5_5_5_1 ? 2 : 4;
    if (mode >= 2) W('shaderSource', o => (s, src) => { const re = /void\s+main\s*\(\s*(?:void)?\s*\)/g, k = (1 + Math.random() * .9).toFixed(7) + 'e-30', vs = /gl_Position/.test(src); if ((src.match(re) || []).length === 1 && (vs || /#define gl_FragColor|pc_fragColor/.test(src))) src = src.replace(re, 'void main0()') + `\nvoid main(){ main0(); ${vs ? 'gl_Position.z+=gl_Position.w*' + k : (/#define gl_FragColor/.test(src) ? 'gl_FragColor' : 'pc_fragColor') + '.r+=' + k}; }\n`; else P.cold0 = (P.cold0 || 0) + 1; o(s, src + '\n// ' + k + '\n'); });
    // programs: when each was asked for, when the chip had it ready
    W('linkProgram', o => p => { o(p); const q = { p, t: now(), ph: P.cur.n, ...P.desc(p), done: 0, blk: 0, d0: -1, k0: '', dn: 0, ds: 0, dm: 0, dw: '', seen: new Set() }; P.progs.set(p, q); P.L.push(q); G.ln++; if (mode === 3 || !P.kx) { const t = now(); raw.getProgramParameter(p, x.LINK_STATUS); q.ser = now() - t; q.done = now(); G.w += q.ser; P.note(q.ser, 'translate ' + q.nm); } else { P.pend.push(q); P.poll(); } });
    W('deleteProgram', o => p => { const q = P.progs.get(p); if (q) { q.dead = 1; if (!q.done) q.done = now(); } o(p); });
    W('getProgramParameter', o => (p, n) => { if (n === cs) return o(p, n); const t = now(), v = o(p, n), d = now() - t, q = P.progs.get(p); if (q && !q.done) q.done = now(); if (d > 1) { if (q) q.blk += d; G.w += d; P.note(d, 'page waits for ' + (q ? q.nm : '?')); } return v; });
    W('useProgram', o => p => { P.cp = p; o(p); });
    // the shape of the corners a program is drawn with (the chip may translate again for a new shape) and the kind of picture it is drawn into
    const VA = new WeakMap(), V0 = { m: [], s: null }, va = () => { const v = P.va; if (!v) return V0; let q = VA.get(v); if (!q) VA.set(v, q = { m: [], s: null }); return q; }, tn = t => t === x.FLOAT ? 'F' : t === x.UNSIGNED_BYTE ? 'B' : t === x.BYTE ? 'b' : t === x.UNSIGNED_SHORT ? 'S' : t === x.SHORT ? 's' : t === x.HALF_FLOAT ? 'H' : 'I';
    W('bindVertexArray', o => v => { P.va = v; o(v); });
    W('vertexAttribPointer', o => (i, n, t, nz, st, of) => { const q = va(); q.m[i] = n + tn(t) + (nz ? 'n' : '') + (q.m[i] && q.m[i].endsWith('d') ? 'd' : ''); q.s = null; o(i, n, t, nz, st, of); });
    W('vertexAttribIPointer', o => (i, n, t, st, of) => { const q = va(); q.m[i] = 'i' + n + tn(t); q.s = null; o(i, n, t, st, of); });
    W('vertexAttribDivisor', o => (i, d) => { const q = va(); if (d && q.m[i] && !q.m[i].endsWith('d')) { q.m[i] += 'd'; q.s = null; } o(i, d); });
    const lay = () => { const rt = r.getRenderTarget(), q = va(); return (rt ? (rt._pk ??= (rt.isWebGLCubeRenderTarget ? 'cube' : rt.isWebGL3DRenderTarget ? '3d' : rt.isWebGLArrayRenderTarget ? 'arr' : 'rt') + (rt.texture.type === THREE.HalfFloatType ? 'F16' : rt.texture.type === THREE.FloatType ? 'F32' : 'U8') + (rt.samples ? 'x' + rt.samples : '') + (rt.depthTexture ? '+dtex' : rt.depthBuffer ? '+d' : '')) : 'screen') + '|' + (q.s ??= q.m.filter(Boolean).join('')); };
    for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements']) W(k, o => (...a) => { const q = P.progs.get(P.cp); if (!q) return o(...a); const key = lay(); if (q.seen.has(key)) return o(...a); q.seen.add(key); P.sync(); const t = now(); o(...a); P.sync(); const d = now() - t; if (q.d0 < 0) { q.d0 = d; q.k0 = key; } else { q.dn++; q.ds += d; if (d > q.dm) { q.dm = d; q.dw = key; } } G.fd += d; G.fn++; P.note(d, 'first draw ' + q.nm + ' on ' + key.slice(0, 40)); });
    // pictures, buffers and render targets sent to the chip
    const BT = {}, TL = new WeakMap(), tg = t => t >= x.TEXTURE_CUBE_MAP_POSITIVE_X && t <= x.TEXTURE_CUBE_MAP_NEGATIVE_Z ? x.TEXTURE_CUBE_MAP : t, lab = (t, s) => { const q = BT[tg(t)]; if (q) TL.set(q, s); return s; }, keep = (t, by, l) => { const q = BT[tg(t)]; if (q) P.hold(q, 'tex', by * (t !== tg(t) ? 6 : 1), l); }; let RB = null; const BB = {};
    const up = (kind, l, by, call) => { const big = by >= 262144 || kind === 'mip'; if (big) P.sync(); const t = now(); call(); if (big) P.sync(); const d = now() - t; if (kind === 'tex') { G.tn++; G.tb += by; } else if (kind === 'empty') G.al += by; else if (kind === 'buf') G.bf += by; else if (kind === 'rbuf') G.rb += by; else G.mp++; if (big) { P.ups.push({ k: kind, l, mb: by / 1048576, ms: d, ph: P.cur.n, t }); P.note(d, kind + ' ' + l); } };
    W('bindTexture', o => (t, q) => { BT[t] = q; o(t, q); });
    W('texImage2D', o => (...a) => { let w, h, f, t, nul = false; if (a.length >= 9) { w = a[3]; h = a[4]; f = a[6]; t = a[7]; nul = a[8] == null; } else { const s = a[5] || {}; w = s.width ?? s.videoWidth ?? 0; h = s.height ?? s.videoHeight ?? 0; f = a[3]; t = a[4]; } const l = `${w}x${h} ${nm[a[2]] || a[2]}`; if (!a[1]) keep(a[0], w * h * bpp(f, t), l); up(nul ? 'empty' : 'tex', a[1] ? l + ' L' + a[1] : lab(a[0], l), w * h * bpp(f, t), () => o(...a)); });
    W('texSubImage2D', o => (...a) => { let w, h, f, t; if (a.length >= 9) { w = a[4]; h = a[5]; f = a[6]; t = a[7]; } else { const s = a[6] || {}; w = s.width ?? s.videoWidth ?? 0; h = s.height ?? s.videoHeight ?? 0; f = a[4]; t = a[5]; } up('tex', `${w}x${h} ${nm[f] || f}${a[1] ? ' L' + a[1] : ''}`, w * h * bpp(f, t), () => o(...a)); });
    W('texImage3D', o => (...a) => { const by = a[3] * a[4] * a[5] * bpp(a[7], a[8]), l = `${a[3]}x${a[4]}x${a[5]} ${nm[a[2]] || a[2]}`; if (!a[1]) keep(a[0], by, l); up(a[9] == null ? 'empty' : 'tex', a[1] ? l + ' L' + a[1] : lab(a[0], l), by, () => o(...a)); });
    W('texSubImage3D', o => (...a) => up('tex', `${a[5]}x${a[6]}x${a[7]} ${nm[a[8]] || a[8]}${a[1] ? ' L' + a[1] : ''}`, a[5] * a[6] * a[7] * bpp(a[8], a[9]), () => o(...a)));
    W('texStorage2D', o => (t, n, f, w, h) => { const by = w * h * bpi(f) * (n > 1 ? 4 / 3 : 1) * (t === x.TEXTURE_CUBE_MAP ? 6 : 1), l = `${w}x${h}${t === x.TEXTURE_CUBE_MAP ? ' cube' : ''} ${nm[f] || f}${n > 1 ? ' mips' : ''}`; keep(t, by, l); up('empty', lab(t, l), by, () => o(t, n, f, w, h)); });
    W('texStorage3D', o => (t, n, f, w, h, d) => { const by = w * h * d * bpi(f) * (n > 1 ? 4 / 3 : 1), l = `${w}x${h}x${d} ${nm[f] || f}${n > 1 ? ' mips' : ''}`; keep(t, by, l); up('empty', lab(t, l), by, () => o(t, n, f, w, h, d)); });
    W('generateMipmap', o => t => { const e = P.mem.get(BT[t]); if (e && !e.mip && !/ mips/.test(e.l)) { P.hold(BT[t], 'tex', e.by * 4 / 3, e.l + ' +mips'); P.mem.get(BT[t]).mip = 1; } up('mip', TL.get(BT[t]) || '?', 0, () => o(t)); });
    W('deleteTexture', o => q => { P.hold(q, 'tex', -1); o(q); }); W('bindRenderbuffer', o => (t, q) => { RB = q; o(t, q); }); W('deleteRenderbuffer', o => q => { P.hold(q, 'rbuf', -1); o(q); }); W('bindBuffer', o => (t, q) => { BB[t] = q; o(t, q); }); W('deleteBuffer', o => q => { P.hold(q, 'buf', -1); o(q); });
    W('bufferData', o => (...a) => { const d = a[1], by = typeof d === 'number' ? d : d ? d.byteLength : 0; P.hold(BB[a[0]], 'buf', by, 'buffer'); up('buf', mbs(by) + 'MB', by, () => o(...a)); });
    W('bufferSubData', o => (...a) => { const d = a[2], by = d ? (a[4] ? a[4] * (d.BYTES_PER_ELEMENT || 1) : d.byteLength) : 0; up('buf', mbs(by) + 'MB part', by, () => o(...a)); });
    W('renderbufferStorage', o => (t, f, w, h) => { P.hold(RB, 'rbuf', w * h * bpi(f), `${w}x${h} ${nm[f] || f}`); up('rbuf', `${w}x${h} ${nm[f] || f}`, w * h * bpi(f), () => o(t, f, w, h)); });
    W('renderbufferStorageMultisample', o => (t, s, f, w, h) => { P.hold(RB, 'rbuf', w * h * bpi(f) * Math.max(1, s), `${w}x${h} ${nm[f] || f} x${s} samples`); up('rbuf', `${w}x${h} ${nm[f] || f} x${s}`, w * h * bpi(f) * Math.max(1, s), () => o(t, s, f, w, h)); });
    // the shadow picture
    { const sm = r.shadowMap, sr = sm.render; sm.render = function (l, s, c) { if (!sm.enabled || (!sm.autoUpdate && !sm.needsUpdate) || !l.length) return sr.call(sm, l, s, c); P.sync(); const t = now(); sr.call(sm, l, s, c); P.sync(); const d = now() - t; G.sh += d; P.note(d, 'shadow pass'); }; }
    // frames that took long, and what happened inside them
    { let lf = 0, fg = { ...G }; const tick = () => { const n = now(), d = n - lf; if (lf && d > 120) { P.frames.push({ t: lf, ms: d, ph: P.cur.n, rdy: !!P.tr, d: dif(G, fg) }); if (P.frames.length > 400) P.frames.splice(0, 100); } lf = n; fg = { ...G }; if (!P.tr && window.__ready) P.tr = n; requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
    const el = this.el = document.createElement('pre'); el.style.cssText = 'position:fixed;left:6px;top:6px;margin:0;padding:6px 8px;background:#000d;color:#fff;font:13px/1.25 monospace;z-index:99;pointer-events:none;white-space:pre'; (document.body || document.documentElement).append(el); setInterval(() => this.show(), 700); window.__prof = this; this.ph('load city data');
  }
  sync() { const x = this.x, R = this.raw, t = now(), was = x.getParameter(x.READ_FRAMEBUFFER_BINDING); R.bindFramebuffer(x.READ_FRAMEBUFFER, this.fb); R.readPixels(0, 0, 1, 1, x.RGBA, x.UNSIGNED_BYTE, this.px); R.bindFramebuffer(x.READ_FRAMEBUFFER, was); const d = now() - t; this.G.w += d; return d; }
  hold(o, kind, by, l) { if (!o) return; const M = this.mem, L = this.live, e = M.get(o); if (e) L[e.k] -= e.by; if (by < 0) { M.delete(o); return; } M.set(o, { k: kind, by, l, t: now(), ph: this.cur.n }); L[kind] += by; this.peak = Math.max(this.peak, L.tex + L.rbuf + L.buf); }
  task(n, ms) { const q = this.tasks[n] ??= [0, 0]; q[0] += ms; q[1]++; }
  note(ms, s) { if (ms >= 15 && this.ev.length < 3000) this.ev.push({ t: now() - ms, ms, s, ph: this.cur.n }); }
  ph(n) { const c = this.cur; this.sync(); const t = now(); c.ms = t - c.t; c.d = dif(this.G, c.g); this.phs.push(c); const k = this.names[n] = (this.names[n] || 0) + 1; this.cur = { n: k > 1 ? n + '#' + k : n, t, g: { ...this.G } }; }
  poll() { if (this.pt) return; const f = () => { this.pt = 0; const t = now(), c = this.kx.COMPLETION_STATUS_KHR; this.pend = this.pend.filter(q => { if (q.done) return false; if (!this.raw.getProgramParameter(q.p, c)) return true; q.done = t; return false; }); if (this.pend.length) this.pt = setTimeout(f, 3); }; this.pt = setTimeout(f, 3); }
  desc(p) { const x = this.x; let f = '', v = ''; for (const s of x.getAttachedShaders(p) || []) { const src = x.getShaderSource(s) || ''; if (/gl_Position/.test(src)) v = src; else f = src; } const name = (/#define SHADER_NAME (\S+)/.exec(f) || [])[1], type = (/#define SHADER_TYPE (\S+)/.exec(f) || [])[1] || '?', D = new Set(); for (const m of (v + '\n' + f).matchAll(/^[ \t]*#define[ \t]+(\w+)/gm)) D.add(m[1]);
    const own = []; for (const m of f.matchAll(/uniform\s+(?:highp\s+|mediump\s+|lowp\s+)?\w+\s+(\w+)/g)) if (!U[m[1]] && m[1] !== 'uFadeK' && !/^(viewMatrix|cameraPosition|isOrthographic|modelMatrix|modelViewMatrix|projectionMatrix|normalMatrix|toneMappingExposure|opacity|diffuse|emissive|roughness|metalness|envMap\w*|receiveShadow|ambientLightColor|lightProbe|fog\w*)$/.test(m[1]) && !own.includes(m[1])) own.push(m[1]); const mine = own.filter(k => /^(u[A-Z]|[a-zA-Z]$|t[A-Z])/.test(k)), fp = (name ? [] : mine.length ? mine : type.endsWith('ShaderMaterial') ? own.slice(-3) : []).slice(0, 3).join(',').slice(0, 26);
    return { nm: (name || SHORT[type] || type) + (fp ? '{' + fp + '}' : ''), fl: f.length, vl: v.length, D }; }
  slice(i, n, L, t0, g0) { this.sync(); const by = {}; for (const o of L) { const m = [].concat(o.material)[0], k = o.name || (m && (m.name || SHORT[m.type] || m.type)) || o.type; by[k] = (by[k] || 0) + 1; } const t = now(); this.slices.push({ i, n, t: t0, ms: t - t0, objs: L.length, what: Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 4).map(e => e[0] + (e[1] > 1 ? 'x' + e[1] : '')).join(' '), d: dif(this.G, g0) }); }
  flags() { const by = {}; for (const q of this.L) (by[q.nm] ??= []).push(q); for (const k in by) { const g = by[k]; for (const q of g) { const f = g.length > 1 ? [...q.D].filter(d => !g.every(o => o.D.has(d))) : KEYF.filter(d => q.D.has(d)); q.fg = f.map(abbr).join(' ').slice(0, 52); } } }
  costs() { const S = this.L.filter(q => q.done).sort((a, b) => a.done - b.done); let prev = 0; for (const q of S) { q.cost = q.ser ?? Math.max(0, q.done - Math.max(prev, q.t)); prev = Math.max(prev, q.done); } return S; }
  inside(t, ms, n = 2) { return this.ev.filter(e => e.t >= t - 1 && e.t <= t + ms + 1).sort((a, b) => b.ms - a.ms).slice(0, n).map(e => `${e.s} ${rnd(e.ms)}`).join('; '); }
  pages() { const t = now(), G = this.G, s1 = v => (v / 1000).toFixed(1).padStart(5), all = [...this.phs, { ...this.cur, ms: t - this.cur.t, d: dif(G, this.cur.g), live: 1 }], x = this.x, e = x.getExtension('WEBGL_debug_renderer_info'), cv = this.r.domElement; this.flags(); const C = this.costs(), late = this.tr ? this.L.filter(q => q.t > this.tr) : [], sum = C.reduce((a, q) => a + q.cost, 0), P = [];
    const pl = q => `${q.nm}${q.fg ? ' [' + q.fg + ']' : ''} f${q.fl} v${q.vl}`;
    { const L = [`${(e ? String(x.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'chip unknown').slice(0, 90)}  canvas ${cv.width}x${cv.height}  shadow ${this.o.shadow} msaa ${this.o.msaa}`,
      `menu up at ${this.tr ? s1(this.tr).trim() + ' s' : '(not yet)'}   now ${s1(t).trim()} s   in phase: ${this.cur.n}   side-by-side translating: ${this.kx ? 'yes' : 'NO'}${this.cold0 ? '  sources left as they were: ' + this.cold0 : ''}`,
      `programs ${this.L.length} (${this.pend.length} not ready, ${late.length} after the menu)  translate sum ${rnd(sum)} ms   first draws ${G.fn}: ${rnd(G.fd)} ms   shadow passes ${rnd(G.sh)} ms   waited on chip ${rnd(G.w)} ms`,
      `sent: pictures ${G.tn} / ${mbs(G.tb)} MB   empty pictures ${mbs(G.al)} MB   buffers ${mbs(G.bf)} MB   render buffers ${mbs(G.rb)} MB   mipmap calls ${G.mp}`,
      (this.staged || 'no programs staged yet') + '; beside the phases: ' + (Object.entries(this.tasks).map(([k, v]) => `${k} ${rnd(v[0])} ms in ${v[1]} steps`).join(', ') || 'nothing'),
      'key: p programs, t pictures n/MB, a empty pictures MB, b buffers MB, r render buffers MB, m mipmaps, fd first draws ms, sh shadow ms, w ms waiting on chip']; P.push(['SUMMARY', L]); }
    { const big = all.filter(p => p.ms >= 12 || p.d.ln || p.d.tb > 2e5), small = all.length - big.length, sm = all.filter(p => !big.includes(p)).reduce((a, p) => a + p.ms, 0), L = big.map(p => `${s1(p.t)}s ${(p.n + (p.live ? ' (now)' : '')).padEnd(22).slice(0, 26)} ${String(rnd(p.ms)).padStart(6)} ms  ${cnt(p.d)}`); if (small) L.push(`        ${small} short phases left out, ${rnd(sm)} ms together`); for (let i = 0; i < L.length; i += 12) P.push(['PHASES (start, name, wall time, what was sent to the chip)', L.slice(i, i + 12)]); }
    P.push(['LONGEST SINGLE WAITS (everything, by time)', [...this.ev].sort((a, b) => b.ms - a.ms).slice(0, 12).map(v => `${String(rnd(v.ms)).padStart(6)} ms  ${v.s.slice(0, 84)}  @${s1(v.t).trim()}s in ${v.ph}`)]);
    P.push([`TRANSLATING: ${this.L.length} programs, sum ${rnd(sum)} ms, ${this.mode === 3 ? 'each timed alone' : 'time from one ready to the next, seen when the page was free to look'}; f v = source length`, [...C].sort((a, b) => b.cost - a.cost).slice(0, 12).map(q => `${String(rnd(q.cost)).padStart(6)} ms  ${pl(q)}  @${s1(q.t).trim()}s ${q.ph}${q.blk > 1 ? '  page waited ' + rnd(q.blk) : ''}`)]);
    P.push([`FIRST DRAWS: ${G.fn} timed, sum ${rnd(G.fd)} ms (first use of a program, then each new corner layout or target kind)`, this.L.filter(q => q.d0 >= 0).sort((a, b) => b.d0 + b.ds - a.d0 - a.ds).slice(0, 12).map(q => `${String(rnd(q.d0 + q.ds)).padStart(6)} ms  ${pl(q)}  first ${rnd(q.d0)} on ${q.k0.slice(0, 34)}${q.dn ? `; +${q.dn} more ${rnd(q.ds)} ms, worst ${rnd(q.dm)} on ${q.dw.slice(0, 30)}` : ''}`)]);
    P.push(['SLOWEST SLICES of the first frame', [...this.slices].sort((a, b) => b.ms - a.ms).slice(0, 6).flatMap(s => [`${String(rnd(s.ms)).padStart(6)} ms  slice ${s.i + 1}/${s.n} @${s1(s.t).trim()}s  ${s.objs} things: ${s.what.slice(0, 60)}  | ${cnt(s.d)}`, `           ${this.inside(s.t, s.ms, 3).slice(0, 136)}`])]);
    { const F = this.frames, a = F.filter(f => f.rdy), b = F.filter(f => !f.rdy), row = f => `${String(rnd(f.ms)).padStart(6)} ms @${s1(f.t).trim()}s in ${f.ph.slice(0, 18)} | ${cnt(f.d)} | ${this.inside(f.t, f.ms).slice(0, 80)}`; P.push([`LONG FRAMES: ${b.length} over 120 ms before the menu, ${a.length} after it. Worst after the menu:`, [...a].sort((p, q) => q.ms - p.ms).slice(0, 12).map(row)]); P.push(['LONG FRAMES before the menu (the page could not paint for this long)', [...b].sort((p, q) => q.ms - p.ms).slice(0, 12).map(row)]); }
    P.push(['SLOWEST SENDS (pictures, empty pictures, buffers, render buffers, mipmaps over 0.25 MB)', [...this.ups].sort((a, b) => b.ms - a.ms).slice(0, 12).map(u => `${String(rnd(u.ms)).padStart(6)} ms  ${u.k} ${u.l}${u.mb ? '  ' + mbs(u.mb * 1048576) + ' MB' : ''}  @${s1(u.t).trim()}s in ${u.ph}`)]);
    { const L = this.live, E = [...this.mem.values()].filter(e => e.k !== 'buf').sort((a, b) => b.by - a.by); P.push([`CHIP MEMORY NOW: pictures ${mbs(L.tex)} MB + render buffers ${mbs(L.rbuf)} MB + buffers ${mbs(L.buf)} MB = ${mbs(L.tex + L.rbuf + L.buf)} MB (highest ${mbs(this.peak)} MB). Biggest:`, E.slice(0, 12).map(e => `${mbs(e.by).padStart(6)} MB  ${e.k === 'tex' ? 'picture' : 'render buffer'} ${e.l}  made @${s1(e.t).trim()}s in ${e.ph}`)]); P.push(['CHIP MEMORY, next biggest', E.slice(12, 24).map(e => `${mbs(e.by).padStart(6)} MB  ${e.k === 'tex' ? 'picture' : 'render buffer'} ${e.l}  made @${s1(e.t).trim()}s in ${e.ph}`)]); }
    P.push([`PROGRAMS ASKED FOR AFTER THE MENU: ${late.length}`, late.slice(-12).map(q => `@${s1(q.t).trim()}s ${String(rnd(q.cost ?? 0)).padStart(6)} ms  ${pl(q)}  in ${q.ph}${q.done ? '' : '  (not ready)'}`)]);
    return P; }
  text(all) { const P = this.pages(), n = P.length, one = i => [`PROFILE ${['', 'A (as shipped, caches may help)', 'A COLD (as shipped, caches defeated)', 'B COLD (one program at a time, caches defeated)'][this.mode]}  page ${i + 1}/${n}   F2 next  Shift+F2 back  F4 copy all  F7 ${['', 'A cold', 'B cold', 'off'][this.mode]}  ${this.msg}`, P[i][0], ...P[i][1].map(l => ' ' + l.slice(0, 149))].join('\n'); if (all) return P.map((p, i) => one(i)).join('\n\n'); this.pg = ((this.pg % n) + n) % n; return one(this.pg); }
  show() { try { this.el.textContent = this.text(); } catch (e) { this.el.textContent = 'profile readout: ' + e.message; } }
  copy() { const s = this.text(true), ok = () => { this.msg = `copied ${s.length} characters`; this.show(); }, old = () => { try { const a = document.createElement('textarea'); a.value = s; document.body.append(a); a.select(); const k = document.execCommand('copy'); a.remove(); this.msg = k ? `copied ${s.length} characters` : 'copy is not allowed here'; } catch { this.msg = 'copy is not allowed here'; } this.show(); }; try { navigator.clipboard.writeText(s).then(ok, old); } catch { old(); } }
}
// what lies on the chip, counted as it is made and thrown away (pictures, render buffers, buffers), without the profile mode and its waiting: phones keep this count for the diagnostics panel
function chipCount(x) { const M = new Map(), L = { tex: 0, rbuf: 0, buf: 0 }, S = { live: L, mem: M, peak: 0 }, BT = {}, BB = {}; let RB = null; const W = (k, f) => { const o = x[k].bind(x); x[k] = f(o); }, hold = (o, k, by) => { if (!o) return; const e = M.get(o); if (e) L[e.k] -= e.by; if (by < 0) { M.delete(o); return; } M.set(o, { k, by }); L[k] += by; const t = L.tex + L.rbuf + L.buf; if (t > S.peak) S.peak = t; };
  const BPI = { [x.RGBA8]: 4, [x.SRGB8_ALPHA8]: 4, [x.RGBA16F]: 8, [x.RGBA32F]: 16, [x.R8]: 1, [x.RG8]: 2, [x.RGB8]: 3, [x.SRGB8]: 3, [x.R16F]: 2, [x.RG16F]: 4, [x.RGB16F]: 6, [x.R32F]: 4, [x.RG32F]: 8, [x.R11F_G11F_B10F]: 4, [x.DEPTH_COMPONENT16]: 2, [x.DEPTH_COMPONENT24]: 4, [x.DEPTH_COMPONENT32F]: 4, [x.DEPTH24_STENCIL8]: 4, [x.DEPTH32F_STENCIL8]: 8 }, bpi = f => BPI[f] ?? 4, ch = f => f === x.RGBA || f === x.RGBA_INTEGER ? 4 : f === x.RGB || f === x.RGB_INTEGER ? 3 : f === x.RG || f === x.RG_INTEGER || f === x.LUMINANCE_ALPHA ? 2 : 1, ts = t => t === x.UNSIGNED_BYTE || t === x.BYTE ? 1 : t === x.HALF_FLOAT || t === x.UNSIGNED_SHORT || t === x.SHORT ? 2 : t === x.FLOAT || t === x.UNSIGNED_INT || t === x.INT ? 4 : 0, bpp = (f, t) => ts(t) ? ch(f) * ts(t) : t === x.UNSIGNED_SHORT_5_6_5 || t === x.UNSIGNED_SHORT_4_4_4_4 || t === x.UNSIGNED_SHORT_5_5_5_1 ? 2 : 4, tg = t => t >= x.TEXTURE_CUBE_MAP_POSITIVE_X && t <= x.TEXTURE_CUBE_MAP_NEGATIVE_Z ? x.TEXTURE_CUBE_MAP : t, keep = (t, by) => hold(BT[tg(t)], 'tex', by * (t !== tg(t) ? 6 : 1));
  W('bindTexture', o => (t, q) => { BT[t] = q; o(t, q); }); W('texImage2D', o => (...a) => { if (!a[1]) { let w, h, f, t; if (a.length >= 9) { w = a[3]; h = a[4]; f = a[6]; t = a[7]; } else { const s = a[5] || {}; w = s.width ?? s.videoWidth ?? 0; h = s.height ?? s.videoHeight ?? 0; f = a[3]; t = a[4]; } keep(a[0], w * h * bpp(f, t)); } o(...a); }); W('texImage3D', o => (...a) => { if (!a[1]) keep(a[0], a[3] * a[4] * a[5] * bpp(a[7], a[8])); o(...a); });
  W('texStorage2D', o => (t, n, f, w, h) => { keep(t, w * h * bpi(f) * (n > 1 ? 4 / 3 : 1) * (t === x.TEXTURE_CUBE_MAP ? 6 : 1)); o(t, n, f, w, h); }); W('texStorage3D', o => (t, n, f, w, h, d) => { keep(t, w * h * d * bpi(f) * (n > 1 ? 4 / 3 : 1)); o(t, n, f, w, h, d); }); W('generateMipmap', o => t => { const e = M.get(BT[t]); if (e && !e.mip) { hold(BT[t], 'tex', e.by * 4 / 3); M.get(BT[t]).mip = 1; } o(t); });
  W('deleteTexture', o => q => { hold(q, 'tex', -1); o(q); }); W('bindRenderbuffer', o => (t, q) => { RB = q; o(t, q); }); W('deleteRenderbuffer', o => q => { hold(q, 'rbuf', -1); o(q); }); W('bindBuffer', o => (t, q) => { BB[t] = q; o(t, q); }); W('deleteBuffer', o => q => { hold(q, 'buf', -1); o(q); });
  W('bufferData', o => (...a) => { const d = a[1]; hold(BB[a[0]], 'buf', typeof d === 'number' ? d : d ? d.byteLength : 0); o(...a); }); W('renderbufferStorage', o => (t, f, w, h) => { hold(RB, 'rbuf', w * h * bpi(f)); o(t, f, w, h); }); W('renderbufferStorageMultisample', o => (t, n, f, w, h) => { hold(RB, 'rbuf', w * h * bpi(f) * Math.max(1, n)); o(t, n, f, w, h); }); return S; }
export class Gfx {
  // what makes two things share a program and its first draw: the material, how it is drawn, and the layout of its corners
  // does the start wait for this thing's program? On a phone js/seen.js says what shows on the start screen (seen, set by main); elsewhere everything but the finely made parked cars and clear panes, until stage() knows the camera
  wanted(o) { const k = this.kind(o), m = [].concat(o.material)[0]; return this.seen ? k === 'car' || (!m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial) || this.seen.has(k) : !/^(fleetnear|clear|faroof)/.test(k); }
  // what is not ready stays out of the picture (layer 0), so nothing is ever translated on the frame that would show it
  hold(q, on) { for (const o of q.objs) { if (on) { o.layers.disable(0); o.userData.held = 1; } else if (o.userData.held) { o.layers.enable(0); o.userData.held = 0; } } }
  // everything still waiting, now and side by side: on the way to a place that shows it all
  async settle() { if (!this.bgp && !this.bgq?.length) return; this.hurry = 1; try { while (this.bgp || this.bgq.length) await this.pump(); } finally { this.hurry = 0; } }
  // things made after the start: their programs one per quiet moment. The caller shows them when this is done
  async quietly(root) { const D = this.wd ??= new Map(), G = new Map(); root.traverse(o => { if (!o.material || !o.geometry) return; const k = this.key(o); if (D.has(k)) return; const q = G.get(k); if (q) q.objs.push(o); else G.set(k, { k, objs: [o], rep: o, w: 2 }); }); for (const [k, q] of G) { D.set(k, 1); (this.bgq ??= []).push(q); } while (this.bgp || this.bgq.length) await this.pump(); }
  kind(o) { const m = [].concat(o.material)[0]; return o.userData.car ? 'car' : (m.name || o.name || m.type) + (o.isInstancedMesh ? '/i' : ''); } // its everyday name, for js/seen.js
  key(o) { const gs = this.gsig ??= new WeakMap(), sig = q => { let s = gs.get(q); if (s === undefined) { s = q.index ? 'x' : ''; for (const k in q.attributes) { const a = q.attributes[k], d = a.isInterleavedBufferAttribute ? a.data : a; s += k + a.itemSize + (d.array ? d.array.constructor.name[0] + d.array.BYTES_PER_ELEMENT : '') + (a.normalized ? 'n' : '') + ','; } gs.set(q, s); } return s; }, ep = (this.sun.castShadow ? 's' : '') + (this.scene.environment ? 'e' : '') + (this.r.shadowMap.enabled ? 'm' : '');
    return ep + [].concat(o.material).map(m => m.id + '.' + m.version).join('+') + (o.isInstancedMesh ? 'i' + (o.instanceColor ? 'c' : '') : '') + (o.isSkinnedMesh ? 'k' : '') + (o.isPoints ? 'p' : o.isLine ? 'l' : '') + (o.receiveShadow ? 'r' : '') + (o.castShadow ? 'c' : '') + '|' + sig(o.geometry); }
  constructor(canvas, o) {
    this.o = o; if (o.msaa > 2 && Math.min(devicePixelRatio || 1, o.dpr || 1) ** 2 * innerWidth * innerHeight > (o.msaaPx || 1.7e6)) o.msaa = 2; // four samples of half float and depth cost 48 bytes a pixel: on a big screen two do. Decided once: every picture the scene is drawn into has the same samples, or the chip builds each program once more per kind
    // ?noext=1 pretends the chip has none of the optional extensions, so the paths without them are walked in the tests
    const A = { antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false, ...(o.phone ? { depth: false } : {}) }; if (/[?&]noext=1/.test(location.search) || window.__force?.noext) { const x = canvas.getContext('webgl2', A); if (x) { const ge = x.getExtension.bind(x), gs = x.getSupportedExtensions.bind(x), OFF = /color_buffer|float_linear|parallel_shader|multisampled_render|anisotropic|float_blend|provoking|clip_cull|shared_exponent|multi_draw/i; x.getExtension = n => OFF.test(n) ? null : ge(n); x.getSupportedExtensions = () => (gs() || []).filter(n => !OFF.test(n)); A.context = x; } }
    if (o.maxTex || A.context) { const w = console.warn; console.warn = function (a) { if (typeof a === 'string' && /Texture has been resized|DataTexture is too big|extension not supported/.test(a)) return; return w.apply(console, arguments); }; } // three says these aloud; here they are meant
    const r = this.r = new THREE.WebGLRenderer({ canvas, ...A }); { const x = r.getContext(), E = n => { try { return !!x.getExtension(n); } catch { return false; } }, c = this.caps = {}; for (const n of ['EXT_color_buffer_half_float', 'EXT_color_buffer_float', 'OES_texture_float_linear', 'KHR_parallel_shader_compile', 'WEBGL_multisampled_render_to_texture', 'EXT_texture_filter_anisotropic', 'WEBGL_debug_renderer_info']) c[n] = E(n); // every extension the game or three asks for. None is needed: without the first two the pictures hold eight bits, without the others something is a little slower or plainer
      this.missing = Object.keys(c).filter(k => !c[k]); LDR = !(c.EXT_color_buffer_half_float || c.EXT_color_buffer_float); this.ldr = LDR; this.T = LDR ? THREE.UnsignedByteType : THREE.HalfFloatType; if (LDR) { o.cube = 0; o.blur = 0; C.cube_uv_reflection_fragment = C.cube_uv_reflection_fragment.replace('return vec4(textureLod(envS,', 'vec3 envC=textureLod(envS,').replace(',0.).rgb,1.);\n}', ',0.).rgb; return vec4(envC*envC*16.,1.);\n}'); if (!C.cube_uv_reflection_fragment.includes('envC*envC')) console.warn('sky stack: eight bit reading missing'); } }
    // phones: no picture goes to the chip wider than maxTex (three makes it smaller on the way)
    if (o.maxTex) { const c = r.capabilities; this.maxT = c.maxTextureSize; c.maxTextureSize = Math.min(c.maxTextureSize, o.maxTex); }
    if (o.wall) C.fog_pars_fragment = `#define FOGWALL vec2(${o.wall[0].toFixed(1)},${o.wall[1].toFixed(1)})\n` + C.fog_pars_fragment;
    if (o.cube === 0) C.fog_pars_fragment = C.fog_pars_fragment.replace('#ifdef USE_FOG\n', '#define LOWQ\n#ifdef USE_FOG\n'); if (o.cones < CONES && !C.fog_pars_fragment.includes('#define NC ')) C.fog_pars_fragment = '#define NC ' + o.cones + '\n' + C.fog_pars_fragment;
    r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.autoClear = false; r.info.autoReset = false; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.setPixelRatio(1); r.setClearColor(0, 1); if (pmode) PROF = new Prof(r, pmode, o); else if (o.phone) this.mem = chipCount(r.getContext()); if (o.phone) { const x = r.getContext(), W = this.waits = { ask: 0, draw: 0 }; for (const k of ['getProgramParameter', 'getProgramInfoLog']) { const f = x[k].bind(x); x[k] = (...a) => { if (!PARTS.on) return f(...a); const t = performance.now(), v = f(...a); W.ask += performance.now() - t; return v; }; } } /* how long the page stands and waits for the chip during the start, for the diagnostics panel */
    if (o.phone && !pmode && !navigator.webdriver) r.debug.checkShaderErrors = false; /* three asks the chip for its remarks on every program, and each question waits its turn behind the work under way. The tests still ask */
    // how long the chip takes to translate each program, for the readout; and all of them side by side instead of in a queue
    { const x = r.getContext(), o = x.getProgramInfoLog.bind(x), T = this.slow = []; x.getProgramInfoLog = p => { const t = performance.now(), v = o(p), d = performance.now() - t; if (d > 150) { let n = '?', q = ''; try { for (const s of x.getAttachedShaders(p)) { const m = /#define SHADER_NAME (\S+)/.exec(x.getShaderSource(s)); if (m) n = m[1]; q += x.getShaderSource(s).slice(-90).replace(/\s+/g, ' '); } if (n === '?' || n === 'ShaderMaterial') n = q.slice(0, 34); } catch { } T.push(n + ' ' + (d | 0)); } return v; }; }
    this.scene = new THREE.Scene(); this.scene.fog = new THREE.FogExp2(0xffffff, .001); this.scale = 1;
    const su = {}; for (const k of ['uSun', 'uZen', 'uMidA', 'uMidB', 'uHorA', 'uHorB', 'uGlow', 'uClA', 'uClB', 'uSkyP', 'uTime']) su[k] = U[k]; this.su = su;
    const HD = e => LDR ? `(${e}*${e}*16.)` : e; this.uvS = { value: new THREE.Vector2(1, 1) }; this.uvM = { value: new THREE.Vector2(1, 1) };
    this.skyRT = new THREE.WebGLCubeRenderTarget(o.sky || (o.cube > 100 ? 1024 : 512), { type: this.T, generateMipmaps: false, depthBuffer: false }); /* nothing in the sky is sorted by depth: no depth buffers for its six sides */ this.skyCam = new THREE.CubeCamera(.1, 20, this.skyRT); this.skyS = new THREE.Scene(); this.skyS.add(new THREE.Mesh(new THREE.SphereGeometry(5, 48, 32), new THREE.ShaderMaterial({ name: 'skycube', side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, uniforms: su, vertexShader: 'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec3 vD;${SKY}${CLOUDS}void main(){gl_FragColor=vec4(skyFull(normalize(vD),0.),1.);}` })));
    const sky = this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.ShaderMaterial({ name: 'skydome', side: THREE.BackSide, depthWrite: false, depthFunc: THREE.LessEqualDepth, fog: false, uniforms: { ...su, tSky: { value: this.skyRT.texture } }, vertexShader: 'varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=p.xyww;}', fragmentShader: `varying vec3 vD;uniform samplerCube tSky;uniform vec3 uSun;uniform vec4 uSkyP;void main(){vec3 d=normalize(vD);gl_FragColor=vec4(${HD('textureLod(tSky,d,0.).rgb')}+uSkyP.w*vec3(70.,52.,34.)*smoothstep(.99945,.99972,dot(d,uSun)),1.);}` }));
    sky.frustumCulled = false; sky.renderOrder = 9; this.scene.add(sky); this.cells = [];
    r.setOpaqueSort((a, b) => a.renderOrder - b.renderOrder || (a.object.userData.z ?? a.z) - (b.object.userData.z ?? b.z) || a.id - b.id);
    const es = this.es = new THREE.Scene(); es.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), new THREE.ShaderMaterial({ name: 'skytown', side: THREE.BackSide, uniforms: { ...su, uNight: U.uNight, tSky: { value: this.skyRT.texture } }, vertexShader: 'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec3 vD;uniform float uNight;uniform samplerCube tSky;${SKY}${NOISE}
      void main(){vec3 d=normalize(vD);vec3 c=min(${HD('textureLod(tSky,normalize(vec3(d.x,max(d.y,.001),d.z)),0.).rgb')},vec3(5.)); // the sky cube is painted first (light): its clouds are not worked out a second time here

      float a=atan(d.x,-d.z)*6.; float sk=.10+.07*h21(vec2(floor(a*1.3),1.))+.05*h21(vec2(floor(a*3.1),4.)); // a soft line of houses around you
      vec3 hor=skyBase(normalize(vec3(d.x,.02,d.z))); vec3 town=hor*vec3(.30,.27,.25); vec2 g=vec2(a*5.,d.y*42.); float win=step(.62,h21(floor(g)))*step(.25,fract(g.x))*step(.3,fract(g.y)); town+=uNight*vec3(1.,.68,.36)*win*.55*step(d.y,sk-.02); town+=uNight*vec3(1.,.72,.42)*.9*smoothstep(.045,.0,abs(d.y-.055))*step(.8,h21(vec2(floor(a*2.),9.)));
      c=mix(town,c,smoothstep(sk-.012,sk+.012,d.y)); vec3 gr=hor*vec3(.26,.24,.22)+uGlow*.04+uNight*vec3(.05,.036,.02); gl_FragColor=vec4(d.y<0.?mix(town,gr,smoothstep(0.,.15,-d.y)):c,1.);}` })));
    const sun = this.sun = new THREE.DirectionalLight(0xffffff, 1); sun.castShadow = !o.noSun; /* noSun: no moving shadows at all, the far shadow picture does everything (the lightest phones) */ sun.shadow.mapSize.set(o.shadow, o.shadow); const sc = sun.shadow.camera, R = this.shR = o.shadowR; sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.near = 1; sc.far = 420; sun.shadow.bias = -.00016; sun.shadow.normalBias = .085; sun.shadow.radius = 1.15; this.scene.add(sun, sun.target); U.uFocus.value.w = R * .94;
    this.lx = new THREE.Vector3(); this.ly = new THREE.Vector3();
    this.fs = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.fs.frustumCulled = false; this.fsS = new THREE.Scene(); this.fsS.add(this.fs); this.fsC = new THREE.Camera(); this.passes();
    { const ps = this.postS = new THREE.Scene(); for (const m of [this.mSsr, this.mLit, this.mDown, this.mUp, this.mRay, this.mOut]) { const q = new THREE.Mesh(this.fs.geometry, m); q.frustumCulled = false; ps.add(q); } const ask = q => r.compileAsync(q, this.fsC).catch(() => { }); try { this.asked = Promise.all([ask(this.skyS), ask(es)]); ask(ps); } catch (e) { console.warn('early', e.message); } } // the sky and the finishing passes are asked for now: the chip translates them while the town is loaded and built
    this.v = new THREE.Vector3(); this.v2 = new THREE.Vector3(); this.sets = []; this.par = +(/[?&]par=(\d+)/.exec(location.search) || [])[1] || Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) >> 1));
  }
  passes() {
    // the passes read whole pictures without smaller copies: say so, and their loops stay loops. On phones (fixed) the pictures keep their size and only a part of them is drawn into: every look is scaled into that part (uvS) and kept inside it (uvM).
    // With eight bit pictures every look at light is unpacked (z is depth and stays) and every pass but the last packs what it writes.
    const o = this.o, F = !!o.fixed, pre = (F ? 'uniform vec2 uvS,uvM;\n' : '') + (LDR ? 'vec4 hdrD(vec4 c){return vec4(c.rgb*c.rgb*16.,c.a);}\n' : ''), tx = fs => fs.replace(/texture2D\((\w+),((?:[^()]|\([^()]*\))*)\)/g, (m, t, u) => { const e = `textureLod(${t},${F ? `clamp(${u},vec2(0.),uvM)*uvS` : u},0.)`; return LDR && t !== 'z' ? `hdrD(${e})` : e; }),
      M = (name, fs, u, last) => raw(new THREE.ShaderMaterial({ name, vertexShader: FULL, fragmentShader: pre + (LDR && !last ? enc(tx(fs)) : tx(fs)), uniforms: F ? { ...u, uvS: this.uvS, uvM: this.uvM } : u, depthTest: false, depthWrite: false, fog: false })), V2 = () => ({ value: new THREE.Vector2() }), M4 = () => ({ value: new THREE.Matrix4() });
    // reflections found on the screen itself: wet streets, puddles and the fjord
    this.mSsr = M('ssr', /* glsl */`varying vec2 vUv;uniform sampler2D t,z;uniform mat4 P,iP,V,iV;uniform vec3 cam;uniform float uTime,k,ng;${SKY}${NOISE}
      vec3 vp(vec2 u,float d){vec4 p=iP*vec4(vec3(u,d)*2.-1.,1.);return p.xyz/p.w;}
      void main(){ float a=texture2D(t,vUv).a; if(a>=.985){gl_FragColor=vec4(0.);return;}
        float d=texture2D(z,vUv).r; vec3 p=vp(vUv,d), w=(iV*vec4(p,1.)).xyz; vec3 N=vec3(0.,1.,0.); float dist=length(p);
        if(w.y<.6){ vec2 q=w.xz; float f=1./(1.+dist*.012); vec2 g=vec2(vn(q*.55+uTime*vec2(.5,.3))-vn(q*.55+uTime*vec2(.5,.3)+vec2(.3,0.)),vn(q*.55+uTime*vec2(.5,.3))-vn(q*.55+uTime*vec2(.5,.3)+vec2(0.,.3)))*.6+vec2(vn(q*2.1-uTime*.9)-.5,vn(q*2.1+9.-uTime*.8)-.5)*.16; ${o.ssr > 14 ? 'if(dist<70.){ float nr=1.-dist/70.; g+=vec2(vn(q*6.7+uTime*vec2(1.3,.4))-.5,vn(q*6.7+31.-uTime*vec2(.5,1.2))-.5)*.22*nr*nr; }' : ''} N=normalize(vec3(g.x*f,1.,g.y*f)); }
        else { vec2 q=w.xz*3.; N=normalize(vec3((vn(q)-.5)*.035,1.,(vn(q+17.)-.5)*.035)); }
        vec3 R=reflect(normalize(w-cam),N); R.y=max(R.y,.004); vec3 rv=mat3(V)*R; vec3 sky=skyBase(R); if(w.y>=.6) sky*=ng;
        float j=h21(gl_FragCoord.xy+fract(uTime)*17.), st=.35, tt=st*(.4+.8*j), hit=0., pt=0.; vec2 hu=vec2(0.); vec3 q0=p+(mat3(V)*N)*(.02+dist*.0015);
        for(int i=0;i<${o.ssr};i++){ vec3 q=q0+rv*tt; if(q.z>-.3)break; vec4 c=P*vec4(q,1.); vec2 u=c.xy/c.w*.5+.5; if(u.x<0.||u.x>1.||u.y>1.||u.y<0.)break; float zz=-vp(u,texture2D(z,u).r).z, dz=-q.z-zz;
          if(dz>0.&&dz<st*1.6+.35){ float lo=pt,hi=tt; for(int b=0;b<4;b++){float m=(lo+hi)*.5; vec3 qm=q0+rv*m; vec4 cm=P*vec4(qm,1.); vec2 um=cm.xy/cm.w*.5+.5; float zm=-vp(um,texture2D(z,um).r).z; if(-qm.z>zm){hi=m;hu=um;}else lo=m;} if(hu==vec2(0.))hu=u; hit=1.; break; }
          pt=tt; st*=${(o.ssr > 30 ? 1.17 : o.ssr > 18 ? 1.27 : o.ssr > 12 ? 1.46 : 1.62).toFixed(2)}; tt+=st; }
        vec3 c=sky; if(hit>0.){ vec2 e=smoothstep(vec2(0.),vec2(.07),hu)*smoothstep(vec2(1.),vec2(.93),hu); vec4 s=texture2D(t,hu); c=mix(sky,min(s.rgb,vec3(24.)),e.x*e.y*smoothstep(260.,120.,tt)); }
        gl_FragColor=vec4(c,clamp((hit>0.?tt:60.)/60.,0.02,1.)); }`, { t: T(), z: T(), P: M4(), iP: M4(), V: M4(), iV: M4(), cam: v3(), k: T(1), ng: T(1), ...this.su });
    // puts the reflections on the street and smears what rushes past, never the car itself
    this.mLit = M('lit', (o.taps ? '#define NL 4\n' : '#define NL 6\n') + /* glsl */`varying vec2 vUv;uniform sampler2D t,z,s;uniform mat4 re;uniform vec2 px;uniform float amt,wetB;
      vec3 lit(vec2 u,vec4 c){ float k=1.-min(c.a,1.); if(k<.015)return c.rgb; vec4 m=texture2D(s,u); float sp=m.a*.030*wetB+px.y*1.2; vec3 r=m.rgb*.30; float w=.30; float jj=fract(sin(dot(gl_FragCoord.xy,vec2(39.3,11.7)))*43758.5)-.5; for(int i=1;i<NL;i++){float f=(float(i)+jj)/float(NL-1); float g=.17*(1.15-f*.8); r+=(texture2D(s,u+vec2(0.,sp*f)).rgb+texture2D(s,u-vec2(0.,sp*f*.8)).rgb)*g; w+=g*2.;} return c.rgb+r/w*k; }
      void main(){ vec4 c=texture2D(t,vUv); vec3 a=lit(vUv,c);
        ${o.blur ? `if(amt>0.&&c.a<1.35){ float d=texture2D(z,vUv).r; vec4 q=re*vec4(vec3(vUv,d)*2.-1.,1.); vec2 v=(vUv-(q.xy/q.w*.5+.5))*amt; float l=length(v); if(l>.045)v*=.045/l; if(l>px.y*1.2){ float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453),n=1.; for(int i=0;i<${o.taps||9};i++){ vec2 u=vUv+v*((float(i)+j)/${(o.taps||9).toFixed(1)}-.5); vec4 e=texture2D(t,u); if(e.a<1.35){a+=e.rgb+texture2D(s,u).rgb*(1.-min(e.a,1.));n+=1.;} } a/=n; } }` : ''}
        gl_FragColor=vec4(a,1.); }`, { t: T(), z: T(), s: T(), re: M4(), px: V2(), amt: T(0), wetB: T(1) });
    this.mDown = M('down', `varying vec2 vUv;uniform sampler2D t;uniform vec2 px;uniform float first,thr;void main(){vec3 a=max(texture2D(t,vUv).rgb,0.)*4.;for(int i=0;i<4;i++){vec2 o=vec2(float(i&1),float(i>>1))*2.-1.;a+=texture2D(t,vUv+o*px).rgb*2.;}for(int i=0;i<4;i++){vec2 o=i<2?vec2(float(i)*2.-1.,0.):vec2(0.,float(i-2)*2.-1.);a+=texture2D(t,vUv+o*px*2.).rgb;}a/=16.;if(first>.5){if(!(a.r<1e4))a=vec3(0.);a=min(a,vec3(9.));float l=max(a.r,max(a.g,a.b));a*=smoothstep(thr*.5,thr*2.2,l);}gl_FragColor=vec4(a,1.);}`, { t: T(), px: V2(), first: T(0), thr: T(1.2) });
    this.mUp = M('up', 'varying vec2 vUv;uniform sampler2D t,b;uniform vec2 px;uniform float k;void main(){vec3 a=vec3(0.);for(int i=0;i<4;i++){vec2 o=vec2(float(i&1),float(i>>1))*2.-1.;a+=texture2D(t,vUv+o*px*.75).rgb;}gl_FragColor=vec4(texture2D(b,vUv).rgb+a*.25*k,1.);}', { t: T(), b: T(), px: V2(), k: T(1) });
    this.mRay = M('ray', 'varying vec2 vUv;uniform sampler2D t;uniform vec2 s;uniform float k;void main(){vec2 d=(s-vUv)/26.*.86;vec2 p=vUv+d*fract(sin(dot(gl_FragCoord.xy,vec2(12.9,78.2)))*43758.5);vec3 a=vec3(0.);float w=1.;for(int i=0;i<26;i++){vec3 c=texture2D(t,p).rgb;a+=min(c,vec3(5.))*w;w*=.955;p+=d;}gl_FragColor=vec4(a/26.*k,1.);}', { t: T(), s: V2(), k: T(1) });
    this.mOut = M('out', (o.taps ? '#define NB 4\n' : '#define NB 7\n') + /* glsl */`varying vec2 vUv;uniform sampler2D t,b,y;uniform float flip,boost,uT,fade,asp,sat,expo,con,bk,vig,toe,grn;uniform vec3 fcol,lo,hi;uniform vec2 px;
      vec3 aces(vec3 x){const mat3 a=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777),b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);x=a*x;x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081);return clamp(b*x,0.,1.);}
      vec3 S(vec2 u){return texture2D(t,u).rgb;}
      ${o.fxaa ? 'vec3 W(vec2 u){vec3 x=S(u);return x/(1.+x);} float LM(vec3 w){return dot(w,vec3(.299,.587,.114));}' : ''}
      vec2 fu;
      void main(){fu=flip>.5?vec2(1.-vUv.x,vUv.y):vUv;vec2 c=fu-vec2(.5,.48);float r=length(c*vec2(asp>1.?1.:asp,asp>1.?1./asp*1.3:1.));vec3 a;float k=boost*smoothstep(.22,.7,r)*.05;
        if(k>.0008){a=vec3(0.);float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);for(int i=0;i<NB;i++){float f=(float(i)+j)/float(NB);vec2 p=fu-c*k*f*2.2;a+=vec3(S(p+c*k*.12).r,S(p).g,S(p-c*k*.12).b);}a/=float(NB);}
        ${o.fxaa ? /* no extra samples in the scene picture: edges are found here and smoothed along their run, in tone-compressed light so that bright edges smooth too */ `else{vec3 rM=W(fu),rA=W(fu+vec2(-.5,-.5)*px),rB=W(fu+vec2(.5,-.5)*px),rC=W(fu+vec2(-.5,.5)*px),rD=W(fu+vec2(.5,.5)*px);float lM=LM(rM),lA=LM(rA),lB=LM(rB),lC=LM(rC),lD=LM(rD),l0=min(lM,min(min(lA,lB),min(lC,lD))),l1=max(lM,max(max(lA,lB),max(lC,lD)));
          if(l1-l0<max(.016,l1*.09)){a=rM/(1.-min(rM,vec3(.995)));}else{vec2 dir=vec2(-((lA+lB)-(lC+lD)),(lA+lC)-(lB+lD));float rc=1./(min(abs(dir.x),abs(dir.y))+max((lA+lB+lC+lD)*.03125,.0078125));dir=clamp(dir*rc,-8.,8.)*px;
            vec3 q1=.5*(W(fu+dir*(1./3.-.5))+W(fu+dir*(2./3.-.5))),q2=q1*.5+.25*(W(fu-dir*.5)+W(fu+dir*.5));float l2=LM(q2);vec3 w=(l2<l0||l2>l1)?q1:q2;a=w/(1.-min(w,vec3(.995)));}}` : `else{a=S(fu);vec3 e=(S(fu+vec2(px.x,0.))+S(fu-vec2(px.x,0.))+S(fu+vec2(0.,px.y))+S(fu-vec2(0.,px.y)))*.25;vec3 w=a/(1.+a),we=e/(1.+e);w=clamp(w+(w-we)*.35,0.,.995);a=w/(1.-w);}`}
        a+=texture2D(b,fu).rgb*bk+texture2D(y,fu).rgb; a*=expo*(1.03-vig*smoothstep(.35,1.,r));
        a=aces(a); float l=dot(a,vec3(.2126,.7152,.0722)); a=mix(vec3(l),a,sat); a=mix(a*lo,a*hi,smoothstep(.05,.6,l)); a=mix(a,a*a*(3.-2.*a),con); a=max(a-toe,0.)/(1.-toe);
        a=mix(a,fcol,fade); a=pow(max(a,0.),vec3(1./2.2)); { uvec2 gq=uvec2(gl_FragCoord.xy)+uvec2(uint(uT*977.)); uint gn=gq.x*1597334677u^gq.y*3812015801u; gn=(gn^(gn>>16))*2246822519u; gn^=gn>>13; float gl=dot(a,vec3(.3,.5,.2)); a+=(float(gn>>8)/16777216.-.5)*grn*(.45+1.1*gl*(1.-gl)*2.); } gl_FragColor=vec4(a,1.);}`,
      { t: T(), b: T(), y: T(), flip: T(0), boost: T(0), uT: T(0), fade: T(0), asp: T(1), sat: T(1.1), expo: T(1), con: T(.2), bk: T(.08), vig: T(.4), toe: T(0), grn: T(.011), fcol: { value: new THREE.Vector3(0, 0, 0) }, lo: v3(), hi: v3(), px: V2() }, true);
  }
  light(p) { // a preset from config
    const s = (k, a) => U[k].value.fromArray(a); sunDir.fromArray(p.sun).normalize(); s('uZen', p.zen); s('uMidA', p.midA); s('uMidB', p.midB); s('uHorA', p.horA); s('uHorB', p.horB); s('uGlow', p.glow); s('uSkyP', p.sky); s('uClA', p.cloudA); s('uClB', p.cloudB); U.uHaze.value = p.haze; U.uNight.value = p.night; U.uWet.value = p.wet;
    this.sun.color.setRGB(...p.sunCol); this.sun.intensity = p.sunI; this.p = p; const g = this.mOut.uniforms; g.sat.value = p.grade.sat; g.lo.value.fromArray(p.grade.lo); g.hi.value.fromArray(p.grade.hi); g.con.value = p.grade.con; g.expo.value = p.expo; g.vig.value = p.grade.vig ?? (p.night > .5 ? .40 : .24); g.toe.value = p.grade.toe ?? 0; g.grn.value = p.grade.grn ?? (p.night > .5 ? .016 : .010); this.mSsr.uniforms.ng.value = p.grade.skyRef ?? 1; U.uClS.value.x = p.cl || 0; U.uBnc.value.fromArray(p.bnc || [0, 0, 0]); U.uFill.value.fromArray(p.fill || [1, 1, 1, 0]); U.uAo.value = p.ao ?? .34; g.bk.value = p.grade.bloom ?? (p.night > .5 ? .115 : .07); this.mDown.uniforms.thr.value = p.grade.thr ?? (p.night > .5 ? .9 : 1.7); this.mLit.uniforms.wetB.value = p.grade.streak ?? (p.wet > .5 ? 1 : .6);
    this.lx.crossVectors(new THREE.Vector3(0, 1, 0), sunDir).normalize(); this.ly.crossVectors(sunDir, this.lx).normalize();
    ph('sky cube'); this.skyCam.update(this.r, this.skyS); if (LDR) { ph('sky stack'); this.envStackL(); this.scene.environmentIntensity = p.env; } else { ph('sky for surfaces (PMREM)'); const pm = new THREE.PMREMGenerator(this.r); this.env?.dispose(); this.env = pm.fromScene(this.es, .008); ph('sky stack'); this.envStack(); this.scene.environmentIntensity = p.env; pm.dispose(); if (this.o.lean) { this.env.dispose(); this.env = null; } /* the folded picture is only the way to the stack: a phone does not keep it */ } ph('after light'); this.sun.castShadow = !this.o.noSun; this.sun.shadow.autoUpdate = p.night < .9; this.sun.shadow.needsUpdate = true;
  }
  // unfold the sky picture into the stack every surface reads
  envRT() { const n = LDR || this.o.cube === 0 ? 128 : 256, rt = this.env3 ??= new THREE.WebGL3DRenderTarget(n, n, ENVN, { type: this.T, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }), t = rt.texture; t.mapping = THREE.CubeUVReflectionMapping; t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; this.scene.environment = t; return rt; } // the surfaces need it to exist before their programs are asked for, not to be painted
  envStack() { const r = this.r, rt = this.envRT(), n = rt.width, t = rt.texture;
    const m = this.mEnv ??= raw(new THREE.ShaderMaterial({ name: 'skystack', defines: { ENVMAP_TYPE_CUBE_UV: '' }, uniforms: { envMap: T(), uR: T(0), uN: T(n) }, vertexShader: FULL, depthTest: false, depthWrite: false, fog: false, fragmentShader: `varying vec2 vUv;uniform sampler2D envMap;uniform float uR,uN;\n${CUV0.replace('#ifdef ENVMAP_TYPE_CUBE_UV', '#ifdef ENVMAP_TYPE_CUBE_UV\n#define CUBEUV_TEXEL_WIDTH 0.0013020833333333333\n#define CUBEUV_TEXEL_HEIGHT 0.0009765625\n#define CUBEUV_MAX_MIP 8.0')}\nvoid main(){ vec2 u=clamp((vUv-.5)/(.5-.5/uN),-1.,1.); vec3 d=vec3(u.x,1.-abs(u.x)-abs(u.y),u.y); float t=max(-d.y,0.); d.x+=d.x>=0.?-t:t; d.z+=d.z>=0.?-t:t; gl_FragColor=vec4(textureCubeUV(envMap,normalize(d),uR).rgb,1.); }` }));
    if (this.env.texture.image.height !== 1024) console.warn('sky picture is not the size the stack expects', this.env.texture.image.height); m.uniforms.envMap.value = this.env.texture; const was = r.getRenderTarget(); for (let i = 0; i < ENVN; i++) { m.uniforms.uR.value = (i / (ENVN - 1)) ** 2; r.setRenderTarget(rt, i); this.pass(m, rt, i); } r.setRenderTarget(was); this.scene.environment = t; }
  // the same stack without half floats (the folding needs them): the sky cube itself, looked at through a wider and wider cone, the ground under the horizon dimmed. Packed like every picture of light then is.
  envStackL() { const r = this.r, rt = this.envRT(), n = rt.width, t = rt.texture;
    const m = this.mEnvL ??= raw(new THREE.ShaderMaterial({ name: 'skystack8', uniforms: { tSky: { value: this.skyRT.texture }, uR: T(0), uN: T(n) }, vertexShader: FULL, depthTest: false, depthWrite: false, fog: false, fragmentShader: `varying vec2 vUv;uniform samplerCube tSky;uniform float uR,uN;${NOISE}\nvoid main(){ vec2 u=clamp((vUv-.5)/(.5-.5/uN),-1.,1.); vec3 d=vec3(u.x,1.-abs(u.x)-abs(u.y),u.y); float t=max(-d.y,0.); d.x+=d.x>=0.?-t:t; d.z+=d.z>=0.?-t:t; d=normalize(d); vec3 a=vec3(0.); for(int i=0;i<20;i++){ vec3 h=vec3(h21(vec2(float(i),3.)),h21(vec2(float(i),7.)),h21(vec2(float(i),11.)))*2.-1.; vec3 q=normalize(d+h*uR*1.1); vec3 c=textureLod(tSky,normalize(vec3(q.x,max(q.y,.02),q.z)),0.).rgb; c=min(c*c*16.,vec3(5.)); if(q.y<0.) c*=mix(1.,.26,smoothstep(0.,.15,-q.y)); a+=c; } gl_FragColor=vec4(sqrt(clamp(a/20.*.0625,0.,1.)),1.); }` }));
    const was = r.getRenderTarget(); for (let i = 0; i < ENVN; i++) { m.uniforms.uR.value = (i / (ENVN - 1)) ** 2; r.setRenderTarget(rt, i); this.pass(m, rt, i); } r.setRenderTarget(was); this.scene.environment = t; }
  farMat() { return this.bm ??= new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, fog: false }); }
  bakeFar(cx, cz, rx, rz) { // depth of the still world from the sun, around one track
    ph('far shadow bake');
    const w = this.o.far, h = w, cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 10), c = new THREE.Vector3(cx, 20, cz); let mx = 0, my = 0, mz = 0; for (let i = 0; i < 8; i++) { const p = new THREE.Vector3(i & 1 ? rx : -rx, i & 2 ? 45 : -25, i & 4 ? rz : -rz); mx = Math.max(mx, Math.abs(p.dot(this.lx))); my = Math.max(my, Math.abs(p.dot(this.ly))); mz = Math.max(mz, Math.abs(p.dot(sunDir))); }
    cam.left = -mx; cam.right = mx; cam.top = my; cam.bottom = -my; cam.near = 1; cam.far = mz * 2 + 20; cam.up.copy(this.ly); cam.position.copy(c).addScaledVector(sunDir, mz + 10); cam.lookAt(c); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    const mk = () => { const rt = new THREE.WebGLRenderTarget(w, h, { format: THREE.RedFormat, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedShortType), minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }),  d = rt.depthTexture; /* only the depth is read: one byte of colour (it has to be there) and sixteen bits of depth, 27 MB at 3072 instead of 72 */ d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; return rt; }, s = this.scene, hid = [], bm = this.farMat();
    // a short hop with the same sun (driving on in free drive): the houses are drawn into a second picture a slice a frame, and the two change places when it is whole. No frame carries the whole town.
    const A = this.farAt, hop = !!(A && this.farRT && U.uFar.value && A[2] === rx && Math.hypot(cx - A[0], cz - A[1]) < 420 && A[3].distanceToSquared(sunDir) < 1e-8); this.farAt = [cx, cz, rx, sunDir.clone()]; this.fj = null;
    if (hop) { const rt = this.farB ??= mk(), now = [], later = []; let tris = 0; s.traverseVisible(o => { if (!(o.isMesh || o.isPoints) || o.userData.noBake || !(o.castShadow || o.userData.farCast)) return; if (o.isInstancedMesh || o.geometry.isInstancedBufferGeometry) now.push(o); else { const g = o.geometry, n = (g.index ? g.index.count : g.attributes.position.count) / 3; later.push([o, n]); tris += n; } });
      const per = Math.max(60000, tris / 14), groups = [now]; let cur = [], acc = 0; for (const [o, n] of later) { cur.push(o); acc += n; if (acc >= per) { groups.push(cur); cur = []; acc = 0; } } if (cur.length) groups.push(cur); cam.layers.set(5); if (!this.l5) { this.l5 = 1; s.traverse(o => { if (o.isLight) o.layers.enable(5); }); } this.fj = { rt, cam, groups, i: 0, M: new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse) }; this.bakeStep(); return; }
    const rt = this.farRT ??= mk(); this.sky.visible = false; this.r.shadowMap.autoUpdate = false;
    s.traverse(o => { if (o.isMesh || o.isPoints) { if ((o.userData.noBake || !(o.castShadow || o.userData.farCast)) && o.visible) { o.visible = false; hid.push(o); } else if (o.visible) { o.userData.mm = o.material; o.material = o.userData.bake ?? bm; } } });
    this.r.setRenderTarget(rt); this.r.clear(); this.r.render(s, cam); this.r.setRenderTarget(null); this.sky.visible = true; this.r.shadowMap.autoUpdate = true; hid.forEach(o => o.visible = true); s.traverse(o => { if (o.userData.mm) { o.material = o.userData.mm; o.userData.mm = null; } });
    U.uFar.value = rt.depthTexture; U.uFarM.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); ph('after far bake');
  }
  // one slice of the far shadows; called once a frame while a bake is under way
  bakeStep() { const j = this.fj; if (!j) return; const r = this.r, L = j.groups[j.i], sm = r.shadowMap, au = sm.autoUpdate, nu = sm.needsUpdate, t0 = performance.now(); sm.autoUpdate = false; sm.needsUpdate = false; for (const o of L) { o.layers.enable(5); o.userData.mm = o.material; o.material = o.userData.bake ?? this.bm; }
    r.setRenderTarget(j.rt); if (!j.i) r.clear(); r.render(this.scene, j.cam); r.setRenderTarget(null); for (const o of L) { o.layers.disable(5); o.material = o.userData.mm; o.userData.mm = null; } sm.autoUpdate = au; sm.needsUpdate = nu; this.bakeMs = Math.max(this.bakeMs || 0, performance.now() - t0);
    if (++j.i >= j.groups.length) { this.farB = this.farRT; this.farRT = j.rt; U.uFar.value = j.rt.depthTexture; U.uFarM.value.copy(j.M); this.fj = null; if (this.o.lean) { this.farB.dispose(); this.farB.depthTexture?.dispose(); this.farB = null; } } } // a phone does not keep the spare far shadow picture between hops
  // phones: houses and land beyond the wall of haze are left out of the picture. Told once which things may be left out; decided per view, around the one drawing of the scene, so nothing else (far shadows, first draws) sees it
  far(list) { const F = this.farL = [], v = new THREE.Vector3(); if (!this.o.wall) return; for (const o of list) { if (!o || !o.isMesh || o.isInstancedMesh) continue; const u = o.userData; if (u.c && u.r) { F.push([o, u.c[0], u.c[2], u.r]); continue; } const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); o.updateWorldMatrix(true, false); v.copy(g.boundingSphere.center).applyMatrix4(o.matrixWorld); F.push([o, v.x, v.z, g.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis()]); } }
  // phones: once the chip has the big buffers of the town and the land, the page lets its own copies go (they are never sent twice: a lost picture means a new start)
  release(list) { if (!this.o.lean) return; const drop = function () { this.array = null; }; for (const o of list) { const g = o && o.geometry; if (!g || g.userData.rel || o.isInstancedMesh || g.isInstancedBufferGeometry) continue; g.userData.rel = 1; if (!g.boundingSphere) g.computeBoundingSphere(); for (const k in g.attributes) { const a = g.attributes[k]; if (!a.isInterleavedBufferAttribute && a.array && a.array.byteLength > 65536) a.onUpload(drop); } if (g.index && g.index.array && g.index.array.byteLength > 65536) g.index.onUpload(drop); } }
  size(w, h, dpr) { if (this.o.fixed && this.w === w && this.h === h && this.dpr === dpr) return; /* pictures of a fixed size are made once per screen size */ this.w = w; this.h = h; this.dpr = dpr; this.r.setSize(Math.round(w * dpr), Math.round(h * dpr), false); this.sets.forEach(s => s.all.forEach(t => t.dispose())); this.sets = []; }
  set(i, w, h) {
    let s = this.sets[i]; if (s && s.w === w && s.h === h) return s; const last = s?.last; if (s) s.all.forEach(t => t.dispose()); const O = this.o, o = { type: this.T, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }, D = O.ssrDiv, q4 = O.bloomDiv === 4, n = q4 ? 5 : 6; // q4: the glow starts from a quarter of the picture, not from half
    s = { w, h, last: last || new THREE.Matrix4(), fresh: true, main: new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: true, samples: O.msaa, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) }), lit: new THREE.WebGLRenderTarget(w, h, o), ssr: new THREE.WebGLRenderTarget(Math.ceil(w / D), Math.ceil(h / D), o), d: [], u: [] }; let a = q4 ? w >> 1 : w, b = q4 ? h >> 1 : h; for (let q = 0; q < n; q++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); s.d.push(new THREE.WebGLRenderTarget(a, b, o)); if (q < n - 1) s.u.push(new THREE.WebGLRenderTarget(a, b, o)); } s.ray = new THREE.WebGLRenderTarget(Math.max(2, w >> 2), Math.max(2, h >> 2), o); s.all = [s.main, s.lit, s.ssr, ...s.d, ...s.u, s.ray]; return this.sets[i] = s;
  }
  pass(m, rt, layer) { this.fs.material = m; if (layer === undefined) this.r.setRenderTarget(rt); else this.r.setRenderTarget(rt, layer); this.r.render(this.fsS, this.fsC); }
  // ask for every program the scene needs at once, and wait for the chip without freezing the page
  async compile(cam, say) { ph('paint jobs wait'); if (JOBS.length) { try { await Promise.all(JOBS.splice(0)); } catch (e) { console.warn('bake', e.message); } } const t = performance.now(), r = this.r;
    if (!this.postS) { const s = this.postS = new THREE.Scene(); for (const m of [this.mSsr, this.mLit, this.mDown, this.mUp, this.mRay, this.mOut]) { const q = new THREE.Mesh(this.fs.geometry, m); q.frustumCulled = false; s.add(q); } } // the finishing passes are translated side by side with the scene, not on the first frame
    try { r.setRenderTarget(null); ph('programs'); const post = r.compileAsync(this.postS, this.fsC); if (this.ev) { ph('programs asked for early'); await this.ev; ph('programs'); } await this.stage(cam, say); await Promise.race([post, new Promise(f => setTimeout(f, 25000))]); } catch (e) { console.warn('compile', e.message); } (this.slow ??= []).push('all ' + (performance.now() - t | 0)); ph('pictures sent'); await this.textures(); ph('first frame slices'); await this.first(cam); ph('after compile'); if (this.bgq?.length && !this.bgt) this.bgt = setTimeout(() => { this.bgt = 0; this.pump(); }, 4000); }
  // while the town is still loading: programs of things that stand in for the real ones, and of the empty lists that already exist (js/early.js). It runs beside the building; compile() waits for the rest of it.
  early(group) { const r = this.r, D = this.wd ??= new Map(), L = [], G = new Map(); if (group) { this.scene.add(group); } this.envRT(); this.diet(); this.scene.traverseVisible(o => { if (o.isLight) o.layers.enable(7); if ((o.isMesh || o.isPoints) && o.material && o.geometry && o !== this.sky && this.wanted(o)) L.push(o); }); if (group) { group.visible = false; L.sort((a, b) => (b.parent === group) - (a.parent === group)); }
    this.scene.updateMatrixWorld(); for (const o of L) { const k = this.key(o); if (D.has(k)) continue; let q = G.get(k); if (!q) G.set(k, q = { k, objs: [], rep: o }); q.objs.push(o); } for (const k of G.keys()) D.set(k, 1); const list = [...G.values()], t = performance.now(); this.earlyN = (this.earlyN || 0) + list.length;
    const was = this.ev; return this.ev = (async () => { await was; try { await this.run(list, new THREE.PerspectiveCamera(60, 1, .3, 4600), () => { }, true); } catch (e) { console.warn('early programs', e.message); } if (group) { this.scene.remove(group); for (const o of group.children) o.geometry.dispose(); } this.slow.push('early ' + (performance.now() - t | 0)); })(); }
  // Programs one at a time, never all at once: each is asked for (a few may be under way side by side: this.par), and when the chip has it, it is drawn once into a tiny picture with the shadow pass,
  // so the chip also builds what it only builds on a first draw. Then the page gets a frame. Light programs first, heavy ones last. Behind the loading screen only what the camera sees is done;
  // the rest waits in this.bgq and is done one per quiet moment once the menu is up (pump). Any later call finishes the rest first, so nothing is left for the drive.
  // phones: a painted sheet that carries its own smaller copies starts at the first copy that fits (before anything draws with it)
  diet() { const mx = this.o.maxTex; if (!mx) return; const see = v => { if (v && v.isDataTexture && v.mipmaps && v.mipmaps.length > 1 && !v.userData.sent) while (v.mipmaps.length > 1 && Math.max(v.image.width, v.image.height) > mx) { v.mipmaps = v.mipmaps.slice(1); v.image = v.mipmaps[0]; v.needsUpdate = true; } if (v && v.isDataTexture && this.o.lean && v.userData.canvas && v.userData.canvas.width) v.userData.canvas.width = v.userData.canvas.height = 0; /* the canvas a sheet was painted on is not needed once its bytes are taken */ }; this.scene.traverse(o => { if (!o.material) return; for (const m of [].concat(o.material)) { for (const k in m) { const v = m[k]; if (v && typeof v === 'object') see(v); } const u = m.uniforms; if (u) for (const k in u) { const v = u[k] && u[k].value; if (v && typeof v === 'object') see(v); } } }); }
  async stage(cam, say, hidden) { this.diet(); const r = this.r, sc = this.scene, defer = !hidden && !window.__ready && !!document.getElementById('load') && !this.o.nodefer, D = this.wd ??= new Map(), L = [], G = new Map(), fr = new THREE.Frustum();
    if (!defer) { if (this.bgp) { this.hurry = 1; try { await this.bgp; } catch { } this.hurry = 0; } clearTimeout(this.bgt); this.bgt = 0; }
    sc.updateMatrixWorld(); cam.updateMatrixWorld(); fr.setFromProjectionMatrix(this.m2 ??= new THREE.Matrix4()); if (cam.projectionMatrix) { let P = cam.projectionMatrix; if (defer) { P = P.clone(); P.elements[0] *= .45; P.elements[5] *= .6; } /* the start screen swings its view slowly: what comes into it there counts as seen */ fr.setFromProjectionMatrix(this.m2.multiplyMatrices(P, cam.matrixWorldInverse)); }
    const see = o => { if (o.isLight) o.layers.enable(7); if ((o.isMesh || o.isPoints || o.isLine) && o.material && o.geometry) L.push(o); }; if (hidden) sc.traverse(see); else sc.traverseVisible(see);
    for (const o of L) { const M = [].concat(o.material), k = this.key(o); if (D.has(k)) continue; let q = G.get(k); if (!q) { const m = M[0]; G.set(k, q = { k, objs: [], rep: null, n: 1e12, need: !defer, w: (m.isMeshPhysicalMaterial ? 3 : m.isMeshStandardMaterial ? 2 : m.isShaderMaterial || m.isMeshBasicMaterial ? 0 : 1) + (m.defines && (m.defines.REFLECTS !== undefined || m.defines.CARMASK !== undefined) ? 1 : 0) + (o.isSkinnedMesh ? 1 : 0) }); }
      q.objs.push(o); const p = o.geometry.attributes.position, n = (p ? p.count : 1e9) + (o.isInstancedMesh && !o.count ? 1e8 : 0); if (n < q.n) { q.n = n; q.rep = o; } if (!q.need && !(o.isInstancedMesh && !o.count)) { if (this.seen) q.need = this.wanted(o); else try { q.need = !o.frustumCulled || fr.intersectsObject(o); } catch { q.need = true; } } }
    const now = [], later = this.bgq ??= []; if (!defer && later.length) { for (const q of later.splice(0)) if (!G.has(q.k)) G.set(q.k, q); } for (const q of G.values()) { D.set(q.k, 1); (q.need || !defer ? now : later).push(q); } now.sort((a, b) => a.w - b.w); later.sort((a, b) => a.w - b.w); if (defer) for (const q of later) this.hold(q, true);
    if (PROF) PROF.staged = `${(PROF.sn = (PROF.sn || 0) + now.length)} programs staged in front, ${later.length} left for quiet moments, ${this.par} side by side`;
    await this.run(now, cam, say, true); }
  async run(list, cam, say, front) { const r = this.r, fly = [], n = list.length, lb = !say && !window.__ready && document.getElementById('lbar'), lm = lb && document.getElementById('lmsg'), base = lm ? lm.textContent.replace(/ \d+\/\d+$/, '') : '', wc = cam.isPerspectiveCamera || cam.isOrthographicCamera ? cam.clone() : new THREE.PerspectiveCamera(60, 1.6, .3, 4600); wc.layers.set(7); if (!wc.parent) { wc.matrixWorld.copy(cam.matrixWorld); wc.matrixWorldInverse.copy(cam.matrixWorldInverse); wc.matrixWorldAutoUpdate = false; }
    const rt = this.wrt ??= new THREE.WebGLRenderTarget(64, 36, { type: this.T, samples: this.o.msaa, depthTexture: new THREE.DepthTexture(64, 36, THREE.UnsignedIntType) }), nap = () => new Promise(f => { let d = 0; const g = () => { if (!d) { d = 1; f(); } }; requestAnimationFrame(g); setTimeout(g, 60); }), live = o => { for (let p = o; p; p = p.parent) if (p === this.scene) return true; return false; };
    let i = 0, done = 0, last = performance.now();
    while (i < n || fly.length) { while (i < n && fly.length < (front || this.hurry ? this.par + (this.o.phone === 1 && !window.__ready ? 2 : 0) : 1)) { const q = list[i++]; if (!live(q.rep)) { q.rep = q.objs.find(live); if (!q.rep) { this.wd.delete(q.k); done++; continue; } } let p; try { r.setRenderTarget(null); p = r.compileAsync(q.rep, wc, this.scene); } catch (e) { console.warn('program', e.message); } fly.push([q, p]); }
      if (!fly.length) break; const [q, p] = fly.shift(); try { await Promise.race([p, new Promise(f => setTimeout(f, 25000))]); } catch { }
      if (live(q.rep)) { const t0 = performance.now(), W = PARTS.on && this.waits, a0 = W && W.ask; try { this.draw1(q.rep, wc, rt); } catch (e) { console.warn('first draw', e.message); } this.hold(q, false); if (W) W.draw += performance.now() - t0 - (W.ask - a0); if (PROF) { PROF.sync(); PROF.task('programs drawn once', performance.now() - t0); } }
      done++; if (say) say(done / n); else if (lb) { lb.style.transform = `scaleX(${(.97 + .03 * done / n).toFixed(4)})`; lm.textContent = `${base} ${done}/${n}`; }
      if (!front && !this.hurry) await new Promise(f => setTimeout(f, 50)); else if (performance.now() - last > 7) { await nap(); last = performance.now(); } }
    if (lm) lm.textContent = base; }
  // one thing drawn once, alone: layer 7 holds it, the lights and nothing else
  draw1(o, wc, rt) { const r = this.r, sm = r.shadowMap, fc = o.frustumCulled, up = [], cnt = o.isInstancedMesh && !o.count; for (let p = o; p && p !== this.scene; p = p.parent) if (!p.visible) { p.visible = true; up.push(p); } o.layers.enable(7); o.frustumCulled = false; if (cnt) o.count = 1; const sh = this.sun.shadow; sm.needsUpdate = sh.needsUpdate = true;
    try { r.setRenderTarget(rt); r.clear(); r.render(this.scene, wc); if (this.o.cube) { const au = sm.autoUpdate, r2 = this.wrt2 ??= new THREE.WebGLCubeRenderTarget(16, { type: this.T, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); r2.texture.generateMipmaps = false; sm.autoUpdate = false; sm.needsUpdate = false; try { r.setRenderTarget(r2, 0); r.clear(); r.render(this.scene, wc); } finally { sm.autoUpdate = au; } } } finally { // the mirror cube on the cars is another kind of picture (no samples): some chips build a program anew for each kind
 r.setRenderTarget(null); o.layers.disable(7); o.frustumCulled = fc; if (cnt) o.count = 0; for (const p of up) p.visible = false; sm.needsUpdate = sh.needsUpdate = true; } } // the shadow picture now holds this one thing: the next real frame draws it again
  // what the menu did not need, one program per quiet moment
  pump() { if (this.bgp) return this.bgp; if (!this.bgq?.length) return Promise.resolve(); const t = performance.now(), c = new THREE.PerspectiveCamera(60, 1.6, .3, 4600); c.updateMatrixWorld(); return this.bgp = (async () => { ph('programs in quiet moments'); try { await this.run(this.bgq.splice(0), c, () => { }, false); await this.textures(); } catch (e) { console.warn('pump', e.message); } this.slow.push('quiet ' + (performance.now() - t | 0)); this.bgp = null; ph('after quiet programs'); })(); }
  // the first frame costs far more than any other (shadow programs, every buffer sent to the chip, the passes). It is drawn here, behind the loading screen, a slice of the scene at a time so the page stays alive, and then once whole.
  async first(cam) { const r = this.r, t = performance.now(), nap = () => new Promise(f => setTimeout(f, 0)), rt = this.wrt ??= new THREE.WebGLRenderTarget(64, 36, { type: this.T, samples: this.o.msaa, depthTexture: new THREE.DepthTexture(64, 36, THREE.UnsignedIntType) }), L = []; this.scene.traverseVisible(o => { if ((o.isMesh || o.isPoints || o.isLine) && o !== this.sky) L.push(o); }); const n = Math.max(1, Math.ceil(L.length / 16));
    try { for (const o of L) o.visible = false; for (let i = 0; i < L.length; i += n) { const G = L.slice(i, i + n), P = PROF, p0 = P && performance.now(), g0 = P && { ...P.G }; for (const o of G) o.visible = true; r.shadowMap.needsUpdate = true; r.setRenderTarget(rt); r.clear(); r.render(this.scene, cam); r.setRenderTarget(null); for (const o of G) o.visible = false; if (P) P.slice(i / n, Math.ceil(L.length / n), G, p0, g0); await nap(); } } catch (e) { console.warn('first', e.message); } for (const o of L) o.visible = true;
    ph('first whole frame'); if (this.w && this.p) { try { r.shadowMap.needsUpdate = true; this.view(0, cam, { x: 0, y: 0, w: this.w, h: this.h }); } catch (e) { console.warn('first view', e.message); } await nap(); } this.slow.push('first ' + (performance.now() - t | 0)); }
  // the same for things still hidden (free drive built behind the menu, a list not yet shown): every program asked for at once, the chip works on them side by side and the page stays alive.
  // Call it before the first frame that would show them; a plain render would make the chip translate them one after another with the page frozen.
  async warm(cam) { ph('warm hidden things'); const t = performance.now(); try { await this.stage(cam || this.fsC, () => { }, true); } catch (e) { console.warn('warm', e.message); } this.slow.push('warm ' + (performance.now() - t | 0)); await this.textures(); ph('after warm'); }
  // every picture a material uses goes to the chip now, not on the frame that first shows it
  async textures() { const S = this.txs ??= new WeakMap(), r = this.r, Q = [], see = v => { if (v && v.isTexture && !v.isRenderTargetTexture && !v.isCubeTexture && !v.isDepthTexture && v.image && (v.image.width > 0 || v.image.data) && S.get(v) !== v.version) { S.set(v, v.version); Q.push(v); } }; this.scene.traverse(o => { if (!o.material) return; for (const m of [].concat(o.material)) { for (const k in m) { const v = m[k]; if (v && typeof v === 'object') see(v); } const u = m.uniforms || r.properties.get(m).uniforms; if (u) for (const k in u) { const v = u[k] && u[k].value; if (v && typeof v === 'object') see(v); } } });
    let t = performance.now(); const mx = this.o.maxTex, lean = this.o.lean && typeof ImageBitmap !== 'undefined', cap = r.capabilities; for (const v of Q) { try { if (mx && v.userData.max) cap.maxTextureSize = v.userData.max; r.initTexture(v); if (mx) cap.maxTextureSize = Math.min(this.maxT, mx); if (lean) v.userData.sent = 1; if (lean && v.image instanceof ImageBitmap && !v.userData.keep) { const { width, height } = v.image; v.image.close(); v.source.data = { width, height }; v.userData.gone = 1; } /* the chip has it: the decoded copy in the page can go */ } catch { } if (performance.now() - t > 10) { await new Promise(f => setTimeout(f, 0)); t = performance.now(); } } } // a big picture, then the page breathes
  // day and night need different programs. fetch the other set while nobody is waiting for it
  async other() { if (!this.oth) { this.oth = 1; this.slow.push('other 0'); } return this.pump(); } // day and night share their programs; what is left are the programs the menu did not need
  async other0() { const s = this.sun, was = s.castShadow; if (this.both) return; this.both = 1; const c = new THREE.PerspectiveCamera(60, 1.6, .3, 4600); s.castShadow = !was; let p; try { this.r.setRenderTarget(null); p = this.r.compileAsync(this.scene, c); } catch { } s.castShadow = was; const t = performance.now(); try { await p; } catch { } this.slow.push('other ' + (performance.now() - t | 0)); }
  focus(x, y, z) { const R = this.shR, t = 2 * R / this.o.shadow, p = this.v.set(x, y, z), a = Math.round(p.dot(this.lx) / t) * t, b = Math.round(p.dot(this.ly) / t) * t, c = p.dot(sunDir); this.sun.target.position.set(0, 0, 0).addScaledVector(this.lx, a).addScaledVector(this.ly, b).addScaledVector(sunDir, c); this.sun.position.copy(this.sun.target.position).addScaledVector(sunDir, 210); U.uFocus.value.set(x, y, z, this.sun.castShadow && this.p.night < .9 ? R * .94 : .01); }
  view(i, cam, rect, fx = {}) {
    { const e = EGG[i]; U.uEgg.value.set(e ? e[0] : 0, e ? e[1] : 0); }
    if (!i && this.fj) this.bakeStep();
    const r = this.r, F = !!this.o.fixed, D = this.dpr * (F ? 1 : this.scale), w = Math.max(8, Math.round(rect.w * D)), h = Math.max(8, Math.round(rect.h * D)), s = this.set(i, w, h), p = this.p; U.uClS.value.y = U.uTime.value * .055; U.uClS.value.z = U.uTime.value * .021;
    let vw = w, vh = h; if (F) { const k = Math.max(this.o.lo || .5, Math.min(1, this.scale)); vw = Math.max(8, Math.round(w * k)); vh = Math.max(8, Math.round(h * k)); // the part of each picture that is drawn into. When it changes the pictures are wiped once, so nothing old shows at its edge
      if (s.vw !== vw || s.vh !== vh) { s.vw = vw; s.vh = vh; const fx = vw / w, fy = vh / h; for (const t of s.all) { t.scissorTest = false; t.viewport.set(0, 0, t.width, t.height); r.setRenderTarget(t); r.clear(); const a = Math.min(t.width, Math.ceil(t.width * fx - 1e-6)), b = Math.min(t.height, Math.ceil(t.height * fy - 1e-6)); t.viewport.set(0, 0, a, b); t.scissor.set(0, 0, a, b); t.scissorTest = a < t.width || b < t.height; } s.fresh = true; }
      this.uvS.value.set(vw / w, vh / h); this.uvM.value.set(1 - .5 / vw, 1 - .5 / vh); } const sw = t => F ? t.viewport.z : t.width, sh = t => F ? t.viewport.w : t.height;
    { const c = cam.getWorldPosition(this.v); for (const o of this.cells) { const q = o.userData.c; o.userData.z = Math.max(0, Math.hypot(q[0] - c.x, q[2] - c.z) - o.userData.r * .8); } const FL = this.farL; if (FL && FL.length) { const e = this.o.wall[1]; for (const f of FL) { if (Math.hypot(f[1] - c.x, f[2] - c.z) - f[3] > e) f[0].layers.disable(0); } } } r.setRenderTarget(s.main); r.clear(); r.render(this.scene, cam); if (this.farL) for (const f of this.farL) if (!f[0].userData.held) f[0].layers.enable(0);
    const vpm = this.m1 ??= new THREE.Matrix4(); vpm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    { const u = this.mSsr.uniforms; u.t.value = s.main.texture; u.z.value = s.main.depthTexture; u.P.value.copy(cam.projectionMatrix); u.iP.value.copy(cam.projectionMatrixInverse); u.V.value.copy(cam.matrixWorldInverse); u.iV.value.copy(cam.matrixWorld); cam.getWorldPosition(u.cam.value); if (!this.noSsr) this.pass(this.mSsr, s.ssr); }
    { const u = this.mLit.uniforms; u.t.value = s.main.texture; u.z.value = s.main.depthTexture; u.s.value = s.ssr.texture; u.px.value.set(1 / vw, 1 / vh); u.amt.value = s.fresh || !fx.blur ? 0 : fx.blur; u.re.value.copy(vpm).invert().premultiply(s.last); this.pass(this.mLit, s.lit); s.last.copy(vpm); s.fresh = false; }
    let src = s.lit; const q4 = this.o.bloomDiv === 4 ? 2 : 1; for (let q = 0; q < s.d.length; q++) { const m = this.mDown.uniforms, e = q ? 1 : q4; m.t.value = src.texture; m.px.value.set(e / sw(src), e / sh(src)); m.first.value = q ? 0 : 1; this.pass(this.mDown, s.d[q]); src = s.d[q]; }
    for (let q = s.u.length - 1; q >= 0; q--) { const m = this.mUp.uniforms; m.t.value = src.texture; m.b.value = s.d[q].texture; m.px.value.set(1 / sw(src), 1 / sh(src)); m.k.value = 1.12; this.pass(this.mUp, s.u[q]); src = s.u[q]; }
    { const q = this.v.copy(sunDir).multiplyScalar(1000).add(cam.position).project(cam), f = cam.getWorldDirection(this.v2), on = f.dot(sunDir) > .1 && p.night < .9 ? Math.max(0, 1 - Math.max(0, Math.max(Math.abs(q.x), Math.abs(q.y)) - .9) / .9) : 0, m = this.mRay.uniforms; m.t.value = s.d[q4 > 1 ? 0 : 1].texture; m.s.value.set(q.x * .5 + .5, q.y * .5 + .5); m.k.value = on * .22; if (on > 0 || s.rayOn !== 0) this.pass(this.mRay, s.ray); s.rayOn = on; }
    const u = this.mOut.uniforms; u.t.value = s.lit.texture; u.b.value = s.u[0].texture; u.y.value = s.ray.texture; u.flip.value = fx.flip ? 1 : 0; u.boost.value = fx.boost || 0; u.uT.value = (performance.now() / 1000) % 10; u.fade.value = fx.fade || 0; u.asp.value = rect.w / rect.h; u.px.value.set(1 / vw, 1 / vh);
    r.setRenderTarget(null); const d = this.dpr, H = this.h; r.setViewport(Math.round(rect.x * d), Math.round((H - rect.y - rect.h) * d), Math.round(rect.w * d), Math.round(rect.h * d)); this.fs.material = this.mOut; r.render(this.fsS, this.fsC); r.setViewport(0, 0, Math.round(this.w * d), Math.round(H * d));
  }
}
