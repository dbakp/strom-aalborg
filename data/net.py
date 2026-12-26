# The surfaces of the town as polygons, straight from OSM: carriageways at their true width, cycle tracks, pavements, pedestrian streets, paths, kerbs and paint.
# Everything in metres, x east, y north. Kept in data/net.bin (not in git): city.py draws the ground picture from it, streets_mesh.py makes the mesh the game draws. python3 data/net.py
import json,math,pickle,sys,time,numpy as np,shapely
from shapely.geometry import LineString,Point,Polygon,box
from shapely.ops import unary_union,polygonize,linemerge
from shapely.strtree import STRtree
sys.path.insert(0,'data');from widths import width,num,MAIN
T0=time.time();log=lambda *a:print('%5.1f'%(time.time()-T0),*a,flush=True)
BOX=(-2336.,-1976.,2396.,2012.);D=json.load(open('data/raw.json'));R=lambda p:np.array(p,float).reshape(-1,2)/10;FR=box(*BOX)
STREET=set(MAIN)|{'motorway_link','residential','unclassified','living_street','busway'};STONE=('sett','cobblestone','paving_stones','unhewn_cobblestone','concrete:plates')
FILL=4.5 # kerb radius at a corner
from passages import passages,corridor,indoors
PS=passages(D);IN=indoors(D,PS)
import decks
DK=decks.build(D);REST=DK['rest'] # streets above the land have their own mesh
W=[];LIMF=LineString([(-275,275),(30,802)]).buffer(17)
for h in D['h']:
    g=h['g'];k=g.get('highway')
    if h['t']!='w' or 'p' not in h or k in(None,'elevator','corridor','platform','bus_stop','construction','raceway','proposed'): continue
    if g.get('name')!='Kærlundsvej' and (g.get('tunnel') in('yes',) or (num(g.get('layer'))<0 and g.get('tunnel'))) or g.get('indoor')=='yes' or num(g.get('level'))!=0 and k!='steps': continue
    if num(g.get('layer'))>=1 and k=='service' and not g.get('bridge'): continue # decks of car parks
    if id(g) in IN: continue
    if h['g'].get('bridge') in('yes','movable') and num(g.get('layer'))>=1 and LIMF.contains(LineString(R(h['p'])) if len(h['p'])>3 else Point(0,0)): continue # on Limfjordsbroen
    q=R(h['p'])
    for q in REST.get(id(g),[q]):
        if len(q)<2 or np.hypot(*np.diff(q,axis=0).T).sum()<.3: continue
        W.append((k,q,width(g),g))
log('ways',len(W))
deck=None
try:
    B=np.array(json.load(open('data/tracks.json'))['bridge']['deck'])[:,:2];k0,k1=[int(np.hypot(*(B-np.array(e)).T).argmin()) for e in((-269,285),(24,792))] # the ramps lie on the land and are drawn with the bridge; below the bridge itself the quays go on
    deck=unary_union([LineString(B[:k0+1]).buffer(9.2,cap_style='flat'),LineString(B[k1:]).buffer(9.2,cap_style='flat')])
except Exception: pass
# water: nothing is paved on it but bridges
coast=[LineString(R(n['p'])) for n in D['n'] if n['g'].get('natural')=='coastline'];frame=box(-2560,-1990,2800,2160);ml=linemerge(unary_union(coast))
wet=[p for p in polygonize(unary_union([frame.boundary]+(list(ml.geoms) if hasattr(ml,'geoms') else [ml]))) if p.contains(Point(60,560)) or p.contains(Point(1200,250))];FJ=unary_union(wet)
buf=lambda q,w,cap='round':LineString(q).buffer(w/2,quad_segs=4,cap_style=cap)
U=lambda L:unary_union([x for x in L if not x.is_empty]) if L else Polygon()
poly=lambda g:[p for p in (g.geoms if hasattr(g,'geoms') else [g]) if p.geom_type=='Polygon' and p.area>.05]
car=[(k,q,w,g) for k,q,w,g in W if k in STREET and g.get('area')!='yes'];srv=[(k,q,w,g) for k,q,w,g in W if k in('service','track') and g.get('area')!='yes']
# closed to cars in reality (Algade, Budolfi Plads): paved like a street for walking
shut=lambda g:any(g.get(t)=='no' for t in('motor_vehicle','vehicle','motorcar'))
ped=[(k,q,w,g) for k,q,w,g in W if k=='pedestrian' and g.get('area')!='yes']
# junctions: nodes where three or more arms of streets meet
arm={}
for i,(k,q,w,g) in enumerate(car):
    for j,p in enumerate(map(tuple,q)):
        a=arm.setdefault(p,[0,0.,0,9]);a[0]+=1 if j in(0,len(q)-1) else 2;a[1]=max(a[1],w);a[2]+=1
J={p:a for p,a in arm.items() if a[0]>=3}
# where a street goes on wider or narrower the kerb runs over in a slant, not in a step
def slants():
    E={};o=[]
    for k,q,w,g in car:
        if g.get('bridge')=='yes': continue
        E.setdefault(tuple(q[0]),[]).append((np.array(q,float),w,g));E.setdefault(tuple(q[-1]),[]).append((np.array(q,float)[::-1],w,g))
    for A in E.values():
        for q,w,g in A:
            d=q[1]-q[0];d=d/(np.hypot(*d) or 1);b=w
            for q2,w2,g2 in A:
                e=q2[1]-q2[0];e=e/(np.hypot(*e) or 1)
                if q2 is not q and g2.get('name')==g.get('name') and g.get('name') and d@e<-.8: b=max(b,w2)
            if b<w+.5: continue
            L=LineString(q);l=min((b-w)*4,L.length*.9);t=np.linspace(0,l,max(2,int(l/1.5)+1));P=[L.interpolate(v) for v in t];R_=[(b+(w-b)*v/l)/2 for v in t]
            o+=[unary_union([p.buffer(r,quad_segs=4),p2.buffer(r2,quad_segs=4)]).convex_hull for p,r,p2,r2 in zip(P,R_,P[1:],R_[1:])]
    return o
SL=slants();log('slants',len(SL))
C0=U([buf(q,w) for k,q,w,g in car if g.get('bridge')!='yes' or not (g.get('name')=='Limfjordsbroen')]+SL);log('carriageways',round(C0.area))
# houses. A carriageway gives way to a house front, but keeps the room a car needs (CORE); data/city.py then cuts the few houses that stand in CORE, and opens the gateways
HS=[]
for b in D['b']:
    if 'building' not in b['g'] or b['g'].get('building') in('roof','carport','bridge','shelter') or b['g'].get('location')=='underground' or num(b['g'].get('layer'))<0: continue
    for m in [b['p']] if 'p' in b else [m['p'] for m in b.get('m',[]) if m['r']!='inner']:
        if len(m)>=8: a=Polygon(R(m));HS.append(a if a.is_valid else a.buffer(0))
HS=U(HS).difference(U([corridor(p) for p in PS]));CORE=U([buf(q,min(w,3.3)) for k,q,w,g in car+srv]+[buf(q,min(w,3.)) for k,q,w,g in ped]+[corridor(p) for p in PS if p['car']]);log('houses')
# places to turn at the end of a street
turn=U([Point(np.array(h['p'],float)/10).buffer(num(h['g'].get('diameter'),13.)/2,quad_segs=5) for h in D['h'] if h['t']=='n' and h['g'].get('highway')=='turning_circle'])
disc=U([Point(p).buffer(a[1]*.71+FILL+1,quad_segs=4) for p,a in J.items()]);fill=C0.buffer(FILL,quad_segs=3).buffer(-FILL,quad_segs=3).intersection(disc);C=U([C0,fill,turn]).buffer(.01).simplify(.12).difference(HS.buffer(.35,join_style='mitre'));C=U([C,CORE.intersection(C0)])
C=unary_union([Polygon(p.exterior,[i for i in p.interiors if Polygon(i).area>2.5]) for p in poly(C)]);log('with corners',round(C.area))
isl=[Polygon(i) for p in poly(C) for i in p.interiors if Polygon(i).area<900 and Polygon(i).buffer(-2.6).is_empty or Polygon(i).area<420]
# cycle tracks: their own ways, or beside the street where the tags say so
cy=[buf(q,w if 'width' in g else (2.2 if g.get('oneway')=='yes' else 2.6),'round') for k,q,w,g in W if k=='cycleway' and g.get('cycleway')!='crossing' and g.get('bridge')!='yes' or k=='cycleway' and g.get('bridge')=='yes' and LineString(q).length<400]
tr=[];lanes=[]
off=lambda q,d:LineString(q).offset_curve(d,join_style='mitre',mitre_limit=2)
def add(L,l,w):
    if not l.is_empty: L.append(l.buffer(w/2,quad_segs=3,cap_style='flat'))
for k,q,w,g in car:
    for s,sg in(('left',1),('right',-1)):
        v=g.get('cycleway:'+s) or g.get('cycleway:both') or g.get('cycleway')
        if v=='track': add(tr,off(q,sg*(w/2+1.15)),2.1)
        elif v=='lane': lanes.append((q,sg*(w/2-1.5)))
Y=U(cy+tr).simplify(.1);log('cycle',round(Y.area))
side=lambda g:not(g.get('sidewalk') in('no','none') or g.get('sidewalk:both') in('no','none'))
near=U([buf(q,w+(4.4 if k in('residential','living_street','unclassified') else 5.0),'flat') for k,q,w,g in car if side(g) and not k.startswith('motorway') and k!='busway' and g.get('bridge')!='yes'])
FW=[(q,num(g.get('width')) or (2.2 if g.get('footway')=='sidewalk' else 1.9),g) for k,q,w,g in W if k in('footway','path') and g.get('footway')!='crossing' and g.get('area')!='yes']
paved=lambda g:g.get('surface') in STONE+('concrete','paved','concrete:lanes') or g.get('footway')=='sidewalk'
P0=U([near]+[buf(q,w) for q,w,g in FW if paved(g)]).simplify(.12)
# pedestrian streets and squares
sq=[]
for e in D['h']+D['n']:
    g=e['g']
    if (g.get('highway')=='pedestrian' and (g.get('area')=='yes' or e['t']=='r')) or g.get('place')=='square':
        if 'p' in e and len(e['p'])>=8: a=Polygon(R(e['p']));sq.append(a if a.is_valid else a.buffer(0))
        elif e.get('m'):
            o=unary_union([LineString(R(m['p'])) for m in e['m'] if m['r']!='inner' and len(m['p'])>=4]);a=unary_union(list(polygonize(o)))
            for m in e['m']:
                if m['r']=='inner' and len(m['p'])>=8: a=a.difference(Polygon(R(m['p'])).buffer(0))
            sq.append(a)
E0=U([buf(q,max(w,6.)) for k,q,w,g in ped]+sq);EN=U([buf(q,17.) for k,q,w,g in ped if g.get('name')]);V0=U([buf(q,w) for k,q,w,g in srv]).difference(HS.buffer(.2,join_style='mitre'));V0=U([V0]+[buf(q,min(w,3.3)) for k,q,w,g in srv]+[corridor(p) for p in PS if p['car']])
F0=U([buf(q,w) for q,w,g in FW if not paved(g) and g.get('surface')!='asphalt']);A0=U([buf(q,w) for q,w,g in FW if not paved(g) and g.get('surface')=='asphalt']);stone=U([buf(q,w,'flat') for k,q,w,g in car if g.get('surface') in STONE])
I0=U([i if i.is_valid else i.buffer(0) for i in isl]);cut=unary_union([FJ.buffer(-.3),DK['bank'].buffer(-.05)]+([deck] if deck is not None else []));log('raw shapes')
def clip(g,*b):
    try: return shapely.clip_by_rect(g,*b)
    except Exception: return g.buffer(0).intersection(box(*b))
def pg(g): return g if g.geom_type in('Polygon','MultiPolygon') else shapely.MultiPolygon([q for p in shapely.get_parts(g) for q in shapely.get_parts(p) if q.geom_type=='Polygon'])
def clos(g,r): return g.buffer(r,quad_segs=1).buffer(-r,quad_segs=1)
NAMES=('asphalt','sett','cycle','slab','square','service','gravel','path','kerb','kerb2');TILE=396.
def tile(x,y,m=9.):
    cl=lambda g:(lambda c:pg(c if c.is_valid else c.buffer(0)))(clip(g,x-m,y-m,x+TILE+m,y+TILE+m));C_,Y_,P,H,E_,N_,V,F,A,st,I_,K=map(cl,(C,Y,P0,HS,E0,EN,V0,F0,A0,stone,I0,cut));uu=unary_union
    if C_.is_empty and V.is_empty and F.is_empty and A.is_empty and Y_.is_empty: return None
    Y_=Y_.difference(C_);P=clos(uu([P,Y_,C_]),.9).difference(uu([C_,Y_]))
    if not P.is_empty: P=uu([P,clos(uu([P,H]),1.7).intersection(P.buffer(3.6,quad_segs=1))]).difference(uu([H,C_,Y_])) # between houses the paving runs from wall to wall
    if not E_.is_empty: E_=uu([E_,clos(uu([E_,H,C_]),4.5).intersection(N_)]).difference(uu([H,C_,Y_]));P=P.difference(E_)
    P=uu([P,I_]).difference(C_);hard=uu([C_,P,Y_,E_]);V=clos(V,1.5).difference(hard);hard=uu([hard,V]);A=A.difference(hard);F=F.difference(uu([hard,A]))
    C_,Y_,P,E_=map(pg,(C_,Y_,P,E_));rim=C_.boundary.buffer(.13,quad_segs=1,cap_style='flat');k1=rim.intersection(uu([P,Y_,E_]).buffer(.15,quad_segs=1));k2=Y_.boundary.buffer(.07,quad_segs=1).intersection(P.buffer(.02,quad_segs=1)).difference(rim)
    P=P.difference(uu([k1,k2]));Y_=Y_.difference(uu([k1,k2]));E_=E_.difference(k1);C2=C_.difference(k1);b=box(x,y,x+TILE,y+TILE)
    return {n:clip(pg(g.difference(K) if not K.is_empty else g),x,y,x+TILE,y+TILE) for n,g in zip(NAMES,(C2.difference(st),C2.intersection(st),Y_,P,E_,V,F,A,k1,k2))}
from multiprocessing import Pool
XY=[(x,y) for y in np.arange(2016-TILE,-2100,-TILE) for x in np.arange(-2340,2400,TILE)]
def job(a): return tile(*a)
with Pool(2) as p_: TL=p_.map(job,XY,4)
O={n:[t[n] for t in TL if t is not None and not t[n].is_empty] for n in NAMES};O['tiles']={a:t for a,t in zip(XY,TL) if t is not None};log('tiles',len(O['tiles']))
# ---- paint
paint=[];AS=C.difference(cut).buffer(-.12);shapely.prepare(AS)
jd=[(Point(p),a[1]*.5+3.2) for p,a in J.items()];jt=STRtree([p for p,_ in jd])
def bar(a,b,w): paint.append(LineString([a,b]).buffer(w/2,cap_style='flat'))
def dashes(l,on,gap,w,trim=True):
    if l.is_empty: return
    for L in (l.geoms if hasattr(l,'geoms') else [l]):
        if trim:
            for i in jt.query(L.buffer(12)): p,r=jd[i];L=L.difference(p.buffer(r)) if L.distance(p)<r else L
        for M in (L.geoms if hasattr(L,'geoms') else [L]):
            if M.is_empty or M.length<3: continue
            if gap==0: paint.append(M.buffer(w/2,cap_style='flat',join_style='mitre'));continue
            n=max(1,round((M.length+gap)/(on+gap)));st=(M.length+gap)/n
            for i in range(n):
                s=shapely.ops.substring(M,i*st,i*st+st-gap)
                if s.length>1: paint.append(s.buffer(w/2,cap_style='flat',join_style='mitre'))
nodes={}
for i,(k,q,w,g) in enumerate(car):
    for p in map(tuple,q): nodes.setdefault(p,[]).append(i)
for k,q,w,g in car:
    n=int(num(g.get('lanes')));one=g.get('oneway') in('yes','-1') or g.get('junction')=='roundabout'
    if g.get('surface') in STONE or g.get('lane_markings')=='no': continue
    if k in STREET-set(MAIN)-{'motorway_link'} and g.get('lane_markings')!='yes' and not(n>=2 and w>=6.4 and k in('unclassified','busway')): continue
    n=n or (1 if one else 2);lw=(w-.6)/n
    if one:
        for j in range(1,n): dashes(off(q,w/2-.3-j*lw),5,10,.12)
    else:
        f=int(num(g.get('lanes:forward'))) or n-n//2;b=n-f;c=-w/2+.3+f*lw # traffic keeps right: forward lanes lie to the right of the line
        for j in range(1,n):
            if j!=f: dashes(off(q,-w/2+.3+j*lw),5,10,.12)
        if n>=2: dashes(off(q,c),5,5,.12) if n==2 else [dashes(off(q,c+s),1,0,.12) for s in(-.12,.12)]
for q,d in lanes: dashes(off(q,d),1,0,.28)
log('lines',len(paint))
sig={};zeb=[]
for e in D['h']:
    if e['t']=='n' and e['g'].get('highway')=='traffic_signals': sig[tuple(np.array(e['p'])/10)]=1
key=lambda p:(round(p[0],1),round(p[1],1));sig={key(p) for p in sig}
rank=lambda k:0 if k in('primary','secondary') else 1 if k=='tertiary' else 2
stops=teeth=0;JS=[p for p in J];jk=STRtree([Point(p) for p in JS])
def across(c,u,lo,hi,w): v=(-u[1],u[0]);bar((c[0]+v[0]*lo,c[1]+v[1]*lo),(c[0]+v[0]*hi,c[1]+v[1]*hi),w)
for i,(k,q,w,g) in enumerate(car):
    one=g.get('oneway') in('yes','-1') or g.get('junction')=='roundabout';rev=g.get('oneway')=='-1';L=LineString(q)
    for end in(0,1):
        p=tuple(q[-1] if end else q[0])
        if p not in J or L.length<9: continue
        if one and (end==0)!=rev: continue # leaves the junction
        a=J[p];others=[car[j] for j in nodes[p] if j!=i];ot=[o for o in others if o[3].get('name')!=g.get('name')] or others
        if not ot: continue
        s=max(o[2] for o in ot)*.5+.6;signal=key(p) in sig or any(np.hypot(p[0]-z[0],p[1]-z[1])<18 for z in sig)
        major=min(rank(o[0]) for o in ot);mine=rank(k)
        if not signal and not(major<mine and major<2): continue
        if signal: s+=3.6
        if s+2>L.length: continue
        m=L.interpolate(L.length-s if end else s);m2=L.interpolate(L.length-s-2 if end else s+2);u=np.array([m.x-m2.x,m.y-m2.y]);u/=np.hypot(*u)+1e-9;c=np.array([m.x,m.y])
        lo,hi=(-w/2+.25,w/2-.25) if one else (-w/2+.25,-.12) # right of the centre line, v is left
        if signal: across(c,u,lo,hi,.4);stops+=1
        else:
            v=np.array([-u[1],u[0]]);x=lo+.1
            while x+.5<=hi: a_,b_=c+v*x,c+v*(x+.45);t_=c+v*(x+.225)-u*.65;paint.append(Polygon([a_,b_,t_]));x+=.75
            teeth+=1
log('stop lines',stops,'give way',teeth)
nz=0;STUD=[]
for k,q,w,g in W:
    if g.get('footway')!='crossing' and g.get('path')!='crossing' or g.get('crossing') in('unmarked','no') or g.get('crossing:markings')=='no': continue
    L=LineString(q)
    for M in (lambda x:x.geoms if hasattr(x,'geoms') else [x])(L.intersection(AS)):
        if M.geom_type!='LineString' or M.length<3: continue
        a=np.array(M.coords[0]);b=np.array(M.coords[-1]);u=(b-a)/np.hypot(*(b-a));v=np.array([-u[1],u[0]]);n=int(np.hypot(*(b-a))//1.);o=(np.hypot(*(b-a))-n+.5)/2;nz+=1
        STUD+=[Polygon([p_+u*.3+v*1.25,p_-u*.3+v*1.25,p_-u*.3-v*1.25,p_+u*.3-v*1.25]) for p_ in(a-u*.62,b+u*.62)] # rows of studs in the pavement before the crossing
        for j in range(n): m=a+u*(o+j+.0);c=m+u*.25;bar(c-v*1.5,c+v*1.5,.5)
log('zebras',nz)
AP=AS;keep=[p for p in paint if AP.contains(p)];cutp=[p.intersection(AP) for p in paint if not AP.contains(p) and AP.intersects(p)];O['paint']=[x for p in keep+cutp for x in poly(p) if x.area>.02]
log('paint',len(O['paint']))
# blue fields where a cycle track crosses the carriageway, as the map has them
BL=[]
for e in D['h']:
    if e['t']!='n' and e['g'].get('highway')=='cycleway' and e['g'].get('cycleway')=='crossing' and 'p' in e:
        q=LineString(np.array(e['p'],float).reshape(-1,2)/10).buffer(.95,cap_style='flat',join_style='mitre').intersection(AP);BL+=[x for x in poly(q) if x.area>.5]
PV_=unary_union([g for n_ in('slab','square') for g in O[n_]]).buffer(-.05);shapely.prepare(PV_);O['stud']=[x for p in STUD for x in poly(p.intersection(PV_)) if x.area>.4];O['blue']=BL;log('blue cycle fields',len(BL))
O['clear']=U([C,CORE,DK['out'].buffer(.4),Point(decks.TUN[:2]).buffer(24)]);O['pass']=[dict(q=p['q'],w=p['w'],top=p['top'],car=p['car']) for p in PS]
O['way']=[(k,q,w,{t:g.get(t) for t in('name','oneway','surface','bridge')}) for k,q,w,g in car+srv+ped]
pickle.dump(O,open('data/net.bin','wb'));print({k:round(sum(x.area for x in O[k])) for k in NAMES})
