# The street network for free roam: where cars drive, where people walk. Writes assets/streets.json
import json,math,numpy as np
from scipy.spatial import cKDTree
D=json.load(open('data/raw.json'));TR=json.load(open('data/tracks.json'))['tracks']
W={'primary':11,'secondary':10,'tertiary':8.6,'residential':6.6,'unclassified':6.6,'living_street':5.6,'primary_link':6,'secondary_link':6,'tertiary_link':6,'service':4.4,'busway':7,'pedestrian':6}
K={'primary':0,'secondary':0,'primary_link':0,'secondary_link':0,'tertiary':1,'tertiary_link':1,'residential':2,'unclassified':2,'living_street':2,'busway':1,'service':3,'pedestrian':4,'footway':5,'cycleway':6,'path':5,'steps':7}
X0,X1,N0,N1=-1600,1370,-1900,1070 # what the ground picture covers, with a margin
use={};ways=[]
def num(v,d):
    try: return float(str(v).split()[0].replace(',','.'))
    except Exception: return d
for h in D['h']:
    g=h['g'];k=g.get('highway')
    if k not in K or 'p' not in h or g.get('area')=='yes' or g.get('tunnel') in('yes','building_passage') or k=='steps': continue
    if k=='service' and g.get('service') in('parking_aisle','driveway','drive-through'): continue
    p=[tuple(h['p'][i:i+2]) for i in range(0,len(h['p']),2)]
    w=num(g.get('width'),0) or (num(g.get('lanes'),0)*3.2 if g.get('lanes') else 0) or W.get(k,2.5);ow=1 if g.get('oneway')=='yes' or g.get('junction')=='roundabout' else -1 if g.get('oneway')=='-1' else 0
    if ow and k in('primary','secondary','tertiary') and not g.get('lanes'): w=min(w,7)
    kk=K[k]
    if kk<3 and k!='busway' and any(g.get(t)=='no' for t in('motor_vehicle','vehicle','motorcar','access')): kk=4 # closed to cars in reality (Algade, Budolfi Plads): a street for walking
    ways.append((p,kk,round(min(16,w),1),ow,1 if g.get('bridge') else 0,1 if g.get('surface') in('sett','cobblestone','paving_stones','unhewn_cobblestone') else 0,g.get('name')))
    for i,q in enumerate(p): use[q]=use.get(q,0)+(2 if i in(0,len(p)-1) else 1)
inn=lambda q:X0<q[0]/10<X1 and N0<q[1]/10<N1
nid={};N=[];E=[]
def node(q):
    if q not in nid: nid[q]=len(N);N.append([round(q[0]/10,1),round(-q[1]/10,1)])
    return nid[q]
for p,k,w,ow,br,st,nm in ways:
    if ow<0: p=p[::-1];ow=1
    cur=[p[0]]
    for q in p[1:]:
        cur.append(q)
        if use[q]>1 or q==p[-1]:
            runs=[[]] # a street that leaves the area is cut at the border, not dropped
            for a in cur:
                if inn(a): runs[-1].append(a)
                elif runs[-1]: runs.append([])
            for c in runs:
                if len(set(c))>1:
                    L=sum(math.dist(a,b)/10 for a,b in zip(c,c[1:]))
                    if L>1.5: E.append([node(c[0]),node(c[-1]),k,w,ow,br,st,[round(v/10*s,1) for a in c[1:-1] for v,s in((a[0],1),(a[1],-1))],nm])
            cur=[q]
# names: every edge carries the index of its real street name (or -1), for the signs and the map
NM=[];ni={}
def nmi(v):
    if not v: return -1
    if v not in ni: ni[v]=len(NM);NM.append(v)
    return ni[v]
# streets that the house picture (assets/solid.png, as js/streets.js reads it) would close: first move the line up to 1.7 m off the wall, then keep the open parts
import os
from PIL import Image
if os.path.exists('assets/solid.png') and not os.environ.get('NOFIX'):
    sol=np.array(Image.open('assets/solid.png')).astype(float)
    def cl(x,z):
        u=np.clip((np.asarray(x,float)+1649)/2,0,1534.99);v=np.clip((np.asarray(z,float)+1121)/2,0,1534.99);i=u.astype(int);j=v.astype(int);a=u-i;b=v-j
        return ((sol[j,i]*(1-a)+sol[j,i+1]*a)*(1-b)+(sol[j+1,i]*(1-a)+sol[j+1,i+1]*a)*b-128)/10
    def push(q,keep=()): # q: points n x 2 (x,z); the ones in keep stay
        q=q.copy();mv=np.zeros(len(q))
        for it in range(4):
            c=cl(q[:,0],q[:,1]);m=(c<2.3)&(c>-1.2)
            for k in keep: m[k]=False
            if not m.any(): break
            gx=cl(q[:,0]+1.2,q[:,1])-cl(q[:,0]-1.2,q[:,1]);gz=cl(q[:,0],q[:,1]+1.2)-cl(q[:,0],q[:,1]-1.2);l=np.hypot(gx,gz)+1e-6;st=np.minimum(2.35-c,1.2)*m*(mv<2.6)
            q[:,0]+=gx/l*st;q[:,1]+=gz/l*st;mv+=st
        return q
    def samp(p,st=2.):
        d=np.hypot(*np.diff(p,axis=0).T);l=np.r_[0,np.cumsum(d)];s=np.arange(0,l[-1]+1e-6,st);return np.c_[np.interp(s,l,p[:,0]),np.interp(s,l,p[:,1])],l
    Na=np.array(N,float);c0=cl(Na[:,0],Na[:,1]);deg=np.zeros(len(N),int)
    for e in E:
        if e[2]<5: deg[e[0]]+=1;deg[e[1]]+=1
    mv=(c0<1.7)&(c0>-1.2)&(deg>0);Nb=push(Na);Na[mv]=Nb[mv];N=[[round(float(a),1),round(float(b),1)] for a,b in Na]
    E2=[];st_={'moved':0,'cut':0,'lost':0.,'saved':0.}
    def newnode(x,z): N.append([round(float(x),1),round(float(z),1)]);return len(N)-1
    for e in E:
        if e[2]>4: E2.append(e);continue
        p=np.array([N[e[0]],*[e[7][i:i+2] for i in range(0,len(e[7]),2)],N[e[1]]],float);q,l=samp(p)
        lim=.8 if e[2]==4 else 1.3 # a gågade may be a narrow lane
        if (cl(q[:,0],q[:,1])>=lim).all(): E2.append(e);continue
        # resample to 2 m and push the inner points off the walls
        q=np.vstack([q,p[-1:]]) if np.hypot(*(q[-1]-p[-1]))>.3 else q;q=push(q,(0,len(q)-1));d,_=samp(q,1.);ok=cl(d[:,0],d[:,1])>=(lim if e[2]==4 else 1.9);L=l[-1] # a mended street needs room for both lanes: traffic keeps up to 1.4 m off the middle
        if ok.all(): st_['moved']+=1;st_['saved']+=L;E2.append([*e[:7],[round(float(v),1) for a in q[1:-1] for v in a],*e[8:]]);continue
        # keep the open runs of at least 14 m; each ends 3 m before the wall
        i=0;n=len(d);st_['cut']+=1
        while i<n:
            if not ok[i]: i+=1;continue
            j=i
            while j+1<n and ok[j+1]: j+=1
            a,b=(i if i==0 else i+3),(j if j==n-1 else j-3)
            if b-a>=14:
                r=d[a:b+1:2];r=np.vstack([r,d[b:b+1]]) if (b-a)%2 else r
                E2.append([e[0] if i==0 else newnode(*r[0]),e[1] if j==n-1 else newnode(*r[-1]),*e[2:7],[round(float(v),1) for a_ in r[1:-1] for v in a_],*e[8:]]);st_['saved']+=b-a
            else: st_['lost']+=j-i+1
            i=j+1
        st_['lost']+=float((~ok).sum())
    E=E2;print('house test:',st_)
# signals and zebra crossings, and squares and parks where people gather
sig=[[round(e['p'][0]/10,1),round(-e['p'][1]/10,1),0 if e['g']['highway']=='traffic_signals' else 1] for e in D['h'] if e['t']=='n' and e['g'].get('highway') in('traffic_signals','crossing') and inn(e['p'])]
pl=[]
for n in D['n']+D['h']:
    g=n['g'];t=0 if g.get('highway')=='pedestrian' and g.get('area')=='yes' else 1 if g.get('leisure') in('park','garden','playground') else 2 if g.get('amenity') in('marketplace',) else None
    if t is None or 'p' not in n or len(n['p'])<8: continue
    a=np.array(n['p'],float).reshape(-1,2)/10
    if X0<a[:,0].mean()<X1 and N0<a[:,1].mean()<N1: pl.append([t,[round(float(v)*s,1) for q in a for v,s in((q[0],1),(q[1],-1))]])
for e in E: e[8]=nmi(e[8])
json.dump({'n':N,'e':E,'names':NM,'sig':sig,'places':pl,'box':[X0,-N1,X1,-N0]},open('assets/streets.json','w'),separators=(',',':'))
from collections import Counter
print('nodes',len(N),'edges',len(E),Counter(e[2] for e in E),'signals',len(sig),'places',len(pl));tot={}
for e in E:
    q=[N[e[0]],*[e[7][i:i+2] for i in range(0,len(e[7]),2)],N[e[1]]];tot[e[2]]=tot.get(e[2],0)+sum(math.dist(a,b) for a,b in zip(q,q[1:]))
print({k:round(v/1000,1) for k,v in tot.items()},'km')
