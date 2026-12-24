# The street network for free roam: where cars drive, where people walk. Writes assets/streets.json
import json,math,numpy as np
from scipy.spatial import cKDTree
D=json.load(open('data/raw.json'));TR=json.load(open('data/tracks.json'))['tracks']
W={'primary':11,'secondary':10,'tertiary':8.6,'residential':6.6,'unclassified':6.6,'living_street':5.6,'primary_link':6,'secondary_link':6,'tertiary_link':6,'service':4.4,'busway':7,'pedestrian':6}
K={'primary':0,'secondary':0,'primary_link':0,'secondary_link':0,'tertiary':1,'tertiary_link':1,'residential':2,'unclassified':2,'living_street':2,'busway':1,'service':3,'pedestrian':4,'footway':5,'cycleway':6,'path':5,'steps':7}
X0,X1,N0,N1=-1600,1370,-1900,1070 # what the ground picture covers, with a margin
use={};ways=[]
def num(v,d):
    try: return float(str(v).split()[0].replace(',','.'))
    except Exception: return d
for h in D['h']:
    g=h['g'];k=g.get('highway')
    if k not in K or 'p' not in h or g.get('area')=='yes' or g.get('tunnel') in('yes','building_passage') or k=='steps': continue
    if k=='service' and g.get('service') in('parking_aisle','driveway','drive-through'): continue
    p=[tuple(h['p'][i:i+2]) for i in range(0,len(h['p']),2)]
    w=num(g.get('width'),0) or (num(g.get('lanes'),0)*3.2 if g.get('lanes') else 0) or W.get(k,2.5);ow=1 if g.get('oneway')=='yes' or g.get('junction')=='roundabout' else -1 if g.get('oneway')=='-1' else 0
    if ow and k in('primary','secondary','tertiary') and not g.get('lanes'): w=min(w,7)
    ways.append((p,K[k],round(min(16,w),1),ow,1 if g.get('bridge') else 0,1 if g.get('surface') in('sett','cobblestone','paving_stones','unhewn_cobblestone') else 0))
    for i,q in enumerate(p): use[q]=use.get(q,0)+(2 if i in(0,len(p)-1) else 1)
inn=lambda q:X0<q[0]/10<X1 and N0<q[1]/10<N1
nid={};N=[];E=[]
def node(q):
    if q not in nid: nid[q]=len(N);N.append([round(q[0]/10,1),round(-q[1]/10,1)])
    return nid[q]
for p,k,w,ow,br,st in ways:
    if ow<0: p=p[::-1];ow=1
    cur=[p[0]]
    for q in p[1:]:
        cur.append(q)
        if use[q]>1 or q==p[-1]:
            if all(inn(a) for a in cur) and len(set(cur))>1:
                L=sum(math.dist(a,b)/10 for a,b in zip(cur,cur[1:]))
                if L>1.5: E.append([node(cur[0]),node(cur[-1]),k,w,ow,br,st,[round(v/10*s,1) for a in cur[1:-1] for v,s in((a[0],1),(a[1],-1))]])
            cur=[q]
# signals and zebra crossings, and squares and parks where people gather
sig=[[round(e['p'][0]/10,1),round(-e['p'][1]/10,1),0 if e['g']['highway']=='traffic_signals' else 1] for e in D['h'] if e['t']=='n' and e['g'].get('highway') in('traffic_signals','crossing') and inn(e['p'])]
pl=[]
for n in D['n']+D['h']:
    g=n['g'];t=0 if g.get('highway')=='pedestrian' and g.get('area')=='yes' else 1 if g.get('leisure') in('park','garden','playground') else 2 if g.get('amenity') in('marketplace',) else None
    if t is None or 'p' not in n or len(n['p'])<8: continue
    a=np.array(n['p'],float).reshape(-1,2)/10
    if X0<a[:,0].mean()<X1 and N0<a[:,1].mean()<N1: pl.append([t,[round(float(v)*s,1) for q in a for v,s in((q[0],1),(q[1],-1))]])
json.dump({'n':N,'e':E,'sig':sig,'places':pl,'box':[X0,-N1,X1,-N0]},open('assets/streets.json','w'),separators=(',',':'))
from collections import Counter
print('nodes',len(N),'edges',len(E),Counter(e[2] for e in E),'signals',len(sig),'places',len(pl));tot={}
for e in E:
    q=[N[e[0]],*[e[7][i:i+2] for i in range(0,len(e[7]),2)],N[e[1]]];tot[e[2]]=tot.get(e[2],0)+sum(math.dist(a,b) for a,b in zip(q,q[1:]))
print({k:round(v/1000,1) for k,v in tot.items()},'km')
