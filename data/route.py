import json,math,heapq,numpy as np,cv2
from scipy.ndimage import gaussian_filter1d
d=json.load(open('data/raw.json'))
OK={'motorway':9,'primary':1,'primary_link':1,'secondary':1,'secondary_link':1.05,'tertiary':1,'tertiary_link':1.05,'residential':1.05,'unclassified':1.1,'living_street':1.1,'busway':3,'pedestrian':1.6,'service':6,'cycleway':25,'footway':40,'path':40}
nodes={};adj={}
def nid(x,y):
    k=(x,y);nodes.setdefault(k,k);return k
for h in d['h']:
    k=h['g'].get('highway')
    if k not in OK or 'p' not in h or h['g'].get('area')=='yes': continue
    p=h['p'];o=h['g'].get('oneway')
    for i in range(0,len(p)-2,2):
        a,b=(p[i],p[i+1]),(p[i+2],p[i+3]);L=math.dist(a,b)/10;
        if a==b: continue
        for u,v,f in ((a,b,1),(b,a,1.18 if o=='yes' else 1)): adj.setdefault(u,[]).append((v,L*OK[k]*f,h['g'].get('name','')+'/'+k))
MAIN={'primary','secondary','tertiary','residential','unclassified','tertiary_link','secondary_link','living_street'}
mainN=set()
for h in d['h']:
    if h['g'].get('highway') in MAIN and 'p' in h: mainN|={(h['p'][i],h['p'][i+1]) for i in range(0,len(h['p']),2)}
K=np.array([k for k in adj if k in mainN])
def near(x,y):
    i=np.argmin((K[:,0]-x*10)**2+(K[:,1]-y*10)**2);return tuple(int(v) for v in K[i])
def path(a,b):
    D={a:0};P={};q=[(0,a)]
    while q:
        c,u=heapq.heappop(q)
        if u==b: break
        if c>D[u]: continue
        for v,w,n in adj[u]:
            e=c+w
            if e<D.get(v,1e18): D[v]=e;P[v]=(u,n);heapq.heappush(q,(e,v))
    o=[];nm=[];u=b
    while u!=a: o.append(u);nm.append(P[u][1]);u=P[u][0]
    return [a]+o[::-1],nm[::-1]
def route(w,loop):
    pts=[];names=[];ws=[near(*p) for p in w]
    if loop: ws.append(ws[0])
    for a,b in zip(ws,ws[1:]): p,n=path(a,b);pts+=p if not pts else p[1:];names+=n
    # cut out-and-back spurs
    ch=True
    while ch:
        ch=False
        for i in range(1,len(pts)-1):
            if pts[i-1]==pts[i+1]: del pts[i:i+2];del names[max(0,i-1):i+1];ch=True;break
    q=np.array(pts,float)/10;return q,names
def smooth(q,loop,sig,step=2.0,R=13):
    if loop: q=q[:-1] if np.allclose(q[0],q[-1]) else q
    def res(q,st):
        c=np.vstack([q,q[:1]]) if loop else q;s=np.r_[0,np.cumsum(np.hypot(*np.diff(c,axis=0).T))];keep=np.r_[True,np.diff(s)>1e-6];c=c[keep];s=s[keep];n=int(round(s[-1]/st));t=np.linspace(0,s[-1],n+(0 if loop else 1),endpoint=not loop);return np.c_[np.interp(t,s,c[:,0]),np.interp(t,s,c[:,1])]
    q=res(q,1.0);m='wrap' if loop else 'nearest'
    if not loop: # keep the ends in place
        pass
    q=np.c_[gaussian_filter1d(q[:,0],sig,mode=m),gaussian_filter1d(q[:,1],sig,mode=m)]
    q=res(q,step)
    # open up corners that are too tight for a car at speed
    for it in range(4000):
        a=np.roll(q,1,0);b=np.roll(q,-1,0)
        if not loop: a[0]=q[0];b[-1]=q[-1]
        t=(b-a);L=np.hypot(*t.T)+1e-9;c2=a+b-2*q;k=(t[:,0]*c2[:,1]-t[:,1]*c2[:,0])/L*4/(L*L) if 0 else np.hypot(*c2.T)/(step*step)
        w=np.clip((k-1/R)*R,0,1);w=gaussian_filter1d(w,4,mode=m)[:,None]
        if it%50==0: q=res(q,step)
        if len(w)!=len(q): continue
        if w.max()<.03: break
        if not loop: w[:2]=0;w[-2:]=0
        q=q+c2*.5*np.minimum(1,w*1.5)
    q=res(q,step);return q
seg=[]
for h in d['h']:
    if h['g'].get('highway') in ('primary','secondary','tertiary') and h['g'].get('oneway')=='yes' and 'p' in h:
        p=np.array(h['p'],float).reshape(-1,2)/10
        for a,b in zip(p,p[1:]):
            L=np.hypot(*(b-a));n=max(1,int(L/3));
            for t in np.linspace(0,1,n+1): seg.append((*(a+(b-a)*t),*((b-a)/max(L,1e-6)),hash(h['g'].get('name',''))%100000))
seg=np.array(seg)
from scipy.spatial import cKDTree
ST=cKDTree(seg[:,:2])
def centre(s,loop):
    t=np.roll(s,-3,0)-np.roll(s,3,0)
    if not loop: t[:3]=s[6]-s[0];t[-3:]=s[-1]-s[-7]
    t/=np.hypot(*t.T)[:,None]+1e-9;off=np.zeros(len(s));N=np.c_[-t[:,1],t[:,0]]
    for i,p in enumerate(s):
        j=ST.query_ball_point(p,24);
        if not j: continue
        v=seg[j];q=v[:,:2]-p;la=q@N[i];lo=q@t[i];al=v[:,2]*t[i,0]+v[:,3]*t[i,1];m=(np.abs(lo)<3)&(np.abs(al)>.9)&(np.abs(la)>4.5)&(al<0) if 0 else (np.abs(lo)<3)&(np.abs(al)>.9)&(np.abs(la)>4.5)
        if m.any(): k=np.argmin(np.abs(la[m]));off[i]=la[m][k]
    md='wrap' if loop else 'nearest';from scipy.ndimage import median_filter
    off=median_filter(off,31,mode=md);o=gaussian_filter1d(off,14,mode=md);return s+N*o[:,None]/2,np.abs(o)
import data_tracks as DT
out={};im=cv2.imread('shots/map.jpg');S=.42;x0,y1=-2300,2010
for i,(id,t) in enumerate(DT.T.items()):
    q,n=route(t['w'],t['loop']);s=smooth(q,t['loop'],3,R=8);s,gap=centre(s,t['loop']);s=smooth(s,t['loop'],t.get('sig',7),R=t.get('R',14))
    L=len(s)*2;c=np.roll(s,-1,0)+np.roll(s,1,0)-2*s;k=np.hypot(*c.T)/4
    seq=[];[seq.append(a) for a in n if not seq or seq[-1]!=a];print(id,'len',L,'gap max %.0f'%gap.max(),'min R %.0f'%(1/k[3:-3].max()),'|',' > '.join(seq)[:900]);out[id]=s
    px=np.array([[(x-x0)*S*8,(y1-y)*S*8] for x,y in s],np.int32);col=[(255,0,160),(0,0,255),(0,120,0),(200,60,0)][i];cv2.polylines(im,[px],t['loop'],(255,255,255),9,cv2.LINE_AA,3);cv2.polylines(im,[px],t['loop'],col,5,cv2.LINE_AA,3)
    for j in range(0,len(s),100): cv2.putText(im,f'{id[0]}{j*2}',(px[j][0]//8+5,px[j][1]//8),0,.42,col,1,cv2.LINE_AA)
json.dump({k:v.round(2).tolist() for k,v in out.items()},open('data/route.json','w'));cv2.imwrite('shots/routes.jpg',im[300:],[1,86])
