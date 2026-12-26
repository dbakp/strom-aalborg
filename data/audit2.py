# The honest audit: what a player sees and drives on, measured against OSM (data/raw.json). python3 data/audit2.py
# 1 sample points on OSM centre lines: distance to the nearest drivable line of the game. 2 what is drawn there. 3 race lines and widths. 4 houses. 5 landmarks. 6 names.
import json,math,collections,zlib,struct,os,sys,numpy as np,cv2
import sys;sys.path.insert(0,'data');import pngunwrap
from scipy.spatial import cKDTree
D=json.load(open('data/raw.json'));S=json.load(open('assets/streets.json'));raw=pngunwrap.unwrap('assets/city.png');n=struct.unpack('<I',raw[:4])[0];J=json.loads(raw[4:4+n]);TR=J['tracks'];pic=J['world']['pic']
GA=cv2.imread('assets/ground_a.png',cv2.IMREAD_UNCHANGED);rd=(GA[...,2].astype(float)/127.5-1)*8;sol=cv2.imread('assets/solid.png',0).astype(np.float32);SX=[-2399,-2047,2] if sol.shape[1]==2400 else [-1649,-1121,2]
def bil(im,x,z,x0,z0,s):
    u=((x-x0)/s-.5).astype(np.float32);v=((z-z0)/s-.5).astype(np.float32);return cv2.remap(im.astype(np.float32),u[None],v[None],cv2.INTER_LINEAR,borderValue=0)[0]
solid=lambda x,z:(bil(sol,x+SX[2]/2,z+SX[2]/2,SX[0],SX[1],SX[2])-128)/10
def dens(p,st=1.):
    p=np.asarray(p,float);d=np.hypot(*np.diff(p,axis=0).T);l=np.r_[0,np.cumsum(d)];s=np.arange(0,l[-1]+1e-6,st);return np.c_[np.interp(s,l,p[:,0]),np.interp(s,l,p[:,1])]
CAR=['motorway','motorway_link','primary','secondary','tertiary','primary_link','secondary_link','tertiary_link','residential','unclassified','living_street','busway','service','pedestrian'];SOFT=['footway','cycleway','path']
gp=[];ow=[]
for e in S['e']:
    if e[2]>4: continue
    q=dens([S['n'][e[0]],*[e[7][i:i+2] for i in range(0,len(e[7]),2)],S['n'][e[1]]])
    if (solid(q[:,0],q[:,1])<(.75 if e[2]==4 else 1.25)).any(): continue
    gp.append(q)
# what is drawn: the street mesh (data/net.bin) if the game has one, else asphalt in the ground picture
NEW='streets' in J['world']
if NEW:
    import pickle,shapely
    N_=pickle.load(open('data/net.bin','rb'));G_=[g for k in('asphalt','sett','cycle','slab','square','service','gravel','path','kerb','kerb2') for g in N_[k]];TT=shapely.STRtree(G_)
    def drawn(q): h=TT.query(shapely.points(q[:,0],-q[:,1]),predicate='dwithin',distance=.1)[0];m=np.zeros(len(q),bool);m[h]=True;return m
else: drawn=lambda q:bil(rd,q[:,0],q[:,1],pic['x0'],pic['z0'],pic['size']/GA.shape[1])>0
gk=cKDTree(np.vstack(gp));B=S['box'];ins=lambda q,m=45:(q[:,0]>B[0]+m)&(q[:,0]<B[2]-m)&(q[:,1]>B[1]+m)&(q[:,1]<B[3]-m)
W0=[-2386,-2063,2559,1950] # where raw.json has houses: the part of Aalborg the extract really covers
L=collections.defaultdict(lambda:np.zeros(6));P=[];per=collections.Counter()
for h in D['h']:
    g=h['g'];k=g.get('highway')
    if h['t']!='w' or 'p' not in h or k not in CAR+SOFT: continue
    q=dens(np.array(h['p'],float).reshape(-1,2)/10*[1,-1]);w=(q[:,0]>W0[0])&(q[:,0]<W0[2])&(q[:,1]>W0[1])&(q[:,1]<W0[3]);i=ins(q);L[k][0]+=w.sum();L[k][1]+=i.sum()
    skip=g.get('tunnel') or g.get('area')=='yes' or g.get('service') in('parking_aisle','driveway','drive-through')
    if i.any():
        q=q[i];d=gk.query(q)[0];L[k][2]+=(d<3).sum();L[k][3]+=drawn(q).sum()
        if k in CAR and not skip: P.append(d);L[k][4]+=len(q);L[k][5]+=(d>10).sum()
print('%-15s %9s %9s %9s %9s'%('class','OSM km','playable','drivable','drawn'))
for k in CAR+SOFT:
    if L[k][0]: print('%-15s %9.1f %8.0f%% %8.0f%% %8.0f%%'%(k,L[k][0]/1000,100*L[k][1]/L[k][0],100*L[k][2]/max(1,L[k][1]),100*L[k][3]/max(1,L[k][1])))
T=sum(L[k][0] for k in CAR);print('car streets in the extract %.1f km, inside the playable box %.1f km (%.0f%%)'%(T/1000,sum(L[k][1] for k in CAR)/1000,100*sum(L[k][1] for k in CAR)/T))
d=np.concatenate(P);r=np.random.default_rng(1).choice(d,2000,replace=False);print('position error of 2000 points on public streets: median %.2f p95 %.2f, over 3 m %.1f%%, over 10 m %.1f%%'%(np.median(r),np.percentile(r,95),100*(r>3).mean(),100*(r>10).mean()))
# race lines
sys.path.insert(0,'data');from widths import width
lines=[];wd=[]
for h in D['h']:
    if h['t']=='w' and 'p' in h and h['g'].get('highway') in CAR and h['g'].get('highway')!='service' and h['g'].get('area')!='yes': q=dens(np.array(h['p'],float).reshape(-1,2)/10*[1,-1]);lines.append(q);wd.append(np.full(len(q),width(h['g'])))
ok=cKDTree(np.vstack(lines));wd=np.concatenate(wd)
print('race line: off the nearest real centre line, and the width between the barriers less a metre against the real carriageway')
for id,t in TR.items():
    q=np.c_[t['x'],-np.array(t['n'])];e,j=ok.query(q);hw=np.array(t['hw']);print('  %-8s %5d m  mean %.2f p95 %.2f worst %.1f, over 3 m %2.0f%%  built %.1f m wide, real %.1f'%(id,len(q)*2,e.mean(),np.percentile(e,95),e.max(),100*(e>3).mean(),2*hw.mean(),wd[j].mean()))
# houses
bl=[np.array((b['p'] if 'p' in b else b['m'][0]['p']),float).reshape(-1,2)/10*[1,-1] for b in D['b'] if 'building' in b['g'] and ('p' in b or b.get('m'))]
c=np.array([b.mean(0) for b in bl]);ar=np.array([abs(cv2.contourArea(b.astype(np.float32))) for b in bl]);s=solid(c[:,0],c[:,1])<0;i=ins(c,0);big=ar>40;print('houses over 40 m2 in the extract',big.sum(),'inside the box',(big&i).sum())
if os.path.exists('data/kept.json'): K=json.load(open('data/kept.json'));print('houses drawn',K)
# signs: names at the corners against the nearest OSM way
Nn=collections.defaultdict(list)
for h in D['h']:
    if h['t']=='w' and 'p' in h and h['g'].get('name') and h['g'].get('highway') in CAR: Nn[h['g']['name']].append(dens(np.array(h['p'],float).reshape(-1,2)/10*[1,-1]))
Nn={k:cKDTree(np.vstack(v)) for k,v in Nn.items()};bad=0;m=0
for e in S['e']:
    if e[8]>=0 and e[2]<5:
        q=dens([S['n'][e[0]],*[e[7][i:i+2] for i in range(0,len(e[7]),2)],S['n'][e[1]]]);nm=S['names'][e[8]];m+=1;bad+=nm not in Nn or Nn[nm].query(q[len(q)//2])[0]>4
print('named stretches',m,'whose name is not the OSM name there',bad)
