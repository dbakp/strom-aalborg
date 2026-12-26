# The wide town, block by block (a block is 2 x 2 tiles of 792 m): streets, houses, walls for the drive, ground pictures and things. Writes assets/w/<i>_<j>.png (data/pngwrap.py), read by js/tilework.js.
# The generators are those of the middle of the town: data/net.py, data/streets_mesh.py and the houses of data/city.py are run as they are on another piece of the map, so whatever changes there changes here.
# python3 data/tiles.py [all | <i> <j> ...]   blocks; needs data/wide.py, data/wide_base.py and the files data/all.sh leaves (net.bin, drawn.bin, world.json, things.json, assets/solid.png, ground_*.png). JOBS=2
import json,math,os,pickle,random,struct,sys,time,ctypes,numpy as np,cv2,shapely
from shapely.geometry import LineString,Point,Polygon,box
from shapely.ops import unary_union,polygonize
from shapely.strtree import STRtree
from scipy.spatial import cKDTree
sys.path.insert(0,'data');T0=time.time();log=lambda *a:print('%6.1f'%(time.time()-T0),*a,flush=True)
MT=json.load(open('data/wide/meta.json'));GX,GN,TS=MT['gx'],MT['gn'],MT['ts'];SUB=396.;CORE=MT['core'];BLK=2*TS;RT={k:np.array(v) for k,v in json.load(open('data/route.json')).items()};RP=cKDTree(np.vstack([r[::4] for r in RT.values()]))
KEEP=480. # houses of the middle: cells of 300 m whose middle lies nearer than this to a race are drawn from assets/city.png in free drive too, the others come with the tiles, with all their sheds and corners
ccell=lambda x,n:(int((x+2400)//300),int((2100-n)//300))
def kept(k): return RP.query((k[0]*300-2250.,1950.-k[1]*300))[0]<KEEP
INNER=(-1944.,-1548.,2016.,1620.) # as in data/wide.py
incore=lambda x,n:CORE[0]<=x<CORE[2] and CORE[1]<=n<CORE[3]
def segment(s,a,b): i=s.index(a);return s[i:s.index(b,i)]
def patch(s,L):
    for a,b in L:
        assert s.count(a)>=1,'not found any more: '+a[:80];s=s.replace(a,b)
    return s
SRC={f:open('data/'+f+'.py').read() for f in('net','streets_mesh','city')}
# ---------------------------------------------------------------- packing, as in data/pack.py
class Pack:
    def __init__(s): s.head=[];s.parts=[]
    def add(s,name,arr,t,**o): s.head.append({'k':name,'t':t,'n':int(arr.size),**o});s.parts.append(arr.tobytes())
    def back(s,name,c,K=8):
        c=c.astype(np.int64);code=np.full(len(c),K,np.uint8)
        for k in range(K,0,-1): m=np.zeros(len(c),bool);m[k:]=c[k:]==c[:-k];code[m]=k-1
        d=(c-np.r_[0,c[:-1]])[code==K];s.add(name,np.concatenate([code,pl(d.astype('<i2')).ravel()]),'bk',c=len(c),K=K)
    def same(s,name,A):
        A=A.copy().view(np.uint8).reshape(len(A),-1);ch=np.r_[True,(A[1:]!=A[:-1]).any(1)] if len(A) else np.zeros(0,bool);S=A[ch];s.add(name,np.concatenate([np.packbits(ch,bitorder='little'),S.T.copy().ravel()]),'rw',c=len(A),w=A.shape[1])
    def high(s,name,ix,runs):
        H=[];o=0
        for l in runs:
            q=ix[o:o+l];o+=l
            if l: H.append(np.maximum.accumulate(np.r_[-1,q])[:-1]+1-q)
        d=np.concatenate(H) if H else np.zeros(0,int);big=d[d>254];s.add(name,np.concatenate([np.minimum(d,255).astype(np.uint8),pl(big.astype('<u4')).ravel()]),'hi',c=len(d),r=[int(r) for r in runs])
    def delta(s,name,a): s.add(name,pl(np.diff(a.astype(np.int64),prepend=0).astype('<i2')),'d16')
    def delta32(s,name,a): s.add(name,pl(np.diff(a.astype(np.int64),prepend=0).astype('<i4')).ravel(),'d32')
    def write(s,meta,path):
        import pngwrap
        J=json.dumps({'arrays':s.head,**meta},separators=(',',':')).encode();J+=b' '*(-len(J)%4);raw=struct.pack('<I',len(J))+J+b''.join(s.parts);pngwrap.wrap(raw,path);return len(raw)
pl=lambda a:np.frombuffer(a.tobytes(),np.uint8).reshape(-1,a.dtype.itemsize).T.copy()
# ---------------------------------------------------------------- height
BS=pickle.load(open('data/wide/base.pkl','rb'))
def H(x,y):
    B=BS;u=np.clip((np.asarray(x,float)-B['x0'])/B['s'],0,B['w']-1.001);v=np.clip((B['n0']-np.asarray(y,float))/B['s'],0,B['h']-1.001);i=u.astype(int);j=v.astype(int);a=u-i;b=v-j;h=B['y'];return (h[j,i]*(1-a)+h[j,i+1]*a)*(1-b)+(h[j+1,i]*(1-a)+h[j+1,i+1]*a)*b
pts=lambda p:np.array(p,float).reshape(-1,2)/10
STONE=('sett','cobblestone','paving_stones','unhewn_cobblestone')
# a sliver that trips the geometry library: the same cut once more on a grid of two millimetres
from shapely.geometry.base import BaseGeometry
def _sure(nm):
    f=getattr(BaseGeometry,nm)
    def g(a,b,*k,**o):
        try: r=f(a,b,*k,**o);return Polygon() if r is None else r
        except shapely.errors.GEOSException: r=getattr(shapely,nm)(shapely.make_valid(a),shapely.make_valid(b),grid_size=.002);return Polygon() if r is None else r
    setattr(BaseGeometry,nm,g)
for _n in('difference','intersection'): _sure(_n)
def deck_(D): # streets on stilts are known by hand, in the middle of the town only
    import decks
    if any(e['g'].get('bridge')=='yes' and any(shapely.box(*b).buffer(30).intersects(LineString(pts(e['p']))) for _,b,*_ in decks.SITES) for e in D['h'] if e['t']=='w' and 'p' in e and len(e['p'])>3): return decks.build(D)
    return dict(rest={},bank=Polygon(),out=Polygon())
def safe(f,x,y): # a sliver that trips the geometry library: the same tile with another rim round it
    for m in(9.,9.37,10.13,8.21,11.7,7.3):
        try: return f(x,y,m)
        except shapely.errors.GEOSException as e: err=e
    raise err
def run_net(D,bx,bn):
    """data/net.py on this block. bx, bn: its north-west corner"""
    f=BS['fjord'];B=box(bx-400,bn-BLK-400,bx+BLK+400,bn+400);wet=unary_union([p.intersection(B) for p in f]) if f else Polygon()
    s=patch(SRC['net'],[("D=json.load(open('data/raw.json'));",''),('from multiprocessing import Pool\n',''),
        ("XY=[(x,y) for y in np.arange(2016-TILE,-2100,-TILE) for x in np.arange(-2340,2400,TILE)]",'XY=[(%r+i*TILE,%r-(j+1)*TILE) for j in range(4) for i in range(4)]'%(bx,bn)),
        ('with Pool(2) as p_: TL=p_.map(job,XY,4)','TL=[SAFE_(tile,*a) for a in XY]'),
        ("pickle.dump(O,open('data/net.bin','wb'))",'pass'),('DK=decks.build(D)','DK=DECK_(D)')])
    a=s.index('coast=[LineString');b=s.index('buf=lambda q,w,cap');s=s[:a]+'FJ=WET_\n'+s[b:]
    ns={'D':D,'WET_':wet,'DECK_':deck_,'SAFE_':safe,'__name__':'net','print':lambda *a,**k:None};exec(compile(s,'data/net.py (block)','exec'),ns);return ns['O'],ns['W'],ns['PS']
def run_mesh(O,bx,bn):
    s=segment(SRC['streets_mesh'],'import pickle','# the streets above the land');s=patch(s,[("O=pickle.load(open('data/net.bin','rb'));",''),('GX,GN,G,K=-2340.,2016.,12.,33','GX,GN,G,K=%r,%r,12.,33'%(bx,bn)),('NX=math.ceil(4740/n);NY=math.ceil(3996/n)','NX=NY=4')])
    if not O['paint']: O['paint']=[]
    if not O['way']: return []
    ns={'O':O,'__name__':'mesh'};exec(compile(s,'data/streets_mesh.py (block)','exec'),ns);return ns['out']
# ---------------------------------------------------------------- houses: the very code of data/city.py, with this block's map, heights and pictures
def run_city(D,NET,PS_,bx,bn,mine,pad=150.):
    src=SRC['city'];import re
    head=segment(src,'import json,math','# ---------- region of the detailed ground picture')
    head=patch(head,[("D=json.load(open('data/raw.json'));RT={k:np.array(v) for k,v in json.load(open('data/route.json')).items()}",'')])
    px_=segment(src,'def px(p)','# ---------- height of the land')
    prep=patch(segment(src,'# ---------- buildings ----------','# ---------- tracks: height'),[("b['d']=trT.query(b['c'])[0];d=b['d0']=trO.query(b['c'])[0];","b['d']=d=b['d0']=NEAR_;"),("WX,WN=-2700.,2300.;WQ=np.zeros((9200,10800),np.uint8)","WX,WN=BX_-200,BN_+200;WQ=np.zeros((3968,3968),np.uint8)"),("0,9199)","0,3967)"),("0,10799)","0,3967)"),("json.dump({'drawn':len(B)",'(lambda *a:0)({\'drawn\':len(B)'),(",open('data/kept.json','w'))",')'),
        ("KT=cKDTree(np.array(kp));kv=np.array(kv)","KT=cKDTree(np.array(kp+[(1e6,1e6)]*5));kv=np.array(kv+[1.6]*5)"),("range(int(-2500//150),int(2900//150)+1)","range(int((BX_-400)//150),int((BX_+BLK_+400)//150)+1)"),("i_*150,-2300,i_*150+150,2300)","i_*150,BN_-BLK_-450,i_*150+150,BN_+450)"),("range(int(-2300//150),int(2300//150)+1)","range(int((BN_-BLK_-450)//150),int((BN_+450)//150)+1)")])
    wall=patch(segment(src,'# ---------- walls and roofs ----------','# ---------- lamps, trees, signals'),[("    rnd.new(b['new']);p=b['p'];g=b['g']","    if not MINE_(b): continue\n    rnd.new(b['new']);rnd.g.seed(bi*7919+17);p=b['p'];g=b['g']"),
        ("    k=(int((c[0]+2400)//300),int((2100-c[1])//300))","    k=(int((c[0]-BX_)//396),int((BN_-c[1])//396))"),("pickle.dump({'houses':DRAWN,'gates':[p_ for i_,p_ in enumerate(PSC)]},open('data/drawn.bin','wb'));json.dump(CHK,open('data/roofcheck.json','w'))","pass"),
        ("(c_[0]+2400)%300)/37.5","(c_[0]-BX_)%396)/49.5"),("(2100-c_[1])%300)/37.5","(BN_-c_[1])%396)/49.5"),('x0c,z0c=-2400+k[0]*300,-2100+k[1]*300','x0c,z0c=BX_+k[0]*396,-BN_+k[1]*396'),('(x0c+bx_*37.5,z0c+bz_*37.5)','(x0c+bx_*49.5,z0c+bz_*49.5)'),('XY_[d_][0]-37.5','XY_[d_][0]-49.5'),('XY_[d_][1]-37.5','XY_[d_][1]-49.5'),("a['p'][:,0]=np.round(P_[:,0]/.08)","a['p'][:,0]=np.round((P_[:,0]-OX_(k))/.08)"),("a['p'][:,2]=np.round(P_[:,2]/.08)","a['p'][:,2]=np.round((P_[:,2]-OZ_(k))/.08)"),("meta.append({'v':vb","meta.append({'kk':k,'v':vb"),(";open('data/city_v.bin','wb').write(buf);open('data/city_i.bin','wb').write(ib)",'')])
    wall=patch(wall,[("if RF is not None and ov>=.3:","if RF is not None and ov>=.3 and 'far' not in b:"),("seen_=wclass(a_,b_,o,L);","seen_=0;")]) # (balconies of the wide town stay plain: where they stand is written in metres from the middle)
    a=wall.index("for k_,p_,l_ in(('spritten'");b=wall.index('buf=bytearray()');wall=wall[:a]+wall[b:]
    SZ=BLK+2*pad;PX=.75;M=int(round(SZ/PX/2))*2;ns={'D':D,'RT':RT,'__name__':'city'};exec(compile(head,'data/city.py (block, head)','exec'),ns)
    ns.update(log=lambda *a:None,X0=bx-pad,N1=bn+pad,SZ=SZ,M=M,PX=PX,H=H,NET=NET,BX_=bx,BN_=bn,BLK_=BLK,NEAR_=150.,MINE_=mine,OX_=lambda k:bx+k[0]*396+198,OZ_=lambda k:-(bn-k[1]*396-198));z=np.zeros((M,M),np.uint8);ns.update(a=np.zeros(0,np.uint8),road=z,pave=z,wat=z,rt=None)
    exec(compile(px_,'data/city.py (block, pictures)','exec'),ns);exec(compile(prep,'data/city.py (block, houses)','exec'),ns);wc=compile(wall,'data/city.py (block, walls)','exec');exec(wc,ns)
    # the same houses once more for the far view: no sheds, plain outlines, no eaves, chimneys or dormers. Same dice for every house, so colour, style and roof are the same
    from shapely import affinity
    R=ns['R_'];B2=[]
    for b in ns['B']:
        b=dict(b,d=900.,d0=900.,far=1)
        if b['a']>=45 and mine(b) and not b['pas']:
            q=b['p'].simplify(1.1);q=q if q.is_valid and q.geom_type=='Polygon' and q.area>.7*b['p'].area else b['p']
            if b['a']<420:
                o=q.minimum_rotated_rectangle
                if o.area>1 and b['p'].area/o.area>.7: k=math.sqrt(b['p'].area/o.area);q=affinity.scale(o,k,k)
            b['p']=q
        B2.append(b)
    n2=dict(ns,B=B2,MINE_=lambda b:b['a']>=45 and mine(b));exec(wc,n2);ns['FAR_']={k:n2[k] for k in('buf','ib','meta')};return ns
# ---------------------------------------------------------------- one block
def pieces(L):
    for g in L:
        for p in shapely.get_parts(g):
            if p.geom_type=='Polygon' and not p.is_empty: yield p
class Pic: # a picture of the block with a rim
    def __init__(s,bx,bn,pad,px): s.x0=bx-pad;s.n1=bn+pad;s.px=px;s.m=int(round((BLK+2*pad)/px))
    def new(s,t=np.uint8): return np.zeros((s.m,s.m),t)
    def q(s,p): return np.round(np.c_[(p[:,0]-s.x0)/s.px-.5,(s.n1-p[:,1])/s.px-.5]*16).astype(np.int32)
    def fill(s,im,L,v=255):
        for p in pieces(L): cv2.fillPoly(im,[s.q(np.array(p.exterior.coords))]+[s.q(np.array(i.coords)) for i in p.interiors],v,cv2.LINE_8,4)
    def line(s,im,q,w,v=255):
        q=s.q(np.asarray(q,float))
        for a,b in zip(q,q[1:]): cv2.line(im,tuple(int(c) for c in a),tuple(int(c) for c in b),v,max(1,int(math.ceil(w/s.px))),cv2.LINE_8,4)
    def ij(s,x,n): return int((s.n1-n)/s.px),int((x-s.x0)/s.px)
    def at(s,im,x,n):
        j,i=s.ij(x,n);return im[j,i] if 0<=j<s.m and 0<=i<s.m else 0
def polys(e):
    if 'p' in e:
        q=pts(e['p'])
        if len(q)<4: return []
        g=Polygon(q)
    elif e.get('m'):
        o=[LineString(pts(m['p'])) for m in e['m'] if m['r']!='inner' and len(m['p'])>=4]
        if not o: return []
        g=unary_union(list(polygonize(unary_union(o))))
        for m in e['m']:
            if m['r']=='inner' and len(m['p'])>=8: h=Polygon(pts(m['p']));g=g.difference(h if h.is_valid else h.buffer(0))
    else: return []
    if not g.is_valid: g=g.buffer(0)
    return [p for p in shapely.get_parts(g) if p.geom_type=='Polygon' and p.area>2]
_core={}
def corefiles():
    if not _core:
        _core['solid']=cv2.imread('assets/solid.png',0);_core['a']=cv2.imread('assets/ground_a.png')[:,:,:3];_core['b']=cv2.imread('assets/ground_b.png',cv2.IMREAD_UNCHANGED)[:,:,:3];_core['dr']=pickle.load(open('data/drawn.bin','rb'));T=json.load(open('data/things.json'));_core['th']=cKDTree(np.array([(t[0],-t[1]) for k in('trees','lamps','park') for t in T[k]]))
        _core['ht']=STRtree(_core['dr']['houses'])
    return _core
PICBOX=(-1650.,-1950.,1422.,1122.) # what the ground picture of the middle covers
def block(bi,bj):
    t0=time.time();bx=GX+2*bi*TS;bn=GN+2*(bj+1)*TS # north-west corner
    D=json.load(open(f'data/wide/b_{bi}_{bj}.json'));tiles=[(2*bi+i,2*bj+j) for j in(1,0) for i in(0,1) if MT['tiles'][0]<=2*bi+i<MT['tiles'][2] and MT['tiles'][1]<=2*bj+j<MT['tiles'][3]]
    hascore=any(incore(GX+(i+.5)*TS,GN+(j+.5)*TS) for i,j in tiles)
    for e in D['b']: # the names of the sights belong to the middle of the town
        g=e['g'];c=pts(e['p'])[0] if 'p' in e else pts(e['m'][0]['p'])[0] if e.get('m') else None
        if c is None or not incore(*c): g.pop('name',None)
        if g.get('building')=='train_station' and (c is None or np.hypot(c[0]+215,c[1]+950)>420): g['building']='public'
    hem=[p for n in D['n'] if n['g'].get('landuse')=='residential' for p in polys(n)];HT=STRtree(hem) # a villa that the map does not count the floors of: two in three have one floor and a roof to live under
    for e in D['b']:
        g=e['g']
        if 'p' not in e or 'building:levels' in g or 'height' in g or g.get('building') not in('house','detached','yes','bungalow','semidetached_house','terrace') or len(e['p'])<8: continue
        q=pts(e['p']);a=abs(cv2.contourArea(q.astype(np.float32)))
        if 45<a<(300 if g['building']!='yes' else 230) and (g['building']!='yes' or any(hem[k].contains(Point(q.mean(0))) for k in HT.query(Point(q.mean(0))))): g['building:levels']='1' if (e['i']*2654435761>>7)%100<(66 if a<190 else 50) else '2'
    cf=f'data/wide/c_{bi}_{bj}.bin';old=pickle.load(open(cf,'rb')) if os.environ.get('CACHE') and os.path.exists(cf) else {} # CACHE=1: streets and houses as they were made last time, only the ground and the things anew. CACHE=net: only the streets
    if old: NET,WAYS,PS,MESH=old['net']
    else: NET,WAYS,PS=run_net(D,bx,bn);log(bi,bj,'streets %.0f s'%(time.time()-t0));MESH=run_mesh(NET,bx,bn)
    def mine(b):
        x,n=b['c']
        if not(bx<=x<bx+BLK and bn-BLK<=n<bn): return False
        return not(incore(x,n) and kept(ccell(x,n)))
    t1=time.time()
    if old and os.environ['CACHE']!='net': C=old['city']
    else:
        C=run_city(D,NET,PS,bx,bn,mine);C={k:C[k] for k in('DRAWN','PSC','meta','FAR_','buf','ib')}|{'B':[{k:b[k] for k in('c','p','a','k','fl','eave','min')} for b in C['B']]};pickle.dump({'net':({k:v for k,v in NET.items() if k!='tiles'},[(k,q,w,dict(g)) for k,q,w,g in WAYS],PS,MESH),'city':C},open(cf,'wb'))
    log(bi,bj,'houses',len(C['DRAWN']),'%.0f s'%(time.time()-t1));t1=time.time()
    houses=[p for p in C['DRAWN']];gates=list(C['PSC'])
    if hascore:
        K=corefiles();W_=box(bx-60,bn-BLK-60,bx+BLK+60,bn+60);houses+=[p for p in (K['dr']['houses'][k] for k in K['ht'].query(W_)) if incore(p.centroid.x,p.centroid.y) and kept(ccell(p.centroid.x,p.centroid.y))]
    around=[b['p'] for b in C['B'] if not mine(b) and not incore(*b['c']) and b['min']<=2.2] # neighbours beyond the rim of this block
    houses+=around
    # ---- walls for the drive (data/solid.py): half a metre a dot, then a distance every two metres
    P=Pic(bx,bn,60.,.5);im=P.new();P.fill(im,houses);P.fill(im,gates,0);raw=im.copy();pv=P.new()
    for n in('asphalt','sett','service','cycle','slab','square','gravel','path'): P.fill(pv,NET[n])
    im=cv2.morphologyEx(im,cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(11,11)));im[(pv>0)&(raw==0)]=0
    wa=P.new();P.fill(wa,[BS['wet'].intersection(box(bx-60,bn-BLK-60,bx+BLK+60,bn+60))])
    for n in('asphalt','sett','service','cycle','slab','square'): P.fill(wa,NET[n],0)
    if hascore: pass
    blk=((im>0)|(wa>0)).astype(np.uint8)*255;sd=(cv2.distanceTransform(255-blk,cv2.DIST_L2,5)-cv2.distanceTransform(blk,cv2.DIST_L2,5))*P.px
    if blk.max()==0: sd[:]=9
    o=cv2.resize(sd.astype(np.float32),(P.m//4,P.m//4),interpolation=cv2.INTER_AREA);CC=P.new()
    for n in('asphalt','sett','service'): P.fill(CC,NET[n],1)
    P.fill(CC,gates,1);yy,xx=np.nonzero((CC>0)&(sd<3.4)&(blk==0))
    if len(yy):
        tg=np.minimum(sd[yy,xx]-.18,2.4);u=(xx+.5)/4-.5;v=(yy+.5)/4-.5;i=np.clip(u.astype(int),0,P.m//4-2);j=np.clip(v.astype(int),0,P.m//4-2);a=(u-i).astype(np.float32);b=(v-j).astype(np.float32)
        for it in range(16):
            r=(o[j,i]*(1-a)+o[j,i+1]*a)*(1-b)+(o[j+1,i]*(1-a)+o[j+1,i+1]*a)*b;m=r<tg-.05
            if m.sum()<5: break
            for dj,di,w in((0,0,(1-a)*(1-b)),(0,1,a*(1-b)),(1,0,(1-a)*b),(1,1,a*b)): np.maximum.at(o,(j[m]+dj,i[m]+di),o[j[m]+dj,i[m]+di]+(tg[m]-r[m])*w[m]*.9)
    sol=np.clip(128+o*10,98,216).round().astype(np.uint8)
    if hascore: # in the middle the walls stay as they are, but for the cells whose houses come with the tiles
        S0=K['solid'];X=P.x0+(np.arange(P.m//4)+.5)*2;N=P.n1-(np.arange(P.m//4)+.5)*2;gi=np.round((X+2399)/2).astype(int);gj=np.round((-N+2047)/2).astype(int);ok=(gi>=0)&(gi<2400);oj=(gj>=0)&(gj<2048);old=np.full(sol.shape,255,np.uint8);old[np.ix_(oj,ok)]=S0[np.ix_(gj[oj],gi[ok])]
        cx,cn=np.meshgrid(X,N);inc=(cx>=CORE[0])&(cx<CORE[2])&(cn>=CORE[1])&(cn<CORE[3]);kc=np.zeros(sol.shape,bool)
        for a in range(int((X[0]+2400)//300),int((X[-1]+2400)//300)+1):
            for b in range(int((2100-N[0])//300),int((2100-N[-1])//300)+1):
                if kept((a,b)): kc|=((cx+2400)//300==a)&((2100-cn)//300==b)
        kc&=inc;safe=cv2.erode(kc.astype(np.uint8),np.ones((21,21),np.uint8),borderValue=1)>0;sol=np.where(safe,old,np.where(inc,np.minimum(old,sol),sol)).astype(np.uint8)
    free=lambda x,n:(float(sol[int(np.clip((P.n1-n)/2,0,sol.shape[0]-1)),int(np.clip((x-P.x0)/2,0,sol.shape[1]-1))])-128)/10
    # ---- the ground (data/city.py): water, green, streets, yards, openness, lamp light
    G=Pic(bx,bn,150.,.75);road,green,wat,pave,yard=[G.new() for _ in range(5)];G.fill(wat,[BS['wet'].intersection(box(bx-150,bn-BLK-150,bx+BLK+150,bn+150))])
    A_=lambda im,test,v=255:[G.fill(im,polys(n),v) for n in D['n'] if test(n['g'])]
    A_(yard,lambda g:g.get('landuse') in('residential','allotments'));A_(yard,lambda g:g.get('landuse') in('commercial','retail','industrial','railway'),0)
    fields=lambda g:g.get('landuse') in('farmland','farmyard','orchard') or g.get('natural')=='wetland'
    A_(green,lambda g:g.get('leisure') in('park','garden','pitch','golf_course','sports_centre','nature_reserve') or g.get('landuse') in('grass','forest','cemetery','recreation_ground','meadow','flowerbed','greenery','religious','brownfield','village_green') or g.get('natural') in('wood','scrub','grassland','shrubbery','heath') or fields(g))
    hardland=G.new();A_(hardland,lambda g:g.get('landuse') in('commercial','retail','industrial','railway','residential','construction','military','education') or g.get('amenity') in('school','university','hospital','parking') or g.get('aeroway')=='apron')
    green[(hardland==0)]=255 # open country: grass, not gravel
    A_(pave,lambda g:g.get('amenity')=='parking' or g.get('man_made') in('pier','quay','courtyard') or g.get('aeroway') in('apron','runway','taxiway'));green[pave>0]=0
    for n,im_ in(('asphalt',road),('sett',road),('service',road),('slab',pave),('square',pave),('cycle',pave)): G.fill(im_,NET[n])
    for n in('asphalt','sett','service'):
        for p in pieces(NET[n]):
            if len(p.exterior.coords)<60 and p.area<3000: G.fill(road,[Polygon(p.exterior)])
    green[pave>0]=0;yard[green>0]=0;fpm=G.new();G.fill(fpm,houses);road[wat>0]=0;green[(road>0)|(fpm>0)]=0;hr=G.new(np.float32) # heights of the houses, 1.5 m a dot
    hr=np.zeros((G.m//2,G.m//2),np.float32)
    for b in C['B']: cv2.fillPoly(hr,[G.q(np.array(b['p'].exterior.coords))//2],float(b['eave']+1.5),cv2.LINE_8,4)
    TH=things(D,NET,WAYS,C,G,road,green,yard,wat,fpm,pave,free,bx,bn,hascore);LL=TH['lamps']
    lib=ctypes.CDLL('data/raster.so');fp=lambda a:a.ctypes.data_as(ctypes.POINTER(ctypes.c_float));n2=G.m//2;ao=np.zeros_like(hr);lib.ao(fp(hr),n2,ctypes.c_float(1.5),fp(ao),20,17);La=np.array([[(l[0]-G.x0)/1.5,(G.n1-l[1])/1.5,8.,1.] for l in LL+TH['lamp0']],np.float32).reshape(-1,4);lt=np.zeros_like(hr)
    if len(La): lib.lamps(fp(hr),n2,ctypes.c_float(1.5),fp(np.ascontiguousarray(La)),len(La),ctypes.c_float(30),fp(lt))
    def sdf(m,cl=12.): return np.clip(cv2.distanceTransform(m,cv2.DIST_L2,5)-cv2.distanceTransform(255-m,cv2.DIST_L2,5),-cl/.75,cl/.75)*.75 if m.max()>0 else np.full(m.shape,-cl)
    def enc(m): # three metres a dot
        s=sdf(m);s=cv2.GaussianBlur(np.clip(s,-8,8).astype(np.float32),(0,0),1.7);return np.clip(127.5+cv2.resize(s,(G.m//4,G.m//4),interpolation=cv2.INTER_AREA)/8*127.5,0,255).astype(np.uint8)
    down=lambda f:cv2.resize(cv2.GaussianBlur(f.astype(np.float32),(0,0),1.),(G.m//4,G.m//4),interpolation=cv2.INTER_AREA)
    ga=np.dstack([enc(road),enc(green),enc(wat)]);gb=np.dstack([np.round(np.clip(np.sqrt(down(lt)/2)*255,0,255)/3)*3,np.clip(np.round(down(ao)*32)*8-1,0,255),np.clip(down(cv2.resize(((yard>0)&(pave==0)).astype(np.float32),(n2,n2),interpolation=cv2.INTER_AREA))*255,0,255)]).astype(np.uint8) # red, green, blue as the shader reads them
    if hascore: # the middle has its own pictures
        gx=G.x0+(np.arange(G.m//4)+.5)*3;gn_=G.n1-(np.arange(G.m//4)+.5)*3;x0,n0,x1,n1=PICBOX;w=lambda v,a,b:np.clip(np.minimum(v-a,b-v)/24,0,1);f=(w(gx,x0,x1)[None,:]*w(gn_,n0,n1)[:,None])[:,:,None]
        for q_,k_ in((ga,'a'),(gb,'b')):
            I=K[k_][:,:,::-1].astype(np.float32);I=cv2.resize(I,(1024,1024),interpolation=cv2.INTER_AREA);mx,my=np.meshgrid(((gx-x0)/3-.5).astype(np.float32),((n1-gn_)/3-.5).astype(np.float32));q_[:]=(cv2.remap(I,mx,my,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)*f+q_*(1-f)).round()
    # ---- one file a tile
    DT=[('p','<i2',3),('s','<u2'),('uv','<u2',2),('n','i1',4),('m','u1',4),('c','u1',4)];LOD=[(L_['meta'],np.frombuffer(bytes(L_['buf']),dtype=DT),np.frombuffer(bytes(L_['ib']),'<u4').astype(np.int64)) for L_ in(C,C['FAR_'])];res=[]
    for ti,tj in tiles:
        tx=GX+ti*TS;tn=GN+(tj+1)*TS;ci=int(round((tx-bx)/SUB));cj=int(round((bn-tn)/SUB));core_=incore(tx+TS/2,tn-TS/2);pk=Pack()
        near=None
        for lod in(1,0): # the plain houses go with everything else, the full ones in a file of their own that is only asked for from near
            P_=pk if lod else Pack();cells=[];vs=[];ii=[];mt,V,IX=LOD[lod]
            for m in mt:
                if not(ci<=m['kk'][0]<ci+2 and cj<=m['kk'][1]<cj+2): continue
                ix=IX[m['i']:m['i']+m['c']];u,f=np.unique(ix,return_index=True);o_=u[np.argsort(f)];r=np.zeros(m['n'],np.int64);r[o_]=np.arange(len(o_));vs.append(V[m['v']:m['v']+m['n']][o_]);ii.append(r[ix]);cells.append({'x':bx+m['kk'][0]*396+198,'z':-(bn-m['kk'][1]*396-198),'n':m['n'],'c':m['c'],'f':m['f'],'b':m['b'],**({} if lod else {q_:m[q_] for q_ in 'egmk'})})
            if cells:
                v=np.concatenate(vs)
                for k,d in(('px',v['p'][:,0]),('py',v['p'][:,1]),('pz',v['p'][:,2]),('u',v['uv'][:,0].astype(np.int32)),('v',v['uv'][:,1].astype(np.int32))): P_.back(k,d)
                for k,c in(('N',3),('M',4),('C',4)): P_.same(k,v[k.lower()][:,:c])
                P_.high('i',np.concatenate(ii),[c['c'] for c in cells])
            if lod: far=cells
            else: near=(P_,cells)
        cells=far
        st=[c for c in MESH if tx<=c['x']<tx+TS and tn-TS<=-c['z']<tn and not(INNER[0]<c['x']<INNER[2] and INNER[1]<-c['z']<INNER[3])] # the streets of the middle are in assets/city.png
        if st:
            for k in('px','pz'): pk.back('s'+k,np.concatenate([c[k] for c in st]),4)
            for k in('t','a','n'): pk.add('s'+k,np.concatenate([c[k] for c in st]),'u8')
            pk.high('si',np.concatenate([c['i'] for c in st]).astype(np.int64),[c['nc'] for c in st]);pk.delta('sy',np.concatenate([np.round(H(c['px']*.02+c['x'],-(c['pz']*.02+c['z']))*100).astype(np.int64) for c in st]))
        j0=int(round((P.n1-tn)/2));i0=int(round((tx-P.x0)/2));q=sol[j0-1:j0+397,i0-1:i0+397].astype(np.int16);pk.add('solid',np.diff(np.diff(q,axis=1,prepend=0),axis=0,prepend=0).astype(np.uint8),'u8')
        j0=int(round((G.n1-tn)/3));i0=int(round((tx-G.x0)/3))
        for n_,q_ in(('ga',ga),('gb',gb)): pk.add(n_,np.diff(q_[j0:j0+264,i0:i0+264].astype(np.int16),axis=1,prepend=0).astype(np.uint8).transpose(2,0,1),'u8') # red, green, blue one after another, each dot less the one before it
        cnt={}
        for k,sc in(('trees',(10,10,10,1)),('lamps',(10,10,1000,1)),('park',(10,10,1000,1,1)),('walls',(10,10,10,10,1,100)),('bays',(10,10,1000,1,1))):
            L=[t for t in TH[k] if tx<=t[0]<tx+TS and tn-TS<=t[1]<tn];cnt[k]=len(L);a=np.array(L,float).reshape(-1,len(sc));a=a.copy()
            if k=='walls': a[:,2]-=tx+TS/2;a[:,3]=-(a[:,3]-(tn-TS/2))
            if len(a): a[:,1]=-(a[:,1]-(tn-TS/2));a[:,0]-=tx+TS/2;a=a[np.lexsort((a[:,0],a[:,1]//40))]
            pk.add(k,pl(np.round(a*sc).astype('<i2')).ravel(),'i16',w=len(sc))
        quay=[]
        if not core_:
            W_=BS['wet'].intersection(box(tx-5,tn-TS-5,tx+TS+5,tn+5))
            for g in pieces([W_]):
                for r in [g.exterior,*g.interiors]:
                    c=np.array(r.simplify(.4).coords)
                    for a,b in zip(c,c[1:]):
                        m=(a+b)/2
                        if tx<=m[0]<tx+TS and tn-TS<=m[1]<tn and not(abs(a[0]-b[0])<.01 and min(abs(a[0]-tx+5),abs(a[0]-tx-TS-5))<.01) and not(abs(a[1]-b[1])<.01 and min(abs(a[1]-tn-5),abs(a[1]-tn+TS+5))<.01): quay.append([round(float(v_),1) for v_ in(a[0],-a[1],b[0],-b[1])])
        os.makedirs('assets/w',exist_ok=True);path=f'assets/w/{ti}_{tj}.png';nn=path.replace('.png','n.png');nb=0
        if near[1]: near[0].write(dict(i=ti,j=tj,cells=near[1]),nn);nb=os.path.getsize(nn)
        elif os.path.exists(nn): os.remove(nn)
        raw_=pk.write(dict(i=ti,j=tj,cells=cells,streets=[[c['x'],c['z'],int(c['nv']),int(c['ni']),int(c['road']),int(c['nr']),int(c['nc'])] for c in st],quay=quay,near=nb,core=int(core_)),path)
        res.append((ti,tj,os.path.getsize(path),raw_,nb,sum(c['c'] for c in near[1])//3,sum(c['c'] for c in cells)//3,sum(int(c['ni']) for c in st)//3,cnt))
    pickle.dump(dict(gates=[[round(float(v),1) for v in(p['q'][0][0],-p['q'][0][1],p['q'][-1][0],-p['q'][-1][1],p['w'])]+[round(float(H(*p['q'].mean(0)))+p['top'],2)] for p in PS if bx<=p['q'][0][0]<bx+BLK and bn-BLK<=p['q'][0][1]<bn],houses=[p for p in C['DRAWN']],psc=gates,res=res,road=[shapely.simplify(unary_union([g for n in('asphalt','sett','service') for g in NET[n]]),.05)]),open(f'data/wide/o_{bi}_{bj}.bin','wb'))
    log(bi,bj,'done in %.0f s'%(time.time()-t0),[(r[0],r[1],'%d + %d kB'%(r[2]/1000,r[4]/1000),*r[5:]) for r in res]);return res
from things import things
if __name__=='__main__':
    a=sys.argv[1:] or ['all'];cv2.setNumThreads(1);i0,j0,i1,j1=MT['tiles']
    if a==['all']: L=[(i,j) for j in range(j0//2,(j1+1)//2) for i in range(i0//2,(i1+1)//2)];L.sort(key=lambda b:math.hypot(b[0]-1.,b[1]+1.5))
    else: L=[(int(x),int(y)) for x,y in zip(a[::2],a[1::2])]
    L=[b for b in L if os.path.exists('data/wide/b_%d_%d.json'%b)]
    if os.environ.get('SKIP'): L=[b for b in L if not os.path.exists('data/wide/o_%d_%d.bin'%b)]
    n=int(os.environ.get('JOBS','1'))
    def one(b): # one block that will not do does not stop the rest
        try: return block(*b)
        except Exception as e: import traceback;traceback.print_exc();log('FAILED',b,repr(e)[:200])
    if n>1:
        from multiprocessing import Pool
        with Pool(n,maxtasksperchild=6) as p: R=[p.apply_async(block,b) for b in L];[r.get() for r in R]
    else: [one(b) for b in L]
