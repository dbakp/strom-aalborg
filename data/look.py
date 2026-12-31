# What the houses of Aalborg are made of, street by street and district by district: the tables of the street survey (data/STREETVIEW.md: palette b, sign rules c, lamps d, district notes) in numbers.
# Used by data/city.py (and through it by data/tiles.py) and data/things.py. Everything is decided by where a house stands, never by the dice of the generator, so shapes and places stay as they were.
# python3 data/look.py   prints the tables and how many houses of the middle fall on each
import math,zlib,numpy as np,shapely
from shapely.geometry import LineString,Point
from shapely.strtree import STRtree
hx=lambda h:tuple(int(h[i:i+2],16) for i in(0,2,4))
# ---- palette (survey, table b) ----
P={'red':hx('8E4B3A'),'red_light':hx('A8624C'),'redbrown':hx('7A4C3D'),'yellow':hx('BFA274'),'white':hx('E8E6DF'),'cream':hx('DDD2B8'),'ochre':hx('D9A441'),'salmon':hx('B98070'),'grey':hx('A9ADAE'),'charcoal':hx('3D4046'),'maroon':hx('6E3A36'),'palegreen':hx('B7C2A8'),'lilac':hx('A8A2AE'),'stone':hx('C9BFA9'),'newyellow':hx('CDB588'),'newgrey':hx('B4B4B0'),
 'tile_red':hx('B25238'),'tile_old':hx('9A4A34'),'tile_dark':hx('3A3B3F'),'tile_brown':hx('5A4238'),'zinc':hx('B9BCB8')}
# which surface of js/city.js a colour is painted on
ST={'red':'red','red_light':'red','redbrown':'red','yellow':'yellow','newyellow':'yellow','white':'white','cream':'plaster','ochre':'plaster','salmon':'plaster','grey':'plaster','maroon':'plaster','palegreen':'plaster','lilac':'plaster','stone':'concrete','newgrey':'concrete','charcoal':'dark'}
# ---- walls: share of the ordinary houses ----
WALL={
 'centre':     dict(red=.36,red_light=.12,redbrown=.05,yellow=.13,white=.13,cream=.10,ochre=.05,salmon=.03,grey=.03),
 'vestby':     dict(red=.56,red_light=.18,redbrown=.10,yellow=.08,white=.04,cream=.04),
 'oegade':     dict(red=.62,red_light=.20,redbrown=.10,yellow=.05,white=.03),
 'vejgaard':   dict(red=.38,red_light=.14,yellow=.24,white=.20,cream=.04),
 'hasseris':   dict(red=.22,red_light=.10,yellow=.20,white=.36,cream=.08,grey=.04),
 'kaerby':     dict(red=.46,red_light=.16,yellow=.20,white=.13,cream=.05),
 'suburb':     dict(yellow=.54,red=.18,red_light=.12,white=.14,grey=.04),
 'nsb':        dict(red=.36,red_light=.10,newyellow=.26,lilac=.07,white=.14,cream=.07),
 'nsbvilla':   dict(red=.46,red_light=.20,yellow=.16,white=.16,cream=.02),
 'lindholm':   dict(red=.36,red_light=.16,yellow=.26,white=.20,grey=.02),
 'harbour':    dict(newgrey=.24,newyellow=.24,white=.20,stone=.14,red=.12,charcoal=.06),
 'industrial': dict(red=.30,redbrown=.12,yellow=.22,white=.12,newgrey=.24)}
# streets with a face of their own
STREET={
 'Vesterbro':dict(redbrown=.50,red=.36,red_light=.04,yellow=.07,white=.03),
 'Bispensgade':dict(white=.26,cream=.26,red=.30,red_light=.08,yellow=.06,grey=.04),
 'Boulevarden':dict(red=.44,red_light=.08,salmon=.18,white=.18,cream=.12),
 'Østerågade':dict(white=.40,cream=.14,red=.28,yellow=.18),
 'Jomfru Ane Gade':dict(red=.34,white=.22,cream=.18,grey=.10,red_light=.10,yellow=.06),
 'Braskensgade':dict(yellow=.80,red=.20),'Adelgade':dict(yellow=.34,red=.34,ochre=.20,stone=.12),
 'Christiansgade':dict(red=.86,red_light=.14),'Danmarksgade':dict(red=.74,red_light=.16,yellow=.10),
 'Kastetvej':dict(red=.60,red_light=.16,redbrown=.14,yellow=.10)}
OLDLANE=('Søndergade','Vor Frue Stræde','Peder Barkes Gade','Hjelmerstald','Niels Ebbesens Gade','Vor Frue Plads','Klokkestøbergade','Kattesundet','Fjordgade','Dokøen','Riskærgade','Nørregade','Møllegade','Sankt Hans Stræde','Latinergyden','Tiendeladen','Snævringen','Absalonsgade','Skovsgade')
LANE=dict(ochre=.17,yellow=.12,maroon=.09,palegreen=.08,white=.20,cream=.08,red=.20,grey=.06)
# ---- roofs that are not flat: share of red pantiles, the rest dark tile or slate; a few brown ----
ROOF={'centre':.60,'vestby':.52,'oegade':.70,'vejgaard':.50,'hasseris':.46,'kaerby':.55,'suburb':.14,'nsb':.56,'nsbvilla':.58,'lindholm':.50,'harbour':.25,'industrial':.30}
# ---- ground floors that are shops (survey, table c) ----
PED=('Bispensgade','Algade','Nytorv','Slotsgade','Gravensgade','Østerågade','Adelgade','Møllegade','Nytorv','Gammeltorv','Sankt Hans Stræde','Bredegade','Nygade','Cortesgyde')
MAIN={'Vesterbro':.70,'Boulevarden':.80,'Danmarksgade':.60,'Jyllandsgade':.30,'Prinsensgade':.40,'Vingårdsgade':.50,'Borgergade':.30,'Sankt Jørgens Gade':.10,'Ved Stranden':.40,'Nyhavnsgade':.10,'Østerbro':.14,'Kastetvej':.09,'Hobrovej':.10,'Braskensgade':.45,'Rendsburggade':.20,'Frederikstorv':.6,'Dag Hammarskjölds Gade':.2,'Hadsundvej':.30,'Vestergade':.35,'Torvet':.7,'Brotorvet':.8,'Hjulmagervej':0,'Kayerødsgade':.18,'Sankelmarksgade':.05,'Korsgade':.06,'Vesterbrogade':.25,'C.W. Obels Plads':.8,'Østre Allé':0,'Vestre Allé':0}
BAR=('Jomfru Ane Gade',)
VILLA=('detached','house','semidetached_house','terrace','bungalow','farm')
# ---- where is what. metres east and north of 57.050 N 9.922 E ----
_L=np.array([(-9000,2600),(-2600,1500),(-1100,1000),(-700,907),(-120,540),(400,350),(1000,330),(1500,480),(2000,900),(3200,2600),(9000,6000)],float) # along the fjord
def north(x,n): return n>np.interp(x,_L[:,0],_L[:,1])
def district(x,n):
    if north(x,n): return 'lindholm' if x<-880 else 'nsb' if -560<x<460 and n<1400 else 'nsbvilla'
    if x>1700 and n>-420: return 'industrial'
    if x>400 and n>-330: return 'harbour'
    if x<=-470: return 'vestby' if n>-345 and x>-2700 else 'hasseris' if n>-2050 else 'suburb'
    if x<470: return 'centre' if n>-885 else 'kaerby' if n>-1850 else 'suburb'
    if x<1260: return 'oegade' if n>-1260 else 'industrial' if x<900 and n>-2100 else 'suburb'
    return 'vejgaard' if n>-2400 else 'suburb'
def pick(t,u):
    s=sum(t.values());u*=s
    for k,v in t.items():
        u-=v
        if u<=0: return k
    return k
def hsh(x,n,k): # 0..1 from a place, the same on every machine
    a=(int(round(x*3))*73856093)^(int(round(n*3))*19349663)^(k*83492791);a&=0xffffffff;a=((a^(a>>16))*0x45d9f3b)&0xffffffff;a=((a^(a>>16))*0x45d9f3b)&0xffffffff;return ((a^(a>>16))&0xffffff)/16777216.
# houses that look as the survey saw them: name on the map -> colour, roof colour, floors, kind of roof
NAMED={'Spar Nord':('white','tile_dark',3,'mansard'),'Danske Bank':('stone','tile_dark',3,'flat'),'Aalborg Historiske Museum':('red','tile_dark',3,None),'Studenterhuset Aalborg':('red','tile_dark',3,None),'Phønix Hotel':('cream','tile_dark',None,None),'Aalborg Stadionhal':('silver','zinc',None,'flat'),'Haandværkerhuset':('white','tile_red',2,'gabled'),'Klokkestøbergaarden':('ochre','tile_red',None,None),'Søgaards Bryghus':('red','tile_dark',None,None),'Himmerland Forsikring':('yellow','tile_dark',None,None)}
AT=[(23,-113,('white','tile_dark',3,'mansard')),(-158,-181,('stone','tile_dark',4,'flat')),(-289,-764,('red','tile_red',3,None)),(-295,-746.5,('red','tile_red',3,None))] # the same for houses without a name, by where their middle is: the bank on Nytorv, the stone block on Gammeltorv, the two bays of the station
def named(b):
    N=NAMED.get(b.get('name'))
    if N: return N
    c=b['c'];return next((q for x,n,q in AT if math.hypot(c[0]-x,c[1]-n)<7),None)
class Look:
    def __init__(s,D):
        s.l=[];s.g=[]
        for e in D['h']:
            g=e['g'];k=g.get('highway')
            if e['t']!='n' and 'p' in e and len(e['p'])>=4 and k in('primary','secondary','tertiary','residential','unclassified','living_street','pedestrian','service','busway','trunk','motorway','motorway_link','primary_link','secondary_link','tertiary_link'): s.l.append(LineString(np.array(e['p'],float).reshape(-1,2)/10));s.g.append((g.get('name') or '',k))
        s.t=STRtree(s.l) if s.l else None
    def street(s,p,r=22.,named=True): # the street a spot belongs to: (name, kind, metres). A service road only counts where there is no other
        if s.t is None: return ('','',99.)
        P0=Point(*p);b=('','',99.,99.)
        for j in s.t.query(P0.buffer(r)):
            n,k=s.g[j];d=s.l[j].distance(P0);w=d+(0 if n else 9)+(9 if k=='service' else 0)
            if w<b[3] and d<r: b=(n,k,d,w)
        return b[:3]
    def of(s,b): # once per house: its street and district
        if 'look' not in b: c=b['c'];r=math.sqrt(b['a']);n,k,d=s.street(c,20+r*.7);b['look']=(district(*c),n,k)
        return b['look']
    def floors(s,b,lv): # storeys where the map says none
        dn,nm,k=s.of(b);c=b['c'];a=b['a'];t=b['g'].get('building',b['g'].get('building:part'));u=hsh(*c,3)
        N=named(b)
        if N and N[2]: return N[2]
        if t not in('yes','apartments','residential','dormitory',None) or a<70: return lv
        if dn=='centre':
            if nm in OLDLANE and a<230: return 1 if u<.34 else 2 if u<.86 else 3
            if nm=='Vesterbro' and a>160: return max(lv,4+int(u*2.6))
            if nm in('Boulevarden','Danmarksgade','Christiansgade') and a>140: return max(lv,4) if u<.8 else 3
            return max(lv,3 if u<.72 else 4) if a>120 else lv
        if dn=='vestby' and a>170 and c[0]>-1500: return max(lv,3+int(u*2.4))
        if dn=='oegade' and a>230: return max(lv,4 if u<.85 else 3)
        if dn=='nsb' and a>200: return max(lv,3)
        return lv
    def paint(s,b,st,cl,tile): # the wall and the roof of one house
        g=b['g'];c=b['c'];k=b['k'];dn,nm,_=s.of(b);u=hsh(*c,1);v=hsh(*c,2);j=lambda q,m=9:tuple(int(max(0,min(255,x+(hsh(*c,5)-.5)*2*m+(hsh(*c,6+i)-.5)*5))) for i,x in enumerate(q))
        N=named(b)
        if N: st='metal' if N[0]=='silver' else ST[N[0]];return st,j(P.get(N[0],(196,199,199)),4),j(P[N[1]],4)
        rt=.90 if dn=='centre' and nm in OLDLANE and b['a']<260 else ROOF[dn]
        tl=tile if g.get('roof:colour') else j(P['tile_red' if v<rt*.62 else 'tile_old' if v<rt else 'tile_brown' if v<rt+.06 else 'tile_dark'],8)
        if g.get('building:colour') or st in('wood','glass') or st in('metal','concrete') and k in('industrial','warehouse','retail','supermarket','service') and not (k in('retail','supermarket') and dn in('centre','nsb','vestby') and b['a']<2600 or dn=='centre' and b['a']<900): return st,cl,tl
        m=(g.get('building:material') or '').lower();a=b['a']
        if 'concrete' in m: return st,cl,tl
        T=STREET.get(nm) if dn=='centre' or nm=='Kastetvej' else None
        if nm in OLDLANE and dn=='centre' and a<260: T=LANE
        T=T or WALL[dn]
        if dn=='centre' and b['fl']>=6 and nm not in STREET: T=dict(yellow=.3,newgrey=.3,white=.2,redbrown=.2)
        elif dn in('nsb','lindholm','suburb','vejgaard','hasseris') and b['fl']>=6: T=dict(newgrey=.4,yellow=.3,white=.3)
        q=pick(T,u)
        if 'brick' in m and ST[q] not in('red','yellow'): q='red' if u<.6 else 'yellow'
        if 'plaster' in m and ST[q] in('red','yellow'): q='cream' if u<.4 else 'white' if u<.8 else 'ochre'
        return ST[q],j(P[q]),tl
    def share(s,p,o): # how likely the ground floor of a wall (its middle p, outward o) is a shop
        n,k,d=s.street(p+o*3.,16.);dn=district(*p)
        if not n and k=='pedestrian': return .30 if dn=='centre' else 0.,'square','ped'
        if s.t is None or d>90: return 0.,'','none'
        q=min((s.l[j] for j in s.t.query(Point(*p).buffer(24)) if s.g[j]==(n,k)),key=lambda l:l.distance(Point(*p)),default=None)
        if q is None: return 0.,'','none'
        c=q.interpolate(q.project(Point(*p)));v=np.array([c.x,c.y])-p
        if v@o<.6*math.hypot(*v): return 0.,'','none' # its back or its side is to the street
        if n in BAR: return .92,n,'bar'
        if dn=='centre' and n in PED: return .93,n,'ped'
        if n in MAIN and (dn in('centre','nsb') or n in('Kastetvej','Hadsundvej','Østerbro')): return MAIN[n],n,'main'
        if n in OLDLANE: return .08,n,'old'
        if k=='pedestrian' and dn in('centre','nsb') and n: return .45,n,'ped'
        if dn=='centre' and k!='service': return .13,n,'side'
        if dn in('vestby','oegade','nsb') and k in('tertiary','secondary','residential'): return .035,n,'res'
        return 0.,n,'none'
    def shop(s,b,p,o): # is it one: the same answer for every wall of a house on the same street
        w,n,t=s.share(p,o);return int(hsh(*b['c'],20+zlib.crc32(n.encode())%997)<w)
    def bar(s,p,o): return s.share(p,o)[2]=='bar'
    def shape(s,b,rs):
        N=named(b);return N[3] if N and N[3] else rs
    # ---- lamps (survey, table d). 0 thin grey post, 1 slim post with a flat disc, 2 tall mast, 3 dome on a wire between two house fronts, 4 post with two globes
    def lamp(s,x,n,w=0):
        nm,k,d=s.street((x,n),26.);dn=district(x,n)
        if nm=='John F. Kennedys Plads': return 4
        if dn=='centre':
            if k in('primary','secondary','trunk') and (nm in('Nyhavnsgade','Strandvejen','Jyllandsgade','Slotspladsen','Ved Stranden') or w>=12): return 2
            return 1
        if dn in('harbour','industrial'): return 2 if k!='pedestrian' else 1
        if k in('primary','secondary','trunk','motorway','motorway_link','primary_link','secondary_link'): return 2
        if dn=='nsb' and k in('pedestrian','tertiary'): return 1
        return 2 if k=='service' and dn=='suburb' else 0
    def wired(s,i): # does street i carry its lamps on wires
        n,k=s.g[i];q=s.l[i];m=q.interpolate(.5,normalized=True);dn=district(m.x,m.y)
        if n in('Boulevarden','Nytorv','Gammeltorv','Slotspladsen','John F. Kennedys Plads','Toldbod Plads','Nyhavnsgade','Strandvejen') or k in('service','motorway','motorway_link'): return False
        if dn=='centre': return bool(n)
        if dn=='vestby': return m.x>-1650 and bool(n)
        return dn=='nsb' and k in('pedestrian','tertiary','residential') and bool(n)
    def tree(s,x,n,h): # young trees with a clear stem along the streets of the middle, cut ones on Jyllandsgade; the old ones stand in the parks and by the churches
        nm,k,d=s.street((x,n),11.);u=hsh(x,n,9)
        if nm=='Jyllandsgade': return round(4.6+u*.8,1)
        return round(4.4+2.4*u,1) if d<11 and nm and district(x,n)=='centre' and math.hypot(x+150,n+235)>42 and math.hypot(x-110,n+385)>26 else h
    def kind(s,x,n,k): return 1 if k==0 and district(x,n)=='hasseris' and hsh(x,n,11)<.38 else k # birches among the villas
    def spans(s,houses,box=None,step=27.,far=15.): # houses: [(polygon, height of the eaves)]. Gives [x, n of the left wall, angle, metres to the lamp, metres from the lamp to the other wall]
        T=STRtree([h[0] for h in houses]);out=[];g={}
        for i in range(len(s.l)):
            if box is not None and not s.l[i].intersects(box) or not s.wired(i): continue
            L=s.l[i];t=min(12.,L.length/2)
            while t<L.length:
                a=L.interpolate(max(0,t-1.5));b=L.interpolate(min(L.length,t+1.5));c=L.interpolate(t);l=math.hypot(b.x-a.x,b.y-a.y)
                if l<.5: break
                o=np.array([b.y-a.y,a.x-b.x])/l;C=np.array([c.x,c.y]);ok=True;D=[]
                for q in g.get((int(c.x//24)+0,int(c.y//24)+0),[])+[r for da in(-1,0,1) for db in(-1,0,1) if da or db for r in g.get((int(c.x//24)+da,int(c.y//24)+db),[])]:
                    if math.hypot(q[0]-c.x,q[1]-c.y)<21: ok=False;break
                for sg in(-1,1):
                    if not ok: break
                    ray=LineString([C,C+o*sg*far]);m=99.;e=0
                    for j in T.query(ray):
                        x=T.geometries[j].intersection(ray)
                        if not x.is_empty:
                            d=x.distance(c)
                            if d<m: m=d;e=houses[j][1]
                    if m>far or m<1.6 or e<6.: ok=False
                    D.append(m)
                if ok: p=C-o*(D[0]+.12);out.append((float(p[0]),float(p[1]),math.atan2(o[0],-o[1]),D[0]+.12,D[1]+.12));g.setdefault((int(c.x//24),int(c.y//24)),[]).append((c.x,c.y));t+=step
                else: t+=4.
        return out
def code(l,r): return 3|min(63,int(round(l*4)))<<3|min(63,int(round(r*4)))<<9 # kind 3 with its two lengths in quarters of a metre, one whole number under 32768: js/props.js lampAt takes it apart
def light(l): # where the light of a lamp row hangs and how high: (x, n, height, strength)
    x,n,a,k=l
    if k&7==3: d=(k>>3&63)/4;return x+math.sin(a)*d,n-math.cos(a)*d,6.3,.95
    return x,n,(8.,4.6,9.4,0,4.4)[k&7],(1.,.62,1.25,0,.7)[k&7]
# names for two houses the map leaves nameless: the customs house of 1902 and the half-timbered merchant's house beside Jens Bang
def names(D):
    for e in D['b']:
        if 'p' not in e or 'name' in e['g']: continue
        q=np.array(e['p'],float).reshape(-1,2)/10;c=q.mean(0)
        for x,n,nm in((48,-12,'Toldboden'),(-46,-133,'Købmandsgården')):
            if abs(c[0]-x)<5 and abs(c[1]-n)<5 and len(q)>6: e['g']['name']=nm
if __name__=='__main__':
    import json,collections
    D=json.load(open('data/raw.json'));Q=Look(D);C=collections.Counter()
    for e in D['b']:
        if 'p' in e and e['g'].get('building'): q=np.array(e['p'],float).reshape(-1,2)/10;C[district(*q.mean(0))]+=1
    print(dict(C))
    for k,t in WALL.items(): print('%-11s'%k,' '.join('%s %d'%(a,round(v*100)) for a,v in t.items()),'| red roofs %d %%'%(ROOF[k]*100))
