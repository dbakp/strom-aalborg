# What stands on the open ground away from the races: bays, trees, hedges, fences, and the paint on the side streets. Writes assets/yards.json
import json,math,numpy as np,cv2
from shapely.geometry import Polygon
RAW='data/raw.json';D=json.load(open(RAW));W=json.load(open('data/world.json'));S=json.load(open('assets/streets.json'));T=json.load(open('data/things.json'));TR=json.load(open('data/tracks.json'))['tracks']
X0,Z0,SZ,M=-1650.,-1122.,3072.,2048;PX=SZ/M;pt=lambda p:np.array(p,float).reshape(-1,2)/10*[1,-1]
import os,shutil
import subprocess
B0=os.environ.get('B0','data/ground_b.png') # the picture as data/city.py left it, before any new lawns: that file is not in git, run city.py first
A=cv2.imread('assets/ground_a.png')[:,:,::-1].astype(np.float32)/255;B=cv2.imread(B0)[:,:,::-1].astype(np.float32)/255;sd=(A*2-1)*8;yd=B[:,:,2]
px=lambda p:np.round(np.c_[(p[:,0]-X0)/PX,(p[:,1]-Z0)/PX]*16).astype(np.int32)
def poly(im,p,v=255): cv2.fillPoly(im,[px(p)],v,cv2.LINE_8,4)
def line(im,p,w,v=255):
    for a,b in zip(p,p[1:]): cv2.line(im,tuple(np.round([(a[0]-X0)/PX,(a[1]-Z0)/PX]).astype(int).tolist()),tuple(np.round([(b[0]-X0)/PX,(b[1]-Z0)/PX]).astype(int).tolist()),v,max(1,int(math.ceil(w/PX))))
sl=cv2.imread('assets/solid.png',0);yy,xx=np.mgrid[0:M,0:M].astype(np.float32);wx=X0+(xx+.5)*PX;wz=Z0+(yy+.5)*PX;free=(cv2.remap(sl,(wx+2399)/2,(wz+2047)/2,cv2.INTER_LINEAR).astype(np.float32)-128)/10
N=S['n'];path=lambda e:np.array([N[e[0]],*[e[7][i:i+2] for i in range(0,len(e[7]),2)],N[e[1]]],float)
st=np.zeros((M,M),np.uint8);foot=st.copy();race=st.copy()
for e in S['e']: line(st if e[2]<4 else foot,path(e),e[3]+2.4 if e[2]<4 else e[3]+.8)
for t in TR.values():
    q=np.c_[t['x'],-np.array(t['n'])]
    for i in range(len(q)-1): line(race,q[i:i+2],2*max(t['l'][i],t['r'][i],t['hw'][i])+3)
import sys;sys.path.insert(0,'data');import decks,shapely
for g_ in decks.poly(decks.build(D)['out'].buffer(3)): poly(race,np.array(g_.exterior.coords)*[1,-1]) # nothing stands on or in the raised streets
sq=st.copy()
for p in S['places']: poly(sq,np.array(p[1]).reshape(-1,2))
grass=(sd[:,:,1]>-.3)|(yd>.45)
ok=(free>2.2)&(sd[:,:,0]<-3.4)&(st==0)&(race==0)
import re,random,base64
rnd=random.Random(11);JT=T
for t in json.loads(re.search(r'ALTS\s*=\s*(\{.*\})',open('js/alts.js').read(),re.S).group(1)).values():
    for a in t:
        q=np.c_[a['x'],-np.array(a['n'])]
        for i in range(len(q)-1): line(race,q[i:i+2],2*max(a['l'][i],a['r'][i],a['hw'][i])+3)
at=lambda m,x,z:m[min(M-1,max(0,int((z-Z0)/PX))),min(M-1,max(0,int((x-X0)/PX)))]
ok=(free>1.2)&(sd[:,:,0]<-3.3)&(st==0)&(race==0)
polyof=lambda k,v:[pt(n['p']) for n in D['n'] if n['g'].get(k) in v and 'p' in n and len(n['p'])>7]
ind=np.zeros((M,M),np.uint8);pitch=ind.copy();lots=ind.copy()
for p in polyof('landuse',('industrial','commercial','retail','construction','garages')): poly(ind,p)
for p in polyof('leisure',('pitch','track')): poly(pitch,p)
LOTS=[pt(n['p']) for n in D['n'] if n['g'].get('amenity')=='parking' and n['g'].get('parking') in(None,'surface') and 'p' in n and len(n['p'])>7]
for p in LOTS: poly(lots,p)
bays=[];cars=[];trees=[];walls=[];paint=[];G=np.zeros((M,M),np.uint8) # G: ground that becomes a lawn
near=lambda L,x,z,r:any((a[0]-x)**2+(a[1]-z)**2<r*r for a in L)
class Grid:
    def __init__(s,c=6): s.c=c;s.g={}
    def add(s,x,z): s.g.setdefault((int(x//s.c),int(z//s.c)),[]).append((x,z))
    def hit(s,x,z,r):
        k=int(math.ceil(r/s.c));a,b=int(x//s.c),int(z//s.c)
        return any((q[0]-x)**2+(q[1]-z)**2<r*r for i in range(-k,k+1) for j in range(-k,k+1) for q in s.g.get((a+i,b+j),[]))
gc=Grid();gt=Grid()
for c in T['park']: gc.add(c[0],c[1])
for t in T['trees']: gt.add(t[0],t[1])
taken=np.zeros((M,M),np.uint8)
def rect(x,z,e,f,a,b): return np.array([[x+e[0]*i*a+f[0]*j*b,z+e[1]*i*a+f[1]*j*b] for i,j in((-1,-1),(1,-1),(1,1),(-1,1))])
def fits(m,x,z,e,f,a,b): return at(m,x,z) and all(at(m,*q) for q in rect(x,z,e,f,a,b)) and at(m,x+f[0]*b,z+f[1]*b) and at(m,x-f[0]*b,z-f[1]*b)
def tree(x,z,h,k,r=5):
    if not(at(ok,x,z) and at(free,x,z)>2 and not at(foot,x,z)) or gt.hit(x,z,r) or gc.hit(x,z,2.6): return False
    gt.add(x,z);trees.append([x,z,h,k]);return True
def row(c,e,f,ii,m,fill,treeat=None): # bays side by side; e along the row, f out of the bay
    run=[]
    def flush():
        if len(run)>2:
            a=run[0];bays.append([a[0]-e[0]*1.35,a[1]-e[1]*1.35,math.atan2(e[0],-e[1]),len(run),1 if e[0]*f[1]-e[1]*f[0]>0 else -1])
            for q in run:
                poly(taken,rect(q[0],q[1],e,f,1.3,2.4))
                if rnd.random()<fill and not gc.hit(q[0],q[1],2.0): gc.add(q[0],q[1]);cars.append([round(q[0]+rnd.uniform(-.12,.12),1),round(q[1]+rnd.uniform(-.2,.2),1),round(math.atan2(f[0],-f[1])+(math.pi if rnd.random()<.3 else 0)+rnd.uniform(-.03,.03),2),rnd.randrange(5),rnd.randrange(8)])
        run.clear()
    for i in ii:
        x,z=c[0]+e[0]*i,c[1]+e[1]*i
        if fits(m,x,z,e,f,1.35,2.5) and not at(taken,x,z): run.append((x,z))
        else: flush()
    flush()
def mbr(p):
    r=np.array(Polygon(p).buffer(0).minimum_rotated_rectangle.exterior.coords)[:3];e=r[1]-r[0];f=r[2]-r[1]
    if np.hypot(*e)<np.hypot(*f): e,f=f,e
    return e/np.hypot(*e),f/np.hypot(*f)
# the car parks on the map: lines around the cars that already stand there (data/city.py uses the same grid)
tk=np.vstack([np.c_[t['x'],-np.array(t['n'])] for t in TR.values()]);carok=(free>1.)&(race==0)&(st==0)
for p in LOTS:
    g=Polygon(p).buffer(0)
    if g.area<60: continue
    c=np.array(g.centroid.coords[0]);e,f=mbr(p);m=np.zeros((M,M),np.uint8);poly(m,p);m=(m>0)&carok;far_=np.hypot(*(tk-c).T).min()>330
    for j in np.arange(-42,42,8.2): row(c+f*j,e,f,np.arange(-60,60,2.7),m,.55 if far_ else 0)
# big bare ground
bare=ok&~grass&(foot==0)&(sq==0)&(lots==0);dt=cv2.distanceTransform(bare.astype(np.uint8),cv2.DIST_L2,5)*PX
n,lab=cv2.connectedComponents((dt>6).astype(np.uint8));k9=np.ones((9,9),np.uint8);SE=[(path(e),e) for e in S['e'] if e[2]<4]
ss=np.array([[*(q[i]+q[i+1])/2,*(q[i+1]-q[i])] for q,e in SE for i in range(len(q)-1)]);kinds={}
def lot(m,x,z,fill):
    i=np.argmin(np.hypot(ss[:,0]-x,ss[:,1]-z)-np.minimum(np.hypot(ss[:,2],ss[:,3]),30)*.2);e=ss[i,2:]/np.hypot(*ss[i,2:]);f=np.array([-e[1],e[0]]);c=np.array([x,z]);b0=len(bays)
    for j in range(-9,10):
        v=j*16.6
        for o in(-2.55,2.55): row(c+f*(v+o),e,f*np.sign(o),np.arange(-124,124,2.7),m,.42)
        for i in np.arange(-124,124,2.7*5):
            q=c+f*v+e*(i-1.35)
            if at(taken,*(q+f*2.6)) and at(taken,*(q-f*2.6)): tree(*q,rnd.uniform(5.5,7.5),0 if (j&1) else 1)
    return len(bays)-b0
def scatter(m,step,h,p):
    ys,xs=np.nonzero(m)
    for y,x in {(int(a*PX//step),int(b*PX//step)) for a,b in zip(ys,xs)}:
        if rnd.random()<p:
            X=X0+(x+rnd.random())*step;Z=Z0+(y+rnd.random())*step
            if at(m,X,Z): tree(X,Z,rnd.uniform(*h),rnd.choice([0,0,1,1,2]),4)
def rim(m,kind,h,gap=26,inset=1.6): # a hedge or fence round a piece of ground, with openings
    cs,_=cv2.findContours(m.astype(np.uint8),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)
    for c in cs:
        if len(c)<20: continue
        q=cv2.approxPolyDP(c,1.3,True)[:,0,:].astype(float);q=np.vstack([q,q[:1]]);s=rnd.uniform(4,gap)
        for a,b in zip(q,q[1:]):
            a=np.array([X0,Z0])+(a+.5)*PX;b=np.array([X0,Z0])+(b+.5)*PX;l=np.hypot(*(b-a))
            if l<3.8: s+=l;continue
            d=(b-a)/l;t=1.
            while t<l-1.:
                r=min(gap-s,l-1.-t)
                if s<gap-7 and r>7: r-=0
                if r>=1.9: wall(a+d*t,a+d*(t+r),kind,h)
                t+=max(r,.5);s+=max(r,.5)
                if s>=gap: t+=7.5;s=0
gw=Grid(8)
minl=5.2
def wall(a,b,kind,h):
    l=np.hypot(*(b-a));n=max(1,round(l/2.))
    good=[]
    for i in range(n):
        q=a+(b-a)*(i+.5)/n;good.append(bool(at(okw,*q) and not at(foot,*q) and not at(taken,*q) and not gw.hit(q[0],q[1],1.3)))
    i=0
    while i<n:
        j=i
        while j<n and good[j]: j+=1
        if j-i>=2 and (j-i)*l/n>=minl:
            p,q=a+(b-a)*i/n,a+(b-a)*j/n;walls.append([p[0],p[1],q[0],q[1],kind,h])
            for u in range(i,j): v=a+(b-a)*(u+.5)/n;gw.add(v[0],v[1])
        i=max(j,i+1)
okw=(free>.7)&(sd[:,:,0]<-3.3)&(st==0)&(race==0)
for i in range(1,n):
    m=cv2.dilate((lab==i).astype(np.uint8),k9)&bare.astype(np.uint8);ys,xs=np.nonzero(m);ar=len(ys)*PX*PX
    if ar<260: continue
    k=np.argmax(dt[ys,xs]);x,z=X0+(xs[k]+.5)*PX,Z0+(ys[k]+.5)*PX;I=ind[ys,xs].mean()/255;P=pitch[ys,xs].mean()/255;edge=z>1740 or z<-1000 or x<-1560;cem=-1010<x<-660 and 420<z<790
    if cem: G|=m;kinds['cemetery']=kinds.get('cemetery',0)+1;rim(cv2.erode(m,np.ones((3,3),np.uint8)),0,1.1,17);scatter(m,11,(7,13),.5);continue
    if P>.5: G|=m;continue
    if edge or (ar>13000 and I<.5): G|=m;kinds['meadow']=kinds.get('meadow',0)+1;scatter(m,13,(6,13),.42);continue
    if ar<=9000 and I<.5 and i%3==0: G|=m;kinds['lawn']=kinds.get('lawn',0)+1;rim(cv2.erode(m,np.ones((3,3),np.uint8)),0,1.0);scatter(m,11,(6,10),.6);continue
    # a yard: car parks, lawns and gravel in turn
    B=int(54/PX);bl={}
    for y,x_ in zip(ys,xs): bl.setdefault((y//B,x_//B) if ar>9000 else 0,[]).append((y,x_))
    for u,(kk,L) in enumerate(bl.items()):
        L=np.array(L);mm=np.zeros((M,M),np.uint8);mm[L[:,0],L[:,1]]=1
        if ar>9000: mm=cv2.erode(mm,np.ones((3,3),np.uint8))
        if mm.sum()*PX*PX<240: continue
        c=L[np.argmax(dt[L[:,0],L[:,1]])];t=(u+u//2)%3 if ar>9000 else 0
        if t<2:
            if lot(mm>0,X0+(c[1]+.5)*PX,Z0+(c[0]+.5)*PX,.45)>0: kinds['car park']=kinds.get('car park',0)+1;rim(mm,1 if I>.5 else 0,1.5 if I>.5 else .95,24);continue
        G|=mm;kinds['green yard']=kinds.get('green yard',0)+1;rim(cv2.erode(mm,np.ones((2,2),np.uint8)),0,1.1,30);scatter(mm,9,(6,11),.6)
print(kinds,'bays',len(bays),sum(b[3] for b in bays),'cars',len(cars),'trees',len(trees),'walls',len(walls),round(sum(math.dist(w[:2],w[2:4]) for w in walls)/1000,1),'km')
# hedges and fences that are on the map
for n_ in D['n']:
    b=n_['g'].get('barrier')
    if b in('hedge','fence','wall') and 'p' in n_ and len(n_['p'])>3:
        q=pt(n_['p']);h=float(re.sub('[^0-9.]','',str(n_['g'].get('height','')))or 0)
        for a,c in zip(q,q[1:]):
            if np.hypot(*(c-a))>1.5: wall(a,c,{'hedge':0,'fence':1,'wall':2}[b],min(h,1.9) or {'hedge':1.35,'fence':1.2,'wall':1.}[b])
print('with the map',len(walls),round(sum(math.dist(w[:2],w[2:4]) for w in walls)/1000,1),'km')
# front gardens: every villa its own hedge, fence or low wall, with a way in
for q,e in SE:
    if e[2]!=2: continue
    d=np.diff(q,axis=0);l=np.hypot(d[:,0],d[:,1]);cu=np.r_[0,np.cumsum(l)];L=cu[-1]
    if L<24: continue
    def pos(s,o): i=min(len(l)-1,max(0,np.searchsorted(cu,s)-1));u=d[i]/l[i];p=q[i]+u*(s-cu[i]);return p+np.array([-u[1],u[0]])*o
    for sg in(-1,1):
        s=5.+rnd.random()*4
        while s<L-8:
            w=rnd.uniform(12,21);k=rnd.choices([0,1,2,9],[55,14,13,18])[0];h={0:rnd.uniform(.9,1.7),1:rnd.choice([.95,1.0,1.5]),2:rnd.uniform(.6,.95),9:0}[k];o=(e[3]/2+3.75)*sg;t=min(L-5,s+w-4.4)
            if k<9 and t-s>4 and at(grass,*pos((s+t)/2,o*1.12)) and at(okw,*pos((s+t)/2,o)) and at(free,*pos((s+t)/2,o*1.3))<20:
                u=s
                while u<t-3.: v=min(u+6.5,t);wall(pos(u,o),pos(v,o),k,h);u=v
            s+=w
print('with gardens',len(walls),round(sum(math.dist(w[:2],w[2:4]) for w in walls)/1000,1),'km')
# single trees on the wide lawns
lawn=((grass|(G>0))&ok&(pitch==0)&(foot==0)).astype(np.uint8);scatter((cv2.distanceTransform(lawn,cv2.DIST_L2,5)*PX>5)&(free>6),21,(7,13),.55);print('with the lawns',len(trees))
# the town ends behind a double row of trees
bx=S['box'];okt=ok.copy()
for off_,stp in((3,8.),(13,9.),(26,10.)):
    x0,z0,x1,z1=bx[0]-off_,bx[1]-off_,bx[2]+off_,bx[3]+off_
    for a,b in(((x0,z0),(x1,z0)),((x1,z0),(x1,z1)),((x1,z1),(x0,z1)),((x0,z1),(x0,z0))):
        l=math.dist(a,b)
        for s_ in np.arange(0,l,stp): u=s_/l;tree(a[0]+(b[0]-a[0])*u+rnd.uniform(-2.5,2.5),a[1]+(b[1]-a[1])*u+rnd.uniform(-2.5,2.5),rnd.uniform(8,14),rnd.choice([0,0,1,2]),4.5)
print('with the edge',len(trees))
# ---- paint on the streets
deg={};inc={}
for q,e in SE:
    if e[2]<3:
        for a,s in((e[0],0),(e[1],1)): inc.setdefault(a,[]).append((q if s==0 else q[::-1],e,s))
J=[k for k,v in inc.items() if len(v)>2];JP=np.array([N[k] for k in J]);SG=np.array([s[:2] for s in S['sig']]);old=np.zeros((M,M),np.uint8)
for a in T['dash']: line(old,np.array(a).reshape(2,2),5)
clear=lambda x,z:at(race,x,z)==0
strip=lambda x,z,a,l,w,tp=0:paint.append([x,z,a,l,w,tp]) if clear(x,z) else None
def along(q,s):
    for a,b in zip(q,q[1:]):
        l=np.hypot(*(b-a))
        if s<=l: u=(b-a)/l;return a+u*s,u
        s-=l
    return None,None
for q,e in SE:
    if e[2]>2 or e[3]<(6.3 if e[2]<2 else 6.5) or e[6]: continue
    L=sum(np.hypot(*(b-a)) for a,b in zip(q,q[1:]));s=2.
    while s<L-2:
        p,u=along(q,s+1.5)
        if p is None: break
        if at(old,*p)==0 and np.hypot(*(JP-p).T).min()>e[3]*.5+5: strip(p[0],p[1],math.atan2(u[0],-u[1]),1.5,.065)
        s+=8.6 if e[2]>1 else 7.
nd=len(paint);teeth=stops=0
for k in J:
    v=inc[k];ks=sorted(x[1][2]*20-x[1][3] for x in v)
    for q,e,s in v:
        me=e[2]*20-e[3]
        if e[4] and s==0: continue
        big=[x for x in v if x[1][2]*20-x[1][3]<me-.5]
        if len(big)<2 and not(len(v)==3 and e[2]==2 and False): continue
        W_=max(x[1][3] for x in big)/2+.9;p,u=along(q,W_)
        if p is None: continue
        sgn=len(SG) and np.hypot(*(SG-p).T).min()<24;lat=np.array([u[1],-u[0]]);a0,a1=(-e[3]/2+.3,e[3]/2-.3) if e[4] else(.25,e[3]/2-.3) # u points away from the junction, the side you drive in on
        lat=-lat if False else lat;hd=math.atan2(u[0],-u[1])
        if sgn: c=p+lat*(a0+a1)/2;strip(c[0],c[1],math.atan2(lat[0],-lat[1]),(a1-a0)/2,.2);stops+=1;continue
        for o in np.arange(a0+.25,a1-.1,.72): c=p+lat*o;strip(c[0],c[1],hd,.34,.25,1);teeth+=1
Z=Grid(20);nz=0;walk={}
for e in S['e']:
    if e[2] in(4,5):
        for a in e[:2]: walk[a]=walk.get(a,0)+1
for k,c in walk.items():
    v=inc.get(k,[])
    if len(v)!=2: continue
    e=v[0][1];x,z=N[k]
    if e[3]<5 or (e[2]==2 and rnd.random()>.45) or Z.hit(x,z,55) or np.hypot(*(JP-[x,z]).T).min()<11 or not clear(x,z) or e[5]: continue
    p,u=along(v[0][0],.6);
    if p is None: continue
    lat=np.array([-u[1],u[0]]);Z.add(x,z);nz+=1;hd=math.atan2(u[0],-u[1])
    for o in np.arange(-e[3]/2+.45,e[3]/2-.2,1.0): strip(x+lat[0]*o,z+lat[1]*o,hd,1.5,.25)
print('dashes',nd,'teeth',teeth,'stops',stops,'zebras',nz,'strips',len(paint))
# dashes that would run across a zebra
zz=[(x,z) for L in Z.g.values() for x,z in L];ZP=np.array(zz)
paint=[p for i,p in enumerate(paint) if i>=nd or np.hypot(ZP[:,0]-p[0],ZP[:,1]-p[1]).min()>4.5]
paint=[] # all street paint now comes from the map, in the street mesh (data/net.py)
# the lamps came later: what stands on one goes
from scipy.spatial import cKDTree
LK=cKDTree(np.array([l[:2] for l in T['lamps']]));trees=[t for t in trees if LK.query(t[:2])[0]>1.6];cars=[c for c in cars if LK.query(c[:2])[0]>1.7]
b64=lambda a,sc:base64.b64encode(np.round(np.array(a,float).reshape(-1,len(sc))*sc).astype('<i2').tobytes()).decode()
out=dict(bays=b64(bays,[10,10,1000,1,1]),walls=b64(walls,[10,10,10,10,1,100]),paint=b64(paint,[16,16,1000,100,1000,1]),trees=b64(trees,[10,10,10,1]),cars=b64(cars,[10,10,1000,1,1]))
json.dump(out,open('assets/yards.json','w'),separators=(',',':'));print({k:len(v) for k,v in out.items()})
np.save('/tmp/paint.npy',np.array(paint))
# new lawns go into the ground picture
soft=cv2.GaussianBlur(G.astype(np.float32),(0,0),.9);g8=cv2.imread(B0);g8[:,:,0]=np.maximum(g8[:,:,0],np.clip(soft*255,0,255).astype(np.uint8));# in the middle of town a strip of lawn along a shop is wrong: only courts and gardens wider than five metres stay green there
y0_=g8[:,:,0].astype(np.float32)/255;ctr=np.array([S for S in [(-60.,250.)]][0]);town=np.hypot(wx-ctr[0],wz-ctr[1])<760;open_=((y0_>.4)&(free>.2)).astype(np.uint8)
SW=[w for w in W['walls'] if w[14]] if 'walls' in W else [];nearshop=np.zeros((M,M),np.uint8)
for w in SW: line(nearshop,np.array(w[:4]).reshape(2,2),14)
k5=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(5,5));wide=cv2.dilate(cv2.morphologyEx(open_,cv2.MORPH_OPEN,k5),k5)&open_;gone=((open_>0)&(wide==0)&town)|((open_>0)&(nearshop>0)&town&(free<6))
idx=cv2.distanceTransformWithLabels((free>.2).astype(np.uint8)^1,cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL)[1];src=np.where(free>.2,np.where(gone,0,y0_),0);lut=np.zeros(idx.max()+1,np.float32);lut[idx[free>.2]]=src[free>.2];y1_=np.where(free>.2,src,np.where(town,lut[idx],y0_)) # under a house the value of the ground outside it, so nothing bleeds out at the foot of a wall
g8[:,:,0]=np.where(town,np.minimum(np.clip(cv2.GaussianBlur(y1_.astype(np.float32),(0,0),.7)*255,0,255),255),g8[:,:,0]).astype(np.uint8);print('lawn slivers gone',int(gone.sum()*PX*PX),'m2')
cv2.imwrite('assets/ground_b.png',g8,[cv2.IMWRITE_PNG_COMPRESSION,9])
if __name__=='__main__':
    im=np.zeros((M,M,3),np.uint8);im[grass|(G>0)]=(70,150,70);im[~(grass|(G>0))]=(160,160,160);im[sd[:,:,0]>-3.3]=(120,120,120);im[sd[:,:,0]>0]=(60,60,60);im[free<=0]=(40,40,120);im[race>0]=(60,120,200);im[taken>0]=(255,200,120)
    im=cv2.resize(im,(M*2,M*2),interpolation=cv2.INTER_NEAREST);pp=lambda x,z:(int((x-X0)/PX*2),int((z-Z0)/PX*2))
    for w in walls: cv2.line(im,pp(*w[:2]),pp(*w[2:4]),[(0,90,0),(0,0,0),(0,60,200)][w[4]],2)
    for t in trees: cv2.circle(im,pp(t[0],t[1]),4,(0,255,0),-1)
    for p in paint: im[min(M*2-1,max(0,pp(p[0],p[1])[1])),min(M*2-1,max(0,pp(p[0],p[1])[0]))]=(255,255,255)
    cv2.imwrite('/tmp/yard2.png',im)
