# Gateways: streets, lanes and footpaths that run through a house (tunnel=building_passage). Shared by net.py, streets.py, city.py and solid.py.
# way: the points in metres east, north; w: clear width; top: clear height over the ground
import json,os,numpy as np
from shapely.geometry import LineString,Polygon,Point
from shapely.ops import unary_union
from shapely.strtree import STRtree
import sys;sys.path.insert(0,'data');from widths import width,num
CARS=('service','living_street','residential','unclassified','pedestrian');FEET=('footway','cycleway','path')
R=lambda p:np.array(p,float).reshape(-1,2)/10
def houses(D):
    o=[]
    for b in D['b']:
        g=b['g']
        if 'p' not in b or len(b['p'])<8 or g.get('building') in(None,'no','roof','carport','bridge','shelter','bicycle_parking') or g.get('location')=='underground' or num(g.get('layer'))<0: continue
        a=Polygon(R(b['p']));o.append((a if a.is_valid else a.buffer(0),g))
    return o
def indoors(D,P): # ways that run inside a house and are no gateway: ramps and aisles of car park houses, delivery yards. Nobody drives there. Returns the ids of their tag lists
    ok={id(p['g']) for p in P};H=houses(D);T=STRtree([p for p,_ in H]);r=set()
    for h in D['h']:
        g=h['g']
        if h['t']!='w' or 'p' not in h or len(h['p'])<4 or g.get('highway') not in CARS+FEET+('steps',) or id(g) in ok: continue
        if g.get('tunnel')=='building_passage': r.add(id(g));continue
        if g['highway']!='service': continue
        l=LineString(R(h['p']));s=max([l.intersection(H[i][0]).length for i in T.query(l,predicate='intersects')],default=0)
        if s>6: r.add(id(g))
    return r
def passages(D):
    ends={}
    for h in D['h']:
        g=h['g']
        if h['t']=='w' and 'p' in h and g.get('highway') and not g.get('tunnel') and g.get('indoor')!='yes' and g['highway'] not in('corridor','elevator','platform','proposed','construction') and num(g.get('level'))==0 and num(g.get('layer'))>=0:
            for i in range(0,len(h['p']),2): ends[tuple(h['p'][i:i+2])]=1
    try: L=json.load(open('data/landmarks.json'))
    except Exception: L={}
    lm=[Polygon(b['poly']) for k,v in L.items() if k not in('basin','anlaeg','spritten') for b in v];lm=unary_union([p if p.is_valid else p.buffer(0) for p in lm]) if lm else Polygon()
    cov=lambda g:g.get('tunnel')=='building_passage' or g.get('covered')=='yes' and not g.get('tunnel') and g.get('service') not in('parking_aisle','drive-through')
    HS=[p for p,_ in houses(D)];T=STRtree(HS);W=[]
    for h in D['h']:
        g=h['g']
        if h['t']!='w' or 'p' not in h or g.get('highway') not in CARS+FEET or not cov(g) or len(h['p'])<4: continue
        if g.get('tunnel')!='building_passage': # only a cover that is a house
            l=LineString(R(h['p']))
            if l.length>40 or sum(l.intersection(HS[i]).length for i in T.query(l,predicate='intersects'))<.6*l.length: continue
        W.append(h)
    out=[]
    for h in W:
        g=h['g'];q=R(h['p']);a,b=tuple(h['p'][:2]),tuple(h['p'][-2:]);l=LineString(q)
        if a not in ends or b not in ends or l.length>60 or l.length<1 or (num(g.get('maxheight')) and num(g.get('maxheight'))<2): continue # goes down to a cellar
        if l.intersection(lm).length>2: continue # a hand-made house (js/place.js) has its walls whole
        car=g['highway'] in CARS;mh=num(g.get('maxheight'));top=min(4.3,max(2.75,mh+.25)) if mh else 3.5 if car else 2.8
        w=min(max(width(g),3.3),5.4 if g['highway']=='service' else 7.4)+(1.2 if g['highway']=='residential' else 0) if car else min(max(width(g),2.0),3.)
        out.append(dict(q=q,w=w,top=top,car=car,g=g))
    return out
def corridor(p,m=0.,end=.7): # the clear room, a little longer than the way so that it reaches out through both fronts
    q=p['q'].copy();d0=q[0]-q[1];d1=q[-1]-q[-2];q[0]=q[0]+d0/np.hypot(*d0)*end;q[-1]=q[-1]+d1/np.hypot(*d1)*end
    return LineString(q).buffer(p['w']/2+m,cap_style='flat',join_style='mitre')
if __name__=='__main__':
    D=json.load(open('data/raw.json'));P=passages(D);print(len(indoors(D,P)),'ways inside houses,',len(P),'gateways,',sum(p['car'] for p in P),'for cars')
