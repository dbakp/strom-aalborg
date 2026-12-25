# Dead ends of named streets in the game that go on in OSM, and why. python3 data/looseends.py [streets.json]
import json,sys,collections,numpy as np
D=json.load(open('data/raw.json'));S=json.load(open(sys.argv[1] if len(sys.argv)>1 else 'assets/streets.json'));N=S['n'];B=S['box'];deg={}
C=('motorway','motorway_link','primary','secondary','tertiary','primary_link','secondary_link','tertiary_link','residential','pedestrian','living_street','unclassified','service','busway')
at=collections.defaultdict(list)
for h in D['h']:
    if h['t']=='w' and 'p' in h and h['g'].get('highway') in C:
        q=[tuple(h['p'][i:i+2]) for i in range(0,len(h['p']),2)]
        for i,p in enumerate(q): at[(round(p[0]/10,1),round(-p[1]/10,1))].append((h['g'],i in(0,len(q)-1)))
for e in S['e']:
    if e[2]<5:
        for k in e[:2]: deg[k]=deg.get(k,0)+1
W=collections.Counter();L=[]
for e in S['e']:
    if e[2]>4 or e[8]<0: continue
    for k in e[:2]:
        x,z=N[k]
        if deg[k]!=1 or not(B[0]+60<x<B[2]-60 and B[1]+60<z<B[3]-60): continue
        w=at.get((round(x,1),round(z,1)))
        if w is None: W['cut in the middle: no such corner in OSM']+=1;L.append((S['names'][e[8]],x,z));continue
        o=[g for g,_ in w]
        if len(o)<2: W['a real dead end']+=1
        elif any(g.get('tunnel') for g in o): W['goes on through a tunnel or a passage in a house']+=1
        elif any(g.get('area')=='yes' for g in o): W['opens on a square']+=1
        elif any(g.get('service') in('parking_aisle','driveway','drive-through') for g in o): W['goes on as a driveway or in a car park']+=1
        else: W['other']+=1;L.append((S['names'][e[8]],x,z,[g.get('highway') for g in o]))
for k,v in W.most_common(): print('%4d %s'%(v,k))
print(L[:12])
