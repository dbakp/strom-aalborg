import json,math,heapq,sys,numpy as np,cv2
sys.path.insert(0,'data')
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
    pts=[];names=[];ws=[near(*p[:2]) for p in w];st=[len(p)>2 for p in w]+[len(w[0])>2] # a third value: straight across to this point (not used by any track now)
    if loop: ws.append(ws[0])
    for a,b,o in zip(ws,ws[1:],st[1:]): p,n=path(a,b) if not o else ([a,b],['-']);pts+=p if not pts else p[1:];names+=n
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
        v=seg[j];q=v[:,:2]-p;la=q@N[i];lo=q@t[i];al=v[:,2]*t[i,0]+v[:,3]*t[i,1];m=(np.abs(lo)<3)&(np.abs(al)>.9)&(np.abs(la)>4.5)&(al<0) if 0 else (np.abs(lo)<3)&(np.abs(al)>.95)&(np.abs(la)>4.5)&(np.abs(la)<13.5)
        if m.any(): k=np.argmin(np.abs(la[m]));off[i]=la[m][k]
    md='wrap' if loop else 'nearest';from scipy.ndimage import median_filter
    off=median_filter(off,31,mode=md);o=gaussian_filter1d(off,14,mode=md);return s+N*o[:,None]/2,np.abs(o)
import data_tracks as DT
# tracks marked 'room' are pushed sideways until both walls and water leave space for a race road
def solid():
    from shapely.geometry import LineString,Point,box
    from shapely.ops import unary_union,polygonize,linemerge
    M=4400;PX=.75;X0,N1=-1650.,1122.;im=np.zeros((M,M),np.uint8);wa=im.copy();P=lambda q:np.round(np.c_[(q[:,0]-X0)/PX,(N1-q[:,1])/PX]*16).astype(np.int32);R=lambda p:np.array(p,float).reshape(-1,2)/10
    for b in d['b']:
        g=b['g']
        if g.get('building') in ('roof','carport','bridge','shelter','bicycle_parking') or g.get('location')=='underground' or str(g.get('layer','0'))[0]=='-': continue
        for m in [b['p']] if 'p' in b else [m['p'] for m in b.get('m',[]) if m['r']!='inner']:
            if len(m)>=6: cv2.fillPoly(im,[P(R(m))],255,cv2.LINE_8,4)
    from passages import passages,corridor
    for g_ in passages(d): cv2.fillPoly(im,[P(np.array(corridor(g_).exterior.coords))],0,cv2.LINE_8,4) # a street through a house is open
    ml=linemerge(unary_union([LineString(R(n['p'])) for n in d['n'] if n['g'].get('natural')=='coastline']));fr=box(-2560,-1950,2800,2160)
    for p in polygonize(unary_union([fr.boundary]+(list(ml.geoms) if hasattr(ml,'geoms') else [ml]))):
        if p.contains(Point(60,560)): cv2.fillPoly(wa,[P(np.array(p.exterior.coords))],255,cv2.LINE_8,4);[cv2.fillPoly(wa,[P(np.array(i.coords))],0,cv2.LINE_8,4) for i in p.interiors]
    for n in d['n']:
        if n['g'].get('natural')=='water' and 'p' in n and len(n['p'])>5: cv2.fillPoly(wa,[P(R(n['p']))],255,cv2.LINE_8,4)
    wa=cv2.erode(wa,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(13,13))) # a deck may reach 5 m out over the quay
    return lambda p,wet:(lambda u,v:im[v,u]>0 or (wet and wa[v,u]>0))(min(M-1,int((p[0]-X0)/PX)),int((N1-p[1])/PX))
def room(q,want):
    hit=solid();n=len(q)
    for it in range(7):
        t=np.roll(q,-2,0)-np.roll(q,2,0);t/=np.hypot(*t.T)[:,None];R=np.c_[t[:,1],-t[:,0]];f=np.zeros((n,2))
        for c,sg in((0,-1),(1,1)):
            for i in range(n):
                wet=not hit(q[i],True) and not hit(q[(i+6)%n],True) and not hit(q[i-6],True);f[i,c]=next((x for x in np.arange(1,want+6,.5) if hit(q[i]+R[i]*sg*x,wet)),want+6)
        from scipy.ndimage import minimum_filter1d
        g=np.c_[minimum_filter1d(f[:,0],13,mode='wrap'),minimum_filter1d(f[:,1],13,mode='wrap')];need=np.where(g.min(1)<want,(g[:,1]-g[:,0])/2,0);need=np.sign(need)*np.minimum(np.abs(need),want-np.minimum(g.min(1),want))
        q=q+R*gaussian_filter1d(need,5,mode='wrap')[:,None];q=np.c_[gaussian_filter1d(q[:,0],2,mode='wrap'),gaussian_filter1d(q[:,1],2,mode='wrap')]
    print('tightest',f.min(0),'at',f.argmin(0)*2,'narrow part %.2f'%(f.min(1)<want-1).mean());return q
from passages import passages,corridor
GATES=[dict(g_,c=corridor(g_)) for g_ in passages(d) if g_['car']]
out={};im=np.full((2100,2200,3),255,np.uint8);S=.42;x0,y1=-2300,2010
RAWL=[]
for h in d['h']:
    if h['t']=='w' and 'p' in h and h['g'].get('highway') in OK: q_=np.array(h['p'],float).reshape(-1,2)/10;RAWL.append(np.vstack([np.c_[np.linspace(a_[0],b_[0],max(2,int(np.hypot(*(b_-a_)))+1)),np.linspace(a_[1],b_[1],max(2,int(np.hypot(*(b_-a_)))+1))] for a_,b_ in zip(q_,q_[1:])]))
RAWT=cKDTree(np.vstack(RAWL))
for i,(id,t) in enumerate(DT.T.items()):
    # the real centre line, no smoothing but what a corner needs: the arc a car takes inside the kerbs (R metres). On streets in two halves the line runs along the middle island
    q,n=route(t['w'],t['loop']);s=smooth(q,t['loop'],1.2,R=6);c_,gap=centre(s,t['loop']);s=c_ if t.get('dual',1) else s;s=smooth(s,t['loop'],1.6,R=t.get('R',10.5))
    if 'room' in t: # between house fronts or beside a quay the race line may lie up to two metres off the middle of the street (the street itself stays where it is)
        a_=room(s.copy(),t['room']);v_=a_[cKDTree(a_).query(s)[1]]-s;l_=np.hypot(*v_.T);s=s+v_*np.minimum(1,2.2/np.maximum(l_,1e-6))[:,None];s=smooth(s,t['loop'],t.get('S',2),R=t.get('R2',t.get('R',10.5)))
    for ox_,oy_,r_ in ((-340.7,-36.2,6.),): # Cimbrertyren stands on the island of Vesterbro: the races pass beside it
        d_=np.hypot(s[:,0]-ox_,s[:,1]-oy_);i_=int(d_.argmin())
        if d_[i_]<r_:
            t_=s[(i_+2)%len(s)]-s[i_-2];t_=t_/np.hypot(*t_);n_=np.array([-t_[1],t_[0]]);sg_=1. if (s[i_]-[ox_,oy_])@n_>0 else -1.;w_=np.exp(-(np.maximum(0,np.abs((s-[ox_,oy_])@t_)-3)/17)**2)*(d_<60);s=s+(w_*(r_-d_[i_])*sg_)[:,None]*n_;print('  round the bull: %.1f m'%(r_-d_[i_]))
    for g_ in GATES: # through a house: down the middle of the gateway
        from shapely.geometry import LineString as LS_
        if not LS_(s).intersects(g_['c']): continue
        a0_,a1_=g_['q'][0],g_['q'][-1];u_=(a1_-a0_)/np.hypot(*(a1_-a0_));m_=(a0_+a1_)/2;v_=np.array([-u_[1],u_[0]]);al_=(s-m_)@u_;la_=(s-m_)@v_;near_=(np.abs(al_)<60)&(np.abs(la_)<22);w_=np.exp(-(np.maximum(0,np.abs(al_)-7)/11)**2)*near_;la_=np.clip(la_,-2.6,2.6);s=s-(la_*w_)[:,None]*v_;print('  gateway: line moved %.1f m'%np.abs(la_*w_).max());s=smooth(s,t['loop'],1.5,R=9)
    off_=RAWT.query(s)[0];print(id,'off the real line: mean %.2f p95 %.2f worst %.1f over 3 m %.0f%%'%(off_.mean(),np.percentile(off_,95),off_.max(),100*(off_>3).mean()))
    L=len(s)*2;c=np.roll(s,-1,0)+np.roll(s,1,0)-2*s;k=np.hypot(*c.T)/4
    seq=[];[seq.append(a) for a in n if not seq or seq[-1]!=a];print(id,'len',L,'gap max %.0f'%gap.max(),'min R %.0f'%(1/k[3:-3].max()),'|',' > '.join(seq)[:900]);out[id]=s
    px=np.array([[(x-x0)*S*8,(y1-y)*S*8] for x,y in s],np.int32);col=[(255,0,160),(0,0,255),(0,120,0),(200,60,0),(200,0,200),(200,120,0)][i];cv2.polylines(im,[px],t['loop'],(255,255,255),9,cv2.LINE_AA,3);cv2.polylines(im,[px],t['loop'],col,5,cv2.LINE_AA,3)
    for j in range(0,len(s),100): cv2.putText(im,f'{id[0]}{j*2}',(px[j][0]//8+5,px[j][1]//8),0,.42,col,1,cv2.LINE_AA)
json.dump({k:v.round(2).tolist() for k,v in out.items()},open('data/route.json','w'));cv2.imwrite('shots/routes.jpg',im[300:],[1,86])
