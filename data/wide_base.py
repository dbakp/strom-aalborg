# What the whole wide area shares: the height of the land, where water is, and the street graph of the drive. Needs data/wide.py and the middle of the town (data/world.json, assets/streets.json: data/all.sh first).
# Writes data/wide/base.pkl (water polygons, grids) and data/wide/streets.json. python3 data/wide_base.py
import json,math,pickle,sys,os,time,re,numpy as np,shapely
from shapely.geometry import LineString,Point,Polygon,box
from shapely.ops import unary_union,polygonize,linemerge
from scipy.ndimage import gaussian_filter,median_filter,distance_transform_edt
sys.path.insert(0,'data');T0=time.time();log=lambda *a:print('%5.1f'%(time.time()-T0),*a,flush=True)
M=json.load(open('data/wide/meta.json'));GX,GN,TS=M['gx'],M['gn'],M['ts'];i0,j0,i1,j1=M['tiles'];X0,X1,N0,N1=GX+i0*TS,GX+i1*TS,GN+j0*TS,GN+j1*TS
D={'b':[],'h':[],'n':[]};seen=set()
for f in sorted(os.listdir('data/wide')):
    if not f.startswith('b_'): continue
    B=json.load(open('data/wide/'+f))
    for k in 'hn':
        for e in B[k]:
            if (e['t'],e['i']) in seen: continue
            seen.add((e['t'],e['i']));g=e['g']
            if k=='h' or g.get('natural') in('water','coastline') or g.get('leisure') in('park','garden','playground') or g.get('amenity')=='marketplace' or g.get('waterway') in('riverbank','dock'): D[k].append(e)
    for e in B['b']:
        if (e['t'],e['i']) not in seen: seen.add((e['t'],e['i']));D['b'].append({k:v for k,v in e.items()}) # (passages and indoors ask for the houses)
log('streets',len(D['h']),'houses',len(D['b']))
R=lambda p:np.array(p,float).reshape(-1,2)/10
# ---- water. On the map a coastline has the water on its right hand
coast=[LineString(R(p)) for p in M['coast']];FR=box(X0-1200,N0-1200,X1+1200,N1+1200);cl=[c.intersection(FR) for c in coast];ml=linemerge(unary_union([c for c in cl if not c.is_empty]));L=list(ml.geoms) if hasattr(ml,'geoms') else [ml]
bits=[p for p in polygonize(unary_union([FR.boundary]+L))];tr=shapely.STRtree(bits);vote=np.zeros(len(bits))
for c in cl:
    for g in shapely.get_parts(c):
        if g.geom_type!='LineString' or g.length<20: continue
        q=np.array(g.coords)
        for a,b in zip(q,q[1:]):
            l=np.hypot(*(b-a))
            if l<4: continue
            m=(a+b)/2;r=np.array([b[1]-a[1],a[0]-b[0]])/l
            for s in(1,-1):
                for k in tr.query(Point(*(m+r*s*.8)),predicate='within'): vote[k]+=s*l
fjord=[p for p,v in zip(bits,vote) if v>0];log('coast pieces',len(bits),'wet',len(fjord),[int(p.area/1e4) for p in fjord][:12],'ha')
pond=[]
for n in D['n']:
    if n['g'].get('natural')!='water': continue
    if 'p' in n:
        q=R(n['p'])
        if len(q)>3: a=Polygon(q);pond.append(a if a.is_valid else a.buffer(0))
    elif n.get('m'):
        o=unary_union([LineString(R(m['p'])) for m in n['m'] if m['r']!='inner' and len(m['p'])>=4]);a=unary_union(list(polygonize(o)))
        for m in n['m']:
            if m['r']=='inner' and len(m['p'])>=8: a=a.difference(Polygon(R(m['p'])).buffer(0))
        pond.append(a)
wet=unary_union(fjord+[p for p in pond if not p.is_empty]);wet=wet.intersection(FR);log('water ha',round(wet.area/1e4))
# ---- heights on the 12 m grid of the town, a rim of one tile round the wide area. In the middle the very numbers of data/world.json, blended out over 260 m
E=json.load(open('data/wide/elev.json'));h=np.array(E['h'],float).reshape(E['NY'],E['NX']);cell=36.2/((E['E']-E['W'])/(E['NX']-1)*60547.7);h=median_filter(h,int(round(5*cell))|1);h=np.maximum(h,1.7);h=gaussian_filter(h,1.6*cell)
ky=111320.;kx=ky*math.cos(math.radians(57.05));PAD=5;gs=12.;W=int((X1-X0)/gs)+1+2*PAD;H=int((N1-N0)/gs)+1+2*PAD;gx=X0-PAD*gs+np.arange(W)*gs;gn=N1+PAD*gs-np.arange(H)*gs;XX,NN=np.meshgrid(gx,gn)
u=np.clip((XX-(E['W']-9.922)*kx)/((E['E']-E['W'])*kx)*(E['NX']-1),0,E['NX']-1.001);v=np.clip((NN-(E['S']-57.05)*ky)/((E['N']-E['S'])*ky)*(E['NY']-1),0,E['NY']-1.001);i=u.astype(int);j=v.astype(int);a=u-i;b=v-j
HG=(h[j,i]*(1-a)+h[j,i+1]*a)*(1-b)+(h[j+1,i]*(1-a)+h[j+1,i+1]*a)*b;HG=np.maximum(gaussian_filter(HG,2.2),2.0)
WM=np.zeros((H,W),np.float32);shapely.prepare(wet);WM=shapely.contains_xy(wet,XX,NN).astype(float)
C=json.load(open('data/world.json'))['grid'];cy=np.array(C['y'],float).reshape(C['h'],C['w']);cw=np.array(C['wm'],float).reshape(C['h'],C['w'])/9;ox=int(round((C['x0']-gx[0])/gs));oz=int(round((gn[0]+C['z0'])/gs));assert abs(gx[ox]-C['x0'])<1e-6 and abs(gn[oz]+C['z0'])<1e-6
new=HG[oz:oz+C['h'],ox:ox+C['w']];print('land in the middle, new less old: median size %.2f m, 95 %% %.2f'%(np.median(abs(new-cy)),np.percentile(abs(new-cy),95)))
ins=np.zeros((H,W),bool);ins[oz:oz+C['h'],ox:ox+C['w']]=1;dist,(jj,ii)=distance_transform_edt(~ins,return_indices=True);old=np.where(ins,0,0.);full=HG.copy();full[oz:oz+C['h'],ox:ox+C['w']]=cy;edge=full[jj,ii]-HG[jj,ii];f=np.clip(1-dist*gs/260,0,1);f=f*f*(3-2*f);HG=np.where(ins,full,HG+edge*f)
WM=gaussian_filter(WM,.6);WM[oz:oz+C['h'],ox:ox+C['w']]=np.where(cw>0,cw,0)
HG=np.round(HG,2);log('grid',W,H,'height',HG.min(),HG.max())
pickle.dump(dict(x0=gx[0],n0=gn[0],w=W,h=H,s=gs,y=HG.astype(np.float32),wm=WM.astype(np.float32),wet=wet,fjord=fjord,box=(X0,N0,X1,N1)),open('data/wide/base.pkl','wb'))
# ---- the street graph: data/streets.py itself on the wide map, within a rim of 250 m that is seen but not driven
src=open('data/streets.py').read();PB=[X0+250,X1-250,N0+250,N1-250];n=0
def sub(a,b):
    global src;assert src.count(a)==1,(a,src.count(a));src=src.replace(a,b)
sub("D=json.load(open('data/raw.json'));","");sub("X0,X1,N0,N1=-2200,2260,-1840,1880","X0,X1,N0,N1=%g,%g,%g,%g"%(PB[0],PB[1],PB[2],PB[3]));sub("open('assets/streets.json','w')","open('data/wide/streets.json','w')")
exec(compile(src,'data/streets.py (wide)','exec'),{'D':D,'__name__':'streets'})
J=json.load(open('data/wide/streets.json'));O=json.load(open('assets/streets.json'));J['dk']=O['dk'];log('graph',os.path.getsize('data/wide/streets.json'))
json.dump(J,open('data/wide/streets.json','w'),separators=(',',':'),ensure_ascii=False)
