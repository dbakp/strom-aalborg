import json,math,struct,random,ctypes,sys,time,numpy as np,cv2,mapbox_earcut as earcut
from shapely.geometry import Polygon,MultiPolygon,LineString,Point,box
from shapely.ops import unary_union,split,polygonize,linemerge
from shapely.strtree import STRtree
from shapely import affinity,make_valid
from scipy.ndimage import gaussian_filter,median_filter,gaussian_filter1d,distance_transform_edt
from scipy.spatial import cKDTree
import sys;sys.path.insert(0,'data');import roofs as R_
T0=time.time();log=lambda *a:print('%5.1f'%(time.time()-T0),*a,flush=True)
D=json.load(open('data/raw.json'));RT={k:np.array(v) for k,v in json.load(open('data/route.json')).items()}
class Two: # the first four tracks keep their own dice, so a new track does not repaint the old town
    def __init__(s): s.a=random.Random(5);s.b=random.Random(77);s.g=s.a
    def new(s,v): s.g=s.b if v else s.a
    def __getattr__(s,k): return getattr(s.g,k)
import re
OLD=('harbour','bridge','oldtown','hills');rnd=Two();C=ctypes.CDLL('data/raster.so');fp=lambda a:a.ctypes.data_as(ctypes.POINTER(ctypes.c_float))
pts=lambda p:np.array(p,float).reshape(-1,2)/10  # metres east, north
# ---------- region of the detailed ground picture ----------
X0,N1,SZ=-1650.,1122.,3072.;M=4096;PX=SZ/M
def px(p): return np.round(np.c_[(p[:,0]-X0)/PX,(N1-p[:,1])/PX]*16).astype(np.int32)
def fill(im,p,v): cv2.fillPoly(im,[px(p)],v,cv2.LINE_8,4)
def polys(e):
    if e['t']=='n': return []
    if 'p' in e:
        q=pts(e['p']);
        if len(q)<4: return []
        g=Polygon(q);
    else:
        outs=[LineString(pts(m['p'])) for m in e.get('m',[]) if m['r']!='inner' and len(m['p'])>=4];ins=[pts(m['p']) for m in e.get('m',[]) if m['r']=='inner' and len(m['p'])>=8]
        if not outs: return []
        g=unary_union([Polygon(x.exterior) for x in polygonize(unary_union(outs))])
        for i in ins:
            h=Polygon(i);g=g.difference(h if h.is_valid else h.buffer(0))
    if not g.is_valid: g=g.buffer(0)
    return [x for x in (g.geoms if hasattr(g,'geoms') else [g]) if x.geom_type=='Polygon' and x.area>2]
# ---------- height of the land ----------
E=D['elev'];h=np.array(E['h'],float).reshape(E['NY'],E['NX']);h=median_filter(h,5);h=np.maximum(h,1.7);h=gaussian_filter(h,1.6)
ky=111.320*1000;kx=ky*math.cos(math.radians(57.05));ex0=(E['W']-9.922)*kx;ex1=(E['E']-9.922)*kx;ey0=(E['S']-57.05)*ky;ey1=(E['N']-57.05)*ky
def Hraw(x,y):
    u=np.clip((np.asarray(x)-ex0)/(ex1-ex0)*(E['NX']-1),0,E['NX']-1.001);v=np.clip((np.asarray(y)-ey0)/(ey1-ey0)*(E['NY']-1),0,E['NY']-1.001);i=u.astype(int);j=v.astype(int);a=u-i;b=v-j;return (h[j,i]*(1-a)+h[j,i+1]*a)*(1-b)+(h[j+1,i]*(1-a)+h[j+1,i+1]*a)*b
GS=12.;GX0,GN1=-2340.,2016.;GW,GH=396,334;gx=GX0+np.arange(GW)*GS;gn=GN1-np.arange(GH)*GS;HG=Hraw(*np.meshgrid(gx,gn));HG=gaussian_filter(HG,2.2);HG=np.maximum(HG,2.0)
# streets are gentler than the noisy height data: calm the land near the tracks
def H(x,y):
    u=np.clip((np.asarray(x,float)-GX0)/GS,0,GW-1.001);v=np.clip((GN1-np.asarray(y,float))/GS,0,GH-1.001);i=u.astype(int);j=v.astype(int);a=u-i;b=v-j;return (HG[j,i]*(1-a)+HG[j,i+1]*a)*(1-b)+(HG[j+1,i]*(1-a)+HG[j+1,i+1]*a)*b
for k,r in RT.items(): z=H(r[:,0],r[:,1]);log(k,'height',z.min().round(1),z.max().round(1),'steepest %.3f'%(np.abs(np.diff(z)).max()/2))
# ---------- water ----------
coast=[LineString(pts(n['p'])) for n in D['n'] if n['g'].get('natural')=='coastline']
frame=box(-2560,-1950,2800,2160);ml=linemerge(unary_union(coast));bits=[p for p in polygonize(unary_union([frame.boundary]+(list(ml.geoms) if hasattr(ml,'geoms') else [ml])))]
fjord=[p for p in bits if p.contains(Point(60,560)) or p.contains(Point(1200,250))];log('fjord pieces',len(bits),len(fjord),[int(p.area) for p in fjord])
water=list(fjord)
for n in D['n']:
    if n['g'].get('natural')=='water': water+=polys(n)
W=unary_union([w.buffer(0) for w in water]);
# ---------- ground classes ----------
road=np.zeros((M,M),np.uint8);green=road.copy();wat=road.copy();pave=road.copy();yard=road.copy()
for g in (W.geoms if hasattr(W,'geoms') else [W]):
    fill(wat,np.array(g.exterior.coords),255)
    for i in g.interiors: fill(wat,np.array(i.coords),0)
def area_(im,e,v=255):
    for g in polys(e):
        fill(im,np.array(g.exterior.coords),v)
        for i in g.interiors: fill(im,np.array(i.coords),0)
for n in D['n']:
    g=n['g'];l=g.get('landuse');u=g.get('leisure');a=g.get('natural')
    if l in('residential','allotments'): area_(yard,n)
for n in D['n']:
    g=n['g'];l=g.get('landuse');u=g.get('leisure');a=g.get('natural')
    if l in('commercial','retail','industrial','railway'): area_(yard,n,0)
for n in D['n']:
    g=n['g'];l=g.get('landuse');u=g.get('leisure');a=g.get('natural')
    if g.get('landuse')=='cemetery' or u in('park','garden','pitch','golf_course') or l in('grass','forest','cemetery','recreation_ground','meadow','flowerbed','greenery','religious','brownfield','village_green') or a in('wood','scrub','grassland','shrubbery','heath'): area_(green,n)
for n in D['n']:
    if n['g'].get('amenity')=='parking' or n['g'].get('man_made') in('pier','quay','courtyard'): area_(pave,n);area_(green,n,0)
import pickle;from widths import width as wid
NET=pickle.load(open('data/net.bin','rb'))
WD=dict.fromkeys(('motorway','motorway_link','primary','secondary','tertiary','primary_link','secondary_link','tertiary_link','residential','unclassified','living_street','busway','service','pedestrian','cycleway','footway','path','steps','track'))
lines=[]
for e in D['h']:
    k=e['g'].get('highway')
    if k in WD and 'p' in e and e['g'].get('tunnel')!='yes':
        q=pts(e['p'])
        if e['g'].get('area')=='yes' and len(q)>3: fill(pave,q,255);fill(green,q,0);continue
        lines.append((k,q,wid(e['g']),e['g']))
for n_,im in(('asphalt',road),('sett',road),('service',road),('slab',pave),('square',pave),('cycle',pave)): # the ground picture shows the same shapes as the street mesh
    for t_ in NET[n_]:
        for p_ in (t_.geoms if hasattr(t_,'geoms') else [t_]):
            if p_.geom_type!='Polygon': continue
            fill(im,np.array(p_.exterior.coords),255)
for n_ in('asphalt','sett','service'): # islands
    for t_ in NET[n_]:
        for p_ in (t_.geoms if hasattr(t_,'geoms') else [t_]):
            if p_.geom_type=='Polygon':
                for i in p_.interiors: fill(road,np.array(i.coords),0)
for n_ in('asphalt','sett','service'): # what lies inside an island
    for t_ in NET[n_]:
        for p_ in (t_.geoms if hasattr(t_,'geoms') else [t_]):
            if p_.geom_type=='Polygon' and len(p_.exterior.coords)<60 and p_.area<3000: fill(road,np.array(p_.exterior.coords),255)
green[pave>0]=0
yard[green>0]=0
# ---------- buildings ----------
import look;look.names(D);LOOK=look.Look(D) # what they are made of and what is sold in them: data/look.py
bl=[]
LM={}
NAMES={'Budolfi Kirke':'budolfi','Jens Bangs Stenhus':'stenhus','Utzon Center':'utzon','Musikkens Hus':'musikkens','Nordkraft':'nordkraft','Aalborghus':'slot','Ansgars Kirken':'ansgar','Vor Frue Kirke':'frue','Vor Frelsers Kirke':'frelser','Aalborgtårnet':'tower','Kunsten':'kunsten','Aalborg Rådhus':'raadhus','Nørresundby Kirke':'nsbkirke','Aalborg Station':'station','Comwell Hotel Hvide Hus':'hvidehus','Aalborg Kongres- og Kulturcenter':'kongres','Kennedy Arkaden':'kennedy','Salling':'salling','Taffeltårnet':'taffel','Toldboden':'toldbod','Købmandsgården':'olufsen','Sankt Mariæ Kirke':'mariae','Sankt Markus Kirke':'markus'}
parts_over=[]
for e in D['b']:
    g=e['g']
    if g.get('building')in(None,'no') and 'building:part' not in g: continue
    if g.get('location')=='underground' or g.get('building')in('roof','carport','bridge','shelter','bicycle_parking') : continue
    try: lay=float(g.get('layer','0'))
    except: lay=0
    if lay<0: continue
    for p in polys(e):
        if p.area<9: continue
        bl.append({'p':p,'g':g,'part':'building' not in g,'name':g.get('name')})
outl=[b for b in bl if not b['part']];prt=[b for b in bl if b['part']]
# a building with parts is drawn from its parts
tr=STRtree([b['p'] for b in outl]);cov={}
for b in prt:
    c=b['p'].representative_point()
    for i in tr.query(c):
        if outl[i]['p'].contains(c): cov[i]=cov.get(i,0)+b['p'].area;b['par']=i;break
B=[b for i,b in enumerate(outl) if cov.get(i,0)<b['p'].area*.55]+[b for b in prt if 'par' in b and cov.get(b['par'],0)>=outl[b['par']]['p'].area*.55]
log('buildings',len(outl),'parts',len(prt),'kept',len(B),sorted({b['name'] for b in B if b['name'] and ('irke' in b['name'] or 'slot' in b['name'].lower() or 'hus' in b['name'].lower())})[:80])
num=lambda s:float(''.join(c for c in str(s).replace(',','.') if c in '0123456789.') or 0)
kp=[];kv=[]
for b in B:
    b['c']=np.array(b['p'].centroid.coords[0]);b['a']=b['p'].area;l=b['g'].get('building:levels')
    if l: 
        b['lv']=max(1,num(l));
        if b['a']>70: kp.append(b['c']);kv.append(b['lv'])
# no house stands on a carriageway: what net.py keeps clear is cut out of it. Gateways (data/passages.py) go through the ground floor instead
from passages import passages,corridor
PSG=passages(D);PSC=[corridor(p_) for p_ in PSG];PST=STRtree(PSC);import shapely
CLR={}
for i_ in range(int(-2500//150),int(2900//150)+1):
    c_=shapely.clip_by_rect(NET['clear'],i_*150,-2300,i_*150+150,2300)
    for j_ in range(int(-2300//150),int(2300//150)+1):
        q_=shapely.clip_by_rect(c_,i_*150,j_*150,i_*150+150,j_*150+150)
        if not q_.is_empty: CLR[i_,j_]=q_
SLB=[g_ for n_ in('slab','cycle','square') for g_ in NET[n_]];SLT=STRtree(SLB)
def clear_of(p):
    x0,y0,x1,y1=p.bounds;L=[CLR[i_,j_] for i_ in range(int(x0//150),int(x1//150)+1) for j_ in range(int(y0//150),int(y1//150)+1) if (i_,j_) in CLR];L=[c_ for c_ in L if c_.intersects(p)]
    return unary_union(L) if L else None
def on_pave(p): return sum(SLB[i_].intersection(p).area for i_ in SLT.query(p,predicate='intersects'))
CUT=[0,0.]
KT=cKDTree(np.array(kp));kv=np.array(kv);ctr=np.array([-150.,-200.])
low={'shed':1,'garage':1,'garages':1,'allotment_house':1,'detached':1.6,'house':1.6,'semidetached_house':2,'terrace':2,'service':1,'kindergarten':1,'industrial':1.6,'warehouse':1.6,'retail':1.4,'supermarket':1.3,'church':3}
allp=np.vstack([r[::4] for r in RT.values()]);trT=cKDTree(allp);allO=np.vstack([RT[k][::4] for k in OLD]);trO=cKDTree(allO)
keep=[]
for b in B:
    b['d']=trT.query(b['c'])[0];d=b['d0']=trO.query(b['c'])[0];b['new']=d>950 or (d>420 and b['a']<60) or (d>600 and b['a']<150);d=b['d']
    if np.hypot(b['c'][0]+210,b['c'][1]+1165)<12: continue # stands under the bridge of Østre Allé; the land has one level, so it would wall the street off
    if b['new'] and (d>540 or (d>170 and b['a']<60) or (d>290 and b['a']<150)): # far from every race: the drive still passes it. Sheds are left out, outlines are plainer
        if b['a']<100 or not(-2325<b['c'][0]<2385 and -1965<b['c'][1]<2000): continue
        q_=b['p'].simplify(1.4);b['p']=q_ if q_.is_valid and q_.geom_type=='Polygon' and q_.area>40 else b['p'];b['far']=1;o_=b['p'].minimum_rotated_rectangle
        if b['a']<450 and b['a']/max(o_.area,1)>.66: k_=math.sqrt(b['a']/o_.area);r_=affinity.scale(o_,k_,k_);b['p']=r_ if on_pave(r_)<=on_pave(b['p'])+.3 and not any(PSC[i_].intersects(r_) for i_ in PST.query(r_)) else b['p'] # a plain villa: its rectangle, same size, same place, same way round
    g=b['g'];k=g.get('building',g.get('building:part'));dc=np.hypot(*(b['c']-ctr))
    if 'lv' not in b:
        if k in low and b['a']<900: lv=low[k]
        elif b['a']<45: lv=1
        else:
            d,i=KT.query(b['c'],k=5);w=1/(d+15)
            lv=float((kv[i]*w).sum()/w.sum()) if d[0]<140 else (3.2 if dc<900 and b['a']>90 else 1.6 if b['a']<260 else 2.4)
            if b['a']<110 and dc>500: lv=min(lv,2)
            if dc<750 and b['a']>100: lv=max(2,lv)
            if b['c'][1]>620 and b['a']<220: lv=min(lv,2)
            lv=LOOK.floors(b,lv)
        b['lv']=lv
    fh=3.2 if dc<1000 else 2.9;
    if k in('industrial','warehouse','retail','supermarket'): fh=4.2
    b['fl']=max(1,int(round(b['lv'])));b['fh']=fh;b['eave']=b['fl']*fh+(.7 if b['a']>90 else .1)
    if k in('shed','garage','garages','allotment_house'): b['eave']=2.4
    rs=g.get('roof:shape')
    if 'height' in g and num(g['height'])>2:
        HT=num(g['height']);b['eave']=max(2.2,HT-(3.5 if rs not in('flat',None) and b['a']<700 else 0));b['fl']=max(1,int(round(b['eave']/fh)))
    b['min']=num(g.get('min_height',0)) or (num(g.get('building:min_level',0))*fh if 'building:min_level' in g else 0)
    b['pas']=[i_ for i_ in PST.query(b['p']) if PSC[i_].intersection(b['p']).area>1.2] if b['min']<=.5 else []
    if b['min']<=2.2: # cut free of the street; a house too low for its gateway is cut in two
        c_=clear_of(b['p']);low_=[i_ for i_ in b['pas'] if b['eave']<PSG[i_]['top']+.5];b['pas']=[i_ for i_ in b['pas'] if i_ not in low_];hi_=[PSC[i_].buffer(.8,join_style='mitre') for i_ in b['pas']]
        if c_ is not None and hi_: c_=c_.difference(unary_union(hi_))
        c_=unary_union(([c_.buffer(.3,join_style='mitre')] if c_ is not None else [])+[PSC[i_].buffer(.05) for i_ in low_])
        if not c_.is_empty and c_.intersection(b['p']).area>.02:
            d_=b['p'].difference(c_);d_=max((g_ for g_ in shapely.get_parts(d_) if g_.geom_type=='Polygon'),key=lambda g_:g_.area,default=None);CUT.append((round(b['p'].area-(d_.area if d_ else 0)),*[int(v) for v in b['c']*[1,-1]],g.get('building'),g.get('name'),round(b['a'])));CUT[0]+=1;CUT[1]+=b['p'].area-(d_.area if d_ else 0)
            if d_ is None or d_.area<9: continue
            b['p']=d_;b['a']=d_.area
    b['rs']=rs;b['k']=k;b['dc']=dc;keep.append(b)
B=[b for b in keep if not b['new']]+[b for b in keep if b['new']];log('houses cut free of the street',CUT[0],'%.0f m2'%CUT[1],sorted(CUT[2:],key=lambda c:-c[0])[:40],'with a gateway',sum(1 for b in B if b['pas']));log('in range',len(B),'far ones',sum('far' in b for b in B));json.dump({'drawn':len(B),'far':sum('far' in b for b in B)},open('data/kept.json','w'))
P=[b['p'] for b in B];tr=STRtree(P)
hr=np.zeros((M//2,M//2),np.float32) # height raster at 1.5 m
for b in B: 
    q=np.array(b['p'].exterior.coords);cv2.fillPoly(hr,[(px(q)//2)],float(b['eave']+1.5),cv2.LINE_8,4)
fpm=np.zeros((M,M),np.uint8)
for b in B: fill(fpm,np.array(b['p'].exterior.coords),255)
# how a wall meets the street, for the relief that js/detail.js builds near the eye: 0 nobody passes in front of it, 1 to 5 how far off the carriageway is (WCM), 6 and 7 seen from 25 and 45 m
WR=.5;WX,WN=-2700.,2300.;WQ=np.zeros((9200,10800),np.uint8);wpx=lambda p:np.round(np.c_[(p[:,0]-WX)/WR,(WN-p[:,1])/WR]*16).astype(np.int32)
for n_,v_ in(('cycle',2),('slab',2),('square',2),('path',4),('gravel',4),('asphalt',1),('sett',1),('service',1)):
    for t_ in NET.get(n_,()):
        for p_ in (t_.geoms if hasattr(t_,'geoms') else [t_]):
            if p_.geom_type!='Polygon': continue
            cv2.fillPoly(WQ,[wpx(np.array(p_.exterior.coords)),*[wpx(np.array(i.coords)) for i in p_.interiors]],v_,cv2.LINE_8,4)
for b in B:
    if b['min']<=2.2: cv2.fillPoly(WQ,[wpx(np.array(b['p'].exterior.coords))],128,cv2.LINE_8,4)
def wclass(a_,b_,o,L):
    st=np.arange(.75,46,WR);best=9;walk=99.;road_=99.
    for t in (.5,.12,.88) if L>4 else (.5,):
        p=a_+(b_-a_)*t;q_=WQ[np.clip(((WN-p[1]-o[1]*st)/WR).astype(int),0,9199),np.clip(((p[0]+o[0]*st-WX)/WR).astype(int),0,10799)]
        h_=np.nonzero(q_[1:]==128)[0];q_=q_[:h_[0]+1] if len(h_) else q_
        i_=np.nonzero(q_==1)[0];j_=np.nonzero((q_>0)&(q_<128))[0]
        if len(i_): road_=min(road_,st[i_[0]])
        if len(j_): walk=min(walk,st[j_[0]])
    return 1 if road_<1.2 else 2 if road_<2.2 else 3 if road_<3.5 else 4 if road_<6 else 5 if road_<13 or walk<7 else 6 if min(road_,walk)<25 else 7 if min(road_,walk)<46 else 0
WCN=[0]*8
fpo=fpm.copy();PO=[b['p'].difference(unary_union([PSC[i_] for i_ in b['pas']])) if b['pas'] else b['p'] for b in B] # as the road sees them: gateways open
for c_ in PSC: fill(fpo,np.array(c_.exterior.coords),0)
fill(fpo,np.array(Point(-340.7,-36.2).buffer(1.7).exterior.coords),255) # Cimbrertyren
# ---------- tracks: height, width, how far to the walls ----------
def sdf(m,cl=12.): return np.clip(cv2.distanceTransform(m,cv2.DIST_L2,5)-cv2.distanceTransform(255-m,cv2.DIST_L2,5),-cl/PX,cl/PX)*PX
rs_=[(LineString(q),w,k) for k,q,w,g in lines if k in('primary','secondary','tertiary','residential','unclassified','living_street','primary_link','secondary_link','tertiary_link')];rt=STRtree([r[0] for r in rs_])
TR={};bdist=cv2.distanceTransform(255-fpo,cv2.DIST_L2,5)*PX;bw_=np.minimum(bdist,cv2.distanceTransform(255-wat,cv2.DIST_L2,5)*PX+5.*(wat==0)) # the race road may stand on a deck 5 m out over the quay
bw_=np.where((wat>0)&(cv2.distanceTransform(wat,cv2.DIST_L2,5)*PX<5),bdist,bw_)
MINW={'harbour':6.2,'bridge':6.6,'oldtown':5.2,'hills':5.0,'vestby':6.2,'ostby':6.2} # the race may use cycle track and pavement where the carriageway is narrower
br=None
for id,q in RT.items():
    loop=id!='bridge';n=len(q);t=np.roll(q,-1,0)-np.roll(q,1,0)
    if not loop: t[0]=q[1]-q[0];t[-1]=q[-1]-q[-2]
    t/=np.hypot(*t.T)[:,None];R=np.c_[t[:,1],-t[:,0]]  # right hand side, in east/north
    hw=np.zeros(n)
    for i,p in enumerate(q):
        P0=Point(p);w=0
        for j in rt.query(P0.buffer(14)):
            l,wd,k=rs_[j];dd=l.distance(P0)
            if dd<13: 
                s=l.project(P0);a=np.array(l.interpolate(max(0,s-2)).coords[0]);b_=np.array(l.interpolate(s+2).coords[0]);v=b_-a;v/=np.hypot(*v)+1e-9
                if abs(v@t[i])>.93: w=max(w,dd+wd/2)
        hw[i]=np.clip(w,MINW[id],10.5)
    md='wrap' if loop else 'nearest';hw=gaussian_filter1d(median_filter(hw,21,mode=md),9,mode=md)
    if id not in OLD: # wider through the bends: there is room at the junctions
        c2=np.roll(q,-2,0)+np.roll(q,2,0)-2*q;kk=np.hypot(*c2.T)/16;hw=np.maximum(hw,MINW[id]+2.*gaussian_filter1d(np.clip(np.max([np.roll(kk,j) for j in range(-6,11)],0)/.045,0,1),5,mode='wrap'))
    side=np.zeros((n,2))
    for sg,c in((-1,0),(1,1)):
        for i,p in enumerate(q):
            m=hw[i]+5.
            for dd in np.arange(2.5,hw[i]+5.2,.5):
                x,y=p+R[i]*sg*dd;u,v=int((x-X0)/PX),int((N1-y)/PX)
                if 0<=u<M and 0<=v<M and ((bdist[v,u] if id in OLD else bw_[v,u]+.1)<.7): m=dd-.1;break
            if id not in OLD: # the exact distance to the house fronts
                for o_ in(-1.,0.,1.):
                    P1=Point(p+t[i]*o_);ray=LineString([P1,p+t[i]*o_+R[i]*sg*(hw[i]+6)])
                    for j in tr.query(ray):
                        if PO[j].intersects(ray): m=min(m,PO[j].intersection(ray).distance(P1)-.15)
            side[i,c]=m
    from scipy.ndimage import minimum_filter1d
    raw=side.copy()
    for c in(0,1): side[:,c]=gaussian_filter1d(minimum_filter1d(side[:,c],9 if id in OLD else 13,mode=md),4,mode=md)
    if id not in OLD: side=np.minimum(side,np.c_[minimum_filter1d(raw[:,0],3,mode='wrap'),minimum_filter1d(raw[:,1],3,mode='wrap')]);side=np.c_[gaussian_filter1d(side[:,0],1,mode='wrap'),gaussian_filter1d(side[:,1],1,mode='wrap')]
    hl=np.minimum(hw,side.min(1)-.5);z=H(q[:,0],q[:,1]);z=gaussian_filter1d(z,12,mode=md)
    if id=='bridge': # deck over the fjord
        i0,i1=[int(np.hypot(*(q-np.array(e_)).T).argmin()) for e_ in((-269.,285.),(24.,792.))];log('bridge',i0*2,i1*2,q[i0],q[i1]);br=(i0,i1) # where Limfjordsbroen begins and ends in OSM: streets and quays pass below its ends
        a,b_=i0-9,i1+3;up_=np.interp(np.arange(i0-48,a+1),[i0-48,a],[z[i0-48],7.5]);z[i0-48:a+1]=np.maximum(z[i0-48:a+1],up_);z[a:b_]=np.interp(np.arange(a,b_),[a,i0,i0+24,(i0+i1)/2,i1-44,i1-30,i1,b_],[7.5,7.8,9.2,9.45,8.9,7.9,z[b_]+.05,z[b_]]);z[i0-50:b_]=gaussian_filter1d(z[i0-50:b_],3,mode='nearest');hw[a:b_]=6.6;hl[a:b_]=6.4;side[i0-6:i1+6]=7.4
        BR={'a':[*q[i0].round(2)],'b':[*q[i1].round(2)],'i0':int(i0),'i1':int(i1),'deck':[[round(float(v),2) for v in (*q[i],z[i])] for i in [*range(a,b_-1,4),b_-1]]}
    TR[id]={'loop':loop,'x':q[:,0].round(2).tolist(),'n':q[:,1].round(2).tolist(),'y':z.round(3).tolist(),'hw':hl.round(2).tolist(),'l':side[:,0].round(2).tolist(),'r':side[:,1].round(2).tolist()}
    log(id,'half width %.1f..%.1f'%(hl.min(),hl.max()),'walls %.1f..%.1f'%(side.min(),side.max()))
# the land meets the tracks: push the height grid towards the track height (not on the bridge)
Tx=np.vstack([np.c_[t['x'],t['n'],t['y'],np.arange(len(t['x'])),np.full(len(t['x']),i)] for i,t in enumerate(TR.values())]);isbr=(Tx[:,4]==1)&(Tx[:,3]>br[0]-9)&(Tx[:,3]<br[1]+2);Tk=Tx[~isbr];kt=cKDTree(Tk[:,:2])
gX,gN=np.meshgrid(gx,gn);dd,ii=kt.query(np.c_[gX.ravel(),gN.ravel()],k=4);ww=1/(dd+2)**2;tz=(Tk[ii,2]*ww).sum(1)/ww.sum(1);f=np.clip(1-(dd[:,0]-22)/45,0,1);f=f*f*(3-2*f);HG=(HG.ravel()*(1-f)+(tz)*f).reshape(HG.shape)
# the height data sees the bridge as a hill: the quays below it lie two metres and a half over the fjord
for (p0_,s_),h_ in(((br[0],1),2.3),((br[1]-12,-1),2.5)): # (in Nørresundby the land comes down 24 m behind the end of the bridge)
    q_=RT['bridge'];o_=q_[p0_];d_=q_[p0_+20*s_]-o_;d_/=np.hypot(*d_);al=(gX-o_[0])*d_[0]+(gN-o_[1])*d_[1];la=np.abs((gX-o_[0])*d_[1]-(gN-o_[1])*d_[0]);w_=np.clip((al+6)/6,0,1)*np.clip((170-al)/40,0,1)*np.clip((95-la)/60,0,1);w_=w_*w_*(3-2*w_);HG=HG*(1-w_)+np.minimum(HG,h_)*w_
# Kærlundsvej goes down to pass below Østre Allé
import decks
kv_=[LineString(pts(e['p'])) for e in D['h'] if 'p' in e and e['g'].get('name')=='Kærlundsvej']
for _,_,_,dig_,at_ in decks.SITES:
    if dig_:
        kv_l=unary_union(kv_);P_=shapely.points(gX,gN);la=shapely.distance(kv_l,P_);al=np.hypot(gX-at_[0],gN-at_[1]);w_=np.clip((58-al)/34,0,1)*np.clip((22-la)/11,0,1);w_=w_*w_*(3-2*w_);HG=HG-dig_*w_
for id,t in TR.items():
    z=np.array(t['y']);z2=H(t['x'],t['n']);t['y']=(z2 if id!='bridge' else np.where((np.arange(len(z))>=br[0]-9)&(np.arange(len(z))<br[1]+3),z,z2)).round(3).tolist();log(id,'track above land',(z-z2).min().round(2),(z-z2).max().round(2))
road[wat>0]=0;green[(road>0)|(fpm>0)]=0
# what the street is made of, and where the zebra crossings are
nm=[];nl=[]
for e in D['h']:
    if e['g'].get('highway') in('primary','secondary','tertiary','residential','unclassified','living_street','pedestrian','busway') and 'p' in e: nm.append(e['g']);nl.append(LineString(pts(e['p'])))
nt=STRtree(nl);sg_=np.array([e['p'] for e in D['h'] if e['t']=='n' and e['g'].get('highway') in('traffic_signals','crossing')],float)/10
for id,t in TR.items():
    q=np.c_[t['x'],t['n']];sf=[];names={}
    for p in q[::4]:
        P0=Point(p);j=min(nt.query(P0.buffer(18)),key=lambda j:nl[j].distance(P0),default=None);g=nm[j] if j is not None else {};nme=g.get('name','?');names[nme]=names.get(nme,0)+8
        su=g.get('surface','');sf.append(1 if su in('sett','cobblestone','paving_stones','unhewn_cobblestone') or nme in('Boulevarden','Østerågade','Nytorv','Slotspladsen','Gammeltorv') else 0)
    sf=np.repeat(median_filter(np.array(sf),5),4)[:len(q)];t['sf']=sf.tolist();d_,i_=cKDTree(q).query(sg_);z=sorted(set(int(i) for a,i in zip(d_,i_) if a<t['hw'][i]));zs=[]
    for v in z:
        if not zs or v-zs[-1]>16: zs.append(v)
    t['zs']=zs;log(id,'stone part %.2f'%sf.mean(),'crossings',len(zs),sorted(names.items(),key=lambda k:-k[1])[:9])
import data_tracks as DT_
for id in TR:
    a_=DT_.T[id].get('start_at')
    if a_: TR[id]['start']=int(np.hypot(np.array(TR[id]['x'])-a_[0],np.array(TR[id]['n'])-a_[1]).argmin())
json.dump({'tracks':TR,'bridge':BR},open('data/tracks.json','w'),separators=(',',':'))
# ---------- walls and roofs ----------
STY={'red':0,'yellow':1,'plaster':2,'concrete':3,'glass':4,'dark':5,'wood':6,'metal':7,'white':8}
V=[];I=[];CH={};WALLS=[];SHOPS=[];CHK={'holes':[],'chim':[],'tall':[]}
RED=[(150,72,52),(136,62,46),(160,84,60),(122,58,46),(146,80,62)];YEL=[(196,164,112),(184,150,104),(204,176,128)];PLA=[(226,214,190),(214,196,160),(200,170,120),(196,190,180),(222,206,196),(178,186,184),(206,150,110)];TILE=[(150,68,46),(136,60,44),(162,80,54),(120,62,50)];SLATE=[(62,64,70),(74,74,78),(54,56,62)]
def col(s,d):
    N={'red':(150,70,52),'white':(232,230,224),'yellow':(204,176,120),'black':(44,44,48),'grey':(140,140,142),'gray':(140,140,142),'brown':(110,78,60),'green':(96,120,100),'blue':(90,110,140),'beige':(214,200,170),'maroon':(110,46,42),'silver':(170,174,178)}
    if not s: return d
    s=s.lower().split(';')[0]
    if s[0]=='#' and len(s)==7: return tuple(int(s[i:i+2],16) for i in(1,3,5))
    for k in N:
        if k in s: return N[k]
    return d
def jit(c,k=10): j=rnd.uniform(-k,k);return tuple(int(max(0,min(255,v+j+rnd.uniform(-3,3)))) for v in c)
nv=0;stat={};DRAWN=[]
class Mesh:
    def __init__(s): s.v=[];s.i=[];s.h=[]
# a cell of 300 m is laid out along a Hilbert line of 8 x 8 blocks, so that what the camera (or the sun's shadow picture) needs of it is one stretch of the list
def hil(x,y,n=8):
    d=0;s=n//2
    while s>0:
        rx=int((x&s)>0);ry=int((y&s)>0);d+=s*s*((3*rx)^ry)
        if ry==0:
            if rx==1: x=n-1-x;y=n-1-y
            x,y=y,x
        s//=2
    return d
cells={}
def cell(c):
    k=(int((c[0]+2400)//300),int((2100-c[1])//300));return cells.setdefault(k,Mesh())
def tri(m,P3,uv,nrm,meta,c,idx): b=len(m.v);m.v+= [(p[0],p[1],p[2],u[0],u[1],nrm,meta,c) for p,u in zip(P3,uv)];m.i+=[b+i for i in idx]
def tess(ext,holes=()):
    r=[np.asarray(ext)]+[np.asarray(h) for h in holes];v=np.vstack(r);e=np.cumsum([len(x) for x in r]).astype(np.uint32);return v,earcut.triangulate_float64(v,e)
def ring(p):
    q=np.array(p.exterior.coords)[:-1];return q if Polygon(q).exterior.is_ccw else q[::-1]
def nrm3(a,b,c):
    n=np.cross(np.subtract(b,a),np.subtract(c,a));l=np.linalg.norm(n);return n/l if l>1e-9 else np.array([0,1,0.])
def addtris(m,v3,ix,meta,c):
    ix=np.asarray(ix).reshape(-1,3)
    for t in ix:
        a,b,d=(v3[t[0]],v3[t[1]],v3[t[2]]);A=(a[0],a[2],-a[1]);Bb=(b[0],b[2],-b[1]);Cc=(d[0],d[2],-d[1]);n=nrm3(A,Bb,Cc)
        if n[1]<0: Bb,Cc=Cc,Bb;n=-n
        tri(m,(A,Bb,Cc),((0,0),(0,0),(0,0)),n,meta,c,(0,1,2))
lmout={}
SKIP=('budolfi','stenhus','utzon','musikkens','nordkraft','slot','ansgar','frue','frelser','tower','kunsten','nsbkirke','raadhus','hvidehus','kennedy','station','salling','toldbod','olufsen')
def nameof(b):
    nm=NAMES.get(b['name'])
    if b['g'].get('building')=='train_station': nm='station'
    if nm is None and b.get('par') is not None: nm=NAMES.get(outl[b['par']]['name'])
    if nm is None and 236<b['c'][0]<300 and -92<b['c'][1]<-42 and b['part']: nm='utzon'
    return nm
VILLA_=look.VILLA
GONE={i for i,b in enumerate(B) if nameof(b) in SKIP or b['min']>.5} # modelled by hand, or standing on legs: they hide no wall
for bi,b in enumerate(B):
    rnd.new(b['new']);p=b['p'];g=b['g'];name=NAMES.get(b['name']);par=b.get('par')
    if name is None and par is not None: name=NAMES.get(outl[par]['name'])
    if name is None and 236<b['c'][0]<300 and -92<b['c'][1]<-42 and b['part']: name='utzon'
    if b['g'].get('building')=='train_station': name='station'
    if name:
        lmout.setdefault(name,[]).append({'poly':[[round(x,2),round(y,2)] for x,y in ring(p)],'levels':b['lv'],'ground':round(float(H(*b['c'])),2),'tags':{k:v for k,v in g.items() if k!='email'}})
        if b['min']<=2.2: DRAWN.append(b['p'])
        if name in('budolfi','stenhus','utzon','musikkens','nordkraft','slot','ansgar','frue','frelser','tower','kunsten','nsbkirke','raadhus','hvidehus','kennedy','station','salling','toldbod','olufsen'): continue
    simp=p.simplify(.35);p=simp if simp.is_valid and simp.geom_type=='Polygon' and simp.area>5 else p
    if b['min']<=2.2 and not(name in SKIP): DRAWN.append(p)
    HB_=lambda c_:hil(min(7,int(((c_[0]+2400)%300)/37.5)),min(7,int(((2100-c_[1])%300)/37.5)))
    gates=[(PSC[i_],float(H(*PSC[i_].centroid.coords[0]))+PSG[i_]['top']) for i_ in b['pas']]
    q=ring(p);n=len(q);c=b['c'];m=cell(c);m.h.append((len(m.i)//3,HB_(c)));y0=float(min(H(q[:,0],q[:,1])))-.4;yb=float(H(*c));k=b['k'];new=False
    try: new=int(str(g.get('start_date','0'))[:4])>1985
    except: pass
    mat=(g.get('building:material')or'').lower();harb=c[0]>420 and c[1]>-420 and c[1]<200 or (c[1]>560 and c[1]<900 and b['fl']>=4);seed=(bi*73+int(abs(c[0]))*7)%251
    r=rnd.random()
    if k in('shed','allotment_house','garage','garages','service') and b['a']<90: st='wood';cl=jit(rnd.choice([(96,60,50),(70,74,72),(120,110,98),(60,66,84),(150,140,126)]))
    elif k in('industrial','warehouse','supermarket','retail') : st='metal' if r<.6 else 'concrete';cl=jit(rnd.choice([(150,152,152),(120,124,130),(176,172,162),(96,102,110)]))
    elif 'glass' in mat: st='glass';cl=(90,110,120)
    elif 'concrete' in mat or (b['fl']>=6 and not 'brick' in mat and r<.55): st='concrete';cl=jit((196,194,188))
    elif harb and b['a']>250: st=['dark','concrete','glass','red'][min(3,int(r*4))];cl=jit({'dark':(74,66,64),'concrete':(190,188,182),'glass':(96,112,122),'red':(140,72,56)}[st])
    elif k in('detached','house','semidetached_house','terrace'): st='red' if r<.42 else 'yellow' if r<.72 else 'white';cl=jit({'red':rnd.choice(RED),'yellow':rnd.choice(YEL),'white':(226,222,212)}[st])
    else:
        old=b['dc']<900
        if 'plaster' in mat: r=.9
        if 'brick' in mat: r=min(r,.6)
        st='red' if r<(.60 if old else .55) else 'yellow' if r<.74 else 'plaster';cl=jit({'red':rnd.choice(RED),'yellow':rnd.choice(YEL),'plaster':rnd.choice(PLA)}[st])
    cl=col(g.get('building:colour'),cl);rs=LOOK.shape(b,b['rs']);st,cl,rt_=LOOK.paint(b,st,cl,None)
    flat=rs=='flat' or (rs is None and (k in('industrial','warehouse','supermarket','retail','parking') and b['a']>300 or st in('glass','concrete','dark') or b['a']>1500 or b['fl']>=7))
    if b['a']<30 and rs is None: flat=rnd.random()<.5
    tile=col(g.get('roof:colour'),jit(rnd.choice(TILE if rnd.random()<(.86 if st in('red','yellow','white','plaster') else .3) else SLATE),8));tile=rt_ or tile;eave=b['eave'];ys=y0+.4+eave
    # which walls touch a neighbour
    near=[j for j in tr.query(p.buffer(.8)) if j!=bi];wall=[]
    for i in range(n):
        a_,b_=q[i],q[(i+1)%n];d=b_-a_;L=np.hypot(*d)
        if L<.05: wall.append((a_,b_,L,0,0,None,None));continue
        d/=L;o=np.array([d[1],-d[0]]);mid=(a_+b_)/2;hit=None
        for t in(.5,.25,.75):
            pt=Point(a_+d*L*t+o*.55)
            for j in near:
                if j not in GONE and B[j]['p'].contains(pt) and B[j]['p'].contains(Point(a_+d*L*t+o*2.)): hit=max(hit or 0,B[j]['eave']+float(H(*B[j]['c']))-yb);break
            else: hit=None;break
        if hit is not None: # the neighbour may be lower or end sooner than the three points say: what shows is a wall, not a hole under the roof
            hs_=[]
            for t in np.linspace(min(.45,.12/L),1-min(.45,.12/L),max(4,int(L/1.1)+1)):
                pt=Point(a_+d*L*t+o*.55);hs_.append(max([B[j]['eave']+float(H(*B[j]['c']))-yb for j in near if j not in GONE and B[j]['p'].contains(pt)],default=-9.))
            cov=min(hs_)
        else: cov=None
        wall.append((a_,b_,L,d,o,hit,cov))
    floors=b['fl'];tiley=st in('red','yellow','white','plaster');sl=math.tan(math.radians(43 if tiley and b['dc']<1400 else 30));roofs=[];RF=None;rq=random.Random(seed*11+bi*3+1);risers=[]
    obb=p.minimum_rotated_rectangle;oq=np.array(obb.exterior.coords)[:4];e0=oq[1]-oq[0];e1=oq[2]-oq[1];l0,l1=np.hypot(*e0),np.hypot(*e1);fillr=p.area/max(obb.area,1e-6);old_topf=(not flat) and fillr>.80 and n<=9 and min(l0,l1)<17
    axl=(e0/l0 if l0>=l1 else e1/l1) if min(l0,l1)>1e-6 else np.array([1.,0.]);short=min(l0,l1);occ=np.array(obb.centroid.coords[0]);party=[w for w in wall if w[5] is not None and w[2]>3]
    # blocks of flats and offices from the fifties on: which of the window rhythms in js/city.js they have (0: the old kind)
    era=0;yr=str(g.get('start_date','0'))[:4];yr=int(yr) if yr.isdigit() else 0
    if name is None and k not in('detached','house','semidetached_house','terrace','church','chapel','cathedral') and b['a']>150 and st in('red','yellow','plaster','concrete','white') and (floors>=2 and (b['dc']>780 or yr>1945) or floors>=6): era=1+(bi*7+seed)%7 if st!='concrete' else (2,3,6,5)[(bi+seed)%4]
    # ---- which roof: what the map says, or what such a house would have
    kind='flat' if flat else {'gabled':'gabled','hipped':'hipped','half-hipped':'half','mansard':'mansard','gambrel':'mansard','skillion':'shed','pyramidal':'hipped','quadruple_saltbox':'hipped','saltbox':'gabled'}.get(rs)
    u_=rq.random()
    if flat and rs is None and k in('industrial','warehouse') and b['a']>450 and fillr>.7 and 14<short<80: kind='saw' if u_<.3 else 'low' if u_<.78 else 'flat'
    if kind is None:
        if k in('detached','house','semidetached_house'): kind='gabled' if u_<.5 else 'half' if u_<.72 else 'hipped' if u_<.95 else 'mansard'
        elif b['a']<45 or k in('shed','garage','garages','allotment_house','service'): kind='gabled' if u_<.6 else 'shed'
        elif party: kind='mansard' if floors>=3 and b['dc']<950 and u_<.18 else 'gabled'
        else: kind='gabled' if u_<.6 else 'half' if u_<.72 else 'hipped' if u_<.93 or floors<2 or b['dc']>1300 else 'mansard'
    if era and kind in('gabled','half','hipped') and not rs: sl=math.tan(math.radians(27)) # the low roofs of the fifties
    if k in('detached','house') and kind!='mansard' and not rs: sl=math.tan(math.radians(45 if u_*7%1<.6 else 35))
    ov=0.;zb_=ys;kinds=[];sl_e=sl
    near_=(b['d'] if b['new'] else b['d0'])
    if kind not in('flat','saw'):
        if kind=='low': sl=math.tan(math.radians(11))
        if kind=='shed': sl=math.tan(math.radians(13 if b['a']>45 else 20))
        ov=.35 if b['a']>55 and kind not in('low','shed') else .12
        if kind=='mansard': ov=.18
        ax_=axl
        if party: dv=max(party,key=lambda w:w[2])[3];ax_=np.array([dv[1],-dv[0]]) # the ridge runs across the party wall
        hx_=abs((q-occ)@ax_).max();push=[];lowi=max(range(len(wall)),key=lambda i:(wall[i][5] is None)*1000+wall[i][2]) if kind=='shed' else -1
        for i,(a_,b_,L,d,o,hit,cov) in enumerate(wall):
            if L<.05: kinds.append('e');push.append(0.);continue
            g_=hit is not None;e_=R_.BIG
            if kind=='shed': g_=i!=lowi
            elif not g_ and kind in('gabled','half','low') and fillr>.5 and abs(d@ax_)<.5 and abs(((a_+b_)/2-occ)@ax_)>.55*hx_ and L<19:
                g_=True;e_=R_.BIG if kind!='half' else .5*min(short/2,6.5/sl)
            kinds.append('g' if g_ else 'e');push.append(e_ if g_ else 0.)
        if 'e' not in kinds: kind='flat';ov=0.
    if kind in('flat',): v,ix=tess(q);roofs.append((np.c_[v,np.full(len(v),ys-.0)],ix))
    elif kind=='saw': # north lights over a hall: teeth across the long side, glass in the upright faces
        N_=np.array([-axl[1],axl[0]]);s_all=(q-occ)@axl;s0_,s1_=s_all.min(),s_all.max();nt=max(2,int(round((s1_-s0_)/7.)));wT=(s1_-s0_)/nt;hT=min(2.6,wT*.42)
        sawh=lambda P_:hT*(np.clip(((np.asarray(P_)-occ)@axl-s0_)/wT,1e-6,nt-1e-6)%1.)
        for i in range(nt):
            c0=occ+axl*(s0_+i*wT);c1=occ+axl*(s0_+(i+1)*wT)
            for g_ in R_.polys_of(p.intersection(Polygon([c0-N_*900,c1-N_*900,c1+N_*900,c0+N_*900]))): v,ix=R_.tess(g_);roofs.append((np.c_[v,ys+hT*np.clip(((v-occ)@axl-(s0_+i*wT))/wT,0,1)],ix))
            if i<nt-1:
                I=p.intersection(LineString([c1-N_*900,c1+N_*900]))
                for g_ in (I.geoms if hasattr(I,'geoms') else [I]):
                    if g_.geom_type=='LineString' and g_.length>.3: cc_=sorted(np.asarray(g_.coords),key=lambda c_:c_@N_);risers.append((cc_[0],cc_[-1]))
    else:
        capd=min(6.5/sl,short/2+ov+.3) if kind!='shed' else R_.BIG;forced=()
        if kind=='mansard': sl_e=2.9;d1=ov+.95;f_=R_.pw([(0,0),(d1,d1*sl_e),(d1+40,d1*sl_e+40*.36)]);forced=(d1,);capd=min(d1+4.5,short/2+ov+.3)
        else: f_=R_.pw([(0,0),(200,200*sl)])
        C_,ext_=R_.plan(q,kinds,ov,push);RF=R_.Roof(C_,ext_,f_,forced,cap=capd);zb_=ys-float(f_(ov));ms_=RF.mesh()
        ar_=R_.area_of(ms_)
        if abs(ar_-C_.area)>max(.08,.006*C_.area): # a roof that does not cover exactly what it should is not built: the house gets a flat one
            CHK['holes'].append([bi,round(float(c[0]),1),round(float(-c[1]),1),round(ar_,2),round(C_.area,2)]);RF=None;kind='flat';ov=0.;zb_=ys;v,ix=tess(q);roofs.append((np.c_[v,np.full(len(v),ys-.0)],ix))
        else:
            for v,h_,ix in ms_: roofs.append((np.c_[v,zb_+h_],ix))
    ybase=y0+b['min']
    shop=b['a']>60 and k not in VILLA_ and st in('red','yellow','plaster','white','concrete') and name not in('mariae','markus');u0=0;bay=2.5+(seed%7)*.12
    fr=0;TOPS=[]
    for wi_,(a_,b_,L,d,o,hit,cov) in enumerate(wall):
        if L<.05: TOPS.append(None);continue
        hw_=0
        if RF is not None: ps=[(a_+(b_-a_)*t_,L*t_,zb_+float(h_)) for t_,h_ in RF.profile(a_,b_)]
        elif kind=='saw':
            sa_,sb_=(a_-occ)@axl,(b_-occ)@axl;ts_=[0.,1.]
            if abs(sb_-sa_)>1e-6:
                for j_ in range(1,nt):
                    t_=(s0_+j_*wT-sa_)/(sb_-sa_)
                    if .002<t_<.998: ts_+=[t_-.0015/L,t_+.0015/L]
            ps=[(a_+(b_-a_)*t_,L*t_,ys+float(sawh(a_+(b_-a_)*t_))) for t_ in sorted(ts_)]
        else: ps=[(a_,0.,ys),(b_,L,ys)]
        cutw=[]
        for cr_,zt_ in gates:
            X_=LineString([a_,b_]).intersection(cr_)
            if X_.is_empty or X_.length<.4 or X_.geom_type!='LineString': continue
            t0_,t1_=sorted(float((np.array(c_)-a_)@d)/L for c_ in(X_.coords[0],X_.coords[-1]));cutw.append((max(0.,t0_),min(1.,t1_),zt_))
        for t0_,t1_,zt_ in cutw:
            for t_ in(t0_,t1_):
                for q_,(u0_,u1_) in enumerate(zip(ps,ps[1:])):
                    if u0_[1]+.02<t_*L<u1_[1]-.02: f_t=(t_*L-u0_[1])/(u1_[1]-u0_[1]);ps=ps[:q_+1]+[(a_+(b_-a_)*t_,L*t_,u0_[2]+(u1_[2]-u0_[2])*f_t)]+ps[q_+1:];break
        TOPS.append(ps);hmax=max(z_ for _,_,z_ in ps)-ys
        if cov is not None and cov>=eave+hmax-.3: u0+=L;continue
        blank=1 if hit is not None or L<1.7 or name in('mariae','markus') else 0
        sh=0
        if shop and not blank and L>3.4: sh=LOOK.shop(b,(a_+b_)/2,o)
        tb=era
        if sh: # which shop is the first one here: the next is always five further on in the list, and no two of a kind stand close
            nb_=max(1,round(L/bay));best=None
            for q_ in range(16):
                t_=(seed+q_*7)%16;c_=0
                for u_ in range(math.ceil(nb_/2)):
                    pu=a_+d*min(L,(2*u_+1)*L/nb_);c_+=sum(1./(4+math.hypot(z_[0]-pu[0],z_[1]-pu[1])) for z_ in SHOPS if z_[2]==(t_+5*u_)%16 and abs(z_[0]-pu[0])<34 and abs(z_[1]-pu[1])<34)
                if best is None or c_<best[0]-1e-9: best=(c_,t_)
            tb=best[1]
            if LOOK.bar((a_+b_)/2,o): tb=3 # the bar street: a cafe and a bottle shop in turn (js/city.js, js/detail.js)
            elif tb==3: tb=11 # the same coffee, but five further on as everywhere
            SHOPS+=[(*(a_+d*min(L,(2*u_+1)*L/nb_)),(tb+5*u_)%16) for u_ in range(math.ceil(nb_/2))]
        wc_=0 if blank and hit is not None else wclass(a_,b_,o,L);WCN[wc_]+=1
        lowy=ybase if cov is None or cov<0 else max(ybase,ys-.4 if cov>=eave-.3 else y0+.4+cov-.5)
        nr=np.array([o[0],0,-o[1]])
        if not blank and b['d']<75 and b['a']>60:
            mm=(a_+b_)/2;td,ti=trO.query(mm);vv=allO[ti]-mm;t2,i2=trT.query(mm);v2=allp[i2]-mm
            if (t2<td or td>=62 or (vv@o)<=0) and t2<62 and (v2@o)>0: td,vv=t2,v2
            if td<62 and (vv@o)>0 and not cutw: WALLS.append([round(float(a_[0]),2),round(float(-a_[1]),2),round(float(b_[0]),2),round(float(-b_[1]),2),round(y0+.4,2),round(eave,2),floors,{3.2:0,2.9:1,4.2:2}[b['fh']],STY[st],seed,*[int(v) for v in cl],max(1,round(L/bay)),1+tb if sh else 0,round(float(td),1),0 if sh else tb])
        for (p0,t0,h0),(p1,t1,h1) in zip(ps,ps[1:]):
            if t1-t0<1e-4: continue
            lw_=max([lowy]+[zt_ for t0_,t1_,zt_ in cutw if t0_*L-.01<(t0+t1)/2<t1_*L+.01])
            if lw_>=min(h0,h1)-.05: continue
            P3=((p0[0],lw_,-p0[1]),(p1[0],lw_,-p1[1]),(p1[0],h1,-p1[1]),(p0[0],h0,-p0[1]));w0=lw_-y0-.4
            nb=max(1,round(L/bay));q0,q1=t0/L*nb,t1/L*nb;tri(m,P3,((q0,w0),(q1,w0),(q1,h1-y0-.4),(q0,h0-y0-.4)),nr,(STY[st],seed,min(30,floors)|(wc_<<5),(1 if blank else 0)|(sh<<1)|((tb&7)<<2)|({3.2:0,2.9:1,4.2:2}[b['fh']]<<5)|((tb>>3)<<7)),(*cl,min(255,int(round(L/nb/.02)))),(0,1,2,0,2,3))
        u0+=L
    for cr_,zt_ in gates: # inside a gateway: two walls and a ceiling
        for g_ in shapely.get_parts(cr_.intersection(p)):
            if g_.geom_type!='Polygon' or g_.area<.5: continue
            r_=ring(g_)
            for a_,b_ in zip(r_,np.roll(r_,-1,0)):
                if np.hypot(*(b_-a_))<.15 or p.exterior.distance(Point((a_+b_)/2))<.06: continue
                e_=(b_-a_)/np.hypot(*(b_-a_));zf_=float(min(H(*a_),H(*b_)))-.3;tri(m,((b_[0],zf_,-b_[1]),(a_[0],zf_,-a_[1]),(a_[0],zt_,-a_[1]),(b_[0],zt_,-b_[1])),((0,0),(np.hypot(*(b_-a_)),0),(np.hypot(*(b_-a_)),zt_-zf_),(0,zt_-zf_)),np.array([-e_[1],0,-e_[0]]),(3,seed,1,1),tuple(int(v_*.86) for v_ in cl[:3]),(0,1,2,0,2,3))
            v_,ix_=tess(r_);tri(m,[(q_[0],zt_,-q_[1]) for q_ in v_],[(0,0)]*len(v_),np.array([0,-1.,0]),(11,seed,1,0),(176,172,164),[int(k_) for t_ in np.asarray(ix_).reshape(-1,3) for k_ in ((t_[0],t_[2],t_[1]) if (v_[t_[1]][0]-v_[t_[0]][0])*(v_[t_[2]][1]-v_[t_[0]][1])>(v_[t_[1]][1]-v_[t_[0]][1])*(v_[t_[2]][0]-v_[t_[0]][0]) else t_)])
    for a_,b_ in risers: tri(m,((a_[0],ys,-a_[1]),(b_[0],ys,-b_[1]),(b_[0],ys+hT,-b_[1]),(a_[0],ys+hT,-a_[1])),((0,0),)*4,np.array([axl[0],0,-axl[1]]),(13,seed,1,0),(120,136,150),(0,1,2,0,2,3))
    # balconies on the sunny sides of the blocks of flats: a slab, a front and two cheeks each, standing out from the wall
    if (era or (harb and b['a']>250 and st in('dark','concrete','red','glass'))) and floors>=3 and name is None and near_<430 and k not in('office','commercial','retail','school','hospital','industrial','parking','hotel','civic','public','university'):
        gl_=(harb and seed%3>0) or seed%5==0;bc_=(118,140,150) if gl_ else ((214,212,204),(196,194,188),cl,(150,152,154),(206,200,186))[seed%5];fhb=b['fh'];NB_=0
        for wi_,(a_,b_,L,d,o,hit,cov) in enumerate(wall):
            if L<8.5 or hit is not None or o@np.array([-.45,-.9])<.15: continue
            seen_=wclass(a_,b_,o,L);nb=max(1,round(L/bay));bw_b=L/nb;W_=min(bw_b*.92,3.3)/2;D_=1.25
            for i in range(nb):
                if (i+seed)%3!=1 or (nb>3 and i in(0,nb-1)): continue
                ce=a_+d*(i+.5)*bw_b;A_,B_=ce-d*W_,ce+d*W_;A2,B2=A_+o*D_,B_+o*D_
                for f_i in range(1,floors):
                    z0=y0+.4+f_i*fhb-.14;z1=z0+1.14;v3=lambda q_,z:(q_[0],z,-q_[1]);mp=((13 if gl_ else 3)+(32 if seen_ else 0),seed,1 if gl_ else 0,65);ms_b=(11+(32 if seen_ else 0),seed,1,0);rf_=((ce[0]+2700)*.2,(-ce[1]+2700)*.2-2);uvb=lambda *k_:(rf_,)*4 if seen_ else k_;NB_+=1
                    tri(m,(v3(A2,z0),v3(B2,z0),v3(B2,z1),v3(A2,z1)),uvb((0,0),(1,0),(1,.6),(0,.6)),np.array([o[0],0,-o[1]]),mp,bc_,(0,1,2,0,2,3))
                    tri(m,(v3(A_,z0),v3(A2,z0),v3(A2,z1),v3(A_,z1)),uvb((0,0),(.5,0),(.5,.6),(0,.6)),np.array([-d[0],0,d[1]]),mp,bc_,(0,1,2,0,2,3))
                    tri(m,(v3(B2,z0),v3(B_,z0),v3(B_,z1),v3(B2,z1)),uvb((0,0),(.5,0),(.5,.6),(0,.6)),np.array([d[0],0,-d[1]]),mp,bc_,(0,1,2,0,2,3))
                    tri(m,(v3(A_,z0),v3(B_,z0),v3(B2,z0),v3(A2,z0)),uvb((0,0),(0,0),(0,0),(0,0)),np.array([0,-1.,0]),ms_b,(150,148,142),(0,1,2,0,2,3))
        CHK['balc']=CHK.get('balc',0)+NB_
    if RF is not None and ov>=.3: # boxed eaves with a gutter: the roof stands out over the wall
        nW=len(wall);trim_=(214,208,196) if st!='red' or seed%3 else (188,180,166);zn_=(92,96,100)
        for i in range(nW):
            a_,b_,L,d,o,hit,cov=wall[i]
            if L<2.4 or kinds[i]!='e': continue
            ends=[]
            for j_,pt_ in((i-1,a_),((i+1)%nW,b_)):
                o2=wall[j_][4]
                if kinds[j_]=='e' and wall[j_][2]>=.05 and 1+o@o2>.3: ends.append(pt_+(o+o2)*ov/(1+o@o2))
                else: ends.append(pt_+o*ov)
            A2,B2=ends;zs_=zb_-.11
            tri(m,((a_[0],zs_,-a_[1]),(b_[0],zs_,-b_[1]),(B2[0],zs_,-B2[1]),(A2[0],zs_,-A2[1])),((0,0),)*4,np.array([0,-1.,0]),(11,seed,1,0),trim_,(0,1,2,0,2,3))
            if near_<130 and L>3: tri(m,((A2[0],zs_,-A2[1]),(B2[0],zs_,-B2[1]),(B2[0],zb_+.03,-B2[1]),(A2[0],zb_+.03,-A2[1])),((0,0),)*4,np.array([o[0],0,-o[1]]),(11,seed,1,0),zn_,(0,1,2,0,2,3))
    if kind=='flat' and b['a']>60 and 'far' not in b: # parapet
        inn=p.buffer(-.35,join_style=2)
        if inn.geom_type=='Polygon' and len(inn.exterior.coords)>3:
            for (a_,b_,L,d,o,hit,cov) in wall:
                if L<.3 or (hit is not None and hit>=eave-.3): continue
                P3=((a_[0],ys,-a_[1]),(b_[0],ys,-b_[1]),(b_[0],ys+.55,-b_[1]),(a_[0],ys+.55,-a_[1]));tri(m,P3,((0,ys-y0-.4),(L,ys-y0-.4),(L,ys-y0+.2),(0,ys-y0+.2)),np.array([o[0],0,-o[1]]),(STY[st],seed,floors,1|(era<<2)|({3.2:0,2.9:1,4.2:2}[b['fh']]<<5)),cl,(0,1,2,0,2,3));a2=a_-o*.3;b2=b_-o*.3;P3=((a_[0],ys+.55,-a_[1]),(b_[0],ys+.55,-b_[1]),(b2[0],ys+.55,-b2[1]),(a2[0],ys+.55,-a2[1]));tri(m,P3,((0,0),)*4,np.array([0,1.,0]),(11,seed,0,0),tuple(int(v*.8) for v in cl),(0,1,2,0,2,3));P3=((b2[0],ys,-b2[1]),(a2[0],ys,-a2[1]),(a2[0],ys+.55,-a2[1]),(b2[0],ys+.55,-b2[1]));tri(m,P3,((0,0),)*4,np.array([-o[0],0,o[1]]),(11,seed,0,0),cl,(0,1,2,0,2,3))
    rc=(jit((92,90,88),8) if not g.get('roof:colour') else tile) if flat else tile;rm=11 if flat else (9 if tile[0]>tile[2]*1.4 else 10)
    if kind in('saw','low'): rm=12;rc=((168,172,174),(150,156,160),(128,134,140),(176,170,160))[seed%4]
    elif kind!='flat' and not tiley and tile[0]<=tile[2]*1.4 and seed%3==0: rm=12 # zinc and sheet metal on the newer pitched roofs
    for v3,ix in roofs: addtris(m,v3,ix,(rm,seed,0,0),rc)
    box_=lambda ce,ax1,hw1,hw2,z0_,z1_,ms_,cs_,mt_,ct_:[tri(m,[((ce+u1*sa*hw1+u2*sb*hw2)[0],zz,-(ce+u1*sa*hw1+u2*sb*hw2)[1]) for (sa,sb,zz) in((-1,-1,z0_),(1,-1,z0_),(1,-1,z1_),(-1,-1,z1_))],((0,0),(hw1/1.3,0),(hw1/1.3,(z1_-z0_)/1.5),(0,(z1_-z0_)/1.5)),np.array([-u2[0],0,u2[1]]),ms_,cs_,(0,1,2,0,2,3)) for u1,u2,hw1,hw2 in((ax1,np.array([-ax1[1],ax1[0]]),hw1,hw2),(np.array([-ax1[1],ax1[0]]),-ax1,hw2,hw1),(-ax1,-np.array([-ax1[1],ax1[0]]),hw1,hw2),(-np.array([-ax1[1],ax1[0]]),ax1,hw2,hw1))]+[tri(m,[((ce+ax1*sa*hw1+np.array([-ax1[1],ax1[0]])*sb*hw2)[0],z1_,-(ce+ax1*sa*hw1+np.array([-ax1[1],ax1[0]])*sb*hw2)[1]) for sa,sb in((-1,-1),(1,-1),(1,1),(-1,1))],((0,0),)*4,np.array([0,1.,0]),mt_,ct_,(0,1,2,0,2,3))]
    near_=(b['d'] if b['new'] else b['d0'])
    # dormers along the street
    if RF is not None and kind in('gabled','half','hipped','mansard') and b['d']<170 and tiley and floors>=2 and b['a']>80 and name not in('mariae','markus'):
        dep=RF.m-ov;rr=random.Random(seed*7+bi);want=rr.random()<.62 or kind=='mansard';zinc=(70,74,78);dc_=rr.choice([(226,222,212),(214,208,194),cl,(150,152,150)]);di=.95 if kind!='mansard' else .28;fh_=1.62
        for wi_,(a_,b_,L,d,o,hit,cov) in enumerate(wall):
            if L<5.5 or hit is not None or kinds[wi_]!='e': continue
            back=di+(fh_-.28)/sl_e+.1
            if want and dep>back+.5 and (kind=='mansard' or dep*sl>di*sl+fh_+.1):
                k_=int((L-2.4)//rr.choice([3.0,3.6,4.4]));
                for i in range(max(0,k_)):
                    mid=a_+d*(L*(i+.5)/k_);W_=.66;z0=ys+di*sl_e;zt=z0+fh_-.28
                    f0=mid-o*di
                    if min(p.exterior.distance(Point(*(mid-o*back+d*W_*s_))) for s_ in(-1,1))<back-.25: continue # no dormer where the roof turns the corner
                    A=f0-d*W_;Bb=f0+d*W_;A2=mid-o*back-d*W_;B2=mid-o*back+d*W_;v3=lambda q_,z:(q_[0],z,-q_[1]);nr=np.array([o[0],0,-o[1]])
                    tri(m,(v3(A,z0-.25),v3(Bb,z0-.25),v3(Bb,zt),v3(A,zt)),((0,.62),(1,.62),(1,.62+zt-z0+.25),(0,.62+zt-z0+.25)),nr,(8,(seed+i*37)%251,1,0),(*dc_,66),(0,1,2,0,2,3))
                    for sg_,P_,Q_ in((-1,A,A2),(1,Bb,B2)):
                        idx=(0,1,2) if sg_>0 else (0,2,1);tri(m,(v3(P_,z0-.1),v3(Q_,zt),v3(P_,zt)),((0,0),)*3,np.array([d[0]*sg_,0,-d[1]*sg_]),(11,seed,1,0),zinc,idx)
                    e_=.14;C0=A-d*e_+o*e_;C1=Bb+d*e_+o*e_;C2=B2+d*e_;C3=A2-d*e_;tri(m,(v3(C0,zt+.02),v3(C1,zt+.02),v3(C2,zt+.10),v3(C3,zt+.10)),((0,0),)*4,np.array([0,1.,0]),(11,seed,1,0),zinc,(0,1,2,0,2,3));tri(m,(v3(C0,zt-.10),v3(C1,zt-.10),v3(C1,zt+.02),v3(C0,zt+.02)),((0,0),)*4,nr,(11,seed,1,0),(200,198,190),(0,1,2,0,2,3))
    if not flat and old_topf and b['a']>70 and near_<420 and tiley and rnd.random()<.8: rnd.uniform(-.3,.3) # the dice as they always fell
    # chimneys: on the ridge, where a flue comes up, standing in the roof
    if RF is not None and kind in('gabled','half','hipped','mansard') and b['a']>60 and tiley and (near_<520 or rq.random()<.2) and rq.random()<.8 and 'far' not in b:
        tops=RF.top();ztop=zb_+float(f_(RF.lv[-1]))
        if tops:
            tp=max(tops,key=lambda g_:g_.area);rb=np.array(tp.minimum_rotated_rectangle.exterior.coords)[:4];ea,eb=rb[1]-rb[0],rb[2]-rb[1];la,lb=np.hypot(*ea),np.hypot(*eb);ta=(ea/la if la>=lb else eb/lb) if max(la,lb)>1e-6 else axl;hl=max(la,lb)/2;ce=rb.mean(0);tn_=np.array([-ta[1],ta[0]])
            for s_ in([1,-1] if hl>6.5 and rq.random()<.6 else [1]):
                ch=ce+ta*hl*s_*rq.uniform(.25,.8);w1,w2=(.34,.25) if b['a']>120 else (.27,.22)
                if RF.capped: ch=ch+tn_*(min(la,lb)/2-.45)*rq.choice([-1,1])
                cs_=[ch+ta*sa*w1+tn_*sb*w2 for sa,sb in((-1,-1),(1,-1),(1,1),(-1,1))]
                if not all(p.contains(Point(*c_)) for c_ in cs_): continue
                zr=zb_+RF.f(RF.depth(np.array(cs_)));zb=float(zr.min())-.35;zt=ztop+(1.0 if b['a']>120 else .75);brick_=(128,64,50) if st!='yellow' or seed%2 else (176,146,100)
                box_(ch,ta,w1,w2,zb,zt,(0,seed,0,1),brick_,(11,seed,1,0),(50,46,44));CHK['chim'].append([round(float(ch[0]),2),round(float(-ch[1]),2),round(zb,2),round(float(zr.min()),2),bi])
                if near_<140: box_(ch+ta*w1*.4,ta,.11,.11,zt,zt+.32,(0,seed,0,1),(150,84,58),(11,seed,1,0),(30,28,27))
    # what stands on a flat roof: lift and stair heads, vents, plant behind louvres, roof lights, solar panels, a mast
    if kind=='flat' and b['a']>140 and b['eave']>5 and name is None:
        inn=p.buffer(-2.3,join_style=2);inn=max(R_.polys_of(inn),key=lambda g_:g_.area,default=None)
        if inn is not None:
            x0_,y0__,x1_,y1_=inn.bounds;used_=[];an_=np.array([-axl[1],axl[0]]);lt_=(176,174,168);dk_=(84,88,92)
            def spot(hw1,hw2,tries=14):
                for _ in range(tries):
                    ce=np.array([rq.uniform(x0_,x1_),rq.uniform(y0__,y1_)]);r_=max(hw1,hw2)
                    if all(inn.contains(Point(*(ce+axl*sa*hw1+an_*sb*hw2))) for sa,sb in((-1,-1),(1,-1),(1,1),(-1,1))) and all(np.hypot(*(ce-c_))>r_+r2+.6 for c_,r2 in used_): used_.append((ce,r_));return ce
            big=b['a']>500;off=k in('office','commercial','retail','hospital','school','university','hotel','supermarket','civic','public') or floors>=5
            if floors>=4:
                for _ in range(1+(b['a']>1100)):
                    ce=spot(1.6,2.0)
                    if ce is not None: box_(ce,axl,1.6,2.0,ys,ys+2.5,(STY[st],seed,0,1),cl,(11,seed,1,0),rc)
            if off and big:
                ce=spot(2.6,4.2)
                if ce is not None: box_(ce,axl,2.6,4.2,ys,ys+1.9,(7,seed,0,1),dk_,(11,seed,1,0),(70,72,74))
            if (k in('industrial','warehouse','retail','supermarket','school','sports_hall') or rq.random()<.25) and b['a']>300: # a row of roof lights
                ce=spot(.9,min(9.,short*.3))
                if ce is not None:
                    for j_ in range(-3,4):
                        c2=ce+an_*j_*2.4
                        if abs(j_)*2.4<min(9.,short*.3) and inn.contains(Point(*c2)): box_(c2,axl,.8,.8,ys,ys+.42,(3,seed,0,1),lt_,(13,seed,1,0),(130,150,165))
            if rq.random()<(.42 if floors<=6 else .1) and b['a']>220: # solar panels in rows, tilted to the south
                ce=spot(min(6.,short*.22),3.4)
                if ce is not None:
                    hw=min(6.,short*.22);E_=np.array([1.,0.]);
                    for j_ in(-1,0,1):
                        c2=ce+np.array([0.,1.])*j_*2.3;A_,B_=c2-E_*hw,c2+E_*hw;dn=np.array([0.,.85])
                        tri(m,((A_[0],ys+.22,-(A_[1]-dn[1])),(B_[0],ys+.22,-(B_[1]-dn[1])),(B_[0],ys+.85,-B_[1]),(A_[0],ys+.85,-A_[1])),((0,0),)*4,np.array([0,.8,.6]),(13,seed,1,0),(40,52,84),(0,1,2,0,2,3));tri(m,((B_[0],ys+.05,-B_[1]),(A_[0],ys+.05,-A_[1]),(A_[0],ys+.85,-A_[1]),(B_[0],ys+.85,-B_[1])),((0,0),)*4,np.array([0,0,-1.]),(11,seed,1,0),(96,100,104),(0,1,2,0,2,3))
            for _ in range(min(5,int(b['a']/260)+1)):
                ce=spot(.4,.4,6)
                if ce is not None: h_=rq.choice([.5,.7,1.1]);box_(ce,axl,.38,.38,ys,ys+h_,(7,seed,0,1),(150,154,156),(11,seed,1,0),(60,62,64))
            if floors>=7 or (floors>=5 and rq.random()<.3):
                ce=spot(.3,.3)
                if ce is not None: box_(ce,axl,.09,.09,ys,ys+rq.uniform(6,9.5),(7,seed,0,1),(170,172,174),(11,seed,1,0),(170,172,174));box_(ce+axl*.25,axl,.16,.07,ys+4.6,ys+5.9,(7,seed,0,1),(212,212,208),(11,seed,1,0),(212,212,208))
    stat[st]=stat.get(st,0)+1
pickle.dump({'houses':DRAWN,'gates':[p_ for i_,p_ in enumerate(PSC)]},open('data/drawn.bin','wb'));json.dump(CHK,open('data/roofcheck.json','w'));log('roof check: holes',len(CHK['holes']),'chimneys',len(CHK['chim']),'balconies',CHK.get('balc'))
log('styles',stat,'cells',len(cells),'verts',sum(len(m.v) for m in cells.values()),'tris',sum(len(m.i) for m in cells.values())//3)
for k_,p_,l_ in(('spritten',[(-712,470),(-690,470),(-690,500),(-712,500)],12),('basin',[(1090,-255),(1200,-262),(1225,-185),(1060,-170)],3),('anlaeg',[(1100,-690),(1190,-700),(1210,-610),(1160,-600)],3)): lmout[k_]=[{'poly':[list(map(float,q_)) for q_ in p_],'levels':l_,'ground':round(float(H(*p_[0])),2),'tags':{}}] # places to look at on the new tracks
json.dump(lmout,open('data/landmarks.json','w'),indent=0);log('landmarks',{k:len(v) for k,v in lmout.items()})
buf=bytearray();ib=bytearray();meta=[];vb=0
for k,m in sorted(cells.items()):
    n=len(m.v);a=np.zeros(n,dtype=[('p','<i2',3),('s','<u2'),('uv','<u2',2),('n','i1',4),('m','u1',4),('c','u1',4)])
    P_=np.array([v[:3] for v in m.v]);a['p'][:,0]=np.round(P_[:,0]/.08);a['p'][:,1]=np.round(P_[:,1]/.02);a['p'][:,2]=np.round(P_[:,2]/.08);uv=np.array([v[3:5] for v in m.v]);a['uv'][:,0]=np.round(np.clip(uv[:,0]%600,0,1300)/.02) if 0 else np.round(np.clip(uv[:,0],0,1310)/.02);a['uv'][:,1]=np.round(np.clip(uv[:,1]+2,0,1300)/.02)
    a['n'][:,:3]=np.round(np.array([v[5] for v in m.v])*127);a['m']=np.array([v[6] for v in m.v]);a['c']=np.array([(*v[7],140) if len(v[7])==3 else v[7] for v in m.v])
    # share equal corners
    # the small things (chimneys, eaves, dormers, balconies, what stands on flat roofs) go last in the list, so a far cell can be drawn without them
    ti=np.array(m.i).reshape(-1,3);mm_=a['m'][ti[:,0]];fine=((mm_[:,0]<9)&(mm_[:,2]==0))|((mm_[:,0]>=9)&(mm_[:,2]==1))|(mm_[:,0]==8)|(mm_[:,0]==13)|(mm_[:,0]>=32);fine&=mm_[:,0]<32;hs_=np.array(m.h);tb_=hs_[np.searchsorted(hs_[:,0],np.arange(len(ti)),side='right')-1,1] # the plain balconies stay with the walls: they throw shadows, and make way for the built ones by themselves
    o1=np.nonzero(~fine)[0];o1=o1[np.argsort(tb_[o1],kind='stable')];o2=np.nonzero(fine)[0];o2=o2[np.argsort(tb_[o2],kind='stable')];tc_=np.array([[v[0],v[2]] for v in m.v])[ti] # corners of every triangle
    big_=np.searchsorted(tb_[o1],np.arange(64),side='right')*3;fin_=np.searchsorted(tb_[o2],np.arange(64),side='right')*3
    x0c,z0c=-2400+k[0]*300,-2100+k[1]*300;XY_=[None]*64
    for bx_ in range(8):
        for bz_ in range(8): XY_[hil(bx_,bz_)]=(x0c+bx_*37.5,z0c+bz_*37.5)
    mg_=[];
    for d_ in range(64):
        s_=tb_==d_;q_=tc_[s_].reshape(-1,2);mg_.append(0 if not len(q_) else int(math.ceil(max(0,XY_[d_][0]-q_[:,0].min(),q_[:,0].max()-XY_[d_][0]-37.5,XY_[d_][1]-q_[:,1].min(),q_[:,1].max()-XY_[d_][1]-37.5))))
    ti=np.vstack([ti[o1],ti[o2]]);nc0=len(o1)*3
    u,inv=np.unique(a,return_inverse=True);ix=inv[ti.ravel()].astype(np.uint32)
    lo=P_.min(0);hi=P_.max(0);meta.append({'v':vb,'n':len(u),'i':len(ib)//4,'c':len(ix),'f':nc0,'e':big_.tolist(),'g':fin_.tolist(),'m':mg_,'k':[x0c,z0c],'b':[round(float(x),1) for x in (*lo,*hi)]});buf+=u.tobytes();ib+=ix.tobytes();vb+=len(u)
log('bytes',len(buf),len(ib),'stride',a.dtype.itemsize,'unique verts',vb);open('data/city_v.bin','wb').write(buf);open('data/city_i.bin','wb').write(ib)
# ---------- lamps, trees, signals ----------
lamps=[[*(np.array(e['p'])/10)] for e in D['h'] if e['t']=='n' and e['g'].get('highway')=='street_lamp'];osm=len(lamps);lt=[tuple(l) for l in lamps]
kl=cKDTree(np.array(lamps));extra=[]
for id,t in TR.items():
    q=np.c_[t['x'],t['n']]
    for i in range(6,len(q)-6,15):
        d=q[(i+3)%len(q)]-q[i-3];d/=np.hypot(*d);sg=1 if (i//15)%2 else -1;o=np.array([d[1],-d[0]])*sg;w=min(t['r' if sg>0 else 'l'][i]+.0,t['hw'][i]+1.6);extra.append(q[i]+o*w)
for k,q,w,g in lines:
    if k in('primary','secondary','tertiary','residential','unclassified','living_street','pedestrian') and trT.query(q.mean(0))[0]<700:
        L=LineString(q)
        for s in np.arange(14,L.length-6,34): a=np.array(L.interpolate(s).coords[0]);b_=np.array(L.interpolate(s+1).coords[0]);d=b_-a;extra.append(a+np.array([d[1],-d[0]])*(w/2+1))
ls=[np.array(l) for l in lamps];cur=list(ls);grid={}
key=lambda p:(int(p[0]//20),int(p[1]//20))
for p in cur: grid.setdefault(key(p),[]).append(p)
for p in extra:
    kx_,ky_=key(p);ok=all(np.hypot(*(p-r))>19 for a in(-1,0,1) for b_ in(-1,0,1) for r in grid.get((kx_+a,ky_+b_),[]));u,v=int((p[0]-X0)/PX),int((N1-p[1])/PX)
    if ok and 0<=u<M and 0<=v<M and fpm[v,u]==0 and wat[v,u]==0: cur.append(p);grid.setdefault(key(p),[]).append(p)
# none on the racing line
ta=np.vstack([np.c_[t['x'],t['n'],t['hw']] for t in TR.values()]);tk=cKDTree(ta[:,:2])
def clear(p,m=.7): d,i=tk.query(p,k=3);return all(dd>ta[j,2]+m for dd,j in zip(d,i))
def push(p,m=.9):
    p=np.array(p,float)
    for _ in range(4):
        d,i=tk.query(p);need=ta[i,2]+m
        if d>=need: return p
        o=p-ta[i,:2];o=o/(np.hypot(*o)+1e-6);p=ta[i,:2]+o*(need+.05)
    return None
lam=[push(p) for p in cur];lam=[p for p in lam if p is not None];lam=[p for p in lam if trT.query(p)[0]<760];bq=RT['bridge'][br[0]-20:br[1]+20];bk=cKDTree(bq);lam=[p for p in lam if bk.query(p)[0]>16];log('lamps',osm,'->',len(lam))
trees=[];rnd.new(0)
for n in D['n']:
    g=n['g']
    if n['t']=='n' and g.get('natural')=='tree': trees.append((*(np.array(n['p'])/10),num(g.get('height',0)) or rnd.uniform(6.5,12),2 if g.get('leaf_type')=='needleleaved' else rnd.choice([0,0,1])))
    if g.get('natural')=='tree_row' and 'p' in n:
        L=LineString(pts(n['p']))
        for s in np.arange(2,L.length,7.5): a=L.interpolate(s).coords[0];trees.append((a[0],a[1],rnd.uniform(7,11),0))
base=len(trees)
for n in D['n']:
    g=n['g'];wood=g.get('natural')in('wood',) or g.get('landuse')=='forest';pk=g.get('leisure')in('park',) or g.get('natural')=='scrub' or g.get('landuse')in('cemetery',)
    if wood or pk:
        for p in polys(n):
            sp=8.2 if wood else 26;x0,y0_,x1,y1_=p.bounds;c=int(p.area/sp**2*(1 if wood else .7))
            for _ in range(min(c,5000)):
                x,y=rnd.uniform(x0,x1),rnd.uniform(y0_,y1_);
                if p.contains(Point(x,y)): trees.append((x,y,rnd.uniform(9,17) if wood else rnd.uniform(6,12),rnd.choice([0,0,1,2]) if wood else rnd.choice([0,1])))
# gardens
for b in B:
    if b['k'] in('detached','house') and (b['d'] if b['new'] else b['d0'])<330:
        rnd.new(b['new'])
        for _ in range(2 if rnd.random()<.6 else 1):
            a=rnd.uniform(0,6.28);r=rnd.uniform(8,15);trees.append((b['c'][0]+math.cos(a)*r,b['c'][1]+math.sin(a)*r,rnd.uniform(3.5,8),rnd.choice([0,1,1,2])))
rnd.new(0);out=[];late=[];gr={}
rsd=sdf(road)
for x,y,hh,k in trees:
    u,v=int((x-X0)/PX),int((N1-y)/PX)
    if not(2<=u<M-2 and 2<=v<M-2) or fpm[v,u] or wat[v,u] or bdist[v,u]<1.6 or rsd[v,u]>-.6: continue
    d=trT.query((x,y))[0]
    if d>720 or not clear((x,y),1.3): continue
    kk=(int(x//4),int(y//4))
    if kk in gr: continue
    gr[kk]=1;(out if trO.query((x,y))[0]<=720 else late).append((round(x,1),round(-y,1),round(float(H(x,y)),1),round(hh,1),k))
out+=late;out=[(x_,z_,y_,LOOK.tree(x_,-z_,h_),LOOK.kind(x_,-z_,k_)) for x_,z_,y_,h_,k_ in out];log('trees',base,len(trees),'->',len(out))
sig=[]
for e in D['h']:
    if e['t']=='n' and e['g'].get('highway')=='traffic_signals':
        p=np.array(e['p'])/10
        if trT.query(p)[0]<60:
            q=push(p,1.0)
            if q is not None and X0<q[0]<X0+SZ-2 and fpm[int((N1-q[1])/PX),int((q[0]-X0)/PX)]==0: sig.append((round(q[0],1),round(-q[1],1),round(float(H(*q)),1)))
dash=[]
for k,q,w,g in lines:
    if k in('primary','secondary','tertiary') or (k in('residential','unclassified') and w>6.4):
        L=LineString(q);
        for s_ in np.arange(3,L.length-4,9):
            a_=np.array(L.interpolate(s_).coords[0]);b_=np.array(L.interpolate(s_+3).coords[0]);d_,i_=tk.query((a_+b_)/2)
            if d_>ta[i_,2]+4 and d_<260: dash.append([round(float(v),1) for v in(a_[0],-a_[1],b_[0],-b_[1])])
dash=[];log('street paint is in the street mesh now')
def face(p): # turn towards the nearest street
    P0=Point(p);js=rt.query(P0.buffer(26));
    if not len(js): return 0.,0.
    j=min(js,key=lambda j:rs_[j][0].distance(P0));l=rs_[j][0];s0=l.project(P0);a=np.array(l.interpolate(s0).coords[0]);b_=np.array(l.interpolate(min(l.length,s0+1)).coords[0])-np.array(l.interpolate(max(0,s0-1)).coords[0]);v=a-np.array(p);return math.atan2(v[0],-v[1]),math.atan2(b_[0],-b_[1])
park=[];pg={};to=np.vstack([np.c_[TR[k]['x'],TR[k]['n'],TR[k]['hw']] for k in OLD]);tkA,taA=tk,ta;tk,ta=cKDTree(to[:,:2]),to
def tryp(p,a,m=3.6):
    u,v=int((p[0]-X0)/PX),int((N1-p[1])/PX)
    if not(2<=u<M-2 and 2<=v<M-2) or bdist[v,u]<1.2 or wat[v,u]: return
    d_,i_=tk.query(p);k_=(int(p[0]//6),int(p[1]//6))
    if d_<ta[i_,2]+m or d_>330: return
    for a_ in(-1,0,1):
        for b2 in(-1,0,1):
            for r in pg.get((k_[0]+a_,k_[1]+b2),[]):
                e=np.array(r[:2])-p;f=np.array([math.sin(a),math.cos(a)]);
                if abs(e@f)<5.4 and abs(e@np.array([f[1],-f[0]]))<2.25: return
    r=(p[0],p[1],a);pg.setdefault(k_,[]).append(r);park.append([round(float(p[0]),1),round(float(-p[1]),1),round(a,2),rnd.randrange(5),rnd.randrange(8)])
def parked(ids,new_):
    for id,t in [(k,TR[k]) for k in ids]:
        q=np.c_[t['x'],t['n']]
        if id=='bridge': rng_=[i for i in range(4,len(q)-4,3) if not(br[0]-12<i<br[1]+6)]
        else: rng_=range(4,len(q)-4,3)
        for i in rng_:
            for sg,sd_ in((-1,'l'),(1,'r')):
                if t[sd_][i]>t['hw'][i]+3.9 and rnd.random()<(.62 if (i//24+sg)%3 else .12) and all(abs(i-z)>7 for z in t['zs']):
                    d=q[i+1]-q[i-1];d/=np.hypot(*d);o=np.array([d[1],-d[0]])*sg;pp=q[i]+o*(t['hw'][i]+2.15);uu,vv=min(M-1,int((pp[0]-X0)/PX)),int((N1-pp[1])/PX)
                    if road[vv,uu]==0 and green[vv,uu]==0: tryp(pp,math.atan2(d[0],d[1])+(math.pi if sg<0 else 0),2.0)
    for k,q,w,g in lines:
        if k in('residential','tertiary','living_street','unclassified') and tk.query(q.mean(0))[0]<360 and not (new_ and tkO.query(q.mean(0))[0]<360):
            L=LineString(q);sg=1 if rnd.random()<.5 else -1
            for s_ in np.arange(9,L.length-9,6.1):
                if rnd.random()<.5: a_=np.array(L.interpolate(s_).coords[0]);d=np.array(L.interpolate(s_+1).coords[0])-a_;d/=np.hypot(*d)+1e-9;tryp(a_+np.array([d[1],-d[0]])*sg*(w/2-.4),math.atan2(d[0],d[1]))
    for n in D['n']:
        if n['g'].get('amenity')=='parking' and n['g'].get('parking') in(None,'surface'):
            for p in polys(n):
                c=p.centroid.coords[0]
                if tk.query(c)[0]>330 or (new_ and tkO.query(c)[0]<=330): continue
                r=np.array(p.minimum_rotated_rectangle.exterior.coords)[:3];e=r[1]-r[0];f=r[2]-r[1]
                if np.hypot(*e)<np.hypot(*f): e,f=f,e
                a=math.atan2(e[0],e[1]);e=e/np.hypot(*e);f=f/np.hypot(*f)
                for i in np.arange(-60,60,2.7):
                    for j in np.arange(-42,42,8.2):
                        pp=np.array(c)+e*i+f*j
                        if rnd.random()<.55 and p.buffer(-2).contains(Point(pp)): tryp(pp,a+math.pi/2)
tkO=tk;parked(OLD,0);tk,ta=tkA,taA
def off(r): d_,i_=tk.query((r[0],-r[1]),k=3);return all(d>ta[i,2]+1.95 for d,i in zip(d_,i_))
n0=len(park);park=[r for r in park if trO.query((r[0],-r[1]))[0]<trT.query((r[0],-r[1]))[0]+.01 or off(r)];pg={}
for r in park: pg.setdefault((int(r[0]//6),int(-r[1]//6)),[]).append((r[0],-r[1],r[2]))
log('parked, old',n0,'left',len(park));rnd.new(1);parked([k for k in TR if k not in OLD],1);rnd.new(0)
log('parked',len(park))
# the streets of the drive that have none yet: one about every 35 metres, on alternate sides
lst=json.load(open('assets/streets.json'));al_=json.loads(re.search(r'ALTS\s*=\s*(\{.*\})',open('js/alts.js').read(),re.S).group(1));alt_=np.vstack([np.c_[a['x'],a['n'],a['hw']] for t in al_.values() for a in t]);ak=cKDTree(alt_[:,:2]);lg_={};n0=len(lam)
seg_=np.array([[*(np.array(p_)*[1,-1]),*(np.array(q_)*[1,-1]),e[3]/2] for e in lst['e'] if e[2]<4 for P_ in [[lst['n'][e[0]],*[e[7][i:i+2] for i in range(0,len(e[7]),2)],lst['n'][e[1]]]] for p_,q_ in zip(P_,P_[1:])])
def lanes(p): # how far from the lanes of the nearest street
    d=seg_[:,2:4]-seg_[:,:2];t=np.clip(((p-seg_[:,:2])*d).sum(1)/np.maximum((d*d).sum(1),1e-6),0,1);return (np.hypot(*(seg_[:,:2]+d*t[:,None]-p).T)-seg_[:,4]).min()
stand=cKDTree(np.array([(r[0],-r[1]) for r in park]+[(r[0],-r[1]) for r in out]+[(r[0],-r[1]) for r in sig]))
for p in lam: lg_.setdefault(key(p),[]).append(p)
free_=lambda p,r:all(np.hypot(*(p-q))>r for a in(-2,-1,0,1,2) for b_ in(-2,-1,0,1,2) for q in lg_.get((key(p)[0]+a,key(p)[1]+b_),[]))
for ei,e in sorted(enumerate(lst['e']),key=lambda q:q[1][2]>2): # service roads and car parks last, and further apart
    if e[2]>3 or e[5]: continue
    gap_,stp_=(21,33) if e[2]<3 else (36,48)
    L=LineString([(x_,-z_) for x_,z_ in [lst['n'][e[0]],*[e[7][i:i+2] for i in range(0,len(e[7]),2)],lst['n'][e[1]]]]);s=min(8.,L.length/2);side=1 if ei%2 else -1
    while s<L.length:
        a=np.array(L.interpolate(s).coords[0]);d=np.array(L.interpolate(min(L.length,s+.5)).coords[0])-np.array(L.interpolate(max(0,s-.5)).coords[0]);d/=np.hypot(*d)+1e-9;ok=False
        if free_(a,gap_):
            for sg,m_ in((side,1.1),(-side,1.1),(side,1.9),(-side,1.9),(side,.7),(-side,.7)):
                p=a+np.array([d[1],-d[0]])*sg*(e[3]/2+m_);u,v=int((p[0]-X0)/PX),int((N1-p[1])/PX)
                if not(2<=u<M-2 and 2<=v<M-2) or fpm[v,u] or wat[v,u] or not clear(p,.9) or lanes(p)<.45 or stand.query(p)[0]<1.3: continue
                di,ii=ak.query(p)
                if di<alt_[ii,2]+.9 or bk.query(p)[0]<16: continue
                lam.append(p);lg_.setdefault(key(p),[]).append(p);side=-sg;ok=True;break
        s+=stp_ if ok else 5
log('lamps for the drive',len(lam)-n0)
lout=[]
for p in lam:
    a,_=face(p);x,y=p;kind=1 if (-330<x<130 and -620<y<230 and trT.query(p)[0]>9) else 2 if (150<x<1000 and -330<y<170) else 0;lout.append([round(float(x),1),round(float(-y),1),round(float(H(x,y)),1),round(a,2),kind])
sig=[[*q_,round(face((q_[0],-q_[1]))[1]+math.pi/2*0,2)] for q_ in sig]
DKB=decks.build(D) # on the raised streets a lamp stands on the bridge, and nothing stands where their banks are
if DKB:
    o_=DKB['out'];shapely.prepare(o_);on_=lambda x,z,m=0: o_.contains(Point(x,-z)) if not m else o_.distance(Point(x,-z))<m
    for l_ in lout:
        if on_(l_[0],l_[1]): l_[2]=round(float(DKB['Y'](l_[0],-l_[1])[0]),1)
    out=[r for r in out if not on_(r[0],r[1],2.5)];park=[r for r in park if not on_(r[0],r[1],2.5)];sig=[r for r in sig if not on_(r[0],r[1])]
# what hangs or stands there (data/look.py): domes on wires over the narrow streets of the middle, in place of the posts along them
sp_=LOOK.spans([(b['p'],b['eave']) for b in B if b['min']<=2.2 and trT.query(b['c'])[0]<900],box(-2300,-1950,2380,1990));sp_=[r_ for r_ in sp_ if bk.query(r_[:2])[0]>30 and trT.query(r_[:2])[0]<760];ok_=np.array([look.light((*r_[:3],look.code(*r_[3:])))[:2] for r_ in sp_]);st_=cKDTree(ok_);wl_=shapely.STRtree([LOOK.l[i_] for i_ in range(len(LOOK.l)) if LOOK.wired(i_)]);keep_=[]
for l_ in lout:
    P0=Point(l_[0],-l_[1]);near_w=len(wl_.query(P0.buffer(9.5),predicate='intersects'))>0
    if near_w and st_.query((l_[0],-l_[1]))[0]<23: continue
    l_[4]=LOOK.lamp(l_[0],-l_[1]);keep_.append(l_)
log('lamps on wires',len(sp_),'posts',len(lout),'->',len(keep_),'kinds',np.bincount([l_[4] for l_ in keep_]).tolist());lout=keep_+[[round(r_[0],1),round(-r_[1],1),round(float(H(*look.light((*r_[:3],look.code(*r_[3:])))[:2])),1),round(r_[2],3),look.code(*r_[3:])] for r_ in sp_]
json.dump({'park':park,'dash':dash,'lamps':lout,'trees':out,'signals':sig},open('data/things.json','w'),separators=(',',':'))
# ---------- pictures: distances, light, openness ----------
n2=M//2;hr=np.ascontiguousarray(hr);ao=np.zeros_like(hr);C.ao(fp(hr),n2,ctypes.c_float(PX*2),fp(ao),20,17);log('ao')
La=np.array([[(x_-X0)/PX/2,(N1-n_)/PX/2,h_,w_] for x_,n_,h_,w_ in (look.light((l_[0],-l_[1],l_[3],l_[4])) for l_ in lout)],np.float32);lt_=np.zeros_like(hr);C.lamps(fp(hr),n2,ctypes.c_float(PX*2),fp(np.ascontiguousarray(La)),len(La),ctypes.c_float(30),fp(lt_));log('light',lt_.max())
half=lambda s:cv2.resize(cv2.GaussianBlur(np.clip(s,-8,8).astype(np.float32),(0,0),1.7),(n2,n2),interpolation=cv2.INTER_AREA)
enc=lambda s:np.clip(127.5+half(s)/8*127.5,0,255).astype(np.uint8)
gsd=sdf(green);wsd=sdf(wat);A=np.dstack([enc(wsd),enc(gsd),enc(sdf(road))]) # bgr
cv2.imwrite('data/ground_a.png',A,[cv2.IMWRITE_PNG_COMPRESSION,9])
yd=cv2.GaussianBlur(cv2.resize(((yard>0)&(pave==0)).astype(np.uint8)*255,(n2,n2),interpolation=cv2.INTER_AREA),(0,0),1.2)
Bm=np.dstack([yd,np.clip(ao*255,0,255).astype(np.uint8),np.clip(np.sqrt(cv2.GaussianBlur(lt_,(0,0),.8)/2)*255,0,255).astype(np.uint8)]);cv2.imwrite('data/ground_b.png',Bm,[cv2.IMWRITE_PNG_COMPRESSION,9])
qq=[];# quay walls along the water
for g in (W.geoms if hasattr(W,'geoms') else [W]):
    for r in [g.exterior,*g.interiors]:
        c=np.array(r.simplify(.4).coords);s=[]
        for a,b_ in zip(c,c[1:]):
            if min(abs(a[0]),abs(b_[0]))<2300 and -1975<a[1]<2050 and np.hypot(*(b_-a))<700: s.append([round(float(a[0]),1),round(float(-a[1]),1),round(float(b_[0]),1),round(float(-b_[1]),1)])
        qq+=s
from matplotlib.path import Path
wm=np.zeros(GW*GH,bool);gp=np.c_[gX.ravel(),gN.ravel()]
for f_ in fjord: wm|=Path(np.array(f_.simplify(2).exterior.coords)).contains_points(gp)
wm=gaussian_filter(wm.reshape(GH,GW).astype(float),.6)
log('walls',len(WALLS));log('walls by what passes in front',WCN);json.dump({'walls':[],'cells':meta,'grid':{'wm':np.round(wm*9).astype(int).ravel().tolist(),'x0':GX0,'z0':-GN1,'s':GS,'w':GW,'h':GH,'y':np.round(HG,2).ravel().tolist()},'pic':{'x0':X0,'z0':-N1,'size':SZ},'quay':qq},open('data/world.json','w'),separators=(',',':'));log('quay',len(qq))
import os
for f in ['city_v.bin','city_i.bin','world.json','things.json','tracks.json','ground_a.png','ground_b.png']: print(f,os.path.getsize('data/'+f))
cv2.imwrite('shots/ga.jpg',cv2.resize(A,(1024,1024),interpolation=cv2.INTER_AREA));cv2.imwrite('shots/gb.jpg',cv2.resize(Bm,(1024,1024)))
