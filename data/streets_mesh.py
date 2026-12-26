# The streets as a mesh: data/net.bin cut along the 12 m grid of the land (so that it lies on it), in tiles of 396 m. Writes data/streets_mesh.npz, packed into assets/city.png by data/pack.py and drawn by js/road.js
import pickle,time,math,numpy as np,shapely,mapbox_earcut as ec
from shapely.geometry import box
from shapely.strtree import STRtree
T0=time.time();O=pickle.load(open('data/net.bin','rb'));GX,GN,G,K=-2340.,2016.,12.,33 # as in data/city.py
KIND={'asphalt':0,'service':1,'sett':2,'cycle':3,'slab':4,'square':5,'gravel':6,'path':7,'kerb':8,'kerb2':8,'paint':9}
# which way the nearest street runs, for the paving pattern
S=[];A=[]
for k,q,w,g in O['way']:
    for a,b in zip(q,q[1:]):
        if np.hypot(*(b-a))>.5: S.append(shapely.LineString([a,b]));A.append(math.atan2(b[1]-a[1],b[0]-a[0])%math.pi)
ST=STRtree(S);A=np.array(A);cells={};stat={}
def clip(g,*b):
    try: return shapely.clip_by_rect(g,*b)
    except Exception: return g.buffer(0).intersection(box(*b))
def pieces(g,b,grid,least=.012):
    g=clip(g,*b)
    if g.is_empty: return []
    if not grid: return [p for p in shapely.get_parts(g) if p.geom_type=='Polygon' and p.area>.01]
    r=[]
    x0,y0,x1,y1=g.bounds
    for i in range(int((x0-GX)//G),int((x1-GX)//G)+1):
        c=clip(g,GX+i*G,b[1],GX+(i+1)*G,b[3])
        if c.is_empty: continue
        c0,c1=c.bounds[1],c.bounds[3]
        for j in range(int((GN-c1)//G),int((GN-c0)//G)+1):
            d=clip(c,GX+i*G,GN-(j+1)*G,GX+(i+1)*G,GN-j*G)
            r+=[p for p in shapely.get_parts(d) if p.geom_type=='Polygon' and p.area>least]
    return r
def islands(T):
    if 'asphalt' not in T or T['asphalt'].is_empty: return []
    r=[];A_=[p for p in shapely.get_parts(T['asphalt']) if not p.is_empty];Q=STRtree(A_)
    for p in shapely.get_parts(T['slab']):
        if p.geom_type!='Polygon' or p.area>900 or p.area<1 or not p.buffer(-4.).is_empty: continue
        e=shapely.LineString(p.exterior.coords);n_=Q.query(p,predicate='dwithin',distance=.6)
        if len(n_) and e.intersection(shapely.union_all([A_[k] for k in n_]).buffer(.6)).length>.85*e.length: r.append(p)
    return r
NB=len(O.get('blue',[]));NS=NB+len(O.get('stud',[]));PNTS=list(O.get('blue',[]))+list(O.get('stud',[]))+list(O['paint']);PT=STRtree(PNTS);n=G*K;NX=math.ceil(4740/n);NY=math.ceil(3996/n);out=[]
for cy in range(NY):
    for cx in range(NX):
        TT=O['tiles'].get((GX+cx*n,GN-(cy+1)*n),{})
        b=(GX+cx*n,GN-(cy+1)*n,GX+(cx+1)*n,GN-cy*n);X=[];Z=[];TY=[];AN=[];I=[];nb=0
        base=0
        for name,t in KIND.items():
            if name=='paint': LI=[(q,255 if i<NB else 245 if i<NS else 0) for i in np.sort(PT.query(box(*b))) for q in pieces(PNTS[i],b,True,.0006)];L=[q for q,_ in LI]
            else: L=pieces(TT[name],b,True) if name in TT and not TT[name].is_empty else []
            if t==4 and L: # an island between two carriageways is laid in setts: the angle's last digit says so
                isl=islands(TT);IT=STRtree(isl) if isl else None;IS=[int(IT is not None and len(IT.query(p.representative_point(),predicate='within'))>0)*5 for p in L]
            if t==9: base=len(I)
            if not L: continue
            an=np.round(A[ST.nearest([p.centroid for p in L])]/math.pi*25).astype(int)*10+(np.array(IS) if t==4 else 0) if t in(4,5,2) else np.array([f for _,f in LI],int) if t==9 else np.zeros(len(L),int)
            for p,a in zip(L,an):
                p=p.simplify({4:.10,6:.14,1:.10,8:.05}.get(t,.06)) if t!=9 else p;r=[np.array(p.exterior.coords)[:-1]]+[np.array(h.coords)[:-1] for h in p.interiors];v=np.vstack(r)
                if len(v)<3: continue
                ix=ec.triangulate_float64(v,np.cumsum([len(x) for x in r]).astype(np.uint32)).reshape(-1,3)
                e=v[ix];cr=(e[:,1,0]-e[:,0,0])*(e[:,2,1]-e[:,0,1])-(e[:,1,1]-e[:,0,1])*(e[:,2,0]-e[:,0,0]);ix=ix[np.abs(cr)>1e-4];cr=cr[np.abs(cr)>1e-4];ix[cr<0]=ix[cr<0][:,::-1] # seen from above: counterclockwise with north up
                w=v if len(r)==1 and 3<=len(v)<=60 else None
                if w is not None: # a piece with no hollow side goes as its outline, the page makes the fan
                    e1=np.roll(w,-1,0)-w;c_=e1[:,0]*np.roll(e1[:,1],-1)-e1[:,1]*np.roll(e1[:,0],-1)
                    if not((c_>=-1e-4).all() or (c_<=1e-4).all()): w=None
                if w is not None: o_=np.arange(len(v));o_=o_ if c_.sum()>0 else o_[::-1];rings=[o_]
                else: rings=list(ix)
                X.append(v[:,0]);Z.append(-v[:,1]);TY.append(np.full(len(v),t));AN.append(np.full(len(v),a));I+=[np.asarray(g)+nb for g in rings];nb+=len(v);stat[name]=stat.get(name,0)+len(v)
        if not nb: continue
        if base==0 and all(x[0]!=9 for x in TY): base=len(I)
        ox,oz=b[0]+n/2,-(b[1]+n/2)
        v4=np.c_[np.round((np.concatenate(X)-ox)*50),np.round((np.concatenate(Z)-oz)*50),np.concatenate(TY),np.concatenate(AN)].astype(np.int32) # two centimetres a step
        u,inv=np.unique(v4,axis=0,return_inverse=True);inv=inv.ravel();RG=[];road=0 # corners that lie on each other are one
        for q_,g in enumerate(I):
            g=inv[g];g=g[g!=np.roll(g,1)]
            if len(g)>2 and len(set(g.tolist()))==len(g): RG.append(g);road+=(len(g)-2)*3 if q_<base else 0
        ii=np.concatenate(RG);_,first=np.unique(ii,return_index=True);od=ii[np.sort(first)];rk=np.zeros(len(u),int);rk[od]=np.arange(len(od));ii=rk[ii];v4=u[od];nb=len(od) # in the order they are drawn: packs better, and the chip likes it
        out.append(dict(x=ox,z=oz,nv=nb,ni=sum(len(g)-2 for g in RG)*3,road=road,nr=len(RG),nc=len(ii),px=v4[:,0].astype(np.int16),pz=v4[:,1].astype(np.int16),t=v4[:,2].astype(np.uint8),a=v4[:,3].astype(np.uint8),i=ii.astype(np.int32),n=np.array([len(g) for g in RG],np.uint8)))
# the streets above the land, in tiles of their own with their own heights (sy, centimetres)
import decks
DB=decks.build();SHAPE={'asphalt':DB['car'],'cycle':DB['cycle'],'slab':DB['slab'],'kerb':DB['kerb']};PNT=decks.paint(DB);SY=[];n0=len(out)
DL=[];DA=[]
for o in DB['P']:
    for a,b in zip(o['q'],o['q'][1:]):
        if np.hypot(*(b-a)[:2])>.3: DL.append(shapely.LineString([a[:2],b[:2]]));DA.append(math.atan2(b[1]-a[1],b[0]-a[0])%math.pi)
DT=STRtree(DL);DA=np.array(DA)
for cy in range(NY):
    for cx in range(NX):
        b=(GX+cx*n,GN-(cy+1)*n,GX+(cx+1)*n,GN-cy*n);X=[];Z=[];TY=[];AN=[];I=[];nb=0;base=0
        for name,t in KIND.items():
            src=[g_ for g_ in PNT] if name=='paint' else [SHAPE[name]] if name in SHAPE else []
            if t==9: base=len(I)
            for g_ in src:
                c_=clip(g_,*b)
                if c_.is_empty: continue
                for p in decks.cut(c_,6.):
                    r=[np.array(p.exterior.coords)[:-1]]+[np.array(h.coords)[:-1] for h in p.interiors];v=np.vstack(r)
                    if len(v)<3: continue
                    ix=ec.triangulate_float64(v,np.cumsum([len(x) for x in r]).astype(np.uint32)).reshape(-1,3);e=v[ix];cr=(e[:,1,0]-e[:,0,0])*(e[:,2,1]-e[:,0,1])-(e[:,1,1]-e[:,0,1])*(e[:,2,0]-e[:,0,0]);ix=ix[np.abs(cr)>1e-4];cr=cr[np.abs(cr)>1e-4];ix[cr<0]=ix[cr<0][:,::-1]
                    an=int(round(DA[DT.nearest(p.centroid)]/math.pi*25))*10 if t==4 else 0;X.append(v[:,0]);Z.append(-v[:,1]);TY.append(np.full(len(v),t));AN.append(np.full(len(v),an));I+=[q+nb for q in ix];nb+=len(v)
        if not nb: continue
        if base==0 and all(x[0]!=9 for x in TY): base=len(I)
        ox,oz=b[0]+n/2,-(b[1]+n/2);xx,zz=np.concatenate(X),np.concatenate(Z);v4=np.c_[np.round((xx-ox)*50),np.round((zz-oz)*50),np.concatenate(TY),np.concatenate(AN)].astype(np.int32);u,inv=np.unique(v4,axis=0,return_inverse=True);inv=inv.ravel();RG=[];road=0
        for q_,g in enumerate(I):
            g=inv[g]
            if len(set(g.tolist()))==3: RG.append(g);road+=3 if q_<base else 0
        ii=np.concatenate(RG);_,first=np.unique(ii,return_index=True);od=ii[np.sort(first)];rk=np.zeros(len(u),int);rk[od]=np.arange(len(od));ii=rk[ii];v4=u[od];SY.append(np.round(DB['Y'](v4[:,0]*.02+ox,-(v4[:,1]*.02+oz))*100).astype(np.int16))
        out.append(dict(x=ox,z=oz,nv=len(od),ni=len(ii),road=road,nr=len(RG),nc=len(ii),px=v4[:,0].astype(np.int16),pz=v4[:,1].astype(np.int16),t=v4[:,2].astype(np.uint8),a=v4[:,3].astype(np.uint8),i=ii.astype(np.int32),n=np.full(len(RG),3,np.uint8)))
print('raised tiles',len(out)-n0,'corners',sum(len(s) for s in SY))
for i_,c in enumerate(out): c['up']=1 if i_>=n0 else 0
np.savez('data/streets_mesh.npz',sy=np.concatenate(SY),head=np.array([[c['x'],c['z'],c['nv'],c['ni'],c['road'],c['nr'],c['nc'],c['up']] for c in out]),**{k:np.concatenate([c[k] for c in out]) for k in('px','pz','t','a','i','n')})
print('corners of islands',sum(int(((c['t']==4)&(c['a']%10==5)).sum()) for c in out));print('tiles',len(out),'corners',sum(c['nv'] for c in out),'triangles',sum(c['ni'] for c in out)//3,'most in a tile',max(c['nv'] for c in out),stat,round(time.time()-T0,1),'s')
import zlib;print('packed',sum(len(zlib.compress(np.diff(np.concatenate([c[k] for c in out]).astype(int),prepend=0).astype('<i4').tobytes(),9)) for k in('px','pz','t','a','i','n')))
