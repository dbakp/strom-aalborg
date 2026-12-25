# The owner's test: from the station (John F. Kennedys Plads) to Nordkraft (Kjellerups Torv). Every plausible way, its length in OSM and in the game, bends and names. python3 data/axis.py [streets.json]
import json,math,heapq,sys,numpy as np
D=json.load(open('data/raw.json'));S=json.load(open(sys.argv[1] if len(sys.argv)>1 else 'assets/streets.json'))
CAR={'primary','secondary','tertiary','primary_link','secondary_link','tertiary_link','residential','unclassified','living_street','busway','pedestrian','service'}
def osm():
    g={}
    for h in D['h']:
        if h['t']!='w' or 'p' not in h or h['g'].get('highway') not in CAR or h['g'].get('area')=='yes': continue
        q=[tuple(v/10*s for v,s in zip(h['p'][i:i+2],(1,-1))) for i in range(0,len(h['p']),2)]
        for a,b in zip(q,q[1:]): L=math.dist(a,b);g.setdefault(a,[]).append((b,L,h['g'].get('name') or '-',h['g']['highway'],[a,b]));g.setdefault(b,[]).append((a,L,h['g'].get('name') or '-',h['g']['highway'],[b,a]))
    return g
def game():
    g={};k=['secondary','tertiary','residential','service','pedestrian'];N=[tuple(p) for p in S['n']]
    for e in S['e']:
        if e[2]>4: continue
        q=[N[e[0]],*[tuple(e[7][i:i+2]) for i in range(0,len(e[7]),2)],N[e[1]]];L=sum(math.dist(a,b) for a,b in zip(q,q[1:]));nm=S['names'][e[8]] if e[8]>=0 else '-'
        g.setdefault(q[0],[]).append((q[-1],L,nm,k[e[2]],q));g.setdefault(q[-1],[]).append((q[0],L,nm,k[e[2]],q[::-1]))
    return g
def big(g): # the largest connected part, streets for cars only
    seen=set();best=[]
    for r in g:
        if r in seen: continue
        c=[];st=[r];seen.add(r)
        while st:
            u=st.pop();c.append(u)
            for e in g[u]:
                if e[0] not in seen: seen.add(e[0]);st.append(e[0])
        if len(c)>len(best): best=c
    return [u for u in best if any(e[3] not in('service','pedestrian') for e in g[u])]
BIG={}
def path(g,a,b):
    if id(g) not in BIG: BIG[id(g)]=big(g)
    n=lambda p:min(BIG[id(g)],key=lambda q:math.dist(p,q));a,b=n(a),n(b);d={a:0};pr={};h=[(0,a)]
    while h:
        c,u=heapq.heappop(h)
        if u==b: break
        if c>d[u]: continue
        for v,L,nm,k,q in g[u]:
            w=c+L*(3 if k=='service' else 1.3 if k=='pedestrian' else 1)
            if w<d.get(v,1e9): d[v]=w;pr[v]=(u,L,nm,k,q);heapq.heappush(h,(w,v))
    if b not in d: return None
    r=[]
    while b!=a: r.append(pr[b]);b=pr[b][0]
    return r[::-1]
def named(nm): return np.vstack([np.array(h['p'],float).reshape(-1,2)/10*[1,-1] for h in D['h'] if h['t']=='w' and 'p' in h and h['g'].get('name')==nm])
if __name__=='__main__':
    for nm in('John F. Kennedys Plads','Jyllandsgade','Kjellerups Torv','Kjellerupsgade','Boulevarden','Nytorv','Danmarksgade','Prinsensgade'): 
        try: q=named(nm);print('  ',nm,q.min(0).round(),q.max(0).round())
        except ValueError: print('  ',nm,'not a street in OSM')
    for b in D['b']+D['n']:
        if b['g'].get('name') in('Nordkraft','Aalborg Station'): print('  ',b['g']['name'],(np.array(b.get('p') or b['m'][0]['p'],float).reshape(-1,2).mean(0)/10).round())
    ST=(-262,740);NK=(500,335);G0,G1=osm(),game()
    WAYS={'shortest':[], 'Jyllandsgade':[(200,833)],'Boulevarden, Nytorv, Nyhavnsgade':[(-90,300),(-13,122)],'Boulevarden, Østerågade, Nyhavnsgade':[(-90,300),(-13,122),(35,-10),(300,190)],'Danmarksgade':[(60,530)]}
    for n,via in WAYS.items():
        L=[];out=[]
        for g in(G0,G1):
            P=[ST,*via,NK];r=[]
            for a,b in zip(P,P[1:]): r+=path(g,a,b) or []
            q=[r[0][4][0]]+[p for e in r for p in e[4][1:]];q=np.array(q);s=np.hypot(*np.diff(q,axis=0).T);t=np.arctan2(*np.diff(q[np.r_[True,s>.3]],axis=0).T[::-1]);turn=np.abs((np.diff(t)+np.pi)%(2*np.pi)-np.pi);nm=[];[nm.append(e[2]) for e in r if e[2]!='-' and (not nm or nm[-1]!=e[2])];out.append((s.sum(),np.degrees(turn.sum()),nm,q))
        j=[sum(1 for p in set(map(tuple,o[3].round(1))) if len({x[2] for x in g.get(p,[])})>1) for o,g in((out[0],{tuple(np.round(k,1)):v for k,v in G0.items()}),(out[1],G1))]
        print('%-38s OSM %5.0f m, game %5.0f m (%+.1f%%), turning %4.0f / %4.0f deg, name changes at %d / %d corners\n    OSM  %s\n    game %s'%(n,out[0][0],out[1][0],100*(out[1][0]/out[0][0]-1),out[0][1],out[1][1],*j,' > '.join(out[0][2]),' > '.join(out[1][2])))
