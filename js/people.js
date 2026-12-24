// People and cyclists. Every joint angle is worked out once per person here (legs from where the feet stand, so nobody slides), the skin follows in the vertex shader.
import * as THREE from '../lib/three.module.min.js';
import { U, hook, lite } from './gfx.js';
import { egg } from './track.js';
import { JUL } from './life.js';
import { Clay, person, HAS, J, S, L, clamp, mixf, sm } from './clay.js';
import { bike, friends } from './wheels.js';
const TAU = Math.PI * 2, { sin, cos, abs, min, max, hypot, atan2, acos, floor, PI } = Math;
// ---- one person is 48 numbers: 12 vec4 attributes ----
export const F = 48, AT = ['iP', 'iS', 'iL', 'iR', 'iA', 'iE', 'iT', 'iU', 'iC', 'iD', 'iO', 'iX'];
// iP x y z heading | iS size, girth, softer build, what they carry | iL iR hip knee ankle sideways | iA iE shoulder swing, out, twist, elbow | iT up, aside, pelvis turn, lean | iU chest turn, pelvis tilt, head turn, head nod
// iC skin hair coat trousers | iD shoes wool bag inner | iO clock: phase, speed, arms, hop (riders: wheel, crank, lean, steer) | iX cloth, face, own number, trouser width
// one vertex number holds slot, face and limb, another how far down the joints it hangs
export const READ = 'vec4 aB,aM;void rd(){float l=floor(aK.x/64.),r=aK.x-l*64.,t=floor(r/32.);aB=vec4(l,clamp(aK.w,0.,1.),clamp(aK.w-1.,0.,1.),clamp(aK.w-2.,0.,1.));aM=vec4(r-t*32.,aK.y,aK.z,t);}\n';
const ATTR = 'attribute vec4 aK,' + AT.join(',') + ';\n' + READ;
const POSE = /* glsl */`${ATTR}uniform float uT2;
vec2 ro(vec2 v,float a){float s=sin(a),c=cos(a);return vec2(v.x*c-v.y*s,v.x*s+v.y*c);}
void rx(inout vec3 p,inout vec3 n,float y,float z,float a){vec2 q=ro(vec2(p.y-y,p.z-z),a);p.yz=q+vec2(y,z);n.yz=ro(n.yz,a);}
void ry(inout vec3 p,inout vec3 n,float x,float z,float a){vec2 q=ro(vec2(p.x-x,p.z-z),a);p.xz=q+vec2(x,z);n.xz=ro(n.xz,a);}
void rz(inout vec3 p,inout vec3 n,float x,float y,float a){vec2 q=ro(vec2(p.x-x,p.y-y),a);p.xy=q+vec2(x,y);n.xy=ro(n.xy,a);}
bool has(float b){return mod(floor(iS.w/b),2.)>.5;}
void pose(inout vec3 p,inout vec3 n){ rd();
  if(aM.z>0.&&!has(aM.z)){p=vec3(iP.x,iP.y-9.,iP.z);return;}
  float lb=aB.x,g=iS.y,fem=iS.z,k=iS.x,oz=uT2*iO.y+iO.x,sl=aM.x;
  #ifdef RIDER
  if(lb>9.5){ // the bicycle itself
    if(lb<10.5){}
    else if(lb<11.5){rx(p,n,.345,-.60,iO.x);}
    else if(lb<12.5){rx(p,n,.345,.50,iO.x);}
    else if(lb<13.5){rx(p,n,.285,.05,-iO.y);}
    else if(lb<15.5){float s=lb<14.5?-1.:1.;vec2 c=ro(vec2(-.17*s,0.),-iO.y);p.yz+=c;}
    else if(lb<17.5){if(lb>16.5)rx(p,n,.25,-1.02,iO.x*1.38);}
    else p.y+=(k-1.)*.80;
    if(lb<11.6&&lb>10.9||lb>15.5&&lb<17.5)ry(p,n,0.,-.42,iO.w);
  } else {
  #endif
  // ---- build ----
  if(lb<.5||lb>4.5&&lb<5.5){ float y=p.y,sh=smoothstep(1.2,1.4,y),wa=exp(-pow((y-1.10)/.09,2.)); p.x*=(1.-fem*(.10*sh-.05*smoothstep(1.06,.95,y)+.09*wa)); p.xz*=1.+(g-1.)*(1.-.6*sh); if(p.z<0.)p.z*=1.+max(g-1.,0.)*1.1*exp(-pow((y-1.08)/.13,2.)); p.z-=fem*.020*exp(-pow((y-1.265)/.055,2.))*smoothstep(-.02,-.10,p.z)*step(aM.z,0.); if(has(${HAS.pack}.)==false&&iX.x>.5&&iX.x<1.5&&lb<.5&&aM.z==0.)p.xz*=1.+.05*smoothstep(.9,.95,y)*smoothstep(1.47,1.38,y); }
  else if(lb<2.5){ float x0=lb<1.5?-.092:.092,q=1.+(g-1.)*.7; if(sl!=4.)q*=1.+iX.w*smoothstep(.75,.12,p.y); p.xz=vec2(x0,0.)+(p.xz-vec2(x0,0.))*q; }
  else if(lb<4.5){ float s=lb<3.5?-1.:1.,x0=s*.2,q=mix(1.,g,.7)*(1.-.08*fem); if(iX.x>.5&&iX.x<1.5&&sl==2.)q*=1.13; if(aM.z>0.)q=1.; p.xz=vec2(x0,0.)+(p.xz-vec2(x0,0.))*q; p.x+=s*(-.018*fem+(g-1.)*.07); }
  else { float hs=1.05+.38*smoothstep(.88,.60,k); vec3 c=vec3(0.,1.50,-.01); if(sl==1.&&(has(${HAS.beanie}.)||has(${HAS.nisse}.)||has(${HAS.cap}.)||has(${HAS.helmet}.))){p.xz=mix(p.xz,p.xz*.80+vec2(0.,-.004),smoothstep(1.655,1.70,p.y)*step(-.2,-aM.w));p.y=min(p.y,1.735);} p=c+(p-c)*mix(1.,hs,aB.z); p.x*=1.-.045*fem*aB.z; }
  // ---- joints, from the outside in ----
  float wc=1.;
  if(lb<.5)wc=aB.y;
  else if(lb<2.5){ vec4 q=lb<1.5?iL:iR; float x0=lb<1.5?-.092:.092; if(sl==4.&&aM.z==0.)rx(p,n,.015,-.13,max(0.,-(q.x-q.y+q.z))*.85*smoothstep(-.10,-.15,p.z)); rx(p,n,.085,0.,q.z*aB.w); rx(p,n,.495,0.,-q.y*aB.z); rx(p,n,.92,0.,q.x*aB.y); rz(p,n,x0,.92,q.w*aB.y); p.z+=x0*sin(iT.z); p.xy+=iT.yx; }
  else if(lb<4.5){ vec4 q=lb<3.5?iA:iE; float s=lb<3.5?-1.:1.,sx=s*(.185-.018*fem+(g-1.)*.07),up=smoothstep(1.1,2.3,q.x)*aB.y; q.x+=up*iO.z*sin(oz*(lb<3.5?1.:.93)); q.w+=up*iO.z*.8*sin(oz+1.2); rx(p,n,1.135,0.,q.w*aB.z); ry(p,n,sx+s*.02,0.,-s*q.z*aB.y); rx(p,n,1.43,0.,q.x*aB.y); rz(p,n,sx,1.43,s*q.y*aB.y); p.y+=.045*up; p.x-=s*.025*up; }
  else if(lb<5.5){ float f=mix(iL.x,iR.x,smoothstep(-.10,.10,p.x)),m=p.z<0.?max(iL.x,iR.x):min(iL.x,iR.x),e=mix(f,m,.55*smoothstep(0.,.07,abs(p.z))); rx(p,n,.92,0.,e*.92*aB.y); p.xy+=iT.yx; wc=-1.; }
  else { rx(p,n,1.52,-.005,iU.w*aB.z); ry(p,n,0.,-.005,iU.z*aB.z); }
  if((lb<.5||lb>2.5)&&wc>=0.){ ry(p,n,0.,0.,iU.x*wc); rx(p,n,1.0,0.,-iT.w*wc); rz(p,n,0.,.92,iU.y); ry(p,n,0.,0.,iT.z); p.xy+=iT.yx; }
  #ifdef RIDER
  p*=k; p.z+=.27; }
  rz(p,n,0.,0.,iO.z);
  #else
  p*=k; if(iO.w>0.){float h=max(0.,sin(oz));p.y+=h*h*iO.w;p.x+=sin(oz*.37)*.02*p.y;}
  #endif
  ry(p,n,0.,0.,iP.w); p+=iP.xyz;
}
`;
const PAINT_V = /* glsl */`varying vec4 vR;varying float vA;flat varying vec4 vX;flat varying vec3 vC,vI;flat varying float vB;
vec3 un(float c){vec3 v=vec3(floor(c/65536.),mod(floor(c/256.),256.),mod(c,256.))/255.;return v*v;}
void paint(){ float s=aM.x; vec3 c=un(iC.x); float hd=iX.y; bool dress=has(${HAS.skirt}.);
  if(s==1.)c=un(iC.y); else if(s==2.)c=un(iC.z); else if(s==3.)c=dress?un(iD.w)*.6:un(iC.w); else if(s==4.||s==4.5)c=un(iD.x); else if(s==5.)c=un(iD.y); else if(s==6.)c=un(iD.z); else if(s==7.)c=un(iD.w); else if(s==8.)c=vec3(.028,.029,.032); else if(s==9.)c=vec3(.62,.61,.58); else if(s==10.)c=vec3(.02); else if(s==11.)c=has(${HAS.nisse}.)?vec3(.74,.73,.70):mix(un(iD.y),vec3(.7,.68,.63),.75); else if(s==12.)c=mod(floor(hd/16.),2.)>.5?un(iD.y)*.7+.01:c; else if(s==14.)c=un(iC.w); else if(s==15.)c=vec3(.42,.43,.45); else if(s==16.)c=vec3(.8); else if(s==17.)c=vec3(.35,.01,.012); else if(s==18.)c=vec3(.30,.17,.075); else if(s==19.)c=vec3(.50,.36,.21);
  vC=c; vR=vec4(position,s+(aM.w>.5&&s==0.?20.:0.)); vX=iX; vA=aM.y;vB=has(${HAS.pack}.)?1.:has(${HAS.tote}.)?2.:0.; vI=un(iD.w); if(vR.w==20.)vI=un(iC.y); }
`;
const PAINT_F = /* glsl */`varying vec4 vR;varying float vA;flat varying vec4 vX;flat varying vec3 vC,vI;flat varying float vB;uniform float uT2;float pAo=1.,pRo=.85,pH=0.;vec3 pEm=vec3(0.);
float ph(vec2 p){uvec2 q=uvec2(ivec2(floor(p)));uint n=q.x*1597334677u^q.y*3812015801u;n=(n^(n>>16))*2246822519u;n=(n^(n>>13))*3266489917u;n^=n>>16;return float(n>>8)/16777216.;}
float pn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(ph(i),ph(i+vec2(1,0)),f.x),mix(ph(i+vec2(0,1)),ph(i+vec2(1,1)),f.x),f.y);}
float ln(float d,float w,float px){return 1.-smoothstep(w-px*.5,w+px,abs(d));}
vec3 dress(vec3 c){ float s=floor(vR.w+.5); vec3 r=vR.xyz; pAo=vA; float px=max(length(fwidth(r)),1e-4),det=1.-smoothstep(.004,.016,px); float ax=abs(r.x);
  if(s==20.){ // the face, painted: eyes, brows, mouth, warm cheeks
    pRo=.52; float h=r.y,z=r.z+.022; float fr=smoothstep(-.03,-.05,z); float id=vX.z,fc=vX.y; bool beard=mod(floor(fc),2.)>.5,glass=mod(floor(fc/2.),2.)>.5,lips=mod(floor(fc/4.),2.)>.5; float smile=mod(floor(fc/8.),2.);
    c*=1.-.16*fr*exp(-pow((ax-.031)/.016,2.)-pow((h-1.650)/.011,2.)); c=mix(c,c*vec3(1.12,.74,.66),fr*(.55*exp(-pow((ax-.043)/.016,2.)-pow((h-1.610)/.014,2.))+.6*exp(-pow(ax/.012,2.)-pow((h-1.604)/.010,2.))));
    if(beard){ float b=smoothstep(1.612+.028*smoothstep(.040,.066,ax),1.600+.022*smoothstep(.04,.066,ax),h)*smoothstep(.055,.02,z)*(1.-.0*fr); b*=1.-.8*exp(-pow(ax/.020,2.)-pow((h-1.578)/.005,2.)); c=mix(c,vI*.8+.004,b*(.72+.28*pn(r.xy*900.))); }
    #ifdef NEAR
    float bl=step(.965,fract(uT2*(.19+.07*fract(id*7.31))+id)); vec2 e=vec2(ax-.0312,h-1.6475); float tp=.0074*(1.-pow(abs(e.x)/.0160,2.))+.0012*e.x/.015,bt=-.0054*(1.-pow(abs(e.x)/.0160,2.)); if(bl>.5)tp=bt+.0004;
    float in_=smoothstep(-px,px,tp-e.y)*smoothstep(-px,px,e.y-bt)*fr*smoothstep(.0165,.0155,abs(e.x)); vec2 ir=vec2(e.x+.0008,e.y-.0008); float rr=length(ir); vec3 ey=vec3(.46,.44,.42); vec3 icol=fract(id*3.7)<.55?vec3(.085,.16,.24):fract(id*3.7)<.8?vec3(.10,.050,.022):vec3(.09,.12,.06); ey=mix(ey,icol*(.6+rr*90.),smoothstep(.0070+px,.0070-px*.6,rr)); ey=mix(ey,vec3(.006),smoothstep(.0031+px*.7,.0031-px*.5,rr)); ey=mix(ey,vec3(1.1),smoothstep(.0014+px*.5,.0010,length(ir-vec2(.0020*sign(r.x),.0024)))); ey*=.70+.30*smoothstep(0.,.0045,tp-e.y); c=mix(c,ey,in_); pRo=mix(pRo,.18,in_);
    c=mix(c,c*.16,fr*ln(e.y-tp,.0009+(lips?.0006:0.),px)*smoothstep(.0175,.0150,abs(e.x))); c=mix(c,c*.72,fr*ln(e.y-tp-.0042,.0004,px*1.4)*smoothstep(.015,.012,abs(e.x)));
    vec2 b=vec2(ax-.0325,h-1.6655-.0030*(1.-pow((ax-.036)/.018,2.))-.0012*sin(id*50.)); c=mix(c,mix(c*.35,vI*.7,.75),fr*ln(b.y,(lips?.0016:.0025)*(1.-.35*smoothstep(-.005,.018,b.x)),px)*smoothstep(.0195,.0165,abs(b.x))*.9);
    if(glass){ vec2 q=vec2(ax-.0320,h-1.6460); float d=length(max(abs(q)-vec2(.0125,.0085),0.))-.0085; float f=max(ln(d,.0011,px),ln(h-1.651,.0010,px)*step(ax,.0125))*fr; c=mix(c,vec3(.02,.018,.018),f); c=mix(c,c*.92+.02,step(d,0.)*fr); pRo=mix(pRo,.12,step(d,0.)*fr*.6); }
    vec2 m=vec2(r.x,h-1.5778-smile*r.x*r.x*7.5); float mw=.0235+.003*smile,u=1.-pow(abs(m.x)/mw,2.); float up=smoothstep(-px,px,.0052*u-m.y)*smoothstep(-px,px,m.y+.0068*u)*fr*step(0.,u); c=mix(c,c*(lips?vec3(1.0,.36,.36):vec3(.92,.62,.60)),up*.85); c=mix(c,c*vec3(.30,.20,.20),fr*ln(m.y,.0007,px)*smoothstep(mw+.001,mw-.003,abs(m.x)));
    c=mix(c,c*.35,fr*exp(-pow((ax-.0065)/.0030,2.)-pow((h-1.5985)/.0020,2.))*.8);
    #else
    c=mix(c,c*.42,fr*exp(-pow((ax-.0312)/.012,2.)-pow((h-1.650)/.007,2.))*.9); c=mix(c,c*vec3(.72,.5,.5),fr*exp(-pow(r.x/.018,2.)-pow((h-1.578)/.005,2.))*.6); c=mix(c,vI*.8,fr*exp(-pow((ax-.034)/.014,2.)-pow((h-1.669)/.004,2.))*.6);
    #endif
    c*=1.03-.10*pn(r.xy*160.)*det; return c; }
  if(s==0.||s==12.){ pRo=.55; 
    #ifdef NEAR
    if(s==12.&&r.y<.80){ float f=ln(fract((r.z+.052)/.0205)-.5,.06,px/.02); c*=1.-.45*f*smoothstep(.802,.775,r.y); }
    #endif
    return c; }
  if(s==1.){ float a=atan(r.x,-(r.z+.022)); float st=pn(vec2(a*22.,r.y*9.+a*2.))*.6+pn(vec2(a*60.,r.y*16.))*.4; pRo=.50; pH=st*.0016*det; c*=mix(.95,.62+.75*st,.35+.65*det); return c; }
  #ifdef NEAR
  float fo=pn(vec2(r.x*13.+r.z*9.,r.y*17.))*.6+pn(vec2(r.x*23.-r.z*19.,r.y*31.+4.))*.3; float el=exp(-pow((r.y-1.12)/.09,2.))*smoothstep(.17,.20,ax),cr=exp(-pow((r.y-.86)/.10,2.)),kn=exp(-pow((r.y-.47)/.07,2.))+exp(-pow((r.y-.12)/.06,2.));
  #endif
  if(s==2.){ float cl=floor(vX.x+.5); pRo=.92; bool body=ax<.175&&r.y>.875,front=r.z<-.02&&body;
    if(cl==1.){ pRo=.42; float q=abs(sin((r.y-.03)*3.14159/.078)); pH=.009*pow(q,.55)*(body||r.y<1.47?1.:0.); c*=.55+.45*smoothstep(0.,.35,q); }
    if(cl==2.){ float b=step(.5,fract(r.y/.105)); c=mix(c,vI,b*step(.93,r.y)); pH=.0012*sin(r.y*900.)*det; }
    if(cl==3.){ c=mix(c,vI,smoothstep(1.262-px,1.262+px,r.y)); pRo=.6; }
    if(cl==4.){ float n=pn(r.xy*340.+r.z*200.); c*=.82+.36*n; }
    #ifdef NEAR
    if(front){ if(cl==1.||cl==3.){ c=mix(c,c*.25+.02,ln(r.x,.0035,px)); pH-=.003*exp(-pow(r.x/.012,2.)); }
      else if(cl==0.||cl==4.){ float ed=.030; c=mix(c,c*.35,ln(r.x-ed,.0012,px)*step(r.y,1.40)); vec2 bt=vec2(r.x-.006,mod(r.y-.93,.115)-.057); float b=smoothstep(.0085+px,.0085-px,length(bt))*step(r.y,1.36)*step(.93,r.y); c=mix(c,vec3(.03,.026,.022),b);
        float v=.085*smoothstep(1.24,1.50,r.y); if(r.y>1.25){ c=mix(c,vI,smoothstep(px,-px,ax-v*.62)); c=mix(c,c*.45,ln(ax-v*.62,.0015,px)); c=mix(c,c*.6,ln(ax-v*1.5-.01,.0011,px)*step(r.y,1.44)*step(1.28,r.y)); } }
      if(cl!=2.)c=mix(c,c*.42,ln(r.y-1.005-(ax-.10)*.75,.0016,px)*smoothstep(.052,.047,abs(ax-.105))); }
    pH+=(fo*(.006+.010*el)+.007*el*sin(r.y*95.+r.x*30.+r.z*24.)*.5)*det*(cl==1.?.4:1.);
    c*=1.-.22*ln(fract(r.y*1.)-2.,.0,px); if(abs(r.y-.905)<.012&&ax>.17&&cl!=0.)c*=.72;
    #endif
    if(vB>.5&&vB<1.5&&body&&r.y>1.02&&aStrap(ax,r)>.5)c=vec3(.03,.03,.033);
    if(vB>1.5&&body){ float d=(r.x-.16)*.72+(r.y-1.0)*.69-.0; c=mix(c,vec3(.035,.03,.028),ln(d*(r.z<0.?1.:1.)-.0,.013,px)*step(.93,r.y)); }
    return c; }
  if(s==3.||s==14.){ pRo=.9;
    #ifdef NEAR
    pH=(fo*(.004+.006*cr+.012*kn)+kn*.004*sin(r.y*120.+r.z*40.+r.x*22.))*det; if(s==3.){ c*=1.+.22*exp(-pow((r.z+.09)/.03,2.))*smoothstep(.45,.65,r.y); c=mix(c,c*.6,ln(r.z,.0015,px)*step(r.y,.86)); c=mix(c,c*.65,ln(r.y-.098,.0012,px)); } else { float pl=sin(atan(r.x,r.z)*22.); pH+=.004*pl*smoothstep(.93,.6,r.y)*det; }
    #endif
    return c; }
  if(s==4.){ pRo=.48; if(r.y<.020+.004*step(.5,fract(vX.z*5.3))&&r.z<.1)c=fract(vX.z*5.3)>.5?vec3(.55,.54,.51):vec3(.03);
    #ifdef NEAR
    else if(r.z<-.03&&r.z>-.10&&r.y>.05&&r.y<.12){ float l=ln(fract((r.z+.03)/.016)-.5,.14,px/.016)*step(abs(ax-.092-(-r.z)*.12),.016); c=mix(c,c*.4+.12*step(.5,fract(vX.z*5.3)),l*det); }
    #endif
    return c; }
  if(s==5.||s==11.){ pRo=.95; 
    #ifdef NEAR
    float a=atan(r.x,-r.z); float rib=sin(a*34.)*smoothstep(1.80,1.74,r.y); pH=.0011*rib*det; c*=.90+.10*rib*det; if(s==11.){ pH=.006*pn(vec2(a*30.,r.y*240.))*det; }
    #endif
    if(s==5.&&vX.x>.5&&fract(vX.z*9.1)>.6)c=mix(c,vI,step(.6,fract(r.y/.040))*step(r.y,1.70)); return c; }
  if(s==6.){ pRo=.7;
    #ifdef NEAR
    pH=fo*.003*det; c=mix(c,c*.5,ln(r.y-1.285,.0025,px)+ln(r.y-1.13,.0015,px)*step(.27,r.z)); 
    #endif
    return c; }
  if(s==10.){ pEm=vec3(.55,.70,1.)*(.35+.9*uNight)*(.75+.25*step(.5,fract(r.y*40.))); return c; }
  if(s==15.){ pRo=.32; return c; }
  if(s==16.){ pEm=vec3(1.,.95,.85)*uNight*2.6; return c; } if(s==17.){ pEm=vec3(1.,.05,.03)*(uNight*2.2); return c; }
  if(s==18.){ float w=sin(r.y*210.)*sin((r.x+r.z)*190.+floor(r.y*67.)*3.1416); c*=.75+.35*w*det; pH=.002*w*det; return c; }
  return c; }
`.replace('vec3 dress(', 'float aStrap(float x,vec3 r){return step(.080,x)*step(x,.122)*step(r.z,.04);}\nvec3 dress(');
const BUMP = /* glsl */`
#ifdef NEAR
{ vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition); vec2 dh=vec2(dFdx(pH),dFdy(pH)); vec3 r1=cross(sy,normal),r2=cross(normal,sx); float dt=dot(sx,r1); vec3 gr=sign(dt)*(dh.x*r1+dh.y*r2); vec3 nn=normalize(max(abs(dt),1e-12)*normal-gr); normal=normalize(mix(normal,nn,.85)); }
#endif
`;
function cloth(near, rider, low) {
  const m = new THREE.MeshStandardMaterial({ roughness: .85 }); m.name = 'folk'; m.defines = { ...(m.defines || {}), LIVEAO: 'pAo' }; if (near) m.defines.NEAR = ''; if (rider) m.defines.RIDER = '';
  m.onBeforeCompile = s => { s.uniforms.uT2 = U.uTime;
    s.vertexShader = POSE + PAINT_V + s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 pP=position,objectNormal=normal;pose(pP,objectNormal);paint();').replace('#include <begin_vertex>', 'vec3 transformed=pP;');
    s.fragmentShader = s.fragmentShader.replace('void main() {', PAINT_F + 'void main() {').replace('#include <color_fragment>', 'diffuseColor.rgb=dress(vC)*mix(1.,pAo,.45);').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=pRo;').replace('#include <normal_fragment_maps>', BUMP).replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=pEm;'); };
  const key = `folk${+!!near}${+!!rider}`; m.customProgramCacheKey = () => key; if (low) lite(m); return hook(m);
}
function shade(rider) { const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); if (rider) m.defines = { ...(m.defines || {}), RIDER: '' }; m.onBeforeCompile = s => { s.uniforms.uT2 = U.uTime; s.vertexShader = POSE + s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed=position,pN=normal;pose(transformed,pN);'); }; m.customProgramCacheKey = () => 'folkD' + +!!rider; return m; }
// ---- one draw: a figure in many places
class Gang {
  constructor(geo, mat, max, scene, cast, rider) { this.max = max; this.n = 0; this.a = new Float32Array(max * F); const b = this.b = new THREE.InstancedInterleavedBuffer(this.a, F, 1); b.setUsage(THREE.DynamicDrawUsage); AT.forEach((k, i) => geo.setAttribute(k, new THREE.InterleavedBufferAttribute(b, 4, i * 4))); const m = this.m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.castShadow = !!cast; m.receiveShadow = true; m.visible = false; m.userData.noBake = true; if (cast) m.customDepthMaterial = shade(rider); scene.add(m); this.tris = geo.index.count / 3; }
  begin() { this.n = 0; } put(v) { if (this.n >= this.max) return false; this.a.set(v, this.n * F); this.n++; return true; }
  end() { const m = this.m; m.visible = this.n > 0; m.geometry.instanceCount = this.n; if (this.n) { this.b.clearUpdateRanges(); this.b.addUpdateRange(0, this.n * F); this.b.needsUpdate = true; } }
}
// soft dark patches at the feet, and light from lamps, screens and reflectors, in one draw
class Patch {
  constructor(max, scene) { this.max = max; this.n = 0; const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3)); g.setIndex([0, 2, 1, 0, 3, 2]); this.a = new Float32Array(max * 8); const b = this.b = new THREE.InstancedInterleavedBuffer(this.a, 8, 1); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aP', new THREE.InterleavedBufferAttribute(b, 4, 0)); g.setAttribute('aS', new THREE.InterleavedBufferAttribute(b, 4, 4)); g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -30, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { uNight: U.uNight },
      // aS.w 0: patch on the ground (half sizes, strength) | 1 white light, 2 red light: faces you
      vertexShader: 'attribute vec4 aP,aS;varying vec2 v;varying vec3 k;uniform float uNight;void main(){v=position.xz;vec4 p;if(aS.w<.5){vec2 h=v*aS.xy;float c=cos(aP.w),s=sin(aP.w);p=viewMatrix*vec4(aP.x+h.x*c-h.y*s,aP.y+.025,aP.z+h.x*s+h.y*c,1.);k=vec3(0.,0.,aS.z*smoothstep(95.,45.,-p.z));}else{p=viewMatrix*vec4(aP.xyz,1.);float d=-p.z,s=(.20+d*.0050);k=vec3(aS.w,exp(-d*.006)*uNight*aS.z*smoothstep(.4,2.,d),0.);p.xyz*=1.-.10/max(d,.3);p.xy+=v*s;if(uNight<.1)p=vec4(0.,0.,9.,1.);}gl_Position=projectionMatrix*p;}',
      fragmentShader: 'varying vec2 v;varying vec3 k;void main(){float r=dot(v,v);if(r>1.)discard;if(k.x<.5){float a=k.z*pow(1.-r,1.7);gl_FragColor=vec4(0.,0.,0.,a);}else{vec3 c=k.x<1.5?vec3(1.,.93,.80):vec3(1.,.05,.03);gl_FragColor=vec4(c*(exp(-r*30.)*5.+exp(-r*5.)*.42*(1.-r))*k.y,0.);}}' });
    const o = this.m = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 4; o.userData.noBake = true; scene.add(o); }
  begin() { this.n = 0; } put(x, y, z, a, w, l, k, t) { if (this.n >= this.max) return; const o = this.n++ * 8, A = this.a; A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = a; A[o + 4] = w; A[o + 5] = l; A[o + 6] = k; A[o + 7] = t; }
  end() { this.m.visible = this.n > 0; this.m.geometry.instanceCount = this.n; this.b.clearUpdateRanges(); this.b.addUpdateRange(0, Math.max(8, this.n * 8)); this.b.needsUpdate = true; }
}
// ---- who somebody is, from one number ----
const pack = c => { const q = v => clamp(Math.round(Math.sqrt(clamp(v)) * 255), 0, 255); return q(c[0]) * 65536 + q(c[1]) * 256 + q(c[2]); }, hex = (h, k = .82) => { const f = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return pack([f(h >> 16 & 255) * k, f(h >> 8 & 255) * k, f(h & 255) * k]); };
const SKIN = [0xe8b795, 0xe3ab88, 0xefc3a4, 0xdca27d, 0xd6a07c, 0xf0c8ad, 0xe5b08c, 0xc08a63, 0x9a6a48, 0x74492f, 0x54341f, 0xcf9a70].map(h => hex(h, .72)), HAIR = [0xc9a26a, 0xb58a52, 0x8a6238, 0x6b4a2c, 0x4a3220, 0x2e2119, 0x1c1715, 0xd9bd8a, 0x8f4a26, 0x9c7a50].map(h => hex(h)), GREY = [0xb9b6b0, 0x8f8c88, 0xd4d1cb].map(h => hex(h)), DARKHAIR = [0x1a1513, 0x2a1d16].map(h => hex(h));
const COATS = [0x1b1d22, 0x23303f, 0x2b2c30, 0x1f2a36, 0x3a3d42, 0x9c7748, 0x57603c, 0x6e2430, 0xb8862c, 0x2f6166, 0xd8cdb8, 0x9a4a2a, 0x6f93b0, 0xb3322f, 0x2f4a3a, 0x8b8f94, 0x4c3a5a, 0xc7a9a0, 0x24272c, 0x5b4636].map(h => hex(h)), LIGHT = [0xdad6cc, 0x7ea0bd, 0xc9d3d8, 0xd98f8a, 0xe0c36a, 0x5f8f86, 0xf0ece2, 0x34506e, 0x2b2c30, 0xa9524a, 0x8c9a6a, 0x46484d].map(h => hex(h)), PANTS = [0x23272f, 0x2c3a52, 0x3c4d69, 0x1c1d20, 0x4a4b4e, 0x6b5a45, 0x2a3346, 0x55677f, 0x3b3a33, 0x8a7a62, 0x18191c].map(h => hex(h)), SHOES = [0x1c1a19, 0x3a2a20, 0x5c3f28, 0xd6d3cb, 0x2a2c30, 0xb9b4ab, 0x7a2c2a, 0x33435a].map(h => hex(h)), WOOL = [0x8c2f2c, 0xd0c5ae, 0x33404f, 0xb98a34, 0x4f6b58, 0x7f8387, 0x5a3550, 0x2a2b2e, 0xc26a3a, 0x3f7f8c].map(h => hex(h)), BAG = [0x2a2c30, 0x394a5e, 0x6a4a30, 0x84592f, 0x4d5a44, 0x9b3b32, 0xb79a4e, 0x1d1e21].map(h => hex(h)), RED = hex(0xa81420), BLACK = hex(0x1b1b1e);
let sd = 1; const R = () => { sd = Math.imul(sd ^ sd >>> 15, 0x2c1b3c6d) + 0x9E3779B9 | 0; let t = Math.imul(sd ^ sd >>> 13, 0x297a2d39); return ((t ^ t >>> 16) >>> 0) / 4294967296; }, one = a => a[R() * a.length | 0];
// fills v (48 numbers) and tells how this one moves
export function who(seed, v, m = {}, rider = 0) {
  sd = (seed | 0) * 7919 + 13; for (let i = 0; i < 5; i++) R(); const u = R(), kid = !rider && u < .13, old = u > .85, fem = R() < .5, dk = R(); let h = kid ? 1.10 + R() * .34 : fem ? 1.675 + (R() + R() - 1) * .10 : 1.80 + (R() + R() - 1) * .12; if (old) h *= .965; const g = kid ? .90 + R() * .08 : .90 + R() * R() * .42 + (old ? .07 : 0);
  let mask = 0, face = 0, cl, wide; const on = (...k) => { for (const q of k) mask |= HAS[q]; }, skin = SKIN[dk < .82 ? R() * 7 | 0 : 7 + R() * 5 | 0], cold = JUL || m.cold;
  const hr = R(); if (fem) on(old ? (hr < .5 ? 'short' : 'bob') : hr < .30 ? 'bob' : hr < .72 ? 'long' : 'bun'); else if (!old || hr < .72) on('short'); let hair = dk >= .82 ? one(DARKHAIR) : old ? one(GREY) : one(HAIR);
  let coat = one(cold ? COATS : LIGHT), pants = one(PANTS), shoes = one(SHOES), wool = one(WOOL), inner = one(LIGHT), bag = one(BAG); if (kid) coat = one([hex(0xc23b34), hex(0xd99a2b), hex(0x2f7f94), hex(0x5a7f3f), hex(0x3a5f9a), hex(0xb8527a)]);
  cl = cold ? (kid ? 1 : one([0, 0, 1, 1, 3, 4, 0, 1])) : one([2, 5, 5, 3, 5, 2]); if (cl === 3) inner = R() < .5 ? BLACK : one(COATS);
  if (cold) { const c = R(); if (rider ? c < .3 : c < (kid ? .8 : .42)) { if (m.nisse !== 0 && R() < (kid ? .30 : .16)) { on('nisse'); wool = RED; } else { on('beanie'); if (R() < (kid ? .8 : .35)) on('pom'); } } else if (!fem && R() < .16) on('cap'); if (R() < .55) on('scarf'); if (cl !== 0 && cl !== 4 && !(mask & HAS.scarf) && R() < .8) on('hood'); if ((cl === 0 || cl === 4) && R() < .75 || R() < .12) on('tail'); if (R() < .5 || kid) face += 16; } else { if (R() < .10) on('cap'); }
  if (!rider && fem && !(mask & HAS.tail) && R() < (cold ? .16 : .38)) on('skirt'); if (mask & HAS.skirt) { inner = cold ? BLACK : skin; if (cl === 3 || cl === 2) cl = 4; }
  if (fem && cold && R() < .5 || kid && cold) on('boots'); if (rider && mask & HAS.tail) mask ^= HAS.tail;
  const b = R(); if (b < (kid ? .35 : .22)) on('pack'); else if (b < .42 && !kid) on('tote'); if (mask & HAS.pack) mask &= ~HAS.hood;
  if (!fem && !kid && R() < .34) face += 1; if (R() < (old ? .55 : .20)) face += 2; if (fem && !kid) face += 4; if (R() < .6) face += 8; wide = R() < .3 ? .22 : R() < .4 ? -.10 : .04;
  m.kid = kid; m.old = old; m.fem = fem; m.h = h; m.pram = m.dog = m.child = false; m.carry = 0; if (!rider && !kid) { const e = R(); if (e < .075 && !old) m.pram = true; else if (e < .155) m.dog = true; else if (e < .25) { m.carry = 1; } else if (e < .33 && !(mask & HAS.phone)) m.carry = 2; } if (m.carry === 1) on('shop'); if (m.carry === 2) on('cup'); if (m.pram || m.dog) mask &= ~HAS.tote;
  m.idle = R() < (cold ? .42 : .22) ? 1 : R() < .22 ? 2 : 0; if (mask & (HAS.shop | HAS.cup) || m.dog) m.idle = 0; m.pace = (old ? .86 : 1) * (.96 + R() * .08); m.arms = .8 + R() * .5; m.ph = R(); m.ear = R() < .32; m.side = R() < .5 ? -1 : 1; m.petC = one([hex(0x2a211b), hex(0xb98a55), hex(0xd8cfc0), hex(0x6b4a2e), hex(0x1b1a1a)]); m.pramC = one([hex(0x23262b), hex(0x33475c), hex(0x5a5f55), hex(0x7a3a35)]);
  v[4] = h / 1.76; v[5] = g; v[6] = fem ? (kid ? .2 : 1) : 0; v[7] = m.mask = mask; v[32] = skin; v[33] = hair; v[34] = coat; v[35] = pants; v[36] = shoes; v[37] = wool; v[38] = bag; v[39] = inner; v[40] = v[41] = v[42] = v[43] = 0; v[44] = cl; v[45] = face; v[46] = R(); v[47] = wide; return m;
}
// ---- joints ----
// a leg that has to put its ankle at f (forward), h (height), x (aside) from under the hip; writes hip knee ankle sideways
export function leg(v, o, hipY, f, h, x, pitch) { const dy0 = hipY - h, dy = hypot(dy0, x), d = min(hypot(f, dy), J.l1 + J.l2 - .0015), k = PI - acos(clamp((J.l1 ** 2 + J.l2 ** 2 - d * d) / (2 * J.l1 * J.l2), -1, 1)), hip = atan2(f, dy) + acos(clamp((J.l1 ** 2 + d * d - J.l2 ** 2) / (2 * J.l1 * d), -1, 1)); v[o] = hip; v[o + 1] = k; v[o + 2] = pitch - hip + k; v[o + 3] = atan2(x, dy0); }
// where the foot is at phase u of a stride of length C, standing for the part s of it
const ft = [0, 0, 0]; function foot(u, C, s, off, lift, p0, p1) {
  const D = s * C; if (u < s) { const q = u / s; let f = D * (.5 - q) + off, h, p; if (q < .5) { p = p0 * (1 - sm(0, .20, q)); const c = cos(p), n = sin(p); f += -.07 + .07 * c - J.ay * n; h = .07 * n + J.ay * c; } else { p = -p1 * ((q - .5) / .5) ** 1.9; const c = cos(p), n = sin(p); f += .13 - .13 * c - J.ay * n; h = -.13 * n + J.ay * c; } ft[0] = f; ft[1] = h; ft[2] = p; return; }
  const w = (u - s) / (1 - s), ca = cos(p1), sa = sin(p1), f0 = -D * .5 + off + .13 - .13 * ca + J.ay * sa, h0 = .13 * sa + J.ay * ca, cb = cos(p0), sb = sin(p0), f1 = D * .5 + off - .07 + .07 * cb - J.ay * sb, h1 = .07 * sb + J.ay * cb, m0 = .25 * (f1 - f0), m1 = -C * (1 - s) * .5, w2 = w * w, w3 = w2 * w;
  ft[0] = (2 * w3 - 3 * w2 + 1) * f0 + (w3 - 2 * w2 + w) * m0 + (3 * w2 - 2 * w3) * f1 + (w3 - w2) * m1; ft[1] = mixf(h0, h1, w) + lift * sin(PI * w ** .8); ft[2] = mixf(-p1, p0, sm(0, .8, w)) + .12 * sin(PI * w); }
// arms: angles that bring a hand to a place, found once for every pose. The same turns as in the shader
export function hand(a, s, fem = 0, g = 1, out = [0, 0, 0]) { const ro = (x, y, t) => [x * cos(t) - y * sin(t), x * sin(t) + y * cos(t)], sx = s * (J.sx - .018 * fem + (g - 1) * .07); let x = s * .212 + s * (-.018 * fem + (g - 1) * .07), y = .815, z = -.008, q; q = ro(y - J.ey, z, a[3]); y = q[0] + J.ey; z = q[1]; q = ro(x - sx - s * .02, z, -s * a[2]); x = q[0] + sx + s * .02; z = q[1]; q = ro(y - J.sy, z, a[0]); y = q[0] + J.sy; z = q[1]; q = ro(x - sx, y - J.sy, s * a[1]); const up = sm(1.1, 2.3, a[0]); out[0] = q[0] + sx - s * .025 * up; out[1] = q[1] + J.sy + .045 * up; out[2] = z; return out; }
export function reach(s, to, a, keep = .004, fem = 0, g = 1) { a = a.slice(); const a0 = a.slice(), h = [0, 0, 0], cost = () => { hand(a, s, fem, g, h); let e = (h[0] - to[0]) ** 2 + (h[1] - to[1]) ** 2 + (h[2] - to[2]) ** 2; for (let i = 0; i < 4; i++) e += keep * (a[i] - a0[i]) ** 2; if (a[3] < .05) e += (a[3] - .05) ** 2; if (a[3] > 2.4) e += (a[3] - 2.4) ** 2; return e; }; let st = .4, c = cost(); for (let n = 0; n < 90 && st > .002; n++) { let ok = 0; for (let i = 0; i < 4; i++) for (const d of [st, -st]) { a[i] += d; const e = cost(); if (e < c) { c = e; ok = 1; } else a[i] -= d; } if (!ok) st *= .5; } return a; }
const both = (to, a, k) => [reach(-1, [-to[0], to[1], to[2]], a, k), reach(1, to, a, k)];
const A = { hang: [.05, .10, .10, .28], pocket: both([.140, .925, -.055], [-.25, .35, .55, .75]), fold: [reach(-1, [.135, 1.215, -.125], [.40, .12, 1.2, 1.75], .002), reach(1, [-.12, 1.17, -.165], [.40, .12, 1.1, 1.75], .002)], look: reach(1, [.07, 1.22, -.30], [.55, .12, .5, 1.5]), lookL: reach(-1, [-.06, 1.12, -.20], [.4, .1, .6, 1.5]), ear: reach(1, [.10, 1.60, -.035], [1.0, .55, .35, 2.25], .001), photo: both([.060, 1.56, -.36], [1.35, .12, .45, 1.15], .002), pram: both([.20, 1.02, -.42], [.55, .10, .15, .70]), lap: both([.10, 1.0, -.30], [.35, .12, .35, .9]), wave: [2.35, .55, -.35, .95], up: [2.75, .22, .1, .35], punch: [2.35, .30, .35, 1.25], cup: reach(1, [.13, 1.17, -.28], [.45, .1, .35, 1.5]), lead: [.30, .12, .1, .45], wide: [1.1, .95, -.2, .7] };
const N = 24, put4 = (p, o, a, s = 0) => { p[o] = a[0]; p[o + 1] = a[1]; p[o + 2] = a[2]; p[o + 3] = a[3] + s; }, mix4 = (p, o, a, k) => { for (let i = 0; i < 4; i++) p[o + i] += (a[i] - p[o + i]) * k; };
// p: 24 joint numbers (iL iR iA iE iT iU). c: this person's own clock and place in the stride
export const stride = V => { const r = sm(1.9, 2.7, V); return mixf(.70 + .48 * V, 1.05 + .44 * V, r); };
export function walk(p, V, u, m) { // V: speed in body lengths of the still figure, u: phase of the left foot
  const r = sm(1.9, 2.7, V), C = stride(V) * (m.pace || 1), s = mixf(.615, .36, r), a = clamp(V / 1.0, .25, 1), old = m.old ? 1 : 0; let up = mixf(-.031 - .018 * a * cos(4 * PI * (u - .06)), -.075 + .045 * cos(4 * PI * (u - s * .5 + .25)), r) - .012 * old; const yaw = mixf(.11, .16, r) * a * cos(TAU * u), sh = -mixf(.021, .010, r) * cos(TAU * (u - s * .5)); 
  for (let k = 0; k < 2; k++) { const q = (u + k * .5) % 1, x = k ? J.hx : -J.hx; foot(q, C, s, mixf(-.075, -.06, r), mixf(.022, .17, r) * (.5 + .5 * a) * (old ? .7 : 1), mixf(.34, .06, r) * a, mixf(1.02, .95, r) * a); let f = ft[0] + x * sin(yaw); leg(p, k * 4, J.hy + up, f, ft[1], (k ? 1 : -1) * mixf(.062, .035, r) - x - sh, ft[2]); }
  const w = m.arms || 1, e = mixf(.36, .72, r) * a * w, t = cos(TAU * (u + .02)); put4(p, 8, [mixf(.03, .10, r) - e * t, mixf(.09, .13, r), mixf(.12, .45, r), mixf(.30, 1.55, r) - (t) * mixf(.17, .25, r) * a]); put4(p, 12, [mixf(.03, .10, r) + e * t, mixf(.09, .13, r), mixf(.12, .45, r), mixf(.30, 1.55, r) + t * mixf(.17, .25, r) * a]);
  p[16] = up; p[17] = sh; p[18] = yaw; p[19] = mixf(.035 + .02 * V, .17, r) + .13 * old; p[20] = -1.75 * yaw; p[21] = .035 * a * cos(TAU * (u - s * .5)); p[22] = .75 * yaw; p[23] = -p[19] * .7 + (old ? -.04 : 0);
}
export function stand(p, t, m) { const q = m.ph * 40, w = Math.tanh(2.4 * sin(t * .33 + q)) * .85 + .15 * sin(t * .9 + q), sh = w * .034, br = sin(t * 1.55 + q), up = -.010 - .006 * abs(w), old = m.old ? 1 : 0, st = m.side * .055; for (let k = 0; k < 2; k++) { const s = k ? 1 : -1, x = s * J.hx, idle = clamp(-w * s, 0, 1); leg(p, k * 4, J.hy + up, s * st * .7 + idle * .035, J.ay, s * .108 - x - sh, 0); } put4(p, 8, A.hang); put4(p, 12, A.hang); p[8] += .02 * br; p[12] += .02 * br; p[11] += .06 * m.arms; if (m.idle === 1) { put4(p, 8, A.pocket[0]); put4(p, 12, A.pocket[1]); } else if (m.idle === 2) { put4(p, 8, A.fold[0]); put4(p, 12, A.fold[1]); } p[9] += .008 * br; p[13] += .008 * br; p[16] = up; p[17] = sh; p[18] = .05 * w; p[19] = -.015 + .008 * br + .14 * old; p[20] = -.07 * w; p[21] = -.055 * w; p[22] = .28 * sin(t * .27 + q * 1.7) * sin(t * .11 + q); p[23] = -.02 + .05 * sin(t * .19 + q) - .1 * old; }
export function sit(p, t, m) { const q = m.ph * 40, up = .56 - J.hy, br = sin(t * 1.5 + q); for (let k = 0; k < 2; k++) { const s = k ? 1 : -1; leg(p, k * 4, J.hy + up, .40 + .05 * s * m.side, J.ay, s * .012 + (k ? .03 : -.03), 0); } put4(p, 8, A.lap[0]); put4(p, 12, A.lap[1]); p[16] = up; p[17] = 0; p[18] = 0; p[19] = -.02 + .008 * br + .1 * (m.old ? 1 : 0); p[20] = .05 * sin(t * .3 + q); p[21] = 0; p[22] = .4 * sin(t * .23 + q); p[23] = -.05 + .06 * sin(t * .31 + q); }
const DODGE = 1.15;
export function act(p, pose, t, since, V, u, m) { // the whole body for one pose; returns how high the feet are off the ground
  const go = sm(.12, .55, V); if (pose === 'sit') { sit(p, t, m); return 0; }
  if (go > 0) walk(p, max(V, .15), u, m); else stand(p, t, m); if (go > 0 && go < 1) { tmp.set(p); stand(p, t, m); for (let i = 0; i < N; i++) p[i] += (tmp[i] - p[i]) * go; }
  if (m.mask & HAS.shop) { p[8] *= .45; p[9] = .17; p[11] = .08; } if (m.mask & HAS.cup && pose !== 'dodge') mix4(p, 12, A.cup, .92); if (m.dog && pose !== 'dodge') { const s = m.side > 0 ? 12 : 8; put4(p, s, A.lead); }
  if (m.pram && pose !== 'dodge') { put4(p, 8, A.pram[0]); put4(p, 12, A.pram[1]); p[19] += .05; p[20] *= .3; }
  if (pose === 'wave') { put4(p, 12, A.wave); p[13] += .22 * sin(t * 8.5); p[14] += .25 * sin(t * 8.5 + .6); p[15] += .30 * sin(t * 8.5); p[21] += .04; p[20] += .08; }
  else if (pose === 'phone') { if (m.ear) { put4(p, 12, A.ear); p[22] += .05; } else { put4(p, 12, A.look); if (!(m.mask & HAS.shop) && m.ph > .5) put4(p, 8, A.lookL); p[23] = -.42; p[22] *= .15; } }
  else if (pose === 'photo') { put4(p, 8, A.photo[0]); put4(p, 12, A.photo[1]); p[23] = -.02; p[22] = 0; p[20] = 0; }
  else if (pose === 'dodge') { const e = clamp(since / DODGE), cr = sm(0, .10, e) * (1 - sm(.14, .24, e)) + sm(.50, .60, e) * (1 - sm(.68, 1, e)), air = clamp((e - .16) / .40), j = air > 0 && air < 1 ? 4 * air * (1 - air) : 0, fl = sm(.08, .25, e) * (1 - sm(.62, 1, e)), up = -.03 - .17 * cr; for (let k = 0; k < 2; k++) { const s = k ? 1 : -1; leg(p, k * 4, J.hy + up, s * m.side * (.06 + .14 * fl) - .03, J.ay + .13 * j * (k ? 1 : .6), s * (.14 + .10 * fl) - s * J.hx, -.45 * j); } mix4(p, 8, A.wide, fl); mix4(p, 12, A.wide, fl); p[16] = up; p[17] = 0; p[18] = 0; p[19] = .10 + .28 * cr; p[20] = .15 * fl * m.side; p[21] = .10 * fl * m.side; p[23] = -.05; return .34 * j; }
  return 0; }
const tmp = new Float32Array(N), near2 = (x, z, cams) => { let d = 1e9; for (let i = 0; i < cams.length; i++) { const e = egg(x - cams[i].x, z - cams[i].z, cams[i]); if (e < d) d = e; } return d; };
let shapes; const build = () => shapes ??= [0, 1, 2].map(d => person(d));
// ---- everybody on foot in free roam ----
export class Folk {
  constructor(scene, q, max = 90) {
    const low = !!q.taps, G = build(); this.max = max; this.rn = q.nearR ? (q.taps < 5 ? 9 : 11) : 14; this.nn = q.nearR ? (q.taps < 5 ? 8 : 12) : 16; this.rm = q.cube === 0 ? 32 : 45; this.kn = 1;
    this.g = [new Gang(G[0].geometry(), cloth(1, 0, low), this.nn, scene, 1), new Gang(G[1].geometry(), cloth(0, 0, low), max, scene, 1), new Gang(G[2].geometry(), cloth(0, 0, low), max, scene, 0)]; this.pets = friends(scene, low, 24); this.ct = new Patch(max + 40, scene);
    this.v = new Float32Array(max * F); this.V = Array.from({ length: max }, (_, i) => this.v.subarray(i * F, i * F + F)); this.J = Array.from({ length: max }, (_, i) => this.v.subarray(i * F + 8, i * F + 8 + N)); this.from = Array.from({ length: max }, () => new Float32Array(N)); this.w = Array.from({ length: max }, () => ({ seed: null, pose: '', since: 0, u: 0, x: 0, z: 0, V: 0, look: 0, blend: 1 }));
    this.m = [...this.g.map(g => g.m), this.pets.m, this.ct.m]; }
  draw(list, cams, dt) {
    const g = this.g, n = min(list.length, this.max); for (const q of g) q.begin(); this.pets.begin(); this.ct.begin(); let nn = 0; const rn = (this.rn * this.kn) ** 2, rm = this.rm ** 2;
    for (let i = 0; i < n; i++) { const o = list[i], w = this.w[i], v = this.V[i], p = this.J[i]; if (!o.on) { w.seed = null; continue; } let fresh = false;
      if (w.seed !== o.seed) { who(o.seed, v, w); w.seed = o.seed; w.pose = o.pose; w.since = 9; w.blend = 1; w.u = w.ph; w.x = o.x; w.z = o.z; w.V = o.v; w.look = 0; fresh = true; }
      // how far they really went since the last picture drives the stride
      const dx = o.x - w.x, dz = o.z - w.z, k = v[4], fwd = dx * sin(o.a) - dz * cos(o.a), st = hypot(dx, dz); w.x = o.x; w.z = o.z; const far = st > 2, sp = o.pose === 'sit' || o.pose === 'dodge' ? 0 : o.v; w.V += (sp / k - w.V) * (fresh ? 1 : min(1, dt * 7)); if (!far && w.V > .1) w.u = (w.u + max(0, fwd) / k / (stride(max(w.V, .15)) * w.pace)) % 1;
      const d = near2(o.x, o.z, cams); if (d > 28900) continue;
      if (o.pose !== w.pose) { if (!(w.pose === 'walk' && o.pose === 'run' || w.pose === 'run' && o.pose === 'walk')) { this.from[i].set(p); w.blend = 0; } w.pose = o.pose; w.since = 0; } w.since += dt; const t = o.t ?? U.uTime.value, lift = act(p, o.pose, t, w.since, w.V, w.u, w);
      if (w.blend < 1) { w.blend = min(1, w.blend + dt / (o.pose === 'dodge' ? .10 : .32)); const e = sm(0, 1, w.blend), a = this.from[i]; for (let j = 0; j < N; j++) p[j] = a[j] + (p[j] - a[j]) * e; }
      // the head follows what they look at, the chest a little too
      const lk = clamp(o.look || 0, -1.35, 1.35); w.look += (lk - w.look) * (fresh ? 1 : min(1, dt * 6)); if (abs(w.look) > .01) { const f = o.pose === 'photo' || o.pose === 'phone' && !w.ear ? .3 : 1; p[22] = p[22] * (1 - min(1, abs(w.look) * 3)) + w.look * .72 * f; p[20] += w.look * .26 * f; }
      v[0] = o.x; v[1] = o.y + lift * k; v[2] = o.z; v[3] = o.a; let mk = w.mask; if (o.pose === 'phone' || o.pose === 'photo') mk = mk & ~HAS.cup | HAS.phone; v[7] = mk;
      if (d < rn && ++nn && g[0].put(v)) ; else g[d < rm ? 1 : 2].put(v);
      if (d < 3600) { const s = o.pose === 'sit' ? .30 : .27, e = max(0, 1 - lift * 2.2); this.ct.put(o.x, o.y, o.z, o.a, s * k + .07, (s + (w.V > .3 ? .10 : 0)) * k + .07, .62 * e, 0); }
      if (d < 4900 && (w.pram || w.dog) && o.pose !== 'sit' && o.pose !== 'dodge') this.pets.put(o, w, k, this.ct);
    } this.kn = nn > this.nn ? max(.5, this.kn * .96) : min(1, this.kn * 1.01); for (const q of g) q.end(); this.pets.end(); this.ct.end(); }
}
// ---- the crowd at a race: they stay where they are, so everything is worked out once and the shader makes them jump and shout ----
export function spectators(scene, q, max = 260) {
  const low = !!q.taps, G = build(), g = [new Gang(G[1].geometry(), cloth(0, 0, low), max >> 1, scene, 1), new Gang(G[2].geometry(), cloth(0, 0, low), max, scene, 0)], r = (q.cube === 0 ? 24 : 34) ** 2, w = {};
  // f: { x, z, v: 0 stands, 1 left arm up, 2 right arm up, 3 both }, y the ground, a where they look
  const make = (f, y, a, seed) => { const v = f.p = new Float32Array(F), p = v.subarray(8, 8 + N); who(seed, v, w); w.idle = f.v ? 0 : seed % 5 < 2 ? 1 : seed % 5 === 2 ? 2 : 0; stand(p, w.ph * 97, w); let k = w.mask & ~(HAS.shop | HAS.cup); if (f.v & 1) put4(p, 8, seed % 3 ? A.up : A.punch); if (f.v & 2) put4(p, 12, seed % 4 ? A.up : A.punch); if (!f.v && seed % 5 === 4) { put4(p, 8, A.photo[0]); put4(p, 12, A.photo[1]); k |= HAS.phone; } p[22] = sin(seed * 7.7) * .35; p[23] = -.02; v[0] = f.x; v[1] = y; v[2] = f.z; v[3] = a; v[7] = k; v[40] = w.ph * 40; v[41] = 5.2 + w.ph * 4; v[42] = f.v ? .20 : 0; v[43] = f.v === 3 || f.v && w.ph > .45 ? .15 * v[4] : 0; return f; };
  return { m: g.map(o => o.m), g, make, begin() { g[0].begin(); g[1].begin(); }, put(f, d) { return d < r && g[0].put(f.p) || g[1].put(f.p); }, end() { g[0].end(); g[1].end(); } };
}
// ---- cyclists ----
export class Riders {
  constructor(scene, q, max = 14) { const low = !!q.taps, G = [0, 1].map(d => bike(d, person(d ? 2 : 1))); this.max = max; this.g = [new Gang(G[0].geometry(), cloth(0, 1, low), max, scene, 1, 1), new Gang(G[1].geometry(), cloth(0, 1, low), max, scene, 0, 1)]; this.rn = q.cube === 0 ? 26 : 40; this.ct = new Patch(max * 4, scene); this.v = Array.from({ length: max }, () => new Float32Array(F)); this.J = this.v.map(v => v.subarray(8, 8 + N)); this.w = this.v.map(() => ({ seed: null })); this.m = [...this.g.map(g => g.m), this.ct.m]; }
  draw(list, cams, dt) { const [a, b] = this.g; a.begin(); b.begin(); this.ct.begin(); const n = min(list.length, this.max);
    for (let i = 0; i < n; i++) { const o = list[i], w = this.w[i], v = this.v[i], p = this.J[i]; if (!o.on) { w.seed = null; continue; } if (w.seed !== o.seed) { who(o.seed, v, w, 1); w.seed = o.seed; w.crank = w.ph * TAU; w.go = 1; w.st = 0; w.a = o.a; sd = o.seed * 31 + 7; let k = w.mask & ~(HAS.skirt | HAS.tote | HAS.tail); w.cargo = R() < .16; if (R() < .42) { k |= HAS.helmet; k &= ~(HAS.beanie | HAS.pom | HAS.nisse | HAS.cap | HAS.bun); if (!(k & (HAS.short | HAS.bob | HAS.long))) k |= HAS.short; } k |= w.cargo ? HAS.cargo : HAS.plain | (R() < .5 ? HAS.basket : 0); v[7] = w.mask = k; v[4] = clamp(v[4], .90, 1.07); v[38] = one([hex(0x1c1f22), hex(0x2f4a3a), hex(0x7a1f22), hex(0xb9b4a6), hex(0x2f5f7a), hex(0xc09a3a), hex(0x4a4d52)]); const s = v[4], hy = (.22 + .80 * s) / s, lean = w.lean = .10 + R() * .10; w.up = hy - J.hy; // hands on the grips
          w.arm = [-1, 1].map(e => { const X = e * .285 / s, Y = (1.06 / s) - w.up, Z = (-.205 - .27) / s, yy = Y - 1, c = cos(lean), q = sin(lean); return reach(e, [X, 1 + yy * c - Z * q, yy * q + Z * c], [.75, .16, .10, .55], .0005, v[6], v[5]); }); }
      const d = near2(o.x, o.z, cams); if (d > 28900) continue; let da = o.a - w.a; da -= TAU * floor(da / TAU + .5); w.a = o.a; const steer = dt > 0 ? clamp(da / dt * 1.1 / max(o.v, 1.5), -.5, .5) : 0; w.st += (steer - w.st) * min(1, dt * 8);
      // they pedal, and now and then let it roll
      const t = U.uTime.value, roll = sin(t * .5 + w.ph * 40) > .72 || o.v < .4; w.go += ((roll ? 0 : 1) - w.go) * min(1, dt * 3); w.crank = (w.crank + o.v * dt / 1.0 * w.go * .92) % TAU; const s = v[4], up = w.up, hip = J.hy + up;
      for (let k = 0; k < 2; k++) { const e = k ? 1 : -1, c = w.crank, py = .285 - e * .17 * cos(c), pz = .05 + e * .17 * sin(c); leg(p, k * 4, hip, (.27 - pz) / s - .115, (py + .02) / s + .085 + .03, e * .020 / s, -.28 + .16 * sin(c + (k ? 0 : PI))); }
      put4(p, 8, w.arm[0]); put4(p, 12, w.arm[1]); const sw = sin(w.crank); p[16] = up; p[17] = .008 * sw; p[18] = 0; p[19] = w.lean; p[20] = 0; p[21] = .02 * sw; p[22] = .22 * sin(t * .4 + w.ph * 30) + w.st; p[23] = w.lean * .5; if (o.v < .3) { leg(p, 0, hip, .02, .085 / s, -.16, 0); }
      v[0] = o.x; v[1] = o.y; v[2] = o.z; v[3] = o.a; v[40] = o.spin ?? 0; v[41] = w.crank; v[42] = (o.lean || 0) - (o.v < .3 ? .07 : 0); v[43] = w.st; (d < this.rn ** 2 && a.put(v)) || b.put(v);
      const S1 = sin(o.a), C1 = cos(o.a); if (d < 3600) this.ct.put(o.x + S1 * .05, o.y, o.z - C1 * .05, o.a, w.cargo ? .5 : .26, w.cargo ? 1.35 : 1.0, .60, 0); if (U.uNight.value > .1) { const f = w.cargo ? 1.42 : .70, y = w.cargo ? .62 : .80, face = c => 1; this.ct.put(o.x + S1 * f, o.y + y, o.z - C1 * f, 0, 0, 0, 1, 1); this.ct.put(o.x - S1 * .80, o.y + .62, o.z + C1 * .80, 0, 0, 0, .9, 2); }
    } a.end(); b.end(); this.ct.end(); }
}
