# What stands in the streets and gardens of the wide town: lamps, trees, parked cars, hedges, fences, walls and marked bays. Used by data/tiles.py. Metres, x east, n north (tiles.py turns it round)
import math,random,numpy as np,cv2,shapely
from shapely.geometry import LineString,Point,Polygon
from scipy.spatial import cKDTree
VILLA=('detached','house','semidetached_house','terrace','bungalow','farm')
def things(D,NET,WAYS,C,G,road,green,yard,wat,fpm,pave,free,bx,bn,hascore):
    from tiles import pts,polys,PICBOX,BLK,corefiles,BS
    rnd=random.Random(int(bx*7+bn*13)&0xffffff);M=G.m;px=G.px;house=(fpm>0).astype(np.uint8);hd=cv2.distanceTransform(1-house,cv2.DIST_L2,5)*px;rk=((road>0)|(pave>0)).astype(np.uint8);rd=cv2.distanceTransform((road==0).astype(np.uint8),cv2.DIST_L2,5)*px if road.max() else np.full(road.shape,99.);wd=cv2.distanceTransform((wat==0).astype(np.uint8),cv2.DIST_L2,5)*px if wat.max() else np.full(road.shape,99.)
    foot=G.new()
    for n in('path','gravel','slab','cycle','square'): G.fill(foot,NET[n])
    pd_=cv2.distanceTransform((foot==0).astype(np.uint8),cv2.DIST_L2,5)*px if foot.max() else np.full(road.shape,99.);at=lambda im,x,n:G.at(im,x,n)
    in_=lambda x,n:bx<=x<bx+BLK and bn-BLK<=n<bn
    core=corefiles()['th'] if hascore else None
    def mine(x,n): # not where the middle of the town has its own
        if not in_(x,n): return False
        if not hascore: return True
        if PICBOX[0]<x<PICBOX[2] and PICBOX[1]<n<PICBOX[3]: return False
        return core.query((x,n))[0]>2.5
    class Grid:
        def __init__(s,c): s.c=c;s.g={}
        def add(s,x,n): s.g.setdefault((int(x//s.c),int(n//s.c)),[]).append((x,n))
        def hit(s,x,n,r):
            k=int(math.ceil(r/s.c));a,b=int(x//s.c),int(n//s.c);return any((q[0]-x)**2+(q[1]-n)**2<r*r for i in range(-k,k+1) for j in range(-k,k+1) for q in s.g.get((a+i,b+j),()))
    # ---- lamps: those on the map, then one every 33 metres on alternate sides wherever the map does not say it is dark
    gl=Grid(12);lamps=[];lamp0=[]
    def lamp(x,n,a,k):
        if at(fpm,x,n) or at(wat,x,n) or at(rd,x,n)<.45: return False
        gl.add(x,n)
        if mine(x,n): lamps.append((round(x,1),round(n,1),a,k))
        elif not in_(x,n): lamp0.append((x,n))
        return True
    car=[(k,q,w,g) for k,q,w,g in WAYS if g.get('area')!='yes' and k in('primary','secondary','tertiary','residential','unclassified','living_street','primary_link','secondary_link','tertiary_link','motorway_link','service','busway')]
    segs=[LineString(q) for k,q,w,g in car];ST=shapely.STRtree(segs)
    def face(x,n): # towards the nearest street
        p=Point(x,n);j=ST.nearest(p) if len(segs) else None
        if j is None: return 0.
        l=segs[j];o=l.interpolate(l.project(p));return math.atan2(o.x-x,-(o.y-n))
    for e in D['h']:
        if e['t']=='n' and e['g'].get('highway')=='street_lamp': x,n=pts(e['p'])[0];gl.hit(x,n,8) or lamp(float(x),float(n),round(face(x,n),3),0)
    rank=lambda k:0 if k.startswith(('primary','secondary')) else 1 if k!='service' else 2
    for wi,(k,q,w,g) in sorted(enumerate(car),key=lambda c:rank(c[1][0])):
        if g.get('lit')=='no' or g.get('bridge')=='yes' or g.get('tunnel') or k=='service' and g.get('service') in('driveway','parking_aisle','drive-through'): continue
        L=segs[wi];s=min(9.,L.length/2);sd=1 if wi%2 else -1;gap,step=(24,36) if k!='service' else (38,50)
        while s<L.length:
            o=L.interpolate(s);o2=L.interpolate(min(L.length,s+.6));o1=L.interpolate(max(0,s-.6));d=np.array([o2.x-o1.x,o2.y-o1.y]);d/=np.hypot(*d)+1e-9;ok=False
            if not gl.hit(o.x,o.y,gap):
                for sg,m in((sd,1.15),(-sd,1.15),(sd,2.6),(-sd,2.6)):
                    x,n=o.x+d[1]*sg*(w/2+m),o.y-d[0]*sg*(w/2+m)
                    if lamp(x,n,round(math.atan2(-d[1]*sg,-d[0]*sg),3),0): sd=-sg;ok=True;break
            s+=step if ok else 6
    # what kind of lamp stands there, and the streets that carry them on wires between the houses (data/look.py)
    import look;K_=look.Look(D);mx_=shapely.box(bx-40,bn-BLK-40,bx+BLK+40,bn+40);sp=K_.spans([(b['p'],b['eave']) for b in C['B'] if b['min']<=2.2],mx_);LI=[look.light((*r[:3],look.code(*r[3:]))) for r in sp];st=cKDTree(np.array([l[:2] for l in LI])) if LI else None;wl=[K_.l[i] for i in range(len(K_.l)) if K_.l[i].intersects(mx_) and K_.wired(i)];wt=shapely.STRtree(wl) if wl else None
    wire_=lambda x,n:st is not None and wt is not None and len(wt.query(Point(x,n).buffer(9.5),predicate='intersects'))>0 and st.query((x,n))[0]<23
    lamps=[(x,n,a,K_.lamp(x,n)) for x,n,a,_ in lamps if not wire_(x,n)]+[(round(r[0],1),round(r[1],1),round(r[2],3),look.code(*r[3:])) for r in sp if mine(r[0],r[1]) and in_(r[0],r[1])]
    lit=[look.light(l) for l in lamps]+[look.light((x,n,0.,K_.lamp(x,n))) for x,n in lamp0 if not wire_(x,n)]+[l for l,r in zip(LI,sp) if not in_(r[0],r[1])]
    # ---- trees
    trees=[];gt=Grid(5)
    def tree(x,n,h,k,r=4.,m=1.7):
        if not mine(x,n) or at(fpm,x,n) or at(wat,x,n) or at(hd,x,n)<m or at(rd,x,n)<.8 or at(pd_,x,n)<.35 or gt.hit(x,n,r) or gl.hit(x,n,1.8): return False
        gt.add(x,n);trees.append((round(x,1),round(n,1),round(h,1),k));return True
    num=lambda s:float(''.join(c for c in str(s).replace(',','.') if c in '0123456789.') or 0)
    for e in D['n']:
        g=e['g']
        if e['t']=='n' and g.get('natural')=='tree': x,n=pts(e['p'])[0];tree(float(x),float(n),min(num(g.get('height',0)),22) or rnd.uniform(6.5,12),2 if g.get('leaf_type')=='needleleaved' else rnd.choice([0,0,1]),2.)
        elif g.get('natural')=='tree_row' and 'p' in e:
            L=LineString(pts(e['p']))
            for s in np.arange(2,L.length,8.): o=L.interpolate(s);tree(o.x,o.y,rnd.uniform(7,11),0,3.)
    box_=shapely.box(bx,bn-BLK,bx+BLK,bn);nw=0
    for e in D['n']:
        g=e['g'];wood=g.get('natural')=='wood' or g.get('landuse')=='forest';park=g.get('leisure')=='park' or g.get('natural')=='scrub' or g.get('landuse')=='cemetery'
        if not(wood or park): continue
        for p in polys(e):
            p=p.intersection(box_)
            if p.is_empty: continue
            rim=p.boundary;c=p.area/((15.5 if p.area>40000 else 11.5)**2 if wood else 24**2);x0,n0,x1,n1=p.bounds;shapely.prepare(p)
            for _ in range(int(min(c*(x1-x0)*(n1-n0)/max(p.area,1),9000))):
                x,n=rnd.uniform(x0,x1),rnd.uniform(n0,n1)
                if p.contains(Point(x,n)): nw+=tree(x,n,rnd.uniform(10,17) if wood else rnd.uniform(6,12),rnd.choice([0,0,1,2]) if wood else rnd.choice([0,1]),5.)
            if wood and rim.length<6000: # the edge of a wood is what one sees: thicker there
                for s in np.arange(0,rim.length,9.): o=rim.interpolate(s);tree(o.x+rnd.uniform(-3,3),o.y+rnd.uniform(-3,3),rnd.uniform(7,13),rnd.choice([0,0,1,2]),4.)
    # ---- villas: gardens behind hedges, a car in the drive
    HS=[b for b in C['B'] if b['k'] in VILLA or b['k'] in('yes',None,'residential') and 60<b['a']<330 and b['fl']<=2 and at(yard,*b['c'])];hc=cKDTree(np.array([b['c'] for b in HS])) if HS else None
    vill=lambda x,n,r=26:hc is not None and hc.query((x,n))[0]<r
    walls=[];cars=[];gc=Grid(4);gw=Grid(3);okw=lambda x,n,m=.55:0<=(x-G.x0)/px<M and at(hd,x,n)>m and at(rd,x,n)>1.35 and at(pd_,x,n)>.12 and not at(wat,x,n) and not at(pave,x,n)
    def wall(ax,an,cx,cn,k,h,step=2.):
        l=math.hypot(cx-ax,cn-an);m=max(1,int(round(l/step)));run=None
        for i in range(m+1):
            t=(i+.5)/m;good=i<m and okw(ax+(cx-ax)*t,an+(cn-an)*t) and mine(ax+(cx-ax)*t,an+(cn-an)*t) and not gw.hit(ax+(cx-ax)*t,an+(cn-an)*t,1.2)
            if good and run is None: run=i
            if not good and run is not None:
                if (i-run)*l/m>=2.4: walls.append((round(ax+(cx-ax)*run/m,1),round(an+(cn-an)*run/m,1),round(ax+(cx-ax)*i/m,1),round(an+(cn-an)*i/m,1),k,round(h,2)));[gw.add(ax+(cx-ax)*(u+.5)/m,an+(cn-an)*(u+.5)/m) for u in range(run,i)]
                run=None
    def carat(x,n,a,m=2.4):
        if gc.hit(x,n,m) or gl.hit(x,n,1.8) or gt.hit(x,n,1.8) or not mine(x,n): return False
        for s in(-2.1,0,2.1):
            if at(hd,x+math.sin(a)*s,n+math.cos(a)*s)<1.05 or at(wat,x+math.sin(a)*s,n+math.cos(a)*s): return False
        for s in(-1.5,0,1.5): gc.add(x+math.sin(a)*s,n+math.cos(a)*s)
        cars.append((round(x,1),round(n,1),round(a,2),rnd.randrange(5),rnd.randrange(8)));return True
    for e in D['n']: # hedges, fences and walls that are on the map
        b=e['g'].get('barrier')
        if b in('hedge','fence','wall') and 'p' in e and len(e['p'])>3:
            q=pts(e['p']);h=num(e['g'].get('height',''))
            for a,c in zip(q,q[1:]):
                if np.hypot(*(c-a))>1.5: wall(*a,*c,{'hedge':0,'fence':1,'wall':2}[b],min(h,1.9) or {'hedge':1.35,'fence':1.2,'wall':1.}[b])
    for wi,(k,q,w,g) in enumerate(car):
        if k not in('residential','living_street','unclassified','tertiary') or g.get('bridge')=='yes': continue
        L=segs[wi];ln=L.length
        if ln<22: continue
        def pos(s,o): a=L.interpolate(max(0,s-.5));b=L.interpolate(min(ln,s+.5));u=np.array([b.x-a.x,b.y-a.y]);u/=np.hypot(*u)+1e-9;c=L.interpolate(s);return c.x-u[1]*o,c.y+u[0]*o,u
        front=w/2+(2.75 if k!='tertiary' else 3.4)
        for sg in(-1,1):
            s=4.5+rnd.random()*4;last=None
            while s<ln-8:
                lot=rnd.uniform(15,23);x,n,u=pos(min(ln-1,s+lot/2),sg*(front+9))
                if not vill(x,n) or at(green,*pos(min(ln-1,s+lot/2),sg*(front+3))[:2]): s+=lot*.6;last=None;continue
                kind=rnd.choices([0,1,2,9],[60,12,14,14])[0] if last is None or rnd.random()<.55 else last;last=kind;h={0:rnd.uniform(1.0,1.8),1:rnd.choice([.95,1.05,1.6]),2:rnd.uniform(.5,.95),9:0}[kind];gate=rnd.uniform(3.3,4.6);side=rnd.random()<.5;s0,s1=(s,s+lot-gate) if side else (s+gate,s+lot)
                if kind<9:
                    t=s0
                    while t<min(s1,ln-4)-1.6: v=min(t+6.6,s1,ln-4);a=pos(t,sg*front);b=pos(v,sg*front);wall(a[0],a[1],b[0],b[1],kind,h);t=v
                # the line between two gardens
                a=pos(min(ln-1,s+lot),sg*(front+.5));dp=rnd.uniform(14,27);b=(a[0]-a[2][1]*sg*dp,a[1]+a[2][0]*sg*dp)
                if rnd.random()<.8: wall(a[0],a[1],b[0],b[1],0 if rnd.random()<.72 else 1,rnd.uniform(1.3,1.9),2.5)
                # the drive and the car in it
                if rnd.random()<.5:
                    x,n,u=pos(min(ln-1,s+lot-gate/2 if side else s+gate/2),sg*(front+rnd.uniform(2.9,4.2)));carat(x,n,math.atan2(-u[1]*sg,u[0]*sg)+(math.pi if rnd.random()<.3 else 0)+rnd.uniform(-.04,.04))
                s+=lot
        # along the kerb
        if w>=5.4 and g.get('parking:both') not in('no','no_parking','no_stopping') and k!='tertiary':
            sg=1 if rnd.random()<.5 else -1;dens=.13 if vill(*pos(ln/2,0)[:2],40) else .34
            for s in np.arange(9,ln-9,6.2):
                if rnd.random()<dens: x,n,u=pos(s,sg*(w/2-1.05));carat(x,n,math.atan2(u[0],u[1])+(math.pi if sg>0 else 0),2.6)
    for b in HS:
        for _ in range(rnd.choice([1,2,2,3,4])): # apple trees, birches and the odd fir
            a=rnd.uniform(0,6.283);r=rnd.uniform(7.5,17);x,n=b['c'][0]+math.cos(a)*r,b['c'][1]+math.sin(a)*r
            if at(yard,x,n) or at(green,x,n): tree(float(x),float(n),rnd.choice([rnd.uniform(2.8,5),rnd.uniform(4,7),rnd.uniform(7,11)]),rnd.choice([0,0,1,1,2]),4.2,2.)
    # ---- car parks
    bays=[];lot=G.new()
    for e in D['n']:
        if e['g'].get('amenity')!='parking' or e['g'].get('parking') not in(None,'surface','yes'): continue
        for p in polys(e):
            if p.area<120 or not p.intersects(box_): continue
            r=np.array(p.minimum_rotated_rectangle.exterior.coords)[:3];e_=r[1]-r[0];f=r[2]-r[1];le,lf=np.hypot(*e_),np.hypot(*f)
            if le<lf: e_,f,le,lf=f,e_,lf,le
            if lf<2: continue
            e_/=le;f/=lf;c=np.array(p.centroid.coords[0]);ip=p.buffer(-.4);shapely.prepare(ip);nr=max(1,int(round(lf/8.3)));full=rnd.uniform(.25,.62)
            for j in range(nr):
                o=(j-(nr-1)/2)*(lf/nr) if nr>1 else 0;run=[]
                def flush():
                    if len(run)>2:
                        a=run[0];bays.append((round(a[0]-e_[0]*1.35,1),round(a[1]-e_[1]*1.35,1),round(math.atan2(e_[0],e_[1]),3),len(run),1))
                        for x,n in run:
                            if rnd.random()<full: carat(x+rnd.uniform(-.1,.1),n+rnd.uniform(-.1,.1),math.atan2(f[0],f[1])+(math.pi if rnd.random()<.35 else 0)+rnd.uniform(-.03,.03),2.2)
                    run.clear()
                for i in np.arange(-le/2+1.6,le/2-1.5,2.7):
                    x,n=c+f*o+e_*i
                    if mine(x,n) and ip.contains(LineString([(x-f[0]*2.4,n-f[1]*2.4),(x+f[0]*2.4,n+f[1]*2.4)])) and at(hd,x,n)>2.7 and not gl.hit(x,n,1.6) and not gt.hit(x,n,1.8): run.append((float(x),float(n)))
                    else: flush()
                flush()
    # ---- lone trees on open grass and between the blocks of flats
    for _ in range(int((BLK/21)**2*.55)):
        x,n=rnd.uniform(bx,bx+BLK),rnd.uniform(bn-BLK,bn)
        if (at(green,x,n) or at(yard,x,n)) and at(hd,x,n)>5 and at(rd,x,n)>2.6 and at(hd,x,n)<70 and not gw.hit(x,n,1.8) and not gc.hit(x,n,2.4): tree(x,n,rnd.uniform(6,12),rnd.choice([0,0,1,2]),9.,4.)
    trees=[(x,n,K_.tree(x,n,h),K_.kind(x,n,k)) for x,n,h,k in trees]
    return dict(lamps=lamps,lit=lit,trees=trees,park=cars,walls=walls,bays=bays)
