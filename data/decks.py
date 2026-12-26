# Streets that lie above the land: the viaducts of Østre Allé and Dag Hammarskjølds Gade over the railway, Østre Allé over Kærlundsvej, the slip roads over the motorway, and the ramps up to them.
# A bridge gets a height; every street that leads to it climbs at GRADE until it meets the land. net.py leaves these ways out of the streets on the land, streets.py marks them, solid.py writes the floors for the drive,
# streets_mesh.py makes the surfaces and this file the walls, undersides and piers (drawn by js/place.js). Limfjordsbroen has its own (data/city.py, js/place.js)
import json,math,sys,numpy as np,shapely
from shapely.geometry import LineString,Point,Polygon,box
from shapely.ops import unary_union,substring
from shapely.strtree import STRtree
sys.path.insert(0,'data');from widths import width,num
GRADE=.055;THICK=.8
# name, box (x0,n0,x1,n1) that holds the bridges, how high they lie, metres the street below is dug down (at the point), and that point
SITES=[('ostre',(-360,-1240,95,-985),11.0,0,None),('kaerlund',(-585,-1090,-505,-1040),13.4,2.3,(-546,-1066)),('slip',(1540,1280,1780,1520),9.5,0,None)]
WAYS={'motorway','motorway_link','primary','secondary','tertiary','primary_link','secondary_link','tertiary_link','residential','unclassified','living_street','busway','service','cycleway'}
R=lambda p:np.array(p,float).reshape(-1,2)/10
def lift(D,H):
    """H(x,n): height of the land. Returns the pieces of street above it: dicts q (points x,n,y), w, k, g, br, and per way id the pieces that stay on the land"""
    ways=[h for h in D['h'] if h['t']=='w' and 'p' in h and len(h['p'])>=4 and h['g'].get('highway') in WAYS and h['g'].get('area')!='yes' and h['g'].get('tunnel')!='yes' and h['g'].get('service') not in('parking_aisle','driveway') and num(h['g'].get('level'))==0]
    Y={};site={}
    for nm,b,y,dig,at in SITES:
        B=box(*b);seed=[]
        for h in ways:
            g=h['g'];L=LineString(R(h['p']))
            if not B.contains(L) and not(at and B.intersects(L)): continue
            if at is None:
                if g.get('bridge')!='yes' or num(g.get('layer'))<1: continue
                if nm!='ostre' or g.get('name') in('Østre Alle','Dag Hammarskjølds Gade'): seed.append(h) # the bus and cycle bridges at Kennedy Arkaden come down from there by themselves
            elif (g.get('name')=='Østre Alle' or g['highway']=='cycleway') and L.distance(Point(at))<9: seed.append(h)
        if nm=='ostre': # and the cycle bridges beside them
            M=unary_union([LineString(R(h['p'])) for h in seed]).buffer(13);seed+=[h for h in ways if h['g']['highway']=='cycleway' and h['g'].get('bridge')=='yes' and M.contains(LineString(R(h['p'])))]
        for h in seed:
            for i in range(0,len(h['p']),2):
                p=tuple(h['p'][i:i+2]);d=max(0,math.dist((p[0]/10,p[1]/10),at)-9) if at else 0
                Y[p]=max(Y.get(p,-9),y-d*GRADE);site[p]=nm
    # along the streets, downhill
    adj={}
    for h in ways:
        q=[tuple(h['p'][i:i+2]) for i in range(0,len(h['p']),2)]
        for a,b in zip(q,q[1:]): L=math.dist(a,b)/10;g_=.08 if h['g']['highway'] in('cycleway','service') else GRADE;adj.setdefault(a,[]).append((b,L*g_/GRADE));adj.setdefault(b,[]).append((a,L*g_/GRADE))
    import heapq
    pq=[(-y,p) for p,y in Y.items()];heapq.heapify(pq)
    while pq:
        y,p=heapq.heappop(pq);y=-y
        if y<Y.get(p,-9)-1e-6 or y<=float(H(p[0]/10,p[1]/10))+.02: continue
        for q,L in adj.get(p,()):
            z=y-GRADE*L
            if z>Y.get(q,-9) and L<400: Y[q]=z;site.setdefault(q,site[p]);heapq.heappush(pq,(-z,q))
    out=[];rest={}
    for h in ways:
        q=[tuple(h['p'][i:i+2]) for i in range(0,len(h['p']),2)]
        if not any(p in Y for p in q): continue
        P=[];gr=.08 if h['g']['highway'] in('cycleway','service') else GRADE
        for a,b in zip(q,q[1:]):
            L=math.dist(a,b)/10;n=max(1,int(math.ceil(L/3)));ya,yb=Y.get(a,-9),Y.get(b,-9)
            for i in range(n+(b==q[-1] and a==q[-2])):
                t=i/n;x,m=(a[0]+(b[0]-a[0])*t)/10,(a[1]+(b[1]-a[1])*t)/10;P.append((x,m,ya+(yb-ya)*t if h['g'].get('bridge')=='yes' and abs(ya-yb)<.3 else max(ya-gr*L*t,yb-gr*L*(1-t)))) # a bridge does not sag between two far points
        P=np.array(P);up=P[:,2]-H(P[:,0],P[:,1])>.03
        if not up.any(): continue
        i=0;low=[]
        while i<len(P):
            j=i
            while j<len(P) and up[j]==up[i]: j+=1
            a=max(0,i-1) if up[i] else i;b=min(len(P),j+1) if up[i] else j
            seg=P[a:b].copy()
            if up[i]:
                seg[:,2]=np.maximum(seg[:,2],H(seg[:,0],seg[:,1]))
                if len(seg)>1: out.append(dict(q=seg,w=width(h['g']),k=h['g']['highway'],g=h['g'],br=h['g'].get('bridge')=='yes',site=next(site[p] for p in q if p in site)))
            elif len(seg)>1: low.append(seg[:,:2])
            i=j
        rest[id(h['g'])]=low
    return out,rest
def land():
    G=json.load(open('data/world.json'))['grid'];HY=np.array(G['y'],float).reshape(G['h'],G['w'])
    def H(x,n):
        u=np.clip((np.asarray(x,float)-G['x0'])/G['s'],0,G['w']-1.001);v=np.clip((-np.asarray(n,float)-G['z0'])/G['s'],0,G['h']-1.001);i=u.astype(int);j=v.astype(int);a=u-i;b=v-j;return (HY[j,i]*(1-a)+HY[j,i+1]*a)*(1-b)+(HY[j+1,i]*(1-a)+HY[j+1,i+1]*a)*b
    return H
poly=lambda g:[p for p in shapely.get_parts(g) if p.geom_type=='Polygon' and p.area>.05]
def build(D=None):
    """everything about the raised streets: shapes by surface, height, which part stands on a bank and which on a bridge, walls, piers"""
    D=D or json.load(open('data/raw.json'));H=land();P,rest=lift(D,H);S=[]
    for o in P:
        for a,b in zip(o['q'],o['q'][1:]): S.append((*a,*b,o['w'],o['k']=='cycleway'))
    S=np.array(S,float);T=STRtree([LineString([s[:2],s[3:5]]) for s in S]);buf=lambda o,m=0.:LineString(o['q'][:,:2]).buffer(o['w']/2+m,quad_segs=4)
    car=unary_union([buf(o) for o in P if o['k']!='cycleway']);car=car.buffer(4,quad_segs=3).buffer(-4,quad_segs=3).intersection(car.buffer(2.2)).simplify(.08);cy=unary_union([buf(o) for o in P if o['k']=='cycleway']).simplify(.08).difference(car)
    out=unary_union([buf(o,.8 if o['k']=='cycleway' else 1.6) for o in P]);out=out.buffer(1.4,quad_segs=2).buffer(-1.4,quad_segs=2);out=unary_union([Polygon(p.exterior,[i for i in p.interiors if Polygon(i).area>30]) for p in poly(out)]).simplify(.1)
    rim=car.boundary.buffer(.13,quad_segs=1).intersection(out);car_=car.difference(rim);slab=out.difference(unary_union([car,cy,rim]));cy_=cy.difference(rim)
    def Y(x,n): # height of the floor: the nearest pieces of street, the nearer the more
        x=np.atleast_1d(np.asarray(x,float));n=np.atleast_1d(np.asarray(n,float));r=np.zeros(len(x));Ps=shapely.points(x,n);qi,ti=T.query(Ps,predicate='dwithin',distance=9.);w=np.zeros(len(x))
        a=S[ti,:2];b=S[ti,3:5];d=b-a;p=np.c_[x,n][qi];l=np.maximum((d*d).sum(1),1e-9);t=np.clip(((p-a)*d).sum(1)/l,0,1);e=np.hypot(*(a+d*t[:,None]-p).T);k=1/(e+.35)**4;np.add.at(r,qi,(S[ti,2]+(S[ti,5]-S[ti,2])*t)*k);np.add.at(w,qi,k);h=H(x,n);return np.where(w>0,np.maximum(r/np.maximum(w,1e-12),h+.0),h)
    br=unary_union([LineString(o['q'][:,:2]).buffer(o['w']/2+2.2,cap_style='flat') for o in P if o['br'] and o['site']!='kaerlund']+[Point(at).buffer(14) for _,_,_,_,at in SITES if at]);
    # a bridge that is nearer than this to what lies below stands on a bank there
    cells=[]
    for x in np.arange(math.floor(out.bounds[0]/4)*4,out.bounds[2],4.):
        c=clip(br.intersection(out),x,-3000,x+4,3000)
        if c.is_empty: continue
        for n in np.arange(math.floor(c.bounds[1]/4)*4,c.bounds[3],4.):
            if float(Y(x+2,n+2)[0]-H(x+2,n+2))>2.9: cells.append(box(x,n,x+4.01,n+4.01))
    air=unary_union(cells).buffer(.1).intersection(out) if cells else Polygon();air=unary_union([p for p in poly(air) if p.area>40]);bank=out.difference(air)
    return dict(P=P,rest=rest,car=car_,kerb=rim,cycle=cy_,slab=slab,out=out,air=air,bank=bank,Y=Y,H=H)
def clip(g,a,b,c,d): # quick, or the sure way where the quick one trips over a sliver
    try: return shapely.clip_by_rect(g,a,b,c,d)
    except shapely.errors.GEOSException: return shapely.make_valid(g).intersection(box(a,b,c,d))
def cut(g,c): # a shape in squares of c metres
    x0,n0,x1,n1=g.bounds
    for x in np.arange(math.floor(x0/c)*c,x1,c):
        q=clip(g,x,n0-1,x+c,n1+1)
        if q.is_empty: continue
        for n in np.arange(math.floor(q.bounds[1]/c)*c,q.bounds[3],c):
            for p in poly(clip(q,x,n,x+c,n+c)): yield p
# the north mouth of Limfjordstunnelen (E45): x, n, and the way in. The tunnel goes on under the fjord beyond the edge of the map: closed with a barrier
TUN=(2025.7,884.6,.7268,-.6869)
def structure(B,D):
    """walls [x0,n0,bottom,top,x1,n1,bottom,top,kind], undersides (triangles), piers [x,n,bottom,top,angle]"""
    import mapbox_earcut as ec
    Y,H,out,air=B['Y'],B['H'],B['out'],B['air'];ab=air.buffer(.35);shapely.prepare(ab);W=[];S=[];PI=[]
    f=lambda v:round(float(v),2)
    for p in poly(out):
        for ri,r in enumerate([p.exterior,*p.interiors]):
            L=LineString(r.coords) if r.is_ccw==(ri==0) else LineString(list(r.coords)[::-1]);q=np.array(L.segmentize(4.).coords);y=Y(q[:,0],q[:,1]);h=H(q[:,0],q[:,1])
            for i in range(len(q)-1):
                a,b=q[i],q[i+1]
                if np.hypot(*(b-a))<.05: continue
                li=max(y[i]-h[i],y[i+1]-h[i+1]);up=ab.contains(Point((a+b)/2))
                if li<.12: continue
                ph=min(.85,max(0,(li-.3)*2)) if li>.35 else 0.;W.append([f(a[0]),f(a[1]),f(y[i]-THICK if up else h[i]-.7),f(y[i]+ph),f(b[0]),f(b[1]),f(y[i+1]-THICK if up else h[i+1]-.7),f(y[i+1]+ph),1 if up else 0])
    for g in cut(air,8.):
        v=np.array(g.exterior.coords)[:-1]
        if len(v)<3: continue
        t=ec.triangulate_float64(v,np.array([len(v)],np.uint32)).reshape(-1,3);yy=Y(v[:,0],v[:,1])-THICK
        for k in t: S.append([f(c) for i in k for c in(v[i,0],v[i,1],yy[i])])
    for l in shapely.get_parts(air.boundary.intersection(out.buffer(-.4))): # where the bridge leaves the bank
        if l.geom_type!='LineString' or l.length<.5: continue
        q=np.array(l.segmentize(4.).coords);y=Y(q[:,0],q[:,1])-THICK;h=H(q[:,0],q[:,1])-.7
        for i in range(len(q)-1): W.append([*map(f,(*q[i],h[i],y[i],*q[i+1],h[i+1],y[i+1])),2])
    low=unary_union([LineString(R(h['p'])).buffer(width(h['g'])/2+1.1) for h in D['h'] if h['t']=='w' and 'p' in h and len(h['p'])>=4 and h['g'].get('highway') in WAYS|{'footway','path'} and id(h['g']) not in B['rest'] and LineString(R(h['p'])).intersects(air)]);inn=air.buffer(-1.3);seen=[]
    for o in B['P']:
        if o['k']=='cycleway' or not o['br']: continue
        L=LineString(o['q'][:,:2])
        for s_ in np.arange(6,L.length,7.):
            c=np.array(L.interpolate(s_).coords[0]);d=np.array(L.interpolate(min(L.length,s_+1)).coords[0])-c
            if np.hypot(*d)<.1: continue
            d/=np.hypot(*d)
            for e in(-2.2,2.2):
                p=c+np.array([-d[1],d[0]])*e;P_=Point(p)
                if inn.contains(P_) and not low.contains(P_) and all(math.dist(p,z)>(4. if abs((p-z)@d)<1.5 else 19) for z in seen): seen.append(p);PI.append([f(p[0]),f(p[1]),f(H(*p)-.6),f(Y(*p)[0]-THICK),f(math.atan2(d[0],d[1]))])
    return dict(w=W,s=S,p=PI,t=[TUN[0],TUN[1],f(H(TUN[0],TUN[1])),TUN[2],TUN[3]])
def paint(B): # dashes down the middle, or between the lanes
    L=[]
    for o in B['P']:
        if o['k'] in('cycleway','service','busway') or o['w']<6: continue
        l=LineString(o['q'][:,:2]);n=max(1,round((l.length)/10))
        for i in range(n):
            s_=substring(l,i*l.length/n,i*l.length/n+5)
            if s_.length>1: L+=poly(s_.buffer(.06,cap_style='flat').intersection(B['car']))
    return L
def solid(B,st): # what stops whoever is on the land: the banks where they are higher than a kerb, and the piers
    c=[]
    for g in cut(B['bank'],3.):
        m=g.centroid
        if float(B['Y'](m.x,m.y)[0]-B['H'](m.x,m.y))>.45: c.append(g)
    a=np.array(TUN[2:]);o=np.array(TUN[:2]);return c+[Point(p[0],p[1]).buffer(.6) for p in st['p']]+[LineString([o+a*1.2,o+a*46]).buffer(18,cap_style='flat')]
def patches(B,file=None): # the floors for the drive, every two metres: how far to the edge (dm, 128 is the edge), how high (cm over the lowest, two bytes), how far above the land (5 cm). One grey picture, block under block
    import cv2
    o=[];I=[];row=0;V=2048
    for O in poly(unary_union([g.buffer(.05) for g in poly(B['out'])])):
        if O.area<60: continue
        # where a ramp meets the land it is open: no edge there, and the floor goes on a little as the land itself
        wl=[];op=[]
        for r in [O.exterior,*O.interiors]:
            q=np.array(LineString(r.coords).segmentize(2.).coords);u=B['Y'](q[:,0],q[:,1])-B['H'](q[:,0],q[:,1])
            for a_,b_,m in zip(q,q[1:],np.maximum(u[:-1],u[1:])): (wl if m>.35 else op).append(LineString([a_,b_]))
        wl=unary_union(wl);O=unary_union([O]+[g.buffer(5.) for g in op]).difference(wl.buffer(.01));O=max(poly(O),key=lambda g:g.area)
        s=2.;x0=math.floor(O.bounds[0]/2)*2-6;z0=math.floor(-O.bounds[3]/2)*2-6;w=int((O.bounds[2]-x0)/s)+5;h=int((-O.bounds[1]-z0)/s)+5;X,Z=np.meshgrid(x0+np.arange(w)*s,z0+np.arange(h)*s);P=shapely.points(X.ravel(),-Z.ravel());shapely.prepare(O);i=shapely.contains(O,P);d=shapely.distance(O.boundary,P);e=np.where(i,np.minimum(shapely.distance(wl,P),12),-d)
        ok=d<7;ok|=i;hh=B['H'](X.ravel(),-Z.ravel());y=hh.copy();y[ok]=B['Y'](X.ravel()[ok],-Z.ravel()[ok]);b=float(y[ok].min());u=np.where(ok,np.maximum(0,y-hh),0);c=np.where(ok,np.clip((y-b)*100,0,65535),0).round().astype(int)
        for a in(np.clip(128+e*10,0,255).round(),c>>8,c&255,np.clip(u*20,0,255).round()): m=np.zeros((h,V),np.uint8);m[:,:w]=a.reshape(h,w);I.append(m)
        o.append(dict(k='patch',x=x0,z=z0,s=s,w=w,h=h,b=round(b,2),row=row,W=V));row+=4*h
    if file: cv2.imwrite(file,np.vstack(I),[cv2.IMWRITE_PNG_COMPRESSION,9])
    return o
if __name__=='__main__':
    D=json.load(open('data/raw.json'));B=build(D);print({k:round(B[k].area) for k in('car','kerb','cycle','slab','out','air','bank')},'pieces',len(B['P']))
    for o in B['P']: up=o['q'][:,2]-B['H'](o['q'][:,0],o['q'][:,1]);print(o['site'],o['k'],o['g'].get('name','-'),'BR' if o['br'] else '','lift %.1f..%.1f max %.1f'%(up[0],up[-1],up.max()),[int(o['q'][0][0]),int(-o['q'][0][1])],[int(o['q'][-1][0]),int(-o['q'][-1][1])]) if len(sys.argv)>1 else None
    st=structure(B,D);pt=patches(B,'/tmp/decks_f.png');print('walls',len(st['w']),'undersides',len(st['s']),'piers',len(st['p']),'paint',len(paint(B)),'patches',[(p['w'],p['h'],p['row']) for p in pt]);import cv2;x0,n0,x1,n1=-620,-1270,180,-920;s=2;im=np.full((int((n1-n0)*s),int((x1-x0)*s),3),245,np.uint8);px=lambda q:np.round(np.c_[(np.array(q)[:,0]-x0)*s,(n1-np.array(q)[:,1])*s]).astype(np.int32)
    for k,c in(('bank',(150,190,220)),('air',(230,170,120)),('car',(90,90,90)),('cycle',(200,90,200))):
        for p in poly(B[k]): cv2.fillPoly(im,[px(p.exterior.coords)]+[px(i.coords) for i in p.interiors],c)
    for h in json.load(open('data/raw.json'))['h']:
        if h['t']=='w' and 'p' in h and h['g'].get('highway') in WAYS and h['g'].get('service') not in('parking_aisle',): cv2.polylines(im,[px(R(h['p']))],False,(0,0,200),1)
    for p in st['p']: cv2.circle(im,tuple(map(int,px([p[:2]])[0])),3,(0,160,0),-1)
    cv2.imwrite('/tmp/decks.png',im)
