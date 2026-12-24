// Surface textures painted on the graphics card at start: colour + roughness, and normal + height, one layer per material.
import * as THREE from '../lib/three.module.min.js';
export const L = { brick: 0, plaster: 1, concrete: 2, pantile: 3, slate: 4, asphalt: 5, slabs: 6, setts: 7, grass: 8, boards: 9, gravel: 10 }, N = 11;
export const METRES = [1.92, 4, 4, 2.07, 2.4, 3, 2.5, 2, 4, 2, 4];
const PAT = /* glsl */`
float h2(vec2 p){uvec2 q=uvec2(ivec2(floor(p*64.+.5)));uint n=q.x*1597334677u^q.y*3812015801u;n=(n^(n>>16))*2246822519u;n=(n^(n>>13))*3266489917u;n^=n>>16;return float(n>>8)/16777216.;}
float pn(vec2 u,float n){vec2 p=u*n,i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
#define HH(o) h2(mod(i+o,n)+n*.37)
return mix(mix(HH(vec2(0)),HH(vec2(1,0)),f.x),mix(HH(vec2(0,1)),HH(vec2(1,1)),f.x),f.y);}
float pf(vec2 u,float n){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*pn(u,n);n*=2.;a*=.5;}return s;}
vec3 cell(vec2 u,float n){ vec2 p=u*n,i=floor(p),f=fract(p); float a=9.,b=9.,id=0.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 o=vec2(x,y),c=mod(i+o,n); vec2 q=o+vec2(h2(c+.3),h2(c+7.7))-f; float d=dot(q,q); if(d<a){b=a;a=d;id=h2(c+3.1);}else if(d<b)b=d;} return vec3(sqrt(a),sqrt(b)-sqrt(a),id); }
// returns colour factor (0.5 = unchanged) and roughness, h: height
vec4 pat(int L,vec2 u,out float h){
  float f=pf(u,8.),g=pf(u+.31,32.),k=pf(u+.13,4.);
  if(L==0){ vec2 q=u*vec2(8.,30.); float r=floor(q.y); q.x+=mod(r,2.)*.5; float hd=mod(floor(q.x*1.)+r*3.,5.); vec2 i=vec2(mod(floor(q.x),8.),r); vec2 c=fract(q); vec2 e=vec2(min(c.x,1.-c.x)*.24,min(c.y,1.-c.y)*.0667); float m=smoothstep(.003,.0085,min(e.x,e.y)+(g-.5)*.004); float id=h2(i+3.3); vec3 a=vec3(.5)*(.78+.40*id)*(.88+.24*g); a.r*=1.+.10*(h2(i+9.)-.5); a.b*=1.+.16*(h2(i+5.)-.5); if(id>.93)a*=.62; h=m*(.8+.2*id)+g*.12; return vec4(mix(vec3(.50,.52,.53)*(.8+.3*g),a,m),mix(.95,.82,m)); }
  if(L==1){ h=g*.5+f*.3; float s=.93+.16*f+.05*(k-.5); return vec4(vec3(.5)*s,.9); }
  if(L==2){ vec2 q=u*2.,c=fract(q); float e=min(min(c.x,1.-c.x),min(c.y,1.-c.y))*2.; float j=smoothstep(.004,.016,e); float pore=smoothstep(.80,.9,pn(u,140.)); vec2 bc=abs(c-.5)-vec2(.30); float bolt=smoothstep(.022,.014,length(bc)); h=j*.6+g*.08-pore*.2-bolt*.35; return vec4(vec3(.5)*(.90+.20*f)*(.94+.1*h2(floor(q)))*mix(.55,1.,j)*(1.-pore*.18)*(1.-bolt*.5),.84); }
  if(L==3){ vec2 q=u*vec2(9.,6.),i=floor(q),c=fract(q); float id=h2(i+1.7); float w=sin(c.x*6.2832-.6)*.5+.5; float lip=smoothstep(.0,.10,c.y); h=w*.55+(1.-c.y)*.45*lip+g*.06; float sh=mix(.42,1.,lip)*mix(.62,1.06,w); float moss=smoothstep(.62,.8,pf(u+.5,6.)); vec3 a=vec3(.5)*(.76+.42*id)*(.86+.28*g)*sh; a=mix(a,a*vec3(.72,.92,.62),moss*.55); return vec4(a,.80); }
  if(L==4){ vec2 q=u*vec2(8.,12.); float r=floor(q.y); q.x+=mod(r,2.)*.5; vec2 c=fract(q); float id=h2(vec2(mod(floor(q.x),8.),r)); float e=min(min(c.x,1.-c.x)*.3,c.y*.2); float m=smoothstep(.002,.012,e); h=m*.4+(1.-c.y)*.5; return vec4(vec3(.5)*(.82+.32*id)*(.9+.2*g)*mix(.5,1.,m),.62); }
  if(L==5){ vec3 v=cell(u,150.),w=cell(u+.5,64.); float st=smoothstep(.62,.30,v.x); h=st*.55+g*.35; float b=.72+.42*v.z*st+.20*(f-.5)+.10*(g-.5); if(w.z>.965)b+=.35*smoothstep(.4,.2,w.x); return vec4(vec3(.5)*b*vec3(1.,1.,1.02),.90); }
  if(L==6){ vec2 q=u*vec2(4.,3.125*1.0); q=u*vec2(4.,3.); float r=floor(q.x); q.y+=mod(r,2.)*.5; vec2 c=fract(q); vec2 i=vec2(r,mod(floor(q.y),3.)); float e=min(min(c.x,1.-c.x)*.625,min(c.y,1.-c.y)*.83); float m=smoothstep(.003,.012,e); float id=h2(i+4.); float pore=smoothstep(.72,.95,pn(u,200.)); h=m*(.7+.12*id)+g*.06; float spot=smoothstep(.80,.84,pn(u+.2,26.)); return vec4(vec3(.5)*(.90+.18*id)*(.90+.2*f)*mix(.42,1.,m)*(1.-pore*.12)*(1.-spot*.12),.86); }
  if(L==7){ vec2 us=u*20.; float ro=floor(us.y); vec2 sq=vec2(us.x+mod(ro,2.)*.5+(h2(vec2(ro,1.))-.5)*.3,us.y); vec2 si=vec2(mod(floor(sq.x),20.),ro),sc=fract(sq)-.5; sc+=(vec2(h2(si+1.),h2(si+5.))-.5)*.14; vec2 sd=abs(sc); float ed=.46-max(sd.x*(1.+.1*h2(si)),sd.y)-.16*max(0.,sd.x+sd.y-.62); vec3 v=vec3(length(sc),ed*1.1+(g-.5)*.05,h2(si+3.)); float m=smoothstep(.03,.17,v.y); h=m*(.55+.2*v.z)*(1.-v.x*.5)+g*.05; vec3 a=mix(vec3(.45,.46,.49),vec3(.60,.55,.52),v.z)*(.80+.3*g)*(.74+.5*fract(v.z*7.)); return vec4(mix(vec3(.24,.23,.21),a,m),mix(.95,.68,m)); }
  if(L==8){ float s=pf(u*vec2(1.,1.)+.2,24.),t=pn(u,180.),t2=pn(u+.4,90.); h=t*.6+t2*.5; vec3 a=mix(vec3(.36,.46,.22),vec3(.56,.60,.32),s)*(.62+.42*t+.34*t2); a=mix(a,vec3(.62,.58,.38)*(.7+.4*t),smoothstep(.60,.80,k)*.4); return vec4(a,.95); }
  if(L==9){ float q=u.x*14.,c=fract(q),id=h2(vec2(floor(q),2.)); float m=smoothstep(.0,.10,min(c,1.-c)); float gr=pn(vec2(u.x*1.,u.y)*vec2(1.,1.)+id,64.); h=m*.8; return vec4(vec3(.5)*(.84+.28*id)*(.9+.2*g)*mix(.45,1.,m),.75); }
  vec3 v=cell(u,90.); h=smoothstep(.6,.1,v.x)*.6+f*.2; return vec4(vec3(.5)*(.62+.6*v.z)*(.75+.5*f),.94);
}`;
export function makeTextures(r, size) {
  const mk = () => { const t = new THREE.WebGLArrayRenderTarget(size, size, N, { depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true }); t.texture.wrapS = t.texture.wrapT = THREE.RepeatWrapping; t.texture.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy()); return t; };
  const col = mk(), nor = mk(), sc = new THREE.Scene(), cam = new THREE.Camera(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); q.frustumCulled = false; sc.add(q);
  const M = main => new THREE.ShaderMaterial({ uniforms: { L: { value: 0 }, px: { value: 1 / size } }, vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `precision highp float;varying vec2 vUv;uniform int L;uniform float px;${PAT}void main(){${main}}`, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
  const a = M('float h;gl_FragColor=pat(L,vUv,h);'), b = M('float h,x,y;pat(L,vUv,h);pat(L,fract(vUv+vec2(px,0.)),x);pat(L,fract(vUv+vec2(0.,px)),y);vec3 n=normalize(vec3((h-x)*2.4,(h-y)*2.4,1.));gl_FragColor=vec4(n.xy*.5+.5,h,1.);');
  for (let i = 0; i < N; i++) { a.uniforms.L.value = b.uniforms.L.value = i; q.material = a; r.setRenderTarget(col, i); r.render(sc, cam); q.material = b; r.setRenderTarget(nor, i); r.render(sc, cam); } r.setRenderTarget(null); a.dispose(); b.dispose();
  return { uTc: { value: col.texture }, uTn: { value: nor.texture } };
}
