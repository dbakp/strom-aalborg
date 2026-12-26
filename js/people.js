// People and cyclists. Every joint angle is worked out once per person here (legs from where the feet stand, so nobody slides), the skin follows in the vertex shader.
import * as THREE from '../lib/three.module.min.js';
import { U, hook, lite, sunDir } from './gfx.js';
import { egg } from './track.js';
import { JUL } from './life.js';
import { Clay, person, HAS, FACE, J, S, L, clamp, mixf, sm } from './clay.js';
import { bike, friends, KIT } from './wheels.js';
import { N, A, put4, act, mix4, down, stand, leg, reach, cycle, BEAT, plant, shift } from './gait.js';
const TAU = Math.PI * 2, { sin, cos, abs, min, max, hypot, atan2, acos, floor, PI } = Math;
// ---- one person is 48 numbers: 12 vec4 attributes ----
export const F = 48, AT = ['iP', 'iS', 'iL', 'iR', 'iA', 'iE', 'iT', 'iU', 'iC', 'iD', 'iO', 'iX'];
// iP x y z heading | iS size, girth, softer build, what they carry | iL iR hip knee ankle sideways | iA iE shoulder swing, out, twist, elbow | iT up, aside, pelvis turn, lean | iU chest turn, pelvis tilt, head turn, head nod
// iC skin hair coat trousers | iD shoes wool bag inner | iO clock: phase, speed, arms, hop (riders: wheel, crank, lean, steer) | iX cloth, face, own number, trouser width
// one vertex number holds slot, face and limb, another how far down the joints it hangs
const OPEN = '#define OPEN(q) (q.x!=1.&&q.x!=2.&&q.x!=5.&&fract(q.z*27.1)>.55)\n';
export const READ = 'vec4 aB,aM;void rd(){float l=floor(aK.x/64.),r=aK.x-l*64.,t=floor(r/32.);aB=vec4(l,clamp(aK.w,0.,1.),clamp(aK.w-1.,0.,1.),clamp(aK.w-2.,0.,1.));aM=vec4(r-t*32.,aK.y,aK.z,t);}\n';
const ATTR = 'attribute vec4 aK,' + AT.join(',') + ';\n' + READ;
const POSE = /* glsl */`${ATTR}${OPEN}uniform float uT2;
vec2 ro(vec2 v,float a){float s=sin(a),c=cos(a);return vec2(v.x*c-v.y*s,v.x*s+v.y*c);}
void rx(inout vec3 p,inout vec3 n,float y,float z,float a){vec2 q=ro(vec2(p.y-y,p.z-z),a);p.yz=q+vec2(y,z);n.yz=ro(n.yz,a);}
void ry(inout vec3 p,inout vec3 n,float x,float z,float a){vec2 q=ro(vec2(p.x-x,p.z-z),a);p.xz=q+vec2(x,z);n.xz=ro(n.xz,a);}
void rz(inout vec3 p,inout vec3 n,float x,float y,float a){vec2 q=ro(vec2(p.x-x,p.y-y),a);p.xy=q+vec2(x,y);n.xy=ro(n.xy,a);}
bool has(float b){return mod(floor(iS.w/b),2.)>.5;}float gY;float gb(float x,float c,float s){float q=(x-c)/s;return exp(-q*q);}
void pose(inout vec3 p,inout vec3 n){ rd();
  #ifdef CAST
  if(aM.x==22.){p=vec3(iP.x,iP.y-9.,iP.z);return;}
  #endif
  if(aM.z>0.&&!has(aM.z)||aM.z<0.&&mod(floor(iX.y/-aM.z),2.)<.5||aM.x==12.&&has(${HAS.tuck}.)){p=vec3(iP.x,iP.y-9.,iP.z);return;}
  #ifndef CAST
  if(iX.w>50.){p=vec3(iP.x,iP.y-9.,iP.z);return;}
  #endif
  #ifndef RIDER
  if(iO.z<0.&&aM.z!=-iO.z){p=vec3(iP.x,iP.y-9.,iP.z);return;}
  #endif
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
  if(lb>4.5&&lb<5.5&&sl==2.&&mod(floor(iX.y/256.),2.)>.5){ p.xz*=mix(.955,.915,smoothstep(.98,.55,p.y)); p.y=1.02-(1.02-p.y)*mix(.27,.46,fract(iX.z*19.7)); }
  if(lb<.5&&sl==2.&&aM.z==0.&&mod(floor(iX.y/256.),2.)>.5)p.y=max(p.y,.915);
  if((lb<.5||lb>4.5&&lb<5.5)&&sl==2.&&p.z<0.&&OPEN(iX))p.z+=.016*smoothstep(.066,.030,abs(p.x))*smoothstep(1.47,1.40,p.y);
  gY=p.y; if(sl==2.&&iX.x>.5&&iX.x<1.5&&(aM.z==0.||aM.z==${HAS.tail}.)&&lb<5.5&&gY<1.452&&(lb<.5||lb>2.5)){ float q=abs(sin((gY-.03)*40.277)); vec2 o=lb<.5||lb>4.5?vec2(0.):vec2(lb<3.5?-.205:.205,0.),dr=p.xz-o; p.xz+=dr/max(length(dr),.01)*(sqrt(q)-.5)*.0075; }
  if(lb<.5||lb>4.5&&lb<5.5){ float y=p.y,sh=smoothstep(1.2,1.4,y),wa=exp(-pow(abs((y-1.10)/.09),2.)); p.x*=(1.-fem*(.135*sh-.05*smoothstep(1.06,.95,y)+.09*wa)); p.xz*=1.+(g-1.)*(1.-.6*sh); if(lb<.5&&sl==2.&&aM.z==0.&&has(${HAS.tail}.))p.xz*=mix(.88,1.,smoothstep(.97,1.0,y)); if(p.z<0.)p.z*=1.+max(g-1.,0.)*1.1*exp(-pow(abs((y-1.08)/.13),2.)); p.z-=fem*.020*exp(-pow(abs((y-1.265)/.055),2.))*smoothstep(-.02,-.10,p.z)*step(aM.z,0.); if(has(${HAS.pack}.)==false&&iX.x>.5&&iX.x<1.5&&lb<.5&&aM.z==0.)p.xz*=1.+.05*smoothstep(.9,.95,y)*smoothstep(1.47,1.38,y); }
  else if(lb<2.5){ float x0=lb<1.5?-.092:.092,q=1.+(g-1.)*.7; if(sl!=4.)q*=1.+(iX.w>50.?0.:iX.w)*smoothstep(.75,.12,p.y); if(sl==3.&&has(${HAS.boots}.))q*=mix(.70,1.,smoothstep(.30,.36,p.y)); if(has(${HAS.tail}.)||has(${HAS.skirt}.))q*=has(${HAS.skirt}.)?.80:mix(1.,.80,smoothstep(.55,.80,p.y)); p.xz=vec2(x0,0.)+(p.xz-vec2(x0,0.))*q; }
  else if(lb<4.5){ float s=lb<3.5?-1.:1.,x0=s*.2,q=mix(1.,g,.7)*(1.-.13*fem); if(iX.x>.5&&iX.x<1.5&&sl==2.)q*=1.13; if(aM.z>0.)q=1.; p.xz=vec2(x0,0.)+(p.xz-vec2(x0,0.))*q; p.x+=s*(-.031*fem+(g-1.)*.07); }
  else if(aM.x!=99.){ if(p.z<.03&&p.y<1.70){ float f1=fract(iX.z*17.31),f2=fract(iX.z*29.7),f3=fract(iX.z*41.9),f4=fract(iX.z*53.3),ns=exp(-pow(abs(p.x)/.017,2.)-pow(abs(p.y-1.612)/.022,2.)); p.x*=1.+((f1-.5)*.13-.04*fem)*smoothstep(1.625,1.55,p.y)+(f4-.5)*.05*exp(-pow(abs(p.y-1.615)/.03,2.)); p.y-=((f2-.5)*.014-.004*fem)*smoothstep(1.60,1.53,p.y); p.z-=((f3-.45)*.007-.002*fem)*ns; p.x*=1.+(f2-.5)*.35*ns;
    // every face its own: corner of the jaw, cheekbones, chin, brow, a nose that is longer or not quite straight; the old get jowls and hollow cheeks; a smile lifts the corners of the mouth
    float f5=fract(iX.z*67.1),f6=fract(iX.z*79.3),f7=fract(iX.z*91.7),f8=fract(iX.z*113.3),ol=mod(floor(iX.y/64.),2.),sl_=mod(floor(iX.y/8.),2.),xa=abs(p.x);
    p.x*=1.+((f5-.5)*.17-.05*fem+.05*ol)*gb(p.y,1.565,.022)*smoothstep(.02,.05,xa)+(f6-.5)*.08*gb(p.y,1.628,.026);
    p.z-=((f7-.45)*.011-.003*fem)*gb(p.y,1.538,.016)*gb(xa,0.,.028)+(f8-.3)*.0035*(1.-fem)*gb(p.y,1.674,.008)*smoothstep(.07,.03,xa)*step(p.z,-.05);
    p.y-=(f6-.5)*.007*ns; p.x+=(f7-.5)*.0035*ns+(f5-.5)*.004*gb(p.y,1.56,.035)*smoothstep(0.,-.08,p.z);
    p.y-=ol*.0045*gb(xa,.038,.016)*gb(p.y,1.553,.014); p.z+=ol*.0030*gb(xa,.046,.014)*gb(p.y,1.598,.016);
    p.y+=sl_*.0022*gb(xa,.024,.008)*gb(p.y,1.578,.007); p.z-=sl_*.0016*gb(xa,.040,.014)*gb(p.y,1.606,.013); }
  if(sl==1.&&fract(iX.z*23.7)>.55&&!has(${HAS.long}.)&&!has(${HAS.bob}.))p=vec3(0.,1.665,-.02)+(p-vec3(0.,1.665,-.02))*vec3(.955,.965,.96);
  if(sl==1.&&aM.z==${HAS.short}.){ float fb=mod(floor(iX.y/4096.),4.); if(fb>.5){ float rc=fb>1.5?smoothstep(1.688,1.714,p.y):smoothstep(1.694,1.720,p.y)*smoothstep(.02,-.04,p.z)*smoothstep(.016,.044,abs(p.x)); p=mix(p,vec3(0.,1.64,-.012),.30*rc); } }
  if(sl==1.&&aM.z==${HAS.long}.){ float le=mix(.45,1.,fract(iX.z*61.3)); if(p.y<1.56)p.y=1.56-(1.56-p.y)*le; if(fract(iX.z*31.7)>.5){ float wv=smoothstep(1.66,1.50,p.y)*.007; p.x+=sin(p.y*70.+iX.z*40.)*wv*sign(p.x); p.z+=cos(p.y*64.+p.x*30.)*wv; } }
  if(sl==1.&&aM.z==-128.){ float af=.93+.20*fract(iX.z*19.3); p=vec3(0.,1.66,-.02)+(p-vec3(0.,1.66,-.02))*vec3(af,af*1.10,af); } float hs=1.03+.40*smoothstep(.88,.60,k); vec3 c=vec3(0.,1.50,-.01); if(sl==1.&&(has(${HAS.beanie}.)||has(${HAS.nisse}.)||has(${HAS.cap}.)||has(${HAS.helmet}.))){p.xz=mix(p.xz,vec2(0.,-.02)+(p.xz-vec2(0.,-.02))*(aM.z==1.?.85:.90),smoothstep(1.57,1.63,p.y)*(aM.z==-1.?0.:1.)); p.xz=mix(p.xz,p.xz*.80+vec2(0.,-.004),smoothstep(1.628,1.672,p.y)*(aM.z==-1.?0.:1.));p.y=min(p.y,1.722);} p=c+(p-c)*mix(1.,hs,aB.z); float kd=smoothstep(.90,.74,k); if(p.y<1.655)p.y=mix(p.y,1.655+(p.y-1.655)*.86,kd*aB.z*smoothstep(1.49,1.53,p.y)); p.x*=1.-aB.z*(fem*(.015+.050*smoothstep(1.62,1.55,p.y))-kd*.05); if(kd>0.&&aM.w>.5&&p.z<-.108)p.z=mix(p.z,-.108,.6*kd); if(kd>0.&&p.z<-.03){ p.z+=kd*.0060*gb(p.x,0.,.016)*gb(p.y,1.618,.022); p.x*=1.-kd*.07*gb(p.y,1.560,.016); p.z-=kd*.0040*gb(abs(p.x),.040,.018)*gb(p.y,1.610,.018); } }
  // ---- joints, from the outside in ----
  float wc=1.;
  if(lb<.5)wc=aB.y;
  else if(lb<2.5){ vec4 q=lb<1.5?iL:iR; float x0=lb<1.5?-.092:.092; if(sl==4.&&aM.z==0.)rx(p,n,.015,-.13,max(0.,-(q.x-q.y+q.z))*.85*smoothstep(-.10,-.15,p.z)); rx(p,n,.085,0.,q.z*aB.w); rx(p,n,.495,0.,-q.y*aB.z); rx(p,n,.92,0.,q.x*aB.y); rz(p,n,x0,.92,q.w*aB.y); p.z+=x0*sin(iT.z); p.xy+=iT.yx; }
  else if(lb<4.5){ vec4 q=lb<3.5?iA:iE;
  #ifndef RIDER
  if(iO.z<0.)q=vec4(0.);
  #endif
   float s=lb<3.5?-1.:1.,sx=s*(.185-.031*fem+(g-1.)*.07),up=smoothstep(1.1,2.3,q.x)*aB.y; if(aM.z==${HAS.phone}.&&q.w>2.)ry(p,n,s*.197,-.02,1.4); if(aM.z==${HAS.shop}.)rx(p,n,.79,-.01,-(q.x+q.w)); if(aM.z==${HAS.phone}.)rx(p,n,.80,-.02,1.0*smoothstep(1.12,1.24,q.x)); 
  #ifndef RIDER
  q.x+=up*iO.z*sin(oz*(lb<3.5?1.:.93)); q.w+=up*iO.z*.8*sin(oz+1.2);
  #endif
   rx(p,n,1.135,0.,q.w*aB.z); ry(p,n,sx+s*.02,0.,-s*q.z*aB.y); rx(p,n,1.43,0.,q.x*aB.y); rz(p,n,sx,1.43,s*q.y*aB.y); p.y+=.045*up; p.x-=s*.025*up; }
  else if(lb<5.5){ float f=mix(iL.x,iR.x,smoothstep(-.10,.10,p.x)),m=p.z<0.?max(iL.x,iR.x):min(iL.x,iR.x),e=mix(f,m,mix(.55,.72,step(p.z,0.))*smoothstep(0.,.07,abs(p.z))),si=smoothstep(-.22,-.33,iT.x),mv=max(.10,clamp(abs(iL.x-iR.x)*1.6,0.,1.))*smoothstep(.88,.56,p.y)*(1.-si); if(iT.x>-.25)e=e/(1.+mix(.55,.06,smoothstep(.03,-.05,p.z)*step(0.,e))*abs(e))*.98;
    p.x+=.008*mv*sin(uT2*6.3+p.z*18.+iX.z*30.); p.z+=.007*mv*cos(uT2*5.1+p.x*16.+iX.z*20.); if(si>0.&&p.z>0.){ float bk=si*smoothstep(0.,.06,p.z); e*=1.-bk; p.y=mix(p.y,max(p.y,.905),bk); p.z=mix(p.z,min(p.z,.115),bk); } rx(p,n,.92,0.,e*aB.y); p.xy+=iT.yx; wc=-1.; }
  else { rx(p,n,1.52,-.005,iU.w*aB.z); ry(p,n,0.,-.005,iU.z*aB.z); }
  if((lb<.5||lb>2.5)&&wc>=0.){ ry(p,n,0.,0.,iU.x*wc); rx(p,n,1.0,0.,-iT.w*wc); rz(p,n,0.,.92,iU.y); ry(p,n,0.,0.,iT.z); p.xy+=iT.yx; }
  #ifdef RIDER
  p*=k; p.z+=.27; }
  rz(p,n,0.,0.,iO.z);
  #else
  p*=k; if(iO.w<0.){float hy=.93*k;rz(p,n,0.,hy,iO.y);rx(p,n,hy,0.,iO.x);} if(iO.w>0.){float h=max(0.,sin(oz));p.y+=h*h*iO.w;p.x+=sin(oz*.37)*.02*p.y;}
  #endif
  ry(p,n,0.,0.,iP.w); p+=iP.xyz;
}
`;
const PAINT_V = /* glsl */`varying vec4 vR;varying float vA,vY;flat varying vec4 vX;flat varying vec3 vC,vI;flat varying float vB;
vec3 un(float c){vec3 v=vec3(floor(c/65536.),mod(floor(c/256.),256.),mod(c,256.))/255.;return v*v;}
void paint(){ float s=aM.x; vec3 c=un(iC.x),c0=c; float hd=iX.y; bool dress=has(${HAS.skirt}.);
  if(s==1.)c=un(iC.y); else if(s==2.)c=un(iC.z); else if(s==3.)c=dress?un(iD.w)*.6:un(iC.w); else if(s==4.||s==4.5)c=un(iD.x); else if(s==5.)c=un(iD.y); else if(s==6.)c=un(iD.z); else if(s==7.)c=un(iD.w); else if(s==8.)c=vec3(.028,.029,.032); else if(s==9.)c=vec3(.62,.61,.58); else if(s==10.)c=vec3(.02); else if(s==11.)c=has(${HAS.nisse}.)?vec3(.74,.73,.70):mix(un(iD.y),vec3(.7,.68,.63),.75); else if(s==12.)c=mod(floor(hd/16.),2.)>.5?mix(un(iD.y)*.06+.008,vec3(.030,.018,.011),step(.6,fract(iX.z*13.7))):c; else if(s==14.)c=un(iC.w); else if(s==15.)c=vec3(.42,.43,.45); else if(s==16.)c=vec3(.8); else if(s==17.)c=vec3(.35,.01,.012); else if(s==18.)c=vec3(.30,.17,.075); else if(s==19.)c=vec3(.50,.36,.21); else if(s==22.)c=vec3(.60,.61,.63); else if(s==23.)c=vec3(.017); else if(s==24.)c=vec3(.75,.28,.02); else if(s==25.)c=fract(iX.z*7.7)>.5?vec3(.15,.065,.028):vec3(.022); else if(s==26.)c=vec3(.40,.25,.115); else if(s==27.)c=vec3(.15,.28,.07);
  vC=c; vR=vec4(position,s+(aM.w>.5&&s<1.5?20.:0.)); vX=iX; vA=aM.y; vY=gY; vB=has(${HAS.pack}.)?1.:has(${HAS.tote}.)?2.:0.; vI=un(iD.w); if(vR.w==20.)vI=un(iC.y); if(s==1.)vI=c0; }
`;
const PAINT_F = OPEN + /* glsl */`varying vec4 vR;varying float vA,vY;flat varying vec4 vX;flat varying vec3 vC,vI;flat varying float vB;uniform float uT2;uniform vec3 uSunW;float pAo=1.,pRo=.85,pH=0.,pSk=0.,pHr=0.,pSh=0.,pSp=.35;vec3 pEm=vec3(0.);
float ph(vec2 p){uvec2 q=uvec2(ivec2(floor(p)));uint n=q.x*1597334677u^q.y*3812015801u;n=(n^(n>>16))*2246822519u;n=(n^(n>>13))*3266489917u;n^=n>>16;return float(n>>8)/16777216.;}
float pn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(ph(i),ph(i+vec2(1,0)),f.x),mix(ph(i+vec2(0,1)),ph(i+vec2(1,1)),f.x),f.y);}
float ln(float d,float w,float px){return 1.-smoothstep(w-px*.5,w+px,abs(d));}
vec3 dress(vec3 c){ float s=floor(vR.w+.5); vec3 r=vR.xyz; pAo=vA; float px=max(length(fwidth(r)),1e-4),det=1.-smoothstep(.004,.016,px); float ax=abs(r.x);
  if(s==20.){ // the face, painted: eyes, brows, mouth, warm cheeks
    pSp=1.; pRo=.62; pSk=1.; float h=r.y,z=r.z+.022; float fr=smoothstep(-.03,-.05,z); float dk=step(c.r,.13); float id=vX.z,fc=vX.y; bool beard=mod(floor(fc),2.)>.5,glass=mod(floor(fc/2.),2.)>.5,lips=mod(floor(fc/4.),2.)>.5; float smile=mod(floor(fc/8.),2.),kid=mod(floor(fc/32.),2.),old=mod(floor(fc/64.),2.);
    c*=1.-.16*fr*exp(-pow(abs((ax-.031)/.016),2.)-pow(abs((h-1.650)/.011),2.)); c=mix(c,c*vec3(1.12,.74,.66),fr*(.55*exp(-pow(abs((ax-.043)/.016),2.)-pow(abs((h-1.610)/.014),2.))+.6*exp(-pow(abs(ax/.012),2.)-pow(abs((h-1.604)/.010),2.))));
    if(beard){ float b=smoothstep(1.600+.040*smoothstep(.040,.068,ax),1.586+.034*smoothstep(.04,.068,ax),h)*smoothstep(.055,.02,z)*(1.-.0*fr); b*=1.-.8*exp(-pow(abs(ax/.020),2.)-pow(abs((h-1.578)/.005),2.)); c=mix(c,vI*.8+.004,b*(.72+.28*pn(r.xy*900.))*(fract(id*11.3)>.5?.36:1.)); }
    #ifdef NEAR
    c*=1.-.20*fr*exp(-pow(abs((ax-.031)/.017),2.)-pow(abs((h-1.652)/.010),2.))-.16*fr*exp(-pow(abs(ax/.016),2.)-pow(abs((h-1.5975)/.0035),2.))-.10*fr*exp(-pow(abs(ax/.02),2.)-pow(abs((h-1.5630)/.004),2.));
    float sg=r.x<0.?-1.:1.,bl=step(.972,fract(uT2*(.17+.06*fract(id*7.31))+id)); float ag=old>.5?1.:kid>.5?0.:fract(id*77.7)*fract(id*77.7)*.6,foc=step(.72,fract(id*6.1))*(1.-smile); vec2 e=vec2((r.x-sg*.0316)*sg,h-1.6470)/(1.+.30*kid+.12*(fract(id*5.9)-.5)); float xx=e.x/.0142,cv=max(0.,1.-xx*xx),op=.84+.26*fract(id*5.3)-.22*old;
    float tp=.0058*op*pow(cv,.6)+.0007*xx,bt=-.0036*op*cv+.0007*xx; if(bl>.5)tp=bt+.0003;
    float in_=smoothstep(-px,px,tp-e.y)*smoothstep(-px,px,e.y-bt)*fr*step(abs(xx),1.);
    vec2 gz=vec2(.0013*sin(uT2*.31+id*40.)+.0012*(fract(id*3.1)-.5),-.0005+.0006*sin(uT2*.23+id*17.)),ir=vec2(e.x*sg-gz.x,e.y-gz.y-.0004); float rr=length(ir);
    vec3 icol=dk>.5||fract(id*3.7)>.72?vec3(.050,.024,.011):fract(id*3.7)<.45?vec3(.050,.095,.150):fract(id*3.7)<.6?vec3(.055,.085,.045):vec3(.085,.060,.028);
    vec3 ey=vec3(.50,.46,.44)*(1.-.40*xx*xx); ey=mix(ey,icol*(.55+rr*170.)*(1.-.72*smoothstep(.0043,.0060,rr)),smoothstep(.0059+px,.0059-px*.6,rr)); ey=mix(ey,vec3(.004),smoothstep(.0024+px*.7,.0024-px*.5,rr));
    ey*=.40+.60*smoothstep(0.,.0036,tp-e.y); ey=mix(ey,vec3(1.5),smoothstep(.0013+px*.5,.0006,length(ir-vec2(.0019,.0018)))*step(e.y,tp-.0009)); c=mix(c,ey,in_); pRo=mix(pRo,.14,in_);
    c=mix(c,c*.10,fr*ln(e.y-tp,.0007+.0005*smoothstep(-.5,1.,xx)+(lips?.0006:0.),px)*step(abs(xx),1.08)); c=mix(c,c*.70,fr*ln(e.y-bt,.0005,px)*smoothstep(1.,.6,abs(xx))*.55); c=mix(c,c*.74,fr*ln(e.y-tp-.0028-.0014*cv,.0005,px*1.5)*smoothstep(1.05,.8,abs(xx))*.8);
    vec2 b=vec2(ax-.0330,h-1.6700-.0034*(1.-pow(abs((ax-.036)/.019),2.))-.0012*sin(id*50.)*sg+(.16*foc-.03)*max(.036-ax,0.)+.0016*foc); c=mix(c,mix(c*.35,vI*.7,.75),fr*ln(b.y,(lips?.0020:.0033)*(.8+.5*fract(id*9.7))*(1.-.5*smoothstep(-.004,.020,b.x)),px*1.3)*smoothstep(.0215,.0175,abs(b.x))*(.70+.30*pn(vec2(r.x*1500.+r.y*800.,r.y*600.))));
    if(ag>.05){ c=mix(c,c*.74,ag*fr*ln((ax-.0175)-(1.601-h)*.50,.0008,px*1.5)*step(1.568,h)*step(h,1.603)*.7); c=mix(c,c*.82,ag*fr*(ln(h-1.693+ax*ax*2.,.0006,px*1.5)+ln(h-1.705+ax*ax*2.,.0006,px*1.5))*smoothstep(.046,.028,ax)*.6); c=mix(c,c*.80,ag*fr*ln(e.y+.0080-e.x*e.x*9.,.0007,px*1.5)*smoothstep(.014,.008,abs(e.x))*.6); c=mix(c,c*.84,ag*fr*ln(e.x-.0165-abs(e.y)*.8,.0006,px*1.5)*step(abs(e.y),.004)*.6); c*=1.-.07*old*smoothstep(.72,.86,pn(r.xy*300.+id*9.))*det; }
    vec2 m=vec2(r.x,h-1.5782-smile*r.x*r.x*6.-r.x*.03*(fract(id*12.3)-.5)); float mw=(.0240+.003*smile)*(.90+.22*fract(id*8.3)),u=1.-pow(abs(abs(m.x)/mw),2.),fl=(.72+.6*fract(id*4.7))*(1.-.3*old); float up=smoothstep(-px,px,.0064*fl*u*(1.-.25*exp(-pow(abs(m.x/.004),2.)))-m.y)*smoothstep(-px,px,m.y+.0082*fl*u)*fr*step(0.,u); c=mix(c,c*(lips?vec3(.96,.42,.42):vec3(.90,.70,.66)),up*(lips?.85:.55)); c=mix(c,c*vec3(.28,.18,.18),fr*ln(m.y,.0007,px)*smoothstep(mw+.001,mw-.003,abs(m.x))); c*=1.+.10*up*exp(-pow(abs(m.x/.010),2.)-pow(abs((m.y+.0050)/.002),2.));
    c=mix(c,c*.30,fr*exp(-pow(abs((ax-.0072)/.0032),2.)-pow(abs((h-1.5980)/.0019),2.))*.85);
    #else
    c=mix(c,c*.10,fr*exp(-pow(abs((ax-.0318)/.010),2.)-pow(abs((h-1.6480)/.0062),2.))*.95); c=mix(c,c*vec3(.72,.5,.5),fr*exp(-pow(abs(r.x/.018),2.)-pow(abs((h-1.578)/.005),2.))*.6); c=mix(c,vI*.8,fr*exp(-pow(abs((ax-.034)/.014),2.)-pow(abs((h-1.669)/.004),2.))*.6);
    #endif
    if(!beard&&!lips&&kid<.5)c=mix(c,c*vec3(.78,.80,.84),.40*step(.35,fract(id*2.3))*fr*smoothstep(1.606,1.580,h+.030*smoothstep(.02,.06,ax))*smoothstep(.07,.045,z)*(1.-.7*exp(-pow(abs(ax/.022),2.)-pow(abs((h-1.578)/.006),2.))));
    c*=mix(vec3(1.),vec3(1.03,1.01,.95),smoothstep(1.675,1.70,h)); pRo=mix(pRo,.46,fr*exp(-pow(abs(ax/.022),2.))*smoothstep(1.585,1.63,h)*.8);
    #ifdef NEAR
    pH=pn(r.xy*700.)*.00007*det;
    #endif
    c*=1.03-.10*pn(r.xy*160.)*det; return c; }
  if(s==0.||s==12.){ pSp=1.; pRo=.62; pSk=s==0.||c.r>c.b*1.6?1.:0.; 
    #ifdef NEAR
    if(s==12.&&r.y<.80){ float f=ln(fract((r.z+.052)/.0205)-.5,.06,px/.02); c*=1.-.45*f*smoothstep(.802,.775,r.y); }
    #endif
    return c; }
  if(s==1.||s==21.){ float a0=atan(r.x,-(r.z+.022)),tw=smoothstep(1.690,1.735,r.y)*step(r.y,1.80),a=a0,al=r.y,st=pn(vec2(a*26.,al*7.+a*3.))*.5+pn(vec2(a*70.,al*12.+3.))*.3+pn(vec2(a*150.,al*20.))*.2; float lk=pn(vec2(a*5.5+vX.z*31.,al*1.3)),rg=smoothstep(0.,.30,abs(pn(vec2(a*(6.+3.*fract(vX.z*3.3)),al*10.+vX.z*31.))*2.-1.));
    if(tw>0.){ float b=(r.z+.02)*9.,bl=r.x*1.4; st=mix(st,pn(vec2(b*26.,bl*7.+b*3.))*.5+pn(vec2(b*70.,bl*12.+3.))*.3+pn(vec2(b*150.,bl*20.))*.2,tw); rg=mix(rg,smoothstep(0.,.30,abs(pn(vec2(b*7.,bl*10.+vX.z*31.))*2.-1.)),tw); }
    pRo=.5; pH=(st*.0022+.0030*rg)*det; c*=mix(.92,.55+.85*st,.35+.65*det)*(.76+.24*rg); pHr=1.; pSh=(st-.5)*.5+(lk-.5)*.7; pAo=1.; c*=.70+.30*vA;
    if(s==1.&&vA<.15){ float tp=pn(vec2(a0*34.+vX.z*9.,1.5)); if(vA<.15*tp){ if(r.y<1.57)discard; c*=.55; } }
    if(mod(floor(vX.y/128.),2.)>.5&&s==1.){ vec2 q=r.xy+r.z*vec2(.6,.3); float cu=pn(q*210.)*.5+pn(vec2(q.x*.8-q.y*.6,q.x*.6+q.y*.8)*370.+7.)*.3+pn(vec2(q.x*.6+q.y*.8,-q.x*.8+q.y*.6)*640.)*.2; pH=cu*.0045*det; c=vC*mix(.9,.45+1.0*cu,.3+.7*det); pRo=.75; pHr=.25; }
    if(s==21.){ float e=smoothstep(0.,.40,vA); if(r.y<1.655&&r.z<.045){ st=pn(vec2(r.x*760.+r.z*420.,r.y*150.)); c=vC*(.55+.60*st); pH=st*.0016*det; } c=mix(mix(vI,c,.6)*.85,c,e); pHr=e; pH*=e; if(r.y<1.66&&r.z<.03){ float b=smoothstep(.02,.20,vA); c=mix(vI*.92,vC*(.50+.30*st),b); pHr=.3*b; pSk=1.-b; } } return c; }
  #ifdef NEAR
  float a1=pn(vec2(r.x*9.+r.z*7.,r.y*13.+vX.z*37.)),a2=pn(vec2(r.x*25.-r.z*20.+a1*3.,r.y*36.+vX.z*11.)),fo=4.*a1*(1.-a1)*.72+a2*.28; float el=exp(-pow(abs((r.y-1.12)/.09),2.))*smoothstep(.17,.20,ax),cr=exp(-pow(abs((r.y-.86)/.10),2.)),kn=exp(-pow(abs((r.y-.47)/.07),2.))+exp(-pow(abs((r.y-.12)/.06),2.));
  #endif
  #ifdef NEAR
  if(s==2.||s==3.||s==14.)c*=.80+.30*fo;
  #else
  if(s==2.||s==3.||s==14.)c*=.84+.28*pn(vec2(r.x*10.+r.z*8.,r.y*14.+vX.z*37.));
  #endif
  if(s==2.){ float cl=floor(vX.x+.5); pRo=.92; bool body=ax<.175&&r.y>.875,front=r.z<-.02&&body;
    if(cl==1.){ pRo=.62; float q=abs(sin((vY-.03)*40.277)),on=smoothstep(1.450,1.436,vY); pH=.003*sqrt(q)*on; c*=1.-.30*on*(1.-smoothstep(0.,.13,q)); c*=.93+.10*pn(vec2(atan(r.x,r.z)*30.,r.y*14.)); }
    if(cl==2.){ float b=step(.5,fract(r.y/.105)); c=mix(c,vI,b*step(.93,r.y)); pH=.0012*sin(r.y*900.)*det; }
    if(cl==3.){ c=mix(c,vI,smoothstep(1.262-px,1.262+px,r.y)); pRo=.6; }
    float sa=atan(r.x,r.z)*.15,d2=1.-smoothstep(.0015,.006,px);
    if(cl==4.){ float n=pn(r.xy*340.+r.z*200.); c*=.82+.36*n; c=mix(c,c*1.7+.012,.45*smoothstep(.80,.92,pn(vec2(sa,r.y)*520.))*d2); pH=.0005*n*det; }
    if(cl==0.){ float hb=sin((r.y+(fract(sa/.022)<.5?1.:-1.)*sa)*560.); c*=1.+.07*hb*d2; pH=.00045*hb*d2; pRo=.95; if(fract(vX.z*15.7)>.62&&ax<.168&&!OPEN(vX)){ float bt=smoothstep(.017+px,.017-px,abs(r.y-1.088)); c=mix(c,c*.62,bt); pH+=.0018*bt; if(r.z<0.){ float bk=bt*smoothstep(.020+px,.020-px,abs(ax-.004)); c=mix(c,vec3(.34,.30,.22),bk*step(.008,abs(abs(r.y-1.088)-.0)+abs(ax-.004)*.0)); pRo=mix(pRo,.3,bk); } } }
    if(cl==5.||cl==2.){ float kn=sin(sa*640.); pH+=.0005*kn*d2; c*=1.+.04*kn*d2; float rb=step(r.y,.905)*step(.86,r.y)+step(r.y,.925)*step(.17,ax); c*=1.-.12*rb*step(0.,sin(sa*330.)); pRo=.97; }
    if(cl==3.){ pRo=.58; if(fract(vX.z*21.3)>.35&&r.z<-.02){ float cd=ln(ax-.026-.008*sin(r.y*26.+vX.z*9.),.0017,px)*step(1.285,r.y)*step(r.y,1.455); c=mix(c,vec3(.62,.60,.55),cd); c=mix(c,vec3(.03),smoothstep(.0045+px,.0045-px,length(vec2(ax-.026-.008*sin(1.285*26.+vX.z*9.),r.y-1.283)))); } c=mix(c,c*.5,ln(r.y-1.17,.0012,px)*step(.045,ax)*step(ax,.12)*step(r.z,0.)); }
    if(cl==1.){ pRo=.62; pSp=.75; }
    if(r.y<.541&&OPEN(vX))discard; float ow=0.; if(r.z<0.&&r.y<1.47&&OPEN(vX)&&abs(vX.w)<50.&&ax<.19){ float oe=.034+.030*smoothstep(1.08,.80,r.y)+.020*smoothstep(1.16,1.40,r.y); ow=smoothstep(px,-px,ax-oe); if(vY<.93){ if(ow>.5)discard; ow=0.; } c=mix(c,c*.55,ln(ax-oe-.004,.0016,px)); }
    #ifdef NEAR
    if(front&&ow<.5){ if(cl==1.||cl==3.){ c=mix(c,c*.25+.02,ln(r.x,.0035,px)); pH-=.003*exp(-pow(abs(r.x/.012),2.)); }
      else if(cl==0.||cl==4.){ float ed=.030; c=mix(c,c*.35,ln(r.x-ed,.0012,px)*step(r.y,1.40)); vec2 bt=vec2(r.x-.006,mod(r.y-.93,.115)-.057); float b=smoothstep(.0085+px,.0085-px,length(bt))*step(r.y,1.36)*step(.93,r.y); c=mix(c,vec3(.03,.026,.022),b);
        float v=.085*smoothstep(1.24,1.50,r.y); if(r.y>1.25){ c=mix(c,vI,smoothstep(px,-px,ax-v*.62)); c=mix(c,c*.45,ln(ax-v*.62,.0015,px)); c=mix(c,c*.6,ln(ax-v*1.5-.01,.0018,px)*step(r.y,1.44)*step(1.28,r.y)); } }
      if(cl!=2.){ float pk=smoothstep(.052,.047,abs(ax-.105)),py=r.y-1.005-(ax-.10)*.75; c=mix(c,c*.42,ln(py,.0016,px)*pk); if(cl==0.||cl==4.){ float fl=pk*step(0.,py)*step(py,.030); pH+=.0016*fl; c=mix(c,c*.6,ln(py-.030,.0010,px)*pk); } if(r.y>1.25&&(cl==0.||cl==4.)){ float v=.085*smoothstep(1.24,1.50,r.y); pH+=.0022*step(v*.62,ax)*step(ax,v*1.5+.01)*step(r.y,1.44); } } }
    pH+=(fo*(.012+.014*el)+.006*el*pn(vec2(r.x*9.+r.z*11.,r.y*62.)))*det*(cl==1.?.4:1.);
    c*=1.-.22*ln(fract(r.y*1.)-2.,.0,px); if(abs(r.y-.905)<.012&&ax>.17&&cl!=0.)c*=.72;
    #endif
    if(ow>0.){ vec3 ic=vI*(.62+.38*smoothstep(0.,.03,ax>0.?.034+.030*smoothstep(1.08,.80,r.y)+.020*smoothstep(1.16,1.40,r.y)-ax:.03)); ic=mix(ic,vec3(.03),step(r.y,.955)*step(.930,vY)*0.); c=mix(c,ic,ow); }
    if(vB>.5&&vB<1.5&&body&&r.y>1.02&&aStrap(ax,r)>.5){ c=vec3(.03,.03,.033); pH=0.; }
    if(vB>1.5&&body){ float d=(r.x-.16)*.72+(r.y-1.0)*.69-.0; c=mix(c,vec3(.035,.03,.028),ln(d*(r.z<0.?1.:1.)-.0,.013,px)*step(.93,r.y)); }
    return c; }
  if(s==3.||s==14.){ pRo=.9;
    #ifdef NEAR
    pH=(fo*(.010+.008*cr+.014*kn)+kn*.007*pn(vec2(r.x*10.+r.z*13.,r.y*58.+r.z*20.)))*det; if(s==3.){ bool dn=c.b>c.r*1.3&&c.b>.045; c*=1.+.22*exp(-pow(abs((r.z+.09)/.03),2.))*smoothstep(.45,.65,r.y); c=mix(c,c*.6,ln(r.z,.0015,px)*step(r.y,.86)); c=mix(c,c*.65,ln(r.y-.098,.0012,px));
      if(dn){ vec3 th=vec3(.50,.30,.10); float tl=sin((r.y+atan(r.x-sign(r.x)*.092,r.z)*.06)*1500.),d3=1.-smoothstep(.0012,.004,px); c*=1.+.10*tl*d3; pH+=.0003*tl*d3; c=mix(c,th,.22*ln(r.z-.0045,.0006,px*.7)*step(r.y,.86)); c=mix(c,th,.25*ln(r.y-.108,.0006,px*.7)); if(r.z>.03){ float bx=max(abs(abs(r.x)-.094)-.040,abs(r.y-.845)-.050+.012*(1.-abs(abs(r.x)-.094)/.040)*step(r.y,.845)); c=mix(c,th,.6*ln(bx,.0007,px)*d3); pH+=.0010*smoothstep(.001,-.001,bx); } else if(r.y>.84)c=mix(c,th,.55*ln(length(vec2(ax-.175,r.y-.955))-.075,.0007,px)*step(ax,.172)*d3); c*=.90+.16*pn(vec2(r.x*30.,r.y*9.)); pRo=.86; }
      else { float cr=ln(ax-.090,.0011,px)*step(r.z,-.035)*step(r.y,.80)*step(.12,r.y); c*=1.+.10*cr; pH+=.0012*cr; } } else { float pl=sin(atan(r.x,r.z)*22.); pH+=.004*pl*smoothstep(.93,.6,r.y)*det; }
    #endif
    return c; }
  if(s==4.){ pSp=1.; pRo=.40+.22*fract(vX.z*11.3);
    #ifdef NEAR
    pH=.0012*sin(r.z*260.)*exp(-pow(abs((r.z+.075)/.022),2.))*step(.045,r.y)*det;
    #endif
    if(r.y<.020+.004*step(.5,fract(vX.z*5.3))&&r.z<.1)c=(fract(vX.z*5.3)>.5?vec3(.50,.49,.46):vec3(.03))*(.72+.28*smoothstep(.004,.012,r.y));
    #ifdef NEAR
    if(fract(vX.z*5.3)>.5){ c=mix(c,c*.45,ln(r.y-.024,.0012,px)); c*=1.-.35*ln(length(vec2(ax-.092-(-r.z)*.12,r.z+.128))-.040,.0012,px)*step(.03,r.y); }
    #endif
    #ifdef NEAR
    else if(r.z<-.03&&r.z>-.10&&r.y>.05&&r.y<.12){ float l=ln(fract((r.z+.03)/.016)-.5,.14,px/.016)*step(abs(ax-.092-(-r.z)*.12),.016); c=mix(c,c*.4+.12*step(.5,fract(vX.z*5.3)),l*det); }
    #endif
    return c; }
  if(s==5.||s==11.){ pRo=.95; 
    #ifdef NEAR
    float a=atan(r.x,-r.z); float rib=sin(a*34.)*smoothstep(1.80,1.74,r.y); pH=.0011*rib*det; c*=.90+.10*rib*det; if(s==11.){ pH=.0018*pn(vec2(a*24.,r.y*160.))*det; c*=.86+.18*pn(vec2(a*24.,r.y*160.)); }
    #endif
    if(s==5.&&r.y<1.56&&vX.x>.5&&fract(vX.z*9.1)>.6)c=mix(c,mix(c,vI,.42),step(.6,fract(r.y/.040))); return c; }
  if(s==22.){ pSp=1.; vec2 cc=ax>.2?vec2(.25,-1.02):r.z>-.05?vec2(.345,.50):vec2(.345,-.60); float R1=ax>.2?.208:.299; vec2 q=r.yz-cc; float rho=length(q),th=atan(q.y,q.x)+(r.x>0.?.11:0.),t=clamp((rho-.016)/(R1-.016),0.,1.),sp=.69813,cov=0.;
    for(int i=0;i<2;i++){ float sg=i==0?1.:-1.,dd=abs(fract((th-sg*.42*(1.-t))/sp+.5*float(i))-.5)*sp*rho; cov=max(cov,clamp((.0013+px*.5-dd)/px,0.,1.)); }
    cov*=clamp(.0026/px,.36,1.); ivec2 fp=ivec2(gl_FragCoord.xy); int fi=fp.x^fp.y; float fl=float(((fi&1)<<3)|((fp.y&1)<<2)|(fi&2)|((fp.y&2)>>1)); if(cov*16.<fl+.5)discard; pRo=.3; return c; }
  if(s==23.){ pRo=.82; vec2 cc=ax>.2?vec2(.25,-1.02):r.z>-.05?vec2(.345,.50):vec2(.345,-.60); vec2 q=r.yz-cc; float rho=length(q),R0=ax>.2?.25:.345; c=mix(c,vec3(.30,.29,.26),smoothstep(.006,.004,abs(rho-R0+.026))*step(fract(vX.z*3.3),.6)*det); c*=1.+.6*step(.5,fract(atan(q.y,q.x)*30.))*smoothstep(R0-.008,R0-.004,rho)*det; return c; }
  if(s==24.){ pRo=.35; pEm=c*uNight*.5; return c; } if(s==25.){ pSp=1.; pRo=.42; return c; } if(s==27.){ pRo=.6; return mix(vec3(.55,.56,.42),c,smoothstep(.0,1.,pn(r.xy*40.))); }
  if(s==26.){ pRo=.55; float gr=pn(vec2(r.y*16.+r.x*3.,(r.x+r.z)*240.))*.6+pn(vec2(r.y*5.,(r.x-r.z)*60.))*.4; c*=.72+.5*gr; if(r.y>.812)c=vec3(.03); c=mix(c,c*.4,ln(r.y-.56,.002,px)); return c; }
  if(s==6.){ pRo=.7;
    #ifdef RIDER
    if(!(r.y>1.0&&r.z>.15&&ax<.16)){ pSp=1.; pRo=.26; return c; }
    #endif
    #ifdef NEAR
    pH=fo*.003*det; c=mix(c,c*.5,ln(r.y-1.285,.0025,px)+ln(r.y-1.13,.0015,px)*step(.27,r.z)); 
    #endif
    return c; }
  if(s==10.){ pEm=vec3(.55,.70,1.)*(.35+.9*uNight)*(.75+.25*step(.5,fract(r.y*40.))); return c; }
  if(s==15.){ pSp=1.; pRo=.32; return c; }
  if(s==16.){ pEm=vec3(1.,.95,.85)*uNight*2.6; return c; } if(s==17.){ pEm=vec3(1.,.05,.03)*(uNight*2.2); return c; }
  if(s==18.){ float w=sin(r.y*210.)*sin((r.x+r.z)*190.+floor(r.y*67.)*3.1416); c*=.75+.35*w*det; pH=.002*w*det; return c; }
  return c; }
`.replace('vec3 dress(', 'float aStrap(float x,vec3 r){return step(.080,x)*step(x,.122)*step(r.z,.04+.10*step(1.36,r.y));}\nvec3 dress(');
const BUMP = /* glsl */`
#ifdef NEAR
{ vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition); vec2 dh=vec2(dFdx(pH),dFdy(pH)); vec3 r1=cross(sy,normal),r2=cross(normal,sx); float dt=dot(sx,r1); vec3 gr=sign(dt)*(dh.x*r1+dh.y*r2); vec3 nn=normalize(max(abs(dt),1e-12)*normal-gr); normal=normalize(mix(normal,nn,.85)); }
#endif
`;
function cloth(near, rider, low) {
  const m = new THREE.MeshStandardMaterial({ roughness: .85 }); m.name = 'folk'; m.defines = { ...(m.defines || {}), LIVEAO: 'pAo' }; if (near) m.defines.NEAR = ''; if (rider) m.defines.RIDER = '';
  m.onBeforeCompile = s => { s.uniforms.uT2 = U.uTime; s.uniforms.uSunW = { value: sunDir };
    s.vertexShader = POSE + PAINT_V + s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 pP=position,objectNormal=normal;pose(pP,objectNormal);paint();').replace('#include <begin_vertex>', 'vec3 transformed=pP;');
    s.fragmentShader = s.fragmentShader.replace('void main() {', PAINT_F + 'void main() {').replace('#include <color_fragment>', '{float fq=floor(vX.y/32768.);if(fq>0.){ivec2 fp=ivec2(gl_FragCoord.xy);int fi=fp.x^fp.y;float fl=float(((fi&1)<<3)|((fp.y&1)<<2)|(fi&2)|((fp.y&2)>>1));if(fl<mod(fq,17.)||fl>=16.-floor(fq/17.))discard;}}\ndiffuseColor.rgb=dress(vC)*mix(1.,pAo,.45);').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=pRo;').replace('#include <normal_fragment_maps>', BUMP).replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor*=pSp;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=pEm;\nif(pSp<.5&&uNight<1.){ float rs=1.-abs(dot(normalize(vViewPosition),normal)); totalEmissiveRadiance+=(diffuseColor.rgb*.30+.006)*rs*rs*pAo*(1.-uNight); }\nif(pHr>0.){ vec3 nw=inverseTransformDirection(normal,viewMatrix),vw=inverseTransformDirection(normalize(vViewPosition),viewMatrix),tg=normalize(cross(nw,cross(vec3(0.,1.,0.),nw))+nw*pSh+vec3(.001,0.,.002)); float th=dot(tg,normalize(uSunW+vw)),sp=max(0.,1.-th*th); sp*=sp; sp*=sp; sp*=sp; totalEmissiveRadiance+=mix(vec3(.5),diffuseColor.rgb*5.,.65)*sp*.22*smoothstep(-.3,.5,dot(nw,uSunW))*(1.-uNight)*pHr; }\nif(pSk>0.){ float sn=dot(inverseTransformDirection(normal,viewMatrix),uSunW),rs=1.-abs(dot(normalize(vViewPosition),normal)); totalEmissiveRadiance+=diffuseColor.rgb*vec3(.50,.17,.10)*(smoothstep(-.55,.05,sn)*(1.-smoothstep(.05,.75,sn))*.22+.07*rs*rs)*(1.-uNight)*pAo; }\nif(uNight>0.){ float lm=street(vFogW,vec3(0.,1.,0.)).x,rm=1.-abs(dot(normalize(vViewPosition),normal)); totalEmissiveRadiance+=diffuseColor.rgb*(uLamp*lm*(1.7+1.6*rm*rm)+vec3(.020,.024,.034)*(1.+3.*rm*rm))*uNight*pAo; }'); };
  const key = `folk${+!!near}${+!!rider}`; m.customProgramCacheKey = () => key; if (low) lite(m); if (low && near) m.defines.LITECONE = ''; return hook(m);
}
function shade(rider) { const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); m.defines = { ...(m.defines || {}), CAST: '' }; if (rider) m.defines.RIDER = ''; m.onBeforeCompile = s => { s.uniforms.uT2 = U.uTime; s.vertexShader = POSE + s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed=position,pN=normal;pose(transformed,pN);'); }; m.customProgramCacheKey = () => 'folkD' + +!!rider; return m; }
// ---- one draw: a figure in many places
class Gang {
  constructor(geo, mat, max, scene, cast, rider) { this.max = max; this.n = 0; this.a = new Float32Array(max * F); const b = this.b = new THREE.InstancedInterleavedBuffer(this.a, F, 1); b.setUsage(THREE.DynamicDrawUsage); AT.forEach((k, i) => geo.setAttribute(k, new THREE.InterleavedBufferAttribute(b, 4, i * 4))); const m = this.m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.castShadow = !!cast; m.receiveShadow = true; m.visible = false; m.userData.noBake = true; if (cast) m.customDepthMaterial = shade(rider); scene.add(m); this.tris = geo.index.count / 3; }
  begin() { this.n = 0; } put(v, only, door = 0) { if (this.n >= this.max) return false; const o = this.n * F; this.a.set(v, o); if (only) this.a[o + 47] = 99; if (door) this.a[o + 45] += door; this.n++; return true; } // only: seen by the sun, not by you. door: which of 16 screen levels show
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
const pack = c => { const q = v => clamp(Math.round(Math.sqrt(clamp(v)) * 255), 0, 255); return q(c[0]) * 65536 + q(c[1]) * 256 + q(c[2]); }, hex = (h, k = .82, g = .16) => { const f = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }, a = [f(h >> 16 & 255), f(h >> 8 & 255), f(h & 255)], m = a[0] * .3 + a[1] * .55 + a[2] * .15; return pack(a.map(v => max(mixf(v, m, g) * k, .021))); }; // g: washed and worn, a little greyer than on the hanger
const SKIN = [0xe8b795, 0xe3ab88, 0xefc3a4, 0xdca27d, 0xd6a07c, 0xf0c8ad, 0xe5b08c, 0xc08a63, 0x9a6a48, 0x74492f, 0x54341f, 0xcf9a70].map(h => hex(h, .62, .10)), HAIR = [0xc9a26a, 0xb58a52, 0x8a6238, 0x6b4a2c, 0x4a3220, 0x2e2119, 0x1c1715, 0xd9bd8a, 0x8f4a26, 0x9c7a50].map(h => hex(h)), GREY = [0xb9b6b0, 0x8f8c88, 0xd4d1cb].map(h => hex(h)), DARKHAIR = [0x1a1513, 0x2a1d16].map(h => hex(h));
const COATS = [0x16181c, 0x1c2430, 0x232529, 0x192231, 0x2f3236, 0x7d6549, 0x464b39, 0x4b2329, 0x86683a, 0x2e484c, 0xa39a88, 0x67402e, 0x566b7e, 0x762d2b, 0x2a3b32, 0x74777a, 0x332f3a, 0x94847b, 0x1e2125, 0x4a3b30, 0x8c887f, 0x343a42].map(h => hex(h)), LIGHT = [0xb8b4aa, 0x6d8596, 0x98a2a8, 0xa07a74, 0xae9c68, 0x5a766f, 0xc2beb4, 0x2f4358, 0x26272a, 0x77463f, 0x6d7759, 0x42444a, 0xcfccc5, 0x1c1e22].map(h => hex(h)), PANTS = [0x23272f, 0x2c3a52, 0x3c4d69, 0x1c1d20, 0x4a4b4e, 0x6b5a45, 0x2a3346, 0x55677f, 0x3b3a33, 0x8a7a62, 0x18191c].map(h => hex(h)), SHOES = [0x1b1a19, 0x33261e, 0x51392a, 0xcfccc4, 0x26282c, 0xb0aca3, 0x4c2422, 0x2c3848, 0x18191b, 0x6e6a63].map(h => hex(h)), WOOL = [0x7a2c2a, 0xc4bba6, 0x2f3a48, 0x9c7a3a, 0x465c4e, 0x7a7d80, 0x4b3044, 0x26272a, 0x9c5a38, 0x3b6a75, 0x1d1f22, 0xa9a59c].map(h => hex(h)), BAG = [0x24262a, 0x344252, 0x5a4230, 0x74522f, 0x444f3e, 0x7a332c, 0x8f7f4f, 0x1a1b1e].map(h => hex(h)), RED = hex(0xa81420), BLACK = hex(0x1b1b1e);
const KIDS = [0x93403a, 0xa5823f, 0x2f606f, 0x4f6a46, 0x3b5272, 0x8a566a, 0x23303f, 0x7c7f84].map(h => hex(h, .76));
let sd = 1; const R = () => { sd = Math.imul(sd ^ sd >>> 15, 0x2c1b3c6d) + 0x9E3779B9 | 0; let t = Math.imul(sd ^ sd >>> 13, 0x297a2d39); return ((t ^ t >>> 16) >>> 0) / 4294967296; }, one = a => a[R() * a.length | 0];
// fills v (48 numbers) and tells how this one moves
export function who(seed, v, m = {}, rider = 0) {
  sd = (seed | 0) * 7919 + 13; for (let i = 0; i < 5; i++) R(); const u = R(), kid = !rider && u < .13, teen = !rider && u >= .13 && u < .22, old = u > .85, fem = R() < .5, dk = R(); let h = kid ? 1.10 + R() * .34 : fem ? 1.675 + (R() + R() - 1) * .10 : 1.80 + (R() + R() - 1) * .12; if (old) h *= .965; if (teen) h = h * .94 - .02; let g = kid ? .90 + R() * .08 : .90 + R() * R() * .42 + (old ? .07 : 0); if (teen) g = min(g, 1.02) * .95;
  let mask = 0, face = 0, cl, wide; const on = (...k) => { for (const q of k) mask |= HAS[q]; }, skin = SKIN[dk < .82 ? R() * 7 | 0 : 7 + R() * 5 | 0], cold = JUL || m.cold;
  const hr = R(), h2 = hr * 7.13 % 1, h3 = hr * 13.7 % 1; if (fem) { if (old) on(hr < .45 ? 'short' : hr < .85 ? 'bob' : 'bun'); else if (hr < .24) on('bob'); else if (hr < .60) on('long'); else if (hr < .78 || kid && hr < .9) on('bun', 'pony'); else if (hr < .90 || kid) { on('bun'); face += FACE.braid; } else on('bun'); if (mask & (HAS.bob | HAS.long) && h2 < .5 || kid && h2 < .5) face += FACE.fringe; }
  else { if (kid || h2 > (old ? .10 : .05)) on('short'); if (!kid && !teen) face += h3 < (old ? .36 : .09) ? FACE.bald : h3 < (old ? .62 : .27) ? FACE.thin : 0; } let hair = dk >= .82 ? one(DARKHAIR) : old ? one(GREY) : one(HAIR);
  let coat = cold ? (R() < .42 ? COATS[R() * 5 | 0] : one(COATS)) : one(LIGHT), pants = one(PANTS), shoes = one(SHOES), wool = one(WOOL), inner = one(LIGHT), bag = one(BAG); if (kid) face += 32; if (kid) coat = one(KIDS); if (old) face += 64;
  cl = cold ? (kid ? 1 : one([0, 0, 1, 1, 3, 4, 0, 1])) : one([2, 5, 5, 3, 5, 2]); if (cl === 3) inner = R() < .5 ? BLACK : one(COATS);
  if (cold) { const c = R(); if (rider ? c < .3 : c < (kid ? .8 : .42)) { if (m.nisse !== 0 && R() < (kid ? .30 : .16)) { on('nisse'); wool = RED; } else { on('beanie'); if (R() < (kid ? .8 : .35)) on('pom'); } } else if (!fem && R() < .16) on('cap'); if (R() < .55) on('scarf'); if (cl !== 0 && cl !== 4 && !(mask & HAS.scarf) && R() < .8) on('hood'); if ((cl === 0 || cl === 4) && R() < .75 || R() < .12) on('tail'); if (R() < .5 || kid) face += 16; } else { if (R() < .10) on('cap'); }
  if (!rider && fem && !(mask & HAS.tail) && R() < (cold ? .16 : .38)) on('skirt'); if (mask & HAS.skirt) { inner = cold ? BLACK : skin; if (cl === 3 || cl === 2) cl = 4; }
  if (fem && cold && R() < .5 || kid && cold) on('boots'); if (rider && mask & HAS.tail) mask ^= HAS.tail;
  const b = R(); if (b < (kid ? .35 : .22)) on('pack'); else if (b < .42 && !kid) on('tote'); if (mask & HAS.pack) mask &= ~HAS.hood;
  if (!fem && !kid && R() < .34) face += 1; if (R() < (old ? .55 : .20)) face += 2; if (fem && !kid) face += 4; if (R() < .6) face += 8; wide = R() < .3 ? .22 : R() < .4 ? -.10 : .04;
  m.kid = kid; m.teen = teen; m.old = old; m.fem = fem; m.h = h; m.g = g; m.pram = m.dog = m.child = false; m.carry = 0; if (!rider && !kid) { const e = R(); if (e < .075 && !old) m.pram = true; else if (e < .155) m.dog = true; else if (e < .25) { m.carry = 1; } else if (e < .33 && !(mask & HAS.phone)) m.carry = 2; } if (m.carry === 1) on('shop'); if (m.carry === 2) on('cup'); if (m.pram || m.dog) mask &= ~HAS.tote;
  m.idle = R() < (cold ? .42 : .22) ? 1 : R() < .22 ? 2 : 0; if (mask & (HAS.shop | HAS.cup) || m.dog) m.idle = 0; m.pace = (old ? .86 : 1) * (.96 + R() * .08) * (m.pram ? .93 : teen ? 1.04 : 1); m.arms = .8 + R() * .5; m.ph = R(); m.ear = R() < .32; m.side = R() < .5 ? -1 : 1; m.skip = kid && m.ph > .5; m.chat = m.ph * 29 % 1 < .34; m.peek = m.ph * 43 % 1 < .3; m.petC = one([hex(0x2a211b), hex(0xb98a55), hex(0xd8cfc0), hex(0x6b4a2e), hex(0x1b1a1a)]); m.pramC = one([hex(0x23262b), hex(0x33475c), hex(0x5a5f55), hex(0x7a3a35)]);
  v[4] = h / 1.76; v[5] = g; v[6] = fem ? (kid ? .2 : 1) : 0; v[7] = m.mask = mask; v[32] = skin; v[33] = hair; v[34] = coat; v[35] = pants; v[36] = shoes; v[37] = wool; v[38] = bag; v[39] = inner; v[40] = v[41] = v[42] = v[43] = 0; { const cu = dk >= .82 && !fem || R() < .12; if (cu && !(mask & (HAS.beanie | HAS.nisse | HAS.cap))) face += 128; } if (!(mask & (HAS.tail | HAS.skirt)) && !rider && R() < .85) { mask |= HAS.tail; face += 256; v[7] = m.mask = mask; }
  if (cl !== 5 && cl !== 2 && !(mask & HAS.hood)) face += FACE.collar; v[44] = cl; v[45] = face; v[46] = R(); v[47] = wide; return m;
}
// you, on foot: always the same clothes, and nobody else in town wears a jacket with those shoulders
const MINE = { skin: SKIN[0], hair: hex(0x3a281a), coat: hex(0x15191d), top: hex(0x18776a, .80, 0), pants: hex(0x2b3442), shoes: hex(0xeceae4) };
function mine(v, m) { m.kid = m.teen = m.old = m.fem = m.pram = m.dog = m.child = m.skip = m.chat = m.peek = m.ear = false; m.carry = m.idle = 0; m.pace = m.arms = m.g = 1; m.h = 1.80; m.ph = .37; m.side = 1; v[4] = 1.80 / 1.76; v[5] = 1.0; v[6] = 0; v[7] = m.mask = HAS.short | HAS.tail | HAS.hood; v[32] = MINE.skin; v[33] = MINE.hair; v[34] = MINE.coat; v[35] = MINE.pants; v[36] = MINE.shoes; v[37] = v[38] = MINE.coat; v[39] = MINE.top; v[44] = 3; v[45] = 8 + FACE.collar + FACE.hem; v[46] = .3105; v[47] = .04; }
const door = (lo, hi) => 32768 * (lo + 17 * (16 - hi)), IN = .6, OUT = .4, GH = 16;
// somebody who has just left stays as they were for a moment and thins out
class Ghosts { constructor(n = GH) { this.n = n; this.v = new Float32Array(n * F); this.V = Array.from({ length: n }, (_, i) => this.v.subarray(i * F, i * F + F)); this.t = new Float32Array(n).fill(-1); this.al = new Float32Array(n); this.d = new Float32Array(n); this.live = 0; }
  add(v, al, d) { if (al < .07 || d > 28900) return; for (let i = 0; i < this.n; i++) if (this.t[i] < 0) { this.V[i].set(v); this.t[i] = 0; this.al[i] = al; this.d[i] = d; this.live++; return; } }
  step(dt, i) { if (this.t[i] < 0) return 0; this.t[i] += dt; const a = this.al[i] * (1 - this.t[i] / OUT); if (a <= 0) { this.t[i] = -1; this.live--; return 0; } return Math.floor(a * 16); } }
const near2 = (x, z, cams) => { let d = 1e9; for (let i = 0; i < cams.length; i++) { const e = egg(x - cams[i].x, z - cams[i].z, cams[i]); if (e < d) d = e; } return d; };
const shapes = {}, build = lean => shapes[+lean] ??= [0, 1, 2].map(d => person(d, new Clay(lean ? ['glass', 'braid'] : []), { th: lean ? 18 : 28, lean })); // the lightest tier gets fewer columns of hair, so it sends no more than before
// ---- everybody on foot in free roam ----
export class Folk {
  constructor(scene, q, max = 90) {
    const low = !!q.taps, G = build(!!(q.taps && q.taps < 5)); this.max = max; this.rn = q.nearR ? (q.taps < 5 ? 9 : 11) : 14; this.nn = q.nearR ? (q.taps < 5 ? 4 : 8) : 10; this.rm = q.cube === 0 ? 20 : q.taps ? 38 : 45; this.D = new Float32Array(max);
    this.g = [new Gang(G[0].geometry(), cloth(1, 0, low), this.nn + 6, scene, 0), new Gang(G[1].geometry(), cloth(0, 0, low), max, scene, 1), new Gang(G[2].geometry(), cloth(0, 0, low), max, scene, 0)]; // you: the same cloth and the same program, a figure of its own with only what you wear, cut finer
    this.hero = new Gang(person(0, new Clay(['bob', 'long', 'bun', 'pony', 'braid', 'curl', 'beanie', 'pom', 'nisse', 'cap', 'scarf', 'skirt', 'pack', 'tote', 'shop', 'cup', 'boots', 'beard', 'glass', 'fringe']), { th: 40, hero: 1 }).geometry(), this.g[0].m.material, 4, scene, 0); this.pets = friends(scene, low, 24); this.ct = new Patch(max + 40, scene);
    this.v = new Float32Array(max * F); this.V = Array.from({ length: max }, (_, i) => this.v.subarray(i * F, i * F + F)); this.J = Array.from({ length: max }, (_, i) => this.v.subarray(i * F + 8, i * F + 8 + N)); this.from = Array.from({ length: max }, () => new Float32Array(N)); this.dr = Array.from({ length: 8 }, () => ({ t: -1, b: 0, v: new Float32Array(F), x: 0, y: 0, z: 0, g: 0, vx: 0, vy: 0, vz: 0, s: 0 })); this.dp = { x: 0, y: 0, z: 0, a: 0, pm: 0 }; this.dw = { V: 0, ph: 0, side: 1, u: 0, C: 13, dog: true, pram: false }; this.w = Array.from({ length: max }, () => ({ seed: null, lost: 0, dt: 0, pose: '', since: 0, u: 0, x: 0, z: 0, V: 0, look: 0, blend: 1, age: 0, al: 0, d: 1e9 })); this.gh = new Ghosts();
    this.m = [...this.g.map(g => g.m), this.hero.m, ...this.pets.ms, this.ct.m]; }
  // what somebody carried flies out of their hands: a shopping bag, a shoulder bag, a cup. The same figure, with everything but that one thing left out
  spill(o, w, v) {
    w.dt = .01; for (const b of [HAS.shop, HAS.tote, HAS.cup]) { if (!(w.mask & b) || w.lost & b) continue; w.lost |= b; let q = this.dr[0]; for (const e of this.dr) if (e.t < 0) { q = e; break; } else if (e.t > q.t) q = e; q.v.set(v); q.v.fill(0, 8, 32); q.t = 0; q.b = b; const s = (w.ph * 31 % 1 - .5) * 3; q.x = o.x; q.y = o.y + .1; q.z = o.z; q.g = o.y; q.vx = o.vx * .75 - cos(o.a) * s; q.vz = o.vz * .75 - sin(o.a) * s; q.vy = 2.4 + w.ph; q.s = 3 + 5 * w.ph; q.v[45] = 0; }
  }
  // where each thing sits on the figure: the height of its foot, its middle
  lying(dt, cams) { for (const q of this.dr) { if (q.t < 0) continue; q.t += dt; const c = q.b === HAS.cup, lo = c ? .785 : q.b === HAS.shop ? .34 : .80, v = q.v; q.vy -= 9.8 * dt; q.y += q.vy * dt; const f = q.y <= q.g; if (f) { q.y = q.g; q.vy = q.vy < -2 ? q.vy * -.3 : 0; const l = hypot(q.vx, q.vz), m = l > 0 ? max(0, l - 8 * dt) / l : 0; q.vx *= m; q.vz *= m; } else v[3] += q.s * dt; q.x += q.vx * dt; q.z += q.vz * dt; const d = near2(q.x, q.z, cams); if (q.t > 24 || d > 6400) { q.t = -1; continue; } const k = v[4], ox = q.b === HAS.cup ? .19 : q.b === HAS.shop ? -.21 : .22; v[0] = q.x - cos(v[3]) * ox * k; v[1] = q.y - lo * k; v[2] = q.z - sin(v[3]) * ox * k; v[7] = q.b; v[40] = v[41] = v[43] = 0; v[42] = -q.b; this.g[1].put(v, 0, door(0, 16 - Math.round(clamp((q.t - 23) / 1) * 15))); } }
  // the dog takes fright, runs a few metres off with its lead trailing, and comes back when its owner sits up
  astray(o, w, k, al, d, dt, dn) { w.dt = dn && o.kph < 3 ? min(1, w.dt + dt * .9) : w.dt - dt * .55; if (w.dt <= 0) { w.dt = 0; return; } const e = sm(0, 1, w.dt), P = this.dp, W = this.dw, t = U.uTime.value, a0 = w.ph * TAU, X = o.x + (sin(a0) * 4.2 + sin(t * .8 + a0) * 1.0) * e + cos(o.a) * w.side * .4, Z = o.z - (cos(a0) * 4.2 + cos(t * .8 + a0) * 1.0) * e + sin(o.a) * w.side * .4; if (w.dog2 !== o.seed) { w.dog2 = o.seed; w.dx = X; w.dz = Z; } const vx = X - w.dx, vz = Z - w.dz, l = hypot(vx, vz); w.dx = X; w.dz = Z; W.V = dt > 0 ? min(4, l / dt) : 0; if (l > .004) P.a = atan2(vx, -vz); else P.a = o.a; P.x = X; P.z = Z; P.y = o.y; W.ph = w.ph; W.side = w.side; W.u = w.du = ((w.du || 0) + l / 1.3) % 1; this.pets.put(P, W, .1, this.ct, al, d); }
  // the finest figure is for the nearest few only: how far out does it reach just now?
  close(list, n, cams) { const D = this.D, R2 = this.rn ** 2; let c = 0; for (let i = 0; i < n; i++) { const o = list[i]; D[i] = o.on && !o.me ? near2(o.x, o.z, cams) : 1e9; if (D[i] < R2) c++; } if (c <= this.nn) return R2; let lo = 0, hi = R2; for (let k = 0; k < 18; k++) { const m = (lo + hi) / 2; c = 0; for (let i = 0; i < n; i++) if (D[i] <= m) c++; if (c > this.nn) hi = m; else lo = m; } return lo; }
  // a foot that stands stays where it stands, however the body turns, starts or stops; in its next step it finds its place under the body again. L: for each foot off x, z, where x, z, stands, and how far off it was when it left the ground
  rooted(o, w, p, k, dt, anew) { const L = w.L, S = sin(o.a), C = cos(o.a); for (let i = 0; i < 2; i++) { const q = i * 7, st = plant[i * 3] > 0, F = (plant[i * 3 + 1] + .09) * k, X = plant[i * 3 + 2] * k, x = o.x + S * F + C * X, z = o.z - C * F + S * X; if (anew) { L[q] = L[q + 1] = 0; L[q + 2] = x; L[q + 3] = z; L[q + 4] = st ? 1 : 0; L[q + 5] = L[q + 6] = 0; continue; } let up = 0;
      if (st) { if (!L[q + 4]) { L[q + 4] = 1; L[q + 2] = x + L[q]; L[q + 3] = z + L[q + 1]; } L[q] = L[q + 2] - x; L[q + 1] = L[q + 3] - z; const m = hypot(L[q], L[q + 1]), M = .42 * k; if (m > M) { L[q] *= M / m; L[q + 1] *= M / m; L[q + 2] = x + L[q]; L[q + 3] = z + L[q + 1]; } }
      else { const a = -plant[i * 3]; if (L[q + 4]) { L[q + 4] = 0; const g = 1 - sm(0, .85, a); L[q + 5] = L[q] / max(g, .2); L[q + 6] = L[q + 1] / max(g, .2); } const g = 1 - sm(0, .85, a); L[q] = L[q + 5] * g; L[q + 1] = L[q + 6] * g; up = min(.07, .4 * hypot(L[q + 5], L[q + 6])) * sin(PI * a); } if (abs(L[q]) + abs(L[q + 1]) > .001) shift(p, i, (L[q] * S - L[q + 1] * C) / k, (L[q] * C + L[q + 1] * S) / k, up); } }
  draw(list, cams, dt) {
    const g = this.g, n = min(list.length, this.max); for (const q of g) q.begin(); this.hero.begin(); this.pets.begin(); this.ct.begin(); const rn = this.close(list, n, cams), rm = this.rm ** 2;
    for (let i = 0; i < n; i++) { const o = list[i], w = this.w[i], v = this.V[i], p = this.J[i]; if (!o.on) { if (w.seed !== null) { this.gh.add(v, this.nofade || o.me ? 0 : w.al, w.d); w.seed = null; } continue; } let fresh = false;
      if (w.seed !== o.seed) { if (w.seed !== null) this.gh.add(v, this.nofade ? 0 : w.al, w.d); w.age = 0; who(o.seed, v, w); if (o.me) { mine(v, w); w.age = 9; } w.seed = o.seed; w.lost = 0; w.pose = o.pose; w.pz = ''; w.since = 9; w.blend = 1; w.u = w.ph; w.x = o.x; w.z = o.z; w.V = o.v; w.look = 0; fresh = true; }
      // how far they really went since the last picture drives the stride
      const dx = o.x - w.x, dz = o.z - w.z, k = v[4], fwd = dx * sin(o.a) - dz * cos(o.a), st = hypot(dx, dz); w.x = o.x; w.z = o.z; const far = st > 2, sp = o.pose === 'sit' || o.pose === 'dodge' ? 0 : o.v; { const da = o.a - (w.a ?? o.a), tr = dt > 0 && !fresh ? clamp(atan2(sin(da), cos(da)) / dt, -6, 6) : 0; w.a = o.a; w.tr = fresh ? 0 : w.tr + (tr - w.tr) * min(1, dt * 10); } // how fast they turn: whoever turns on the spot steps round
      w.V += (sp / k - w.V) * (fresh ? 1 : min(1, dt * (o.me ? 16 : 7))); const on = w.V > .07 || abs(w.tr) > .55 && sp === 0 && o.pose !== 'sit' && o.pose !== 'rise' && o.pose !== 'down'; const L = w.L ??= new Float32Array(14), of = far || fresh ? 0 : max(hypot(L[0], L[1]), hypot(L[7], L[8])); // while a foot is still off its place they go on stepping
      w.go = fresh ? +on : clamp(w.go + (on || of > .06 && sp === 0 ? dt : -dt) * 4.5); if (on && w.go <= dt * 5) w.u = .60; w.beat = BEAT + min(1.3, abs(w.tr) * .28 + of * 2.2); w.C = cycle(max(w.V, .03), w.pace, w.beat); if (!far) w.roll = (w.roll || 0) + fwd; if (!far && w.go > 0 && o.pose !== 'sit' && o.pose !== 'dodge') w.u = (w.u + max(w.beat * dt * min(1, w.go * 4), fwd / k / w.C)) % 1;
      const d = o.me ? 4 : this.D[i]; w.d = d; if (d > 28900) { w.al = 0; continue; } w.age += dt; const al = w.al = this.force || this.nofade ? 1 : min(1, w.age / IN, (28900 - d) / 5000), S = al >= 1 ? 16 : floor(al * 16);
      if (o.pose !== w.pose) { if (!(w.pose === 'walk' && o.pose === 'run' || w.pose === 'run' && o.pose === 'walk')) { this.from[i].set(p); w.blend = 0; } w.pose = o.pose; w.since = 0; } const t = o.t ?? U.uTime.value, pz = o.pose === 'stand' && w.peek && !w.idle && !w.dog && !w.pram && !(w.mask & (HAS.shop | HAS.cup)) && sin(t * .17 + w.ph * 40) > .74 ? 'phone' : o.pose;
      if (pz !== w.pz) { if (w.pz && w.blend >= 1) { this.from[i].set(p); w.blend = 0; } w.pz = pz; } w.since += dt; w.limp = o.limp || 0; w.rise = o.k; if (o.pose === 'rise') w.side = o.side || 1; const dn = pz === 'down'; if (dn && w.since <= dt) this.spill(o, w, v); let lift = 0; if (dn) { down(p, o, t, w); lift = o.h - .93; } else lift = act(p, pz, t, w.since, w.V, w.u, w); if (!dn && w.go > 0) { p[21] += clamp(w.tr * w.V * .045, -.16, .16); p[22] += clamp(w.tr * .10, -.35, .35); p[20] += clamp(w.tr * .05, -.15, .15); } // into the bend, the eyes first
      if (w.blend < 1) { w.blend = min(1, w.blend + dt / (o.pose === 'dodge' || dn ? .10 : o.pose === 'rise' ? .16 : .32)); const e = sm(0, 1, w.blend), a = this.from[i]; for (let j = 0; j < N; j++) p[j] = a[j] + (p[j] - a[j]) * e; }
      if (d < 700 && (pz === 'stand' || pz === 'walk' || pz === 'run' || pz === 'talk' || pz === 'phone' || pz === 'wave' || pz === 'photo' || pz === 'point')) this.rooted(o, w, p, k, dt, far || fresh || dt <= 0); else w.L.fill(0);
      // the head follows what they look at, the chest a little too
      const lk = clamp(o.look || 0, -1.35, 1.35); w.look += (lk - w.look) * (fresh ? 1 : min(1, dt * 6)); if (abs(w.look) > .01) { const f = o.pose === 'photo' || pz === 'phone' && !w.ear ? .3 : 1; p[22] = p[22] * (1 - min(1, abs(w.look) * 3)) + w.look * .72 * f; p[20] += w.look * .26 * f; }
      v[0] = o.x; v[1] = o.y + lift * k; v[2] = o.z; v[3] = o.a; v[40] = dn ? o.rot : 0; v[41] = dn ? o.lr * Math.min(1, abs(sin(o.rot))) : 0; v[42] = 0; v[43] = dn ? -1 : 0; let mk = w.mask & ~w.lost; if (pz === 'phone' || o.pose === 'photo') mk = mk & ~(HAS.cup | (o.pose === 'photo' ? HAS.shop : 0)) | HAS.phone; else if (o.pose === 'wave' || o.pose === 'run') mk &= ~HAS.cup; if (w.idle === 1 && w.V < .1 && w.blend >= 1 && (o.pose === 'stand' || o.pose === 'walk')) mk |= HAS.tuck; v[7] = mk;
      { const wn = d <= rn * (w.n > .5 ? 1 : .86), wm = d < rm * (w.f > .5 ? 1 : .86), set = fresh || S <= 0; w.n = set ? +wn : clamp(w.n + (wn ? dt : -dt) * 4); w.f = set ? +wm : clamp(w.f + (wm ? dt : -dt) * 4); }
      if (o.me) { this.hero.put(v); g[1].put(v, 1); }
      else if (this.force) { if (!o.lod && g[0].put(v)) g[1].put(v, 1); else g[o.lod === 1 ? 1 : 2].put(v); }
      else if (S > 0) { // between two figures both are drawn, each through its share of the screen door
        let a = Math.round(w.n * 16); if (a > 0 && g[0].n >= g[0].max) a = 0;
        if (a >= 16) { g[0].put(v, 0, door(0, S)); g[1].put(v, 1); } else if (a > 0) { const h = Math.round(a * al); g[0].put(v, 0, door(0, h)); g[1].put(v, 0, door(a, a + Math.round((16 - a) * al))); }
        else { const b = Math.round(w.f * 16); if (b >= 16) g[1].put(v, 0, door(0, S)); else if (b > 0) { g[1].put(v, 0, door(0, Math.round(b * al))); g[2].put(v, 0, door(b, b + Math.round((16 - b) * al))); } else g[2].put(v, 0, door(0, S)); } }
      if (dn && d < 3600) { const e = abs(sin(o.rot)), q = max(0, 1 - (o.h - .15) * .8); this.ct.put(o.x, o.y, o.z, o.a, .27 * k, (.27 + .55 * e) * k, .55 * q * al, 0); } else if (d < 3600) { const s = o.pose === 'sit' ? .30 : .27, e = max(0, 1 - lift * 2.2); this.ct.put(o.x, o.y, o.z, o.a, s * k + .07, (s + (w.V > .3 ? .10 : 0)) * k + .07, .62 * e * al, 0); }
      if (d < 4900 && (w.pram || w.dog) && o.pose !== 'sit' && (o.pose !== 'dodge' || w.pram)) { if (w.dog && (dn || w.dt > 0)) this.astray(o, w, k, al, d, dt, dn); else this.pets.put(o, w, k, this.ct, al, d); }
    } this.lying(dt, cams); const G = this.gh; if (G.live) for (let i = 0; i < G.n; i++) { const S = G.step(dt, i); if (S > 0) g[G.d[i] < rm ? 1 : 2].put(G.V[i], 0, door(0, S)); }
    for (const q of g) q.end(); this.hero.end(); this.pets.end(); this.ct.end(); }
}
// ---- the crowd at a race: they stay where they are, so everything is worked out once and the shader makes them jump and shout ----
export function spectators(scene, q, max = 260) {
  const low = !!q.taps, g = [new Gang(person(1, new Clay(['boots', 'tote', 'shop', 'cup', 'cap', 'skirt', 'pack', 'bun', 'bob', 'hood', 'pom'])).geometry(), cloth(0, 0, low), max >> 1, scene, 1), new Gang(person(2, new Clay(['long', 'skirt'])).geometry(), cloth(0, 0, low), max, scene, 0)], r = (q.taps ? 9 : 11) ** 2, w = {};
  // f: { x, z, v: 0 stands, 1 left arm up, 2 right arm up, 3 both }, y the ground, a where they look
  const make = (f, y, a, seed) => { const v = f.p = new Float32Array(F), p = v.subarray(8, 8 + N); who(seed, v, w); w.idle = f.v ? 0 : seed % 5 < 2 ? 1 : seed % 5 === 2 ? 2 : 0; stand(p, w.ph * 97, w); let k = w.mask & ~(HAS.shop | HAS.cup); if (f.v & 1) put4(p, 8, seed % 3 ? A.up : A.punch); if (f.v & 2) put4(p, 12, seed % 4 ? A.up : A.punch); if (!f.v && seed % 5 === 4) { put4(p, 8, A.photo[0]); put4(p, 12, A.photo[1]); k |= HAS.phone; } if (k & (HAS.bun | HAS.bob | HAS.long)) k |= HAS.short; if (w.idle === 1) k |= HAS.tuck; p[22] = sin(seed * 7.7) * .35; p[23] = -.02; v[0] = f.x; v[1] = y; v[2] = f.z; v[3] = a; v[7] = k; v[40] = w.ph * 40; v[41] = 5.2 + w.ph * 4; v[42] = f.v ? .20 : 0; v[43] = f.v === 3 || f.v && w.ph > .45 ? .15 * v[4] : 0; return f; };
  return { m: g.map(o => o.m), g, make, begin() { g[0].begin(); g[1].begin(); }, put(f, d) { return d < r && g[0].put(f.p) || g[1].put(f.p); }, end() { g[0].end(); g[1].end(); } };
}
// ---- cyclists ----
export class Riders {
  constructor(scene, q, max = 14) { const low = !!q.taps, lo = q.taps < 5, no = ['tail', 'skirt', 'tote', 'shop', 'cup', 'phone', 'boots'], G = [0, 1].map(d => bike(d, person(d || lo ? 1 : 0, new Clay(no)))); this.max = max; this.nn = lo ? 2 : 3; this.D = new Float32Array(max); this.g = [new Gang(G[0].geometry(), cloth(1, 1, low), this.nn + 2, scene, 0, 1), new Gang(G[1].geometry(), cloth(0, 1, low), max, scene, 1, 1)]; this.rn = q.cube === 0 ? 9 : 13; this.ct = new Patch(max * 4, scene); this.v = Array.from({ length: max }, () => new Float32Array(F)); this.J = this.v.map(v => v.subarray(8, 8 + N)); this.w = this.v.map(() => ({ seed: null, age: 0, al: 0, d: 1e9 })); this.gh = new Ghosts(6); this.m = [...this.g.map(g => g.m), this.ct.m]; }
  draw(list, cams, dt) { const [a, b] = this.g; a.begin(); b.begin(); this.ct.begin(); const n = min(list.length, this.max), D = this.D; let R2 = this.rn ** 2, c = 0;
    // the fine bicycle is for the nearest few: how far out does it reach just now?
    for (let i = 0; i < n; i++) { D[i] = list[i].on ? near2(list[i].x, list[i].z, cams) : 1e9; if (D[i] < R2) c++; } if (c > this.nn) { let last = -1; for (let k = 0; k <= this.nn; k++) { let m = 1e9; for (let i = 0; i < n; i++) if (D[i] > last && D[i] < m) m = D[i]; last = m; } R2 = last; }
    for (let i = 0; i < n; i++) { const o = list[i], w = this.w[i], v = this.v[i], p = this.J[i]; if (!o.on) { if (w.seed !== null) { this.gh.add(v, this.nofade ? 0 : w.al, w.d); w.seed = null; } continue; } if (w.seed !== o.seed) { if (w.seed !== null) this.gh.add(v, this.nofade ? 0 : w.al, w.d); w.age = 0; who(o.seed, v, w, 1); w.seed = o.seed; w.crank = w.ph * TAU; w.go = 1; w.st = 0; w.a = o.a; sd = o.seed * 31 + 7; for (let i = 0; i < 5; i++) R(); let k = w.mask & ~(HAS.skirt | HAS.tote | HAS.tail | HAS.shop | HAS.cup | HAS.phone | HAS.boots); w.cargo = R() < .16; w.race = !w.cargo && !w.old && R() < .15; if (R() < .42 || w.race) { k |= HAS.helmet; k &= ~(HAS.beanie | HAS.pom | HAS.nisse | HAS.cap | HAS.bun | HAS.pony); if (!(k & (HAS.short | HAS.bob | HAS.long))) k |= HAS.short; if (v[45] & 128) v[45] -= 128; } k |= w.cargo ? HAS.cargo | (R() < .6 ? KIT.kid : KIT.goods) : HAS.plain | (w.race ? KIT.race : KIT.city | (R() < .5 ? HAS.basket : 0) | (R() < .16 && !(k & HAS.pack) ? KIT.seat : 0)); v[7] = w.mask = k; v[4] = clamp(v[4], .90, 1.07); v[38] = one([hex(0x1c1f22), hex(0x2f4a3a), hex(0x7a1f22), hex(0xb9b4a6), hex(0x2f5f7a), hex(0xc09a3a), hex(0x4a4d52)]); const s = v[4], hy = (.22 + .80 * s) / s, lean = w.lean = w.race ? .72 : w.cargo ? .42 : .10 + R() * .10; w.up = hy - J.hy; // hands on the grips
          w.arm = [-1, 1].map(e => { const X = e * (w.race ? .205 : w.cargo ? .25 : .285) / s, Y = ((w.race ? 1.005 : w.cargo ? .98 : 1.06) / s) - w.up, Z = ((w.race ? -.535 : w.cargo ? -.58 : -.205) - .27) / s, yy = Y - 1, c = cos(lean), q = sin(lean); return reach(e, [X, 1 + yy * c - Z * q, yy * q + Z * c], [.75, .16, .10, .55], .0005, v[6], v[5]); }); }
      const d = this.D[i]; w.d = d; if (d > 28900) { w.al = 0; continue; } w.age += dt; const al = w.al = this.nofade ? 1 : min(1, w.age / IN, (28900 - d) / 5000), S = al >= 1 ? 16 : floor(al * 16); let da = o.a - w.a; da -= TAU * floor(da / TAU + .5); w.a = o.a; const steer = dt > 0 ? clamp(da / dt * 1.1 / max(o.v, 1.5), -.5, .5) : 0; w.st += (steer - w.st) * min(1, dt * 8);
      // they pedal, and now and then let it roll
      const t = U.uTime.value, roll = sin(t * .5 + w.ph * 40) > .72 || o.v < .4; w.go += ((roll ? 0 : 1) - w.go) * min(1, dt * 3); w.crank = (w.crank + o.v * dt / 1.0 * w.go * .92) % TAU; const s = v[4], up = w.up, hip = J.hy + up;
      for (let k = 0; k < 2; k++) { const e = k ? 1 : -1, c = w.crank, py = .285 - e * .17 * cos(c), pz = .05 + e * .17 * sin(c); leg(p, k * 4, hip, (.27 - pz) / s - .115, (py + .02) / s + .085 + .03, e * .020 / s, -.28 + .16 * sin(c + (k ? 0 : PI))); }
      put4(p, 8, w.arm[0]); put4(p, 12, w.arm[1]); const sw = sin(w.crank); p[16] = up; p[17] = .008 * sw; p[18] = 0; p[19] = w.lean; p[20] = 0; p[21] = .02 * sw; p[22] = .22 * sin(t * .4 + w.ph * 30) + w.st; p[23] = w.lean * (w.race ? .62 : .5); { const b = o.blink && o.v > 1 ? (w.bt = (w.bt || 0) + dt) < 2.6 : (w.bt = 0); w.sg = clamp((w.sg || 0) + (b ? dt : -dt) * 3); if (b) w.sd = o.blink > 0 ? 12 : 8; if (w.sg > 0) mix4(p, w.sd, A.signal, sm(0, 1, w.sg)); } /* an arm out before a turn, for as long as it takes to be seen */ { w.ft = clamp((w.ft || 0) + (o.v < .3 ? dt : -dt) * 3.5); if (w.ft > 0) { const e = sm(0, 1, w.ft), a = [p[0], p[1], p[2], p[3]], d = .115 * e; p[16] = up - d; p[8] += .20 * e; p[12] += .20 * e; leg(p, 4, hip - d, (.27 - .05 - .17 * sin(w.crank)) / s - .115, (.285 - .17 * cos(w.crank) + .02) / s + .115, .020 / s, -.28); leg(p, 0, hip - d, .06, .135 / s, -.17, -.42); for (let i = 0; i < 4; i++) p[i] = a[i] + (p[i] - a[i]) * e; } } /* a stop: off the saddle a little, the left toe on the street, the bicycle against that leg */
      v[0] = o.x; v[1] = o.y; v[2] = o.z; v[3] = o.a; v[40] = o.spin ?? 0; v[41] = w.crank; v[42] = (o.lean || 0) + .10 * sm(0, 1, w.ft); v[43] = w.st; { const wn = d < R2 * (w.n > .5 ? 1 : .8); w.n = w.age <= dt || S <= 0 ? +wn : clamp(w.n + (wn ? dt : -dt) * 4); } if (S > 0) { const n = Math.round(w.n * 16); if (n >= 16 && a.put(v, 0, door(0, S))) b.put(v, 1); else if (n > 0 && a.put(v, 0, door(0, Math.round(n * al)))) b.put(v, 0, door(n, n + Math.round((16 - n) * al))); else b.put(v, 0, door(0, S)); }
      const S1 = sin(o.a), C1 = cos(o.a); if (d < 3600) this.ct.put(o.x + S1 * .05, o.y, o.z - C1 * .05, o.a, w.cargo ? .5 : .26, w.cargo ? 1.35 : 1.0, .60 * al, 0); if (U.uNight.value > .1 && !w.race) { const f = w.cargo ? 1.48 : .555, y = w.cargo ? .62 : .80; this.ct.put(o.x + S1 * f, o.y + y, o.z - C1 * f, 0, 0, 0, 1, 1); this.ct.put(o.x - S1 * .80, o.y + .72, o.z + C1 * .80, 0, 0, 0, .9, 2); }
    } const G = this.gh; if (G.live) for (let i = 0; i < G.n; i++) { const S = G.step(dt, i); if (S > 0) b.put(G.V[i], 0, door(0, S)); }
    a.end(); b.end(); this.ct.end(); }
}
