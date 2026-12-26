# The street network for free roam: where cars drive, where people walk. Writes assets/streets.json
import json,math,numpy as np
from scipy.spatial import cKDTree
D=json.load(open('data/raw.json'));
W={'primary':11,'secondary':10,'tertiary':8.6,'residential':6.6,'unclassified':6.6,'living_street':5.6,'primary_link':6,'secondary_link':6,'tertiary_link':6,'service':4.4,'busway':7,'pedestrian':6}
K={'motorway':0,'motorway_link':0,'primary':0,'secondary':0,'primary_link':0,'secondary_link':0,'tertiary':1,'tertiary_link':1,'residential':2,'unclassified':2,'living_street':2,'busway':1,'service':3,'pedestrian':4,'footway':5,'cycleway':6,'path':5,'steps':7}
X0,X1,N0,N1=-2200,2260,-1840,1880 # all of the extract that has land under it, less a rim of 130 m that is seen but not driven (js/yards.js puts woods there)
import sys;sys.path.insert(0,'data');from widths import width;from passages import passages,indoors
PS=passages(D);GATE={id(p['g']) for p in PS};IN=indoors(D,PS)
use={};ways=[]
def num(v,d):
    try: return float(str(v).split()[0].replace(',','.'))
    except Exception: return d
for h in D['h']:
    g=h['g'];k=g.get('highway')
    if k not in K or 'p' not in h or g.get('area')=='yes' or num(g.get('level'),0)!=0 or k=='service' and num(g.get('layer'),0)>=1 and not g.get('bridge') or g.get('tunnel')=='yes' and g.get('name')!='Kærlundsvej' or id(g) in IN or k=='steps': continue
    if k=='service' and g.get('service') in('parking_aisle','driveway','drive-through'): continue
    p=[tuple(h['p'][i:i+2]) for i in range(0,len(h['p']),2)]
    w=width(g);ow=1 if g.get('oneway')=='yes' or g.get('junction')=='roundabout' else -1 if g.get('oneway')=='-1' else 0
    kk=K[k]
    if kk<3 and k!='busway' and any(g.get(t)=='no' for t in('motor_vehicle','vehicle','motorcar','access')): kk=4 # closed to cars in reality (Algade, Budolfi Plads): a street for walking
    ways.append((p,kk,round(w,1),ow,1 if g.get('bridge') else 0,1 if g.get('surface') in('sett','cobblestone','paving_stones','unhewn_cobblestone') else 0,g.get('name'),1 if id(g) in GATE else 0))
    for i,q in enumerate(p): use[q]=use.get(q,0)+(2 if i in(0,len(p)-1) else 1)
inn=lambda q:X0<q[0]/10<X1 and N0<q[1]/10<N1
import decks
from shapely.geometry import LineString
from shapely.ops import unary_union
DK=decks.build(D);UPW={}
for o in DK['P']:
    up=o['q'][:,2]-DK['H'](o['q'][:,0],o['q'][:,1])>1.2
    for a,b,u in zip(o['q'],o['q'][1:],up[:-1]&up[1:]):
        if u: UPW.setdefault(o['w'] and o['k'],[]).append(LineString([a[:2],b[:2]]).buffer(.4))
UPW={k:unary_union(v) for k,v in UPW.items()};KN={'motorway_link':0,'tertiary':1,'residential':2,'service':3,'cycleway':6,'busway':1}
def raised(c,k): # does this piece of street lie on a viaduct or a high ramp?
    l=LineString([(q[0]/10,q[1]/10) for q in c]);return any(KN.get(n,-1)==k and l.intersection(g).length>min(3,l.length*.5) for n,g in UPW.items())
nid={};N=[];E=[]
def node(q):
    if q not in nid: nid[q]=len(N);N.append([round(q[0]/10,1),round(-q[1]/10,1)])
    return nid[q]
for p,k,w,ow,br,st,nm,gt in ways:
    if ow<0: p=p[::-1];ow=1
    cur=[p[0]]
    for q in p[1:]:
        cur.append(q)
        if use[q]>1 or q==p[-1]:
            runs=[[]] # a street that leaves the area is cut at the border, not dropped
            for a in cur:
                if inn(a): runs[-1].append(a)
                elif runs[-1]: runs.append([])
            for c in runs:
                if len(set(c))>1:
                    L=sum(math.dist(a,b)/10 for a,b in zip(c,c[1:]))
                    if L>.2: E.append([node(c[0]),node(c[-1]),k,w,ow,1 if br or raised(c,k) else 0,st,[round(v/10*s,1) for a in c[1:-1] for v,s in((a[0],1),(a[1],-1))],nm]+([1] if gt else []))
            cur=[q]
# names: every edge carries the index of its real street name (or -1), for the signs and the map
NM=[];ni={}
def nmi(v):
    if not v: return -1
    if v not in ni: ni[v]=len(NM);NM.append(v)
    return ni[v]
# every line stays where the map has it. data/solid.py opens the house picture along the streets, not the other way round
# signals and zebra crossings, and squares and parks where people gather
sig=[[round(e['p'][0]/10,1),round(-e['p'][1]/10,1),0 if e['g']['highway']=='traffic_signals' else 1] for e in D['h'] if e['t']=='n' and e['g'].get('highway') in('traffic_signals','crossing') and inn(e['p'])]
pl=[]
for n in D['n']+D['h']:
    g=n['g'];t=0 if g.get('highway')=='pedestrian' and g.get('area')=='yes' else 1 if g.get('leisure') in('park','garden','playground') else 2 if g.get('amenity') in('marketplace',) else None
    if t is None or 'p' not in n or len(n['p'])<8: continue
    a=np.array(n['p'],float).reshape(-1,2)/10
    if X0<a[:,0].mean()<X1 and N0<a[:,1].mean()<N1: pl.append([t,[round(float(v)*s,1) for q in a for v,s in((q[0],1),(q[1],-1))]])
for e in E: e[8]=nmi(e[8])
# far from the middle the ways for walking are only drawn (street mesh), nobody walks there: nodes in use are counted again
E=[e for e in E if e[2]<5 or all(-1600<N[k][0]<1370 and -1070<N[k][1]<1900 for k in e[:2])];us=sorted({k for e in E for k in e[:2]});nw={k:i for i,k in enumerate(us)};N=[N[k] for k in us]
for e in E: e[0]=nw[e[0]];e[1]=nw[e[1]]
json.dump({'n':N,'e':E,'names':NM,'sig':sig,'places':pl,'box':[X0,-N1,X1,-N0]},open('assets/streets.json','w'),separators=(',',':'))
from collections import Counter
print('nodes',len(N),'edges',len(E),Counter(e[2] for e in E),'signals',len(sig),'places',len(pl));tot={}
for e in E:
    q=[N[e[0]],*[e[7][i:i+2] for i in range(0,len(e[7]),2)],N[e[1]]];tot[e[2]]=tot.get(e[2],0)+sum(math.dist(a,b) for a,b in zip(q,q[1:]))
print({k:round(v/1000,1) for k,v in tot.items()},'km')
